import os
from collections import Counter, deque
import cv2
import numpy as np
from ultralytics import YOLO
from deepface import DeepFace


class SistemWajahTrainFolder:
    def __init__(
        self,
        model_path,
        folder_train="train",
        threshold=0.75,
        max_foto_per_orang=None,
        top_k_cocok=2,
    ):
        print(f"[INFO] Memuat model YOLOv11 dari: {model_path}")
        self.yolo_model = YOLO(model_path)
        self.folder_train = folder_train
        self.threshold = threshold
        self.max_foto_per_orang = max_foto_per_orang
        self.top_k_cocok = top_k_cocok
        # Format: { "NamaOrang": [vec1_norm, vec2_norm, ...] }
        self.database_wajah = {}
        self.muat_dari_subfolder_train()

    def _ekstrak_norm_embedding(self, img_input):
        """Mengekstrak embedding ArcFace dan menormalisasinya (L2 norm)."""
        obj = DeepFace.represent(
            img_path=img_input,
            model_name="ArcFace",
            enforce_detection=False,
        )
        if not obj or "embedding" not in obj[0]:
            return None

        vec = np.array(obj[0]["embedding"], dtype=np.float32)
        norm = np.linalg.norm(vec)
        if norm == 0:
            return None
        return vec / norm

    def muat_dari_subfolder_train(self):
        """
        Membaca subfolder nama orang di dalam folder 'train' (mengabaikan 'images' dan 'labels')
        dan memuat foto valid per orang secara sama rata.
        """
        if not os.path.exists(self.folder_train):
            print(f"[ERROR] Folder '{self.folder_train}' tidak ditemukan.")
            return

        folder_diabaikan = {"images", "labels", "__pycache__"}
        format_valid = (".jpg", ".jpeg", ".png", ".webp")

        print(f"[INFO] Memindai subfolder orang di dalam '{self.folder_train}'...")
        jumlah_orang = 0

        for item in sorted(os.listdir(self.folder_train)):
            if item in folder_diabaikan:
                continue

            path_orang = os.path.join(self.folder_train, item)
            if not os.path.isdir(path_orang):
                continue

            nama_orang = item
            vectors_orang = []

            for file_foto in sorted(os.listdir(path_orang)):
                if not file_foto.lower().endswith(format_valid):
                    continue

                path_foto = os.path.join(path_orang, file_foto)
                try:
                    norm_vec = self._ekstrak_norm_embedding(path_foto)
                    if norm_vec is not None:
                        vectors_orang.append(norm_vec)
                        if (
                            self.max_foto_per_orang is not None
                            and len(vectors_orang) >= self.max_foto_per_orang
                        ):
                            break
                except Exception:
                    continue

            if vectors_orang:
                self.database_wajah[nama_orang] = vectors_orang
                print(f"  [SUKSES] {nama_orang}: {len(vectors_orang)} foto dimuat")
                jumlah_orang += 1
            else:
                print(f"  [PERINGATAN] Tidak ada foto valid untuk '{nama_orang}'.")

        print(f"[INFO] Total {jumlah_orang} nama berhasil dimuat ke database.\n")

    def cari_nama_terdekat(self, query_vector):
        """
        Mencocokkan embedding wajah di kamera dengan database menggunakan rata-rata top-K
        cosine similarity per orang, lalu menguji jarak kosinus terhadap threshold.
        """
        if not self.database_wajah:
            return "Unknown", 0.0, False

        q_vec = np.array(query_vector, dtype=np.float32)
        q_norm = np.linalg.norm(q_vec)
        if q_norm == 0:
            return "Unknown", 0.0, False
        q_vec = q_vec / q_norm

        best_match = "Unknown"
        best_sim = -1.0

        for nama, list_db_vector in self.database_wajah.items():
            sims = [float(np.dot(q_vec, db_vec)) for db_vec in list_db_vector]
            sims.sort(reverse=True)
            k = min(self.top_k_cocok, len(sims))
            avg_sim = sum(sims[:k]) / k

            if avg_sim > best_sim:
                best_sim = avg_sim
                best_match = nama

        similarity = max(0.0, min(1.0, best_sim))
        min_dist = 1.0 - similarity

        if min_dist < self.threshold:
            return best_match, similarity, True
        return "Unknown", similarity, False

    def jalankan_kamera(
        self,
        conf_yolo=0.72,
        min_lebar_box=55,
        min_tinggi_box=55,
        batas_blur=20.0,
        padding=40,
        alpha_box=0.35,
        riwayat_frame=12,
        proses_tiap_n_frame=2,
        frame_lepas_kunci=14,
        toleransi_box_hilang=12,
        toleransi_hilang_frame=14,
    ):
        cap = cv2.VideoCapture(0)
        if not cap.isOpened():
            print("[ERROR] Kamera tidak dapat diakses.")
            return

        print("[INFO] Kamera aktif! Posisikan wajah dengan jelas di tengah frame. Tekan 'q' untuk keluar.")
        riwayat_nama = deque(maxlen=riwayat_frame)
        counter_frame = 0
        frame_tanpa_wajah = 0

        box_halus = None
        nama_terkunci = None
        skor_terakhir = 0.0
        sisa_frame_kunci = 0

        teks_tampil = "Unknown"
        warna_box = (0, 0, 255)

        while cap.isOpened():
            ret, frame = cap.read()
            if not ret:
                break

            counter_frame += 1
            jalankan_arcface = (counter_frame % proses_tiap_n_frame == 0)

            results = self.yolo_model(frame, conf=conf_yolo, iou=0.3, verbose=False)

            ada_wajah = False
            for r in results:
                boxes = r.boxes
                if len(boxes) > 0:
                    best_box = max(boxes, key=lambda b: float(b.conf[0]))
                    rx1, ry1, rx2, ry2 = map(int, best_box.xyxy[0])

                    h, w, _ = frame.shape
                    rx1 = max(0, rx1)
                    ry1 = max(0, ry1)
                    rx2 = min(w, rx2)
                    ry2 = min(h, ry2)

                    if (rx2 - rx1) < min_lebar_box or (ry2 - ry1) < min_tinggi_box:
                        continue

                    ada_wajah = True
                    frame_tanpa_wajah = 0

                    raw_box = np.array([rx1, ry1, rx2, ry2], dtype=np.float32)
                    if box_halus is None:
                        box_halus = raw_box
                    else:
                        box_halus = alpha_box * raw_box + (1.0 - alpha_box) * box_halus

                    x1, y1, x2, y2 = map(int, box_halus)
                    x1 = max(0, min(w - 1, x1))
                    y1 = max(0, min(h - 1, y1))
                    x2 = max(x1 + 1, min(w, x2))
                    y2 = max(y1 + 1, min(h, y2))

                    x1_pad = max(0, x1 - padding)
                    y1_pad = max(0, y1 - padding)
                    x2_pad = min(w, x2 + padding)
                    y2_pad = min(h, y2 + padding)

                    wajah_crop = frame[y1_pad:y2_pad, x1_pad:x2_pad]

                    if jalankan_arcface and wajah_crop.size > 0:
                        gray = cv2.cvtColor(wajah_crop, cv2.COLOR_BGR2GRAY)
                        ketajaman = cv2.Laplacian(gray, cv2.CV_64F).var()
                        if ketajaman >= batas_blur:
                            try:
                                query_vector = self._ekstrak_norm_embedding(wajah_crop)
                                if query_vector is not None:
                                    nama_pred, skor, dikenali = self.cari_nama_terdekat(query_vector)
                                    if dikenali:
                                        riwayat_nama.append(nama_pred)
                                        if nama_terkunci is None or nama_pred == nama_terkunci:
                                            skor_terakhir = skor
                                    else:
                                        riwayat_nama.append("Unknown")
                            except Exception:
                                pass

                    nama_dominan = None
                    if riwayat_nama:
                        terbanyak, jumlah = Counter(riwayat_nama).most_common(1)[0]
                        if terbanyak != "Unknown" and jumlah >= 2:
                            nama_dominan = terbanyak

                    if nama_terkunci is not None:
                        if nama_dominan == nama_terkunci:
                            sisa_frame_kunci = frame_lepas_kunci
                        elif nama_dominan is not None and nama_dominan != nama_terkunci:
                            sisa_frame_kunci -= 1
                            if sisa_frame_kunci <= 0 and list(riwayat_nama)[-2:] == [nama_dominan] * 2:
                                nama_terkunci = nama_dominan
                                skor_terakhir = skor
                                riwayat_nama.clear()
                                riwayat_nama.extend([nama_dominan] * 2)
                                sisa_frame_kunci = frame_lepas_kunci
                        else:
                            # Saat dongak/geleng sesaat, pertahankan nama pemiliknya agar tidak jadi Unknown
                            sisa_frame_kunci -= 1
                            if sisa_frame_kunci <= 0:
                                sisa_frame_kunci = 5
                    else:
                        if nama_dominan is not None:
                            nama_terkunci = nama_dominan
                            sisa_frame_kunci = frame_lepas_kunci

                    if nama_terkunci is not None:
                        teks_tampil = f"{nama_terkunci} ({skor_terakhir:.2f})"
                        warna_box = (0, 255, 0)
                    else:
                        teks_tampil = f"Unknown ({skor_terakhir:.2f})"
                        warna_box = (0, 0, 255)

                    cv2.rectangle(frame, (x1, y1), (x2, y2), warna_box, 2)
                    text_y = y1 - 10 if y1 - 10 > 20 else y1 + 25
                    cv2.putText(
                        frame,
                        teks_tampil,
                        (x1, text_y),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.65,
                        warna_box,
                        2,
                    )
                    break

            if not ada_wajah:
                frame_tanpa_wajah += 1

                # Tahan bounding box sementara saat geleng/dongak beberapa frame agar tidak kedip
                if box_halus is not None and frame_tanpa_wajah <= toleransi_box_hilang:
                    h, w, _ = frame.shape
                    x1, y1, x2, y2 = map(int, box_halus)
                    x1 = max(0, min(w - 1, x1))
                    y1 = max(0, min(h - 1, y1))
                    x2 = max(x1 + 1, min(w, x2))
                    y2 = max(y1 + 1, min(h, y2))

                    cv2.rectangle(frame, (x1, y1), (x2, y2), warna_box, 2)
                    text_y = y1 - 10 if y1 - 10 > 20 else y1 + 25
                    cv2.putText(
                        frame,
                        teks_tampil,
                        (x1, text_y),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.65,
                        warna_box,
                        2,
                    )

                if frame_tanpa_wajah >= toleransi_hilang_frame:
                    box_halus = None
                    nama_terkunci = None
                    sisa_frame_kunci = 0
                    skor_terakhir = 0.0
                    riwayat_nama.clear()
                    teks_tampil = "Unknown"
                    warna_box = (0, 0, 255)

            cv2.imshow("YOLOv11 + ArcFace", frame)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break

        cap.release()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    model_best_path = "runs/detect/model_wajah_roboflow/weights/best.pt"
    sistem = SistemWajahTrainFolder(
        model_path=model_best_path,
        folder_train="train",
        threshold=0.75,
        max_foto_per_orang=None,
        top_k_cocok=2,
    )
    sistem.jalankan_kamera(
        conf_yolo=0.72,
        min_lebar_box=55,
        min_tinggi_box=55,
        batas_blur=20.0,
        padding=10,
        alpha_box=0.35,
        riwayat_frame=12,
        proses_tiap_n_frame=2,
        frame_lepas_kunci=5,
        toleransi_box_hilang=12,
        toleransi_hilang_frame=14,
    )