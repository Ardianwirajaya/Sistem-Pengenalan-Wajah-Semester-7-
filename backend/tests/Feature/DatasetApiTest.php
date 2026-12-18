<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class DatasetApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_can_upload_dataset_zip(): void
    {
        Storage::fake('minio');

        User::create([
            'name' => 'Admin',
            'email' => 'dataset-admin@example.com',
            'password' => 'password',
            'role' => 'admin',
            'is_active' => true,
        ]);

        $token = $this->postJson('/api/auth/login', [
            'email' => 'dataset-admin@example.com',
            'password' => 'password',
        ])->json('token');

        $response = $this->withHeaders([
            'Authorization' => "Bearer $token",
            'Accept' => 'application/json',
        ])->post('/api/datasets', [
            'name' => 'Kelas IF-1A November',
            'file' => UploadedFile::fake()->create('dataset.zip', 100, 'application/zip'),
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('name', 'Kelas IF-1A November');

        $path = $response->json('object_key');
        $this->assertNotEmpty($path);
        Storage::disk('minio')->assertExists($path);

        $this->assertDatabaseHas('face_datasets', [
            'name' => 'Kelas IF-1A November',
            'object_key' => $path,
        ]);
    }
}
