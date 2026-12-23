import json
import os
import re
import time
from contextlib import asynccontextmanager
from typing import Optional

import cv2
import mediapipe as mp
import numpy as np
import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from main_arcface import SistemWajahTrainFolder

MODEL_VERSION = "arcface-yolov11"
MODEL_DISPLAY_NAME = "YOLO11 + ArcFace"
MIN_FRAME_BRIGHTNESS = float(os.getenv("MIN_FRAME_BRIGHTNESS", "35.0"))
MIN_FACE_SIZE_PX = int(os.getenv("MIN_FACE_SIZE_PX", "80"))
EAR_BLINK_THRESHOLD = float(os.getenv("EAR_BLINK_THRESHOLD", "0.21"))
MIN_LAPLACIAN_VAR = float(os.getenv("MIN_LAPLACIAN_VAR", "15.0"))
MAX_GLARE_RATIO = float(os.getenv("MAX_GLARE_RATIO", "0.35"))

BASE_DIR = os.path.dirname(__file__)
DEFAULT_BEST_WEIGHTS = os.path.join(
    BASE_DIR,
    "runs",
    "detect",
    "model_wajah_roboflow",
    "weights",
    "best.pt",
)
FACE_LANDMARKER_TASK = os.path.join(BASE_DIR, "face_landmarker.task")
HAAR_CASCADE_PATH = os.path.join(cv2.data.haarcascades, "haarcascade_frontalface_default.xml")

LEFT_EYE_IDX = [33, 160, 158, 133, 153, 144]
RIGHT_EYE_IDX = [362, 385, 387, 263, 373, 380]

_engine: Optional[SistemWajahTrainFolder] = None
_face_cascade = cv2.CascadeClassifier(HAAR_CASCADE_PATH)
_using_yolo_face_model = False
_mp_face_mesh = None
_mp_landmarker = None


def _resolve_model_path() -> str:
    global _using_yolo_face_model
    env_path = os.getenv("YOLO_MODEL_PATH")
    if env_path and os.path.exists(env_path):
        _using_yolo_face_model = True
        return env_path
    if os.path.exists(DEFAULT_BEST_WEIGHTS):
        _using_yolo_face_model = True
        return DEFAULT_BEST_WEIGHTS
    _using_yolo_face_model = False
    return os.path.join(BASE_DIR, "yolo11n.pt")


def _init_liveness_detector():
    global _mp_face_mesh, _mp_landmarker
    if _mp_face_mesh is not None or _mp_landmarker is not None:
        return

    if hasattr(mp, "solutions") and hasattr(mp.solutions, "face_mesh"):
        _mp_face_mesh = mp.solutions.face_mesh.FaceMesh(
            static_image_mode=True,
            max_num_faces=1,
            refine_landmarks=True,
            min_detection_confidence=0.5,
        )
        print("[AI-API] MediaPipe FaceMesh (solutions) siap untuk liveness.")
        return

    if os.path.exists(FACE_LANDMARKER_TASK):
        from mediapipe.tasks import python as mp_python
        from mediapipe.tasks.python import vision

        options = vision.FaceLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=FACE_LANDMARKER_TASK),
            num_faces=1,
            min_face_detection_confidence=0.5,
            min_face_presence_confidence=0.5,
        )
        _mp_landmarker = vision.FaceLandmarker.create_from_options(options)
        print("[AI-API] MediaPipe FaceLandmarker (tasks) siap untuk liveness.")


def get_engine() -> SistemWajahTrainFolder:
    global _engine
    if _engine is None:
        threshold = float(os.getenv("FACE_DISTANCE_THRESHOLD", "0.80"))
        max_photos_raw = os.getenv("MAX_FOTO_PER_ORANG", "5").strip()
        max_photos = int(max_photos_raw) if max_photos_raw.isdigit() else None
        model_path = _resolve_model_path()
        _engine = SistemWajahTrainFolder(
            model_path=model_path,
            folder_train=os.path.join(BASE_DIR, "train"),
            threshold=threshold,
            max_foto_per_orang=max_photos,
        )
        _init_liveness_detector()
        total_vecs = sum(len(v) for v in _engine.database_wajah.values())
        print(
            f"[AI-API] Startup siap | Referensi dimuat: {len(_engine.database_wajah)} orang "
            f"({total_vecs} embedding) | YOLO wajah: {_using_yolo_face_model} ({os.path.basename(model_path)})"
        )
    return _engine


@asynccontextmanager
async def lifespan(_app: FastAPI):
    get_engine()
    yield


app = FastAPI(title="Face Recognition AI Service", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _decode_image(raw_bytes: bytes) -> np.ndarray:
    arr = np.frombuffer(raw_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(status_code=422, detail="File gambar tidak valid.")
    return img


def _crop_with_padding(img: np.ndarray, bbox: list[int], padding: int = 20) -> np.ndarray:
    h, w = img.shape[:2]
    x1, y1, x2, y2 = bbox
    x1_pad = max(0, x1 - padding)
    y1_pad = max(0, y1 - padding)
    x2_pad = min(w, x2 + padding)
    y2_pad = min(h, y2 + padding)
    return img[y1_pad:y2_pad, x1_pad:x2_pad]


def _detect_haar_faces(img: np.ndarray) -> list[list[int]]:
    if _face_cascade.empty():
        return []
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    gray = cv2.equalizeHist(gray)
    detected = _face_cascade.detectMultiScale(
        gray,
        scaleFactor=1.1,
        minNeighbors=5,
        minSize=(60, 60),
    )
    h, w = img.shape[:2]
    boxes = []
    for (x, y, bw, bh) in detected:
        boxes.append([max(0, int(x)), max(0, int(y)), min(w, int(x + bw)), min(h, int(y + bh))])
    return boxes


def _box_center_inside(inner: list[int], outer: list[int]) -> bool:
    cx = (inner[0] + inner[2]) / 2.0
    cy = (inner[1] + inner[3]) / 2.0
    return outer[0] <= cx <= outer[2] and outer[1] <= cy <= outer[3]


def _detect_face_boxes(engine: SistemWajahTrainFolder, img: np.ndarray) -> list[list[int]]:
    h, w = img.shape[:2]
    frame_area = max(1, h * w)
    haar_boxes = _detect_haar_faces(img)

    if not haar_boxes:
        return []

    if _using_yolo_face_model:
        yolo_boxes: list[list[int]] = []
        results = engine.yolo_model(img, conf=0.65, iou=0.3, verbose=False)
        for r in results:
            for box in r.boxes:
                x1, y1, x2, y2 = map(int, box.xyxy[0])
                x1, y1 = max(0, x1), max(0, y1)
                x2, y2 = min(w, x2), min(h, y2)
                bw, bh = x2 - x1, y2 - y1
                area_ratio = (bw * bh) / frame_area
                if bw < 40 or bh < 40 or area_ratio > 0.45:
                    continue
                candidate = [x1, y1, x2, y2]
                if any(_box_center_inside(hb, candidate) or _box_center_inside(candidate, hb) for hb in haar_boxes):
                    yolo_boxes.append(candidate)
        if yolo_boxes:
            return yolo_boxes

    return haar_boxes


def _extract_landmarks(img_bgr: np.ndarray):
    _init_liveness_detector()
    rgb = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
    if _mp_face_mesh is not None:
        res = _mp_face_mesh.process(rgb)
        if res and res.multi_face_landmarks:
            return res.multi_face_landmarks[0].landmark
    if _mp_landmarker is not None:
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        res = _mp_landmarker.detect(mp_image)
        if res and res.face_landmarks:
            return res.face_landmarks[0]
    return None


def _compute_ear(pts: np.ndarray, indices: list[int]) -> float:
    p1, p2, p3, p4, p5, p6 = [pts[i] for i in indices]
    v1 = float(np.linalg.norm(p2 - p6))
    v2 = float(np.linalg.norm(p3 - p5))
    h = float(np.linalg.norm(p1 - p4))
    if h <= 1e-6:
        return 0.0
    return (v1 + v2) / (2.0 * h)


def _analyze_liveness(img_bgr: np.ndarray, face_bbox: Optional[list[int]] = None) -> dict:
    h, w = img_bgr.shape[:2]
    landmarks = _extract_landmarks(img_bgr)

    if landmarks is None or len(landmarks) < 388:
        return {
            "ear": 0.0,
            "blink_detected": False,
            "yaw": 0.0,
            "pitch": 0.0,
            "laplacian_var": 0.0,
            "glare_ratio": 0.0,
            "is_live_frame": False,
        }

    pts = np.array([[lm.x * w, lm.y * h] for lm in landmarks], dtype=np.float32)

    left_ear = _compute_ear(pts, LEFT_EYE_IDX)
    right_ear = _compute_ear(pts, RIGHT_EYE_IDX)
    ear = (left_ear + right_ear) / 2.0
    blink_detected = ear < EAR_BLINK_THRESHOLD

    left_eye_outer = pts[33]
    right_eye_outer = pts[263]
    nose_tip = pts[1]
    chin = pts[152]

    mid_eye = (left_eye_outer + right_eye_outer) / 2.0
    eye_dist = max(1e-5, float(np.linalg.norm(right_eye_outer - left_eye_outer)))
    ratio_yaw = (float(nose_tip[0]) - float(mid_eye[0])) / (eye_dist * 0.5)
    yaw = float(np.degrees(np.arcsin(np.clip(ratio_yaw, -1.0, 1.0))))

    vertical_span = max(1e-5, float(chin[1]) - float(mid_eye[1]))
    ratio_pitch = ((float(nose_tip[1]) - float(mid_eye[1])) / vertical_span) - 0.42
    pitch = float(np.degrees(np.arctan2(ratio_pitch, 0.5)))

    crop = _crop_with_padding(img_bgr, face_bbox, padding=10) if face_bbox else img_bgr
    if crop.size == 0:
        crop = img_bgr
    gray_crop = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    laplacian_var = float(cv2.Laplacian(gray_crop, cv2.CV_64F).var())
    glare_ratio = float(np.mean(gray_crop >= 248))
    passive_ok = (laplacian_var >= MIN_LAPLACIAN_VAR) and (glare_ratio <= MAX_GLARE_RATIO)

    return {
        "ear": round(ear, 3),
        "blink_detected": bool(blink_detected),
        "yaw": round(yaw, 1),
        "pitch": round(pitch, 1),
        "laplacian_var": round(laplacian_var, 1),
        "glare_ratio": round(glare_ratio, 3),
        "is_live_frame": bool(passive_ok),
    }


def _match_against_known(
    engine: SistemWajahTrainFolder, query_vec: np.ndarray, known_faces: list[dict]
) -> tuple[Optional[int], float, bool]:
    best_student_id: Optional[int] = None
    min_dist = float("inf")

    for entry in known_faces:
        emb = entry.get("embedding")
        sid = entry.get("student_id")
        if not emb or sid is None:
            continue
        db_vec = np.array(emb, dtype=np.float32)
        db_norm = np.linalg.norm(db_vec)
        if db_norm == 0:
            continue
        db_vec = db_vec / db_norm
        sim = float(np.dot(query_vec, db_vec))
        dist = 1.0 - sim
        if dist < min_dist:
            min_dist = dist
            best_student_id = int(sid)

    if best_student_id is None:
        return None, 0.0, False

    similarity = max(0.0, min(1.0, 1.0 - min_dist))
    matched = min_dist < engine.threshold
    return (best_student_id if matched else None), round(similarity, 4), matched


def _parse_json_list(raw: Optional[str], field_name: str) -> list[dict]:
    if not raw:
        return []
    try:
        loaded = json.loads(raw)
        return loaded if isinstance(loaded, list) else []
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=422, detail=f"Format {field_name} tidak valid.") from exc


@app.get("/health")
def health():
    engine = get_engine()
    total_embeddings = sum(len(vecs) for vecs in engine.database_wajah.values())
    return {
        "status": "online",
        "model": MODEL_DISPLAY_NAME,
        "model_version": MODEL_VERSION,
        "loaded_identities": len(engine.database_wajah),
        "total_embeddings": total_embeddings,
        "liveness_enabled": (_mp_face_mesh is not None or _mp_landmarker is not None),
    }


def _sanitize_folder_name(raw: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", raw).strip().strip(".")
    return cleaned or "unknown_student"


@app.post("/register")
async def register_face(
    photo: UploadFile = File(...),
    student_id: Optional[int] = Form(None),
    label: Optional[str] = Form(None),
    nim: Optional[str] = Form(None),
):
    img = _decode_image(await photo.read())
    engine = get_engine()

    h, w = img.shape[:2]
    boxes = _detect_face_boxes(engine, img)
    if boxes:
        best_box = max(boxes, key=lambda b: (b[2] - b[0]) * (b[3] - b[1]))
        crop = _crop_with_padding(img, best_box)
        if crop.size == 0:
            crop = img
    else:
        best_box = [0, 0, w, h]
        crop = img

    vec = engine._ekstrak_norm_embedding(crop)
    if vec is None:
        raise HTTPException(status_code=422, detail="Gagal mengekstrak embedding wajah.")

    raw_identity = (label or "").strip() or (nim or "").strip() or (
        f"student_{student_id}" if student_id is not None else ""
    )
    saved_path = None
    if raw_identity:
        folder_name = _sanitize_folder_name(raw_identity)
        train_root = os.path.abspath(engine.folder_train)
        target_dir = os.path.abspath(os.path.join(train_root, folder_name))
        if target_dir.startswith(train_root + os.sep):
            os.makedirs(target_dir, exist_ok=True)
            filename = f"web_{int(time.time() * 1000)}.jpg"
            saved_path = os.path.join(target_dir, filename)
            cv2.imwrite(saved_path, crop)

        engine.database_wajah.setdefault(folder_name, []).append(vec)
        print(
            f"[AI-API] /register -> saved={saved_path} | cache_key={folder_name} "
            f"(total_vec={len(engine.database_wajah[folder_name])}, total_identitas={len(engine.database_wajah)})"
        )

    return {
        "student_id": student_id,
        "label": raw_identity or None,
        "saved_path": saved_path,
        "embedding": [float(v) for v in vec.tolist()],
        "dimension": int(vec.shape[0]),
        "bbox": best_box,
        "model_version": MODEL_VERSION,
        "loaded_identities": len(engine.database_wajah),
        "total_embeddings": sum(len(v) for v in engine.database_wajah.values()),
    }


@app.post("/recognize")
async def recognize_faces(
    photo: UploadFile = File(...),
    session_id: Optional[int] = Form(None),
    known_faces: Optional[str] = Form(None),
    student_map: Optional[str] = Form(None),
):
    started = time.perf_counter()
    img = _decode_image(await photo.read())
    engine = get_engine()

    gray_frame = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    brightness = round(float(np.mean(gray_frame)), 1)
    if brightness < MIN_FRAME_BRIGHTNESS:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        print(f"[AI-API] /recognize -> kualitas ditolak (brightness={brightness})")
        return {
            "session_id": session_id,
            "model_version": MODEL_VERSION,
            "processing_time_ms": elapsed_ms,
            "quality_ok": False,
            "quality_warning": "Wajah terlalu jauh atau pencahayaan kurang",
            "brightness": brightness,
            "liveness": {
                "ear": 0.0,
                "blink_detected": False,
                "yaw": 0.0,
                "pitch": 0.0,
                "is_live_frame": False,
            },
            "faces": [],
        }

    parsed_known = _parse_json_list(known_faces, "known_faces")
    parsed_map = _parse_json_list(student_map, "student_map")
    name_to_id = {}
    id_to_name = {}
    for row in parsed_map:
        if row.get("id") is None:
            continue
        sid_val = int(row["id"])
        if row.get("name"):
            id_to_name[sid_val] = str(row["name"]).strip()
            name_to_id[str(row["name"]).strip().lower()] = sid_val
            name_to_id[_sanitize_folder_name(str(row["name"])).lower()] = sid_val
        if row.get("nim"):
            name_to_id[str(row["nim"]).strip().lower()] = sid_val

    face_boxes = _detect_face_boxes(engine, img)
    valid_boxes = [
        b for b in face_boxes
        if (b[2] - b[0]) >= MIN_FACE_SIZE_PX and (b[3] - b[1]) >= MIN_FACE_SIZE_PX
    ]

    if face_boxes and not valid_boxes:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        print(f"[AI-API] /recognize -> wajah terlalu kecil (< {MIN_FACE_SIZE_PX}px)")
        return {
            "session_id": session_id,
            "model_version": MODEL_VERSION,
            "processing_time_ms": elapsed_ms,
            "quality_ok": False,
            "quality_warning": "Wajah terlalu jauh atau pencahayaan kurang",
            "brightness": brightness,
            "liveness": {
                "ear": 0.0,
                "blink_detected": False,
                "yaw": 0.0,
                "pitch": 0.0,
                "is_live_frame": False,
            },
            "faces": [],
        }

    primary_box = (
        max(valid_boxes, key=lambda b: (b[2] - b[0]) * (b[3] - b[1])) if valid_boxes else None
    )
    liveness = _analyze_liveness(img, primary_box) if primary_box else {
        "ear": 0.0,
        "blink_detected": False,
        "yaw": 0.0,
        "pitch": 0.0,
        "laplacian_var": 0.0,
        "glare_ratio": 0.0,
        "is_live_frame": False,
    }

    faces = []
    log_items = []
    primary_name_for_log = "NoFace"

    for bbox in valid_boxes:
        crop = _crop_with_padding(img, bbox)
        if crop.size == 0:
            continue

        vec = engine._ekstrak_norm_embedding(crop)
        if vec is None:
            continue

        db_sid, db_score, db_matched = (
            _match_against_known(engine, vec, parsed_known)
            if parsed_known
            else (None, 0.0, False)
        )

        name, folder_score, folder_matched = engine.cari_nama_terdekat(vec)
        folder_score = round(float(folder_score), 4)
        folder_sid = None
        if folder_matched:
            if name.isdigit():
                folder_sid = int(name)
            else:
                folder_sid = name_to_id.get(name.strip().lower())

        if db_matched and (not folder_matched or db_score >= folder_score):
            student_id, score, matched = db_sid, db_score, True
            detected_label = id_to_name.get(db_sid, f"student_id={db_sid}")
        elif folder_matched and folder_sid is not None:
            student_id, score, matched = folder_sid, folder_score, True
            detected_label = name
        else:
            student_id, score, matched = None, max(db_score, folder_score), False
            detected_label = name

        if bbox == primary_box:
            primary_name_for_log = detected_label

        status_label = "matched" if matched and student_id is not None else "unknown"
        log_items.append(f"{detected_label} ({score * 100:.1f}%, {status_label})")
        faces.append(
            {
                "bbox": bbox,
                "candidate_student_id": student_id,
                "similarity_score": score,
                "status": status_label,
            }
        )

    if valid_boxes:
        print(
            f"[LIVENESS] {primary_name_for_log} | EAR:{liveness['ear']:.2f} | "
            f"Yaw:{liveness['yaw']:.1f} | Pitch:{liveness['pitch']:.1f}"
        )
    if log_items:
        print(f"[AI-API] /recognize -> {len(faces)} wajah: {', '.join(log_items)}")
    else:
        print("[AI-API] /recognize -> 0 wajah terdeteksi")

    elapsed_ms = int((time.perf_counter() - started) * 1000)
    return {
        "session_id": session_id,
        "model_version": MODEL_VERSION,
        "processing_time_ms": elapsed_ms,
        "quality_ok": True,
        "quality_warning": None,
        "brightness": brightness,
        "liveness": liveness,
        "faces": faces,
    }


if __name__ == "__main__":
    uvicorn.run(
        "api:app",
        host=os.getenv("AI_HOST", "0.0.0.0"),
        port=int(os.getenv("AI_PORT", "8001")),
        reload=False,
    )
