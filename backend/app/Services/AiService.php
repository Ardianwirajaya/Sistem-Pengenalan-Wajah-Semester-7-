<?php

namespace App\Services;

use App\Models\Student;
use App\Models\StudentFace;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class AiService
{

    public function __construct(private readonly MockAiService $mock)
    {
    }

    /**
     * Extract and register face embedding via external FastAPI service.
     * Returns ['embedding' => string, 'model_version' => string] or null when unavailable.
     */
    public function registerFace(
        UploadedFile $photo,
        int $studentId,
        ?string $studentName = null,
        ?string $studentNim = null
    ): ?array {
        $baseUrl = rtrim((string) config('services.ai.url'), '/');
        if ($baseUrl === '' || app()->runningUnitTests()) {
            return null;
        }

        try {
            $contents = file_get_contents($photo->getRealPath());
            if ($contents === false) {
                return null;
            }

            $payload = ['student_id' => $studentId];
            if ($studentName !== null && $studentName !== '') {
                $payload['label'] = $studentName;
            }
            if ($studentNim !== null && $studentNim !== '') {
                $payload['nim'] = $studentNim;
            }

            $response = Http::timeout((int) config('services.ai.timeout', 30))
                ->attach('photo', $contents, $photo->getClientOriginalName() ?: 'face.jpg')
                ->post("{$baseUrl}/register", $payload);

            if (!$response->successful()) {
                Log::warning('AI register failed', ['status' => $response->status(), 'body' => $response->body()]);
                return null;
            }

            $data = $response->json();
            if (!is_array($data['embedding'] ?? null) || empty($data['embedding'])) {
                return null;
            }

            return [
                'embedding' => json_encode(array_map('floatval', $data['embedding'])),
                'model_version' => $data['model_version'] ?? 'arcface-yolov11',
            ];
        } catch (Throwable $e) {
            Log::warning('AI service unavailable during registerFace: ' . $e->getMessage());
            return null;
        }
    }

    /**
     * Recognize faces in an attendance photo via FastAPI service, falling back to MockAiService.
     */
    public function recognize(UploadedFile $photo, string $imageObjectKey, int $sessionId): array
    {
        $maxPerStudent = 3;
        $baseUrl = rtrim((string) config('services.ai.url'), '/');
        if ($baseUrl === '' || app()->runningUnitTests()) {
            return $this->mock->recognize($imageObjectKey, $sessionId);
        }

        try {
            $knownFaces = StudentFace::query()
                ->whereNotNull('embedding')
                ->orderByDesc('is_primary')
                ->orderByDesc('id')
                ->get(['student_id', 'embedding'])
                ->groupBy('student_id')
                ->flatMap(fn($faces) => $faces->take($maxPerStudent))
                ->map(function (StudentFace $face) {
                    $emb = $face->embedding;
                    if (is_string($emb)) {
                        $emb = json_decode($emb, true);
                    }
                    return [
                        'student_id' => (int) $face->student_id,
                        'embedding' => $emb,
                    ];
                })
                ->filter(fn(array $row) => is_array($row['embedding']) && !empty($row['embedding']))
                ->values()
                ->all();

            $studentMap = Student::query()
                ->where('is_active', true)
                ->get(['id', 'name', 'nim'])
                ->map(fn(Student $student) => [
                    'id' => $student->id,
                    'name' => $student->name,
                    'nim' => $student->nim,
                ])
                ->values()
                ->all();

            $contents = file_get_contents($photo->getRealPath());
            if ($contents === false) {
                return $this->mock->recognize($imageObjectKey, $sessionId);
            }

            $response = Http::timeout((int) config('services.ai.timeout', 30))
                ->attach('photo', $contents, $photo->getClientOriginalName() ?: 'class.jpg')
                ->post("{$baseUrl}/recognize", [
                    'session_id' => $sessionId,
                    'known_faces' => json_encode($knownFaces),
                    'student_map' => json_encode($studentMap),
                ]);

            if ($response->successful()) {
                $data = $response->json();
                if (is_array($data) && array_key_exists('faces', $data)) {
                    return $data;
                }
            }

            Log::warning('AI recognize failed, using MockAiService fallback', [
                'status' => $response->status(),
                'body' => $response->body(),
            ]);
        } catch (Throwable $e) {
            Log::warning('AI service unavailable during recognize, using MockAiService fallback: ' . $e->getMessage());
        }

        return $this->mock->recognize($imageObjectKey, $sessionId);
    }
}
