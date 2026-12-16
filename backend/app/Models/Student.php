<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\Hash;

class Student extends Model
{
    use SoftDeletes;

    protected $fillable = ['user_id', 'nim', 'name', 'email', 'program_study', 'is_active'];
    protected $casts = ['is_active' => 'boolean'];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function faces()
    {
        return $this->hasMany(StudentFace::class);
    }

    public function attendanceDetails()
    {
        return $this->hasMany(AttendanceDetail::class);
    }

    public function classes()
    {
        return $this->belongsToMany(Kelas::class, 'class_student', 'student_id', 'class_id')
            ->withTimestamps();
    }

    /**
     * Ensure this student has a linked User account with role 'mahasiswa' and default password = NPM/NIM.
     */
    public function ensureUserAccount(bool $resetPasswordToNim = false): User
    {
        $nim = trim($this->nim);
        $isActive = (bool) ($this->is_active ?? true);

        if ($this->user) {
            $updates = [
                'name' => $this->name,
                'role' => 'mahasiswa',
                'is_active' => $isActive,
            ];
            if ($resetPasswordToNim) {
                $updates['password'] = Hash::make($nim);
            }
            $this->user->update($updates);

            return $this->user->fresh();
        }

        $candidateEmail = $this->email ? trim($this->email) : "{$nim}@student.local";
        $existingUser = User::whereRaw('LOWER(email) = ?', [mb_strtolower($candidateEmail)])->first();

        if ($existingUser && $existingUser->role === 'mahasiswa' && ! $existingUser->student) {
            $existingUser->update([
                'name' => $this->name,
                'is_active' => $isActive,
                ...($resetPasswordToNim ? ['password' => Hash::make($nim)] : []),
            ]);
            $this->update(['user_id' => $existingUser->id]);

            return $existingUser->fresh();
        }

        if ($existingUser) {
            $candidateEmail = "{$nim}@student.local";
            if (User::whereRaw('LOWER(email) = ?', [mb_strtolower($candidateEmail)])->exists()) {
                $candidateEmail = "{$nim}-{$this->id}@student.local";
            }
        }

        $user = User::create([
            'name' => $this->name,
            'email' => $candidateEmail,
            'password' => Hash::make($nim),
            'role' => 'mahasiswa',
            'is_active' => $isActive,
        ]);

        $this->update(['user_id' => $user->id]);

        return $user;
    }
}
