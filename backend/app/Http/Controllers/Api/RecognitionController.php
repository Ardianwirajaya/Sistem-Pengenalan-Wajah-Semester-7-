<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceDetail;
use App\Models\AttendanceSession;
use App\Models\RecognitionResult;
use App\Models\RecognitionSession;
use App\Services\AiService;
use App\Services\AttendanceSessionService;
use Illuminate\Http\Request;

class RecognitionController extends Controller
{
    public function store(Request $request, AiService $ai, AttendanceSessionService $sessionService)
    {
        $request->validate([
            'attendance_session_id' => 'required|exists:attendance_sessions,id',
            'photo' => 'required|image|mimes:jpg,jpeg,png|max:10240',
            'record' => 'sometimes|boolean',
            'auto_record' => 'sometimes|boolean',
            'liveness_verified' => 'sometimes|boolean',
            'student_id' => 'sometimes|nullable|integer|exists:students,id',
        ]);

        $attendanceSession = AttendanceSession::findOrFail(
            $request->integer('attendance_session_id')
        );

        if (!$attendanceSession->isOpen()) {
            return response()->json([
                'message' => 'Sesi presensi tidak sedang dibuka.',
                'errors' => ['attendance_session_id' => ['Sesi presensi tidak sedang dibuka.']],
            ], 422);
        }

        $file = $request->file('photo');
        $path = $file->store("sessions/{$attendanceSession->id}", 'minio');

        $session = RecognitionSession::create([
            'attendance_session_id' => $attendanceSession->id,
            'image_object_key' => $path,
            'status' => 'processing',
            'created_by' => $request->user()->id,
        ]);

        try {
            $result = $ai->recognize($file, $path, $session->id);

            $createdResults = [];
            foreach ($result['faces'] ?? [] as $face) {
                $createdResults[] = RecognitionResult::create([
                    'recognition_session_id' => $session->id,
                    'bbox' => $face['bbox'] ?? null,
                    'candidate_student_id' => $face['candidate_student_id'] ?? null,
                    'similarity_score' => $face['similarity_score'] ?? null,
                    'status' => $face['status'] ?? 'unknown',
                ]);
            }

            $session->update([
                'status' => 'completed',
                'model_version' => $result['model_version'] ?? null,
                'processing_time_ms' => $result['processing_time_ms'] ?? null,
                'error_message' => ($result['quality_ok'] ?? true)
                    ? null
                    : ($result['quality_warning'] ?? null),
            ]);

            $attendanceRecords = [];
            $livenessVerified = $request->has('liveness_verified')
                ? $request->boolean('liveness_verified')
                : true;

            // Never auto-record from the mock fallback
            $isMock = ($result['model_version'] ?? '') === 'mock-v1';

            // Webcam sends student_id = the one verified face; upload mode omits it (batch)
            $forcedStudentId = $request->filled('student_id')
                ? (int) $request->input('student_id')
                : null;

            $shouldRecord = !$isMock
                && ($request->boolean('record') || $request->boolean('auto_record'))
                && $livenessVerified;

            if ($shouldRecord) {
                $autoStatus = $sessionService->resolveAutoStatus($attendanceSession);
                $seen = [];

                foreach ($createdResults as $res) {
                    if ($res->status !== 'matched' || !$res->candidate_student_id) {
                        continue;
                    }

                    $studentId = (int) $res->candidate_student_id;

                    // If student_id was provided (webcam), record ONLY that student
                    if ($forcedStudentId !== null && $studentId !== $forcedStudentId) {
                        continue;
                    }

                    if (isset($seen[$studentId])) {
                        continue;
                    }
                    $seen[$studentId] = true;

                    $attendanceRecords[] = AttendanceDetail::firstOrCreate(
                        [
                            'attendance_session_id' => $attendanceSession->id,
                            'student_id' => $studentId,
                        ],
                        [
                            'status' => $autoStatus,
                            'recognition_result_id' => $res->id,
                            'confirmed_by' => $request->user()->id,
                            'confirmed_at' => now(),
                        ]
                    );
                }
            }

            $payload = $session->load('results.candidateStudent')->toArray();
            $payload['liveness'] = $result['liveness'] ?? null;
            if (!empty($attendanceRecords)) {
                $payload['attendance_records'] = $attendanceRecords;
            }

            return response()->json($payload, 201);
        } catch (\Throwable $e) {
            $session->update([
                'status' => 'failed',
                'error_message' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'AI service failed.',
                'error' => $e->getMessage(),
                'session_id' => $session->id,
            ], 502);
        }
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

            if (!empty($row['student_id'])) {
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
                $created[] = $detail;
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
