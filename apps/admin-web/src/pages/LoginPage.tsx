import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ScanFace,
  User,
  Lock,
  AlertCircle,
  Loader2,
  Sparkles,
  ShieldCheck,
  Clock,
  Cpu,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL, ApiError } from '../lib/api';

const DEMO_ACCOUNTS = [
  { label: 'Admin Sistem', login: 'admin@example.com', password: 'password', role: 'Admin' },
  { label: 'Dr. Budi Santoso', login: 'budi@example.com', password: 'password', role: 'Dosen' },
  { label: 'Dika (Mhs)', login: '2025005', password: '2025005', role: 'Mahasiswa' },
];

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const loggedUser = await login(identifier.trim(), password);
      if (loggedUser.role === 'mahasiswa') {
        navigate('/student/dashboard', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Gagal masuk. Periksa koneksi ke backend.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-4 sm:p-6 lg:p-10 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-32 -left-24 h-96 w-96 rounded-full bg-indigo-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-24 h-96 w-96 rounded-full bg-sky-400/10 blur-3xl" />

      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl border border-slate-200 bg-white shadow-sm overflow-hidden relative z-10">
        {/* Panel Kiri: Ilustrasi Biometrik AI */}
        <div className="hidden lg:flex lg:col-span-6 flex-col justify-between bg-gradient-to-br from-slate-50 via-indigo-50/60 to-sky-50/70 border-r border-slate-200 p-10">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white shadow-sm shadow-indigo-600/20">
              <ScanFace className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight text-slate-900">FacePresensi AI</h2>
              <p className="text-xs text-slate-500">Biometric Attendance Platform</p>
            </div>
          </div>

          {/* Ilustrasi Biometrik SVG */}
          <div className="my-8 flex flex-col items-center text-center">
            <div className="relative flex h-48 w-48 items-center justify-center rounded-3xl border border-indigo-200/80 bg-white shadow-sm">
              <div className="absolute top-3 left-3 h-5 w-5 rounded-tl-lg border-t-2 border-l-2 border-sky-500" />
              <div className="absolute top-3 right-3 h-5 w-5 rounded-tr-lg border-t-2 border-r-2 border-indigo-600" />
              <div className="absolute bottom-3 left-3 h-5 w-5 rounded-bl-lg border-b-2 border-l-2 border-indigo-600" />
              <div className="absolute bottom-3 right-3 h-5 w-5 rounded-br-lg border-b-2 border-r-2 border-sky-500" />

              <svg
                viewBox="0 0 120 120"
                className="h-28 w-28 text-indigo-600"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <circle
                  cx="60"
                  cy="60"
                  r="44"
                  stroke="#E2E8F0"
                  strokeWidth="2"
                  strokeDasharray="6 4"
                />
                <path
                  d="M40 48C40 36.954 48.954 28 60 28C71.046 28 80 36.954 80 48V60C80 71.046 71.046 80 60 80C48.954 80 40 71.046 40 60V48Z"
                  stroke="#4F46E5"
                  strokeWidth="2.5"
                />
                <circle cx="50" cy="52" r="2.5" fill="#0EA5E9" />
                <circle cx="70" cy="52" r="2.5" fill="#0EA5E9" />
                <path
                  d="M52 66C54.5 68.5 65.5 68.5 68 66"
                  stroke="#0EA5E9"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <line x1="26" y1="60" x2="94" y2="60" stroke="#0EA5E9" strokeWidth="1.5" strokeDasharray="3 3" />
              </svg>
            </div>

            <h3 className="mt-6 text-lg font-bold text-slate-900">
              Presensi Otomatis Berbasis Wajah
            </h3>
            <p className="mt-1.5 text-xs text-slate-500 max-w-xs leading-relaxed">
              Deteksi stabil 5 detik dengan YOLO11 &amp; ArcFace untuk pencatatan kehadiran yang
              cepat, akurat, dan transparan.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-[11px]">
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <Cpu className="h-4 w-4 text-indigo-600 mb-1" />
              <p className="font-semibold text-slate-800">YOLO11 + ArcFace</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <Clock className="h-4 w-4 text-sky-500 mb-1" />
              <p className="font-semibold text-slate-800">Auto Hadir / Telat</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600 mb-1" />
              <p className="font-semibold text-slate-800">Portal NPM</p>
            </div>
          </div>
        </div>

        {/* Panel Kanan: Form Login */}
        <div className="lg:col-span-6 p-6 sm:p-10 flex flex-col justify-center space-y-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 lg:hidden mb-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white">
                <ScanFace className="h-5 w-5" />
              </div>
              <span className="text-base font-bold text-slate-900">FacePresensi AI</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Selamat Datang</h1>
            <p className="text-sm text-slate-500">
              Masuk dengan Email (Admin/Dosen) atau NPM (Mahasiswa)
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email / NPM
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="admin@example.com atau 2025005"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 shadow-xs transition cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Memproses Login...
                </>
              ) : (
                'Masuk ke Sistem'
              )}
            </button>
          </form>

          <div className="border-t border-slate-100 pt-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
              Akun Demo Cepat:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.login}
                  type="button"
                  onClick={() => {
                    setIdentifier(acc.login);
                    setPassword(acc.password);
                  }}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left hover:border-indigo-300 hover:bg-indigo-50/40 transition cursor-pointer"
                >
                  <p className="text-xs font-semibold text-slate-900 truncate">{acc.label}</p>
                  <p className="text-[10px] text-slate-500 truncate">
                    {acc.role} • {acc.login}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            API: <code className="text-slate-600">{API_BASE_URL}</code>
          </p>
        </div>
      </div>
    </div>
  );
}
