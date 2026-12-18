import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { mockApi } from './mock';

export interface PhotoAsset {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  file?: File;
}

/**
 * Set `true` untuk menguji seluruh alur UI di HP tanpa backend Laravel aktif.
 * Ubah ke `false` saat siap terhubung ke server Laravel REST API.
 */
export const USE_MOCK_API = false;

const STORAGE_KEYS = {
  baseUrl: 'spw_api_base_url',
  apiKey: 'spw_api_bearer_token',
  aiServiceUrl: 'spw_ai_service_url',
} as const;

const FALLBACK_BASE_URL = 'http://localhost:8000/api';

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed || FALLBACK_BASE_URL;
}

export function deriveDefaultAiUrl(apiBaseUrl: string): string {
  const envUrl = process.env.EXPO_PUBLIC_AI_URL?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');
  const clean = normalizeBaseUrl(apiBaseUrl);
  if (/:\d+\/api$/.test(clean)) {
    return clean.replace(/:\d+\/api$/, ':8001');
  }
  if (/\/api$/.test(clean)) {
    return `${clean.replace(/\/api$/, '')}:8001`;
  }
  return 'http://localhost:8001';
}

export const DEFAULT_BASE_URL = normalizeBaseUrl(
  process.env.EXPO_PUBLIC_API_URL || FALLBACK_BASE_URL,
);

export const BASE_URL_PRESETS = [
  { label: 'Localhost / USB (adb reverse)', url: 'http://localhost:8000/api' },
  { label: 'Android Emulator', url: 'http://10.0.2.2:8000/api' },
] as const;

export const AI_URL_PRESETS = [
  { label: 'Localhost AI (:8001)', url: 'http://localhost:8001' },
  { label: 'Android Emulator AI (:8001)', url: 'http://10.0.2.2:8001' },
] as const;

export interface User {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'dosen' | 'mahasiswa' | string;
  is_active?: boolean;
  student?: Student | null;
}

export interface Course {
  id: number;
  code: string;
  name: string;
  sks: number;
  is_active: boolean;
}

export interface Kelas {
  id: number;
  course_id: number;
  name: string;
  semester: number;
  academic_year: string;
  is_active: boolean;
  course?: Course;
  schedules?: ClassSchedule[];
  students?: Student[];
}

export interface ClassSchedule {
  id: number;
  class_id: number;
  day: string;
  start_time: string;
  end_time: string;
  room: string | null;
  kelas?: Kelas;
}

export interface StudentFace {
  id: number;
  student_id: number;
  object_key: string;
  embedding: string | null;
  model_version: string | null;
  is_primary: boolean;
  url?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Student {
  id: number;
  user_id?: number | null;
  nim: string;
  name: string;
  email: string | null;
  program_study: string;
  is_active: boolean;
  faces?: StudentFace[];
  created_at?: string;
  updated_at?: string;
}

export type AttendanceStatus =
  | 'present'
  | 'late'
  | 'absent'
  | 'excused'
  | 'unknown'
  | 'Hadir'
  | 'Terlambat'
  | 'Alpha'
  | 'Izin';

export type SessionStatus = 'scheduled' | 'active' | 'open' | 'closed' | 'cancelled';

export function normalizeAttendanceStatus(
  status: string,
): 'Hadir' | 'Terlambat' | 'Alpha' | 'Izin' | 'Unknown' {
  switch (status) {
    case 'present':
    case 'Hadir':
      return 'Hadir';
    case 'late':
    case 'Terlambat':
      return 'Terlambat';
    case 'absent':
    case 'Alpha':
      return 'Alpha';
    case 'excused':
    case 'Izin':
      return 'Izin';
    default:
      return 'Unknown';
  }
}

export function isSessionOpenStatus(status?: string | null): boolean {
  return status === 'open' || status === 'active';
}

export interface LivenessMetrics {
  ear: number;
  blink_detected: boolean;
  yaw: number;
  pitch: number;
  laplacian_var?: number;
  glare_ratio?: number;
  is_live_frame: boolean;
}

export interface RecognitionResult {
  id: number;
  recognition_session_id: number;
  bbox: number[] | null;
  candidate_student_id: number | null;
  similarity_score: number | null;
  status: 'matched' | 'unknown' | string;
  quality_flag?: 'clear' | 'blur' | 'occluded' | 'low_resolution' | string;
  quality_note?: string | null;
  reviewed_by?: number | null;
  reviewed_at?: string | null;
  candidate_student?: Student | null;
}

export interface RecognitionSession {
  id: number;
  preview?: boolean;
  attendance_session_id: number;
  image_object_key?: string;
  status: 'queued' | 'processing' | 'completed' | 'failed' | string;
  model_version: string | null;
  processing_time_ms: number | null;
  error_message?: string | null;
  created_at?: string;
  liveness?: LivenessMetrics | null;
  results?: RecognitionResult[];
  attendance_records?: AttendanceDetail[];
}

export interface AttendanceDetail {
  id: number;
  attendance_session_id: number;
  student_id: number;
  status: AttendanceStatus;
  recognition_result_id: number | null;
  confirmed_by: number | null;
  confirmed_at: string | null;
  student?: Student;
}

export interface AttendanceSession {
  id: number;
  class_schedule_id: number;
  date: string;
  waktu_mulai?: string | null;
  batas_terlambat_menit?: number;
  waktu_selesai?: string | null;
  opened_by: number | User | null;
  status: SessionStatus;
  closed_at?: string | null;
  schedule?: ClassSchedule;
  opened_by_user?: User;
  openedBy?: User;
  details?: AttendanceDetail[];
  recognition_sessions?: RecognitionSession[];
  created_at?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface ConfirmationItem {
  recognition_result_id: number;
  student_id: number | null;
  status: AttendanceStatus;
}

export interface AttendanceReportStudent {
  student_id: number;
  nim: string | null;
  name: string | null;
  present: number;
  late?: number;
  absent: number;
  excused: number;
  unknown: number;
}

export interface AttendanceReport {
  total_sessions: number;
  from: string | null;
  to: string | null;
  students: AttendanceReportStudent[];
}

export interface DashboardSummary {
  total_students: number;
  total_sessions: number;
  average_attendance_rate: number;
  status_breakdown: {
    hadir: number;
    terlambat: number;
    alpha: number;
    excused: number;
  };
  session_trend: Array<{
    session_id: number;
    date: string | null;
    status: string;
    course_name: string | null;
    class_name: string | null;
    hadir: number;
    terlambat: number;
    alpha: number;
    excused: number;
    total: number;
    attendance_rate: number;
  }>;
  low_attendance_students: Array<{
    student_id: number;
    nim: string | null;
    name: string | null;
    program_study: string | null;
    hadir: number;
    terlambat: number;
    alpha: number;
    excused: number;
    total_records: number;
    attended: number;
    attendance_rate: number;
  }>;
}

export interface AiHealthStatus {
  online: boolean;
  model: string;
  loadedIdentities: number;
  totalEmbeddings: number;
}

export interface StudentPortalAttendanceItem {
  id: number;
  attendance_session_id: number;
  status: AttendanceStatus;
  confirmed_at: string | null;
  session_date: string | null;
  course_code: string | null;
  course_name: string | null;
  class_name: string | null;
  day: string | null;
  start_time: string | null;
  end_time: string | null;
  room: string | null;
}

export interface StudentPortalResponse {
  student: Student;
  face_registered: boolean;
  faces_count: number;
  faces: StudentFace[];
  attendances: StudentPortalAttendanceItem[];
}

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

let currentBaseUrl = DEFAULT_BASE_URL;
let currentAiServiceUrl = deriveDefaultAiUrl(DEFAULT_BASE_URL);
let currentApiKey = '';
let onUnauthorizedHandler: (() => void) | null = null;

export function getApiConfig(): { baseUrl: string; aiServiceUrl: string; apiKey: string } {
  return { baseUrl: currentBaseUrl, aiServiceUrl: currentAiServiceUrl, apiKey: currentApiKey };
}

export function setOnUnauthorized(handler: (() => void) | null): void {
  onUnauthorizedHandler = handler;
}

export async function loadStoredAuthConfig(): Promise<{
  baseUrl: string;
  aiServiceUrl: string;
  apiKey: string;
}> {
  const [storedUrl, storedAiUrl, storedKey] = await Promise.all([
    AsyncStorage.getItem(STORAGE_KEYS.baseUrl),
    AsyncStorage.getItem(STORAGE_KEYS.aiServiceUrl),
    AsyncStorage.getItem(STORAGE_KEYS.apiKey),
  ]);
  currentBaseUrl = storedUrl ? normalizeBaseUrl(storedUrl) : DEFAULT_BASE_URL;
  currentAiServiceUrl = storedAiUrl?.trim()
    ? storedAiUrl.trim().replace(/\/+$/, '')
    : deriveDefaultAiUrl(currentBaseUrl);
  currentApiKey = storedKey?.trim() ?? '';
  return { baseUrl: currentBaseUrl, aiServiceUrl: currentAiServiceUrl, apiKey: currentApiKey };
}

export async function saveBaseUrl(url: string): Promise<string> {
  const normalized = normalizeBaseUrl(url);
  currentBaseUrl = normalized;
  await AsyncStorage.setItem(STORAGE_KEYS.baseUrl, normalized);
  return normalized;
}

export async function saveAiServiceUrl(url: string): Promise<string> {
  const normalized = url.trim().replace(/\/+$/, '') || deriveDefaultAiUrl(currentBaseUrl);
  currentAiServiceUrl = normalized;
  await AsyncStorage.setItem(STORAGE_KEYS.aiServiceUrl, normalized);
  return normalized;
}

export async function saveApiKey(token: string): Promise<string> {
  const clean = token.replace(/^Bearer\s+/i, '').trim();
  currentApiKey = clean;
  if (clean) {
    await AsyncStorage.setItem(STORAGE_KEYS.apiKey, clean);
  } else {
    await AsyncStorage.removeItem(STORAGE_KEYS.apiKey);
  }
  return clean;
}

export async function clearApiKey(): Promise<void> {
  currentApiKey = '';
  await AsyncStorage.removeItem(STORAGE_KEYS.apiKey);
}

function buildQuery(params?: Record<string, string | number | boolean | undefined | null>): string {
  if (!params) return '';
  const pairs = Object.entries(params)
    .filter(([, val]) => val !== undefined && val !== null && val !== '')
    .map(([key, val]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`);
  return pairs.length ? `?${pairs.join('&')}` : '';
}

function extractErrorMessage(payload: unknown, status: number): { message: string; errors?: Record<string, string[]> } {
  if (payload && typeof payload === 'object') {
    const record = payload as { message?: string; errors?: Record<string, string[]> };
    if (record.errors) {
      const firstFieldErrors = Object.values(record.errors).flat();
      if (firstFieldErrors.length > 0) {
        return { message: firstFieldErrors[0], errors: record.errors };
      }
    }
    if (typeof record.message === 'string' && record.message.trim()) {
      return { message: record.message, errors: record.errors };
    }
  }
  return { message: `Request gagal (HTTP ${status})` };
}

function sendFormDataWithXhr(
  url: string,
  method: string,
  headers: Record<string, string>,
  formData: FormData,
  timeoutMs: number,
): Promise<{ status: number; ok: boolean; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.timeout = timeoutMs;

    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === 'content-type') continue;
      xhr.setRequestHeader(key, value);
    }

    xhr.onload = () => {
      resolve({
        status: xhr.status,
        ok: xhr.status >= 200 && xhr.status < 300,
        text: xhr.responseText ?? '',
      });
    };

    xhr.onerror = () => {
      reject(new Error('Network request failed'));
    };

    xhr.ontimeout = () => {
      const timeoutErr = new Error('Request timed out');
      timeoutErr.name = 'AbortError';
      reject(timeoutErr);
    };

    xhr.send(formData);
  });
}

async function request<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    formData?: FormData;
    skipUnauthorizedCallback?: boolean;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const {
    method = 'GET',
    body,
    formData,
    skipUnauthorizedCallback = false,
    timeoutMs = formData ? 60000 : 15000,
  } = options;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (currentApiKey) {
    headers.Authorization = `Bearer ${currentApiKey}`;
  }

  let fetchBody: BodyInit | undefined;
  if (formData) {
    fetchBody = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    fetchBody = JSON.stringify(body);
  }

  let status = 0;
  let ok = false;
  let text = '';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (formData && Platform.OS !== 'web') {
      const xhrRes = await sendFormDataWithXhr(
        `${currentBaseUrl}${path}`,
        method,
        headers,
        formData,
        timeoutMs,
      );
      status = xhrRes.status;
      ok = xhrRes.ok;
      text = xhrRes.text;
    } else {
      const response = await fetch(`${currentBaseUrl}${path}`, {
        method,
        headers,
        body: fetchBody,
        signal: controller.signal,
      });
      status = response.status;
      ok = response.ok;
      text = await response.text();
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError(
        `Koneksi timeout (${Math.round(timeoutMs / 1000)} dtk). Server (${currentBaseUrl}) tidak merespons.`,
        408,
      );
    }
    const detail = err instanceof Error ? err.message : 'Network error';
    throw new ApiError(
      `Tidak dapat terhubung ke server (${currentBaseUrl}). Pastikan backend aktif dan URL benar. [${detail}]`,
      0,
    );
  } finally {
    clearTimeout(timer);
  }

  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { message: text };
    }
  }

  if (!ok) {
    if (status === 401 && !skipUnauthorizedCallback && onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
    const { message, errors } = extractErrorMessage(parsed, status);
    throw new ApiError(message, status, errors);
  }

  return parsed as T;
}

export async function appendPhotoToFormData(
  formData: FormData,
  fieldName: string,
  asset: PhotoAsset,
): Promise<void> {
  const rawName = asset.fileName || asset.uri.split('/').pop() || 'photo.jpg';
  const hasValidExt = /\.(jpe?g|png)$/i.test(rawName);
  const filename = hasValidExt ? rawName : `${rawName}.jpg`;
  const mimeType =
    asset.mimeType === 'image/png' || filename.toLowerCase().endsWith('.png')
      ? 'image/png'
      : 'image/jpeg';

  if (Platform.OS === 'web') {
    if (asset.file) {
      formData.append(fieldName, asset.file, filename);
      return;
    }
    const res = await fetch(asset.uri);
    const blob = await res.blob();
    formData.append(fieldName, blob, filename);
    return;
  }

  const normalizedUri =
    asset.uri.startsWith('file://') || asset.uri.startsWith('content://')
      ? asset.uri
      : `file://${asset.uri}`;

  formData.append(fieldName, {
    uri: normalizedUri,
    name: filename,
    type: mimeType,
  } as unknown as Blob);
}

// --- AI Engine Health ---
export async function getAiHealth(overrideUrl?: string): Promise<AiHealthStatus> {
  const target = (overrideUrl ?? currentAiServiceUrl).trim().replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${target}/health`, { method: 'GET', signal: controller.signal });
    if (!res.ok) {
      return {
        online: false,
        model: 'YOLO11 + ArcFace',
        loadedIdentities: 0,
        totalEmbeddings: 0,
      };
    }
    const data = (await res.json()) as {
      status?: string;
      model?: string;
      loaded_identities?: number;
      total_embeddings?: number;
    };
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
  } finally {
    clearTimeout(timer);
  }
}

// --- Auth ---
export async function login(identifier: string, password: string): Promise<{ token: string; user: User }> {
  const res = USE_MOCK_API
    ? await mockApi.login(identifier, password)
    : await request<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: { login: identifier, password },
        skipUnauthorizedCallback: true,
      });
  await saveApiKey(res.token);
  return res;
}

export function getUser(): Promise<User> {
  if (USE_MOCK_API) return mockApi.getUser();
  return request<User>('/user');
}

export async function logout(): Promise<void> {
  try {
    if (USE_MOCK_API) {
      await mockApi.logout();
    } else if (currentApiKey) {
      await request('/auth/logout', { method: 'POST', skipUnauthorizedCallback: true });
    }
  } finally {
    await clearApiKey();
  }
}

// --- User Management (Admin Only) ---
export function getUsers(search?: string): Promise<User[]> {
  return request<User[]>(`/users${buildQuery({ search })}`);
}

export function registerUser(payload: {
  name: string;
  email: string;
  password: string;
  password_confirmation: string;
  role: 'admin' | 'dosen';
  is_active?: boolean;
}): Promise<{ message: string; user: User }> {
  return request<{ message: string; user: User }>('/auth/register', {
    method: 'POST',
    body: payload,
  });
}

export function getUserById(id: number): Promise<User> {
  return request<User>(`/users/${id}`);
}

export function updateUser(
  id: number,
  payload: Partial<{
    name: string;
    email: string;
    role: 'admin' | 'dosen';
    is_active: boolean;
    password: string;
    password_confirmation: string;
  }>,
): Promise<{ message: string; user: User }> {
  return request<{ message: string; user: User }>(`/users/${id}`, {
    method: 'PUT',
    body: payload,
  });
}

export function deleteUser(id: number): Promise<{ message: string }> {
  return request<{ message: string }>(`/users/${id}`, {
    method: 'DELETE',
  });
}

// --- Student Self-Service Portal ---
export function getStudentMyAttendance(): Promise<StudentPortalResponse> {
  return request<StudentPortalResponse>('/student/me/attendance');
}

export async function uploadMyFace(asset: PhotoAsset, isPrimary = true): Promise<StudentFace> {
  const formData = new FormData();
  await appendPhotoToFormData(formData, 'photo', asset);
  formData.append('is_primary', isPrimary ? '1' : '0');

  return request<StudentFace>('/student/me/faces', {
    method: 'POST',
    formData,
  });
}

export function changeStudentPassword(payload: {
  current_password: string;
  new_password: string;
  new_password_confirmation: string;
}): Promise<{ message: string }> {
  return request<{ message: string }>('/student/change-password', {
    method: 'POST',
    body: payload,
  });
}

// --- Academic & Schedules CRUD ---
export function getCourses(params?: { search?: string }): Promise<Course[]> {
  return request<Course[]>(`/courses${buildQuery(params)}`);
}

export function createCourse(payload: {
  code: string;
  name: string;
  sks: number;
  is_active?: boolean;
}): Promise<Course> {
  return request<Course>('/courses', { method: 'POST', body: payload });
}

export function updateCourse(
  id: number,
  payload: Partial<{
    code: string;
    name: string;
    sks: number;
    is_active: boolean;
  }>,
): Promise<Course> {
  return request<Course>(`/courses/${id}`, { method: 'PUT', body: payload });
}

export function deleteCourse(id: number): Promise<{ message: string }> {
  return request<{ message: string }>(`/courses/${id}`, { method: 'DELETE' });
}

export function getClasses(params?: { course_id?: number; academic_year?: string }): Promise<Kelas[]> {
  if (USE_MOCK_API) return mockApi.getClasses(params);
  return request<Kelas[]>(`/classes${buildQuery(params)}`);
}

export function createClass(payload: {
  course_id: number;
  name: string;
  semester: number;
  academic_year: string;
  is_active?: boolean;
}): Promise<Kelas> {
  return request<Kelas>('/classes', { method: 'POST', body: payload });
}

export function updateClass(
  id: number,
  payload: Partial<{
    course_id: number;
    name: string;
    semester: number;
    academic_year: string;
    is_active: boolean;
  }>,
): Promise<Kelas> {
  return request<Kelas>(`/classes/${id}`, { method: 'PUT', body: payload });
}

export function deleteClass(id: number): Promise<{ message: string }> {
  return request<{ message: string }>(`/classes/${id}`, { method: 'DELETE' });
}

export function getSchedules(params?: { class_id?: number; day?: string }): Promise<ClassSchedule[]> {
  if (USE_MOCK_API) return mockApi.getSchedules(params);
  return request<ClassSchedule[]>(`/class-schedules${buildQuery(params)}`);
}

export function createSchedule(payload: {
  class_id: number;
  day: string;
  start_time: string;
  end_time: string;
  room?: string | null;
}): Promise<ClassSchedule> {
  return request<ClassSchedule>('/class-schedules', { method: 'POST', body: payload });
}

export function updateSchedule(
  id: number,
  payload: Partial<{
    class_id: number;
    day: string;
    start_time: string;
    end_time: string;
    room: string | null;
  }>,
): Promise<ClassSchedule> {
  return request<ClassSchedule>(`/class-schedules/${id}`, { method: 'PUT', body: payload });
}

export function deleteSchedule(id: number): Promise<{ message: string }> {
  return request<{ message: string }>(`/class-schedules/${id}`, { method: 'DELETE' });
}

// --- Attendance Sessions ---
export function getAttendanceSessions(params?: {
  class_schedule_id?: number;
  date?: string;
  status?: SessionStatus | string;
  page?: number;
}): Promise<PaginatedResponse<AttendanceSession>> {
  if (USE_MOCK_API) return mockApi.getAttendanceSessions(params as { class_schedule_id?: number; date?: string; status?: SessionStatus });
  return request<PaginatedResponse<AttendanceSession>>(`/attendance-sessions${buildQuery(params)}`);
}

export function createAttendanceSession(
  classScheduleId: number,
  date: string,
  options: {
    batas_terlambat_menit?: number;
    waktu_mulai?: string;
    waktu_selesai?: string;
  } = {},
): Promise<AttendanceSession> {
  if (USE_MOCK_API) {
    return mockApi.createAttendanceSession(
      classScheduleId,
      date,
      (msg, field) => new ApiError(msg, 422, { [field]: [msg] }),
    );
  }
  return request<AttendanceSession>('/attendance-sessions', {
    method: 'POST',
    body: {
      class_schedule_id: classScheduleId,
      date,
      ...options,
    },
  });
}

export function getAttendanceSession(id: number): Promise<AttendanceSession> {
  if (USE_MOCK_API) return mockApi.getAttendanceSession(id);
  return request<AttendanceSession>(`/attendance-sessions/${id}`);
}

export function updateAttendanceSessionStatus(id: number, status: SessionStatus): Promise<AttendanceSession> {
  if (USE_MOCK_API) return mockApi.updateAttendanceSessionStatus(id, status);
  return request<AttendanceSession>(`/attendance-sessions/${id}`, {
    method: 'PATCH',
    body: { status },
  });
}

export function closeAttendanceSession(id: number): Promise<{
  message: string;
  session: AttendanceSession;
  summary: { hadir: number; terlambat: number; alpha: number; excused: number };
}> {
  return request(`/attendance-sessions/${id}/close`, {
    method: 'POST',
  });
}

// --- Face Recognition ---
export async function uploadRecognitionPhoto(
  attendanceSessionId: number,
  asset: PhotoAsset,
  options: {
    record?: boolean;
    auto_record?: boolean;
    student_id?: number;
    liveness_verified?: boolean;
  } = {},
): Promise<RecognitionSession> {
  if (USE_MOCK_API) return mockApi.uploadRecognitionPhoto(attendanceSessionId, asset);
  const formData = new FormData();
  formData.append('attendance_session_id', String(attendanceSessionId));
  await appendPhotoToFormData(formData, 'photo', asset);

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
    formData,
  });
}

export function getRecognition(id: number): Promise<RecognitionSession> {
  if (USE_MOCK_API) return mockApi.getRecognition(id);
  return request<RecognitionSession>(`/recognitions/${id}`);
}

export async function pollRecognitionUntilDone(
  id: number,
  onProgress?: (session: RecognitionSession, attempt: number, maxAttempts: number) => void,
  maxAttempts = 30,
  intervalMs = 2000,
): Promise<RecognitionSession> {
  let latest = await getRecognition(id);
  onProgress?.(latest, 0, maxAttempts);

  let attempt = 0;
  while ((latest.status === 'queued' || latest.status === 'processing') && attempt < maxAttempts) {
    attempt += 1;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    latest = await getRecognition(id);
    onProgress?.(latest, attempt, maxAttempts);
  }

  if (latest.status === 'failed') {
    throw new ApiError(
      latest.error_message || 'Proses pengenalan wajah gagal di server AI.',
      500,
    );
  }

  if (latest.status === 'queued' || latest.status === 'processing') {
    throw new ApiError(
      'Waktu tunggu proses pengenalan wajah habis (timeout). Silakan tarik ke bawah untuk memuat ulang status sesi.',
      408,
    );
  }

  return latest;
}

export function confirmRecognition(
  id: number,
  confirmations: ConfirmationItem[],
): Promise<{ message: string; attendance_records: AttendanceDetail[] }> {
  if (USE_MOCK_API) return mockApi.confirmRecognition(id, confirmations);
  return request<{ message: string; attendance_records: AttendanceDetail[] }>(`/recognitions/${id}/confirm`, {
    method: 'POST',
    body: { confirmations },
  });
}

// --- Students & Face Registration ---
export function getStudents(params?: {
  search?: string;
  is_active?: boolean | string;
  per_page?: number;
  page?: number;
}): Promise<PaginatedResponse<Student>> {
  if (USE_MOCK_API) {
    const activeBool =
      params?.is_active === 'true'
        ? true
        : params?.is_active === 'false'
          ? false
          : typeof params?.is_active === 'boolean'
            ? params.is_active
            : undefined;
    return mockApi.getStudents({ search: params?.search, is_active: activeBool });
  }
  return request<PaginatedResponse<Student>>(`/students${buildQuery(params)}`);
}

export function getStudent(id: number): Promise<Student> {
  if (USE_MOCK_API) return mockApi.getStudent(id);
  return request<Student>(`/students/${id}`);
}

export function createStudent(data: {
  nim: string;
  name: string;
  email?: string | null;
  program_study: string;
  is_active?: boolean;
}): Promise<Student> {
  if (USE_MOCK_API) return mockApi.createStudent(data);
  return request<Student>('/students', { method: 'POST', body: data });
}

export function updateStudent(
  id: number,
  data: Partial<{
    nim: string;
    name: string;
    email: string | null;
    program_study: string;
    is_active: boolean;
  }>,
): Promise<Student> {
  if (USE_MOCK_API) return mockApi.updateStudent(id, data);
  return request<Student>(`/students/${id}`, { method: 'PATCH', body: data });
}

export function deleteStudent(id: number): Promise<{ message: string }> {
  return request<{ message: string }>(`/students/${id}`, { method: 'DELETE' });
}

export function getStudentFaces(studentId: number): Promise<StudentFace[]> {
  if (USE_MOCK_API) return mockApi.getStudentFaces(studentId);
  return request<StudentFace[]>(`/students/${studentId}/faces`);
}

export async function uploadStudentFace(
  studentId: number,
  asset: PhotoAsset,
  isPrimary: boolean,
): Promise<StudentFace> {
  if (USE_MOCK_API) return mockApi.uploadStudentFace(studentId, asset, isPrimary);
  const formData = new FormData();
  await appendPhotoToFormData(formData, 'photo', asset);
  formData.append('is_primary', isPrimary ? '1' : '0');

  return request<StudentFace>(`/students/${studentId}/faces`, {
    method: 'POST',
    formData,
  });
}

export function refreshStudentFaceUrl(faceId: number): Promise<{ url: string; expires_in_seconds: number }> {
  if (USE_MOCK_API) return mockApi.refreshStudentFaceUrl(faceId);
  return request<{ url: string; expires_in_seconds: number }>(`/student-faces/${faceId}/url`);
}

export function deleteStudentFace(faceId: number): Promise<{ message: string }> {
  if (USE_MOCK_API) return mockApi.deleteStudentFace(faceId);
  return request<{ message: string }>(`/student-faces/${faceId}`, { method: 'DELETE' });
}

// --- Reports & Analytics ---
export function getAttendanceReport(params: {
  class_schedule_id?: number;
  class_id?: number;
  from?: string;
  to?: string;
}): Promise<AttendanceReport> {
  if (USE_MOCK_API) return mockApi.getAttendanceReport(params);
  return request<AttendanceReport>(`/reports/attendance${buildQuery(params)}`);
}

export function getDashboardSummary(params?: {
  course_id?: number;
  class_id?: number;
  class_schedule_id?: number;
  from?: string;
  to?: string;
}): Promise<DashboardSummary> {
  return request<DashboardSummary>(`/reports/summary${buildQuery(params)}`);
}

export async function exportAttendanceCsv(params: {
  course_id?: number;
  class_id?: number;
  class_schedule_id?: number;
  attendance_session_id?: number;
  from?: string;
  to?: string;
} = {}): Promise<string> {
  const headers: Record<string, string> = {
    Accept: 'text/csv',
  };
  if (currentApiKey) {
    headers.Authorization = `Bearer ${currentApiKey}`;
  }

  let res: Response;
  try {
    res = await fetch(`${currentBaseUrl}/reports/export${buildQuery(params)}`, {
      method: 'GET',
      headers,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Network error';
    throw new ApiError(`Gagal mengekspor laporan (${detail})`, 0);
  }

  if (!res.ok) {
    throw new ApiError(`Gagal mengekspor laporan (HTTP ${res.status})`, res.status);
  }

  return res.text();
}
