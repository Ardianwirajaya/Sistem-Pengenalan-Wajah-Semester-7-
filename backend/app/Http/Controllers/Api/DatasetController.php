<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DatasetController extends Controller
{
    public function index()
    {
        return DB::table('face_datasets')->orderByDesc('id')->get();
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'name' => 'required|string|max:255',
            'file' => 'required|file|mimes:zip|max:204800',
            'source' => 'nullable|string|max:50',
            'notes' => 'nullable|string',
        ]);

        $path = $request->file('file')->store('datasets', 'minio');

        $id = DB::table('face_datasets')->insertGetId([
            'name' => $data['name'],
            'source' => $data['source'] ?? 'upload',
            'uploaded_by' => $request->user()->id,
            'image_count' => 0,
            'object_key' => $path,
            'notes' => $data['notes'] ?? null,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return response()->json(DB::table('face_datasets')->find($id), 201);
    }
}
