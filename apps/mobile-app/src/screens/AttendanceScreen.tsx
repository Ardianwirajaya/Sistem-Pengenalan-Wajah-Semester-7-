import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ApiError,
  closeAttendanceSession,
  createAttendanceSession,
  getAttendanceSession,
  getAttendanceSessions,
  getSchedules,
  isSessionOpenStatus,
  normalizeAttendanceStatus,
  uploadRecognitionPhoto,
  type AttendanceSession,
  type ClassSchedule,
  type LivenessMetrics,
  type PhotoAsset,
  type RecognitionSession,
} from '../api/client';
import { LiveCameraCapture, type CameraSnapshot } from '../components/LiveCameraCapture';
import { ActionButton, Banner, COLORS, Card, StatusBadge } from '../components/Ui';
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

export function AttendanceScreen() {
  const [openSessions, setOpenSessions] = useState<AttendanceSession[]>([]);
  const [schedules, setSchedules] = useState<ClassSchedule[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [activeSessionDetail, setActiveSessionDetail] = useState<AttendanceSession | null>(null);
  const [photoMode, setPhotoMode] = useState<'webcam' | 'upload'>('webcam');

  // Form buka sesi baru
  const [showNewSession, setShowNewSession] = useState(false);
  const [newScheduleId, setNewScheduleId] = useState<string>('');
  const [newDate, setNewDate] = useState<string>(todayYmd);
  const [newLateLimit, setNewLateLimit] = useState<string>('15');
  const [creatingSession, setCreatingSession] = useState(false);
  const [closingSession, setClosingSession] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  // State kamera & pemindaian otomatis
  const [cameraActive, setCameraActive] = useState(false);
  const captureSnapshotRef = useRef<(() => Promise<CameraSnapshot | null>) | null>(null);
  const stableMatchRef = useRef<StableMatchState | null>(null);
  const missCountRef = useRef<number>(0);
  const unknownStartedAtRef = useRef<number | null>(null);
  const outcomeUntilRef = useRef<number>(0);

  const [stableMatch, setStableMatch] = useState<StableMatchState | null>(null);
  const [unknownHoldActive, setUnknownHoldActive] = useState(false);
  const [scanOutcome, setScanOutcome] = useState<ScanOutcome | null>(null);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [error, setError] = useState<string | null>(null);

  // State upload foto single-shot
  const [uploadAsset, setUploadAsset] = useState<PhotoAsset | null>(null);
  const [uploadProcessing, setUploadProcessing] = useState(false);
  const [uploadRecording, setUploadRecording] = useState(false);
  const [uploadResult, setUploadResult] = useState<RecognitionSession | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Animated scanline (top 12% <-> 84%)
  const scanlineAnim = useRef(new Animated.Value(0)).current;

  const loadSessionDetail = useCallback(async (sessionId: number) => {
    try {
      const detail = await getAttendanceSession(sessionId);
      setActiveSessionDetail(detail);
    } catch {
      // Abaikan error refresh sementara
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    try {
      const [sessionsRes, schedulesRes] = await Promise.all([
        getAttendanceSessions({ status: 'open' }),
        getSchedules(),
      ]);

      setOpenSessions(sessionsRes.data);
      setSchedules(schedulesRes);

      setSelectedSessionId((prev) =>
        prev || (sessionsRes.data.length > 0 ? String(sessionsRes.data[0].id) : ''),
      );
      setNewScheduleId((prev) =>
        prev || (schedulesRes.length > 0 ? String(schedulesRes[0].id) : ''),
      );
    } catch (err) {
      setError(formatError(err));
    } finally {
      setRefreshing(false);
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

  // Real-time ticker untuk progres 5 detik & jeda cooldown
  useEffect(() => {
    if (!cameraActive) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setNowTs(now);
      if (outcomeUntilRef.current > 0 && now >= outcomeUntilRef.current) {
        outcomeUntilRef.current = 0;
        setScanOutcome(null);
      }
    }, 150);
    return () => clearInterval(timer);
  }, [cameraActive]);

  // Animasi garis pindai horizontal saat sedang mendeteksi
  const showScanline =
    cameraActive &&
    Boolean(stableMatch || unknownHoldActive) &&
    !(scanOutcome && scanOutcome.until > nowTs);

  useEffect(() => {
    if (!showScanline) {
      scanlineAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanlineAnim, {
          toValue: 1,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: false,
        }),
        Animated.timing(scanlineAnim, {
          toValue: 0,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: false,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [showScanline, scanlineAnim]);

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
          await sleep(300);
          continue;
        }

        try {
          const previewRes = await uploadRecognitionPhoto(sessionId, snap.asset, { record: false });
          if (cancelled) break;

          const resList = previewRes.results || [];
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
              const recordedRes = await uploadRecognitionPhoto(sessionId, snap.asset, {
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
                statusLabel: savedStatus === 'present' ? 'Hadir' : normalizeAttendanceStatus(savedStatus),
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
  }, [cameraActive, selectedSessionId, loadSessionDetail]);

  async function handleCreateSession() {
    if (!newScheduleId || !newDate.trim()) {
      setError('Pilih jadwal kelas dan tanggal terlebih dahulu.');
      return;
    }
    setCreatingSession(true);
    setError(null);
    setSessionNotice(null);
    try {
      const created = await createAttendanceSession(Number(newScheduleId), newDate.trim(), {
        batas_terlambat_menit: Number(newLateLimit) || 15,
      });
      setOpenSessions((prev) => [created, ...prev]);
      setSelectedSessionId(String(created.id));
      setShowNewSession(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        try {
          const existing = await getAttendanceSessions({
            class_schedule_id: Number(newScheduleId),
            date: newDate.trim(),
          });
          if (existing.data.length > 0) {
            const match = existing.data[0];
            setOpenSessions((prev) =>
              prev.some((s) => s.id === match.id) ? prev : [match, ...prev],
            );
            setSelectedSessionId(String(match.id));
            setShowNewSession(false);
            setSessionNotice('Sesi untuk jadwal & tanggal ini sudah ada — sesi dipilih.');
            return;
          }
        } catch {
          // fall through
        }
      }
      setError(formatError(err));
    } finally {
      setCreatingSession(false);
    }
  }

  function handleCloseSession() {
    if (!selectedSessionId) return;
    confirmAction(
      'Tutup Sesi (Auto-Alpha)',
      'Tutup sesi presensi ini? Mahasiswa terdaftar di kelas yang belum melakukan scan akan otomatis berstatus Alpha.',
      async () => {
        setClosingSession(true);
        setError(null);
        setSessionNotice(null);
        try {
          const res = await closeAttendanceSession(Number(selectedSessionId));
          setSessionNotice(
            `${res.message} (Hadir: ${res.summary.hadir}, Terlambat: ${res.summary.terlambat}, Alpha: ${res.summary.alpha})`,
          );
          await loadSessionDetail(Number(selectedSessionId));
          const refreshed = await getAttendanceSessions({ status: 'open' });
          setOpenSessions(refreshed.data);
        } catch (err) {
          setError(formatError(err));
        } finally {
          setClosingSession(false);
        }
      },
    );
  }

  async function handlePickUploadPhoto(source: 'camera' | 'library') {
    setUploadError(null);
    const { asset, error: pickErr } = await pickImageAsset(source);
    if (pickErr) {
      setUploadError(pickErr);
      return;
    }
    if (asset) {
      setUploadAsset(asset);
      setUploadResult(null);
      setUploadError(null);
    }
  }

  async function handleProcessUpload() {
    if (!uploadAsset || !selectedSessionId) return;
    setUploadProcessing(true);
    setUploadError(null);
    setUploadResult(null);
    try {
      const res = await uploadRecognitionPhoto(Number(selectedSessionId), uploadAsset, {
        record: false,
      });
      setUploadResult(res);
    } catch (err) {
      setUploadError(formatError(err));
    } finally {
      setUploadProcessing(false);
    }
  }

  async function handleRecordUpload() {
    if (!uploadAsset || !selectedSessionId) return;
    setUploadRecording(true);
    setUploadError(null);
    try {
      const res = await uploadRecognitionPhoto(Number(selectedSessionId), uploadAsset, {
        record: true,
        auto_record: true,
        liveness_verified: true,
      });
      setUploadResult(res);
      if ((res.attendance_records ?? []).length === 0) {
        setUploadError('Tidak ada kehadiran yang tercatat — coba proses ulang foto.');
      }
      await loadSessionDetail(Number(selectedSessionId));
    } catch (err) {
      setUploadError(formatError(err));
    } finally {
      setUploadRecording(false);
    }
  }

  const isWebcamLive = photoMode === 'webcam' && cameraActive;
  const sessionClosed = activeSessionDetail?.status === 'closed';
  const hasUploadMatched = (uploadResult?.results ?? []).some(
    (r) => r.status === 'matched' && r.candidate_student_id != null && r.candidate_student != null,
  );
  const isUploadRecorded = (uploadResult?.attendance_records ?? []).length > 0;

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

  const scanlineTop = scanlineAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['12%', '84%'],
  });

  const biometricOverlay = (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* 4 Sudut bingkai Indigo / Sky */}
      <View style={[styles.corner, styles.cornerTL]} />
      <View style={[styles.corner, styles.cornerTR]} />
      <View style={[styles.corner, styles.cornerBL]} />
      <View style={[styles.corner, styles.cornerBR]} />

      {/* Animasi garis pindai horizontal */}
      {showScanline ? (
        <Animated.View style={[styles.scanline, { top: scanlineTop }]} />
      ) : null}

      {/* Pill status ringan */}
      <View style={styles.overlayTopPillWrap}>
        {!selectedSessionId ? (
          <View style={[styles.overlayPill, styles.overlayPillWarn]}>
            <Text style={styles.overlayPillTextWarn}>Pilih sesi presensi dahulu</Text>
          </View>
        ) : scanOutcome?.kind === 'success' && cooldownRemainingMs > 0 ? (
          <View style={[styles.overlayPill, styles.overlayPillSuccess]}>
            <Text style={styles.overlayPillTextLight} numberOfLines={1}>
              ✓ {scanOutcome.studentName} • {scanOutcome.statusLabel}
            </Text>
          </View>
        ) : scanOutcome?.kind === 'failed' && cooldownRemainingMs > 0 ? (
          <View style={[styles.overlayPill, styles.overlayPillDanger]}>
            <Text style={styles.overlayPillTextLight}>✕ Scan Gagal</Text>
          </View>
        ) : stableMatch ? (
          <View style={[styles.overlayPill, styles.overlayPillPrimary]}>
            <Text style={styles.overlayPillTextPrimary}>Memindai • {holdSeconds}/5d</Text>
          </View>
        ) : (
          <View style={[styles.overlayPill, styles.overlayPillIdle]}>
            <View style={styles.emeraldDot} />
            <Text style={styles.overlayPillTextIdle}>Biometric Scanner Siaga</Text>
          </View>
        )}
      </View>

      {/* Progres badge di kanan bawah saat mendeteksi 5 detik */}
      {stableMatch && !cooldownRemainingMs ? (
        <View style={styles.overlayProgressBadge}>
          <View style={styles.overlaySecCircle}>
            <Text style={styles.overlaySecText}>{holdSeconds}s</Text>
          </View>
          <View style={styles.overlayMatchInfo}>
            <Text style={styles.overlayMatchName} numberOfLines={1}>
              {stableMatch.name}
            </Text>
            <Text style={styles.overlayMatchScore}>
              {Math.round(stableMatch.score * 100)}% cocok
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadInitialData();
            if (selectedSessionId) loadSessionDetail(Number(selectedSessionId));
          }}
        />
      }
    >
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.flex1}>
          <Text style={styles.pageTitle}>Kamera Presensi Biometrik</Text>
          <Text style={styles.pageSub}>
            Deteksi wajah otomatis 5 detik — status Hadir atau Terlambat dicatat langsung ke sesi
          </Text>
        </View>
      </View>

      {selectedSessionId && isSessionOpenStatus(activeSessionDetail?.status ?? 'open') ? (
        <ActionButton
          title="Tutup Sesi (Auto-Alpha)"
          variant="danger"
          loading={closingSession}
          onPress={handleCloseSession}
          style={styles.closeSessionBtn}
        />
      ) : null}

      {/* Pilihan Sesi Presensi Aktif */}
      <Card>
        <View style={styles.rowBetween}>
          <Text style={styles.cardHeading}>Sesi Presensi Aktif (Open / Active)</Text>
          <Pressable
            onPress={() => setShowNewSession((v) => !v)}
            style={styles.newSessionToggleBtn}
          >
            <Text style={styles.newSessionToggleText}>
              {showNewSession ? 'Tutup Form' : '+ Buka Sesi Baru'}
            </Text>
          </Pressable>
        </View>

        {openSessions.length === 0 ? (
          <Text style={styles.mutedInfo}>
            Belum ada sesi presensi aktif. Klik &quot;+ Buka Sesi Baru&quot; untuk membuka sesi.
          </Text>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipScroll}
          >
            {openSessions.map((s) => {
              const selected = selectedSessionId === String(s.id);
              return (
                <Pressable
                  key={s.id}
                  onPress={() => setSelectedSessionId(String(s.id))}
                  style={[styles.sessionChip, selected && styles.sessionChipActive]}
                >
                  <Text style={[styles.chipTitle, selected && styles.chipTextActive]}>
                    #{s.id} • {formatDateOnly(s.date)}
                  </Text>
                  <Text style={[styles.chipSub, selected && styles.chipTextActive]}>
                    {s.schedule?.kelas?.course?.name || 'Matkul'} ({s.schedule?.kelas?.name || 'Kelas'})
                  </Text>
                  <Text style={[styles.chipSub, selected && styles.chipTextActive]}>
                    Batas telat {s.batas_terlambat_menit ?? 15} menit
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {showNewSession ? (
          <View style={styles.newSessionBox}>
            <Text style={styles.fieldLabel}>Jadwal Kelas</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
              {schedules.map((sch) => {
                const selected = newScheduleId === String(sch.id);
                return (
                  <Pressable
                    key={sch.id}
                    onPress={() => setNewScheduleId(String(sch.id))}
                    style={[styles.filterPill, selected && styles.filterPillActive]}
                  >
                    <Text style={[styles.filterPillText, selected && styles.filterPillTextActive]}>
                      {sch.kelas?.course?.code} - {sch.kelas?.name} ({sch.day}{' '}
                      {sch.start_time.slice(0, 5)})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.formRow}>
              <View style={styles.flex1}>
                <Text style={styles.fieldLabel}>Tanggal</Text>
                <TextInput
                  value={newDate}
                  onChangeText={setNewDate}
                  placeholder="YYYY-MM-DD"
                  style={styles.input}
                />
              </View>
              <View style={styles.lateCol}>
                <Text style={styles.fieldLabel}>Batas Telat (mnt)</Text>
                <TextInput
                  value={newLateLimit}
                  onChangeText={setNewLateLimit}
                  keyboardType="numeric"
                  placeholder="15"
                  style={styles.input}
                />
              </View>
            </View>

            <ActionButton
              title="Buat & Pilih Sesi"
              loading={creatingSession}
              disabled={!newScheduleId}
              onPress={handleCreateSession}
              style={styles.createBtn}
            />
          </View>
        ) : null}
      </Card>

      <Banner message={error} tone="error" onDismiss={() => setError(null)} />
      <Banner message={sessionNotice} tone="success" onDismiss={() => setSessionNotice(null)} />

      {/* Panel Kamera / Upload */}
      <Card>
        <View style={styles.cameraHeader}>
          <Text style={styles.cardHeading}>
            {photoMode === 'webcam' ? 'Biometric Camera Feed' : 'Upload Foto Recognition'}
          </Text>
          <View style={styles.modeSwitcher}>
            <Pressable
              onPress={() => setPhotoMode('webcam')}
              style={[styles.modeBtn, photoMode === 'webcam' && styles.modeBtnActive]}
            >
              <Text style={[styles.modeBtnText, photoMode === 'webcam' && styles.modeBtnTextActive]}>
                Kamera
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setCameraActive(false);
                setPhotoMode('upload');
              }}
              style={[styles.modeBtn, photoMode === 'upload' && styles.modeBtnActive]}
            >
              <Text style={[styles.modeBtnText, photoMode === 'upload' && styles.modeBtnTextActive]}>
                Upload Foto
              </Text>
            </Pressable>
          </View>
        </View>

        {photoMode === 'webcam' ? (
          <View style={styles.webcamSection}>
            <View style={styles.webcamStatusRow}>
              <StatusBadge
                status={cameraActive ? 'izin' : 'closed'}
                label={cameraActive ? 'PEMINDAIAN OTOMATIS AKTIF' : 'KAMERA NONAKTIF'}
              />
            </View>

            <LiveCameraCapture
              showCaptureButton={false}
              onActiveChange={setCameraActive}
              captureSnapshotRef={captureSnapshotRef}
              overlay={biometricOverlay}
            />
          </View>
        ) : (
          <View style={styles.uploadSection}>
            <View style={styles.uploadPickRow}>
              <ActionButton
                title="Pilih dari Galeri"
                variant="outline"
                onPress={() => handlePickUploadPhoto('library')}
                style={styles.flex1}
              />
              <ActionButton
                title="Ambil Foto"
                variant="outline"
                onPress={() => handlePickUploadPhoto('camera')}
                style={styles.flex1}
              />
            </View>

            {uploadAsset ? (
              <View style={styles.uploadPreviewBox}>
                <Image
                  source={{ uri: uploadAsset.uri }}
                  style={styles.uploadPreviewImg}
                  resizeMode="contain"
                />
              </View>
            ) : (
              <Text style={styles.mutedInfo}>
                Pilih foto (JPG / PNG) dari galeri atau kamera untuk mengenali wajah secara manual.
              </Text>
            )}

            <ActionButton
              title="Proses & Kenali Wajah"
              loading={uploadProcessing}
              disabled={!uploadAsset || !selectedSessionId || uploadProcessing || sessionClosed}
              onPress={handleProcessUpload}
            />

            <Banner message={uploadError} tone="error" onDismiss={() => setUploadError(null)} />

            {uploadResult ? (
              <View style={styles.uploadResultBox}>
                <View style={styles.rowBetween}>
                  <Text style={styles.uploadResultTitle}>
                    Hasil Pengenalan ({(uploadResult.results ?? []).length} wajah)
                  </Text>
                  <Text style={styles.uploadResultMeta}>
                    {uploadResult.model_version || '—'} • {uploadResult.processing_time_ms ?? 0} ms
                  </Text>
                </View>

                {uploadResult.error_message ? (
                  <Banner message={uploadResult.error_message} tone="warning" />
                ) : null}

                {(uploadResult.results ?? []).length === 0 && !uploadResult.error_message ? (
                  <Text style={styles.mutedInfo}>Tidak ada wajah terdeteksi pada foto.</Text>
                ) : null}

                {(uploadResult.results ?? []).length > 0 ? (
                  <View style={styles.uploadFacesList}>
                    {uploadResult.results!.map((r) => {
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
                              <Text style={styles.unknownFaceLabel}>Wajah tidak dikenali</Text>
                            )}
                          </View>
                          <StatusBadge
                            status={matched ? 'active' : 'closed'}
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
                  </View>
                ) : null}

                {hasUploadMatched && !isUploadRecorded ? (
                  <ActionButton
                    title="Catat Kehadiran"
                    loading={uploadRecording}
                    disabled={uploadRecording}
                    onPress={handleRecordUpload}
                    style={styles.recordBtn}
                  />
                ) : null}

                {isUploadRecorded ? (
                  <View style={styles.recordedBox}>
                    <Text style={styles.recordedTitle}>✓ Kehadiran tercatat:</Text>
                    {(uploadResult.attendance_records ?? []).map((d) => {
                      const matchedCandidate = uploadResult.results?.find(
                        (r) => r.candidate_student_id === d.student_id,
                      )?.candidate_student;
                      const studentInfo = d.student ?? matchedCandidate;
                      const statusLabel = normalizeAttendanceStatus(d.status);
                      return (
                        <View key={d.id} style={styles.recordedRow}>
                          <Text style={styles.recordedStudent} numberOfLines={1}>
                            {studentInfo?.name || `Student #${d.student_id}`}
                            {studentInfo?.nim ? ` (${studentInfo.nim})` : ''}
                          </Text>
                          <StatusBadge status={statusLabel} label={statusLabel.toUpperCase()} />
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        )}
      </Card>

      {/* Kartu Status AI Real-Time */}
      <Card>
        <View style={styles.cameraHeader}>
          <Text style={styles.cardHeading}>Status AI Real-Time</Text>
          <StatusBadge
            status={isWebcamLive ? 'active' : photoMode === 'upload' ? 'primary' : 'closed'}
            label={isWebcamLive ? 'LIVE' : photoMode === 'upload' ? 'UPLOAD' : 'STANDBY'}
          />
        </View>

        <View style={styles.statusBody}>
          {photoMode === 'upload' ? (
            <View style={styles.centerState}>
              <Text style={styles.stateTitle}>Mode Upload Foto</Text>
              <Text style={styles.stateDesc}>
                Pilih foto di panel atas, lalu ketuk Proses &amp; Kenali Wajah untuk melihat hasil pengenalan.
              </Text>
            </View>
          ) : !isWebcamLive ? (
            <View style={styles.centerState}>
              <Text style={styles.stateTitle}>Siap Memindai</Text>
              <Text style={styles.stateDesc}>
                Ketuk Nyalakan Kamera untuk memulai presensi biometrik 5 detik secara otomatis.
              </Text>
            </View>
          ) : !selectedSessionId ? (
            <View style={styles.centerState}>
              <Text style={[styles.stateTitle, { color: COLORS.warning }]}>Sesi Belum Dipilih</Text>
              <Text style={styles.stateDesc}>
                Pilih atau buka sesi presensi terlebih dahulu.
              </Text>
            </View>
          ) : scanOutcome?.kind === 'success' && cooldownRemainingMs > 0 ? (
            <View style={styles.outcomeSuccessBox}>
              <StatusBadge status={scanOutcome.statusLabel} label="SCAN BERHASIL" />
              <Text style={styles.outcomeName}>{scanOutcome.studentName}</Text>
              <Text style={styles.outcomeNim}>{scanOutcome.studentNim}</Text>
              <View style={styles.outcomeMetaRow}>
                <Text style={styles.outcomeTime}>{scanOutcome.recordedAt}</Text>
                <StatusBadge status={scanOutcome.statusLabel} label={scanOutcome.statusLabel} />
              </View>
              <Text style={styles.outcomeCooldownSuccess}>
                Siap memindai berikutnya dalam {cooldownSec} detik...
              </Text>
            </View>
          ) : scanOutcome?.kind === 'failed' && cooldownRemainingMs > 0 ? (
            <View style={styles.outcomeFailBox}>
              <StatusBadge status="failed" label="SCAN GAGAL" />
              <Text style={styles.outcomeFailMsg}>Scan Gagal — {scanOutcome.message}</Text>
              <Text style={styles.outcomeCooldownFail}>
                Kembali memindai dalam {cooldownSec} detik...
              </Text>
            </View>
          ) : stableMatch ? (
            <View style={styles.scanningBox}>
              <Text style={styles.scanningKicker}>MEMINDAI IDENTITAS • {holdSeconds}/5s</Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${holdPct}%` }]} />
              </View>
              <Text style={styles.outcomeName}>{stableMatch.name}</Text>
              <Text style={styles.outcomeNim}>
                {stableMatch.nim} • Kemiripan {Math.round(stableMatch.score * 100)}%
              </Text>
              {stableMatch.livenessVerified ? (
                <View style={styles.livenessOkPill}>
                  <Text style={styles.livenessOkText}>
                    ✓ Liveness Terverifikasi — Menunggu selesai...
                  </Text>
                </View>
              ) : (
                <View style={styles.livenessPromptBox}>
                  <Text style={styles.livenessPromptText}>
                    Terdeteksi: {stableMatch.name} — Silakan berkedip atau gerakkan kepala sedikit...
                  </Text>
                </View>
              )}
            </View>
          ) : unknownHoldActive ? (
            <View style={styles.unknownBox}>
              <ActivityIndicator size="small" color={COLORS.warning} />
              <Text style={styles.unknownTitle}>Mencocokkan Wajah...</Text>
              <Text style={styles.unknownSub}>
                Pastikan wajah terlihat jelas menghadap kamera ({unknownSeconds}/5 detik)
              </Text>
            </View>
          ) : (
            <View style={styles.centerState}>
              <Text style={styles.stateTitle}>Arahkan wajah ke kamera...</Text>
              <Text style={styles.stateDesc}>
                AI akan menghitung stabilitas wajah 5 detik lalu mencatat Hadir/Terlambat secara otomatis.
              </Text>
            </View>
          )}
        </View>

        <View style={styles.statusFooter}>
          {photoMode === 'upload' ? (
            <>
              <Text style={styles.footerLabel}>Mode upload foto</Text>
              <Text style={styles.footerValue}>Single-shot • Manual</Text>
            </>
          ) : (
            <>
              <Text style={styles.footerLabel}>Ambang stabilitas</Text>
              <Text style={styles.footerValue}>5 detik • Auto-Record</Text>
            </>
          )}
        </View>
      </Card>

      {/* Daftar Kehadiran Sesi */}
      {selectedSessionId ? (
        <Card>
          <View style={styles.cameraHeader}>
            <Text style={styles.cardHeading}>
              Daftar Kehadiran Sesi #{selectedSessionId} ({sessionDetails.length} mhs)
            </Text>
            <Text style={styles.autoUpdateTag}>● Terupdate otomatis</Text>
          </View>

          {sessionDetails.length === 0 ? (
            <Text style={styles.mutedInfo}>Belum ada mahasiswa yang tercatat pada sesi ini.</Text>
          ) : (
            sessionDetails.map((d) => {
              const label = normalizeAttendanceStatus(d.status);
              return (
                <View key={d.id} style={styles.detailRow}>
                  <View style={styles.flex1}>
                    <Text style={styles.detailName}>
                      {d.student?.name || `Student #${d.student_id}`}
                    </Text>
                    <Text style={styles.detailSub}>
                      NPM: {d.student?.nim || '—'} ·{' '}
                      {d.confirmed_at ? formatTimeId(d.confirmed_at) : '—'}
                    </Text>
                  </View>
                  <StatusBadge status={label} label={label.toUpperCase()} />
                </View>
              );
            })
          )}
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 28 },
  flex1: { flex: 1 },
  headerRow: { marginBottom: 10 },
  pageTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  pageSub: { fontSize: 12, color: COLORS.muted, marginTop: 2, lineHeight: 17 },
  closeSessionBtn: { marginBottom: 12 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardHeading: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  newSessionToggleBtn: {
    borderWidth: 1,
    borderColor: '#C7D2FE',
    backgroundColor: COLORS.primarySoft,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  newSessionToggleText: { fontSize: 11, fontWeight: '700', color: COLORS.primaryDark },
  mutedInfo: { fontSize: 12, color: COLORS.muted, marginTop: 8, lineHeight: 17 },
  chipScroll: { marginTop: 10 },
  sessionChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: COLORS.bg,
    marginRight: 8,
    minWidth: 175,
  },
  sessionChipActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  chipTitle: { fontSize: 12, fontWeight: '800', color: COLORS.text },
  chipSub: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
  chipTextActive: { color: COLORS.primaryDark },
  newSessionBox: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginTop: 6, marginBottom: 4 },
  filterPill: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    backgroundColor: COLORS.bg,
    marginRight: 8,
  },
  filterPillActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  filterPillText: { fontSize: 11, fontWeight: '600', color: COLORS.muted },
  filterPillTextActive: { color: COLORS.primaryDark, fontWeight: '700' },
  formRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  lateCol: { width: 115 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    backgroundColor: COLORS.bg,
    color: COLORS.text,
  },
  createBtn: { marginTop: 12 },
  cameraHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 10,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  // Biometric overlay styles
  corner: {
    position: 'absolute',
    width: 28,
    height: 28,
  },
  cornerTL: {
    top: 14,
    left: 14,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderColor: '#38BDF8',
    borderTopLeftRadius: 10,
  },
  cornerTR: {
    top: 14,
    right: 14,
    borderTopWidth: 2.5,
    borderRightWidth: 2.5,
    borderColor: '#818CF8',
    borderTopRightRadius: 10,
  },
  cornerBL: {
    bottom: 14,
    left: 14,
    borderBottomWidth: 2.5,
    borderLeftWidth: 2.5,
    borderColor: '#818CF8',
    borderBottomLeftRadius: 10,
  },
  cornerBR: {
    bottom: 14,
    right: 14,
    borderBottomWidth: 2.5,
    borderRightWidth: 2.5,
    borderColor: '#38BDF8',
    borderBottomRightRadius: 10,
  },
  scanline: {
    position: 'absolute',
    left: 28,
    right: 28,
    height: 2,
    backgroundColor: '#38BDF8',
  },
  overlayTopPillWrap: {
    position: 'absolute',
    top: 14,
    left: 50,
    right: 50,
    alignItems: 'flex-start',
  },
  overlayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
  },
  overlayPillWarn: { backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#FDE68A' },
  overlayPillTextWarn: { fontSize: 11, fontWeight: '700', color: COLORS.warning },
  overlayPillSuccess: { backgroundColor: COLORS.success, borderColor: COLORS.success },
  overlayPillDanger: { backgroundColor: COLORS.danger, borderColor: COLORS.danger },
  overlayPillTextLight: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },
  overlayPillPrimary: { backgroundColor: 'rgba(255,255,255,0.95)', borderColor: '#C7D2FE' },
  overlayPillTextPrimary: { fontSize: 11, fontWeight: '700', color: COLORS.primaryDark },
  overlayPillIdle: { backgroundColor: 'rgba(255,255,255,0.92)', borderColor: COLORS.border },
  overlayPillTextIdle: { fontSize: 11, fontWeight: '600', color: COLORS.text },
  emeraldDot: { width: 7, height: 7, borderRadius: 999, backgroundColor: COLORS.success },
  overlayProgressBadge: {
    position: 'absolute',
    bottom: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 7,
    maxWidth: 210,
  },
  overlaySecCircle: {
    width: 32,
    height: 32,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlaySecText: { fontSize: 10, fontWeight: '800', color: COLORS.primaryDark },
  overlayMatchInfo: { flexShrink: 1 },
  overlayMatchName: { fontSize: 11, fontWeight: '700', color: COLORS.text },
  overlayMatchScore: { fontSize: 10, color: COLORS.muted },
  // Status AI Real-Time card
  statusBody: {
    paddingVertical: 8,
    minHeight: 130,
    justifyContent: 'center',
  },
  centerState: {
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 10,
    gap: 5,
  },
  stateTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text, textAlign: 'center' },
  stateDesc: { fontSize: 12, color: COLORS.muted, textAlign: 'center', lineHeight: 17 },
  outcomeSuccessBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    backgroundColor: COLORS.successSoft,
    padding: 14,
    alignItems: 'center',
    gap: 4,
  },
  outcomeName: { fontSize: 17, fontWeight: '800', color: COLORS.text, marginTop: 4, textAlign: 'center' },
  outcomeNim: { fontSize: 12, fontWeight: '600', color: COLORS.muted, textAlign: 'center' },
  outcomeMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  outcomeTime: { fontSize: 12, fontWeight: '600', color: COLORS.text },
  outcomeCooldownSuccess: { fontSize: 11, fontWeight: '600', color: COLORS.success, marginTop: 6 },
  outcomeFailBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECDD3',
    backgroundColor: COLORS.dangerSoft,
    padding: 14,
    alignItems: 'center',
    gap: 6,
  },
  outcomeFailMsg: { fontSize: 13, fontWeight: '700', color: COLORS.danger, textAlign: 'center' },
  outcomeCooldownFail: { fontSize: 11, fontWeight: '600', color: COLORS.danger },
  scanningBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    backgroundColor: COLORS.primarySoft,
    padding: 14,
    alignItems: 'center',
    gap: 6,
  },
  scanningKicker: { fontSize: 11, fontWeight: '800', color: COLORS.primary },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 999,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
    marginVertical: 4,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: COLORS.primary,
  },
  livenessOkPill: {
    marginTop: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    backgroundColor: COLORS.successSoft,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  livenessOkText: { fontSize: 11, fontWeight: '700', color: COLORS.success },
  livenessPromptBox: {
    marginTop: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    backgroundColor: COLORS.skySoft,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  livenessPromptText: { fontSize: 11, fontWeight: '600', color: COLORS.skyDark, textAlign: 'center' },
  unknownBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: COLORS.warningSoft,
    padding: 14,
    alignItems: 'center',
    gap: 6,
  },
  unknownTitle: { fontSize: 14, fontWeight: '700', color: COLORS.warning },
  unknownSub: { fontSize: 12, color: '#92400E', textAlign: 'center' },
  statusFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  footerLabel: { fontSize: 11, color: COLORS.muted },
  footerValue: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  autoUpdateTag: { fontSize: 11, fontWeight: '600', color: COLORS.success },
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
  modeSwitcher: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 3,
    gap: 2,
  },
  modeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  modeBtnActive: {
    backgroundColor: COLORS.surface,
  },
  modeBtnText: { fontSize: 11, fontWeight: '600', color: COLORS.muted },
  modeBtnTextActive: { color: COLORS.primaryDark, fontWeight: '700' },
  webcamSection: { gap: 10 },
  webcamStatusRow: { flexDirection: 'row', alignItems: 'center' },
  uploadSection: { gap: 10 },
  uploadPickRow: { flexDirection: 'row', gap: 8 },
  uploadPreviewBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    padding: 8,
  },
  uploadPreviewImg: { width: '100%', height: 220, borderRadius: 8 },
  uploadResultBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 12,
    gap: 10,
  },
  uploadResultTitle: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  uploadResultMeta: { fontSize: 11, color: COLORS.muted },
  uploadFacesList: { gap: 8 },
  uploadFaceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 8,
  },
  unknownFaceLabel: { fontSize: 13, fontWeight: '600', color: COLORS.warning },
  recordBtn: { backgroundColor: COLORS.success },
  recordedBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    backgroundColor: COLORS.successSoft,
    padding: 12,
    gap: 8,
  },
  recordedTitle: { fontSize: 12, fontWeight: '700', color: COLORS.success },
  recordedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  recordedStudent: { flex: 1, fontSize: 12, fontWeight: '600', color: COLORS.text },
});
