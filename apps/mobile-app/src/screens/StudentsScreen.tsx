import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  createStudent,
  deleteStudent,
  deleteStudentFace,
  getStudentFaces,
  getStudents,
  refreshStudentFaceUrl,
  updateStudent,
  uploadStudentFace,
  type PaginatedResponse,
  type PhotoAsset,
  type Student,
  type StudentFace,
} from '../api/client';
import { LiveCameraCapture } from '../components/LiveCameraCapture';
import { ActionButton, Banner, COLORS, Card, SectionTitle, StatusBadge } from '../components/Ui';
import { confirmAction, formatError, pickImageAsset } from '../utils/media';

export function StudentsScreen({
  initialSegment = 'list',
}: {
  initialSegment?: 'list' | 'register';
}) {
  const [segment, setSegment] = useState<'list' | 'register'>(initialSegment);

  useEffect(() => {
    setSegment(initialSegment);
  }, [initialSegment]);

  // --- Segment 1: Daftar Mahasiswa ---
  const [studentsPage, setStudentsPage] = useState<PaginatedResponse<Student> | null>(null);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'true' | 'false'>('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [faces, setFaces] = useState<StudentFace[]>([]);
  const [loadingFaces, setLoadingFaces] = useState(false);
  const [confirmDeleteFaceId, setConfirmDeleteFaceId] = useState<number | null>(null);

  // Detail face upload state
  const [detailFaceAsset, setDetailFaceAsset] = useState<PhotoAsset | null>(null);
  const [detailIsPrimary, setDetailIsPrimary] = useState(true);

  // Create / Edit student modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [nim, setNim] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [programStudy, setProgramStudy] = useState('Informatika');
  const [isActive, setIsActive] = useState(true);

  // --- Segment 2: Registrasi Wajah Cepat (RegisterFacePage parity) ---
  const [regMode, setRegMode] = useState<'existing' | 'new'>('existing');
  const [regSearch, setRegSearch] = useState('');
  const [regStudents, setRegStudents] = useState<Student[]>([]);
  const [regSelectedStudentId, setRegSelectedStudentId] = useState<number | null>(null);
  const [regLoadingStudents, setRegLoadingStudents] = useState(false);
  const [regNim, setRegNim] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regProgramStudy, setRegProgramStudy] = useState('Informatika');
  const [regPhotoMode, setRegPhotoMode] = useState<'camera' | 'upload'>('camera');
  const [regAsset, setRegAsset] = useState<PhotoAsset | null>(null);
  const [regIsPrimary, setRegIsPrimary] = useState(true);
  const [regFaces, setRegFaces] = useState<StudentFace[]>([]);
  const [regLoadingFaces, setRegLoadingFaces] = useState(false);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStudents = useCallback(async () => {
    try {
      setError(null);
      const res = await getStudents({
        search: search.trim() || undefined,
        is_active: activeFilter === 'all' ? undefined : activeFilter,
        per_page: 10,
        page,
      });
      setStudentsPage(res);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [search, activeFilter, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadStudents();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadStudents]);

  const loadRegStudents = useCallback(async (q = '') => {
    setRegLoadingStudents(true);
    try {
      const res = await getStudents({ search: q.trim() || undefined, per_page: 50 });
      setRegStudents(res.data);
      setRegSelectedStudentId((prev) => {
        if (prev && res.data.some((s) => s.id === prev)) return prev;
        return res.data[0]?.id ?? null;
      });
    } catch (err) {
      setError(formatError(err));
    } finally {
      setRegLoadingStudents(false);
    }
  }, []);

  useEffect(() => {
    if (segment === 'register') {
      const timer = setTimeout(() => {
        loadRegStudents(regSearch);
      }, 200);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [segment, regSearch, loadRegStudents]);

  const loadRegFaces = useCallback(async (studentId: number) => {
    setRegLoadingFaces(true);
    try {
      const list = await getStudentFaces(studentId);
      setRegFaces(list);
    } catch {
      setRegFaces([]);
    } finally {
      setRegLoadingFaces(false);
    }
  }, []);

  useEffect(() => {
    if (segment === 'register' && regMode === 'existing' && regSelectedStudentId) {
      loadRegFaces(regSelectedStudentId);
    } else {
      setRegFaces([]);
    }
  }, [segment, regMode, regSelectedStudentId, loadRegFaces]);

  async function openStudentDetail(student: Student) {
    setSelectedStudent(student);
    setDetailFaceAsset(null);
    setConfirmDeleteFaceId(null);
    setError(null);
    setNotice(null);
    setLoadingFaces(true);
    try {
      const list = await getStudentFaces(student.id);
      setFaces(list);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoadingFaces(false);
    }
  }

  function openCreateModal() {
    setEditingId(null);
    setNim('');
    setName('');
    setEmail('');
    setProgramStudy('Informatika');
    setIsActive(true);
    setError(null);
    setFormOpen(true);
  }

  function openEditModal(student: Student) {
    setEditingId(student.id);
    setNim(student.nim);
    setName(student.name);
    setEmail(student.email ?? '');
    setProgramStudy(student.program_study);
    setIsActive(student.is_active);
    setError(null);
    setFormOpen(true);
  }

  async function handleSaveStudent() {
    if (!nim.trim() || !name.trim() || !programStudy.trim()) {
      setError('NPM, Nama, dan Program Studi wajib diisi.');
      return;
    }
    setBusy('save-student');
    setError(null);
    try {
      const payload = {
        nim: nim.trim(),
        name: name.trim(),
        email: email.trim() ? email.trim() : null,
        program_study: programStudy.trim(),
        is_active: isActive,
      };
      if (editingId !== null) {
        const updated = await updateStudent(editingId, payload);
        if (selectedStudent?.id === editingId) {
          setSelectedStudent(updated);
        }
        setNotice('Data mahasiswa berhasil diperbarui.');
      } else {
        await createStudent(payload);
        setNotice('Mahasiswa baru berhasil ditambahkan (akun NPM otomatis dibuat).');
      }
      setFormOpen(false);
      loadStudents();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  function handleDeleteStudent(student: Student) {
    confirmAction(
      'Hapus Mahasiswa',
      `Hapus mahasiswa "${student.name}" (${student.nim})? Data terkait akan dihapus permanen.`,
      async () => {
        setBusy('delete-student');
        setError(null);
        setNotice(null);
        try {
          await deleteStudent(student.id);
          if (selectedStudent?.id === student.id) {
            setSelectedStudent(null);
          }
          setNotice(`Mahasiswa ${student.name} berhasil dihapus.`);
          loadStudents();
        } catch (err) {
          setError(formatError(err));
        } finally {
          setBusy(null);
        }
      },
    );
  }

  async function handleToggleActive(student: Student) {
    setBusy('toggle-active');
    setError(null);
    try {
      const updated = await updateStudent(student.id, { is_active: !student.is_active });
      setSelectedStudent(updated);
      setNotice(`Status mahasiswa diubah menjadi ${updated.is_active ? 'AKTIF' : 'NONAKTIF'}.`);
      loadStudents();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handlePickFace(target: 'detail' | 'register', source: 'camera' | 'library') {
    setError(null);
    const { asset, error: pickErr } = await pickImageAsset(source);
    if (pickErr) {
      setError(pickErr);
      return;
    }
    if (asset) {
      if (target === 'detail') setDetailFaceAsset(asset);
      else setRegAsset(asset);
    }
  }

  async function handleUploadDetailFace() {
    if (!selectedStudent || !detailFaceAsset) return;
    setBusy('upload-face');
    setError(null);
    setNotice(null);
    try {
      await uploadStudentFace(selectedStudent.id, detailFaceAsset, detailIsPrimary);
      const updatedFaces = await getStudentFaces(selectedStudent.id);
      setFaces(updatedFaces);
      setDetailFaceAsset(null);
      setNotice('Foto wajah berhasil didaftarkan & disinkronkan ke AI Service!');
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleRegisterSubmit() {
    if (!regAsset) {
      setError('Ambil foto dari kamera atau pilih foto dari galeri terlebih dahulu.');
      return;
    }
    setBusy('register-face');
    setError(null);
    setNotice(null);
    try {
      let targetStudentId = regSelectedStudentId;
      if (regMode === 'new') {
        if (!regNim.trim() || !regName.trim() || !regProgramStudy.trim()) {
          setError('NPM, Nama Lengkap, dan Program Studi wajib diisi.');
          setBusy(null);
          return;
        }
        const created = await createStudent({
          nim: regNim.trim(),
          name: regName.trim(),
          email: regEmail.trim() || null,
          program_study: regProgramStudy.trim(),
          is_active: true,
        });
        targetStudentId = created.id;
        setRegStudents((prev) => [created, ...prev]);
        setRegSelectedStudentId(created.id);
        setRegMode('existing');
        setRegNim('');
        setRegName('');
        setRegEmail('');
      } else if (!targetStudentId) {
        setError('Pilih mahasiswa terlebih dahulu.');
        setBusy(null);
        return;
      }

      await uploadStudentFace(targetStudentId, regAsset, regIsPrimary);
      setNotice('Foto wajah berhasil didaftarkan & disinkronkan ke AI Service!');
      setRegAsset(null);
      await loadRegFaces(targetStudentId);
      loadStudents();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleRefreshUrl(faceId: number, target: 'detail' | 'register') {
    setBusy(`refresh-${faceId}`);
    setError(null);
    try {
      const { url } = await refreshStudentFaceUrl(faceId);
      const updater = (prev: StudentFace[]) => prev.map((f) => (f.id === faceId ? { ...f, url } : f));
      if (target === 'detail') setFaces(updater);
      else setRegFaces(updater);
      setNotice('Signed URL foto berhasil diperbarui.');
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleDeleteFace(faceId: number, target: 'detail' | 'register') {
    setBusy(`delete-${faceId}`);
    setError(null);
    try {
      await deleteStudentFace(faceId);
      const updater = (prev: StudentFace[]) => prev.filter((f) => f.id !== faceId);
      if (target === 'detail') setFaces(updater);
      else setRegFaces(updater);
      setConfirmDeleteFaceId(null);
      setNotice('Foto wajah berhasil dihapus.');
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  const studentModal = (
    <Modal visible={formOpen} animationType="slide" transparent onRequestClose={() => setFormOpen(false)}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.rowBetween}>
            <Text style={styles.modalTitle}>
              {editingId !== null ? 'Edit Mahasiswa' : 'Tambah Mahasiswa Baru'}
            </Text>
            <Pressable onPress={() => setFormOpen(false)} hitSlop={8}>
              <Text style={styles.closeText}>Tutup</Text>
            </Pressable>
          </View>

          <Banner message={error} tone="error" onDismiss={() => setError(null)} />

          <Text style={styles.fieldLabel}>NPM *</Text>
          <TextInput
            value={nim}
            onChangeText={setNim}
            placeholder="2025016"
            style={styles.input}
            autoCapitalize="none"
          />

          <Text style={styles.fieldLabel}>Nama Lengkap *</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Nama Mahasiswa" style={styles.input} />

          <Text style={styles.fieldLabel}>Email (Opsional)</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="mahasiswa@student.example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Program Studi *</Text>
          <TextInput
            value={programStudy}
            onChangeText={setProgramStudy}
            placeholder="Informatika"
            style={styles.input}
          />

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Status Mahasiswa Aktif</Text>
            <Switch value={isActive} onValueChange={setIsActive} />
          </View>

          <ActionButton
            title={editingId !== null ? 'Simpan Perubahan' : 'Simpan Mahasiswa'}
            loading={busy === 'save-student'}
            onPress={handleSaveStudent}
            style={styles.saveBtn}
          />
        </View>
      </View>
    </Modal>
  );

  // --- Detail View ---
  if (segment === 'list' && selectedStudent) {
    return (
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => setSelectedStudent(null)} style={styles.backBtn}>
          <Text style={styles.backBtnText}>← Kembali ke Daftar Mahasiswa</Text>
        </Pressable>

        <Banner message={error} tone="error" onDismiss={() => setError(null)} />
        <Banner message={notice} tone="success" onDismiss={() => setNotice(null)} />

        <Card>
          <View style={styles.rowBetween}>
            <Text style={styles.nimText}>NPM {selectedStudent.nim}</Text>
            <StatusBadge status={selectedStudent.is_active ? 'active' : 'inactive'} />
          </View>
          <Text style={styles.studentTitle}>{selectedStudent.name}</Text>
          <Text style={styles.metaText}>{selectedStudent.program_study}</Text>
          {selectedStudent.email ? <Text style={styles.metaText}>{selectedStudent.email}</Text> : null}

          <View style={styles.actionRow}>
            <ActionButton
              title="Edit"
              variant="outline"
              onPress={() => openEditModal(selectedStudent)}
              style={styles.flex1}
            />
            <ActionButton
              title={selectedStudent.is_active ? 'Nonaktifkan' : 'Aktifkan'}
              variant="secondary"
              loading={busy === 'toggle-active'}
              onPress={() => handleToggleActive(selectedStudent)}
              style={styles.flex1}
            />
            <ActionButton
              title="Hapus"
              variant="danger"
              loading={busy === 'delete-student'}
              onPress={() => handleDeleteStudent(selectedStudent)}
              style={styles.flex1}
            />
          </View>
        </Card>

        <SectionTitle
          title="Registrasi Foto Wajah Baru"
          subtitle="Unggah foto wajah jelas untuk pencocokan identitas mahasiswa"
        />
        <Card>
          <View style={styles.actionRow}>
            <ActionButton
              title="Ambil Kamera"
              variant="outline"
              onPress={() => handlePickFace('detail', 'camera')}
              style={styles.flex1}
            />
            <ActionButton
              title="Pilih Galeri"
              variant="outline"
              onPress={() => handlePickFace('detail', 'library')}
              style={styles.flex1}
            />
          </View>

          {detailFaceAsset ? (
            <Image source={{ uri: detailFaceAsset.uri }} style={styles.facePreview} resizeMode="cover" />
          ) : null}

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Jadikan Foto Utama (is_primary)</Text>
            <Switch value={detailIsPrimary} onValueChange={setDetailIsPrimary} />
          </View>

          <ActionButton
            title="Unggah & Sinkronkan Wajah"
            disabled={!detailFaceAsset}
            loading={busy === 'upload-face'}
            onPress={handleUploadDetailFace}
            style={styles.saveBtn}
          />
        </Card>

        <SectionTitle
          title={`Galeri Foto Wajah (${faces.length})`}
          subtitle="Signed URL MinIO berlaku 15 menit"
        />
        {loadingFaces ? (
          <ActivityIndicator size="small" color={COLORS.primary} style={styles.loader} />
        ) : faces.length === 0 ? (
          <Card>
            <Text style={styles.mutedInfo}>Belum ada foto wajah terdaftar untuk mahasiswa ini.</Text>
          </Card>
        ) : (
          faces.map((face) => (
            <Card key={face.id}>
              {face.url ? (
                <Image source={{ uri: face.url }} style={styles.faceImage} resizeMode="cover" />
              ) : (
                <View style={styles.facePlaceholder}>
                  <Text style={styles.mutedInfo}>URL foto belum dimuat</Text>
                </View>
              )}

              <View style={[styles.rowBetween, { marginTop: 10 }]}>
                <View style={styles.badgeGroup}>
                  {face.is_primary ? <StatusBadge status="primary" label="PRIMARY" /> : null}
                  <Text style={styles.metaText}>
                    Embedding: {face.embedding ? 'Tersedia' : 'Belum diproses AI'}
                  </Text>
                </View>
              </View>

              <View style={styles.actionRow}>
                <ActionButton
                  title="Perbarui URL"
                  variant="outline"
                  loading={busy === `refresh-${face.id}`}
                  onPress={() => handleRefreshUrl(face.id, 'detail')}
                  style={styles.flex1}
                />
                {confirmDeleteFaceId === face.id ? (
                  <>
                    <ActionButton
                      title="Yakin Hapus"
                      variant="danger"
                      loading={busy === `delete-${face.id}`}
                      onPress={() => handleDeleteFace(face.id, 'detail')}
                      style={styles.flex1}
                    />
                    <ActionButton
                      title="Batal"
                      variant="outline"
                      onPress={() => setConfirmDeleteFaceId(null)}
                      style={styles.flex1}
                    />
                  </>
                ) : (
                  <ActionButton
                    title="Hapus"
                    variant="danger"
                    onPress={() => setConfirmDeleteFaceId(face.id)}
                    style={styles.flex1}
                  />
                )}
              </View>
            </Card>
          ))
        )}

        {studentModal}
      </ScrollView>
    );
  }

  const students = studentsPage?.data ?? [];

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            if (segment === 'list') loadStudents();
            else loadRegStudents(regSearch);
          }}
        />
      }
    >
      {/* Top Segment Toggle */}
      <View style={styles.segmentRow}>
        <Pressable
          onPress={() => setSegment('list')}
          style={[styles.segmentBtn, segment === 'list' && styles.segmentBtnActive]}
        >
          <Text style={[styles.segmentText, segment === 'list' && styles.segmentTextActive]}>
            Daftar Mahasiswa
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setSegment('register')}
          style={[styles.segmentBtn, segment === 'register' && styles.segmentBtnActive]}
        >
          <Text style={[styles.segmentText, segment === 'register' && styles.segmentTextActive]}>
            Registrasi Wajah
          </Text>
        </Pressable>
      </View>

      <Banner message={error} tone="error" onDismiss={() => setError(null)} />
      <Banner message={notice} tone="success" onDismiss={() => setNotice(null)} />

      {segment === 'list' ? (
        <>
          <View style={styles.topControls}>
            <TextInput
              value={search}
              onChangeText={(txt) => {
                setSearch(txt);
                setPage(1);
              }}
              placeholder="Cari nama atau NPM..."
              style={[styles.input, styles.searchInput]}
              autoCapitalize="none"
            />
            <ActionButton title="+ Tambah" onPress={openCreateModal} style={styles.addBtn} />
          </View>

          <View style={styles.filterChipRow}>
            {(
              [
                { value: 'all', label: 'Semua Status' },
                { value: 'true', label: 'Aktif' },
                { value: 'false', label: 'Nonaktif' },
              ] as const
            ).map((opt) => {
              const active = activeFilter === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => {
                    setActiveFilter(opt.value);
                    setPage(1);
                  }}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <SectionTitle
            title="Mahasiswa & Wajah"
            subtitle="Ketuk mahasiswa untuk mengelola data & galeri foto wajah"
          />

          {loading ? (
            <ActivityIndicator size="large" color={COLORS.primary} style={styles.loader} />
          ) : students.length === 0 ? (
            <Card>
              <Text style={styles.mutedInfo}>Tidak ada mahasiswa ditemukan.</Text>
            </Card>
          ) : (
            students.map((s) => (
              <Pressable key={s.id} onPress={() => openStudentDetail(s)}>
                <Card>
                  <View style={styles.rowBetween}>
                    <Text style={styles.nimText}>NPM {s.nim}</Text>
                    <StatusBadge status={s.is_active ? 'active' : 'inactive'} />
                  </View>
                  <Text style={styles.studentTitle}>{s.name}</Text>
                  <Text style={styles.metaText}>{s.program_study}</Text>
                  {s.email ? <Text style={styles.metaText}>{s.email}</Text> : null}
                </Card>
              </Pressable>
            ))
          )}

          {studentsPage && studentsPage.last_page > 1 ? (
            <Card style={styles.paginationCard}>
              <Text style={styles.paginationInfo}>
                Halaman {studentsPage.current_page} dari {studentsPage.last_page} · Total{' '}
                {studentsPage.total} mahasiswa
              </Text>
              <View style={styles.actionRow}>
                <ActionButton
                  title="Sebelumnya"
                  variant="outline"
                  disabled={page <= 1}
                  onPress={() => setPage((p) => Math.max(1, p - 1))}
                  style={styles.flex1}
                />
                <ActionButton
                  title="Berikutnya"
                  variant="outline"
                  disabled={page >= studentsPage.last_page}
                  onPress={() => setPage((p) => p + 1)}
                  style={styles.flex1}
                />
              </View>
            </Card>
          ) : null}
        </>
      ) : (
        /* Segment 2: Registrasi Wajah Baru */
        <>
          <SectionTitle
            title="Registrasi Wajah Baru"
            subtitle="Daftarkan mahasiswa & unggah foto wajah ke MinIO dan cache AI"
          />

          <Card>
            <View style={styles.segmentRow}>
              <Pressable
                onPress={() => setRegMode('existing')}
                style={[styles.segmentBtn, regMode === 'existing' && styles.segmentBtnActive]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    regMode === 'existing' && styles.segmentTextActive,
                  ]}
                >
                  Mahasiswa Terdaftar
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setRegMode('new')}
                style={[styles.segmentBtn, regMode === 'new' && styles.segmentBtnActive]}
              >
                <Text style={[styles.segmentText, regMode === 'new' && styles.segmentTextActive]}>
                  + Mahasiswa Baru
                </Text>
              </Pressable>
            </View>

            {regMode === 'existing' ? (
              <View>
                <TextInput
                  value={regSearch}
                  onChangeText={setRegSearch}
                  placeholder="Cari nama atau NPM..."
                  style={styles.input}
                  autoCapitalize="none"
                />
                <Text style={styles.fieldLabel}>Pilih Mahasiswa</Text>
                {regLoadingStudents ? (
                  <ActivityIndicator size="small" color={COLORS.primary} style={styles.loader} />
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.studentChipScroll}
                  >
                    {regStudents.map((s) => {
                      const active = regSelectedStudentId === s.id;
                      return (
                        <Pressable
                          key={s.id}
                          onPress={() => setRegSelectedStudentId(s.id)}
                          style={[styles.studentChip, active && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {s.nim} — {s.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </View>
            ) : (
              <View>
                <Text style={styles.fieldLabel}>NPM *</Text>
                <TextInput
                  value={regNim}
                  onChangeText={setRegNim}
                  placeholder="2025099"
                  style={styles.input}
                  autoCapitalize="none"
                />
                <Text style={styles.fieldLabel}>Nama Lengkap *</Text>
                <TextInput
                  value={regName}
                  onChangeText={setRegName}
                  placeholder="Nama Mahasiswa"
                  style={styles.input}
                />
                <Text style={styles.fieldLabel}>Email (Opsional)</Text>
                <TextInput
                  value={regEmail}
                  onChangeText={setRegEmail}
                  placeholder="mahasiswa@student.example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={styles.input}
                />
                <Text style={styles.fieldLabel}>Program Studi *</Text>
                <TextInput
                  value={regProgramStudy}
                  onChangeText={setRegProgramStudy}
                  placeholder="Informatika"
                  style={styles.input}
                />
              </View>
            )}

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Jadikan Foto Utama (is_primary)</Text>
              <Switch value={regIsPrimary} onValueChange={setRegIsPrimary} />
            </View>
          </Card>

          <Card>
            <View style={styles.segmentRow}>
              <Pressable
                onPress={() => setRegPhotoMode('camera')}
                style={[styles.segmentBtn, regPhotoMode === 'camera' && styles.segmentBtnActive]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    regPhotoMode === 'camera' && styles.segmentTextActive,
                  ]}
                >
                  Ambil dari Kamera
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setRegPhotoMode('upload')}
                style={[styles.segmentBtn, regPhotoMode === 'upload' && styles.segmentBtnActive]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    regPhotoMode === 'upload' && styles.segmentTextActive,
                  ]}
                >
                  Upload File Foto
                </Text>
              </Pressable>
            </View>

            {regPhotoMode === 'camera' ? (
              <LiveCameraCapture
                showCaptureButton
                captureLabel="Tangkap Foto Wajah"
                onCapture={(asset) => {
                  setRegAsset(asset);
                  setError(null);
                }}
              />
            ) : (
              <ActionButton
                title={regAsset ? 'Ganti File Foto Wajah' : 'Pilih File Foto (JPG / PNG)'}
                variant="outline"
                onPress={() => handlePickFace('register', 'library')}
              />
            )}

            {regAsset ? (
              <View>
                <Image source={{ uri: regAsset.uri }} style={styles.facePreview} resizeMode="cover" />
                <Pressable onPress={() => setRegAsset(null)} style={styles.clearPreviewBtn}>
                  <Text style={styles.clearPreviewText}>Hapus Preview</Text>
                </Pressable>
              </View>
            ) : null}

            <ActionButton
              title="Simpan Registrasi Wajah"
              disabled={!regAsset}
              loading={busy === 'register-face'}
              onPress={handleRegisterSubmit}
              style={styles.saveBtn}
            />
          </Card>

          {regMode === 'existing' && regSelectedStudentId ? (
            <Card>
              <View style={styles.rowBetween}>
                <Text style={styles.cardHeading}>
                  Galeri Foto Wajah ({regFaces.length})
                </Text>
                <Pressable onPress={() => loadRegFaces(regSelectedStudentId)}>
                  <Text style={styles.refreshLink}>Muat Ulang</Text>
                </Pressable>
              </View>
              {regLoadingFaces ? (
                <ActivityIndicator size="small" color={COLORS.primary} style={styles.loader} />
              ) : regFaces.length === 0 ? (
                <Text style={styles.mutedInfo}>Mahasiswa ini belum memiliki foto wajah terdaftar.</Text>
              ) : (
                regFaces.map((face) => (
                  <View key={face.id} style={styles.regFaceRow}>
                    {face.url ? (
                      <Image source={{ uri: face.url }} style={styles.regFaceThumb} />
                    ) : (
                      <View style={styles.regFaceThumb} />
                    )}
                    <View style={styles.flex1}>
                      <Text style={styles.studentTitle}>Face #{face.id}</Text>
                      {face.is_primary ? <StatusBadge status="primary" label="PRIMARY" /> : null}
                    </View>
                    <Pressable
                      onPress={() => handleRefreshUrl(face.id, 'register')}
                      style={styles.iconTextBtn}
                    >
                      <Text style={styles.refreshLink}>URL</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleDeleteFace(face.id, 'register')}
                      style={styles.iconTextBtn}
                    >
                      <Text style={styles.deleteLink}>Hapus</Text>
                    </Pressable>
                  </View>
                ))
              )}
            </Card>
          ) : null}
        </>
      )}

      {studentModal}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 28 },
  loader: { marginVertical: 20 },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 4,
    marginBottom: 12,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  segmentBtnActive: { backgroundColor: COLORS.primary },
  segmentText: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  segmentTextActive: { color: '#FFFFFF' },
  topControls: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
    alignItems: 'center',
  },
  searchInput: { flex: 1, marginBottom: 0 },
  addBtn: { paddingHorizontal: 14 },
  filterChipRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  chip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    backgroundColor: COLORS.surface,
  },
  studentChipScroll: { marginTop: 4 },
  studentChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.bg,
    marginRight: 8,
  },
  chipActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  chipText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  chipTextActive: { color: COLORS.primaryDark, fontWeight: '700' },
  backBtn: { marginBottom: 10, paddingVertical: 6 },
  backBtnText: { color: COLORS.primary, fontSize: 14, fontWeight: '700' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  nimText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  studentTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text, marginTop: 4 },
  cardHeading: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  metaText: { fontSize: 12, color: COLORS.muted, marginTop: 3 },
  mutedInfo: { fontSize: 13, color: COLORS.muted, marginTop: 6 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  flex1: { flex: 1 },
  facePreview: {
    width: '100%',
    height: 190,
    borderRadius: 12,
    marginTop: 12,
    backgroundColor: '#E2E8F0',
  },
  clearPreviewBtn: { alignSelf: 'center', marginTop: 6, padding: 4 },
  clearPreviewText: { fontSize: 12, fontWeight: '700', color: COLORS.danger },
  faceImage: { width: '100%', height: 200, borderRadius: 10, backgroundColor: '#E2E8F0' },
  facePlaceholder: {
    width: '100%',
    height: 120,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  switchLabel: { fontSize: 13, fontWeight: '600', color: COLORS.text },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxChecked: { backgroundColor: COLORS.primary },
  checkMark: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  consentText: { flex: 1, fontSize: 12, color: COLORS.primaryDark, lineHeight: 17 },
  saveBtn: { marginTop: 14 },
  paginationCard: { marginTop: 4 },
  paginationInfo: { fontSize: 12, color: COLORS.muted, textAlign: 'center' },
  regFaceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 10,
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  regFaceThumb: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  iconTextBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  refreshLink: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  deleteLink: { fontSize: 12, fontWeight: '700', color: COLORS.danger },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalSheet: {
    width: '100%',
    maxWidth: 430,
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginBottom: 10 },
  closeText: { fontSize: 14, fontWeight: '600', color: COLORS.primary },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginTop: 8, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    backgroundColor: COLORS.bg,
    color: COLORS.text,
    marginBottom: 4,
  },
});
