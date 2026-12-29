<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\StudentController;
use App\Http\Controllers\Api\StudentFaceController;
use App\Http\Controllers\Api\StudentPortalController;
use App\Http\Controllers\Api\CourseController;
use App\Http\Controllers\Api\KelasController;
use App\Http\Controllers\Api\ClassScheduleController;
use App\Http\Controllers\Api\AttendanceSessionController;
use App\Http\Controllers\Api\RecognitionController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\DatasetController;

Route::post('/auth/login', [AuthController::class, 'login']);
Route::get('/student-faces/{studentFace}/image', [StudentFaceController::class, 'image'])
    ->name('student-faces.image');
Route::middleware('auth:sanctum')->group(function () {
    Route::get('/user', function (Request $request) {
        return $request->user()->load('student');
    });

    Route::post('/auth/logout', [AuthController::class, 'logout']);

    // Student Self-Service Portal
    Route::prefix('student')->group(function () {
        Route::get('/me/attendance', [StudentPortalController::class, 'attendance']);
        Route::post('/me/faces', [StudentPortalController::class, 'uploadFace']);
        Route::post('/change-password', [StudentPortalController::class, 'changePassword']);
    });

    // Student Faces (accessible by staff & student for their own record)
    Route::post('/students/{student}/faces', [StudentFaceController::class, 'store']);
    Route::get('/students/{student}/faces', [StudentFaceController::class, 'index']);
    Route::get('/student-faces/{studentFace}', [StudentFaceController::class, 'show']);
    Route::get('/student-faces/{studentFace}/url', [StudentFaceController::class, 'url']);
    Route::delete('/student-faces/{studentFace}', [StudentFaceController::class, 'destroy']);

    // Admin & Dosen only
    Route::middleware('role:admin,dosen')->group(function () {
        // Students
        Route::get('/students', [StudentController::class, 'index']);
        Route::post('/students', [StudentController::class, 'store']);
        Route::get('/students/{student}', [StudentController::class, 'show']);
        Route::match(['put', 'patch'], '/students/{student}', [StudentController::class, 'update']);
        Route::delete('/students/{student}', [StudentController::class, 'destroy']);

        // Courses
        Route::get('/courses', [CourseController::class, 'index']);
        Route::post('/courses', [CourseController::class, 'store']);
        Route::get('/courses/{course}', [CourseController::class, 'show']);
        Route::match(['put', 'patch'], '/courses/{course}', [CourseController::class, 'update']);
        Route::delete('/courses/{course}', [CourseController::class, 'destroy']);

        // Classes
        Route::get('/classes', [KelasController::class, 'index']);
        Route::post('/classes', [KelasController::class, 'store']);
        Route::get('/classes/{kelas}', [KelasController::class, 'show']);
        Route::match(['put', 'patch'], '/classes/{kelas}', [KelasController::class, 'update']);
        Route::delete('/classes/{kelas}', [KelasController::class, 'destroy']);
        Route::post('/classes/{kelas}/students', [KelasController::class, 'enrollStudents']);
        Route::delete('/classes/{kelas}/students/{student}', [KelasController::class, 'removeStudent']);

        // Class Schedules
        Route::get('/class-schedules', [ClassScheduleController::class, 'index']);
        Route::post('/class-schedules', [ClassScheduleController::class, 'store']);
        Route::get('/class-schedules/{classSchedule}', [ClassScheduleController::class, 'show']);
        Route::match(['put', 'patch'], '/class-schedules/{classSchedule}', [ClassScheduleController::class, 'update']);
        Route::delete('/class-schedules/{classSchedule}', [ClassScheduleController::class, 'destroy']);

        // Attendance Sessions
        Route::get('/attendance-sessions', [AttendanceSessionController::class, 'index']);
        Route::post('/attendance-sessions', [AttendanceSessionController::class, 'store']);
        Route::get('/attendance-sessions/{attendanceSession}', [AttendanceSessionController::class, 'show']);
        Route::patch('/attendance-sessions/{attendanceSession}', [AttendanceSessionController::class, 'updateStatus']);
        Route::post('/attendance-sessions/{attendanceSession}/close', [AttendanceSessionController::class, 'close']);

        // Recognitions
        Route::post('/recognitions', [RecognitionController::class, 'store']);
        Route::get('/recognitions/{recognition}', [RecognitionController::class, 'show']);
        Route::post('/recognitions/{recognition}/confirm', [RecognitionController::class, 'confirm']);

        // Reports & Analytics
        Route::get('/reports/attendance', [ReportController::class, 'attendance']);
        Route::get('/reports/summary', [ReportController::class, 'summary']);
        Route::get('/reports/export', [ReportController::class, 'export']);
        Route::get('/analytics/dashboard', [ReportController::class, 'summary']);

        // Dataset
        Route::get('/datasets', [DatasetController::class, 'index']);
        Route::post('/datasets', [DatasetController::class, 'store']);

        // User management (admin only)
        Route::middleware('role:admin')->group(function () {
            Route::get('/users', [AuthController::class, 'index']);
            Route::post('/auth/register', [AuthController::class, 'register']);
        });

        // User management (admin only)
        Route::middleware('role:admin')->group(function () {
            Route::get('/users', [AuthController::class, 'index']);
            Route::post('/auth/register', [AuthController::class, 'register']);
            Route::get('/users/{user}', [AuthController::class, 'show']);
            Route::match(['put', 'patch'], '/users/{user}', [AuthController::class, 'update']);
            Route::delete('/users/{user}', [AuthController::class, 'destroy']);
        });
    });
});
