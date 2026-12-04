import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Upload,
  UserPlus,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Star,
  RefreshCw,
  Search,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { WebcamCapture } from '../components/WebcamCapture';
import type { Student, StudentFace } from '../types/api';

export function RegisterFacePage() {
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [students, setStudents] = useState<Student[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [loadingStudents, setLoadingStudents] = useState(true);

  const [nim, setNim] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [programStudy, setProgramStudy] = useState('Informatika');

  const [photoMode, setPhotoMode] = useState<'webcam' | 'upload'>('webcam');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [isPrimary, setIsPrimary] = useState(true);

  const [faces, setFaces] = useState<StudentFace[]>([]);
  const [loadingFaces, setLoadingFaces] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchStudents = useCallback(async (search = '') => {
    setLoadingStudents(true);
    try {
      const res = await api.getStudents({ search, per_page: 50 });
      setStudents(res.data);
      setSelectedStudentId((prev) => {
        if (prev && res.data.some((s) => String(s.id) === prev)) {
          return prev;
        }
        return res.data.length > 0 ? String(res.data[0].id) : '';
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar mahasiswa.');
    } finally {
      setLoadingStudents(false);
    }
  }, []);

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  useEffect(() => {
    return () => {
      if (photoPreview && photoPreview.startsWith('blob:')) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  const loadStudentFaces = useCallback(async (studentId: number) => {
    setLoadingFaces(true);
    try {
      const data = await api.getStudentFaces(studentId);
      setFaces(data);
    } catch {
      setFaces([]);
    } finally {
      setLoadingFaces(false);
    }
  }, []);

  useEffect(() => {
    if (mode === 'existing' && selectedStudentId) {
      loadStudentFaces(Number(selectedStudentId));
    } else {
      setFaces([]);
    }
  }, [mode, selectedStudentId, loadStudentFaces]);

  const handleUploadFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!photoFile) {
      setError('Ambil foto dari webcam atau unggah file foto wajah terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    try {
      let targetStudentId = Number(selectedStudentId);

      if (mode === 'new') {
        const createdStudent = await api.createStudent({
          nim: nim.trim(),
          name: name.trim(),
          email: email.trim() || null,
          program_study: programStudy.trim(),
          is_active: true,
        });
        targetStudentId = createdStudent.id;
        setStudents((prev) => [createdStudent, ...prev]);
        setSelectedStudentId(String(createdStudent.id));
        setMode('existing');
        setNim('');
        setName('');
        setEmail('');
      } else if (!targetStudentId) {
        throw new Error('Pilih mahasiswa terlebih dahulu.');
      }

      await api.uploadStudentFace(targetStudentId, photoFile, isPrimary);
      setSuccess('Foto wajah berhasil didaftarkan & disinkronkan ke AI Service!');
      setPhotoFile(null);
      setPhotoPreview(null);
      await loadStudentFaces(targetStudentId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mendaftarkan wajah.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteFace = async (faceId: number) => {
    try {
      await api.deleteStudentFace(faceId);
      setFaces((prev) => prev.filter((f) => f.id !== faceId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus foto wajah.');
    }
  };

  const handleRefreshUrl = async (faceId: number) => {
    try {
      const { url } = await api.refreshFaceUrl(faceId);
      setFaces((prev) => prev.map((f) => (f.id === faceId ? { ...f, url } : f)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui signed URL foto.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Registrasi Wajah Baru</h1>
        <p className="text-sm text-slate-500">
          Daftarkan data mahasiswa dan unggah sampel foto wajah melalui webcam atau file
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Kolom Kiri: Data Mahasiswa */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex gap-2 border-b border-slate-100 pb-3">
              <button
                type="button"
                onClick={() => setMode('existing')}
                className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                  mode === 'existing'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Mahasiswa Terdaftar
              </button>
              <button
                type="button"
                onClick={() => setMode('new')}
                className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                  mode === 'new'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                + Mahasiswa Baru
              </button>
            </div>

            {mode === 'existing' ? (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      fetchStudents(e.target.value);
                    }}
                    placeholder="Cari nama atau NPM..."
                    className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Pilih Mahasiswa
                  </label>
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    disabled={loadingStudents}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  >
                    <option value="">-- Pilih Mahasiswa --</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nim} — {s.name} ({s.program_study})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">NPM *</label>
                  <input
                    type="text"
                    required
                    value={nim}
                    onChange={(e) => setNim(e.target.value)}
                    placeholder="2025099"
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
                    placeholder="Nama Mahasiswa"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email (Opsional)
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="mahasiswa@student.example.com"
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
                    placeholder="Informatika"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>
            )}

            <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isPrimary}
                onChange={(e) => setIsPrimary(e.target.checked)}
                className="accent-indigo-600 rounded"
              />
              Jadikan Foto Utama (is_primary)
            </label>

            <button
              type="submit"
              disabled={submitting || !photoFile}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Menyimpan Wajah...
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  Simpan Registrasi Wajah
                </>
              )}
            </button>
          </div>
        </div>

        {/* Kolom Kanan: Pengambilan Foto */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPhotoMode('webcam')}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                    photoMode === 'webcam'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" />
                  Ambil dari Webcam
                </button>
                <button
                  type="button"
                  onClick={() => setPhotoMode('upload')}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                    photoMode === 'upload'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload File Foto
                </button>
              </div>
            </div>

            {photoMode === 'webcam' ? (
              <WebcamCapture
                onCapture={(file, url) => {
                  setPhotoFile(file);
                  setPhotoPreview(url);
                }}
                captureLabel="Tangkap Foto Wajah"
              />
            ) : (
              <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center hover:border-indigo-400 hover:bg-indigo-50/20 transition cursor-pointer">
                <Upload className="h-8 w-8 text-indigo-500 mb-2" />
                <p className="text-sm font-semibold text-slate-700">
                  Pilih Foto Wajah (JPG / PNG, maks 5MB)
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {photoFile ? photoFile.name : 'Klik untuk memilih file foto'}
                </p>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/jpg"
                  onChange={handleUploadFile}
                  className="hidden"
                />
              </label>
            )}

            {photoPreview && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-700">
                    Preview Foto Siap Didaftarkan ({photoFile?.name})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoFile(null);
                      setPhotoPreview(null);
                    }}
                    className="text-xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
                  >
                    Hapus Preview
                  </button>
                </div>
                <img
                  src={photoPreview}
                  alt="Preview wajah"
                  className="mx-auto max-h-60 rounded-lg object-contain"
                />
              </div>
            )}
          </div>
        </div>
      </form>

      {/* Galeri Wajah Mahasiswa Terpilih */}
      {mode === 'existing' && selectedStudentId && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Galeri Foto Wajah Mahasiswa ({faces.length})
            </h2>
            <button
              type="button"
              onClick={() => loadStudentFaces(Number(selectedStudentId))}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingFaces ? 'animate-spin' : ''}`} />
              Muat Ulang
            </button>
          </div>

          {loadingFaces ? (
            <p className="text-xs text-slate-500">Memuat foto wajah...</p>
          ) : faces.length === 0 ? (
            <p className="text-xs text-slate-500">
              Mahasiswa ini belum memiliki foto wajah terdaftar.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
              {faces.map((face) => (
                <div
                  key={face.id}
                  className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col shadow-2xs"
                >
                  <div className="relative aspect-square bg-slate-100">
                    {face.url ? (
                      <img
                        src={face.url}
                        alt={`Face #${face.id}`}
                        onError={() => handleRefreshUrl(face.id)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-slate-400">
                        No URL
                      </div>
                    )}
                    {face.is_primary && (
                      <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow-xs">
                        <Star className="h-3 w-3 fill-current" />
                        Primary
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between px-2.5 py-2 text-[11px] text-slate-500">
                    <span>#{face.id}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleRefreshUrl(face.id)}
                        title="Perbarui Signed URL"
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
      )}
    </div>
  );
}
