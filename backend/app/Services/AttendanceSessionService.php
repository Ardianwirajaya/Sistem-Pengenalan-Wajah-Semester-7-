<?php

namespace App\Services;

use App\Models\AttendanceDetail;
use App\Models\AttendanceSession;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

class AttendanceSessionService
{
    public static function isAttendedStatus(?string $status): bool
    {
        return in_array($status, ['present', 'Hadir', 'late', 'Terlambat'], true);
    }

    public static function normalizeGroup(?string $status): string
    {
        return match ($status) {
            'present', 'Hadir' => 'hadir',
            'late', 'Terlambat' => 'terlambat',
            'absent', 'Alpha' => 'alpha',
            'excused', 'Izin' => 'excused',
            default => 'unknown',
        };
    }

    /**
     * Tentukan status otomatis Hadir atau Terlambat berdasarkan waktu_mulai + batas_terlambat_menit.
     */
    public function resolveAutoStatus(AttendanceSession $session, ?Carbon $scanTime = null): string
    {
        if (! $session->waktu_mulai) {
            return 'Hadir';
        }

        $now = $scanTime ?? now();
        $deadline = $session->waktu_mulai->copy()->addMinutes((int) ($session->batas_terlambat_menit ?? 15));

        return $now->lessThanOrEqualTo($deadline) ? 'Hadir' : 'Terlambat';
    }

    /**
     * Tutup sesi dan isi otomatis status Alpha untuk seluruh mahasiswa terdaftar di kelas yang belum scan.
     */
    public function closeSession(AttendanceSession $session, ?int $actorUserId = null): AttendanceSession
    {
        return DB::transaction(function () use ($session, $actorUserId) {
            $session->loadMissing('schedule.kelas.students');

            $session->update([
                'status' => 'closed',
                'closed_at' => $session->closed_at ?? now(),
            ]);

            $kelas = $session->schedule?->kelas;
            if ($kelas) {
                $enrolledIds = $kelas->students()
                    ->where('students.is_active', true)
                    ->pluck('students.id');

                $existingIds = AttendanceDetail::where('attendance_session_id', $session->id)
                    ->pluck('student_id')
                    ->all();

                $now = now();
                $confirmerId = $actorUserId ?? $session->opened_by;

                foreach ($enrolledIds as $studentId) {
                    if (in_array($studentId, $existingIds, true)) {
                        continue;
                    }

                    AttendanceDetail::create([
                        'attendance_session_id' => $session->id,
                        'student_id' => $studentId,
                        'status' => 'Alpha',
                        'confirmed_by' => $confirmerId,
                        'confirmed_at' => $now,
                    ]);
                }
            }

            return $session->fresh(['schedule.kelas.course', 'details.student']);
        });
    }

    /**
     * Sinkronisasi status sesi otomatis:
     * - scheduled -> active saat waktu_mulai tercapai
     * - active/open/scheduled -> closed (+ Auto-Alpha) saat waktu_selesai terlewati
     */
    public function syncExpiredSessions(): int
    {
        $now = now();
        $updated = 0;

        $candidates = AttendanceSession::whereIn('status', ['scheduled', 'open', 'active'])
            ->where(function ($q) use ($now) {
                $q->where(function ($sub) use ($now) {
                    $sub->where('status', 'scheduled')
                        ->whereNotNull('waktu_mulai')
                        ->where('waktu_mulai', '<=', $now);
                })->orWhere(function ($sub) use ($now) {
                    $sub->whereNotNull('waktu_selesai')
                        ->where('waktu_selesai', '<=', $now);
                });
            })
            ->get();

        foreach ($candidates as $session) {
            if ($session->waktu_selesai && $session->waktu_selesai->lessThanOrEqualTo($now)) {
                $this->closeSession($session);
                $updated++;
            } elseif ($session->status === 'scheduled' && $session->waktu_mulai && $session->waktu_mulai->lessThanOrEqualTo($now)) {
                $session->update(['status' => 'active']);
                $updated++;
            }
        }

        return $updated;
    }
}
