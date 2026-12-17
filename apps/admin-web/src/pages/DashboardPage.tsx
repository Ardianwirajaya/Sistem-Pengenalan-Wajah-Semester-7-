import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Cpu,
  Users,
  ScanFace,
  UserPlus,
  ClipboardList,
  RefreshCw,
  AlertTriangle,
  ArrowRight,
  Clock,
  TrendingUp,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AiHealthStatus, AttendanceSession, DashboardSummary } from '../types/api';

export function DashboardPage() {
  const queryClient = useQueryClient();

  const dashboardQuery = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => {
      const [aiRes, summaryRes, sessionsRes] = await Promise.all([
        api.getAiHealth(),
        api.getDashboardSummary(),
        api.getAttendanceSessions({ page: 1 }),
      ]);
      return { aiRes, summaryRes, sessionsRes };
    },
  });

  const aiHealth: AiHealthStatus | null = dashboardQuery.data?.aiRes ?? null;
  const summary: DashboardSummary | null = dashboardQuery.data?.summaryRes ?? null;
  const recentSessions: AttendanceSession[] =
    dashboardQuery.data?.sessionsRes?.data.slice(0, 6) ?? [];
  const loading = dashboardQuery.isPending;
  const isFetching = dashboardQuery.isFetching;
  const error =
    dashboardQuery.error instanceof Error
      ? dashboardQuery.error.message
      : dashboardQuery.error
        ? 'Gagal memuat statistik dashboard. Pastikan backend Laravel berjalan.'
        : null;

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const activeSessionsCount = recentSessions.filter(
    (s) => s.status === 'open' || s.status === 'active'
  ).length;

  const todayIso = new Date().toISOString().slice(0, 10);
  const todayRecords = (summary?.session_trend || [])
    .filter((t) => t.date === todayIso)
    .reduce((acc, t) => acc + t.hadir + t.terlambat, 0);

  const trend = (summary?.session_trend || []).slice(-8);
  const breakdown = summary?.status_breakdown || { hadir: 0, terlambat: 0, alpha: 0, excused: 0 };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Dashboard Analitik Presensi
          </h1>
          <p className="text-sm text-slate-500">
            Ringkasan kehadiran real-time, performa AI Engine, dan tren setiap sesi pertemuan
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={isFetching}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs disabled:opacity-50 transition cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-indigo-600 ${loading ? 'animate-spin' : ''}`} />
          Refresh Data
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertTriangle className="h-5 w-5 shrink-0 text-rose-500 mt-0.5" />
          <div>
            <p className="font-semibold">Kendala Koneksi</p>
            <p className="text-xs text-rose-700 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* 4 Kartu KPI Clean White AI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Mahasiswa</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {loading ? '—' : summary?.total_students ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">Mahasiswa aktif terhubung akun NPM</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Kehadiran Rata-Rata</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {loading ? '—' : `${summary?.average_attendance_rate ?? 0}%`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Hari ini: <strong className="text-slate-700">{todayRecords}</strong> hadir/terlambat
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">AI Face Engine</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Cpu className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="text-lg font-bold text-slate-900">
              {aiHealth?.online ? 'Online' : 'Standby'}
            </span>
            <span
              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                aiHealth?.online
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              {aiHealth?.model || 'YOLO11 + ArcFace'}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {aiHealth?.loadedIdentities ?? 0} identitas • {aiHealth?.totalEmbeddings ?? 0} vektor
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Sesi Presensi</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {loading ? '—' : activeSessionsCount}
            <span className="text-sm font-medium text-slate-400">
              {' '}
              / {summary?.total_sessions ?? 0} total
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500">Sesi aktif siap scan wajah</p>
        </div>
      </div>

      {/* Grafik Tren Kehadiran & Mahasiswa < 75% */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Grafik Tren Kehadiran per Sesi
              </h2>
              <p className="text-xs text-slate-500">Persentase Hadir + Terlambat tiap pertemuan</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-indigo-600" />
                Hadir ({breakdown.hadir})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-sky-500" />
                Terlambat ({breakdown.terlambat})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-400" />
                Alpha ({breakdown.alpha})
              </span>
            </div>
          </div>

          {trend.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-slate-500">
              <TrendingUp className="h-8 w-8 text-slate-300 mb-2" />
              Belum ada data sesi untuk ditampilkan pada grafik.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="h-48 flex items-end gap-3 pt-4 px-2 border-b border-slate-100">
                {trend.map((item) => {
                  const pct = Math.max(4, Math.min(100, item.attendance_rate));
                  return (
                    <div
                      key={item.session_id}
                      className="flex-1 flex flex-col items-center gap-1.5 min-w-0 group"
                    >
                      <span className="text-[10px] font-mono font-semibold text-slate-600">
                        {Math.round(item.attendance_rate)}%
                      </span>
                      <div className="w-full max-w-[38px] h-32 rounded-t-lg bg-slate-100 flex items-end overflow-hidden">
                        <div
                          style={{ height: `${pct}%` }}
                          title={`Sesi #${item.session_id}: ${item.hadir} Hadir, ${item.terlambat} Terlambat, ${item.alpha} Alpha`}
                          className="w-full rounded-t-lg bg-gradient-to-t from-indigo-600 to-sky-400 transition-all duration-300 group-hover:opacity-90"
                        />
                      </div>
                      <span className="text-[10px] font-medium text-slate-500 truncate w-full text-center">
                        #{item.session_id}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Menampilkan {trend.length} sesi terbaru</span>
                <Link
                  to="/logs"
                  className="font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Lihat Rekap Lengkap →
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Mahasiswa Kehadiran < 75% */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Peringatan Kehadiran &lt; 75%
              </h2>
              <p className="text-xs text-slate-500">Mahasiswa yang perlu perhatian khusus</p>
            </div>
            <span className="inline-flex rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
              {summary?.low_attendance_students.length ?? 0} mhs
            </span>
          </div>

          {!summary || summary.low_attendance_students.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center text-xs text-slate-500">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mb-2" />
              Semua mahasiswa memiliki persentase kehadiran &ge; 75%.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {summary.low_attendance_students.map((st) => (
                <div
                  key={st.student_id}
                  className="flex items-center justify-between rounded-xl border border-rose-100 bg-rose-50/50 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 pr-2">
                    <p className="font-semibold text-slate-900 truncate">{st.name}</p>
                    <p className="text-[11px] font-mono text-slate-500">
                      {st.nim} • {st.attended}/{st.total_records} sesi
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-rose-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-rose-700">
                    {st.attendance_rate}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Akses Cepat */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to="/recognition"
          className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-indigo-300 hover:shadow-sm transition"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <ScanFace className="h-5 w-5" />
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-indigo-600 group-hover:translate-x-0.5 transition" />
          </div>
          <h3 className="mt-4 text-sm font-semibold text-slate-900">Kamera Presensi Otomatis</h3>
          <p className="mt-1 text-xs text-slate-500">
            Mulai scan biometrik 5 detik dengan penentuan status Hadir/Terlambat otomatis.
          </p>
        </Link>

        <Link
          to="/register-face"
          className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-sky-300 hover:shadow-sm transition"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <UserPlus className="h-5 w-5" />
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-sky-600 group-hover:translate-x-0.5 transition" />
          </div>
          <h3 className="mt-4 text-sm font-semibold text-slate-900">Registrasi Wajah Baru</h3>
          <p className="mt-1 text-xs text-slate-500">
            Tambahkan foto wajah mahasiswa ke MinIO & sinkronkan langsung ke cache AI Service.
          </p>
        </Link>

        <Link
          to="/logs"
          className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-emerald-300 hover:shadow-sm transition"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <ClipboardList className="h-5 w-5" />
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition" />
          </div>
          <h3 className="mt-4 text-sm font-semibold text-slate-900">Rekap & Export Laporan</h3>
          <p className="mt-1 text-xs text-slate-500">
            Tutup sesi (Auto-Alpha), lihat rekap Hadir/Terlambat/Alpha, dan unduh CSV/Excel.
          </p>
        </Link>
      </div>

      {/* Sesi Presensi Terbaru */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-900">Sesi Presensi Terbaru</h2>
          <Link to="/logs" className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">
            Lihat Semua →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3 font-semibold">ID</th>
                <th className="px-5 py-3 font-semibold">Tanggal</th>
                <th className="px-5 py-3 font-semibold">Mata Kuliah & Kelas</th>
                <th className="px-5 py-3 font-semibold">Jadwal</th>
                <th className="px-5 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    Memuat data sesi presensi...
                  </td>
                </tr>
              ) : recentSessions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    Belum ada sesi presensi. Buka sesi baru di menu Kamera Presensi.
                  </td>
                </tr>
              ) : (
                recentSessions.map((session) => (
                  <tr key={session.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3 font-mono font-medium text-indigo-600">
                      #{session.id}
                    </td>
                    <td className="px-5 py-3 text-slate-700">{session.date?.slice(0, 10)}</td>
                    <td className="px-5 py-3 text-slate-900 font-medium">
                      {session.schedule?.kelas?.course?.name || '—'}{' '}
                      <span className="text-slate-500 font-normal">
                        ({session.schedule?.kelas?.name || '—'})
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-500">
                      {session.schedule
                        ? `${session.schedule.day}, ${session.schedule.start_time.slice(0, 5)} - ${session.schedule.end_time.slice(0, 5)}`
                        : '—'}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          session.status === 'open' || session.status === 'active'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : session.status === 'scheduled'
                              ? 'border-sky-200 bg-sky-50 text-sky-700'
                              : session.status === 'closed'
                                ? 'border-slate-200 bg-slate-100 text-slate-600'
                                : 'border-rose-200 bg-rose-50 text-rose-700'
                        }`}
                      >
                        {session.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
