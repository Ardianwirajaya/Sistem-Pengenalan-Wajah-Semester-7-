<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('class_student', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('classes')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('students')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['class_id', 'student_id']);
        });

        Schema::table('attendance_sessions', function (Blueprint $table) {
            $table->timestamp('waktu_mulai')->nullable()->after('date');
            $table->unsignedInteger('batas_terlambat_menit')->default(15)->after('waktu_mulai');
            $table->timestamp('waktu_selesai')->nullable()->after('batas_terlambat_menit');
            $table->timestamp('closed_at')->nullable()->after('status');
        });
    }

    public function down(): void
    {
        Schema::table('attendance_sessions', function (Blueprint $table) {
            $table->dropColumn(['waktu_mulai', 'batas_terlambat_menit', 'waktu_selesai', 'closed_at']);
        });

        Schema::dropIfExists('class_student');
    }
};
