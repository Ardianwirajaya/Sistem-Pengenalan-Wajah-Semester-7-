<?php
// Run from backend/:  php artisan tinker  then:  include 'backfill_embeddings.php';
// Or directly:        php backfill_embeddings.php  (needs Laravel bootstrap — see below)

use App\Models\Student;
use App\Services\AiClient;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

$ai = app(AiClient::class);

$rows = DB::table('student_faces')
    ->whereNull('deleted_at')
    ->whereNull('embedding')
    ->orderBy('id')
    ->get();

if ($rows->isEmpty()) {
    echo "Nothing to backfill - all non-deleted faces already have embeddings.\n";
    return;
}

echo "Backfilling {$rows->count()} face(s)...\n";
$ok = 0;
$fail = 0;

foreach ($rows as $row) {
    $student = Student::find($row->student_id);
    if (! $student) {
        echo "SKIP  face {$row->id}: student {$row->student_id} not found\n";
        $fail++;
        continue;
    }

    try {
        $contents = Storage::disk('minio')->get($row->object_key);
        if ($contents === null || $contents === false) {
            echo "FAIL  face {$row->id}: MinIO object missing ({$row->object_key})\n";
            $fail++;
            continue;
        }

        $res = $ai->register($contents, basename($row->object_key), [
            'student_id' => $student->id,
            'nim' => $student->nim,
            'label' => $student->name,
        ]);

        if (empty($res['embedding']) || ! is_array($res['embedding'])) {
            echo "FAIL  face {$row->id}: AI returned no embedding\n";
            $fail++;
            continue;
        }

        if (count($res['embedding']) !== 512) {
            echo "FAIL  face {$row->id}: embedding dim = " . count($res['embedding']) . " (expected 512)\n";
            $fail++;
            continue;
        }

        DB::statement(
            'UPDATE student_faces SET embedding = CAST(? AS vector), model_version = ? WHERE id = ?',
            [json_encode($res['embedding']), $res['model_version'] ?? null, $row->id]
        );

        echo "OK    face {$row->id} -> student {$student->id} ({$student->name})\n";
        $ok++;
    } catch (\Throwable $e) {
        echo "FAIL  face {$row->id}: {$e->getMessage()}\n";
        $fail++;
    }
}

echo "\nDone. OK={$ok}, FAIL={$fail}\n";
