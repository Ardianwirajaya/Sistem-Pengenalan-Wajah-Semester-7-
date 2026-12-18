<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Student;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Illuminate\Validation\Rule;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $data = $request->validate([
            'login' => 'required_without:email|string',
            'email' => 'required_without:login|string',
            'password' => 'required|string',
        ]);

        $identifier = trim((string) ($data['login'] ?? $data['email']));
        $normalized = mb_strtolower($identifier);

        $user = User::whereRaw('LOWER(TRIM(email)) = ?', [$normalized])->first();

        if (!$user) {
            $student = Student::with('user')
                ->whereRaw('LOWER(TRIM(nim)) = ?', [$normalized])
                ->first();

            if ($student) {
                $user = $student->user ?: $student->ensureUserAccount();
            }
        }

        if (!$user || !Hash::check($data['password'], $user->password)) {
            $errorField = $request->has('login') ? 'login' : 'email';
            throw ValidationException::withMessages([
                $errorField => ['Email/NPM atau password salah.'],
            ]);
        }

        if (!$user->is_active) {
            $errorField = $request->has('login') ? 'login' : 'email';
            throw ValidationException::withMessages([
                $errorField => ['Akun tidak aktif.'],
            ]);
        }

        $user->tokens()->delete();
        $token = $user->createToken('api-token')->plainTextToken;
        $user->load('student');

        return response()->json([
            'token' => $token,
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
                'student' => $user->student,
            ],
        ]);
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()?->delete();
        Auth::forgetGuards();

        return response()->json(['message' => 'Logged out.']);
    }

    public function register(Request $request)
    {
        $data = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|max:255|unique:users,email',
            'password' => 'required|string|min:6|confirmed',
            'role' => 'required|in:admin,dosen',
            'is_active' => 'sometimes|boolean',
        ]);

        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => $data['password'], // hashed cast on User model
            'role' => $data['role'],
            'is_active' => $data['is_active'] ?? true,
        ]);

        return response()->json([
            'message' => 'Akun berhasil dibuat.',
            'user' => $user,
        ], 201);
    }

    public function index(Request $request)
    {
        $query = User::query()->where('role', '!=', 'mahasiswa');

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where(function ($q) use ($search) {
                $q->where('name', 'ilike', "%{$search}%")
                    ->orWhere('email', 'ilike', "%{$search}%");
            });
        }

        return $query->orderBy('name')->get(['id', 'name', 'email', 'role', 'is_active', 'created_at']);
    }

    public function show(User $user)
    {
        return $user->only(['id', 'name', 'email', 'role', 'is_active', 'created_at', 'updated_at']);
    }

    public function update(Request $request, User $user)
    {
        $data = $request->validate([
            'name' => 'sometimes|required|string|max:255',
            'email' => ['sometimes', 'required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
            'role' => 'sometimes|in:admin,dosen',
            'is_active' => 'sometimes|boolean',
            'password' => 'sometimes|nullable|string|min:6|confirmed',
        ]);

        // Admin can't demote or deactivate themselves.
        if ($user->id === $request->user()->id) {
            if (isset($data['role']) && $data['role'] !== $user->role) {
                return response()->json([
                    'message' => 'Anda tidak dapat mengubah peran akun sendiri.',
                    'errors' => ['role' => ['Anda tidak dapat mengubah peran akun sendiri.']],
                ], 422);
            }
            if (array_key_exists('is_active', $data) && !$data['is_active']) {
                return response()->json([
                    'message' => 'Anda tidak dapat menonaktifkan akun sendiri.',
                    'errors' => ['is_active' => ['Anda tidak dapat menonaktifkan akun sendiri.']],
                ], 422);
            }
        }

        // Never leave the system without an active admin.
        $wouldRemoveAdmin = $user->role === 'admin' && $user->is_active
            && ((isset($data['role']) && $data['role'] !== 'admin')
                || (array_key_exists('is_active', $data) && !$data['is_active']));

        if ($wouldRemoveAdmin) {
            $otherAdmins = User::where('role', 'admin')
                ->where('is_active', true)
                ->where('id', '!=', $user->id)
                ->count();

            if ($otherAdmins === 0) {
                return response()->json([
                    'message' => 'Minimal harus ada satu admin aktif.',
                    'errors' => ['role' => ['Minimal harus ada satu admin aktif.']],
                ], 422);
            }
        }

        if (!array_key_exists('password', $data) || empty($data['password'])) {
            unset($data['password']);
        }

        $user->update($data);

        return response()->json([
            'message' => 'Akun diperbarui.',
            'user' => $user->fresh(),
        ]);
    }

    public function destroy(Request $request, User $user)
    {
        if ($user->id === $request->user()->id) {
            return response()->json([
                'message' => 'Anda tidak dapat menghapus akun sendiri.',
                'errors' => ['user' => ['Anda tidak dapat menghapus akun sendiri.']],
            ], 422);
        }

        if ($user->role === 'admin' && $user->is_active) {
            $otherAdmins = User::where('role', 'admin')
                ->where('is_active', true)
                ->where('id', '!=', $user->id)
                ->count();

            if ($otherAdmins === 0) {
                return response()->json([
                    'message' => 'Minimal harus ada satu admin aktif.',
                    'errors' => ['user' => ['Minimal harus ada satu admin aktif.']],
                ], 422);
            }
        }

        $user->delete(); // soft delete via SoftDeletes trait

        return response()->json(['message' => 'Akun dihapus.']);
    }
}
