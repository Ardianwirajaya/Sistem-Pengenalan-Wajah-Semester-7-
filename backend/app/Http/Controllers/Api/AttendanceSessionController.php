<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceSession;
use App\Services\AttendanceSessionService;
use Carbon\Carbon;
use Illuminate\Http\Request;

class AttendanceSessionController extends Controller
{
    public function index(Request $request, AttendanceSessionService $sessionService)
    {
        $sessionService->syncExpiredSessions();

        $query = AttendanceSession::with(['schedule.kelas.course', 'openedBy']);

        if ($request->filled('class_schedule_id')) {
            $query->where('class_schedule_id', $request->integer('class_schedule_id'));
        }

        if ($request->filled('date')) {
            $query->where('date', $request->input('date'));
        }

        if ($request->filled('status')) {
            $status = $request->input('status');
            if (in_array($status, ['open', 'active'], true)) {
                $query->whereIn('status', ['open', 'active']);
            } else {
                $query->where('status', $status);
            }
        }

        return $query->orderByDesc('date')->orderByDesc('id')->paginate(15);
    }

    public function store(Request $request, AttendanceSessionService $sessionService)
    {
        $data = $request->validate([
            'class_schedule_id' => 'required|exists:class_schedules,id',
            'date' => 'required|date',
            'waktu_mulai' => 'sometimes|nullable|date',
            'batas_terlambat_menit' => 'sometimes|integer|min:0|max:240',
            'waktu_selesai' => 'sometimes|nullable|date',
            'status' => 'sometimes|in:scheduled,active,open,closed,cancelled',
        ]);

        $exists = AttendanceSession::where('class_schedule_id', $data['class_schedule_id'])
            ->where('date', $data['date'])
            ->exists();

        if ($exists) {
            return response()->json([
                'message' => 'An attendance session already exists for this schedule and date.',
                'errors' => [
                    'class_schedule_id' => ['An attendance session already exists for this schedule and date.'],
                ],
            ], 422);
        }

        $waktuMulai = isset($data['waktu_mulai']) ? Carbon::parse($data['waktu_mulai']) : now();
        $waktuSelesai = isset($data['waktu_selesai']) ? Carbon::parse($data['waktu_selesai']) : null;

        if ($waktuSelesai && $waktuSelesai->lessThanOrEqualTo($waktuMulai)) {
            return response()->json([
                'message' => 'waktu_selesai harus lebih besar dari waktu_mulai.',
                'errors' => ['waktu_selesai' => ['waktu_selesai harus lebih besar dari waktu_mulai.']],
            ], 422);
        }

        $status = $data['status']
            ?? (isset($data['waktu_mulai']) && $waktuMulai->greaterThan(now()) ? 'scheduled' : 'open');

        $session = AttendanceSession::create([
            'class_schedule_id' => $data['class_schedule_id'],
            'date' => $data['date'],
            'waktu_mulai' => $waktuMulai,
            'batas_terlambat_menit' => $data['batas_terlambat_menit'] ?? 15,
            'waktu_selesai' => $waktuSelesai,
            'opened_by' => $request->user()->id,
            'status' => $status,
        ]);

        if ($status === 'closed') {
            $session = $sessionService->closeSession($session, $request->user()->id);
        }

        return response()->json($session->load('schedule.kelas.course'), 201);
    }

    public function show(AttendanceSession $attendanceSession, AttendanceSessionService $sessionService)
    {
        $sessionService->syncExpiredSessions();
        $attendanceSession->refresh();

        return $attendanceSession->load([
            'schedule.kelas.course',
            'schedule.kelas.students',
            'openedBy',
            'details.student',
            'recognitionSessions.results.candidateStudent',
        ]);
    }

    public function updateStatus(
        Request $request,
        AttendanceSession $attendanceSession,
        AttendanceSessionService $sessionService
    ) {
        $data = $request->validate([
            'status' => 'required|in:scheduled,active,open,closed,cancelled',
        ]);

        if ($data['status'] === 'closed') {
            return $sessionService->closeSession($attendanceSession, $request->user()->id);
        }

        $attendanceSession->update($data);

        return $attendanceSession->fresh('schedule.kelas.course');
    }

    public function close(
        Request $request,
        AttendanceSession $attendanceSession,
        AttendanceSessionService $sessionService
    ) {
        $closed = $sessionService->closeSession($attendanceSession, $request->user()->id);

        $summary = [
            'hadir' => 0,
            'terlambat' => 0,
            'alpha' => 0,
            'excused' => 0,
        ];

        foreach ($closed->details as $detail) {
            $group = AttendanceSessionService::normalizeGroup($detail->status);
            if (isset($summary[$group])) {
                $summary[$group]++;
            }
        }

        return response()->json([
            'message' => 'Sesi presensi ditutup. Mahasiswa yang belum scan otomatis berstatus Alpha.',
            'session' => $closed,
            'summary' => $summary,
        ]);
    }
}
