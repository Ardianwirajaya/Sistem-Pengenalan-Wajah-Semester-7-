import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Plus,
  ScanFace,
  Users,
  XCircle,
  Lock,
  Sparkles,
  Clock,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { WebcamCapture, type WebcamSnapshot } from '../components/WebcamCapture';
import type { AttendanceSession, ClassSchedule, LivenessMetrics } from '../types/api';

const HOLD_DURATION_MS = 5000;
const UNKNOWN_FAIL_DURATION_MS = 5000;
const LOOP_DELAY_MS = 500;
const SUCCESS_COOLDOWN_MS = 3500;
const FAIL_COOLDOWN_MS = 3000;
const EAR_DROP_DELTA = 0.05;
const YAW_DELTA_DEG = 7;
const PITCH_DELTA_DEG = 5;
const MAX_BRIEF_MISSES = 3;

interface LivenessBaseline {
  ear: number;
  yaw: number;
  pitch: number;
}

function evaluateLivenessStep(
  existingBaseline: LivenessBaseline | null,
  alreadyVerified: boolean,
  metrics?: LivenessMetrics | null
): { initialLiveness: LivenessBaseline | null; livenessVerified: boolean } {
  if (!metrics || metrics.ear <= 0) {
    return { initialLiveness: existingBaseline, livenessVerified: alreadyVerified };
  }

  const initialLiveness = existingBaseline ?? {
    ear: metrics.ear,
    yaw: metrics.yaw,
    pitch: metrics.pitch,
  };

  const earDrop = initialLiveness.ear - metrics.ear;
  const yawDelta = Math.abs(metrics.yaw - initialLiveness.yaw);
  const pitchDelta = Math.abs(metrics.pitch - initialLiveness.pitch);

  const triggered =
    Boolean(metrics.blink_detected) ||
    earDrop >= EAR_DROP_DELTA ||
    yawDelta >= YAW_DELTA_DEG ||
    pitchDelta >= PITCH_DELTA_DEG;

  return {
    initialLiveness,
    livenessVerified: alreadyVerified || triggered,
  };
}

interface FaceVoteEntry {
  studentId: number;
  name: string;
  nim: string;
  count: number;
  bestScore: number;
}

interface StableMatchState {
  studentId: number;
  name: string;
  nim: string;
  score: number;
  startedAt: number;
  votes: Record<number, FaceVoteEntry>;
  initialLiveness: LivenessBaseline | null;
  livenessVerified: boolean;
}

type ScanOutcome =
  | {
      kind: 'success';
      studentName: string;
      studentNim: string;
      statusLabel: string;
      recordedAt: string;
      until: number;
    }
  | { kind: 'failed'; message: string; until: number };

function ProgressRing({ progress, size = 76 }: { progress: number; size?: number }) {
  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.max(0, Math.min(100, progress)) / 100) * circumference;

  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke="#e2e8f0"
        strokeWidth={stroke}
        fill="transparent"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke="url(#biometricRingGrad)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        fill="transparent"
        className="transition-all duration-150"
      />
      <defs>
        <linearGradient id="biometricRingGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#4f46e5" />
          <stop offset="100%" stopColor="#0ea5e9" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function RecognitionPage() {
  const [openSessions, setOpenSessions] = useState<AttendanceSession[]>([]);
  const [schedules, setSchedules] = useState<ClassSchedule[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [activeSessionDetail, setActiveSessionDetail] = useState<AttendanceSession | null>(null);

  // Form buka sesi baru
  const [showNewSession, setShowNewSession] = useState(false);
  const [newScheduleId, setNewScheduleId] = useState('');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newLateLimit, setNewLateLimit] = useState(15);
  const [creatingSession, setCreatingSession] = useState(false);
  const [closingSession, setClosingSession] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  // State kamera & pemindaian otomatis
  const [cameraActive, setCameraActive] = useState(false);
  const captureSnapshotRef = useRef<(() => Promise<WebcamSnapshot | null>) | null>(null);
  const stableMatchRef = useRef<StableMatchState | null>(null);
  const missCountRef = useRef<number>(0);
  const unknownStartedAtRef = useRef<number | null>(null);
  const outcomeUntilRef = useRef<number>(0);

  const [stableMatch, setStableMatch] = useState<StableMatchState | null>(null);
  const [unknownHoldActive, setUnknownHoldActive] = useState(false);
  const [scanOutcome, setScanOutcome] = useState<ScanOutcome | null>(null);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [error, setError] = useState<string | null>(null);

  const loadSessionDetail = useCallback(async (sessionId: number) => {
    try {
      const detail = await api.getAttendanceSession(sessionId);
      setActiveSessionDetail(detail);
    } catch {
      // Abaikan error refresh sementara
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    try {
      const [sessionsRes, schedulesRes] = await Promise.all([
        api.getAttendanceSessions({ status: 'open' }),
        api.getClassSchedules(),
      ]);

      setOpenSessions(sessionsRes.data);
      setSchedules(schedulesRes);

      setSelectedSessionId((prev) =>
        prev || (sessionsRes.data.length > 0 ? String(sessionsRes.data[0].id) : '')
      );
      setNewScheduleId((prev) =>
        prev || (schedulesRes.length > 0 ? String(schedulesRes[0].id) : '')
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data sesi dan jadwal.');
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (!selectedSessionId) {
      setActiveSessionDetail(null);
      return;
    }
    loadSessionDetail(Number(selectedSessionId));
  }, [selectedSessionId, loadSessionDetail]);

  // Real-time ticker untuk cincin progres 5 detik & jeda cooldown
  useEffect(() => {
    if (!cameraActive) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNowTs(now);
      if (outcomeUntilRef.current > 0 && now >= outcomeUntilRef.current) {
        outcomeUntilRef.current = 0;
        setScanOutcome(null);
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [cameraActive]);

  // Loop pemindaian biometrik otomatis saat kamera aktif
  useEffect(() => {
    if (!cameraActive || !selectedSessionId) {
      stableMatchRef.current = null;
      missCountRef.current = 0;
      unknownStartedAtRef.current = null;
      outcomeUntilRef.current = 0;
      setStableMatch(null);
      setUnknownHoldActive(false);
      setScanOutcome(null);
      return;
    }

    let cancelled = false;
    const sessionId = Number(selectedSessionId);
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    const runLoop = async () => {
      while (!cancelled) {
        if (Date.now() < outcomeUntilRef.current) {
          await sleep(200);
          continue;
        }

        const captureFn = captureSnapshotRef.current;
        if (!captureFn) {
          await sleep(250);
          continue;
        }

        const snap = await captureFn();
        if (!snap || cancelled) {
          if (snap?.previewUrl) URL.revokeObjectURL(snap.previewUrl);
          await sleep(300);
          continue;
        }

        try {
          const previewRes = await api.submitRecognition(sessionId, snap.file, { record: false });
          if (cancelled) break;

          const resList = previewRes.results || [];
          const liveness = previewRes.liveness;
          const matchedFaces = resList.filter(
            (r) => r.status === 'matched' && r.candidate_student_id && r.candidate_student
          );
          const primary = matchedFaces.sort(
            (a, b) => (b.similarity_score ?? 0) - (a.similarity_score ?? 0)
          )[0];

          const finalizeScan = async (finalState: StableMatchState) => {
            missCountRef.current = 0;
            stableMatchRef.current = null;
            setStableMatch(null);

            if (!finalState.livenessVerified) {
              const until = Date.now() + FAIL_COOLDOWN_MS;
              outcomeUntilRef.current = until;
              setScanOutcome({
                kind: 'failed',
                message: 'Verifikasi liveness gagal, gunakan wajah asli',
                until,
              });
              setNowTs(Date.now());
              return;
            }

            try {
              const recordedRes = await api.submitRecognition(sessionId, snap.file, {
                record: true,
                auto_record: true,
                student_id: finalState.studentId,
                liveness_verified: true,
              });
              if (cancelled) return;

              const savedRecord = recordedRes.attendance_records?.[0];
              const savedStatus = savedRecord?.status || 'Hadir';
              const recordedAt = savedRecord?.confirmed_at
                ? new Date(savedRecord.confirmed_at).toLocaleTimeString('id-ID')
                : new Date().toLocaleTimeString('id-ID');

              setError(null);
              const until = Date.now() + SUCCESS_COOLDOWN_MS;
              outcomeUntilRef.current = until;
              setScanOutcome({
                kind: 'success',
                studentName: finalState.name,
                studentNim: finalState.nim,
                statusLabel: savedStatus === 'present' ? 'Hadir' : savedStatus,
                recordedAt,
                until,
              });
              setNowTs(Date.now());

              await loadSessionDetail(sessionId);
            } catch (recErr) {
              if (cancelled) return;
              if (recErr instanceof ApiError && recErr.status === 422) {
                const until = Date.now() + FAIL_COOLDOWN_MS;
                outcomeUntilRef.current = until;
                setScanOutcome({
                  kind: 'failed',
                  message: recErr.message || 'Verifikasi liveness gagal, gunakan wajah asli',
                  until,
                });
                setNowTs(Date.now());
              } else {
                throw recErr;
              }
            }
          };

          if (primary && primary.candidate_student_id && primary.candidate_student) {
            missCountRef.current = 0;
            unknownStartedAtRef.current = null;
            setUnknownHoldActive(false);

            const score = primary.similarity_score ?? 0;
            const currentTs = Date.now();
            const existing = stableMatchRef.current;

            const votes: Record<number, FaceVoteEntry> = existing ? { ...existing.votes } : {};
            const prevVote = votes[primary.candidate_student_id];
            votes[primary.candidate_student_id] = {
              studentId: primary.candidate_student_id,
              name: primary.candidate_student.name,
              nim: primary.candidate_student.nim,
              count: (prevVote?.count ?? 0) + 1,
              bestScore: Math.max(prevVote?.bestScore ?? 0, score),
            };

            const winner = Object.values(votes).sort(
              (a, b) => b.count - a.count || b.bestScore - a.bestScore
            )[0];

            const livenessState = evaluateLivenessStep(
              existing?.initialLiveness ?? null,
              existing?.livenessVerified ?? false,
              liveness
            );

            const updated: StableMatchState = {
              studentId: winner.studentId,
              name: winner.name,
              nim: winner.nim,
              score: winner.bestScore,
              startedAt: existing?.startedAt ?? currentTs,
              votes,
              initialLiveness: livenessState.initialLiveness,
              livenessVerified: livenessState.livenessVerified,
            };
            stableMatchRef.current = updated;
            setStableMatch(updated);

            if (Date.now() - updated.startedAt >= HOLD_DURATION_MS) {
              await finalizeScan(updated);
              if (cancelled) break;
            }
          } else if (stableMatchRef.current && missCountRef.current < MAX_BRIEF_MISSES) {
            // Toleransi 1-2 frame meleset saat pengguna menengok/mengangguk untuk liveness
            missCountRef.current += 1;
            const existing = stableMatchRef.current;
            const livenessState = evaluateLivenessStep(
              existing.initialLiveness,
              existing.livenessVerified,
              liveness
            );
            const updated: StableMatchState = {
              ...existing,
              initialLiveness: livenessState.initialLiveness,
              livenessVerified: livenessState.livenessVerified,
            };
            stableMatchRef.current = updated;
            setStableMatch(updated);

            if (Date.now() - updated.startedAt >= HOLD_DURATION_MS) {
              await finalizeScan(updated);
              if (cancelled) break;
            }
          } else if (resList.length > 0) {
            missCountRef.current = 0;
            stableMatchRef.current = null;
            setStableMatch(null);

            const now = Date.now();
            if (unknownStartedAtRef.current === null) {
              unknownStartedAtRef.current = now;
            }
            setUnknownHoldActive(true);

            if (now - unknownStartedAtRef.current >= UNKNOWN_FAIL_DURATION_MS) {
              unknownStartedAtRef.current = null;
              setUnknownHoldActive(false);

              const until = Date.now() + FAIL_COOLDOWN_MS;
              outcomeUntilRef.current = until;
              setScanOutcome({
                kind: 'failed',
                message: 'Wajah tidak dikenali di database biometrik',
                until,
              });
              setNowTs(Date.now());
            }
          } else {
            missCountRef.current = 0;
            stableMatchRef.current = null;
            unknownStartedAtRef.current = null;
            setStableMatch(null);
            setUnknownHoldActive(false);
          }
        } catch (err) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Gagal terhubung ke layanan pemindaian.');
            stableMatchRef.current = null;
            unknownStartedAtRef.current = null;
            setStableMatch(null);
            setUnknownHoldActive(false);
          }
        } finally {
          URL.revokeObjectURL(snap.previewUrl);
        }

        if (!cancelled) {
          await sleep(LOOP_DELAY_MS);
        }
      }
    };

    runLoop();

    return () => {
      cancelled = true;
    };
  }, [cameraActive, selectedSessionId, loadSessionDetail]);

  const handleCreateSession = async () => {
    if (!newScheduleId || !newDate) return;
    setCreatingSession(true);
    setError(null);
    setSessionNotice(null);
    try {
      const created = await api.createAttendanceSession({
        class_schedule_id: Number(newScheduleId),
        date: newDate,
        batas_terlambat_menit: Number(newLateLimit) || 15,
      });
      setOpenSessions((prev) => [created, ...prev]);
      setSelectedSessionId(String(created.id));
      setShowNewSession(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat sesi presensi.');
    } finally {
      setCreatingSession(false);
    }
  };

  const handleCloseSession = async () => {
    if (!selectedSessionId) return;
    if (
      !window.confirm(
        'Tutup sesi presensi ini? Mahasiswa terdaftar di kelas yang belum melakukan scan akan otomatis berstatus Alpha.'
      )
    ) {
      return;
    }

    setClosingSession(true);
    setError(null);
    setSessionNotice(null);
    try {
      const res = await api.closeAttendanceSession(Number(selectedSessionId));
      setSessionNotice(
        `${res.message} (Hadir: ${res.summary.hadir}, Terlambat: ${res.summary.terlambat}, Alpha: ${res.summary.alpha})`
      );
      await loadSessionDetail(Number(selectedSessionId));
      const refreshed = await api.getAttendanceSessions({ status: 'open' });
      setOpenSessions(refreshed.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menutup sesi.');
    } finally {
      setClosingSession(false);
    }
  };

  const sessionDetails = activeSessionDetail?.details || [];
  const cooldownRemainingMs = scanOutcome ? Math.max(0, scanOutcome.until - nowTs) : 0;
  const cooldownSec = Math.ceil(cooldownRemainingMs / 1000);

  const elapsedHoldMs = stableMatch ? Math.max(0, nowTs - stableMatch.startedAt) : 0;
  const holdSeconds = Math.min(5, Math.floor(elapsedHoldMs / 1000));
  const holdPct = Math.min(100, (elapsedHoldMs / HOLD_DURATION_MS) * 100);

  const unknownElapsedMs =
    unknownHoldActive && unknownStartedAtRef.current
      ? Math.max(0, nowTs - unknownStartedAtRef.current)
      : 0;
  const unknownSeconds = Math.min(5, Math.floor(unknownElapsedMs / 1000));

  // Bingkai Biometric Scanner bersih tanpa bounding box
  const biometricOverlay = (
    <div className="pointer-events-none absolute inset-0">
      {/* Sudut bingkai tipis Indigo / Cyan */}
      <div className="absolute top-4 left-4 h-8 w-8 rounded-tl-xl border-t-2 border-l-2 border-sky-400/90" />
      <div className="absolute top-4 right-4 h-8 w-8 rounded-tr-xl border-t-2 border-r-2 border-indigo-400/90" />
      <div className="absolute bottom-4 left-4 h-8 w-8 rounded-bl-xl border-b-2 border-l-2 border-indigo-400/90" />
      <div className="absolute bottom-4 right-4 h-8 w-8 rounded-br-xl border-b-2 border-r-2 border-sky-400/90" />

      {/* Animasi garis pindai halus saat aktif mendeteksi / memindai */}
      {(stableMatch || unknownHoldActive) && !cooldownRemainingMs && (
        <div className="animate-ai-scanline absolute inset-x-10 h-0.5 bg-gradient-to-r from-transparent via-sky-400 to-transparent shadow-[0_0_12px_rgba(14,165,233,0.85)]" />
      )}

      {/* Pill status ringan */}
      <div className="absolute top-4 left-14">
        {!selectedSessionId ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 border border-amber-200 px-3 py-1 text-[11px] font-semibold text-amber-700 shadow-xs">
            Pilih sesi presensi dahulu
          </span>
        ) : scanOutcome?.kind === 'success' && cooldownRemainingMs > 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-3 py-1 text-[11px] font-semibold text-white shadow">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {scanOutcome.studentName} • {scanOutcome.statusLabel}
          </span>
        ) : scanOutcome?.kind === 'failed' && cooldownRemainingMs > 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-3 py-1 text-[11px] font-semibold text-white shadow">
            <XCircle className="h-3.5 w-3.5" />
            Scan Gagal
          </span>
        ) : stableMatch ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 border border-indigo-200 px-3 py-1 text-[11px] font-semibold text-indigo-700 shadow-xs">
            <span className="h-2 w-2 rounded-full bg-sky-500 animate-ping" />
            Memindai • {holdSeconds}/5d
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 border border-slate-200 px-3 py-1 text-[11px] font-medium text-slate-700 shadow-xs">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            Biometric Scanner Siaga
          </span>
        )}
      </div>

      {/* Cincin progres elegan saat mendeteksi 5 detik */}
      {stableMatch && !cooldownRemainingMs && (
        <div className="absolute bottom-4 right-4 flex items-center gap-2 rounded-2xl bg-white/95 border border-slate-200 px-3 py-2 shadow-md">
          <div className="relative flex items-center justify-center">
            <ProgressRing progress={holdPct} size={40} />
            <span className="absolute text-[10px] font-bold text-indigo-700">{holdSeconds}s</span>
          </div>
          <div className="pr-1">
            <p className="text-[11px] font-bold text-slate-900 leading-tight">{stableMatch.name}</p>
            <p className="text-[10px] text-slate-500">{Math.round(stableMatch.score * 100)}% cocok</p>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Kamera Presensi Biometrik
          </h1>
          <p className="text-sm text-slate-500">
            Deteksi wajah otomatis 5 detik — status Hadir atau Terlambat dicatat langsung ke sesi
          </p>
        </div>

        {selectedSessionId && activeSessionDetail?.status !== 'closed' && (
          <button
            type="button"
            onClick={handleCloseSession}
            disabled={closingSession}
            className="inline-flex items-center gap-2 self-start rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 transition cursor-pointer"
          >
            {closingSession ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Lock className="h-4 w-4" />
            )}
            Tutup Sesi (Auto-Alpha)
          </button>
        )}
      </div>

      {/* Pilihan Sesi Presensi */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex-1 space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Sesi Presensi Aktif (Open / Active)
            </label>
            <select
              value={selectedSessionId}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            >
              <option value="">-- Pilih Sesi Presensi --</option>
              {openSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  #{s.id} • {s.date?.slice(0, 10)} • {s.schedule?.kelas?.course?.name || 'Matkul'} (
                  {s.schedule?.kelas?.name || 'Kelas'}) — Batas terlambat{' '}
                  {s.batas_terlambat_menit ?? 15} menit
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowNewSession((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Buka Sesi Presensi Baru
          </button>
        </div>

        {showNewSession && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Jadwal Kelas</label>
              <select
                value={newScheduleId}
                onChange={(e) => setNewScheduleId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                {schedules.map((sch) => (
                  <option key={sch.id} value={sch.id}>
                    {sch.kelas?.course?.code} - {sch.kelas?.name} ({sch.day} {sch.start_time.slice(0, 5)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Tanggal</label>
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Batas Terlambat (menit)
              </label>
              <input
                type="number"
                min={0}
                max={180}
                value={newLateLimit}
                onChange={(e) => setNewLateLimit(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
              />
            </div>
            <button
              type="button"
              onClick={handleCreateSession}
              disabled={creatingSession || !newScheduleId}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 shadow-xs cursor-pointer"
            >
              {creatingSession && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Buat & Pilih Sesi
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {sessionNotice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
          <span>{sessionNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Panel Kamera Biometrik */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Camera className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-slate-900">Biometric Camera Feed</h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  cameraActive
                    ? 'bg-sky-50 text-sky-700 border border-sky-200'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {cameraActive ? 'Pemindaian Otomatis Aktif' : 'Kamera Nonaktif'}
              </span>
            </div>

            <WebcamCapture
              onCapture={() => {}}
              showCaptureButton={false}
              onActiveChange={setCameraActive}
              captureSnapshotRef={captureSnapshotRef}
              overlay={biometricOverlay}
            />
          </div>
        </div>

        {/* Kartu Status AI Real-Time */}
        <div className="lg:col-span-5">
          <div className="h-full rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-sky-500" />
                <h2 className="text-sm font-semibold text-slate-900">Status AI Real-Time</h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  cameraActive
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-500 border border-slate-200'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    cameraActive ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                  }`}
                />
                {cameraActive ? 'Live' : 'Standby'}
              </span>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center py-4 text-center">
              {!cameraActive ? (
                <div className="space-y-3 max-w-xs">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-indigo-600">
                    <ScanFace className="h-8 w-8" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">Siap Memindai</p>
                  <p className="text-xs text-slate-500">
                    Klik <span className="font-semibold text-indigo-600">Nyalakan Kamera</span>{' '}
                    untuk memulai presensi biometrik 5 detik secara otomatis.
                  </p>
                </div>
              ) : !selectedSessionId ? (
                <div className="space-y-2 max-w-xs">
                  <AlertCircle className="mx-auto h-10 w-10 text-amber-500" />
                  <p className="text-sm font-semibold text-slate-900">Sesi Belum Dipilih</p>
                  <p className="text-xs text-slate-500">
                    Pilih atau buka sesi presensi terlebih dahulu.
                  </p>
                </div>
              ) : scanOutcome?.kind === 'success' && cooldownRemainingMs > 0 ? (
                <div className="w-full rounded-2xl border border-emerald-200 bg-emerald-50 p-6 space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                    <CheckCircle2 className="h-7 w-7" />
                  </div>
                  <div className="space-y-1">
                    <span className="inline-flex rounded-full bg-emerald-100 px-3 py-0.5 text-[11px] font-bold text-emerald-800">
                      Scan Berhasil
                    </span>
                    <p className="text-lg font-bold text-slate-900 pt-1">
                      {scanOutcome.studentName}
                    </p>
                    <p className="text-xs font-mono text-slate-600">{scanOutcome.studentNim}</p>
                  </div>
                  <div className="flex items-center justify-center gap-3 pt-1 text-xs">
                    <span className="inline-flex items-center gap-1 text-slate-600">
                      <Clock className="h-3.5 w-3.5 text-emerald-600" />
                      {scanOutcome.recordedAt}
                    </span>
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        scanOutcome.statusLabel === 'Terlambat'
                          ? 'bg-amber-100 text-amber-800 border border-amber-200'
                          : 'bg-emerald-600 text-white'
                      }`}
                    >
                      {scanOutcome.statusLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-700 pt-1">
                    Siap memindai berikutnya dalam {cooldownSec} detik...
                  </p>
                </div>
              ) : scanOutcome?.kind === 'failed' && cooldownRemainingMs > 0 ? (
                <div className="w-full rounded-2xl border border-rose-200 bg-rose-50 p-6 space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                    <XCircle className="h-7 w-7" />
                  </div>
                  <div className="space-y-1">
                    <span className="inline-flex rounded-full bg-rose-100 px-3 py-0.5 text-[11px] font-bold text-rose-800">
                      Scan Gagal
                    </span>
                    <p className="text-sm font-medium text-rose-900 pt-1">
                      Scan Gagal — {scanOutcome.message}
                    </p>
                  </div>
                  <p className="text-[11px] text-rose-700">
                    Kembali memindai dalam {cooldownSec} detik...
                  </p>
                </div>
              ) : stableMatch ? (
                <div className="w-full rounded-2xl border border-indigo-200 bg-indigo-50/40 p-6 space-y-4">
                  <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
                    <ProgressRing progress={holdPct} size={80} />
                    <span className="absolute text-sm font-bold text-indigo-700">
                      {holdSeconds}/5s
                    </span>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                      Memindai Identitas
                    </p>
                    <p className="text-lg font-bold text-slate-900">{stableMatch.name}</p>
                    <p className="text-xs font-mono text-slate-600">
                      {stableMatch.nim} • Kemiripan {Math.round(stableMatch.score * 100)}%
                    </p>
                  </div>
                  {stableMatch.livenessVerified ? (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Liveness Terverifikasi — Menunggu selesai...
                    </div>
                  ) : (
                    <p className="rounded-xl border border-sky-200 bg-sky-50/80 px-3 py-2 text-xs font-medium text-sky-900">
                      Terdeteksi: {stableMatch.name} — Silakan berkedip atau gerakkan kepala
                      sedikit...
                    </p>
                  )}
                </div>
              ) : unknownHoldActive ? (
                <div className="w-full rounded-2xl border border-amber-200 bg-amber-50 p-6 space-y-3">
                  <Loader2 className="mx-auto h-10 w-10 text-amber-500 animate-spin" />
                  <p className="text-sm font-semibold text-amber-900">Mencocokkan Wajah...</p>
                  <p className="text-xs text-amber-700">
                    Pastikan wajah terlihat jelas menghadap kamera ({unknownSeconds}/5 detik)
                  </p>
                </div>
              ) : (
                <div className="space-y-3 max-w-xs">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-sky-200 bg-sky-50 text-sky-600">
                    <ScanFace className="h-8 w-8 animate-pulse" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    Arahkan wajah ke kamera...
                  </p>
                  <p className="text-xs text-slate-500">
                    AI akan menghitung stabilitas wajah 5 detik lalu mencatat Hadir/Terlambat
                    secara otomatis.
                  </p>
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 pt-3 text-[11px] text-slate-500 flex items-center justify-between">
              <span>Ambang stabilitas</span>
              <span className="font-mono font-semibold text-indigo-600">5 detik • Auto-Record</span>
            </div>
          </div>
        </div>
      </div>

      {/* Daftar Kehadiran Sesi */}
      {selectedSessionId && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                Daftar Kehadiran Sesi #{selectedSessionId} ({sessionDetails.length} mahasiswa)
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Terupdate otomatis
            </span>
          </div>

          {sessionDetails.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-slate-500">
              Belum ada mahasiswa yang tercatat pada sesi ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3 font-semibold">NPM / NIM</th>
                    <th className="px-5 py-3 font-semibold">Nama Mahasiswa</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold">Waktu Presensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessionDetails.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono font-medium text-indigo-600">
                        {d.student?.nim || '—'}
                      </td>
                      <td className="px-5 py-3 font-semibold text-slate-900">
                        {d.student?.name || `Student #${d.student_id}`}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            d.status === 'present' || d.status === 'Hadir'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : d.status === 'late' || d.status === 'Terlambat'
                                ? 'border-amber-200 bg-amber-50 text-amber-700'
                                : d.status === 'excused' || d.status === 'Izin'
                                  ? 'border-sky-200 bg-sky-50 text-sky-700'
                                  : d.status === 'absent' || d.status === 'Alpha'
                                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                                    : 'border-slate-200 bg-slate-100 text-slate-600'
                          }`}
                        >
                          {d.status === 'present' || d.status === 'Hadir'
                            ? 'Hadir'
                            : d.status === 'late' || d.status === 'Terlambat'
                              ? 'Terlambat'
                              : d.status === 'absent' || d.status === 'Alpha'
                                ? 'Alpha'
                                : d.status === 'excused' || d.status === 'Izin'
                                  ? 'Izin'
                                  : d.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-mono text-[11px] text-slate-500">
                        {d.confirmed_at ? new Date(d.confirmed_at).toLocaleTimeString('id-ID') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
