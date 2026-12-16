<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceSession;
use App\Models\ClassSchedule;
use App\Models\Student;
use App\Services\AttendanceSessionService;
use Illuminate\Http\Request;

class ReportController extends Controller
{
    public function attendance(Request $request, AttendanceSessionService $sessionService)
    {
        $sessionService->syncExpiredSessions();

        $sessions = $this->filteredSessionsQuery($request)
            ->with('details.student')
            ->get();

        $totalSessions = $sessions->count();
        $byStudent = [];

        foreach ($sessions as $session) {
            foreach ($session->details as $detail) {
                $sid = $detail->student_id;

                if (! isset($byStudent[$sid])) {
                    $byStudent[$sid] = [
                        'student_id' => $sid,
                        'nim' => $detail->student->nim ?? null,
                        'name' => $detail->student->name ?? null,
                        'present' => 0,
                        'late' => 0,
                        'absent' => 0,
                        'excused' => 0,
                        'unknown' => 0,
                    ];
                }

                $group = AttendanceSessionService::normalizeGroup($detail->status);
                match ($group) {
                    'hadir' => $byStudent[$sid]['present']++,
                    'terlambat' => $byStudent[$sid]['late']++,
                    'alpha' => $byStudent[$sid]['absent']++,
                    'excused' => $byStudent[$sid]['excused']++,
                    default => $byStudent[$sid]['unknown']++,
                };
            }
        }

        return response()->json([
            'total_sessions' => $totalSessions,
            'from' => $request->input('from'),
            'to' => $request->input('to'),
            'students' => array_values($byStudent),
        ]);
    }

    public function summary(Request $request, AttendanceSessionService $sessionService)
    {
        $sessionService->syncExpiredSessions();

        $sessions = $this->filteredSessionsQuery($request)
            ->with(['schedule.kelas.course', 'details.student'])
            ->orderBy('date')
            ->orderBy('waktu_mulai')
            ->orderBy('id')
            ->get();

        $totalStudents = Student::where('is_active', true)->count();
        $totalSessions = $sessions->count();

        $breakdown = [
            'hadir' => 0,
            'terlambat' => 0,
            'alpha' => 0,
            'excused' => 0,
        ];

        $trend = [];
        $studentStats = [];

        foreach ($sessions as $session) {
            $sessionCounts = ['hadir' => 0, 'terlambat' => 0, 'alpha' => 0, 'excused' => 0];

            foreach ($session->details as $detail) {
                $group = AttendanceSessionService::normalizeGroup($detail->status);
                if (isset($breakdown[$group])) {
                    $breakdown[$group]++;
                    $sessionCounts[$group]++;
                }

                $sid = $detail->student_id;
                if (! isset($studentStats[$sid])) {
                    $studentStats[$sid] = [
                        'student_id' => $sid,
                        'nim' => $detail->student?->nim,
                        'name' => $detail->student?->name,
                        'program_study' => $detail->student?->program_study,
                        'hadir' => 0,
                        'terlambat' => 0,
                        'alpha' => 0,
                        'excused' => 0,
                        'total_records' => 0,
                    ];
                }

                $studentStats[$sid]['total_records']++;
                if (isset($studentStats[$sid][$group])) {
                    $studentStats[$sid][$group]++;
                }
            }

            $sessionTotal = array_sum($sessionCounts);
            $sessionAttended = $sessionCounts['hadir'] + $sessionCounts['terlambat'];
            $trend[] = [
                'session_id' => $session->id,
                'date' => $session->date?->format('Y-m-d'),
                'status' => $session->status,
                'course_name' => $session->schedule?->kelas?->course?->name,
                'class_name' => $session->schedule?->kelas?->name,
                'hadir' => $sessionCounts['hadir'],
                'terlambat' => $sessionCounts['terlambat'],
                'alpha' => $sessionCounts['alpha'],
                'excused' => $sessionCounts['excused'],
                'total' => $sessionTotal,
                'attendance_rate' => $sessionTotal > 0 ? round(($sessionAttended / $sessionTotal) * 100, 2) : 0.0,
            ];
        }

        $totalRecords = array_sum($breakdown);
        $totalAttended = $breakdown['hadir'] + $breakdown['terlambat'];
        $averageRate = $totalRecords > 0 ? round(($totalAttended / $totalRecords) * 100, 2) : 0.0;

        $lowAttendance = collect($studentStats)
            ->map(function (array $row) {
                $attended = $row['hadir'] + $row['terlambat'];
                $rate = $row['total_records'] > 0
                    ? round(($attended / $row['total_records']) * 100, 2)
                    : 0.0;

                return $row + [
                    'attended' => $attended,
                    'attendance_rate' => $rate,
                ];
            })
            ->filter(fn (array $row) => $row['total_records'] > 0 && $row['attendance_rate'] < 75.0)
            ->sortBy('attendance_rate')
            ->values()
            ->all();

        return response()->json([
            'total_students' => $totalStudents,
            'total_sessions' => $totalSessions,
            'average_attendance_rate' => $averageRate,
            'status_breakdown' => $breakdown,
            'session_trend' => $trend,
            'low_attendance_students' => $lowAttendance,
        ]);
    }

    public function export(Request $request, AttendanceSessionService $sessionService)
    {
        $sessionService->syncExpiredSessions();

        $sessions = $this->filteredSessionsQuery($request)
            ->with(['schedule.kelas.course', 'details.student'])
            ->orderBy('date')
            ->orderBy('id')
            ->get();

        $filename = 'rekap-presensi-' . now()->format('Ymd-His') . '.csv';

        return response()->streamDownload(function () use ($sessions) {
            $out = fopen('php://output', 'w');
            // UTF-8 BOM agar Excel langsung membaca karakter UTF-8 & pemisah kolom rapi
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, [
                'ID Sesi',
                'Tanggal',
                'Status Sesi',
                'Mata Kuliah',
                'Kelas',
                'Waktu Mulai',
                'NIM/NPM',
                'Nama Mahasiswa',
                'Program Studi',
                'Status Kehadiran',
                'Waktu Scan',
            ]);

            foreach ($sessions as $session) {
                $courseName = $session->schedule?->kelas?->course?->name ?? '-';
                $className = $session->schedule?->kelas?->name ?? '-';
                $sessionDate = $session->date?->format('Y-m-d') ?? '-';
                $waktuMulai = $session->waktu_mulai?->format('Y-m-d H:i:s') ?? '-';

                foreach ($session->details as $detail) {
                    fputcsv($out, [
                        $session->id,
                        $sessionDate,
                        $session->status,
                        $courseName,
                        $className,
                        $waktuMulai,
                        $detail->student?->nim ?? '-',
                        $detail->student?->name ?? '-',
                        $detail->student?->program_study ?? '-',
                        $detail->status,
                        $detail->confirmed_at?->format('Y-m-d H:i:s') ?? '-',
                    ]);
                }
            }

            fclose($out);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }

    private function filteredSessionsQuery(Request $request)
    {
        $query = AttendanceSession::query();

        if ($request->filled('attendance_session_id')) {
            $query->where('id', $request->integer('attendance_session_id'));
        }

        if ($request->filled('class_schedule_id')) {
            $query->where('class_schedule_id', $request->integer('class_schedule_id'));
        }

        if ($request->filled('class_id')) {
            $scheduleIds = ClassSchedule::where('class_id', $request->integer('class_id'))
                ->pluck('id');
            $query->whereIn('class_schedule_id', $scheduleIds);
        }

        if ($request->filled('course_id')) {
            $courseId = $request->integer('course_id');
            $scheduleIds = ClassSchedule::whereHas('kelas', fn ($q) => $q->where('course_id', $courseId))
                ->pluck('id');
            $query->whereIn('class_schedule_id', $scheduleIds);
        }

        if ($request->filled('from')) {
            $query->where('date', '>=', $request->input('from'));
        }

        if ($request->filled('to')) {
            $query->where('date', '<=', $request->input('to'));
        }

        return $query;
    }
}
