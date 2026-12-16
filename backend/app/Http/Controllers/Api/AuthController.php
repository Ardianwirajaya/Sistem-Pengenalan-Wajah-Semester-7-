<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Student;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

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

        if (! $user) {
            $student = Student::with('user')
                ->whereRaw('LOWER(TRIM(nim)) = ?', [$normalized])
                ->first();

            if ($student) {
                $user = $student->user ?: $student->ensureUserAccount();
            }
        }

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            $errorField = $request->has('login') ? 'login' : 'email';
            throw ValidationException::withMessages([
                $errorField => ['Email/NPM atau password salah.'],
            ]);
        }

        if (! $user->is_active) {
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
}
