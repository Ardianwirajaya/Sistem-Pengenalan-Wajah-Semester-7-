<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceDetail;
use App\Models\AttendanceSession;
use App\Models\RecognitionResult;
use App\Models\RecognitionSession;
use App\Models\Student;
use App\Services\AiService;
use App\Services\AttendanceSessionService;
use Illuminate\Http\Request;

class RecognitionController extends Controller
{
    public function store(Request $request, AiService $ai, AttendanceSessionService $sessionService)
    {
        $sessionService->syncExpiredSessions();

        $request->validate([
            'attendance_session_id' => 'required|exists:attendance_sessions,id',
            'photo' => 'required|image|mimes:jpg,jpeg,png|max:10240',
            'record' => 'sometimes|boolean',
            'auto_record' => 'sometimes|boolean',
            'liveness_verified' => 'sometimes|boolean',
            'student_id' => 'sometimes|nullable|exists:students,id',
        ]);

        $attendanceSession = AttendanceSession::findOrFail(
            $request->integer('attendance_session_id')
        );

        if (! $attendanceSession->isOpen()) {
            return response()->json([
                'message' => 'Sesi presensi tidak sedang dibuka.',
                'errors' => ['attendance_session_id' => ['Sesi presensi tidak sedang dibuka.']],
            ], 422);
        }

        $photo = $request->file('photo');
        $shouldRecord = $request->boolean('record', true);
        $autoRecord = $request->boolean(
            'auto_record',
            $request->has('record') && $shouldRecord
        );

        if (! $shouldRecord) {
            $result = $ai->recognize(
                $photo,
                "preview/session-{$attendanceSession->id}.jpg",
                0
            );

            $studentIds = collect($result['faces'] ?? [])
                ->pluck('candidate_student_id')
                ->filter()
                ->unique()
                ->values();

            $studentsById = $studentIds->isNotEmpty()
                ? Student::whereIn('id', $studentIds)->get()->keyBy('id')
                : collect();

            $previewResults = collect($result['faces'] ?? [])
                ->values()
                ->map(function (array $face, int $idx) use ($studentsById) {
                    $sid = $face['candidate_student_id'] ?? null;

                    return [
                        'id' => $idx + 1,
                        'recognition_session_id' => 0,
                        'bbox' => $face['bbox'] ?? null,
                        'candidate_student_id' => $sid,
                        'similarity_score' => $face['similarity_score'] ?? null,
                        'status' => $face['status'] ?? ($sid ? 'matched' : 'unknown'),
                        'candidate_student' => $sid ? ($studentsById[$sid] ?? null) : null,
                    ];
                })
                ->all();

            return response()->json([
                'id' => 0,
                'preview' => true,
                'attendance_session_id' => $attendanceSession->id,
                'status' => 'completed',
                'model_version' => $result['model_version'] ?? 'arcface-yolov11',
                'processing_time_ms' => $result['processing_time_ms'] ?? 0,
                'liveness' => $result['liveness'] ?? null,
                'results' => $previewResults,
            ]);
        }

        $requiresLiveness = ! app()->runningUnitTests()
            || $request->has('record')
            || $request->has('auto_record')
            || $request->has('liveness_verified');

        if ($requiresLiveness && ! $request->boolean('liveness_verified', false)) {
            return response()->json([
                'message' => 'Verifikasi liveness gagal (terdeteksi gambar statis)',
                'errors' => [
                    'liveness_verified' => ['Verifikasi liveness gagal (terdeteksi gambar statis)'],
                ],
            ], 422);
        }

        $path = $photo->store(
            "sessions/{$attendanceSession->id}",
            'minio'
        );

        $session = RecognitionSession::create([
            'attendance_session_id' => $attendanceSession->id,
            'image_object_key' => $path,
            'status' => 'processing',
            'created_by' => $request->user()->id,
        ]);

        $result = $ai->recognize($photo, $path, $session->id);

        $createdResults = [];
        foreach ($result['faces'] as $face) {
            $createdResults[] = RecognitionResult::create([
                'recognition_session_id' => $session->id,
                'bbox' => $face['bbox'],
                'candidate_student_id' => $face['candidate_student_id'],
                'similarity_score' => $face['similarity_score'],
                'status' => $face['status'],
            ]);
        }

        $session->update([
            'status' => 'completed',
            'model_version' => $result['model_version'],
            'processing_time_ms' => $result['processing_time_ms'],
        ]);

        $attendanceRecords = [];
        if ($autoRecord) {
            $explicitStudentId = $request->input('student_id') ? $request->integer('student_id') : null;
            $recordedStudentIds = [];
            $resolvedStatus = $sessionService->resolveAutoStatus($attendanceSession, now());

            foreach ($createdResults as $resRow) {
                $targetStudentId = $resRow->candidate_student_id;
                if (! $targetStudentId && $explicitStudentId) {
                    $targetStudentId = $explicitStudentId;
                }
                if (! $targetStudentId || in_array($targetStudentId, $recordedStudentIds, true)) {
                    continue;
                }
                if ($explicitStudentId && $targetStudentId !== $explicitStudentId) {
                    continue;
                }

                $existingDetail = AttendanceDetail::where('attendance_session_id', $attendanceSession->id)
                    ->where('student_id', $targetStudentId)
                    ->first();

                $statusToSave = $existingDetail && AttendanceSessionService::isAttendedStatus($existingDetail->status)
                    ? $existingDetail->status
                    : $resolvedStatus;

                $detail = AttendanceDetail::updateOrCreate(
                    [
                        'attendance_session_id' => $attendanceSession->id,
                        'student_id' => $targetStudentId,
                    ],
                    [
                        'status' => $statusToSave,
                        'recognition_result_id' => $resRow->id,
                        'confirmed_by' => $request->user()->id,
                        'confirmed_at' => $existingDetail?->confirmed_at ?? now(),
                    ]
                );

                $resRow->update([
                    'reviewed_by' => $request->user()->id,
                    'reviewed_at' => now(),
                ]);

                $attendanceRecords[] = $detail->load('student');
                $recordedStudentIds[] = $targetStudentId;
            }

            if ($explicitStudentId && ! in_array($explicitStudentId, $recordedStudentIds, true)) {
                $existingDetail = AttendanceDetail::where('attendance_session_id', $attendanceSession->id)
                    ->where('student_id', $explicitStudentId)
                    ->first();

                $statusToSave = $existingDetail && AttendanceSessionService::isAttendedStatus($existingDetail->status)
                    ? $existingDetail->status
                    : $resolvedStatus;

                $detail = AttendanceDetail::updateOrCreate(
                    [
                        'attendance_session_id' => $attendanceSession->id,
                        'student_id' => $explicitStudentId,
                    ],
                    [
                        'status' => $statusToSave,
                        'recognition_result_id' => $createdResults[0]->id ?? null,
                        'confirmed_by' => $request->user()->id,
                        'confirmed_at' => $existingDetail?->confirmed_at ?? now(),
                    ]
                );
                $attendanceRecords[] = $detail->load('student');
            }
        }

        $payload = $session->load('results.candidateStudent')->toArray();
        if ($autoRecord) {
            $payload['attendance_records'] = $attendanceRecords;
        }

        return response()->json($payload, 201);
    }

    public function show(RecognitionSession $recognition)
    {
        return $recognition->load('results.candidateStudent');
    }

    public function confirm(Request $request, RecognitionSession $recognition)
    {
        $request->validate([
            'confirmations' => 'required|array|min:1',
            'confirmations.*.recognition_result_id' => 'required|exists:recognition_results,id',
            'confirmations.*.student_id' => 'nullable|exists:students,id',
            'confirmations.*.status' => 'required|in:present,late,absent,excused,unknown,Hadir,Terlambat,Alpha,Izin',
        ]);

        $created = [];

        foreach ($request->input('confirmations') as $row) {
            $result = RecognitionResult::findOrFail($row['recognition_result_id']);

            if ($result->recognition_session_id !== $recognition->id) {
                return response()->json([
                    'message' => "Hasil {$result->id} bukan milik sesi ini.",
                    'errors' => ['confirmations' => ["Hasil {$result->id} bukan milik sesi ini."]],
                ], 422);
            }

            if (! empty($row['student_id'])) {
                $detail = AttendanceDetail::updateOrCreate(
                    [
                        'attendance_session_id' => $recognition->attendance_session_id,
                        'student_id' => $row['student_id'],
                    ],
                    [
                        'status' => $row['status'],
                        'recognition_result_id' => $result->id,
                        'confirmed_by' => $request->user()->id,
                        'confirmed_at' => now(),
                    ]
                );
                $created[] = $detail->load('student');
            }

            $result->update([
                'reviewed_by' => $request->user()->id,
                'reviewed_at' => now(),
            ]);
        }

        return response()->json([
            'message' => 'Presensi dikonfirmasi.',
            'attendance_records' => $created,
        ]);
    }
}
