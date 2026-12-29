<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Student;
use App\Models\StudentFace;
use App\Services\AiService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;

class StudentFaceController extends Controller
{
    public function store(Request $request, Student $student, AiService $ai)
    {
        $request->validate([
            'photo' => 'required|image|mimes:jpg,jpeg,png|max:5120',
            'is_primary' => 'sometimes|boolean',
        ]);

        if ($request->boolean('is_primary', false)) {
            $student->faces()->update(['is_primary' => false]);
        }

        $file = $request->file('photo');
        $path = $file->store("students/{$student->id}/faces", 'minio');

        $face = $student->faces()->create([
            'object_key' => $path,
            'embedding' => null,
            'model_version' => null,
            'is_primary' => $request->boolean('is_primary', false),
        ]);

        try {
            $result = $ai->registerFace($file, $student->id, $student->name, $student->nim);
            if ($result && !empty($result['embedding'])) {
                DB::statement(
                    'UPDATE student_faces SET embedding = CAST(? AS vector), model_version = ? WHERE id = ?',
                    [$result['embedding'], $result['model_version'] ?? null, $face->id]
                );
                $face->refresh();
            }
        } catch (\Throwable $e) {
            report($e);
        }

        return response()->json($this->faceWithUrl($face), 201);
    }

    public function index(Student $student)
    {
        $faces = $student->faces()
            ->orderByDesc('is_primary')
            ->orderByDesc('id')
            ->get();

        return $faces->map(fn($face) => $this->faceWithUrl($face));
    }

    public function show(StudentFace $studentFace)
    {
        return $this->faceWithUrl($studentFace);
    }

    public function url(StudentFace $studentFace)
    {
        return response()->json([
            'url' => self::buildFaceImageUrl($studentFace),
            'expires_in_seconds' => 900,
        ]);
    }


    public function destroy(StudentFace $studentFace)
    {
        Storage::disk('minio')->delete($studentFace->object_key);
        $studentFace->delete();

        return response()->json(['message' => 'Face deleted.']);
    }

    private function faceWithUrl(StudentFace $face): array
    {
        return array_merge($face->toArray(), [
            'url' => self::buildFaceImageUrl($face),
        ]);
    }
    
    public static function buildFaceImageUrl(StudentFace $face, int $minutes = 15): string
    {
        $expires = now()->addMinutes($minutes)->timestamp;
        $sig = hash_hmac(
            'sha256',
            $face->id . '|' . $expires,
            (string) config('app.key')
        );

        $base = rtrim((string) config('app.url'), '/');

        return "{$base}/api/student-faces/{$face->id}/image?expires={$expires}&sig={$sig}";
    }

    private function signedUrl(StudentFace $face): string
    {
        return URL::temporarySignedRoute(
            'student-faces.image',
            now()->addMinutes(15),
            ['studentFace' => $face->id]
        );
    }

    public function image(Request $request, StudentFace $studentFace)
    {
        $expires = (int) $request->query('expires', 0);
        $sig = (string) $request->query('sig', '');

        $expected = hash_hmac(
            'sha256',
            $studentFace->id . '|' . $expires,
            (string) config('app.key')
        );

        if ($expires < time() || $sig === '' || !hash_equals($expected, $sig)) {
            abort(403, 'Invalid or expired image link.');
        }

        $disk = Storage::disk('minio');
        if (!$disk->exists($studentFace->object_key)) {
            abort(404);
        }

        return $disk->response(
            $studentFace->object_key,
            null,
            [
                'Content-Type' => $disk->mimeType($studentFace->object_key) ?: 'image/jpeg',
                'Cache-Control' => 'private, max-age=300',
            ],
            'inline'
        );
    }
}
