import { useEffect, useState, type FormEvent } from 'react';
import {
  BookOpen,
  CalendarClock,
  GraduationCap,
  Plus,
  Trash2,
  Edit2,
  X,
  AlertCircle,
  Loader2,
  Search,
  ArrowRight,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { ClassSchedule, Course, Kelas } from '../types/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDebouncedValue } from '../lib/useDebouncedValue';

type AcademicTab = 'courses' | 'classes' | 'schedules';

export function AcademicPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<AcademicTab>('courses');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Filters
  const [courseSearch, setCourseSearch] = useState('');
  const debouncedCourseSearch = useDebouncedValue(courseSearch, 300);
  const [filterClassCourseId, setFilterClassCourseId] = useState('');
  const [filterSchClassId, setFilterSchClassId] = useState('');
  const [filterSchDay, setFilterSchDay] = useState('');

  // Modal state: Mata Kuliah
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState<number | null>(null);
  const [courseCode, setCourseCode] = useState('');
  const [courseName, setCourseName] = useState('');
  const [courseSks, setCourseSks] = useState(3);

  // Modal state: Kelas
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClassId, setEditingClassId] = useState<number | null>(null);
  const [classCourseId, setClassCourseId] = useState('');
  const [className, setClassName] = useState('');
  const [classSemester, setClassSemester] = useState(1);
  const [classYear, setClassYear] = useState('2025/2026');

  // Modal state: Jadwal
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<number | null>(null);
  const [schClassId, setSchClassId] = useState('');
  const [schDay, setSchDay] = useState('Senin');
  const [schStart, setSchStart] = useState('08:00');
  const [schEnd, setSchEnd] = useState('09:40');
  const [schRoom, setSchRoom] = useState('');

    const coursesQuery = useQuery({
    queryKey: ['courses', debouncedCourseSearch],
    queryFn: () => api.getCourses(debouncedCourseSearch || undefined),
  });
  const classesQuery = useQuery({
    queryKey: ['classes', filterClassCourseId],
    queryFn: () =>
      api.getClasses({
        course_id: filterClassCourseId ? Number(filterClassCourseId) : undefined,
      }),
  });
  const schedulesQuery = useQuery({
    queryKey: ['class-schedules', filterSchClassId, filterSchDay],
    queryFn: () =>
      api.getClassSchedules({
        class_id: filterSchClassId ? Number(filterSchClassId) : undefined,
        day: filterSchDay || undefined,
      }),
  });

  const courses = coursesQuery.data ?? [];
  const classes = classesQuery.data ?? [];
  const schedules = schedulesQuery.data ?? [];
  const loading =
    coursesQuery.isPending || classesQuery.isPending || schedulesQuery.isPending;

  const queryError = coursesQuery.error ?? classesQuery.error ?? schedulesQuery.error;
  const fetchError =
    queryError instanceof Error
      ? queryError.message
      : queryError
        ? 'Gagal memuat data akademik.'
        : null;

  useEffect(() => {
    if (!classCourseId && courses.length > 0) setClassCourseId(String(courses[0].id));
  }, [courses, classCourseId]);

  useEffect(() => {
    if (!schClassId && classes.length > 0) setSchClassId(String(classes[0].id));
  }, [classes, schClassId]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['courses'] });
    queryClient.invalidateQueries({ queryKey: ['classes'] });
    queryClient.invalidateQueries({ queryKey: ['class-schedules'] });
  };

  // Modal openers
  const openCreateCourse = () => {
    setEditingCourseId(null);
    setCourseCode('');
    setCourseName('');
    setCourseSks(3);
    setModalError(null);
    setCourseModalOpen(true);
  };

  const openEditCourse = (c: Course) => {
    setEditingCourseId(c.id);
    setCourseCode(c.code);
    setCourseName(c.name);
    setCourseSks(c.sks);
    setModalError(null);
    setCourseModalOpen(true);
  };

  const openCreateClass = () => {
    setEditingClassId(null);
    setClassCourseId(courses[0] ? String(courses[0].id) : '');
    setClassName('');
    setClassSemester(1);
    setClassYear('2025/2026');
    setModalError(null);
    setClassModalOpen(true);
  };

  const openEditClass = (cls: Kelas) => {
    setEditingClassId(cls.id);
    setClassCourseId(String(cls.course_id));
    setClassName(cls.name);
    setClassSemester(cls.semester);
    setClassYear(cls.academic_year);
    setModalError(null);
    setClassModalOpen(true);
  };

  const openCreateSchedule = () => {
    setEditingScheduleId(null);
    setSchClassId(classes[0] ? String(classes[0].id) : '');
    setSchDay('Senin');
    setSchStart('08:00');
    setSchEnd('09:40');
    setSchRoom('');
    setModalError(null);
    setScheduleModalOpen(true);
  };

  const openEditSchedule = (sch: ClassSchedule) => {
    setEditingScheduleId(sch.id);
    setSchClassId(String(sch.class_id));
    setSchDay(sch.day);
    setSchStart(sch.start_time.slice(0, 5));
    setSchEnd(sch.end_time.slice(0, 5));
    setSchRoom(sch.room || '');
    setModalError(null);
    setScheduleModalOpen(true);
  };

  // Submit handlers
  const handleSaveCourse = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      const payload = {
        code: courseCode.trim(),
        name: courseName.trim(),
        sks: Number(courseSks),
        is_active: true,
      };
      if (editingCourseId) {
        await api.updateCourse(editingCourseId, payload);
      } else {
        await api.createCourse(payload);
      }
      setCourseModalOpen(false);
      invalidateAll();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'Gagal menyimpan mata kuliah.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClass = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      const payload = {
        course_id: Number(classCourseId),
        name: className.trim(),
        semester: Number(classSemester),
        academic_year: classYear.trim(),
        is_active: true,
      };
      if (editingClassId) {
        await api.updateClass(editingClassId, payload);
      } else {
        await api.createClass(payload);
      }
      setClassModalOpen(false);
      invalidateAll();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'Gagal menyimpan kelas.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSchedule = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      const payload = {
        class_id: Number(schClassId),
        day: schDay,
        start_time: schStart.slice(0, 5),
        end_time: schEnd.slice(0, 5),
        room: schRoom.trim() || null,
      };
      if (editingScheduleId) {
        await api.updateClassSchedule(editingScheduleId, payload);
      } else {
        await api.createClassSchedule(payload);
      }
      setScheduleModalOpen(false);
      invalidateAll();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'Gagal menyimpan jadwal.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (label: string, fn: () => Promise<unknown>) => {
    if (!window.confirm(`Hapus ${label}?`)) return;
    setError(null);
    try {
      await fn();
      invalidateAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menghapus data.');
    }
  };

  const primaryAction =
    activeTab === 'courses'
      ? { label: 'Tambah Mata Kuliah', onClick: openCreateCourse }
      : activeTab === 'classes'
        ? { label: 'Tambah Kelas', onClick: openCreateClass }
        : { label: 'Tambah Jadwal', onClick: openCreateSchedule };

  return (
    <div className="space-y-6">
      {/* Header + Tombol Utama Kontekstual */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Akademik & Jadwal Kelas
          </h1>
          <p className="text-sm text-slate-500">
            Kelola mata kuliah, kelas perkuliahan, dan jadwal sesi presensi secara terstruktur
          </p>
        </div>

        <button
          type="button"
          onClick={primaryAction.onClick}
          className="inline-flex items-center gap-2 self-start rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 shadow-xs transition cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {primaryAction.label}
        </button>
      </div>

      {/* 3 Tab Navigasi Lebar Penuh + Panduan 1 Baris */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('courses')}
            className={`flex items-center justify-between rounded-xl px-4 py-3 text-xs font-semibold transition cursor-pointer ${activeTab === 'courses'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${activeTab === 'courses'
                    ? 'bg-white/20 text-white'
                    : 'bg-indigo-50 text-indigo-600'
                  }`}
              >
                1
              </span>
              <BookOpen className="h-4 w-4" />
              Mata Kuliah
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-mono ${activeTab === 'courses'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-600'
                }`}
            >
              {courses.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('classes')}
            className={`flex items-center justify-between rounded-xl px-4 py-3 text-xs font-semibold transition cursor-pointer ${activeTab === 'classes'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${activeTab === 'classes'
                    ? 'bg-white/20 text-white'
                    : 'bg-sky-50 text-sky-600'
                  }`}
              >
                2
              </span>
              <GraduationCap className="h-4 w-4" />
              Kelas
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-mono ${activeTab === 'classes'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-600'
                }`}
            >
              {classes.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('schedules')}
            className={`flex items-center justify-between rounded-xl px-4 py-3 text-xs font-semibold transition cursor-pointer ${activeTab === 'schedules'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${activeTab === 'schedules'
                    ? 'bg-white/20 text-white'
                    : 'bg-emerald-50 text-emerald-600'
                  }`}
              >
                3
              </span>
              <CalendarClock className="h-4 w-4" />
              Jadwal Kelas
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-mono ${activeTab === 'schedules'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-600'
                }`}
            >
              {schedules.length}
            </span>
          </button>
        </div>

        <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 px-1">
          <span className="font-semibold text-indigo-600">Alur pengaturan:</span>
          <span>Buat Mata Kuliah</span>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
          <span>Buat Kelas</span>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
          <span>Atur Jadwal Kelas</span>
        </p>
      </div>

      {(error || fetchError) && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* TAB 1: MATA KULIAH */}
      {activeTab === 'courses' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">
              Daftar Mata Kuliah ({courses.length})
            </h2>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Cari kode atau nama mata kuliah..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">Kode MK</th>
                  <th className="px-6 py-3.5 font-semibold">Nama Mata Kuliah</th>
                  <th className="px-6 py-3.5 font-semibold">Bobot SKS</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && courses.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-10 text-center text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-indigo-600" />
                      Memuat mata kuliah...
                    </td>
                  </tr>
                ) : courses.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-10 text-center text-slate-500">
                      Belum ada data mata kuliah. Klik <strong>+ Tambah Mata Kuliah</strong> untuk
                      membuat baru.
                    </td>
                  </tr>
                ) : (
                  courses.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/80">
                      <td className="px-6 py-4 font-mono font-semibold text-indigo-600">
                        {c.code}
                      </td>
                      <td className="px-6 py-4 font-semibold text-slate-900">{c.name}</td>
                      <td className="px-6 py-4">
                        <span className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                          {c.sks} SKS
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditCourse(c)}
                            title="Edit Mata Kuliah"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-amber-600 hover:bg-amber-50 cursor-pointer"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleDelete(`mata kuliah "${c.name}"`, () => api.deleteCourse(c.id))
                            }
                            title="Hapus Mata Kuliah"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: KELAS */}
      {activeTab === 'classes' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">
              Daftar Kelas ({classes.length})
            </h2>
            <select
              value={filterClassCourseId}
              onChange={(e) => setFilterClassCourseId(e.target.value)}
              className="w-full sm:w-72 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 focus:bg-white focus:border-indigo-600 focus:outline-none"
            >
              <option value="">Semua Mata Kuliah</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">Nama Kelas</th>
                  <th className="px-6 py-3.5 font-semibold">Mata Kuliah</th>
                  <th className="px-6 py-3.5 font-semibold">Semester</th>
                  <th className="px-6 py-3.5 font-semibold">Tahun Ajaran</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && classes.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-indigo-600" />
                      Memuat daftar kelas...
                    </td>
                  </tr>
                ) : classes.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-slate-500">
                      Belum ada kelas untuk filter ini. Klik <strong>+ Tambah Kelas</strong> untuk
                      membuat baru.
                    </td>
                  </tr>
                ) : (
                  classes.map((cls) => (
                    <tr key={cls.id} className="hover:bg-slate-50/80">
                      <td className="px-6 py-4 font-bold text-slate-900">{cls.name}</td>
                      <td className="px-6 py-4">
                        <span className="font-mono text-indigo-600 font-semibold mr-1.5">
                          {cls.course?.code}
                        </span>
                        <span className="text-slate-700">{cls.course?.name || '—'}</span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
                          Semester {cls.semester}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-mono text-slate-600">{cls.academic_year}</td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditClass(cls)}
                            title="Edit Kelas"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-amber-600 hover:bg-amber-50 cursor-pointer"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleDelete(`kelas "${cls.name}"`, () => api.deleteClass(cls.id))
                            }
                            title="Hapus Kelas"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: JADWAL KELAS */}
      {activeTab === 'schedules' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">
              Daftar Jadwal Kelas ({schedules.length})
            </h2>
            <div className="flex flex-wrap gap-2">
              <select
                value={filterSchClassId}
                onChange={(e) => setFilterSchClassId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 focus:bg-white focus:border-indigo-600 focus:outline-none"
              >
                <option value="">Semua Kelas</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name} — {cls.course?.name}
                  </option>
                ))}
              </select>
              <select
                value={filterSchDay}
                onChange={(e) => setFilterSchDay(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 focus:bg-white focus:border-indigo-600 focus:outline-none"
              >
                <option value="">Semua Hari</option>
                {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">Kelas & Mata Kuliah</th>
                  <th className="px-6 py-3.5 font-semibold">Hari</th>
                  <th className="px-6 py-3.5 font-semibold">Jam Perkuliahan</th>
                  <th className="px-6 py-3.5 font-semibold">Ruangan</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && schedules.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-indigo-600" />
                      Memuat jadwal kelas...
                    </td>
                  </tr>
                ) : schedules.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-slate-500">
                      Belum ada jadwal kelas untuk filter ini. Klik <strong>+ Tambah Jadwal</strong>{' '}
                      untuk membuat baru.
                    </td>
                  </tr>
                ) : (
                  schedules.map((sch) => (
                    <tr key={sch.id} className="hover:bg-slate-50/80">
                      <td className="px-6 py-4">
                        <p className="font-bold text-slate-900">{sch.kelas?.name || '—'}</p>
                        <p className="text-[11px] text-slate-500">
                          {sch.kelas?.course?.code} — {sch.kelas?.course?.name || '—'}
                        </p>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                          {sch.day}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
                          {sch.start_time.slice(0, 5)} – {sch.end_time.slice(0, 5)}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-slate-700 font-medium">{sch.room || '—'}</td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditSchedule(sch)}
                            title="Edit Jadwal"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-amber-600 hover:bg-amber-50 cursor-pointer"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleDelete(`jadwal ${sch.day} (${sch.kelas?.name || ''})`, () =>
                                api.deleteClassSchedule(sch.id)
                              )
                            }
                            title="Hapus Jadwal"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: TAMBAH / EDIT MATA KULIAH */}
      {courseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingCourseId ? 'Edit Mata Kuliah' : 'Tambah Mata Kuliah Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setCourseModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveCourse} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kode Mata Kuliah *
                </label>
                <input
                  type="text"
                  required
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  placeholder="Contoh: IF401"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Mata Kuliah *
                </label>
                <input
                  type="text"
                  required
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  placeholder="Contoh: Pengolahan Citra Digital"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Jumlah SKS *
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  required
                  value={courseSks}
                  onChange={(e) => setCourseSks(Number(e.target.value))}
                  placeholder="Contoh: 3"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCourseModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingCourseId ? 'Simpan Perubahan' : 'Simpan Mata Kuliah'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: TAMBAH / EDIT KELAS */}
      {classModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingClassId ? 'Edit Kelas' : 'Tambah Kelas Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setClassModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveClass} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Pilih Mata Kuliah *
                </label>
                <select
                  value={classCourseId}
                  onChange={(e) => setClassCourseId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                >
                  <option value="">-- Pilih Mata Kuliah --</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Kelas *
                </label>
                <input
                  type="text"
                  required
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="Contoh: IF-4A"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Semester *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={14}
                    required
                    value={classSemester}
                    onChange={(e) => setClassSemester(Number(e.target.value))}
                    placeholder="Contoh: 1"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Tahun Ajaran *
                  </label>
                  <input
                    type="text"
                    required
                    value={classYear}
                    onChange={(e) => setClassYear(e.target.value)}
                    placeholder="Contoh: 2025/2026"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setClassModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingClassId ? 'Simpan Perubahan' : 'Simpan Kelas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: TAMBAH / EDIT JADWAL KELAS */}
      {scheduleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingScheduleId ? 'Edit Jadwal Kelas' : 'Tambah Jadwal Kelas Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setScheduleModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveSchedule} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Pilih Kelas *
                </label>
                <select
                  value={schClassId}
                  onChange={(e) => setSchClassId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                >
                  <option value="">-- Pilih Kelas --</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} — {cls.course?.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Hari *
                  </label>
                  <select
                    value={schDay}
                    onChange={(e) => setSchDay(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  >
                    {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Ruangan
                  </label>
                  <input
                    type="text"
                    value={schRoom}
                    onChange={(e) => setSchRoom(e.target.value)}
                    placeholder="Contoh: Lab.3 / R.301"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Jam Mulai *
                  </label>
                  <input
                    type="time"
                    required
                    value={schStart}
                    onChange={(e) => setSchStart(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Jam Selesai *
                  </label>
                  <input
                    type="time"
                    required
                    value={schEnd}
                    onChange={(e) => setSchEnd(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setScheduleModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingScheduleId ? 'Simpan Perubahan' : 'Simpan Jadwal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
