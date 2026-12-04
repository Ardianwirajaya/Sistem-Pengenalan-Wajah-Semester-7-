<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AttendanceSession extends Model
{
    protected $fillable = [
        'class_schedule_id',
        'date',
        'waktu_mulai',
        'batas_terlambat_menit',
        'waktu_selesai',
        'opened_by',
        'status',
        'closed_at',
    ];

    protected $casts = [
        'date' => 'date',
        'waktu_mulai' => 'datetime',
        'batas_terlambat_menit' => 'integer',
        'waktu_selesai' => 'datetime',
        'closed_at' => 'datetime',
    ];

    public function isOpen(): bool
    {
        return in_array($this->status, ['open', 'active'], true);
    }

    public function schedule()
    {
        return $this->belongsTo(ClassSchedule::class, 'class_schedule_id');
    }

    public function openedBy()
    {
        return $this->belongsTo(User::class, 'opened_by');
    }

    public function details()
    {
        return $this->hasMany(AttendanceDetail::class);
    }

    public function recognitionSessions()
    {
        return $this->hasMany(RecognitionSession::class);
    }
}
