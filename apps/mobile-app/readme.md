# Mobile App — Sistem Pengenalan Wajah Mahasiswa (FacePresensi AI)

Aplikasi Front End mobile berbasis **React Native (Expo SDK 58 + TypeScript)** yang memiliki paritas fitur penuh dengan `apps/admin-web` dan terhubung langsung ke REST API Laravel (`backend/`) serta AI Service (`ai-service/`) menggunakan **Laravel Sanctum Bearer Token** (cara koneksi yang sama dengan `admin-web`).

## Fitur Utama

1. **Autentikasi, Deteksi Host Otomatis & Cek Koneksi (`src/screens/AuthScreen.tsx`, `src/screens/SettingsScreen.tsx`, `src/context/AuthContext.tsx`)**
   - Login dengan Email (Admin/Dosen) atau NPM (Mahasiswa) melalui `POST /api/auth/login`, atau tempel **Bearer Token / API Key** (`GET /api/user`).
   - Cache query dikelola oleh **TanStack Query** (`QueryClientProvider`) dan otomatis dibersihkan saat login/logout/401.
   - Resolusi URL otomatis:
     - **Expo Web**: `http://127.0.0.1:8000/api` & AI `http://127.0.0.1:8001` (sama persis dengan `admin-web`).
     - **Expo Go (HP Fisik)**: otomatis mendeteksi IP LAN host bundler Expo (`http://<IP-LAN>:8000/api` & `:8001`), plus preset USB (`adb reverse`), Android Emulator (`10.0.2.2`), dan tombol **Uji Koneksi Backend & AI** (`/up`, `/api/user`, `/health`).

2. **Dashboard Analitik (`src/screens/DashboardScreen.tsx`)**
   - 4 kartu KPI (Total Mahasiswa, Kehadiran Rata-Rata, AI Face Engine, Sesi Presensi), grafik tren kehadiran per sesi, peringatan kehadiran `< 75%`, akses cepat, dan daftar sesi terbaru.

3. **Kamera Presensi Biometrik — 3 Mode (`src/screens/AttendanceScreen.tsx`, `src/components/LiveBiometricCamera.tsx`)**
   - **Kamera Live (Auto-Scan 5 Detik + Liveness)**: menggunakan `expo-camera` (`CameraView`) dengan loop preview (`record: false`), majority voting, evaluasi liveness (`ear`, `blink_detected`, `yaw`, `pitch`), indikator progres real-time, serta pencatatan otomatis (`record: true, auto_record: true`).
   - **Upload Foto (2 Langkah)**: pilih foto galeri/kamera -> **Proses & Kenali Wajah** (`record: false`) -> tampilkan skor & kandidat -> **Catat Kehadiran** (`record: true, auto_record: true`).
   - **Validasi Manual**: deteksi multi-wajah dengan polling (`GET /api/recognitions/{id}`), koreksi mahasiswa, ubah status (`Hadir`/`Telat`/`Izin`/`Alpha`), dan konfirmasi (`POST /api/recognitions/{id}/confirm`).
   - Mendukung buka sesi baru (`POST /api/attendance-sessions`) dan tutup sesi Auto-Alpha (`POST /api/attendance-sessions/{id}/close`).

4. **Mahasiswa & Registrasi Wajah (`src/screens/StudentsScreen.tsx`)**
   - CRUD mahasiswa (`GET/POST/PUT/DELETE /api/students`), detail galeri foto wajah, refresh signed URL, hapus foto, dan tab **Registrasi Wajah** cepat untuk mahasiswa terdaftar atau mahasiswa baru.

5. **Rekap & Laporan (`src/screens/ReportsScreen.tsx`)**
   - Filter riwayat sesi, detail log scan, rekap per kelas/jadwal, dan ekspor CSV (`GET /api/reports/export`).

6. **Akademik & Jadwal (`src/screens/AcademicScreen.tsx`)**
   - CRUD Mata Kuliah, Kelas, dan Jadwal Kelas.

7. **Pengelolaan Akun Admin (`src/screens/UsersScreen.tsx`)**
   - Khusus role `admin`: daftar, pencarian, tambah (`POST /api/auth/register`), edit (`PUT /api/users/{id}`), dan hapus (`DELETE /api/users/{id}`) akun admin/dosen.

8. **Portal Mahasiswa (`src/screens/StudentPortalScreen.tsx`)**
   - Khusus role `mahasiswa`: ringkasan kehadiran pribadi, unggah/perbarui foto wajah (`POST /api/student/me/faces`), riwayat presensi, dan ubah password (`POST /api/student/change-password`).

## Cara Menjalankan

### 1. Jalankan Service Docker, Backend, dan AI Service

Dari root repository (atau gunakan `script/start-dev.bat`):

```bash
docker compose up -d --wait
cd backend
php artisan serve --host=0.0.0.0 --port=8000
```

Di terminal lain untuk AI Service:

```bash
cd ai-service
py api.py
```

> `php artisan serve --host=0.0.0.0 --port=8000` dan `ai-service/api.py` (`host=0.0.0.0`) menerima koneksi dari `127.0.0.1` (`admin-web` & Expo Web), `10.0.2.2` (Android Emulator), maupun IP LAN Wi-Fi (HP fisik via Expo Go).

### 2. Jalankan Aplikasi Mobile

```bash
cd apps/mobile-app
npm install
npx expo start
```

Pilihan target tampilan:
- **Expo Go (HP Android / iOS)**: pastikan HP & laptop satu jaringan Wi-Fi, pindai QR code dari terminal. Aplikasi otomatis mendeteksi IP LAN laptop untuk mengakses port `8000` dan `8001`.
- **Android Emulator**: tekan `a` di terminal Expo (preset `http://10.0.2.2:8000/api`).
- **Web Preview**: tekan `w` atau `npm run web` (default `http://127.0.0.1:8000/api`).

## Akun Demo

- **Admin**: `admin@example.com` / `password`
- **Dosen**: `budi@example.com` / `password`
- **Mahasiswa**: `2025005` / `2025005`
