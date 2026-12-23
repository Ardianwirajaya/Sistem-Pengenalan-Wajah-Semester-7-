import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  closeAttendanceSession,
  createAttendanceSession,
  exportAttendanceCsv,
  getAttendanceReport,
  getAttendanceSession,
  getAttendanceSessions,
  getClasses,
  getSchedules,
  isSessionOpenStatus,
  normalizeAttendanceStatus,
  type AttendanceReport,
  type AttendanceSession,
} from '../api/client';
import { ActionButton, Banner, COLORS, Card, SectionTitle, StatusBadge } from '../components/Ui';
import {
  confirmAction,
  formatDateOnly,
  formatDateTimeId,
  formatError,
  todayYmd,
} from '../utils/media';

const SESSION_STATUS_FILTERS = [
  { value: '', label: 'Semua' },
  { value: 'open', label: 'Open / Aktif' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'closed', label: 'Closed' },
  { value: 'cancelled', label: 'Cancelled' },
] as const;

export function ReportsScreen() {
  const queryClient = useQueryClient();
  const [segment, setSegment] = useState<'sessions' | 'reports'>('sessions');

  // --- Segment 1: Daftar Sesi ---
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [scheduleFilter, setScheduleFilter] = useState<number | null>(null);
  const [page, setPage] = useState(1);

  // Buka sesi baru
  const [showNewSession, setShowNewSession] = useState(false);
  const [newScheduleId, setNewScheduleId] = useState<number | null>(null);
  const [newDate, setNewDate] = useState(todayYmd());
  const [newLateLimit, setNewLateLimit] = useState('15');
  const [creatingSession, setCreatingSession] = useState(false);

  // Detail modal
  const [selectedSession, setSelectedSession] = useState<AttendanceSession | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [closingId, setClosingId] = useState<number | null>(null);

  // --- Segment 2: Rekap & CSV ---
  const [filterMode, setFilterMode] = useState<'class' | 'schedule'>('class');
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [selectedScheduleId, setSelectedScheduleId] = useState<number | null>(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [report, setReport] = useState<AttendanceReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sessionsQuery = useQuery({
    queryKey: ['attendance-sessions', scheduleFilter, statusFilter, dateFilter, page],
    queryFn: () =>
      getAttendanceSessions({
        class_schedule_id: scheduleFilter ?? undefined,
        status: statusFilter || undefined,
        date: dateFilter.trim() || undefined,
        page,
      }),
  });
  const classesQuery = useQuery({ queryKey: ['classes', ''], queryFn: () => getClasses() });
  const schedulesQuery = useQuery({
    queryKey: ['class-schedules', '', ''],
    queryFn: () => getSchedules(),
  });

  const sessionsData = sessionsQuery.data ?? null;
  const loadingSessions = sessionsQuery.isPending;
  const classes = classesQuery.data ?? [];
  const schedules = schedulesQuery.data ?? [];

  const queryErr = sessionsQuery.error ?? classesQuery.error ?? schedulesQuery.error;
  const fetchError =
    queryErr instanceof Error ? queryErr.message : queryErr ? 'Gagal memuat daftar sesi.' : null;

  const fetchReport = useCallback(
    async (
      mode: 'class' | 'schedule',
      classId: number | null,
      scheduleId: number | null,
      from: string,
      to: string,
    ) => {
      const params: {
        class_id?: number;
        class_schedule_id?: number;
        from?: string;
        to?: string;
      } = {};

      if (mode === 'class' && classId) {
        params.class_id = classId;
      } else if (mode === 'schedule' && scheduleId) {
        params.class_schedule_id = scheduleId;
      } else {
        setError('Pilih kelas atau jadwal terlebih dahulu.');
        return;
      }

      if (from.trim()) params.from = from.trim();
      if (to.trim()) params.to = to.trim();

      setLoadingReport(true);
      setError(null);
      try {
        const res = await getAttendanceReport(params);
        setReport(res);
      } catch (err) {
        setError(formatError(err));
      } finally {
        setLoadingReport(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (classes.length > 0 && selectedClassId === null) {
      const firstId = classes[0].id;
      setSelectedClassId(firstId);
      fetchReport('class', firstId, selectedScheduleId, '', '');
    }
  }, [classes, selectedClassId, selectedScheduleId, fetchReport]);

  useEffect(() => {
    if (schedules.length > 0) {
      setSelectedScheduleId((prev) => prev ?? schedules[0].id);
      setNewScheduleId((prev) => prev ?? schedules[0].id);
    }
  }, [schedules]);

  async function handleCreateSession() {
    if (!newScheduleId || !newDate.trim()) {
      setError('Pilih jadwal kelas dan tanggal terlebih dahulu.');
      return;
    }
    setCreatingSession(true);
    setError(null);
    setNotice(null);
    try {
      await createAttendanceSession(newScheduleId, newDate.trim(), {
        batas_terlambat_menit: Number(newLateLimit) || 15,
      });
      setShowNewSession(false);
      setPage(1);
      setNotice('Sesi presensi baru berhasil dibuka.');
      await queryClient.invalidateQueries({ queryKey: ['attendance-sessions'] });
    } catch (err) {
      setError(formatError(err));
    } finally {
      setCreatingSession(false);
    }
  }

  async function handleOpenDetail(sessionId: number) {
    setLoadingDetail(true);
    setError(null);
    try {
      const full = await getAttendanceSession(sessionId);
      setSelectedSession(full);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoadingDetail(false);
    }
  }

  function handleCloseSession(sessionId: number) {
    confirmAction(
      'Tutup Sesi (Auto-Alpha)',
      'Tutup sesi ini sekarang? Mahasiswa kelas yang belum melakukan scan akan otomatis diisi status Alpha.',
      async () => {
        setClosingId(sessionId);
        setError(null);
        setNotice(null);
        try {
          const res = await closeAttendanceSession(sessionId);
          setNotice(
            `${res.message} (Hadir: ${res.summary.hadir}, Terlambat: ${res.summary.terlambat}, Alpha: ${res.summary.alpha})`,
          );
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['attendance-sessions'] }),
            queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
          ]);
          if (selectedSession && selectedSession.id === sessionId) {
            await handleOpenDetail(sessionId);
          }
        } catch (err) {
          setError(formatError(err));
        } finally {
          setClosingId(null);
        }
      },
    );
  }

  async function handleExportCsv() {
    setExportingCsv(true);
    setError(null);
    setNotice(null);
    try {
      const csv = await exportAttendanceCsv({
        class_id: filterMode === 'class' && selectedClassId ? selectedClassId : undefined,
        class_schedule_id:
          filterMode === 'schedule' && selectedScheduleId ? selectedScheduleId : undefined,
        from: fromDate.trim() || undefined,
        to: toDate.trim() || undefined,
      });

      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rekap-presensi-${todayYmd()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        setNotice('File CSV berhasil diunduh.');
      } else {
        await Share.share({
          title: `rekap-presensi-${todayYmd()}.csv`,
          message: csv,
        });
      }
    } catch (err) {
      setError(formatError(err));
    } finally {
      setExportingCsv(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={segment === 'sessions' ? sessionsQuery.isRefetching : loadingReport}
          onRefresh={() => {
            if (segment === 'sessions') {
              sessionsQuery.refetch();
            } else {
              fetchReport(filterMode, selectedClassId, selectedScheduleId, fromDate, toDate);
            }
          }}
        />
      }
    >
      <View style={styles.headerRow}>
        <View style={styles.flex1}>
          <Text style={styles.pageTitle}>Rekap &amp; Laporan Kehadiran</Text>
          <Text style={styles.pageSub}>Kelola sesi (Auto-Alpha) &amp; ekspor rekap CSV</Text>
        </View>
        {segment === 'sessions' ? (
          <ActionButton
            title={showNewSession ? 'Tutup Form' : '+ Buka Sesi'}
            onPress={() => setShowNewSession((v) => !v)}
            style={styles.headerBtn}
          />
        ) : null}
      </View>

      {/* Top Segment Switcher */}
      <View style={styles.segmentRow}>
        <Pressable
          onPress={() => setSegment('sessions')}
          style={[styles.segmentBtn, segment === 'sessions' && styles.segmentBtnActive]}
        >
          <Text style={[styles.segmentText, segment === 'sessions' && styles.segmentTextActive]}>
            Daftar Sesi
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setSegment('reports')}
          style={[styles.segmentBtn, segment === 'reports' && styles.segmentBtnActive]}
        >
          <Text style={[styles.segmentText, segment === 'reports' && styles.segmentTextActive]}>
            Rekap &amp; CSV
          </Text>
        </Pressable>
      </View>

      <Banner message={error ?? fetchError} tone="error" onDismiss={() => setError(null)} />
      <Banner message={notice} tone="success" onDismiss={() => setNotice(null)} />

      {segment === 'sessions' ? (
        <View>
          {showNewSession ? (
            <Card style={styles.newSessionCard}>
              <Text style={styles.cardHeading}>Buka Sesi Presensi Baru</Text>
              <Text style={styles.label}>Jadwal Kelas</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                {schedules.map((sch) => {
                  const selected = newScheduleId === sch.id;
                  return (
                    <Pressable
                      key={sch.id}
                      onPress={() => setNewScheduleId(sch.id)}
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text style={[styles.chipTitle, selected && styles.chipTextActive]}>
                        {sch.kelas?.course?.code} - {sch.kelas?.name}
                      </Text>
                      <Text style={[styles.chipSub, selected && styles.chipTextActive]}>
                        {sch.day} {sch.start_time.slice(0, 5)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <View style={styles.dateRow}>
                <View style={styles.flex1}>
                  <Text style={styles.label}>Tanggal (YYYY-MM-DD)</Text>
                  <TextInput
                    value={newDate}
                    onChangeText={setNewDate}
                    placeholder="2026-11-20"
                    style={styles.input}
                  />
                </View>
                <View style={styles.lateCol}>
                  <Text style={styles.label}>Batas Telat (mnt)</Text>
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
                title="Simpan & Buka Sesi"
                loading={creatingSession}
                onPress={handleCreateSession}
                style={styles.fetchBtn}
              />
            </Card>
          ) : null}

          {/* Session Filters */}
          <Card>
            <Text style={styles.label}>Filter Status Sesi</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
              {SESSION_STATUS_FILTERS.map((st) => {
                const active = statusFilter === st.value;
                return (
                  <Pressable
                    key={st.value || 'all'}
                    onPress={() => {
                      setStatusFilter(st.value);
                      setPage(1);
                    }}
                    style={[styles.filterPill, active && styles.filterPillActive]}
                  >
                    <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                      {st.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={styles.label}>Filter Jadwal</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
              <Pressable
                onPress={() => {
                  setScheduleFilter(null);
                  setPage(1);
                }}
                style={[styles.filterPill, scheduleFilter === null && styles.filterPillActive]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    scheduleFilter === null && styles.filterPillTextActive,
                  ]}
                >
                  Semua Jadwal
                </Text>
              </Pressable>
              {schedules.map((sch) => {
                const active = scheduleFilter === sch.id;
                return (
                  <Pressable
                    key={sch.id}
                    onPress={() => {
                      setScheduleFilter(sch.id);
                      setPage(1);
                    }}
                    style={[styles.filterPill, active && styles.filterPillActive]}
                  >
                    <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                      {sch.kelas?.name} • {sch.day} {sch.start_time.slice(0, 5)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={styles.label}>Filter Tanggal (YYYY-MM-DD, opsional)</Text>
            <TextInput
              value={dateFilter}
              onChangeText={(txt) => {
                setDateFilter(txt);
                setPage(1);
              }}
              placeholder="Contoh: 2026-12-08"
              style={styles.input}
            />
          </Card>

          {loadingSessions ? (
            <ActivityIndicator size="large" color={COLORS.primary} style={styles.loader} />
          ) : !sessionsData || sessionsData.data.length === 0 ? (
            <Card>
              <Text style={styles.emptyText}>Belum ada sesi presensi tercatat.</Text>
            </Card>
          ) : (
            sessionsData.data.map((s) => (
              <Card key={s.id}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sessionIdText}>
                    #{s.id} • {formatDateOnly(s.date)}
                  </Text>
                  <StatusBadge status={s.status} />
                </View>
                <Text style={styles.studentName}>
                  {s.schedule?.kelas?.course?.name || 'Mata Kuliah'}
                </Text>
                <Text style={styles.studentNim}>
                  Kelas {s.schedule?.kelas?.name || '—'} • Batas telat{' '}
                  {s.batas_terlambat_menit ?? 15} menit
                </Text>
                <View style={styles.sessionActions}>
                  {isSessionOpenStatus(s.status) ? (
                    <ActionButton
                      title="Tutup Sesi (Auto-Alpha)"
                      variant="danger"
                      loading={closingId === s.id}
                      onPress={() => handleCloseSession(s.id)}
                      style={styles.flex1}
                    />
                  ) : null}
                  <ActionButton
                    title="Detail"
                    variant="outline"
                    onPress={() => handleOpenDetail(s.id)}
                    style={styles.detailBtn}
                  />
                </View>
              </Card>
            ))
          )}

          {sessionsData && sessionsData.last_page > 1 ? (
            <Card>
              <Text style={styles.paginationInfo}>
                Halaman {sessionsData.current_page} dari {sessionsData.last_page}
              </Text>
              <View style={styles.sessionActions}>
                <ActionButton
                  title="Sebelumnya"
                  variant="outline"
                  disabled={page <= 1}
                  onPress={() => setPage((p) => Math.max(1, p - 1))}
                  style={styles.flex1}
                />
                <ActionButton
                  title="Berikutnya"
                  variant="outline"
                  disabled={page >= sessionsData.last_page}
                  onPress={() => setPage((p) => p + 1)}
                  style={styles.flex1}
                />
              </View>
            </Card>
          ) : null}
        </View>
      ) : (
        /* Segment 2: Rekap & CSV */
        <View>
          <SectionTitle
            title="Filter Rekap Kehadiran"
            subtitle="Pilih berdasarkan kelas atau jadwal spesifik serta rentang tanggal"
          />
          <Card>
            <View style={styles.modeRow}>
              <Pressable
                onPress={() => setFilterMode('class')}
                style={[styles.modeBtn, filterMode === 'class' && styles.modeBtnActive]}
              >
                <Text style={[styles.modeText, filterMode === 'class' && styles.modeTextActive]}>
                  Per Kelas
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setFilterMode('schedule')}
                style={[styles.modeBtn, filterMode === 'schedule' && styles.modeBtnActive]}
              >
                <Text style={[styles.modeText, filterMode === 'schedule' && styles.modeTextActive]}>
                  Per Jadwal
                </Text>
              </Pressable>
            </View>

            {filterMode === 'class' ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                {classes.map((c) => {
                  const selected = c.id === selectedClassId;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => setSelectedClassId(c.id)}
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text style={[styles.chipTitle, selected && styles.chipTextActive]}>
                        {c.name} · {c.course?.code ?? ''}
                      </Text>
                      <Text style={[styles.chipSub, selected && styles.chipTextActive]}>
                        {c.course?.name ?? ''}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                {schedules.map((s) => {
                  const selected = s.id === selectedScheduleId;
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => setSelectedScheduleId(s.id)}
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text style={[styles.chipTitle, selected && styles.chipTextActive]}>
                        {s.kelas?.name ?? ''} · {s.day}
                      </Text>
                      <Text style={[styles.chipSub, selected && styles.chipTextActive]}>
                        {s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)} ({s.kelas?.course?.code ?? ''})
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            <View style={styles.dateRow}>
              <View style={styles.flex1}>
                <Text style={styles.label}>Dari Tanggal</Text>
                <TextInput
                  value={fromDate}
                  onChangeText={setFromDate}
                  placeholder="YYYY-MM-DD"
                  style={styles.input}
                />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.label}>Sampai Tanggal</Text>
                <TextInput
                  value={toDate}
                  onChangeText={setToDate}
                  placeholder="YYYY-MM-DD"
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.reportBtnRow}>
              <ActionButton
                title="Tampilkan Rekap"
                loading={loadingReport}
                onPress={() =>
                  fetchReport(filterMode, selectedClassId, selectedScheduleId, fromDate, toDate)
                }
                style={styles.flex1}
              />
              <ActionButton
                title="Export CSV"
                variant="outline"
                loading={exportingCsv}
                onPress={handleExportCsv}
                style={styles.exportBtn}
              />
            </View>
          </Card>

          {report ? (
            <>
              <Card style={styles.summaryCard}>
                <Text style={styles.summaryNumber}>{report.total_sessions}</Text>
                <Text style={styles.summaryLabel}>Total Sesi Terhitung</Text>
                <Text style={styles.summaryPeriod}>
                  Periode: {report.from || 'Awal'} s/d {report.to || 'Sekarang'}
                </Text>
              </Card>

              <SectionTitle title={`Rekap Per Mahasiswa (${report.students.length})`} />

              {report.students.length === 0 ? (
                <Card>
                  <Text style={styles.emptyText}>
                    Belum ada catatan kehadiran pada filter yang dipilih.
                  </Text>
                </Card>
              ) : (
                report.students.map((st) => {
                  const lateCount = st.late ?? 0;
                  const pct =
                    report.total_sessions > 0
                      ? Math.round(((st.present + lateCount) / report.total_sessions) * 100)
                      : 0;
                  return (
                    <Card key={st.student_id}>
                      <View style={styles.rowBetween}>
                        <View style={styles.flex1}>
                          <Text style={styles.studentName}>
                            {st.name ?? `Mahasiswa #${st.student_id}`}
                          </Text>
                          <Text style={styles.studentNim}>NPM: {st.nim ?? '-'}</Text>
                        </View>
                        <View style={styles.pctBadge}>
                          <Text style={styles.pctText}>{pct}% Hadir</Text>
                        </View>
                      </View>

                      <View style={styles.countsRow}>
                        <View style={[styles.countBox, { backgroundColor: COLORS.successSoft }]}>
                          <Text style={[styles.countNum, { color: COLORS.success }]}>
                            {st.present}
                          </Text>
                          <Text style={[styles.countLabel, { color: COLORS.success }]}>Hadir</Text>
                        </View>
                        <View style={[styles.countBox, { backgroundColor: COLORS.warningSoft }]}>
                          <Text style={[styles.countNum, { color: COLORS.warning }]}>
                            {lateCount}
                          </Text>
                          <Text style={[styles.countLabel, { color: COLORS.warning }]}>Telat</Text>
                        </View>
                        <View style={[styles.countBox, { backgroundColor: COLORS.dangerSoft }]}>
                          <Text style={[styles.countNum, { color: COLORS.danger }]}>
                            {st.absent}
                          </Text>
                          <Text style={[styles.countLabel, { color: COLORS.danger }]}>Alpha</Text>
                        </View>
                        <View style={[styles.countBox, { backgroundColor: COLORS.skySoft }]}>
                          <Text style={[styles.countNum, { color: COLORS.skyDark }]}>
                            {st.excused}
                          </Text>
                          <Text style={[styles.countLabel, { color: COLORS.skyDark }]}>Izin</Text>
                        </View>
                      </View>
                    </Card>
                  );
                })
              )}
            </>
          ) : null}
        </View>
      )}

      {/* Session Detail Modal */}
      <Modal
        visible={Boolean(selectedSession || loadingDetail)}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedSession(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <View style={styles.flex1}>
                <Text style={styles.modalTitle}>
                  Detail Sesi #{selectedSession?.id ?? ''}
                </Text>
                {selectedSession ? (
                  <Text style={styles.studentNim}>
                    {formatDateOnly(selectedSession.date)} •{' '}
                    {selectedSession.schedule?.kelas?.course?.name} (
                    {selectedSession.schedule?.kelas?.name})
                  </Text>
                ) : null}
              </View>
              <Pressable onPress={() => setSelectedSession(null)} hitSlop={8}>
                <Text style={styles.closeText}>Tutup</Text>
              </Pressable>
            </View>

            {loadingDetail ? (
              <ActivityIndicator size="large" color={COLORS.primary} style={styles.loader} />
            ) : selectedSession ? (
              <ScrollView style={styles.modalScroll}>
                <Text style={styles.modalSubHeading}>
                  Daftar Kehadiran ({selectedSession.details?.length ?? 0})
                </Text>
                {!selectedSession.details || selectedSession.details.length === 0 ? (
                  <Text style={styles.emptyText}>Belum ada data kehadiran pada sesi ini.</Text>
                ) : (
                  selectedSession.details.map((d) => {
                    const label = normalizeAttendanceStatus(d.status);
                    return (
                      <View key={d.id} style={styles.modalRow}>
                        <View style={styles.flex1}>
                          <Text style={styles.modalRowTitle}>
                            {d.student?.name || `Student #${d.student_id}`}
                          </Text>
                          <Text style={styles.modalRowSub}>
                            NPM: {d.student?.nim || '—'} • {formatDateTimeId(d.confirmed_at)}
                          </Text>
                        </View>
                        <StatusBadge status={label} label={label.toUpperCase()} />
                      </View>
                    );
                  })
                )}

                <Text style={[styles.modalSubHeading, { marginTop: 16 }]}>
                  Log Pengenalan Wajah ({selectedSession.recognition_sessions?.length ?? 0})
                </Text>
                {!selectedSession.recognition_sessions ||
                selectedSession.recognition_sessions.length === 0 ? (
                  <Text style={styles.emptyText}>Belum ada log scan pada sesi ini.</Text>
                ) : (
                  selectedSession.recognition_sessions.map((rec) => (
                    <View key={rec.id} style={styles.recLogBox}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.modalRowTitle}>Scan #{rec.id}</Text>
                        <StatusBadge status={rec.status} />
                      </View>
                      <Text style={styles.modalRowSub}>
                        Model: {rec.model_version || '—'} • {rec.processing_time_ms ?? 0} ms
                      </Text>
                    </View>
                  ))
                )}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 28 },
  flex1: { flex: 1 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  pageTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  pageSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  headerBtn: { minHeight: 38, paddingHorizontal: 12, paddingVertical: 8 },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 4,
    marginBottom: 12,
    gap: 4,
  },
  segmentBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  segmentBtnActive: { backgroundColor: COLORS.primary },
  segmentText: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  segmentTextActive: { color: '#FFFFFF' },
  newSessionCard: { borderColor: '#C7D2FE' },
  cardHeading: { fontSize: 14, fontWeight: '700', color: COLORS.text, marginBottom: 4 },
  loader: { marginVertical: 20 },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    padding: 4,
    marginBottom: 10,
  },
  modeBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  modeBtnActive: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  modeText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  modeTextActive: { color: COLORS.primary, fontWeight: '700' },
  chipScroll: { marginBottom: 10 },
  chip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.bg,
    marginRight: 8,
  },
  chipActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  chipTitle: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  chipSub: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
  chipTextActive: { color: COLORS.primaryDark },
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
  dateRow: { flexDirection: 'row', gap: 8 },
  lateCol: { width: 115 },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.muted, marginBottom: 5, marginTop: 4 },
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
  fetchBtn: { marginTop: 12 },
  reportBtnRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  exportBtn: { width: 115 },
  sessionIdText: { fontSize: 12, fontWeight: '800', color: COLORS.primary },
  sessionActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  detailBtn: { minWidth: 90 },
  paginationInfo: { fontSize: 12, color: COLORS.muted, textAlign: 'center' },
  summaryCard: {
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  summaryNumber: { fontSize: 28, fontWeight: '800', color: '#FFFFFF' },
  summaryLabel: { fontSize: 13, fontWeight: '700', color: '#E0E7FF', marginTop: 2 },
  summaryPeriod: { fontSize: 11, color: '#C7D2FE', marginTop: 4 },
  emptyText: { fontSize: 13, color: COLORS.muted, paddingVertical: 8 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  studentName: { fontSize: 15, fontWeight: '700', color: COLORS.text, marginTop: 4 },
  studentNim: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  pctBadge: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pctText: { fontSize: 12, fontWeight: '700', color: COLORS.primaryDark },
  countsRow: { flexDirection: 'row', gap: 6, marginTop: 12 },
  countBox: { flex: 1, borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  countNum: { fontSize: 16, fontWeight: '800' },
  countLabel: { fontSize: 10, fontWeight: '700', marginTop: 2 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalSheet: {
    width: '100%',
    maxWidth: 430,
    maxHeight: '85%',
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  closeText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  modalScroll: { marginTop: 12 },
  modalSubHeading: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.muted,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  modalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 8,
  },
  modalRowTitle: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  modalRowSub: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
  recLogBox: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    backgroundColor: COLORS.bg,
    padding: 10,
    marginBottom: 8,
  },
});
