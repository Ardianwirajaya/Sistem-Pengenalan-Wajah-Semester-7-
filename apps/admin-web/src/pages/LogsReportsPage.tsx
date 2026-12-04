import { useCallback, useEffect, useState } from 'react';
import {
  ClipboardList,
  BarChart3,
  Loader2,
  Eye,
  X,
  AlertCircle,
  Cpu,
  Clock,
  CheckCircle2,
  Plus,
  Download,
  Lock,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type {
  AttendanceReport,
  AttendanceSession,
  ClassSchedule,
  Kelas,
  PaginatedResponse,
} from '../types/api';

function StatusBadge({ status }: { status: string }) {
  const normalized =
    status === 'present' || status === 'Hadir'
      ? 'Hadir'
      : status === 'late' || status === 'Terlambat'
        ? 'Terlambat'
        : status === 'absent' || status === 'Alpha'
          ? 'Alpha'
          : status === 'excused' || status === 'Izin'
            ? 'Izin'
            : status;

  const classes =
    normalized === 'Hadir'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : normalized === 'Terlambat'
        ? 'border-amber-200 bg-amber-50 text-amber-700'
        : normalized === 'Alpha'
          ? 'border-rose-200 bg-rose-50 text-rose-700'
          : normalized === 'Izin'
            ? 'border-sky-200 bg-sky-50 text-sky-700'
            : 'border-slate-200 bg-slate-100 text-slate-600';

  return (
    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${classes}`}>
      {normalized}
    </span>
  );
}

export function LogsReportsPage() {
  const [tab, setTab] = useState<'sessions' | 'reports'>('sessions');
  const [sessionsData, setSessionsData] = useState<PaginatedResponse<AttendanceSession> | null>(
    null
  );
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [scheduleFilter, setScheduleFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loadingSessions, setLoadingSessions] = useState(true);

  // Buka sesi baru
  const [showNewSession, setShowNewSession] = useState(false);
  const [newScheduleId, setNewScheduleId] = useState('');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newLateLimit, setNewLateLimit] = useState(15);
  const [creatingSession, setCreatingSession] = useState(false);

  // Detail modal
  const [selectedSession, setSelectedSession] = useState<AttendanceSession | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [closingId, setClosingId] = useState<number | null>(null);

  // Reports
  const [classes, setClasses] = useState<Kelas[]>([]);
  const [schedules, setSchedules] = useState<ClassSchedule[]>([]);
  const [reportClassId, setReportClassId] = useState('');
  const [reportScheduleId, setReportScheduleId] = useState('');
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [report, setReport] = useState<AttendanceReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    setError(null);
    try {
      const res = await api.getAttendanceSessions({
        class_schedule_id: scheduleFilter ? Number(scheduleFilter) : undefined,
        status: statusFilter || undefined,
        date: dateFilter || undefined,
        page,
      });
      setSessionsData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat riwayat sesi.');
    } finally {
      setLoadingSessions(false);
    }
  }, [scheduleFilter, statusFilter, dateFilter, page]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    Promise.all([api.getClasses(), api.getClassSchedules()])
      .then(([cls, sch]) => {
        setClasses(cls);
        setSchedules(sch);
        if (cls[0]) setReportClassId(String(cls[0].id));
        if (sch[0]) setNewScheduleId(String(sch[0].id));
      })
      .catch(() => {});
  }, []);

  const handleCreateSession = async () => {
    if (!newScheduleId || !newDate) return;
    setCreatingSession(true);
    setError(null);
    setNotice(null);
    try {
      await api.createAttendanceSession({
        class_schedule_id: Number(newScheduleId),
        date: newDate,
        batas_terlambat_menit: Number(newLateLimit) || 15,
      });
      setShowNewSession(false);
      setPage(1);
      await loadSessions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuka sesi presensi baru.');
    } finally {
      setCreatingSession(false);
    }
  };

  const handleOpenDetail = async (sessionId: number) => {
    setLoadingDetail(true);
    setError(null);
    try {
      const full = await api.getAttendanceSession(sessionId);
      setSelectedSession(full);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat detail sesi.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCloseSession = async (sessionId: number) => {
    if (
      !window.confirm(
        'Tutup sesi ini sekarang? Mahasiswa kelas yang belum melakukan scan akan otomatis diisi status Alpha.'
      )
    ) {
      return;
    }

    setClosingId(sessionId);
    setError(null);
    setNotice(null);
    try {
      const res = await api.closeAttendanceSession(sessionId);
      setNotice(
        `${res.message} (Hadir: ${res.summary.hadir}, Terlambat: ${res.summary.terlambat}, Alpha: ${res.summary.alpha})`
      );
      await loadSessions();
      if (selectedSession && selectedSession.id === sessionId) {
        await handleOpenDetail(sessionId);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menutup sesi.');
    } finally {
      setClosingId(null);
    }
  };

  const handleFetchReport = async () => {
    if (!reportClassId && !reportScheduleId) {
      setError('Pilih minimal Kelas atau Jadwal Kelas untuk melihat rekap laporan.');
      return;
    }
    setLoadingReport(true);
    setError(null);
    try {
      const res = await api.getAttendanceReport({
        class_id: reportClassId ? Number(reportClassId) : undefined,
        class_schedule_id: reportScheduleId ? Number(reportScheduleId) : undefined,
        from: reportFrom || undefined,
        to: reportTo || undefined,
      });
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengambil laporan kehadiran.');
    } finally {
      setLoadingReport(false);
    }
  };

  const handleExportServerCsv = async () => {
    setExportingCsv(true);
    setError(null);
    try {
      await api.exportAttendanceCsv({
        class_id: reportClassId ? Number(reportClassId) : undefined,
        class_schedule_id: reportScheduleId ? Number(reportScheduleId) : undefined,
        from: reportFrom || undefined,
        to: reportTo || undefined,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengekspor CSV.');
    } finally {
      setExportingCsv(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Rekap & Laporan Kehadiran
          </h1>
          <p className="text-sm text-slate-500">
            Kelola sesi pertemuan, tutup sesi (Auto-Alpha), dan ekspor rekap kehadiran ke CSV/Excel
          </p>
        </div>

        {tab === 'sessions' && (
          <button
            type="button"
            onClick={() => setShowNewSession((v) => !v)}
            className="inline-flex items-center gap-2 self-start rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 shadow-xs transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Buka Sesi Presensi
          </button>
        )}
      </div>

      <div className="flex gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab('sessions')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer ${
            tab === 'sessions'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          Daftar Sesi Pertemuan
        </button>
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer ${
            tab === 'reports'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          Rekap & Export CSV
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {tab === 'sessions' ? (
        <div className="space-y-4">
          {showNewSession && (
            <div className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Jadwal Kelas</label>
                <select
                  value={newScheduleId}
                  onChange={(e) => setNewScheduleId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  {schedules.map((sch) => (
                    <option key={sch.id} value={sch.id}>
                      {sch.kelas?.course?.code} - {sch.kelas?.name} ({sch.day}{' '}
                      {sch.start_time.slice(0, 5)})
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
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {creatingSession && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Simpan & Buka Sesi
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <select
              value={scheduleFilter}
              onChange={(e) => {
                setScheduleFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-700 shadow-2xs"
            >
              <option value="">Semua Jadwal Kelas</option>
              {schedules.map((sch) => (
                <option key={sch.id} value={sch.id}>
                  {sch.kelas?.name} • {sch.day} {sch.start_time.slice(0, 5)}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-700 shadow-2xs"
            >
              <option value="">Semua Status Sesi</option>
              <option value="open">Aktif / Open</option>
              <option value="scheduled">Scheduled</option>
              <option value="closed">Closed</option>
              <option value="cancelled">Cancelled</option>
            </select>

            <input
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-700 shadow-2xs"
            />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">ID</th>
                    <th className="px-5 py-3.5 font-semibold">Tanggal</th>
                    <th className="px-5 py-3.5 font-semibold">Mata Kuliah & Kelas</th>
                    <th className="px-5 py-3.5 font-semibold">Aturan Terlambat</th>
                    <th className="px-5 py-3.5 font-semibold">Status</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingSessions ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                        <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-indigo-600" />
                        Memuat riwayat sesi...
                      </td>
                    </tr>
                  ) : !sessionsData || sessionsData.data.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                        Belum ada sesi presensi tercatat.
                      </td>
                    </tr>
                  ) : (
                    sessionsData.data.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5 font-mono font-medium text-indigo-600">
                          #{s.id}
                        </td>
                        <td className="px-5 py-3.5 text-slate-700">{s.date?.slice(0, 10)}</td>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900">
                            {s.schedule?.kelas?.course?.name || '—'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Kelas {s.schedule?.kelas?.name || '—'}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          {s.batas_terlambat_menit ?? 15} menit
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                              s.status === 'open' || s.status === 'active'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : s.status === 'scheduled'
                                  ? 'border-sky-200 bg-sky-50 text-sky-700'
                                  : s.status === 'closed'
                                    ? 'border-slate-200 bg-slate-100 text-slate-600'
                                    : 'border-rose-200 bg-rose-50 text-rose-700'
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            {(s.status === 'open' || s.status === 'active') && (
                              <button
                                type="button"
                                disabled={closingId === s.id}
                                onClick={() => handleCloseSession(s.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                              >
                                <Lock className="h-3.5 w-3.5" />
                                Tutup Sesi
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenDetail(s.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-slate-50 cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Detail
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {sessionsData && sessionsData.last_page > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
                <span>
                  Halaman {sessionsData.current_page} dari {sessionsData.last_page}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 disabled:opacity-40 cursor-pointer"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={page >= sessionsData.last_page}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 disabled:opacity-40 cursor-pointer"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Filter Laporan */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Kelas</label>
              <select
                value={reportClassId}
                onChange={(e) => {
                  setReportClassId(e.target.value);
                  setReportScheduleId('');
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="">-- Pilih Kelas --</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {c.course?.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Jadwal Spesifik
              </label>
              <select
                value={reportScheduleId}
                onChange={(e) => {
                  setReportScheduleId(e.target.value);
                  if (e.target.value) setReportClassId('');
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="">-- Semua Jadwal --</option>
                {schedules.map((sch) => (
                  <option key={sch.id} value={sch.id}>
                    {sch.kelas?.name} • {sch.day} {sch.start_time.slice(0, 5)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Dari Tanggal</label>
              <input
                type="date"
                value={reportFrom}
                onChange={(e) => setReportFrom(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Sampai Tanggal</label>
              <input
                type="date"
                value={reportTo}
                onChange={(e) => setReportTo(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
              />
            </div>

            <button
              type="button"
              onClick={handleFetchReport}
              disabled={loadingReport}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {loadingReport && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Tampilkan Rekap
            </button>

            <button
              type="button"
              onClick={handleExportServerCsv}
              disabled={exportingCsv}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50 cursor-pointer"
            >
              {exportingCsv ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Export CSV/Excel
            </button>
          </div>

          {report && (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-4">
                  <span className="font-semibold text-slate-900">
                    Total Sesi Terhitung: {report.total_sessions}
                  </span>
                  <span className="text-slate-500">
                    Periode: {report.from || 'Awal'} s/d {report.to || 'Sekarang'}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3 font-semibold">NPM / NIM</th>
                      <th className="px-5 py-3 font-semibold">Nama Mahasiswa</th>
                      <th className="px-5 py-3 font-semibold">Hadir</th>
                      <th className="px-5 py-3 font-semibold">Terlambat</th>
                      <th className="px-5 py-3 font-semibold">Alpha</th>
                      <th className="px-5 py-3 font-semibold">Izin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.students.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                          Belum ada catatan kehadiran pada filter yang dipilih.
                        </td>
                      </tr>
                    ) : (
                      report.students.map((row) => (
                        <tr key={row.student_id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 font-mono font-medium text-indigo-600">
                            {row.nim || '—'}
                          </td>
                          <td className="px-5 py-3 font-semibold text-slate-900">
                            {row.name || '—'}
                          </td>
                          <td className="px-5 py-3">
                            <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
                              {row.present}
                            </span>
                          </td>
                          <td className="px-5 py-3">
                            <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-700">
                              {row.late ?? 0}
                            </span>
                          </td>
                          <td className="px-5 py-3">
                            <span className="inline-flex rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-rose-700">
                              {row.absent}
                            </span>
                          </td>
                          <td className="px-5 py-3">
                            <span className="inline-flex rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-sky-700">
                              {row.excused}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Detail Sesi */}
      {(selectedSession || loadingDetail) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Detail Sesi Presensi #{selectedSession?.id}
                </h2>
                {selectedSession && (
                  <p className="text-xs text-slate-500">
                    {selectedSession.date?.slice(0, 10)} •{' '}
                    {selectedSession.schedule?.kelas?.course?.name} (
                    {selectedSession.schedule?.kelas?.name})
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedSession(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loadingDetail ? (
              <div className="py-10 text-center text-xs text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-indigo-600" />
                Memuat detail sesi...
              </div>
            ) : (
              selectedSession && (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      Daftar Kehadiran ({selectedSession.details?.length || 0})
                    </h3>
                    {selectedSession.details && selectedSession.details.length > 0 ? (
                      <div className="rounded-xl border border-slate-200 overflow-hidden">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                            <tr>
                              <th className="px-4 py-2.5 font-semibold">NPM</th>
                              <th className="px-4 py-2.5 font-semibold">Nama</th>
                              <th className="px-4 py-2.5 font-semibold">Status</th>
                              <th className="px-4 py-2.5 font-semibold">Waktu Scan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {selectedSession.details.map((d) => (
                              <tr key={d.id}>
                                <td className="px-4 py-2.5 font-mono text-indigo-600">
                                  {d.student?.nim || '—'}
                                </td>
                                <td className="px-4 py-2.5 font-medium text-slate-900">
                                  {d.student?.name || `Student #${d.student_id}`}
                                </td>
                                <td className="px-4 py-2.5">
                                  <StatusBadge status={d.status} />
                                </td>
                                <td className="px-4 py-2.5 text-slate-500">
                                  {d.confirmed_at
                                    ? new Date(d.confirmed_at).toLocaleString('id-ID')
                                    : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">Belum ada data kehadiran pada sesi ini.</p>
                    )}
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Log Pengenalan Wajah ({selectedSession.recognition_sessions?.length || 0})
                    </h3>
                    {selectedSession.recognition_sessions &&
                    selectedSession.recognition_sessions.length > 0 ? (
                      selectedSession.recognition_sessions.map((rec) => (
                        <div
                          key={rec.id}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-900">
                              Scan #{rec.id} •{' '}
                              <span className="text-emerald-700 capitalize">{rec.status}</span>
                            </span>
                            <div className="flex items-center gap-3 text-slate-500 text-[11px]">
                              <span className="inline-flex items-center gap-1">
                                <Cpu className="h-3 w-3" />
                                {rec.model_version || '—'}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {rec.processing_time_ms ?? 0} ms
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-slate-500">Belum ada log scan pada sesi ini.</p>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
