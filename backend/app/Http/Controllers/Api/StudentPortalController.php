<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceDetail;
use App\Models\Student;
use App\Services\AiService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

class StudentPortalController extends Controller
{
    public function attendance(Request $request)
    {
        $student = $this->resolveStudent($request);

        $faces = $student->faces()
            ->orderByDesc('is_primary')
            ->orderByDesc('id')
            ->get()
            ->map(function ($face) {
                $url = null;
                try {
                    $url = Storage::disk('minio')->temporaryUrl($face->object_key, now()->addMinutes(15));
                } catch (\Throwable) {
                    $url = null;
                }

                return array_merge($face->toArray(), ['url' => $url]);
            })
            ->values();

        $details = AttendanceDetail::with(['session.schedule.kelas.course'])
            ->where('student_id', $student->id)
            ->orderByDesc('confirmed_at')
            ->orderByDesc('id')
            ->get()
            ->map(function (AttendanceDetail $detail) {
                $session = $detail->session;
                $schedule = $session?->schedule;
                $kelas = $schedule?->kelas;
                $course = $kelas?->course;

                return [
                    'id' => $detail->id,
                    'attendance_session_id' => $detail->attendance_session_id,
                    'status' => $detail->status,
                    'confirmed_at' => $detail->confirmed_at?->toIso8601String(),
                    'session_date' => $session?->date?->format('Y-m-d'),
                    'course_code' => $course?->code,
                    'course_name' => $course?->name,
                    'class_name' => $kelas?->name,
                    'day' => $schedule?->day,
                    'start_time' => $schedule?->start_time,
                    'end_time' => $schedule?->end_time,
                    'room' => $schedule?->room,
                ];
            })
            ->values();

        return response()->json([
            'student' => [
                'id' => $student->id,
                'nim' => $student->nim,
                'name' => $student->name,
                'email' => $student->email,
                'program_study' => $student->program_study,
                'is_active' => $student->is_active,
            ],
            'face_registered' => $faces->isNotEmpty(),
            'faces_count' => $faces->count(),
            'faces' => $faces,
            'attendances' => $details,
        ]);
    }

    public function uploadFace(Request $request, AiService $ai, StudentFaceController $faceController)
    {
        $student = $this->resolveStudent($request);

        return $faceController->store($request, $student, $ai);
    }

    public function changePassword(Request $request)
    {
        $data = $request->validate([
            'current_password' => 'required|string',
            'new_password' => 'required|string|min:6|confirmed',
        ]);

        $user = $request->user();
        if (! Hash::check($data['current_password'], $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['Password lama tidak sesuai.'],
            ]);
        }

        $user->update([
            'password' => Hash::make($data['new_password']),
        ]);

        return response()->json([
            'message' => 'Password berhasil diubah.',
        ]);
    }

    private function resolveStudent(Request $request): Student
    {
        $user = $request->user();
        $student = $user->student;

        if (! $student && $user->email) {
            $student = Student::where('email', $user->email)->first();
            if ($student && ! $student->user_id) {
                $student->update(['user_id' => $user->id]);
            }
        }

        if (! $student) {
            abort(404, 'Data mahasiswa untuk akun ini tidak ditemukan.');
        }

        return $student;
    }
}
