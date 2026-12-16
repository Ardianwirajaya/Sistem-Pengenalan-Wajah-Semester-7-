import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getAiHealth,
  getAttendanceSessions,
  getDashboardSummary,
  isSessionOpenStatus,
  type AiHealthStatus,
  type AttendanceSession,
  type DashboardSummary,
} from '../api/client';
import { ActionButton, Banner, COLORS, Card, SectionTitle, StatusBadge } from '../components/Ui';
import { formatDateOnly, formatError, todayYmd } from '../utils/media';

export type StaffNavTarget = 'attendance' | 'students' | 'reports' | 'academic';

export function DashboardScreen({
  onNavigate,
}: {
  onNavigate: (tab: StaffNavTarget, opts?: { studentsSegment?: 'list' | 'register' }) => void;
}) {
  const [aiHealth, setAiHealth] = useState<AiHealthStatus | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [recentSessions, setRecentSessions] = useState<AttendanceSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const [aiRes, summaryRes, sessionsRes] = await Promise.all([
        getAiHealth(),
        getDashboardSummary(),
        getAttendanceSessions({ page: 1 }),
      ]);
      setAiHealth(aiRes);
      setSummary(summaryRes);
      setRecentSessions(sessionsRes.data.slice(0, 6));
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const activeSessionsCount = recentSessions.filter((s) => isSessionOpenStatus(s.status)).length;
  const todayIso = todayYmd();
  const todayRecords = (summary?.session_trend ?? [])
    .filter((t) => t.date === todayIso)
    .reduce((acc, t) => acc + t.hadir + t.terlambat, 0);
  const trend = (summary?.session_trend ?? []).slice(-8);
  const breakdown = summary?.status_breakdown ?? { hadir: 0, terlambat: 0, alpha: 0, excused: 0 };

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadDashboard();
          }}
        />
      }
    >
      <View style={styles.headerRow}>
        <View style={styles.flex1}>
          <Text style={styles.pageTitle}>Dashboard Analitik Presensi</Text>
          <Text style={styles.pageSub}>
            Ringkasan kehadiran real-time, performa AI Engine, dan tren sesi
          </Text>
        </View>
        <ActionButton
          title="Refresh"
          variant="outline"
          loading={loading && !refreshing}
          onPress={() => {
            setLoading(true);
            loadDashboard();
          }}
          style={styles.refreshBtn}
        />
      </View>

      <Banner message={error} tone="error" onDismiss={() => setError(null)} />

      {/* 4 KPI Cards (2x2 Grid) */}
      <View style={styles.kpiGrid}>
        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Total Mahasiswa</Text>
          <Text style={styles.kpiValue}>{loading ? '—' : summary?.total_students ?? 0}</Text>
          <Text style={styles.kpiSub}>Mahasiswa aktif NPM</Text>
        </Card>

        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Kehadiran Rata-Rata</Text>
          <Text style={styles.kpiValue}>
            {loading ? '—' : `${summary?.average_attendance_rate ?? 0}%`}
          </Text>
          <Text style={styles.kpiSub}>Hari ini: {todayRecords} hadir/telat</Text>
        </Card>

        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>AI Face Engine</Text>
          <View style={styles.kpiBadgeRow}>
            <StatusBadge
              status={aiHealth?.online ? 'active' : 'queued'}
              label={aiHealth?.online ? 'ONLINE' : 'STANDBY'}
            />
          </View>
          <Text style={styles.kpiSub} numberOfLines={1}>
            {aiHealth?.model || 'YOLO11 + ArcFace'}
          </Text>
          <Text style={styles.kpiSub}>
            {aiHealth?.loadedIdentities ?? 0} id • {aiHealth?.totalEmbeddings ?? 0} vec
          </Text>
        </Card>

        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Sesi Presensi</Text>
          <Text style={styles.kpiValue}>
            {loading ? '—' : activeSessionsCount}
            <Text style={styles.kpiDenom}> / {summary?.total_sessions ?? 0}</Text>
          </Text>
          <Text style={styles.kpiSub}>Sesi aktif siap scan</Text>
        </Card>
      </View>

      {/* Grafik Tren Kehadiran per Sesi */}
      <Card>
        <View style={styles.rowBetween}>
          <View style={styles.flex1}>
            <Text style={styles.cardHeading}>Grafik Tren Kehadiran per Sesi</Text>
            <Text style={styles.cardSub}>Persentase Hadir + Terlambat tiap pertemuan</Text>
          </View>
        </View>

        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: COLORS.primary }]} />
            <Text style={styles.legendText}>Hadir ({breakdown.hadir})</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: COLORS.sky }]} />
            <Text style={styles.legendText}>Terlambat ({breakdown.terlambat})</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: COLORS.danger }]} />
            <Text style={styles.legendText}>Alpha ({breakdown.alpha})</Text>
          </View>
        </View>

        {loading && !summary ? (
          <ActivityIndicator size="small" color={COLORS.primary} style={styles.loader} />
        ) : trend.length === 0 ? (
          <Text style={styles.emptyText}>Belum ada data sesi untuk ditampilkan pada grafik.</Text>
        ) : (
          <View>
            <View style={styles.chartRow}>
              {trend.map((item) => {
                const pct = Math.max(4, Math.min(100, item.attendance_rate));
                return (
                  <View key={item.session_id} style={styles.barCol}>
                    <Text style={styles.barPct}>{Math.round(item.attendance_rate)}%</Text>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { height: `${pct}%` }]} />
                    </View>
                    <Text style={styles.barLabel}>#{item.session_id}</Text>
                  </View>
                );
              })}
            </View>
            <View style={styles.chartFooter}>
              <Text style={styles.cardSub}>Menampilkan {trend.length} sesi terbaru</Text>
              <Pressable onPress={() => onNavigate('reports')}>
                <Text style={styles.linkText}>Lihat Rekap →</Text>
              </Pressable>
            </View>
          </View>
        )}
      </Card>

      {/* Peringatan Kehadiran < 75% */}
      <Card>
        <View style={styles.rowBetween}>
          <View style={styles.flex1}>
            <Text style={styles.cardHeading}>Peringatan Kehadiran &lt; 75%</Text>
            <Text style={styles.cardSub}>Mahasiswa yang perlu perhatian khusus</Text>
          </View>
          <StatusBadge
            status="absent"
            label={`${summary?.low_attendance_students.length ?? 0} MHS`}
          />
        </View>

        {!summary || summary.low_attendance_students.length === 0 ? (
          <Text style={styles.emptySuccess}>
            Semua mahasiswa memiliki persentase kehadiran ≥ 75%.
          </Text>
        ) : (
          <View style={styles.lowList}>
            {summary.low_attendance_students.map((st) => (
              <View key={st.student_id} style={styles.lowRow}>
                <View style={styles.flex1}>
                  <Text style={styles.lowName}>{st.name}</Text>
                  <Text style={styles.lowSub}>
                    {st.nim} • {st.attended}/{st.total_records} sesi
                  </Text>
                </View>
                <View style={styles.lowRatePill}>
                  <Text style={styles.lowRateText}>{st.attendance_rate}%</Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </Card>

      {/* Akses Cepat */}
      <SectionTitle title="Akses Cepat" subtitle="Navigasi langsung ke fitur utama" />
      <View style={styles.quickCol}>
        <Pressable onPress={() => onNavigate('attendance')}>
          <Card style={styles.quickCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.quickTitle}>Kamera Presensi Otomatis</Text>
              <Text style={styles.linkText}>Buka →</Text>
            </View>
            <Text style={styles.cardSub}>
              Mulai scan biometrik dengan pencatatan Hadir/Terlambat otomatis atau validasi manual.
            </Text>
          </Card>
        </Pressable>

        <Pressable onPress={() => onNavigate('students', { studentsSegment: 'register' })}>
          <Card style={styles.quickCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.quickTitle}>Registrasi Wajah Baru</Text>
              <Text style={styles.linkText}>Buka →</Text>
            </View>
            <Text style={styles.cardSub}>
              Tambahkan foto wajah mahasiswa ke MinIO & sinkronkan langsung ke cache AI Service.
            </Text>
          </Card>
        </Pressable>

        <Pressable onPress={() => onNavigate('reports')}>
          <Card style={styles.quickCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.quickTitle}>Rekap & Export Laporan</Text>
              <Text style={styles.linkText}>Buka →</Text>
            </View>
            <Text style={styles.cardSub}>
              Tutup sesi (Auto-Alpha), lihat rekap Hadir/Terlambat/Alpha, dan ekspor CSV.
            </Text>
          </Card>
        </Pressable>
      </View>

      {/* Sesi Presensi Terbaru */}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.cardHeading}>Sesi Presensi Terbaru</Text>
        <Pressable onPress={() => onNavigate('reports')}>
          <Text style={styles.linkText}>Lihat Semua →</Text>
        </Pressable>
      </View>

      {recentSessions.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>
            Belum ada sesi presensi. Buka sesi baru di tab Presensi.
          </Text>
        </Card>
      ) : (
        recentSessions.map((session) => (
          <Pressable key={session.id} onPress={() => onNavigate('attendance')}>
            <Card>
              <View style={styles.rowBetween}>
                <Text style={styles.sessionId}>
                  #{session.id} • {formatDateOnly(session.date)}
                </Text>
                <StatusBadge status={session.status} />
              </View>
              <Text style={styles.sessionTitle}>
                {session.schedule?.kelas?.course?.name || 'Mata Kuliah'}{' '}
                <Text style={styles.sessionClass}>
                  ({session.schedule?.kelas?.name || '—'})
                </Text>
              </Text>
              {session.schedule ? (
                <Text style={styles.cardSub}>
                  {session.schedule.day}, {session.schedule.start_time.slice(0, 5)} –{' '}
                  {session.schedule.end_time.slice(0, 5)}
                </Text>
              ) : null}
            </Card>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    padding: 16,
    paddingBottom: 28,
  },
  flex1: { flex: 1 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  pageTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
  },
  pageSub: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 2,
  },
  refreshBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  kpiCard: {
    width: '48.5%',
    marginBottom: 10,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.muted,
  },
  kpiValue: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.text,
    marginTop: 6,
  },
  kpiDenom: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.muted,
  },
  kpiBadgeRow: {
    marginTop: 8,
    marginBottom: 4,
  },
  kpiSub: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 4,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  cardSub: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 3,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 2,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.muted,
  },
  loader: {
    marginVertical: 20,
  },
  emptyText: {
    fontSize: 12,
    color: COLORS.muted,
    textAlign: 'center',
    paddingVertical: 16,
  },
  emptySuccess: {
    fontSize: 12,
    color: COLORS.success,
    fontWeight: '600',
    textAlign: 'center',
    paddingVertical: 14,
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingTop: 14,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  barPct: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.muted,
  },
  barTrack: {
    width: '100%',
    maxWidth: 28,
    height: 100,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    backgroundColor: '#F1F5F9',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    backgroundColor: COLORS.primary,
  },
  barLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.muted,
  },
  chartFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  linkText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  lowList: {
    marginTop: 10,
    gap: 8,
  },
  lowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#FECDD3',
    backgroundColor: COLORS.dangerSoft,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 8,
  },
  lowName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  lowSub: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 1,
  },
  lowRatePill: {
    backgroundColor: '#FFE4E6',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  lowRateText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.danger,
  },
  quickCol: {
    marginBottom: 6,
  },
  quickCard: {
    marginBottom: 8,
  },
  quickTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 8,
  },
  sessionId: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  sessionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
    marginTop: 4,
  },
  sessionClass: {
    fontWeight: '500',
    color: COLORS.muted,
  },
});
