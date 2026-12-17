<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Course;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use App\Models\AttendanceSession;
use App\Models\ClassSchedule;
use App\Models\Kelas;
use Illuminate\Support\Facades\DB;

class CourseController extends Controller
{
    public function index(Request $request)
    {
        $query = Course::query();

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where(function ($q) use ($search) {
                $q->where('name', 'ilike', "%{$search}%")
                    ->orWhere('code', 'ilike', "%{$search}%");
            });
        }

        return $query->orderBy('code')->get();
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'code' => 'required|string|max:20|unique:courses,code',
            'name' => 'required|string|max:255',
            'sks' => 'required|integer|min:1|max:10',
            'is_active' => 'sometimes|boolean',
        ]);

        $course = Course::create($data);

        return response()->json($course, 201);
    }

    public function show(Course $course)
    {
        return $course->load('classes');
    }

    public function update(Request $request, Course $course)
    {
        $data = $request->validate([
            'code' => ['sometimes', 'string', 'max:20', Rule::unique('courses', 'code')->ignore($course->id)],
            'name' => 'sometimes|string|max:255',
            'sks' => 'sometimes|integer|min:1|max:10',
            'is_active' => 'sometimes|boolean',
        ]);

        $course->update($data);

        return $course->fresh();
    }

    public function destroy(Course $course)
    {
        $classIds = $course->classes()->pluck('id');
        $scheduleIds = ClassSchedule::whereIn('class_id', $classIds)->pluck('id');

        AttendanceSession::whereIn('class_schedule_id', $scheduleIds)->delete();
        DB::table('class_student')->whereIn('class_id', $classIds)->delete();
        ClassSchedule::whereIn('class_id', $classIds)->delete();
        Kelas::whereIn('id', $classIds)->delete();

        $course->delete();

        return response()->json(['message' => 'Course deleted.']);
    }
}
