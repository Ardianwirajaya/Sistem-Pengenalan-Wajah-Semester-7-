<?php

namespace Database\Seeders;

use App\Models\ClassSchedule;
use App\Models\Course;
use App\Models\Kelas;
use App\Models\MlModel;
use App\Models\Student;
use App\Models\StudentFace;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // 1. Staff Users (idempotent)
        User::updateOrCreate(
            ['email' => 'admin@example.com'],
            [
                'name' => 'Admin Sistem',
                'password' => Hash::make('password'),
                'role' => 'admin',
                'is_active' => true,
            ]
        );

        User::updateOrCreate(
            ['email' => 'budi@example.com'],
            [
                'name' => 'Dr. Budi Santoso',
                'password' => Hash::make('password'),
                'role' => 'dosen',
                'is_active' => true,
            ]
        );

        User::updateOrCreate(
            ['email' => 'siti@example.com'],
            [
                'name' => 'Ir. Siti Nurhaliza',
                'password' => Hash::make('password'),
                'role' => 'dosen',
                'is_active' => true,
            ]
        );

        // 2. Courses
        $algo = Course::firstOrCreate(['code' => 'IF101'], ['name' => 'Algoritma & Pemrograman', 'sks' => 3, 'is_active' => true]);
        $db   = Course::firstOrCreate(['code' => 'IF201'], ['name' => 'Basis Data', 'sks' => 3, 'is_active' => true]);
        $web  = Course::firstOrCreate(['code' => 'IF301'], ['name' => 'Pemrograman Web', 'sks' => 3, 'is_active' => true]);

        // 3. Classes
        $if1a = Kelas::firstOrCreate(
            ['course_id' => $algo->id, 'name' => 'IF-1A', 'academic_year' => '2025/2026'],
            ['semester' => 1, 'is_active' => true]
        );

        $if2a = Kelas::firstOrCreate(
            ['course_id' => $db->id, 'name' => 'IF-2A', 'academic_year' => '2025/2026'],
            ['semester' => 3, 'is_active' => true]
        );

        $if3a = Kelas::firstOrCreate(
            ['course_id' => $web->id, 'name' => 'IF-3A', 'academic_year' => '2025/2026'],
            ['semester' => 5, 'is_active' => true]
        );

        // 4. Class schedules
        ClassSchedule::firstOrCreate(['class_id' => $if1a->id, 'day' => 'Senin',  'start_time' => '08:00'], ['end_time' => '09:40', 'room' => 'R.301']);
        ClassSchedule::firstOrCreate(['class_id' => $if1a->id, 'day' => 'Rabu',   'start_time' => '13:00'], ['end_time' => '14:40', 'room' => 'Lab.2']);
        ClassSchedule::firstOrCreate(['class_id' => $if2a->id, 'day' => 'Selasa', 'start_time' => '10:00'], ['end_time' => '11:40', 'room' => 'R.205']);
        ClassSchedule::firstOrCreate(['class_id' => $if3a->id, 'day' => 'Kamis',  'start_time' => '08:00'], ['end_time' => '09:40', 'room' => 'Lab.3']);

        // 5. Students (matching folder names in ai-service/train/)
        $students = [
            ['nim' => '2025001', 'name' => 'Ardian',  'email' => 'ardian@student.example.com'],
            ['nim' => '2025002', 'name' => 'Arsy',    'email' => 'arsy@student.example.com'],
            ['nim' => '2025003', 'name' => 'Aulia',   'email' => 'aulia@student.example.com'],
            ['nim' => '2025004', 'name' => 'Deni',    'email' => 'deni@student.example.com'],
            ['nim' => '2025005', 'name' => 'Dika',    'email' => 'dika@student.example.com'],
            ['nim' => '2025006', 'name' => 'Giska',   'email' => 'giska@student.example.com'],
            ['nim' => '2025007', 'name' => 'Mutiara', 'email' => 'mutiara@student.example.com'],
            ['nim' => '2025008', 'name' => 'Nathasa', 'email' => 'nathasa@student.example.com'],
            ['nim' => '2025009', 'name' => 'Nikolas', 'email' => 'nikolas@student.example.com'],
            ['nim' => '2025010', 'name' => 'Putri',   'email' => 'putri@student.example.com'],
        ];

        foreach ($students as $s) {
            $student = Student::withTrashed()->where('nim', $s['nim'])->first();
            $attrs = [
                'nim' => $s['nim'],
                'name' => $s['name'],
                'email' => $s['email'],
                'program_study' => 'Informatika',
                'is_active' => true,
            ];

            if ($student) {
                if ($student->trashed()) {
                    $student->restore();
                }
                $student->update($attrs);
            } else {
                $student = Student::create($attrs);
            }

            $trainDir = base_path("../ai-service/train/{$student->name}");
            if (! is_dir($trainDir) || app()->runningUnitTests() || $student->faces()->exists()) {
                continue;
            }

            $files = glob($trainDir . '/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}', GLOB_BRACE);
            if (! empty($files)) {
                $samplePath = $files[0];
                $ext = strtolower(pathinfo($samplePath, PATHINFO_EXTENSION)) ?: 'jpg';
                $objectKey = "students/{$student->id}/faces/sample.{$ext}";

                try {
                    Storage::disk('minio')->put($objectKey, file_get_contents($samplePath));
                    StudentFace::create([
                        'student_id' => $student->id,
                        'object_key' => $objectKey,
                        'embedding' => null,
                        'model_version' => 'arcface-yolov11',
                        'is_primary' => true,
                    ]);
                } catch (\Throwable) {
                    // Skip MinIO seed if object storage is unreachable
                }
            }
        }

        // Pastikan seluruh mahasiswa di tabel students memiliki/diperbarui akun user (role=mahasiswa, password=NPM)
        $allStudents = Student::with('user')->get();
        $allStudents->each(function (Student $student) {
            $student->ensureUserAccount(true);
        });

        // Daftarkan mahasiswa ke kelas aktif agar Auto-Alpha bekerja saat sesi ditutup
        $studentIds = $allStudents->pluck('id')->all();
        if (! empty($studentIds)) {
            $if1a->students()->syncWithoutDetaching($studentIds);
            $if2a->students()->syncWithoutDetaching($studentIds);
            $if3a->students()->syncWithoutDetaching($studentIds);
        }

        // 6. ML models
        MlModel::firstOrCreate(
            ['name' => 'yolov11-face', 'version' => 'v1.0'],
            [
                'type' => 'detector',
                'object_key' => 'models/yolov11-face-v1.0.pt',
                'metrics' => ['mAP' => 0.87, 'precision' => 0.91, 'recall' => 0.84],
                'is_active' => true,
            ]
        );

        MlModel::firstOrCreate(
            ['name' => 'arcface-buffalo_l', 'version' => 'v1.0'],
            [
                'type' => 'recognizer',
                'object_key' => 'models/arcface-buffalo-l-v1.0.pth',
                'metrics' => ['accuracy' => 0.98],
                'is_active' => true,
            ]
        );
    }
}
