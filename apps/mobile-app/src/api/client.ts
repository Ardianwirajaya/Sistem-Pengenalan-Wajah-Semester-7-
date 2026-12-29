import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { mockApi } from './mock';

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

export type UploadablePhotoAsset = {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  file?: File;
};

function isLoopbackHost(host: string): boolean {
  const lower = host.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower === '[::1]';
}

function extractHostFromUrl(rawUrl: string): string | null {
  const match = rawUrl.trim().match(/^https?:\/\/(\[[^\]]+\]|[^/:]+)/i);
  return match ? match[1] : null;
}

export function detectExpoLanHost(): string | null {
  const manifest2Host = (
    Constants as unknown as {
      manifest2?: { extra?: { expoClient?: { hostUri?: string } } };
    }
  ).manifest2?.extra?.expoClient?.hostUri;
  const rawHostUri = Constants.expoConfig?.hostUri || manifest2Host;
  if (!rawHostUri || typeof rawHostUri !== 'string') return null;

  const cleaned = rawHostUri.trim().replace(/^https?:\/\//i, '');
  const hostPart = cleaned.split('/')[0]?.split(':')[0]?.trim();
  if (!hostPart || isLoopbackHost(hostPart)) return null;
  // Skip Expo tunnel hosts (e.g. *.exp.direct) since LAN backend isn't reachable via Expo's tunnel
  if (hostPart.endsWith('.exp.direct') || hostPart.endsWith('.expo.dev')) return null;
  return hostPart;
}

function resolveDefaultBaseUrl(): string {
  const envUrl = (
    process.env.EXPO_PUBLIC_API_BASE_URL ||
    process.env.EXPO_PUBLIC_API_URL ||
    ''
  ).trim();

  if (envUrl) {
    const envHost = extractHostFromUrl(envUrl);
    if (Platform.OS === 'web' || (envHost && !isLoopbackHost(envHost))) {
      return envUrl.replace(/\/+$/, '');
    }
  }

  if (Platform.OS === 'web') {
    return 'http://127.0.0.1:8000/api';
  }

  const lanHost = detectExpoLanHost();
  if (lanHost) {
    return `http://${lanHost}:8000/api`;
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:8000/api';
  }

  return 'http://127.0.0.1:8000/api';
}

const FALLBACK_BASE_URL = resolveDefaultBaseUrl();

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed || FALLBACK_BASE_URL;
}

export function deriveDefaultAiUrl(apiBaseUrl: string): string {
  const envUrl = (
    process.env.EXPO_PUBLIC_AI_SERVICE_URL ||
    process.env.EXPO_PUBLIC_AI_URL ||
    ''
  ).trim();
  if (envUrl) {
    const envHost = extractHostFromUrl(envUrl);
    if (Platform.OS === 'web' || (envHost && !isLoopbackHost(envHost))) {
      return envUrl.replace(/\/+$/, '');
    }
  }

  const clean = normalizeBaseUrl(apiBaseUrl);
  if (/:\d+\/api$/.test(clean)) {
    return clean.replace(/:\d+\/api$/, ':8001');
  }
  if (/\/api$/.test(clean)) {
    return `${clean.replace(/\/api$/, '')}:8001`;
  }
  const host = extractHostFromUrl(clean);
  if (host) {
    return `http://${host}:8001`;
  }
  return 'http://127.0.0.1:8001';
}

export function deriveBackendHealthUrl(apiBaseUrl: string): string {
  const clean = normalizeBaseUrl(apiBaseUrl);
  const envHealth = process.env.EXPO_PUBLIC_BACKEND_HEALTH_URL?.trim();
  if (envHealth) {
    const envHost = extractHostFromUrl(envHealth);
    const baseHost = extractHostFromUrl(clean);
    if (Platform.OS === 'web' || (envHost && baseHost && envHost === baseHost)) {
      return envHealth.replace(/\/+$/, '');
    }
  }
  return clean.replace(/\/api$/, '/up');
}

export const DEFAULT_BASE_URL = FALLBACK_BASE_URL;

export type UrlPreset = { label: string; url: string };

export function getBaseUrlPresets(): UrlPreset[] {
  const presets: UrlPreset[] = [
    { label: 'Server Web (127.0.0.1)', url: 'http://127.0.0.1:8000/api' },
  ];
  const lanHost = detectExpoLanHost();
  if (lanHost) {
    presets.push({ label: `LAN Expo (${lanHost})`, url: `http://${lanHost}:8000/api` });
  }
  presets.push(
    { label: 'USB (adb reverse)', url: 'http://localhost:8000/api' },
    { label: 'Android Emulator', url: 'http://10.0.2.2:8000/api' },
  );
  return presets;
}

export function getAiUrlPresets(): UrlPreset[] {
  const presets: UrlPreset[] = [
    { label: 'Server Web AI (:8001)', url: 'http://127.0.0.1:8001' },
  ];
  const lanHost = detectExpoLanHost();
  if (lanHost) {
    presets.push({ label: `LAN Expo AI (${lanHost})`, url: `http://${lanHost}:8001` });
  }
  presets.push(
    { label: 'USB AI (:8001)', url: 'http://localhost:8001' },
    { label: 'Android Emulator AI', url: 'http://10.0.2.2:8001' },
  );
  return presets;
}

export const BASE_URL_PRESETS = getBaseUrlPresets();
export const AI_URL_PRESETS = getAiUrlPresets();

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

export interface ServiceStatus {
  backendOk: boolean;
  backendLatencyMs: number | null;
  backendMessage: string;
  aiMode: 'mock-laravel' | 'external' | 'offline';
  aiMessage: string;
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

export async function resetServerUrlsToDefault(): Promise<{
  baseUrl: string;
  aiServiceUrl: string;
}> {
  await Promise.all([
    AsyncStorage.removeItem(STORAGE_KEYS.baseUrl),
    AsyncStorage.removeItem(STORAGE_KEYS.aiServiceUrl),
  ]);
  currentBaseUrl = resolveDefaultBaseUrl();
  currentAiServiceUrl = deriveDefaultAiUrl(currentBaseUrl);
  return { baseUrl: currentBaseUrl, aiServiceUrl: currentAiServiceUrl };
}

export function rewriteMediaUrlForClient(url?: string): string | undefined {
  if (!url) return url;
  try {
    const targetHost = extractHostFromUrl(currentBaseUrl);
    if (!targetHost || isLoopbackHost(targetHost)) return url;
    const mediaHost = extractHostFromUrl(url);
    if (!mediaHost || !isLoopbackHost(mediaHost)) return url;
    return url.replace(
      /^(https?:\/\/)(\[[^\]]+\]|[^/:]+)/i,
      `$1${targetHost}`,
    );
  } catch {
    return url;
  }
}

function rewriteFaceUrls(face: StudentFace): StudentFace {
  return face.url ? { ...face, url: rewriteMediaUrlForClient(face.url) } : face;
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
  asset: UploadablePhotoAsset,
): Promise<void> {
  const rawName =
    asset.fileName ||
    (asset.uri.startsWith('data:') ? '' : asset.uri.split('/').pop()) ||
    `camera-${Date.now()}.jpg`;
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

// --- AI Engine & Connection Health ---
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

export async function checkConnections(
  overrideBaseUrl?: string,
  overrideAiUrl?: string,
): Promise<ServiceStatus> {
  const targetBase = normalizeBaseUrl(overrideBaseUrl ?? currentBaseUrl);
  const targetAi = (overrideAiUrl ?? deriveDefaultAiUrl(targetBase)).trim().replace(/\/+$/, '');
  const healthUrl = deriveBackendHealthUrl(targetBase);

  const started = Date.now();
  let backendOk = false;
  let backendLatencyMs: number | null = null;
  let backendMessage = 'Server backend tidak merespons';

  const fetchWithTimeout = async (url: string, init: RequestInit = {}, ms = 4000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    const res = await fetchWithTimeout(healthUrl, { method: 'GET' });
    backendLatencyMs = Math.max(1, Date.now() - started);
    if (res.ok) {
      backendOk = true;
      backendMessage = 'Laravel API aktif & siap menerima request';
    } else {
      backendMessage = `Backend merespons HTTP ${res.status}`;
    }
  } catch {
    try {
      const apiStarted = Date.now();
      const apiRes = await fetchWithTimeout(`${targetBase}/user`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(currentApiKey ? { Authorization: `Bearer ${currentApiKey}` } : {}),
        },
      });
      backendLatencyMs = Math.max(1, Date.now() - apiStarted);
      if (apiRes.ok || apiRes.status === 401) {
        backendOk = true;
        backendMessage = 'Laravel API aktif & siap menerima request';
      } else {
        backendMessage = `Backend merespons HTTP ${apiRes.status}`;
      }
    } catch {
      backendMessage = `Gagal terhubung ke ${targetBase}`;
    }
  }

  let aiMode: ServiceStatus['aiMode'] = 'offline';
  let aiMessage = 'AI Service belum aktif';

  if (targetAi) {
    try {
      const aiRes = await fetchWithTimeout(`${targetAi}/health`, { method: 'GET' });
      if (aiRes.ok) {
        aiMode = 'external';
        aiMessage = `AI Service eksternal aktif (${targetAi})`;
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
    aiMessage = 'Terintegrasi via Backend MockAiService (mock-v1)';
  }

  return { backendOk, backendLatencyMs, backendMessage, aiMode, aiMessage };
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

// --- Admin User Management ---
export function getUsers(search?: string): Promise<User[]> {
  return request<User[]>(`/users${buildQuery({ search })}`);
}

export function getUserById(id: number): Promise<User> {
  return request<User>(`/users/${id}`);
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
  return request<{ message: string }>(`/users/${id}`, { method: 'DELETE' });
}

// --- Student Self-Service Portal ---
export async function getStudentMyAttendance(): Promise<StudentPortalResponse> {
  const res = await request<StudentPortalResponse>('/student/me/attendance');
  return {
    ...res,
    faces: (res.faces ?? []).map(rewriteFaceUrls),
  };
}

export async function uploadMyFace(asset: UploadablePhotoAsset, isPrimary = true): Promise<StudentFace> {
  const formData = new FormData();
  await appendPhotoToFormData(formData, 'photo', asset);
  formData.append('is_primary', isPrimary ? '1' : '0');

  const face = await request<StudentFace>('/student/me/faces', {
    method: 'POST',
    formData,
  });
  return rewriteFaceUrls(face);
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
  asset: UploadablePhotoAsset,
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
  return request<Student>(`/students/${id}`, { method: 'PUT', body: data });
}

export function deleteStudent(id: number): Promise<{ message: string }> {
  return request<{ message: string }>(`/students/${id}`, { method: 'DELETE' });
}

export async function getStudentFaces(studentId: number): Promise<StudentFace[]> {
  if (USE_MOCK_API) return mockApi.getStudentFaces(studentId);
  const list = await request<StudentFace[]>(`/students/${studentId}/faces`);
  return list.map(rewriteFaceUrls);
}

export async function uploadStudentFace(
  studentId: number,
  asset: UploadablePhotoAsset,
  isPrimary: boolean,
): Promise<StudentFace> {
  if (USE_MOCK_API) return mockApi.uploadStudentFace(studentId, asset, isPrimary);
  const formData = new FormData();
  await appendPhotoToFormData(formData, 'photo', asset);
  formData.append('is_primary', isPrimary ? '1' : '0');

  const face = await request<StudentFace>(`/students/${studentId}/faces`, {
    method: 'POST',
    formData,
  });
  return rewriteFaceUrls(face);
}

export async function refreshStudentFaceUrl(
  faceId: number,
): Promise<{ url: string; expires_in_seconds: number }> {
  if (USE_MOCK_API) return mockApi.refreshStudentFaceUrl(faceId);
  const res = await request<{ url: string; expires_in_seconds: number }>(
    `/student-faces/${faceId}/url`,
  );
  return {
    ...res,
    url: rewriteMediaUrlForClient(res.url) ?? res.url,
  };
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
