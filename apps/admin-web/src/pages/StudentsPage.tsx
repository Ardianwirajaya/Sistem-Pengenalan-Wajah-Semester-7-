import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  Eye,
  X,
  Loader2,
  AlertCircle,
  Star,
  RefreshCw,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { PaginatedResponse, Student, StudentFace } from '../types/api';

export function StudentsPage() {
  const [data, setData] = useState<PaginatedResponse<Student> | null>(null);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'true' | 'false'>('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [nim, setNim] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [programStudy, setProgramStudy] = useState('Informatika');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [detailStudent, setDetailStudent] = useState<Student | null>(null);
  const [detailFaces, setDetailFaces] = useState<StudentFace[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getStudents({
        search: search || undefined,
        is_active: activeFilter === 'all' ? undefined : activeFilter,
        per_page: 10,
        page,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data mahasiswa.');
    } finally {
      setLoading(false);
    }
  }, [search, activeFilter, page]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const openCreateModal = () => {
    setEditingStudent(null);
    setNim('');
    setName('');
    setEmail('');
    setProgramStudy('Informatika');
    setIsActive(true);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (student: Student) => {
    setEditingStudent(student);
    setNim(student.nim);
    setName(student.name);
    setEmail(student.email || '');
    setProgramStudy(student.program_study);
    setIsActive(student.is_active);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveStudent = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        nim: nim.trim(),
        name: name.trim(),
        email: email.trim() || null,
        program_study: programStudy.trim(),
        is_active: isActive,
      };
      if (editingStudent) {
        await api.updateStudent(editingStudent.id, payload);
      } else {
        await api.createStudent(payload);
      }
      setFormOpen(false);
      await loadStudents();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Gagal menyimpan data mahasiswa.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStudent = async (student: Student) => {
    if (!window.confirm(`Hapus mahasiswa "${student.name}" (${student.nim})?`)) return;
    try {
      await api.deleteStudent(student.id);
      await loadStudents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus mahasiswa.');
    }
  };

  const openDetailModal = async (student: Student) => {
    setDetailStudent(student);
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const [detail, faces] = await Promise.all([
        api.getStudent(student.id),
        api.getStudentFaces(student.id),
      ]);
      setDetailStudent(detail);
      setDetailFaces(faces);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Gagal memuat detail wajah mahasiswa.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleDeleteFace = async (faceId: number) => {
    if (!window.confirm('Hapus foto wajah ini?')) return;
    setDetailError(null);
    try {
      await api.deleteStudentFace(faceId);
      setDetailFaces((prev) => prev.filter((f) => f.id !== faceId));
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Gagal menghapus foto.');
    }
  };

  const handleRefreshFaceUrl = async (faceId: number) => {
    try {
      const { url } = await api.refreshFaceUrl(faceId);
      setDetailFaces((prev) => prev.map((f) => (f.id === faceId ? { ...f, url } : f)));
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Mahasiswa & Wajah</h1>
          <p className="text-sm text-slate-500">
            Kelola daftar mahasiswa (otomatis dibuatkan akun NPM) beserta galeri foto wajahnya
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 self-start rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 shadow-xs transition cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Tambah Mahasiswa
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari berdasarkan nama atau NPM..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs focus:border-indigo-600 focus:outline-none"
          />
        </div>
        <select
          value={activeFilter}
          onChange={(e) => {
            setActiveFilter(e.target.value as 'all' | 'true' | 'false');
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700 shadow-2xs focus:border-indigo-600 focus:outline-none"
        >
          <option value="all">Semua Status</option>
          <option value="true">Aktif</option>
          <option value="false">Nonaktif</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3.5 font-semibold">NPM</th>
                <th className="px-5 py-3.5 font-semibold">Nama Mahasiswa</th>
                <th className="px-5 py-3.5 font-semibold">Program Studi</th>
                <th className="px-5 py-3.5 font-semibold">Email</th>
                <th className="px-5 py-3.5 font-semibold">Status</th>
                <th className="px-5 py-3.5 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                    <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-indigo-600" />
                    Memuat data mahasiswa...
                  </td>
                </tr>
              ) : !data || data.data.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                    Tidak ada data mahasiswa ditemukan.
                  </td>
                </tr>
              ) : (
                data.data.map((student) => (
                  <tr key={student.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono font-medium text-indigo-600">
                      {student.nim}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{student.name}</td>
                    <td className="px-5 py-3.5 text-slate-600">{student.program_study}</td>
                    <td className="px-5 py-3.5 text-slate-500">{student.email || '—'}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          student.is_active
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-slate-100 text-slate-500'
                        }`}
                      >
                        {student.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openDetailModal(student)}
                          title="Lihat Foto Wajah"
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-sky-600 hover:bg-sky-50 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(student)}
                          title="Edit Mahasiswa"
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-amber-600 hover:bg-amber-50 cursor-pointer"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStudent(student)}
                          title="Hapus Mahasiswa"
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {data && data.last_page > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
            <span>
              Halaman {data.current_page} dari {data.last_page} (Total {data.total} mahasiswa)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={page >= data.last_page}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Tambah/Edit Mahasiswa */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingStudent ? 'Edit Mahasiswa' : 'Tambah Mahasiswa Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveStudent} className="space-y-3">
              {formError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">NPM *</label>
                <input
                  type="text"
                  required
                  value={nim}
                  onChange={(e) => setNim(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Program Studi *
                </label>
                <input
                  type="text"
                  required
                  value={programStudy}
                  onChange={(e) => setProgramStudy(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 pt-1">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="accent-indigo-600"
                />
                Status Aktif
              </label>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Detail Wajah Mahasiswa */}
      {detailStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">{detailStudent.name}</h2>
                <p className="text-xs text-slate-500">
                  NPM: {detailStudent.nim} • {detailStudent.program_study}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailStudent(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {detailError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
                <span>{detailError}</span>
              </div>
            )}

            {loadingDetail ? (
              <div className="py-8 text-center text-xs text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-indigo-600" />
                Memuat foto wajah...
              </div>
            ) : detailFaces.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                Belum ada foto wajah terdaftar untuk mahasiswa ini.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {detailFaces.map((face) => (
                  <div
                    key={face.id}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs"
                  >
                    <div className="relative aspect-square bg-slate-100">
                      {face.url ? (
                        <img
                          src={face.url}
                          alt={`Wajah ${detailStudent.name}`}
                          onError={() => handleRefreshFaceUrl(face.id)}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-slate-400">
                          No Image
                        </div>
                      )}
                      {face.is_primary && (
                        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                          <Star className="h-3 w-3 fill-current" />
                          Primary
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between px-3 py-2 text-[11px] text-slate-500">
                      <span>Face #{face.id}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRefreshFaceUrl(face.id)}
                          title="Refresh URL"
                          className="text-sky-600 hover:text-sky-700 cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteFace(face.id)}
                          title="Hapus Foto"
                          className="text-rose-600 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
