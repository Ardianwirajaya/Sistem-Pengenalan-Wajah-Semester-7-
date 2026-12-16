export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'dosen' | 'mahasiswa' | string;
  is_active?: boolean;
  student?: Student | null;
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

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface PaginatedResponse<T> {
  current_page: number;
  data: T[];
  first_page_url?: string;
  from: number | null;
  last_page: number;
  per_page: number;
  to: number | null;
  total: number;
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

export interface Course {
  id: number;
  code: string;
  name: string;
  sks: number;
  is_active: boolean;
  classes?: Kelas[];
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

export interface RecognitionResult {
  id: number;
  recognition_session_id: number;
  bbox: number[] | null;
  candidate_student_id: number | null;
  similarity_score: number | null;
  status: 'matched' | 'unknown' | string;
  reviewed_by?: number | null;
  reviewed_at?: string | null;
  candidate_student?: Student | null;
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

export interface RecognitionSession {
  id: number;
  preview?: boolean;
  attendance_session_id: number;
  image_object_key?: string;
  status: 'queued' | 'processing' | 'completed' | 'failed' | string;
  model_version: string | null;
  processing_time_ms: number | null;
  error_message?: string | null;
  created_by?: number;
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
  opened_by: number | AuthUser | null;
  status: 'scheduled' | 'active' | 'open' | 'closed' | 'cancelled';
  closed_at?: string | null;
  schedule?: ClassSchedule;
  details?: AttendanceDetail[];
  recognition_sessions?: RecognitionSession[];
  created_at?: string;
}

export interface AttendanceReportRow {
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
  students: AttendanceReportRow[];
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

export interface ConfirmationItem {
  recognition_result_id: number;
  student_id: number | null;
  status: AttendanceStatus;
}

export interface ServiceStatus {
  backendOk: boolean;
  backendLatencyMs: number | null;
  backendMessage: string;
  aiMode: 'mock-laravel' | 'external' | 'offline';
  aiMessage: string;
}
