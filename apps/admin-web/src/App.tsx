import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { RecognitionPage } from './pages/RecognitionPage';
import { RegisterFacePage } from './pages/RegisterFacePage';
import { StudentsPage } from './pages/StudentsPage';
import { LogsReportsPage } from './pages/LogsReportsPage';
import { AcademicPage } from './pages/AcademicPage';
import { StudentDashboardPage } from './pages/StudentDashboardPage';
import { UsersPage } from './pages/UsersPage';

function SessionLoader() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600 text-sm">
      <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
      <span>Memverifikasi sesi...</span>
    </div>
  );
}

function StaffProtectedRoutes() {
  const { token, user, loading } = useAuth();

  if (loading) return <SessionLoader />;
  if (!token) return <Navigate to="/login" replace />;
  if (user?.role === 'mahasiswa') return <Navigate to="/student/dashboard" replace />;

  return <Layout />;
}

function StudentProtectedRoute() {
  const { token, user, loading } = useAuth();

  if (loading) return <SessionLoader />;
  if (!token) return <Navigate to="/login" replace />;
  if (user && user.role !== 'mahasiswa') return <Navigate to="/" replace />;

  return <StudentDashboardPage />;
}

function AdminProtectedRoute() {
  const { user, loading } = useAuth();
  if (loading) return <SessionLoader />;
  if (user?.role !== 'admin') return <Navigate to="/" replace />;
  return <Outlet />;
}

function PublicOnlyLogin() {
  const { token, user, loading } = useAuth();
  if (loading) return null;
  if (token) {
    return (
      <Navigate to={user?.role === 'mahasiswa' ? '/student/dashboard' : '/'} replace />
    );
  }
  return <LoginPage />;
}

function RoleHomeRedirect() {
  const { token, user, loading } = useAuth();
  if (loading) return <SessionLoader />;
  if (!token) return <Navigate to="/login" replace />;
  return <Navigate to={user?.role === 'mahasiswa' ? '/student/dashboard' : '/'} replace />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<PublicOnlyLogin />} />
          <Route path="/student/dashboard" element={<StudentProtectedRoute />} />
          <Route element={<StaffProtectedRoutes />}>
            <Route path="/" element={<DashboardPage />} />
            <Route element={<AdminProtectedRoute />}>
              <Route path="/users" element={<UsersPage />} />
            </Route>
            <Route path="/recognition" element={<RecognitionPage />} />
            <Route path="/register-face" element={<RegisterFacePage />} />
            <Route path="/students" element={<StudentsPage />} />
            <Route path="/logs" element={<LogsReportsPage />} />
            <Route path="/academic" element={<AcademicPage />} />
          </Route>
          <Route path="*" element={<RoleHomeRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
