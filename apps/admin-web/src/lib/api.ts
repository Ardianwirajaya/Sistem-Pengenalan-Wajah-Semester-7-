import type {
  AiHealthStatus,
  AttendanceReport,
  AttendanceSession,
  AuthUser,
  ClassSchedule,
  ConfirmationItem,
  Course,
  DashboardSummary,
  Kelas,
  LoginResponse,
  PaginatedResponse,
  RecognitionSession,
  ServiceStatus,
  Student,
  StudentFace,
  StudentPortalResponse,
} from '../types/api';

const TOKEN_STORAGE_KEY = 'face_app_auth_token';
const USER_STORAGE_KEY = 'face_app_auth_user';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api'
).replace(/\/+$/, '');

export const BACKEND_HEALTH_URL = (
  import.meta.env.VITE_BACKEND_HEALTH_URL ||
  API_BASE_URL.replace(/\/api$/, '/up')
).replace(/\/+$/, '');

export const AI_SERVICE_URL = (
  import.meta.env.VITE_AI_SERVICE_URL || 'http://127.0.0.1:8001'
).replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  errors?: Record<string, string[]>;

  constructor(message: string, status: number, errors?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredAuth(token: string, user: AuthUser): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
}

export function getStoredUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function clearStoredAuth(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
}

let unauthorizedHandler: (() => void) | null = null;
export function onUnauthorized(handler: () => void): void {
  unauthorizedHandler = handler;
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== '') {
      search.set(key, String(val));
    }
  });
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

async function request<T>(path: string, options: RequestInit = {}, auth = true): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');

  const isFormData = options.body instanceof FormData;
  if (!isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      `Tidak dapat terhubung ke server backend (${API_BASE_URL}). Pastikan Laravel server sudah berjalan.`,
      0
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null;

  if (!response.ok) {
    if (response.status === 401 && auth && unauthorizedHandler) {
      unauthorizedHandler();
    }

    let message =
      (data && typeof data.message === 'string' && data.message) ||
      `Terjadi kesalahan server (HTTP ${response.status})`;

    if (data && data.errors && typeof data.errors === 'object') {
      const firstKey = Object.keys(data.errors)[0];
      if (firstKey && Array.isArray(data.errors[firstKey]) && data.errors[firstKey][0]) {
        message = data.errors[firstKey][0];
      }
    }

    throw new ApiError(message, response.status, data?.errors);
  }

  return data as T;
}

export const api = {
  // AI Engine Health
  async getAiHealth(): Promise<AiHealthStatus> {
    try {
      const res = await fetch(`${AI_SERVICE_URL}/health`, { method: 'GET' });
      if (!res.ok) {
        return {
          online: false,
          model: 'YOLO11 + ArcFace',
          loadedIdentities: 0,
          totalEmbeddings: 0,
        };
      }
      const data = await res.json();
      return {
        online: data.status === 'online' || data.status === 'ok',
        model: data.model || 'YOLO11 + ArcFace',
        loadedIdentities: Number(data.loaded_identities ?? 0),
        totalEmbeddings: Number(data.total_embeddings ?? 0),
      };
    } catch {
      return {
        online: false,
        model: 'YOLO11 + ArcFace',
        loadedIdentities: 0,
        totalEmbeddings: 0,
      };
    }
  },

  // Health Check
  async checkConnections(): Promise<ServiceStatus> {
    const started = performance.now();
    let backendOk = false;
    let backendLatencyMs: number | null = null;
    let backendMessage = 'Server backend tidak merespons';

    try {
      const res = await fetch(BACKEND_HEALTH_URL, { method: 'GET' });
      backendLatencyMs = Math.round(performance.now() - started);
      if (res.ok) {
        backendOk = true;
        backendMessage = 'Laravel API aktif & siap menerima request';
      } else {
        backendMessage = `Backend merespons HTTP ${res.status}`;
      }
    } catch {
      // Fallback ke endpoint /api/user jika /up terkena CORS saat akses cross-origin
      try {
        const apiStarted = performance.now();
        const token = getStoredToken();
        const apiRes = await fetch(`${API_BASE_URL}/user`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
        backendLatencyMs = Math.round(performance.now() - apiStarted);
        if (apiRes.ok || apiRes.status === 401) {
          backendOk = true;
          backendMessage = 'Laravel API aktif & siap menerima request';
        } else {
          backendMessage = `Backend merespons HTTP ${apiRes.status}`;
        }
      } catch {
        backendMessage = `Gagal terhubung ke ${API_BASE_URL}`;
      }
    }

    let aiMode: ServiceStatus['aiMode'] = 'offline';
    let aiMessage = 'AI Service belum aktif';

    if (AI_SERVICE_URL) {
      try {
        const aiRes = await fetch(`${AI_SERVICE_URL}/health`, { method: 'GET' });
        if (aiRes.ok) {
          aiMode = 'external';
          aiMessage = `AI Service eksternal aktif (${AI_SERVICE_URL})`;
        } else {
          aiMode = backendOk ? 'mock-laravel' : 'offline';
          aiMessage = backendOk
            ? 'AI eksternal tidak merespons; fallback ke MockAiService Laravel (mock-v1)'
            : 'AI Service eksternal & backend tidak aktif';
        }
      } catch {
        aiMode = backendOk ? 'mock-laravel' : 'offline';
        aiMessage = backendOk
          ? 'AI Service terintegrasi via Backend MockAiService (mock-v1)'
          : 'Backend & AI Service tidak dapat dihubungi';
      }
    } else if (backendOk) {
      aiMode = 'mock-laravel';
      aiMessage = 'Terintegrasi via Backend MockAiService (mock-v1) — folder ai-service belum terpisah';
    }

    return { backendOk, backendLatencyMs, backendMessage, aiMode, aiMessage };
  },

  // Auth
  login(identifier: string, password: string): Promise<LoginResponse> {
    return request<LoginResponse>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ login: identifier, password }),
      },
      false
    );
  },

  me(): Promise<AuthUser> {
    return request<AuthUser>('/user');
  },

  logout(): Promise<{ message: string }> {
    return request<{ message: string }>('/auth/logout', { method: 'POST' });
  },

  getUsers(search?: string): Promise<AuthUser[]> {
    return request<AuthUser[]>(`/users${buildQuery({ search })}`);
  },

  registerUser(payload: {
    name: string;
    email: string;
    password: string;
    password_confirmation: string;
    role: 'admin' | 'dosen';
    is_active?: boolean;
  }): Promise<{ message: string; user: AuthUser }> {
    return request<{ message: string; user: AuthUser }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getUser(id: number): Promise<AuthUser> {
    return request<AuthUser>(`/users/${id}`);
  },

  updateUser(
    id: number,
    payload: Partial<{
      name: string;
      email: string;
      role: 'admin' | 'dosen';
      is_active: boolean;
      password: string;
      password_confirmation: string;
    }>
  ): Promise<{ message: string; user: AuthUser }> {
    return request<{ message: string; user: AuthUser }>(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteUser(id: number): Promise<{ message: string }> {
    return request<{ message: string }>(`/users/${id}`, { method: 'DELETE' });
  },
  
  // Student Self-Service Portal
  getStudentMyAttendance(): Promise<StudentPortalResponse> {
    return request<StudentPortalResponse>('/student/me/attendance');
  },

  uploadMyFace(photo: File, isPrimary = true): Promise<StudentFace> {
    const formData = new FormData();
    formData.append('photo', photo);
    formData.append('is_primary', isPrimary ? '1' : '0');

    return request<StudentFace>('/student/me/faces', {
      method: 'POST',
      body: formData,
    });
  },

  changeStudentPassword(payload: {
    current_password: string;
    new_password: string;
    new_password_confirmation: string;
  }): Promise<{ message: string }> {
    return request<{ message: string }>('/student/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Students
  getStudents(params: {
    search?: string;
    is_active?: string | boolean;
    per_page?: number;
    page?: number;
  } = {}): Promise<PaginatedResponse<Student>> {
    return request<PaginatedResponse<Student>>(`/students${buildQuery(params)}`);
  },

  getStudent(id: number): Promise<Student> {
    return request<Student>(`/students/${id}`);
  },

  createStudent(payload: {
    nim: string;
    name: string;
    email?: string | null;
    program_study: string;
    is_active?: boolean;
  }): Promise<Student> {
    return request<Student>('/students', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateStudent(
    id: number,
    payload: Partial<{
      nim: string;
      name: string;
      email: string | null;
      program_study: string;
      is_active: boolean;
    }>
  ): Promise<Student> {
    return request<Student>(`/students/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteStudent(id: number): Promise<{ message: string }> {
    return request<{ message: string }>(`/students/${id}`, {
      method: 'DELETE',
    });
  },

  // Student Faces
  getStudentFaces(studentId: number): Promise<StudentFace[]> {
    return request<StudentFace[]>(`/students/${studentId}/faces`);
  },

  uploadStudentFace(studentId: number, photo: File, isPrimary = false): Promise<StudentFace> {
    const formData = new FormData();
    formData.append('photo', photo);
    formData.append('is_primary', isPrimary ? '1' : '0');

    return request<StudentFace>(`/students/${studentId}/faces`, {
      method: 'POST',
      body: formData,
    });
  },

  refreshFaceUrl(faceId: number): Promise<{ url: string; expires_in_seconds: number }> {
    return request<{ url: string; expires_in_seconds: number }>(`/student-faces/${faceId}/url`);
  },

  deleteStudentFace(faceId: number): Promise<{ message: string }> {
    return request<{ message: string }>(`/student-faces/${faceId}`, {
      method: 'DELETE',
    });
  },

  // Academic: Courses, Classes, Schedules
  getCourses(search?: string): Promise<Course[]> {
    return request<Course[]>(`/courses${buildQuery({ search })}`);
  },

  createCourse(payload: {
    code: string;
    name: string;
    sks: number;
    is_active?: boolean;
  }): Promise<Course> {
    return request<Course>('/courses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateCourse(
    id: number,
    payload: Partial<{
      code: string;
      name: string;
      sks: number;
      is_active: boolean;
    }>
  ): Promise<Course> {
    return request<Course>(`/courses/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteCourse(id: number): Promise<{ message: string }> {
    return request<{ message: string }>(`/courses/${id}`, { method: 'DELETE' });
  },

  getClasses(params: { course_id?: number; academic_year?: string } = {}): Promise<Kelas[]> {
    return request<Kelas[]>(`/classes${buildQuery(params)}`);
  },

  createClass(payload: {
    course_id: number;
    name: string;
    semester: number;
    academic_year: string;
    is_active?: boolean;
  }): Promise<Kelas> {
    return request<Kelas>('/classes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateClass(
    id: number,
    payload: Partial<{
      course_id: number;
      name: string;
      semester: number;
      academic_year: string;
      is_active: boolean;
    }>
  ): Promise<Kelas> {
    return request<Kelas>(`/classes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteClass(id: number): Promise<{ message: string }> {
    return request<{ message: string }>(`/classes/${id}`, { method: 'DELETE' });
  },

  getClassSchedules(params: { class_id?: number; day?: string } = {}): Promise<ClassSchedule[]> {
    return request<ClassSchedule[]>(`/class-schedules${buildQuery(params)}`);
  },

  createClassSchedule(payload: {
    class_id: number;
    day: string;
    start_time: string;
    end_time: string;
    room?: string | null;
  }): Promise<ClassSchedule> {
    return request<ClassSchedule>('/class-schedules', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateClassSchedule(
    id: number,
    payload: Partial<{
      class_id: number;
      day: string;
      start_time: string;
      end_time: string;
      room: string | null;
    }>
  ): Promise<ClassSchedule> {
    return request<ClassSchedule>(`/class-schedules/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteClassSchedule(id: number): Promise<{ message: string }> {
    return request<{ message: string }>(`/class-schedules/${id}`, { method: 'DELETE' });
  },

  // Attendance Sessions
  getAttendanceSessions(params: {
    class_schedule_id?: number;
    date?: string;
    status?: string;
    page?: number;
  } = {}): Promise<PaginatedResponse<AttendanceSession>> {
    return request<PaginatedResponse<AttendanceSession>>(
      `/attendance-sessions${buildQuery(params)}`
    );
  },

  createAttendanceSession(payload: {
    class_schedule_id: number;
    date: string;
    waktu_mulai?: string;
    batas_terlambat_menit?: number;
    waktu_selesai?: string;
  }): Promise<AttendanceSession> {
    return request<AttendanceSession>('/attendance-sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getAttendanceSession(id: number): Promise<AttendanceSession> {
    return request<AttendanceSession>(`/attendance-sessions/${id}`);
  },

  updateAttendanceSessionStatus(
    id: number,
    status: 'scheduled' | 'active' | 'open' | 'closed' | 'cancelled'
  ): Promise<AttendanceSession> {
    return request<AttendanceSession>(`/attendance-sessions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  closeAttendanceSession(id: number): Promise<{
    message: string;
    session: AttendanceSession;
    summary: { hadir: number; terlambat: number; alpha: number; excused: number };
  }> {
    return request(`/attendance-sessions/${id}/close`, {
      method: 'POST',
    });
  },

  // Recognitions
  submitRecognition(
    attendanceSessionId: number,
    photo: File,
    options: {
      record?: boolean;
      auto_record?: boolean;
      student_id?: number;
      liveness_verified?: boolean;
    } = {}
  ): Promise<RecognitionSession> {
    const formData = new FormData();
    formData.append('attendance_session_id', String(attendanceSessionId));
    formData.append('photo', photo);
    if (options.record !== undefined) {
      formData.append('record', options.record ? '1' : '0');
    }
    if (options.auto_record !== undefined) {
      formData.append('auto_record', options.auto_record ? '1' : '0');
    }
    if (options.student_id !== undefined) {
      formData.append('student_id', String(options.student_id));
    }
    if (options.liveness_verified !== undefined) {
      formData.append('liveness_verified', options.liveness_verified ? '1' : '0');
    }

    return request<RecognitionSession>('/recognitions', {
      method: 'POST',
      body: formData,
    });
  },

  getRecognition(id: number): Promise<RecognitionSession> {
    return request<RecognitionSession>(`/recognitions/${id}`);
  },

  confirmRecognition(
    recognitionId: number,
    confirmations: ConfirmationItem[]
  ): Promise<{ message: string; attendance_records: unknown[] }> {
    return request<{ message: string; attendance_records: unknown[] }>(
      `/recognitions/${recognitionId}/confirm`,
      {
        method: 'POST',
        body: JSON.stringify({ confirmations }),
      }
    );
  },

  // Reports & Analytics
  getAttendanceReport(params: {
    class_schedule_id?: number;
    class_id?: number;
    from?: string;
    to?: string;
  }): Promise<AttendanceReport> {
    return request<AttendanceReport>(`/reports/attendance${buildQuery(params)}`);
  },

  getDashboardSummary(
    params: {
      course_id?: number;
      class_id?: number;
      class_schedule_id?: number;
      from?: string;
      to?: string;
    } = {}
  ): Promise<DashboardSummary> {
    return request<DashboardSummary>(`/reports/summary${buildQuery(params)}`);
  },

  async exportAttendanceCsv(params: {
    course_id?: number;
    class_id?: number;
    class_schedule_id?: number;
    attendance_session_id?: number;
    from?: string;
    to?: string;
  } = {}): Promise<void> {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE_URL}/reports/export${buildQuery(params)}`, {
      method: 'GET',
      headers: {
        Accept: 'text/csv',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!res.ok) {
      throw new ApiError(`Gagal mengekspor laporan (HTTP ${res.status})`, res.status);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap-presensi-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },
};
