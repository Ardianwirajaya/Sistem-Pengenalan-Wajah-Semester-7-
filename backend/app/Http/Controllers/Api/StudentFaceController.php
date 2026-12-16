<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Student;
use App\Models\StudentFace;
use App\Services\AiService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class StudentFaceController extends Controller
{
    public function store(Request $request, Student $student, AiService $ai)
    {
        $this->authorizeAccess($request, $student);

        $request->validate([
            'photo' => 'required|image|mimes:jpg,jpeg,png|max:5120',
            'is_primary' => 'sometimes|boolean',
        ]);

        if ($request->boolean('is_primary', false)) {
            $student->faces()->update(['is_primary' => false]);
        }

        $photo = $request->file('photo');
        $path = $photo->store("students/{$student->id}/faces", 'minio');
        $aiData = $ai->registerFace($photo, $student->id, $student->name, $student->nim);

        $face = $student->faces()->create([
            'object_key' => $path,
            'embedding' => $aiData['embedding'] ?? null,
            'model_version' => $aiData['model_version'] ?? null,
            'is_primary' => $request->boolean('is_primary', false),
        ]);

        return response()->json($this->faceWithUrl($face), 201);
    }

    public function index(Request $request, Student $student)
    {
        $this->authorizeAccess($request, $student);

        $faces = $student->faces()
            ->orderByDesc('is_primary')
            ->orderByDesc('id')
            ->get();

        return $faces->map(fn ($face) => $this->faceWithUrl($face));
    }

    public function show(Request $request, StudentFace $studentFace)
    {
        $this->authorizeAccess($request, $studentFace->student);

        return $this->faceWithUrl($studentFace);
    }

    public function url(Request $request, StudentFace $studentFace)
    {
        $this->authorizeAccess($request, $studentFace->student);

        return response()->json([
            'url' => $this->signedUrl($studentFace->object_key),
            'expires_in_seconds' => 900,
        ]);
    }

    public function destroy(Request $request, StudentFace $studentFace)
    {
        $this->authorizeAccess($request, $studentFace->student);

        Storage::disk('minio')->delete($studentFace->object_key);
        $studentFace->delete();

        return response()->json(['message' => 'Face deleted.']);
    }

    private function authorizeAccess(Request $request, Student $student): void
    {
        $user = $request->user();
        if ($user && $user->role === 'mahasiswa' && $student->user_id !== $user->id) {
            abort(403, 'Anda hanya dapat mengelola foto wajah milik Anda sendiri.');
        }
    }

    private function faceWithUrl(StudentFace $face): array
    {
        return array_merge($face->toArray(), [
            'url' => $this->signedUrl($face->object_key),
        ]);
    }

    private function signedUrl(string $objectKey): string
    {
        return Storage::disk('minio')->temporaryUrl(
            $objectKey,
            now()->addMinutes(15)
        );
    }
}
