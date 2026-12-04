import { useCallback, useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { Camera, CameraOff, RefreshCw, FlipHorizontal2, AlertTriangle, Video } from 'lucide-react';

export interface WebcamSnapshot {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
}

interface WebcamCaptureProps {
  onCapture: (file: File, previewUrl: string) => void;
  captureLabel?: string;
  disabled?: boolean;
  autoScanEnabled?: boolean;
  autoScanIntervalSec?: number;
  onAutoScanChange?: (enabled: boolean) => void;
  showAutoScanToggle?: boolean;
  onActiveChange?: (active: boolean) => void;
  captureSnapshotRef?: MutableRefObject<(() => Promise<WebcamSnapshot | null>) | null>;
  overlay?: ReactNode;
  showCaptureButton?: boolean;
}

export function WebcamCapture({
  onCapture,
  captureLabel = 'Ambil Foto',
  disabled = false,
  autoScanEnabled = false,
  autoScanIntervalSec = 5,
  onAutoScanChange,
  showAutoScanToggle = false,
  onActiveChange,
  captureSnapshotRef,
  overlay,
  showCaptureButton = true,
}: WebcamCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [isActive, setIsActive] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [mirrored, setMirrored] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [countdown, setCountdown] = useState<number>(autoScanIntervalSec);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsActive(false);
  }, []);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      setError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError(
          'Browser tidak mendukung akses kamera atau halaman tidak dibuka melalui HTTPS / localhost.'
        );
        return;
      }

      setIsStarting(true);
      stopCamera();

      try {
        const constraints: MediaStreamConstraints = {
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        setIsActive(true);

        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = allDevices.filter((d) => d.kind === 'videoinput');
        setDevices(videoDevices);
        if (!deviceId && videoDevices[0]) {
          setSelectedDeviceId(videoDevices[0].deviceId);
        }
      } catch (err) {
        const domErr = err as DOMException;
        if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
          setError(
            'Izin kamera ditolak oleh browser. Klik ikon gembok/kamera di address bar lalu izinkan akses kamera.'
          );
        } else if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
          setError('Perangkat kamera tidak ditemukan pada komputer/perangkat ini.');
        } else if (domErr?.name === 'NotReadableError') {
          setError('Kamera sedang digunakan oleh aplikasi lain. Tutup aplikasi tersebut lalu coba lagi.');
        } else {
          setError(domErr?.message || 'Gagal membuka kamera.');
        }
      } finally {
        setIsStarting(false);
      }
    },
    [stopCamera]
  );

  useEffect(() => {
    onActiveChange?.(isActive);
  }, [isActive, onActiveChange]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const captureSnapshot = useCallback((): Promise<WebcamSnapshot | null> => {
    return new Promise((resolve) => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || !isActive || video.videoWidth === 0) {
        resolve(null);
        return;
      }

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }

      ctx.save();
      if (mirrored) {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.restore();

      const width = canvas.width;
      const height = canvas.height;
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(null);
            return;
          }
          const file = new File([blob], `webcam-${Date.now()}.jpg`, { type: 'image/jpeg' });
          const previewUrl = URL.createObjectURL(blob);
          resolve({ file, previewUrl, width, height });
        },
        'image/jpeg',
        0.9
      );
    });
  }, [isActive, mirrored]);

  useEffect(() => {
    if (!captureSnapshotRef) return;
    captureSnapshotRef.current = isActive ? captureSnapshot : null;
    return () => {
      captureSnapshotRef.current = null;
    };
  }, [captureSnapshotRef, captureSnapshot, isActive]);

  const captureFrame = useCallback(async () => {
    const snap = await captureSnapshot();
    if (snap) {
      onCapture(snap.file, snap.previewUrl);
    }
  }, [captureSnapshot, onCapture]);

  useEffect(() => {
    if (!isActive || !autoScanEnabled || disabled) {
      setCountdown(autoScanIntervalSec);
      return;
    }

    const timer = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          captureFrame();
          return autoScanIntervalSec;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isActive, autoScanEnabled, autoScanIntervalSec, disabled, captureFrame]);

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 aspect-video flex items-center justify-center shadow-inner">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`h-full w-full object-cover ${mirrored ? '-scale-x-100' : ''} ${
            isActive ? 'block' : 'hidden'
          }`}
        />

        {!isActive && (
          <div className="flex flex-col items-center justify-center p-6 text-center max-w-sm bg-slate-50 w-full h-full">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white border border-slate-200 text-indigo-600 shadow-xs">
              <Video className="h-7 w-7" />
            </div>
            <p className="text-sm font-semibold text-slate-900">Kamera Belum Aktif</p>
            <p className="mt-1 text-xs text-slate-500">
              Aktifkan webcam untuk memulai pemindaian wajah biometrik.
            </p>
            <button
              type="button"
              onClick={() => startCamera(selectedDeviceId || undefined)}
              disabled={isStarting}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition cursor-pointer"
            >
              <Camera className="h-4 w-4" />
              {isStarting ? 'Membuka Kamera...' : 'Nyalakan Kamera'}
            </button>
          </div>
        )}

        {isActive && overlay}

        {isActive && autoScanEnabled && (
          <div className="absolute top-3 left-3 inline-flex items-center gap-2 rounded-full bg-emerald-500 px-3 py-1 text-xs font-semibold text-white shadow">
            <span className="h-2 w-2 rounded-full bg-white animate-ping" />
            Auto-scan aktif ({countdown}d)
          </div>
        )}

        <canvas ref={canvasRef} className="hidden" />
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {isActive ? (
            <>
              {showCaptureButton && (
                <button
                  type="button"
                  onClick={captureFrame}
                  disabled={disabled}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition cursor-pointer"
                >
                  <Camera className="h-4 w-4" />
                  {captureLabel}
                </button>
              )}
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition cursor-pointer"
              >
                <CameraOff className="h-4 w-4 text-rose-500" />
                Matikan
              </button>
              <button
                type="button"
                onClick={() => setMirrored((m) => !m)}
                title="Mirror kamera"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition cursor-pointer"
              >
                <FlipHorizontal2 className="h-4 w-4 text-indigo-600" />
                Mirror
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => startCamera(selectedDeviceId || undefined)}
              disabled={isStarting}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-indigo-600 ${isStarting ? 'animate-spin' : ''}`} />
              Coba Buka Kamera
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {devices.length > 1 && (
            <select
              value={selectedDeviceId}
              onChange={(e) => {
                setSelectedDeviceId(e.target.value);
                if (isActive) startCamera(e.target.value);
              }}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-600 focus:outline-none"
            >
              {devices.map((d, idx) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Kamera ${idx + 1}`}
                </option>
              ))}
            </select>
          )}

          {showAutoScanToggle && isActive && onAutoScanChange && (
            <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoScanEnabled}
                onChange={(e) => onAutoScanChange(e.target.checked)}
                className="accent-indigo-600 rounded"
              />
              Auto-Scan ({autoScanIntervalSec}s)
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
