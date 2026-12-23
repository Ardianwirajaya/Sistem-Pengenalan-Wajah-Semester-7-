import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ImagePickerAsset } from 'expo-image-picker';
import {
  ApiError,
  closeAttendanceSession,
  confirmRecognition,
  createAttendanceSession,
  getAttendanceSession,
  getAttendanceSessions,
  getClasses,
  getCourses,
  getSchedules,
  getStudents,
  isSessionOpenStatus,
  normalizeAttendanceStatus,
  pollRecognitionUntilDone,
  updateAttendanceSessionStatus,
  uploadRecognitionPhoto,
  type AttendanceStatus,
  type ConfirmationItem,
  type LivenessMetrics,
  type RecognitionResult,
  type RecognitionSession,
  type SessionStatus,
  type Student,
  type UploadablePhotoAsset,
} from '../api/client';
import {
  LiveBiometricCamera,
  type BiometricStatusTone,
} from '../components/LiveBiometricCamera';
import { StudentPickerModal } from '../components/StudentPickerModal';
import { ActionButton, Banner, COLORS, Card, SectionTitle, StatusBadge } from '../components/Ui';
import {
  confirmAction,
  formatDateOnly,
  formatError,
  formatTimeId,
  pickImageAsset,
  todayYmd,
} from '../utils/media';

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
  metrics?: LivenessMetrics | null,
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

interface DraftConfirmation {
  recognition_result_id: number;
  student_id: number | null;
  student_label: string;
  status: AttendanceStatus;
}

const ATTENDANCE_STATUS_OPTIONS: { value: AttendanceStatus; label: string }[] = [
  { value: 'present', label: 'Hadir' },
  { value: 'late', label: 'Telat' },
  { value: 'excused', label: 'Izin' },
  { value: 'absent', label: 'Alpha' },
  { value: 'unknown', label: 'Unk' },
];

function isSmallFaceBbox(bbox: number[] | null): boolean {
  if (!bbox || bbox.length < 4) return false;
  const width = Math.abs(bbox[2] - bbox[0]);
  const height = Math.abs(bbox[3] - bbox[1]);
  return width > 0 && height > 0 && (width < 40 || height < 40);
}

function buildInitialDrafts(results: RecognitionResult[]): Record<number, DraftConfirmation> {
  const drafts: Record<number, DraftConfirmation> = {};
  for (const r of results) {
    const student = r.candidate_student ?? null;
    const isMatched =
      r.status === 'matched' && (student !== null || r.candidate_student_id !== null);
    drafts[r.id] = {
      recognition_result_id: r.id,
      student_id: isMatched ? (student ? student.id : r.candidate_student_id) : null,
      student_label: isMatched
        ? student
          ? `${student.nim} · ${student.name}`
          : `Mahasiswa #${r.candidate_student_id}`
        : 'Tidak Dikenali (Unknown)',
      status: isMatched ? 'present' : 'unknown',
    };
  }
  return drafts;
}

export function AttendanceScreen({
  initialSessionId = null,
  onClearInitialSession,
}: {
  initialSessionId?: number | null;
  onClearInitialSession?: () => void;
}) {
  const queryClient = useQueryClient();

  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [sessionDate, setSessionDate] = useState(todayYmd());
  const [lateLimitInput, setLateLimitInput] = useState('15');

  const [activeSessionId, setActiveSessionId] = useState<number | null>(initialSessionId);
  const [scanMode, setScanMode] = useState<'live' | 'upload' | 'manual'>('live');

  // --- Mode 1: Kamera Live (5s auto-scan + liveness) ---
  const [cameraActive, setCameraActive] = useState(false);
  const captureSnapshotRef = useRef<(() => Promise<UploadablePhotoAsset | null>) | null>(null);
  const stableMatchRef = useRef<StableMatchState | null>(null);
  const missCountRef = useRef<number>(0);
  const unknownStartedAtRef = useRef<number | null>(null);
  const outcomeUntilRef = useRef<number>(0);
  const [stableMatch, setStableMatch] = useState<StableMatchState | null>(null);
  const [unknownHoldActive, setUnknownHoldActive] = useState(false);
  const [scanOutcome, setScanOutcome] = useState<ScanOutcome | null>(null);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());

  // --- Mode 2: Upload Foto (2-step parity with web) ---
  const [uploadAsset, setUploadAsset] = useState<ImagePickerAsset | null>(null);
  const [uploadProcessing, setUploadProcessing] = useState(false);
  const [uploadRecording, setUploadRecording] = useState(false);
  const [uploadResult, setUploadResult] = useState<RecognitionSession | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // --- Mode 3: Validasi Manual ---
  const [manualAsset, setManualAsset] = useState<ImagePickerAsset | null>(null);
  const [activeRecognition, setActiveRecognition] = useState<RecognitionSession | null>(null);
  const [drafts, setDrafts] = useState<Record<number, DraftConfirmation>>({});
  const [pickerResultId, setPickerResultId] = useState<number | null>(null);
  const [pollingInfo, setPollingInfo] = useState<{
    status: string;
    attempt: number;
    maxAttempts: number;
  } | null>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialSessionId !== null) {
      setActiveSessionId(initialSessionId);
      onClearInitialSession?.();
    }
  }, [initialSessionId, onClearInitialSession]);

  const coursesQuery = useQuery({ queryKey: ['courses', ''], queryFn: () => getCourses() });
  const classesQuery = useQuery({ queryKey: ['classes', ''], queryFn: () => getClasses() });
  const schedulesQuery = useQuery({
    queryKey: ['class-schedules', '', ''],
    queryFn: () => getSchedules(),
  });
  const sessionsQuery = useQuery({
    queryKey: ['attendance-sessions', 'all'],
    queryFn: () => getAttendanceSessions(),
  });
  const studentsQuery = useQuery({
    queryKey: ['students', 'active'],
    queryFn: () => getStudents({ is_active: true, per_page: 100 }),
  });

  const sessionDetailQuery = useQuery({
    queryKey: ['attendance-sessions', 'detail', activeSessionId],
    queryFn: () => getAttendanceSession(activeSessionId as number),
    enabled: activeSessionId !== null,
  });

  const courses = coursesQuery.data ?? [];
  const classes = classesQuery.data ?? [];
  const schedules = schedulesQuery.data ?? [];
  const recentSessions = sessionsQuery.data?.data ?? [];
  const students = studentsQuery.data?.data ?? [];
  const activeSession = sessionDetailQuery.data ?? null;

  const loadingList =
    coursesQuery.isPending ||
    classesQuery.isPending ||
    schedulesQuery.isPending ||
    sessionsQuery.isPending;

  const queryError =
    coursesQuery.error ??
    classesQuery.error ??
    schedulesQuery.error ??
    sessionsQuery.error ??
    sessionDetailQuery.error;
  const fetchError =
    queryError instanceof Error
      ? queryError.message
      : queryError
        ? 'Gagal memuat data sesi dan jadwal.'
        : null;

  function selectRecognition(rec: RecognitionSession | null) {
    setActiveRecognition(rec);
    setDrafts(rec?.results ? buildInitialDrafts(rec.results) : {});
  }

  useEffect(() => {
    if (activeSession?.recognition_sessions?.length) {
      const recs = activeSession.recognition_sessions;
      const latest = recs[recs.length - 1];
      setActiveRecognition((prev) => prev ?? latest);
      setDrafts((prev) =>
        Object.keys(prev).length > 0 ? prev : latest?.results ? buildInitialDrafts(latest.results) : {},
      );
    }
  }, [activeSession]);

  // Reset upload/camera state when switching session or mode
  useEffect(() => {
    setUploadResult(null);
    setUploadError(null);
    setUploadAsset(null);
    setManualAsset(null);
    setActiveRecognition(null);
    setDrafts({});
    setCameraActive(false);
  }, [activeSessionId]);

  useEffect(() => {
    if (scanMode !== 'live') {
      setCameraActive(false);
    }
  }, [scanMode]);

  // Real-time ticker for 5-second progress & cooldown
  useEffect(() => {
    if (!cameraActive || scanMode !== 'live') return;
    const timer = setInterval(() => {
      const now = Date.now();
      setNowTs(now);
      if (outcomeUntilRef.current > 0 && now >= outcomeUntilRef.current) {
        outcomeUntilRef.current = 0;
        setScanOutcome(null);
      }
    }, 150);
    return () => clearInterval(timer);
  }, [cameraActive, scanMode]);

  // Automatic 5-second biometric scan loop (identical logic to admin-web RecognitionPage)
  const isSessionOpen = activeSession ? isSessionOpenStatus(activeSession.status) : false;

  useEffect(() => {
    if (!cameraActive || !activeSessionId || scanMode !== 'live' || !isSessionOpen) {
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
    const sessionId = activeSessionId;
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
          await sleep(300);
          continue;
        }

        try {
          const previewRes = await uploadRecognitionPhoto(sessionId, snap, { record: false });
          if (cancelled) break;

          const resList = previewRes.results ?? [];
          const liveness = previewRes.liveness;
          const matchedFaces = resList.filter(
            (r) => r.status === 'matched' && r.candidate_student_id && r.candidate_student,
          );
          const primary = matchedFaces.sort(
            (a, b) => (b.similarity_score ?? 0) - (a.similarity_score ?? 0),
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
              const recordedRes = await uploadRecognitionPhoto(sessionId, snap, {
                record: true,
                auto_record: true,
                student_id: finalState.studentId,
                liveness_verified: true,
              });
              if (cancelled) return;

              const savedRecord = recordedRes.attendance_records?.[0];
              const savedStatus = savedRecord?.status || 'Hadir';
              const recordedAt = savedRecord?.confirmed_at
                ? formatTimeId(savedRecord.confirmed_at)
                : formatTimeId(new Date().toISOString());

              setError(null);
              const until = Date.now() + SUCCESS_COOLDOWN_MS;
              outcomeUntilRef.current = until;
              setScanOutcome({
                kind: 'success',
                studentName: finalState.name,
                studentNim: finalState.nim,
                statusLabel: normalizeAttendanceStatus(savedStatus),
                recordedAt,
                until,
              });
              setNowTs(Date.now());

              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['attendance-sessions'] }),
                queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
              ]);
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
              (a, b) => b.count - a.count || b.bestScore - a.bestScore,
            )[0];

            const livenessState = evaluateLivenessStep(
              existing?.initialLiveness ?? null,
              existing?.livenessVerified ?? false,
              liveness,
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
            missCountRef.current += 1;
            const existing = stableMatchRef.current;
            const livenessState = evaluateLivenessStep(
              existing.initialLiveness,
              existing.livenessVerified,
              liveness,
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
            setError(formatError(err));
            stableMatchRef.current = null;
            unknownStartedAtRef.current = null;
            setStableMatch(null);
            setUnknownHoldActive(false);
          }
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
  }, [cameraActive, activeSessionId, scanMode, isSessionOpen, queryClient]);

  async function handleStartSession(scheduleId: number) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate.trim())) {
      setError('Format tanggal harus YYYY-MM-DD (contoh: 2026-11-20).');
      return;
    }
    const lateMinutes = Math.max(0, Math.min(240, Number(lateLimitInput) || 15));
    setBusyAction(`open-${scheduleId}`);
    setError(null);
    setNotice(null);
    try {
      const created = await createAttendanceSession(scheduleId, sessionDate.trim(), {
        batas_terlambat_menit: lateMinutes,
      });
      await queryClient.invalidateQueries({ queryKey: ['attendance-sessions'] });
      setActiveSessionId(created.id);
      setNotice(`Sesi presensi berhasil dibuka (batas terlambat ${lateMinutes} menit).`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        try {
          const existing = await getAttendanceSessions({
            class_schedule_id: scheduleId,
            date: sessionDate.trim(),
          });
          if (existing.data.length > 0) {
            setActiveSessionId(existing.data[0].id);
            setNotice('Sesi untuk jadwal & tanggal ini sudah ada — membuka sesi tersebut.');
            return;
          }
        } catch {
          // fall through
        }
      }
      setError(formatError(err));
    } finally {
      setBusyAction(null);
    }
  }

  function handleCloseSessionAutoAlpha() {
    if (!activeSession) return;
    confirmAction(
      'Tutup Sesi (Auto-Alpha)',
      'Tutup sesi presensi ini sekarang? Mahasiswa terdaftar di kelas yang belum melakukan scan akan otomatis berstatus Alpha.',
      async () => {
        setBusyAction('close');
        setError(null);
        setNotice(null);
        setCameraActive(false);
        try {
          const res = await closeAttendanceSession(activeSession.id);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['attendance-sessions'] }),
            queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
          ]);
          setNotice(
            `${res.message} (Hadir: ${res.summary.hadir}, Terlambat: ${res.summary.terlambat}, Alpha: ${res.summary.alpha})`,
          );
        } catch (err) {
          setError(formatError(err));
        } finally {
          setBusyAction(null);
        }
      },
    );
  }

  async function handleChangeSessionStatus(nextStatus: SessionStatus) {
    if (!activeSession) return;
    setBusyAction('status');
    setError(null);
    try {
      await updateAttendanceSessionStatus(activeSession.id, nextStatus);
      await queryClient.invalidateQueries({ queryKey: ['attendance-sessions'] });
      setNotice(`Status sesi diubah menjadi ${nextStatus.toUpperCase()}.`);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePickPhoto(target: 'upload' | 'manual', source: 'camera' | 'library') {
    setError(null);
    const { asset, error: pickErr } = await pickImageAsset(source);
    if (pickErr) {
      setError(pickErr);
      return;
    }
    if (asset) {
      if (target === 'upload') {
        setUploadAsset(asset);
        setUploadResult(null);
        setUploadError(null);
      } else {
        setManualAsset(asset);
      }
    }
  }

  // Mode 2 Step 1: Preview recognition without recording
  async function handleProcessUpload() {
    if (!activeSession || !uploadAsset) return;
    setUploadProcessing(true);
    setUploadError(null);
    setUploadResult(null);
    try {
      const res = await uploadRecognitionPhoto(activeSession.id, uploadAsset, { record: false });
      setUploadResult(res);
    } catch (err) {
      setUploadError(formatError(err));
    } finally {
      setUploadProcessing(false);
    }
  }

  // Mode 2 Step 2: Record attendance for recognized faces
  async function handleRecordUpload() {
    if (!activeSession || !uploadAsset) return;
    setUploadRecording(true);
    setUploadError(null);
    try {
      const res = await uploadRecognitionPhoto(activeSession.id, uploadAsset, {
        record: true,
        auto_record: true,
        liveness_verified: true,
      });
      setUploadResult(res);
      if ((res.attendance_records ?? []).length === 0) {
        setUploadError('Tidak ada kehadiran yang tercatat — coba proses ulang foto.');
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['attendance-sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      setUploadError(formatError(err));
    } finally {
      setUploadRecording(false);
    }
  }

  // Mode 3: Manual verification with polling
  async function handleManualRecognition() {
    if (!activeSession || !manualAsset) return;
    setBusyAction('recognize');
    setError(null);
    setNotice(null);
    setPollingInfo(null);
    try {
      const initialRec = await uploadRecognitionPhoto(activeSession.id, manualAsset, {
        record: true,
        auto_record: false,
        liveness_verified: true,
      });
      let finalRec = initialRec;
      if (initialRec.status === 'queued' || initialRec.status === 'processing') {
        setPollingInfo({ status: initialRec.status, attempt: 0, maxAttempts: 30 });
        finalRec = await pollRecognitionUntilDone(initialRec.id, (progress, attempt, maxAttempts) => {
          setPollingInfo({ status: progress.status, attempt, maxAttempts });
          selectRecognition(progress);
        });
      }
      setPollingInfo(null);
      await queryClient.invalidateQueries({ queryKey: ['attendance-sessions'] });
      selectRecognition(finalRec);
      setNotice(
        finalRec.status === 'completed'
          ? `Pengenalan selesai (${finalRec.results?.length ?? 0} wajah terdeteksi). Silakan periksa & konfirmasi.`
          : `Status pengenalan: ${finalRec.status}.`,
      );
    } catch (err) {
      setPollingInfo(null);
      setError(formatError(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmAttendance() {
    if (!activeSession || !activeRecognition) return;
    const confirmationList: ConfirmationItem[] = Object.values(drafts).map((d) => ({
      recognition_result_id: d.recognition_result_id,
      student_id: d.student_id,
      status: d.status,
    }));

    if (confirmationList.length === 0) {
      setError('Tidak ada hasil deteksi wajah untuk dikonfirmasi.');
      return;
    }

    const seenStudents = new Set<number>();
    for (const item of confirmationList) {
      if (item.student_id !== null) {
        if (seenStudents.has(item.student_id)) {
          setError(
            'Terdapat mahasiswa ganda pada hasil deteksi. Pastikan satu mahasiswa hanya dipilih satu kali dalam satu sesi.',
          );
          return;
        }
        seenStudents.add(item.student_id);
      }
    }

    setBusyAction('confirm');
    setError(null);
    setNotice(null);
    try {
      const res = await confirmRecognition(activeRecognition.id, confirmationList);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['attendance-sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      setNotice(`${res.message} (${res.attendance_records.length} data kehadiran tersimpan).`);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusyAction(null);
    }
  }

  function updateDraftStudent(resultId: number, student: Student | null) {
    if (student) {
      const duplicateEntry = Object.values(drafts).find(
        (d) => d.recognition_result_id !== resultId && d.student_id === student.id,
      );
      if (duplicateEntry) {
        setError(`Mahasiswa ${student.name} sudah dipilih pada wajah lain dalam sesi ini.`);
        return;
      }
    }
    setDrafts((prev) => {
      const current = prev[resultId];
      if (!current) return prev;
      return {
        ...prev,
        [resultId]: {
          ...current,
          student_id: student ? student.id : null,
          student_label: student ? `${student.nim} · ${student.name}` : 'Tidak Dikenali (Unknown)',
          status: student ? (current.status === 'unknown' ? 'present' : current.status) : 'unknown',
        },
      };
    });
  }

  function updateDraftStatus(resultId: number, status: AttendanceStatus) {
    setDrafts((prev) => {
      const current = prev[resultId];
      if (!current) return prev;
      return {
        ...prev,
        [resultId]: { ...current, status },
      };
    });
  }

  // --- Detail View ---
  if (activeSessionId !== null) {
    if (sessionDetailQuery.isPending && !activeSession) {
      return (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.mutedInfo}>Memuat detail sesi #{activeSessionId}...</Text>
        </View>
      );
    }

    if (!activeSession) {
      return (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Pressable
            onPress={() => {
              setCameraActive(false);
              setActiveSessionId(null);
            }}
            style={styles.backBtn}
          >
            <Text style={styles.backBtnText}>← Kembali ke Jadwal &amp; Daftar Sesi</Text>
          </Pressable>
          <Banner message={error ?? fetchError ?? 'Sesi tidak ditemukan.'} tone="error" />
        </ScrollView>
      );
    }

    const course = activeSession.schedule?.kelas?.course;
    const kelas = activeSession.schedule?.kelas;
    const recSessions = activeSession.recognition_sessions ?? [];
    const results = activeRecognition?.results ?? [];
    const details = activeSession.details ?? [];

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

    const hasUploadMatched = (uploadResult?.results ?? []).some(
      (r) => r.status === 'matched' && r.candidate_student_id != null && r.candidate_student != null,
    );
    const isUploadRecorded = (uploadResult?.attendance_records ?? []).length > 0;

    let overlayBadgeText = 'Biometric Scanner Siaga';
    let overlayTone: BiometricStatusTone = 'idle';
    if (scanOutcome?.kind === 'success' && cooldownRemainingMs > 0) {
      overlayBadgeText = `${scanOutcome.studentName} • ${scanOutcome.statusLabel}`;
      overlayTone = 'success';
    } else if (scanOutcome?.kind === 'failed' && cooldownRemainingMs > 0) {
      overlayBadgeText = 'Scan Gagal';
      overlayTone = 'failed';
    } else if (stableMatch) {
      overlayBadgeText = `Memindai • ${holdSeconds}/5d`;
      overlayTone = 'scanning';
    } else if (unknownHoldActive) {
      overlayBadgeText = `Mencocokkan • ${unknownSeconds}/5d`;
      overlayTone = 'warning';
    }

    return (
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={sessionDetailQuery.isRefetching}
            onRefresh={() => {
              void sessionDetailQuery.refetch();
            }}
          />
        }
      >
        <Pressable
          onPress={() => {
            setCameraActive(false);
            setActiveSessionId(null);
          }}
          style={styles.backBtn}
        >
          <Text style={styles.backBtnText}>← Kembali ke Jadwal &amp; Daftar Sesi</Text>
        </Pressable>

        <Banner message={error ?? fetchError} tone="error" onDismiss={() => setError(null)} />
        <Banner message={notice} tone="success" onDismiss={() => setNotice(null)} />

        {/* Session Header */}
        <Card>
          <View style={styles.rowBetween}>
            <Text style={styles.courseCode}>
              #{activeSession.id} • {course?.code ?? 'MK'}
            </Text>
            <StatusBadge status={activeSession.status} />
          </View>
          <Text style={styles.cardTitle}>{course?.name ?? 'Mata Kuliah'}</Text>
          <Text style={styles.metaText}>
            Kelas {kelas?.name ?? '-'} · {activeSession.schedule?.day ?? '-'}{' '}
            {activeSession.schedule?.start_time?.slice(0, 5)}–
            {activeSession.schedule?.end_time?.slice(0, 5)}
            {activeSession.schedule?.room ? ` · ${activeSession.schedule.room}` : ''}
          </Text>
          <Text style={styles.metaText}>
            Tanggal: {formatDateOnly(activeSession.date)} · Batas terlambat:{' '}
            {activeSession.batas_terlambat_menit ?? 15} menit
          </Text>

          <View style={styles.statusActions}>
            {!isSessionOpen ? (
              <ActionButton
                title="Buka Kembali"
                variant="outline"
                loading={busyAction === 'status'}
                onPress={() => handleChangeSessionStatus('open')}
                style={styles.flexBtn}
              />
            ) : (
              <>
                <ActionButton
                  title="Tutup Sesi (Auto-Alpha)"
                  variant="danger"
                  loading={busyAction === 'close'}
                  onPress={handleCloseSessionAutoAlpha}
                  style={styles.flexBtn}
                />
                <ActionButton
                  title="Batalkan"
                  variant="outline"
                  loading={busyAction === 'status'}
                  onPress={() => handleChangeSessionStatus('cancelled')}
                  style={styles.smallCancelBtn}
                />
              </>
            )}
          </View>
        </Card>

        {/* Camera / Photo Scan */}
        <SectionTitle
          title="Kamera Presensi Biometrik"
          subtitle="Pilih mode Kamera Live (5 dtk), Upload Foto, atau Validasi Manual"
        />
        <Card>
          {!isSessionOpen ? (
            <Text style={styles.mutedInfo}>
              Sesi berstatus {activeSession.status.toUpperCase()}. Buka kembali sesi untuk memindai wajah.
            </Text>
          ) : (
            <>
              <View style={styles.scanModeRow}>
                {(
                  [
                    { key: 'live', label: 'Kamera Live' },
                    { key: 'upload', label: 'Upload Foto' },
                    { key: 'manual', label: 'Validasi Manual' },
                  ] as const
                ).map((m) => (
                  <Pressable
                    key={m.key}
                    onPress={() => setScanMode(m.key)}
                    style={[styles.scanModeBtn, scanMode === m.key && styles.scanModeBtnActive]}
                  >
                    <Text
                      style={[
                        styles.scanModeText,
                        scanMode === m.key && styles.scanModeTextActive,
                      ]}
                    >
                      {m.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {scanMode === 'live' ? (
                <View style={styles.liveWrap}>
                  <LiveBiometricCamera
                    active={cameraActive}
                    onActiveChange={setCameraActive}
                    captureSnapshotRef={captureSnapshotRef}
                    statusBadgeText={overlayBadgeText}
                    statusTone={overlayTone}
                    overlayFooter={
                      stableMatch && !cooldownRemainingMs ? (
                        <View style={styles.overlayMiniCard}>
                          <Text style={styles.overlayMiniName} numberOfLines={1}>
                            {stableMatch.name}
                          </Text>
                          <Text style={styles.overlayMiniSub}>
                            {holdSeconds}/5d • {Math.round(stableMatch.score * 100)}% cocok
                          </Text>
                        </View>
                      ) : null
                    }
                  />

                  {/* Status AI Real-Time Card (Admin Web Parity) */}
                  <View style={styles.statusPanel}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.statusPanelTitle}>Status AI Real-Time</Text>
                      <StatusBadge
                        status={cameraActive ? 'active' : 'closed'}
                        label={cameraActive ? 'LIVE' : 'STANDBY'}
                      />
                    </View>

                    {!cameraActive ? (
                      <Text style={styles.statusPanelMuted}>
                        Klik Nyalakan Kamera untuk memulai presensi biometrik 5 detik otomatis.
                      </Text>
                    ) : scanOutcome?.kind === 'success' && cooldownRemainingMs > 0 ? (
                      <View style={styles.outcomeSuccess}>
                        <StatusBadge status={scanOutcome.statusLabel} label="SCAN BERHASIL" />
                        <Text style={styles.outcomeName}>{scanOutcome.studentName}</Text>
                        <Text style={styles.outcomeMeta}>
                          NPM: {scanOutcome.studentNim} • Status: {scanOutcome.statusLabel} •{' '}
                          {scanOutcome.recordedAt}
                        </Text>
                        <Text style={styles.cooldownSub}>
                          Siap memindai berikutnya dalam {cooldownSec} detik...
                        </Text>
                      </View>
                    ) : scanOutcome?.kind === 'failed' && cooldownRemainingMs > 0 ? (
                      <View style={styles.outcomeFail}>
                        <StatusBadge status="failed" label="SCAN GAGAL" />
                        <Text style={styles.outcomeFailText}>
                          Scan Gagal — {scanOutcome.message}
                        </Text>
                        <Text style={styles.cooldownFailSub}>
                          Kembali memindai dalam {cooldownSec} detik...
                        </Text>
                      </View>
                    ) : stableMatch ? (
                      <View style={styles.scanningBox}>
                        <View style={styles.rowBetween}>
                          <Text style={styles.scanningLabel}>MEMINDAI IDENTITAS</Text>
                          <Text style={styles.scanningTimer}>{holdSeconds}/5s</Text>
                        </View>
                        <Text style={styles.scanningName}>{stableMatch.name}</Text>
                        <Text style={styles.scanningMeta}>
                          {stableMatch.nim} • Kemiripan {Math.round(stableMatch.score * 100)}%
                        </Text>
                        <View style={styles.progressTrack}>
                          <View style={[styles.progressFill, { width: `${holdPct}%` }]} />
                        </View>
                        {stableMatch.livenessVerified ? (
                          <Text style={styles.livenessOk}>
                            ✓ Liveness Terverifikasi — Menunggu selesai...
                          </Text>
                        ) : (
                          <Text style={styles.livenessPrompt}>
                            Terdeteksi: {stableMatch.name} — Silakan berkedip atau gerakkan kepala
                            sedikit...
                          </Text>
                        )}
                      </View>
                    ) : unknownHoldActive ? (
                      <View style={styles.unknownHoldBox}>
                        <ActivityIndicator size="small" color={COLORS.warning} />
                        <Text style={styles.unknownHoldTitle}>Mencocokkan Wajah...</Text>
                        <Text style={styles.unknownHoldSub}>
                          Pastikan wajah terlihat jelas menghadap kamera ({unknownSeconds}/5 detik)
                        </Text>
                      </View>
                    ) : (
                      <Text style={styles.statusPanelMuted}>
                        Arahkan wajah ke kamera... AI akan menghitung stabilitas 5 detik lalu
                        mencatat Hadir/Terlambat otomatis.
                      </Text>
                    )}
                  </View>
                </View>
              ) : scanMode === 'upload' ? (
                <View>
                  <View style={styles.photoBtnRow}>
                    <ActionButton
                      title="Ambil Kamera"
                      variant="outline"
                      onPress={() => handlePickPhoto('upload', 'camera')}
                      style={styles.flexBtn}
                    />
                    <ActionButton
                      title="Pilih Galeri"
                      variant="outline"
                      onPress={() => handlePickPhoto('upload', 'library')}
                      style={styles.flexBtn}
                    />
                  </View>

                  {uploadAsset ? (
                    <View style={styles.previewWrap}>
                      <Image
                        source={{ uri: uploadAsset.uri }}
                        style={styles.previewImg}
                        resizeMode="cover"
                      />
                      <ActionButton
                        title="Proses & Kenali Wajah"
                        loading={uploadProcessing}
                        onPress={handleProcessUpload}
                        style={styles.processBtn}
                      />
                    </View>
                  ) : (
                    <Text style={styles.mutedInfo}>
                      Pilih foto dari galeri atau kamera, lalu klik Proses &amp; Kenali Wajah untuk
                      melihat hasil pengenalan sebelum mencatat kehadiran.
                    </Text>
                  )}

                  {uploadError ? (
                    <View style={{ marginTop: 10 }}>
                      <Banner message={uploadError} tone="error" onDismiss={() => setUploadError(null)} />
                    </View>
                  ) : null}

                  {uploadResult ? (
                    <View style={styles.uploadResultCard}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.statusPanelTitle}>
                          Hasil Pengenalan ({(uploadResult.results ?? []).length} wajah)
                        </Text>
                        <Text style={styles.auditText}>
                          {uploadResult.model_version || '—'} •{' '}
                          {uploadResult.processing_time_ms ?? 0} ms
                        </Text>
                      </View>

                      {uploadResult.error_message ? (
                        <View style={styles.cautionBox}>
                          <Text style={styles.cautionText}>{uploadResult.error_message}</Text>
                        </View>
                      ) : null}

                      {(uploadResult.results ?? []).length === 0 && !uploadResult.error_message ? (
                        <Text style={styles.mutedInfo}>Tidak ada wajah terdeteksi pada foto.</Text>
                      ) : null}

                      {(uploadResult.results ?? []).map((r) => {
                        const matched =
                          r.status === 'matched' &&
                          r.candidate_student_id != null &&
                          r.candidate_student != null;
                        return (
                          <View key={r.id} style={styles.uploadFaceRow}>
                            <View style={styles.flex1}>
                              {matched ? (
                                <>
                                  <Text style={styles.detailName}>{r.candidate_student!.name}</Text>
                                  <Text style={styles.detailSub}>{r.candidate_student!.nim}</Text>
                                </>
                              ) : (
                                <Text style={styles.unknownFaceText}>Wajah tidak dikenali</Text>
                              )}
                            </View>
                            <StatusBadge
                              status={matched ? 'matched' : 'closed'}
                              label={
                                matched
                                  ? `${Math.round((r.similarity_score ?? 0) * 100)}% COCOK`
                                  : r.similarity_score != null
                                    ? `${Math.round(r.similarity_score * 100)}%`
                                    : '—'
                              }
                            />
                          </View>
                        );
                      })}

                      {hasUploadMatched && !isUploadRecorded ? (
                        <ActionButton
                          title="Catat Kehadiran"
                          loading={uploadRecording}
                          onPress={handleRecordUpload}
                          style={styles.processBtn}
                        />
                      ) : null}

                      {isUploadRecorded ? (
                        <View style={styles.outcomeSuccess}>
                          <StatusBadge status="present" label="KEHADIRAN TERCATAT" />
                          {(uploadResult.attendance_records ?? []).map((d) => {
                            const label = normalizeAttendanceStatus(d.status);
                            return (
                              <View key={d.id} style={styles.recordedItemRow}>
                                <Text style={styles.recordedItemName}>
                                  {d.student?.name || `Student #${d.student_id}`}
                                  {d.student?.nim ? ` (${d.student.nim})` : ''}
                                </Text>
                                <StatusBadge status={label} label={label.toUpperCase()} />
                              </View>
                            );
                          })}
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ) : (
                /* Mode 3: Validasi Manual */
                <View>
                  <View style={styles.photoBtnRow}>
                    <ActionButton
                      title="Ambil Kamera"
                      variant="outline"
                      onPress={() => handlePickPhoto('manual', 'camera')}
                      style={styles.flexBtn}
                    />
                    <ActionButton
                      title="Pilih Galeri"
                      variant="outline"
                      onPress={() => handlePickPhoto('manual', 'library')}
                      style={styles.flexBtn}
                    />
                  </View>

                  {manualAsset ? (
                    <View style={styles.previewWrap}>
                      <Image
                        source={{ uri: manualAsset.uri }}
                        style={styles.previewImg}
                        resizeMode="cover"
                      />
                      <ActionButton
                        title="Proses Deteksi Wajah (Validasi Manual)"
                        loading={busyAction === 'recognize'}
                        onPress={handleManualRecognition}
                        style={styles.processBtn}
                      />
                      {pollingInfo ? (
                        <View style={styles.pollingBox}>
                          <ActivityIndicator size="small" color={COLORS.primary} />
                          <Text style={styles.pollingText}>
                            Memproses YOLOv11 &amp; ArcFace ({pollingInfo.status.toUpperCase()}) ·
                            Polling {pollingInfo.attempt}/{pollingInfo.maxAttempts}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : (
                    <Text style={styles.mutedInfo}>
                      Ambil foto suasana kelas untuk dideteksi AI, lalu koreksi manual sebelum
                      konfirmasi.
                    </Text>
                  )}
                </View>
              )}
            </>
          )}
        </Card>

        {/* Manual Verification Section */}
        {scanMode === 'manual' && recSessions.length > 0 ? (
          <>
            <SectionTitle
              title="Hasil Deteksi & Validasi Dosen"
              subtitle="Periksa skor kemiripan, koreksi nama bila perlu, lalu konfirmasi kehadiran"
            />

            {recSessions.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.recTabs}>
                {recSessions.map((rs, idx) => {
                  const selected = activeRecognition?.id === rs.id;
                  return (
                    <Pressable
                      key={rs.id}
                      onPress={() => selectRecognition(rs)}
                      style={[styles.recTab, selected && styles.recTabActive]}
                    >
                      <Text style={[styles.recTabText, selected && styles.recTabTextActive]}>
                        Scan #{idx + 1} ({rs.results?.length ?? 0})
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {activeRecognition ? (
              <Card>
                <View style={styles.rowBetween}>
                  <Text style={styles.auditText}>
                    Model: {activeRecognition.model_version ?? '-'} ·{' '}
                    {activeRecognition.processing_time_ms ?? 0} ms
                  </Text>
                  <StatusBadge status={activeRecognition.status} />
                </View>

                <View style={styles.cautionBox}>
                  <Text style={styles.cautionText}>
                    Alat bantu presensi: wajah unknown atau skor rendah wajib diperiksa manual oleh
                    dosen sebelum dikonfirmasi.
                  </Text>
                </View>

                {results.length === 0 ? (
                  <Text style={styles.mutedInfo}>Belum ada wajah terdeteksi pada scan ini.</Text>
                ) : (
                  results.map((res, index) => {
                    const draft = drafts[res.id];
                    const scorePct =
                      res.similarity_score !== null ? Math.round(res.similarity_score * 100) : 0;
                    const smallFace = isSmallFaceBbox(res.bbox);
                    const hasQualityIssue =
                      (res.quality_flag && res.quality_flag !== 'clear') || smallFace;
                    const needsManualCheck = res.status === 'unknown' || hasQualityIssue;

                    return (
                      <View
                        key={res.id}
                        style={[styles.faceBox, needsManualCheck && styles.faceBoxWarning]}
                      >
                        <View style={styles.rowBetween}>
                          <Text style={styles.faceTitle}>Wajah #{index + 1}</Text>
                          <View style={styles.scoreRow}>
                            <Text style={styles.scoreText}>Skor {scorePct}%</Text>
                            <StatusBadge status={res.status} />
                            {res.quality_flag && res.quality_flag !== 'clear' ? (
                              <StatusBadge status={res.quality_flag} />
                            ) : smallFace ? (
                              <StatusBadge status="too_small" />
                            ) : null}
                          </View>
                        </View>

                        {needsManualCheck ? (
                          <Text style={styles.qualityNoteText}>
                            Peringatan:{' '}
                            {res.quality_note ||
                              (res.status === 'unknown'
                                ? 'Wajah tidak dikenali (unknown).'
                                : 'Kualitas wajah kurang optimal.')}{' '}
                            Harap periksa manual.
                          </Text>
                        ) : null}

                        <Pressable
                          onPress={() => setPickerResultId(res.id)}
                          style={styles.studentSelector}
                        >
                          <View style={styles.flex1}>
                            <Text style={styles.selectorLabel}>
                              Identitas Mahasiswa (Ketuk untuk koreksi)
                            </Text>
                            <Text
                              style={[
                                styles.selectorValue,
                                !draft?.student_id && { color: COLORS.warning },
                              ]}
                            >
                              {draft?.student_label ?? 'Pilih mahasiswa...'}
                            </Text>
                          </View>
                          <Text style={styles.changeLink}>Ubah</Text>
                        </Pressable>

                        <View style={styles.pillRow}>
                          {ATTENDANCE_STATUS_OPTIONS.map((opt) => {
                            const selected = draft?.status === opt.value;
                            return (
                              <Pressable
                                key={opt.value}
                                onPress={() => updateDraftStatus(res.id, opt.value)}
                                style={[styles.statusPill, selected && styles.statusPillActive]}
                              >
                                <Text
                                  style={[
                                    styles.statusPillText,
                                    selected && styles.statusPillTextActive,
                                  ]}
                                >
                                  {opt.label}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    );
                  })
                )}

                {results.length > 0 ? (
                  <ActionButton
                    title="Konfirmasi Presensi"
                    loading={busyAction === 'confirm'}
                    onPress={handleConfirmAttendance}
                    style={styles.confirmBtn}
                  />
                ) : null}
              </Card>
            ) : null}
          </>
        ) : null}

        {/* Confirmed Attendance Records */}
        <SectionTitle
          title={`Daftar Kehadiran Sesi (${details.length})`}
          subtitle="Daftar mahasiswa yang tercatat pada sesi ini"
        />
        <Card>
          {details.length === 0 ? (
            <Text style={styles.mutedInfo}>Belum ada mahasiswa yang tercatat pada sesi ini.</Text>
          ) : (
            details.map((item) => {
              const normalized = normalizeAttendanceStatus(item.status);
              return (
                <View key={item.id} style={styles.detailRow}>
                  <View style={styles.flex1}>
                    <Text style={styles.detailName}>
                      {item.student?.name ?? `Mahasiswa #${item.student_id}`}
                    </Text>
                    <Text style={styles.detailSub}>
                      NPM: {item.student?.nim ?? '-'}
                      {item.confirmed_at ? ` · ${formatTimeId(item.confirmed_at)}` : ''}
                    </Text>
                  </View>
                  <StatusBadge status={normalized} label={normalized.toUpperCase()} />
                </View>
              );
            })
          )}
        </Card>

        <StudentPickerModal
          visible={pickerResultId !== null}
          students={students}
          selectedStudentId={
            pickerResultId !== null ? drafts[pickerResultId]?.student_id ?? null : null
          }
          usedByOtherFaces={(() => {
            const map: Record<number, string> = {};
            results.forEach((r, idx) => {
              if (r.id === pickerResultId) return;
              const d = drafts[r.id];
              if (d?.student_id) {
                map[d.student_id] = `Sudah dipilih di Wajah #${idx + 1}`;
              }
            });
            return map;
          })()}
          onSelect={(student) => {
            if (pickerResultId !== null) {
              updateDraftStudent(pickerResultId, student);
            }
          }}
          onClose={() => setPickerResultId(null)}
        />
      </ScrollView>
    );
  }

  // --- Schedule & Session Picker View ---
  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={sessionsQuery.isRefetching}
          onRefresh={() => {
            coursesQuery.refetch();
            classesQuery.refetch();
            schedulesQuery.refetch();
            sessionsQuery.refetch();
          }}
        />
      }
    >
      <Banner message={error ?? fetchError} tone="error" onDismiss={() => setError(null)} />
      <Banner message={notice} tone="success" onDismiss={() => setNotice(null)} />

      <Card>
        <View style={styles.dateLimitRow}>
          <View style={styles.flex1}>
            <Text style={styles.inputLabel}>Tanggal Sesi (YYYY-MM-DD)</Text>
            <TextInput
              value={sessionDate}
              onChangeText={setSessionDate}
              placeholder="2026-11-20"
              style={styles.dateInput}
            />
          </View>
          <View style={styles.lateInputBox}>
            <Text style={styles.inputLabel}>Batas Telat (mnt)</Text>
            <TextInput
              value={lateLimitInput}
              onChangeText={setLateLimitInput}
              keyboardType="numeric"
              placeholder="15"
              style={styles.dateInput}
            />
          </View>
        </View>

        {courses.length > 0 ? (
          <>
            <Text style={[styles.inputLabel, { marginTop: 10 }]}>Filter Mata Kuliah</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
              <Pressable
                onPress={() => {
                  setSelectedCourseId(null);
                  setSelectedClassId(null);
                }}
                style={[styles.filterChip, selectedCourseId === null && styles.filterChipActive]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    selectedCourseId === null && styles.filterChipTextActive,
                  ]}
                >
                  Semua MK
                </Text>
              </Pressable>
              {courses.map((c) => {
                const active = selectedCourseId === c.id;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => {
                      setSelectedCourseId(c.id);
                      setSelectedClassId(null);
                    }}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                  >
                    <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                      {c.code} · {c.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        ) : null}

        {classes.length > 0 ? (
          <>
            <Text style={[styles.inputLabel, { marginTop: 8 }]}>Filter Kelas</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
              <Pressable
                onPress={() => setSelectedClassId(null)}
                style={[styles.filterChip, selectedClassId === null && styles.filterChipActive]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    selectedClassId === null && styles.filterChipTextActive,
                  ]}
                >
                  Semua Kelas
                </Text>
              </Pressable>
              {classes
                .filter((k) => selectedCourseId === null || k.course_id === selectedCourseId)
                .map((k) => {
                  const active = selectedClassId === k.id;
                  return (
                    <Pressable
                      key={k.id}
                      onPress={() => setSelectedClassId(k.id)}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                    >
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                        {k.name} ({k.course?.code ?? ''})
                      </Text>
                    </Pressable>
                  );
                })}
            </ScrollView>
          </>
        ) : null}
      </Card>

      <SectionTitle
        title="Jadwal Kelas Tersedia"
        subtitle="Pilih jadwal untuk membuka sesi presensi baru"
      />
      {loadingList ? (
        <ActivityIndicator size="large" color={COLORS.primary} style={styles.loader} />
      ) : (() => {
        const filteredSchedules = schedules.filter((sched) => {
          if (selectedClassId !== null && sched.class_id !== selectedClassId) return false;
          if (selectedCourseId !== null && sched.kelas?.course_id !== selectedCourseId) return false;
          return true;
        });

        if (filteredSchedules.length === 0) {
          return (
            <Card>
              <Text style={styles.mutedInfo}>Tidak ada jadwal kelas yang cocok dengan filter.</Text>
            </Card>
          );
        }

        return filteredSchedules.map((sched) => (
          <Card key={sched.id}>
            <View style={styles.rowBetween}>
              <Text style={styles.courseCode}>{sched.kelas?.course?.code ?? 'MK'}</Text>
              <Text style={styles.roomBadge}>
                {sched.day} · {sched.start_time.slice(0, 5)}–{sched.end_time.slice(0, 5)}
              </Text>
            </View>
            <Text style={styles.cardTitle}>{sched.kelas?.course?.name ?? 'Mata Kuliah'}</Text>
            <Text style={styles.metaText}>
              Kelas {sched.kelas?.name ?? '-'} · Ruang {sched.room ?? '-'}
            </Text>
            <ActionButton
              title="Buka Sesi Presensi"
              loading={busyAction === `open-${sched.id}`}
              onPress={() => handleStartSession(sched.id)}
              style={styles.openSessionBtn}
            />
          </Card>
        ));
      })()}

      <SectionTitle
        title="Riwayat Sesi Presensi"
        subtitle="Ketuk sesi untuk lanjut scan wajah atau lihat daftar kehadiran"
      />
      {recentSessions.length === 0 ? (
        <Card>
          <Text style={styles.mutedInfo}>Belum ada sesi presensi yang tercatat.</Text>
        </Card>
      ) : (
        recentSessions.map((sess) => (
          <Pressable
            key={sess.id}
            onPress={() => {
              setError(null);
              setNotice(null);
              setActiveSessionId(sess.id);
            }}
          >
            <Card>
              <View style={styles.rowBetween}>
                <Text style={styles.courseCode}>
                  #{sess.id} • {sess.schedule?.kelas?.course?.code ?? 'MK'} ·{' '}
                  {sess.schedule?.kelas?.name ?? '-'}
                </Text>
                <StatusBadge status={sess.status} />
              </View>
              <Text style={styles.cardTitle}>
                {sess.schedule?.kelas?.course?.name ?? 'Sesi Presensi'}
              </Text>
              <Text style={styles.metaText}>
                Tanggal: {formatDateOnly(sess.date)} · Batas telat {sess.batas_terlambat_menit ?? 15}{' '}
                mnt
              </Text>
            </Card>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 28 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  loader: { marginVertical: 24 },
  backBtn: { marginBottom: 10, paddingVertical: 6 },
  backBtnText: { color: COLORS.primary, fontSize: 14, fontWeight: '700' },
  dateLimitRow: { flexDirection: 'row', gap: 10 },
  lateInputBox: { width: 115 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginBottom: 5 },
  dateInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    backgroundColor: COLORS.bg,
    color: COLORS.text,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  courseCode: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  roomBadge: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginTop: 4 },
  metaText: { fontSize: 12, color: COLORS.muted, marginTop: 4 },
  openSessionBtn: { marginTop: 10 },
  statusActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  flexBtn: { flex: 1 },
  smallCancelBtn: { width: 105 },
  scanModeRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 4,
    marginBottom: 12,
    gap: 4,
  },
  scanModeBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
  },
  scanModeBtnActive: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  scanModeText: { fontSize: 11, fontWeight: '600', color: COLORS.muted, textAlign: 'center' },
  scanModeTextActive: { color: COLORS.primary, fontWeight: '700' },
  liveWrap: { gap: 12 },
  overlayMiniCard: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    maxWidth: 185,
  },
  overlayMiniName: { fontSize: 12, fontWeight: '800', color: COLORS.text },
  overlayMiniSub: { fontSize: 10, fontWeight: '600', color: COLORS.primaryDark, marginTop: 1 },
  statusPanel: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    padding: 12,
    gap: 8,
  },
  statusPanelTitle: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  statusPanelMuted: { fontSize: 12, color: COLORS.muted, lineHeight: 17 },
  scanningBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    backgroundColor: COLORS.primarySoft,
    padding: 12,
    gap: 6,
  },
  scanningLabel: { fontSize: 10, fontWeight: '800', color: COLORS.primaryDark, letterSpacing: 0.4 },
  scanningTimer: { fontSize: 13, fontWeight: '800', color: COLORS.primary },
  scanningName: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  scanningMeta: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: { height: '100%', backgroundColor: COLORS.primary, borderRadius: 999 },
  livenessOk: { fontSize: 12, fontWeight: '700', color: COLORS.success, marginTop: 2 },
  livenessPrompt: { fontSize: 12, fontWeight: '600', color: COLORS.skyDark, lineHeight: 17 },
  unknownHoldBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: COLORS.warningSoft,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  unknownHoldTitle: { fontSize: 13, fontWeight: '700', color: COLORS.warning },
  unknownHoldSub: { fontSize: 12, color: '#92400E', textAlign: 'center' },
  cooldownSub: { fontSize: 11, fontWeight: '600', color: COLORS.success, marginTop: 4 },
  cooldownFailSub: { fontSize: 11, fontWeight: '600', color: COLORS.danger, marginTop: 4 },
  photoBtnRow: { flexDirection: 'row', gap: 10 },
  previewWrap: { marginTop: 12 },
  previewImg: { width: '100%', height: 210, borderRadius: 12, backgroundColor: '#E2E8F0' },
  processBtn: { marginTop: 10 },
  uploadResultCard: {
    marginTop: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    padding: 12,
    gap: 8,
  },
  uploadFaceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    padding: 10,
  },
  unknownFaceText: { fontSize: 13, fontWeight: '600', color: COLORS.warning },
  recordedItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  recordedItemName: { flex: 1, fontSize: 12, fontWeight: '700', color: COLORS.text },
  outcomeSuccess: {
    marginTop: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    backgroundColor: COLORS.successSoft,
    padding: 14,
    gap: 4,
  },
  outcomeName: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginTop: 4 },
  outcomeMeta: { fontSize: 12, fontWeight: '600', color: COLORS.success },
  outcomeFail: {
    marginTop: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECDD3',
    backgroundColor: COLORS.dangerSoft,
    padding: 14,
    gap: 4,
  },
  outcomeFailText: { fontSize: 12, fontWeight: '600', color: COLORS.danger, marginTop: 4 },
  pollingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
  },
  pollingText: { flex: 1, fontSize: 12, fontWeight: '600', color: COLORS.primaryDark },
  filterRow: { marginBottom: 4 },
  filterChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: COLORS.bg,
    marginRight: 8,
  },
  filterChipActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  filterChipText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  filterChipTextActive: { color: COLORS.primaryDark },
  mutedInfo: { fontSize: 13, color: COLORS.muted, marginTop: 8, lineHeight: 18 },
  recTabs: { marginBottom: 10 },
  recTab: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    marginRight: 8,
  },
  recTabActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  recTabText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  recTabTextActive: { color: COLORS.primaryDark },
  auditText: { fontSize: 11, color: COLORS.muted, fontWeight: '600' },
  cautionBox: {
    backgroundColor: COLORS.warningSoft,
    borderRadius: 10,
    padding: 10,
    marginTop: 6,
    marginBottom: 4,
  },
  cautionText: { fontSize: 12, color: '#92400E', lineHeight: 17 },
  faceBox: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
    marginTop: 10,
    backgroundColor: COLORS.bg,
  },
  faceBoxWarning: { borderColor: COLORS.warning, backgroundColor: '#FFFBEB' },
  faceTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  scoreText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  qualityNoteText: { fontSize: 12, color: COLORS.warning, fontWeight: '600', marginTop: 4 },
  studentSelector: {
    marginTop: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  flex1: { flex: 1 },
  selectorLabel: { fontSize: 11, color: COLORS.muted },
  selectorValue: { fontSize: 13, fontWeight: '700', color: COLORS.text, marginTop: 2 },
  changeLink: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  pillRow: { flexDirection: 'row', gap: 5, marginTop: 8 },
  statusPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
  },
  statusPillActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primary },
  statusPillText: { fontSize: 11, fontWeight: '600', color: COLORS.muted },
  statusPillTextActive: { color: '#FFFFFF' },
  confirmBtn: { marginTop: 14 },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 8,
  },
  detailName: { fontSize: 14, fontWeight: '600', color: COLORS.text },
  detailSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
});
