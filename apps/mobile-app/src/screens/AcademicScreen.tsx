import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createClass,
  createCourse,
  createSchedule,
  deleteClass,
  deleteCourse,
  deleteSchedule,
  getClasses,
  getCourses,
  getSchedules,
  updateClass,
  updateCourse,
  updateSchedule,
  type ClassSchedule,
  type Course,
  type Kelas,
} from '../api/client';
import { ActionButton, Banner, COLORS, Card, StatusBadge } from '../components/Ui';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { confirmAction, formatError } from '../utils/media';

type AcademicTab = 'courses' | 'classes' | 'schedules';

const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;

export function AcademicScreen() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<AcademicTab>('courses');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Filters
  const [courseSearch, setCourseSearch] = useState('');
  const debouncedCourseSearch = useDebouncedValue(courseSearch, 300);
  const [filterClassCourseId, setFilterClassCourseId] = useState<number | null>(null);
  const [filterSchClassId, setFilterSchClassId] = useState<number | null>(null);
  const [filterSchDay, setFilterSchDay] = useState<string>('');

  // Modal: Mata Kuliah
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState<number | null>(null);
  const [courseCode, setCourseCode] = useState('');
  const [courseName, setCourseName] = useState('');
  const [courseSks, setCourseSks] = useState('3');

  // Modal: Kelas
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClassId, setEditingClassId] = useState<number | null>(null);
  const [classCourseId, setClassCourseId] = useState<number | null>(null);
  const [className, setClassName] = useState('');
  const [classSemester, setClassSemester] = useState('1');
  const [classYear, setClassYear] = useState('2025/2026');

  // Modal: Jadwal
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<number | null>(null);
  const [schClassId, setSchClassId] = useState<number | null>(null);
  const [schDay, setSchDay] = useState<string>('Senin');
  const [schStart, setSchStart] = useState('08:00');
  const [schEnd, setSchEnd] = useState('09:40');
  const [schRoom, setSchRoom] = useState('');

  const coursesQuery = useQuery({
    queryKey: ['courses', debouncedCourseSearch],
    queryFn: () =>
      getCourses(debouncedCourseSearch.trim() ? { search: debouncedCourseSearch.trim() } : undefined),
  });
  const classesQuery = useQuery({
    queryKey: ['classes', filterClassCourseId ?? ''],
    queryFn: () => getClasses(filterClassCourseId ? { course_id: filterClassCourseId } : undefined),
  });
  const schedulesQuery = useQuery({
    queryKey: ['class-schedules', filterSchClassId ?? '', filterSchDay],
    queryFn: () =>
      getSchedules({
        class_id: filterSchClassId ?? undefined,
        day: filterSchDay || undefined,
      }),
  });

  const courses = coursesQuery.data ?? [];
  const classes = classesQuery.data ?? [];
  const schedules = schedulesQuery.data ?? [];
  const loading = coursesQuery.isPending || classesQuery.isPending || schedulesQuery.isPending;

  const queryErr = coursesQuery.error ?? classesQuery.error ?? schedulesQuery.error;
  const fetchError =
    queryErr instanceof Error ? queryErr.message : queryErr ? 'Gagal memuat data akademik.' : null;

  useEffect(() => {
    if (courses.length > 0) setClassCourseId((prev) => prev ?? courses[0].id);
  }, [courses]);

  useEffect(() => {
    if (classes.length > 0) setSchClassId((prev) => prev ?? classes[0].id);
  }, [classes]);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['courses'] }),
      queryClient.invalidateQueries({ queryKey: ['classes'] }),
      queryClient.invalidateQueries({ queryKey: ['class-schedules'] }),
    ]);
  };

  // Modal Openers
  function openCreateCourse() {
    setEditingCourseId(null);
    setCourseCode('');
    setCourseName('');
    setCourseSks('3');
    setModalError(null);
    setCourseModalOpen(true);
  }

  function openEditCourse(c: Course) {
    setEditingCourseId(c.id);
    setCourseCode(c.code);
    setCourseName(c.name);
    setCourseSks(String(c.sks));
    setModalError(null);
    setCourseModalOpen(true);
  }

  function openCreateClass() {
    setEditingClassId(null);
    setClassCourseId(courses[0]?.id ?? null);
    setClassName('');
    setClassSemester('1');
    setClassYear('2025/2026');
    setModalError(null);
    setClassModalOpen(true);
  }

  function openEditClass(cls: Kelas) {
    setEditingClassId(cls.id);
    setClassCourseId(cls.course_id);
    setClassName(cls.name);
    setClassSemester(String(cls.semester));
    setClassYear(cls.academic_year);
    setModalError(null);
    setClassModalOpen(true);
  }

  function openCreateSchedule() {
    setEditingScheduleId(null);
    setSchClassId(classes[0]?.id ?? null);
    setSchDay('Senin');
    setSchStart('08:00');
    setSchEnd('09:40');
    setSchRoom('');
    setModalError(null);
    setScheduleModalOpen(true);
  }

  function openEditSchedule(sch: ClassSchedule) {
    setEditingScheduleId(sch.id);
    setSchClassId(sch.class_id);
    setSchDay(sch.day);
    setSchStart(sch.start_time.slice(0, 5));
    setSchEnd(sch.end_time.slice(0, 5));
    setSchRoom(sch.room || '');
    setModalError(null);
    setScheduleModalOpen(true);
  }

  // Save Handlers
  async function handleSaveCourse() {
    if (!courseCode.trim() || !courseName.trim()) {
      setModalError('Kode dan nama mata kuliah wajib diisi.');
      return;
    }
    setSaving(true);
    setModalError(null);
    try {
      const payload = {
        code: courseCode.trim(),
        name: courseName.trim(),
        sks: Number(courseSks) || 3,
        is_active: true,
      };
      if (editingCourseId) {
        await updateCourse(editingCourseId, payload);
        setNotice('Mata kuliah berhasil diperbarui.');
      } else {
        await createCourse(payload);
        setNotice('Mata kuliah baru berhasil ditambahkan.');
      }
      setCourseModalOpen(false);
      await invalidateAll();
    } catch (err) {
      setModalError(formatError(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveClass() {
    if (!classCourseId || !className.trim() || !classYear.trim()) {
      setModalError('Mata kuliah, nama kelas, dan tahun ajaran wajib diisi.');
      return;
    }
    setSaving(true);
    setModalError(null);
    try {
      const payload = {
        course_id: classCourseId,
        name: className.trim(),
        semester: Number(classSemester) || 1,
        academic_year: classYear.trim(),
        is_active: true,
      };
      if (editingClassId) {
        await updateClass(editingClassId, payload);
        setNotice('Kelas berhasil diperbarui.');
      } else {
        await createClass(payload);
        setNotice('Kelas baru berhasil ditambahkan.');
      }
      setClassModalOpen(false);
      await invalidateAll();
    } catch (err) {
      setModalError(formatError(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSchedule() {
    if (!schClassId || !schStart.trim() || !schEnd.trim()) {
      setModalError('Kelas, jam mulai, dan jam selesai wajib diisi.');
      return;
    }
    setSaving(true);
    setModalError(null);
    try {
      const payload = {
        class_id: schClassId,
        day: schDay,
        start_time: schStart.trim().slice(0, 5),
        end_time: schEnd.trim().slice(0, 5),
        room: schRoom.trim() || null,
      };
      if (editingScheduleId) {
        await updateSchedule(editingScheduleId, payload);
        setNotice('Jadwal kelas berhasil diperbarui.');
      } else {
        await createSchedule(payload);
        setNotice('Jadwal kelas baru berhasil ditambahkan.');
      }
      setScheduleModalOpen(false);
      await invalidateAll();
    } catch (err) {
      setModalError(formatError(err));
    } finally {
      setSaving(false);
    }
  }

  function handleDelete(label: string, fn: () => Promise<unknown>) {
    confirmAction('Konfirmasi Hapus', `Hapus ${label}?`, async () => {
      setError(null);
      setNotice(null);
      try {
        await fn();
        setNotice(`${label} berhasil dihapus.`);
        await invalidateAll();
      } catch (err) {
        setError(formatError(err));
      }
    });
  }

  const primaryAction =
    activeTab === 'courses'
      ? { label: '+ Mata Kuliah', onPress: openCreateCourse }
      : activeTab === 'classes'
        ? { label: '+ Kelas', onPress: openCreateClass }
        : { label: '+ Jadwal', onPress: openCreateSchedule };

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={
            coursesQuery.isRefetching || classesQuery.isRefetching || schedulesQuery.isRefetching
          }
          onRefresh={() => {
            coursesQuery.refetch();
            classesQuery.refetch();
            schedulesQuery.refetch();
          }}
        />
      }
    >
      <View style={styles.headerRow}>
        <View style={styles.flex1}>
          <Text style={styles.pageTitle}>Akademik &amp; Jadwal</Text>
          <Text style={styles.pageSub}>Kelola mata kuliah, kelas, dan jadwal presensi</Text>
        </View>
        <ActionButton
          title={primaryAction.label}
          onPress={primaryAction.onPress}
          style={styles.addBtn}
        />
      </View>

      {/* 3 Tab Navigasi */}
      <View style={styles.tabGrid}>
        <Pressable
          onPress={() => setActiveTab('courses')}
          style={[styles.tabBtn, activeTab === 'courses' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabNum, activeTab === 'courses' && styles.tabTextActive]}>
            1. Mata Kuliah ({courses.length})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setActiveTab('classes')}
          style={[styles.tabBtn, activeTab === 'classes' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabNum, activeTab === 'classes' && styles.tabTextActive]}>
            2. Kelas ({classes.length})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setActiveTab('schedules')}
          style={[styles.tabBtn, activeTab === 'schedules' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabNum, activeTab === 'schedules' && styles.tabTextActive]}>
            3. Jadwal ({schedules.length})
          </Text>
        </Pressable>
      </View>

      <Text style={styles.flowGuide}>
        <Text style={styles.flowHighlight}>Alur pengaturan:</Text> Buat Mata Kuliah → Buat Kelas → Atur Jadwal Kelas
      </Text>

      <Banner message={error ?? fetchError} tone="error" onDismiss={() => setError(null)} />
      <Banner message={notice} tone="success" onDismiss={() => setNotice(null)} />

      {/* TAB 1: MATA KULIAH */}
      {activeTab === 'courses' ? (
        <View>
          <TextInput
            value={courseSearch}
            onChangeText={setCourseSearch}
            placeholder="Cari kode atau nama mata kuliah..."
            style={styles.searchInput}
            autoCapitalize="none"
          />
          {loading && courses.length === 0 ? (
            <ActivityIndicator size="large" color={COLORS.primary} style={styles.loader} />
          ) : courses.length === 0 ? (
            <Card>
              <Text style={styles.emptyText}>Belum ada data mata kuliah.</Text>
            </Card>
          ) : (
            courses.map((c) => (
              <Card key={c.id}>
                <View style={styles.rowBetween}>
                  <Text style={styles.codeText}>{c.code}</Text>
                  <StatusBadge status="primary" label={`${c.sks} SKS`} />
                </View>
                <Text style={styles.itemTitle}>{c.name}</Text>
                <View style={styles.itemActions}>
                  <ActionButton
                    title="Edit"
                    variant="outline"
                    onPress={() => openEditCourse(c)}
                    style={styles.smallBtn}
                  />
                  <ActionButton
                    title="Hapus"
                    variant="danger"
                    onPress={() => handleDelete(`mata kuliah "${c.name}"`, () => deleteCourse(c.id))}
                    style={styles.smallBtn}
                  />
                </View>
              </Card>
            ))
          )}
        </View>
      ) : null}

      {/* TAB 2: KELAS */}
      {activeTab === 'classes' ? (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
            <Pressable
              onPress={() => setFilterClassCourseId(null)}
              style={[styles.chip, filterClassCourseId === null && styles.chipActive]}
            >
              <Text style={[styles.chipText, filterClassCourseId === null && styles.chipTextActive]}>
                Semua MK
              </Text>
            </Pressable>
            {courses.map((c) => {
              const active = filterClassCourseId === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setFilterClassCourseId(c.id)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {c.code} — {c.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {loading && classes.length === 0 ? (
            <ActivityIndicator size="large" color={COLORS.primary} style={styles.loader} />
          ) : classes.length === 0 ? (
            <Card>
              <Text style={styles.emptyText}>Belum ada kelas untuk filter ini.</Text>
            </Card>
          ) : (
            classes.map((cls) => (
              <Card key={cls.id}>
                <View style={styles.rowBetween}>
                  <Text style={styles.itemTitle}>{cls.name}</Text>
                  <StatusBadge status="izin" label={`SEMESTER ${cls.semester}`} />
                </View>
                <Text style={styles.metaText}>
                  {cls.course?.code} — {cls.course?.name || '—'}
                </Text>
                <Text style={styles.metaText}>Tahun Ajaran: {cls.academic_year}</Text>
                <View style={styles.itemActions}>
                  <ActionButton
                    title="Edit"
                    variant="outline"
                    onPress={() => openEditClass(cls)}
                    style={styles.smallBtn}
                  />
                  <ActionButton
                    title="Hapus"
                    variant="danger"
                    onPress={() => handleDelete(`kelas "${cls.name}"`, () => deleteClass(cls.id))}
                    style={styles.smallBtn}
                  />
                </View>
              </Card>
            ))
          )}
        </View>
      ) : null}

      {/* TAB 3: JADWAL KELAS */}
      {activeTab === 'schedules' ? (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
            <Pressable
              onPress={() => setFilterSchClassId(null)}
              style={[styles.chip, filterSchClassId === null && styles.chipActive]}
            >
              <Text style={[styles.chipText, filterSchClassId === null && styles.chipTextActive]}>
                Semua Kelas
              </Text>
            </Pressable>
            {classes.map((cls) => {
              const active = filterSchClassId === cls.id;
              return (
                <Pressable
                  key={cls.id}
                  onPress={() => setFilterSchClassId(cls.id)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {cls.name} ({cls.course?.code ?? ''})
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
            <Pressable
              onPress={() => setFilterSchDay('')}
              style={[styles.chip, filterSchDay === '' && styles.chipActive]}
            >
              <Text style={[styles.chipText, filterSchDay === '' && styles.chipTextActive]}>
                Semua Hari
              </Text>
            </Pressable>
            {DAYS.map((d) => {
              const active = filterSchDay === d;
              return (
                <Pressable
                  key={d}
                  onPress={() => setFilterSchDay(d)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{d}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {loading && schedules.length === 0 ? (
            <ActivityIndicator size="large" color={COLORS.primary} style={styles.loader} />
          ) : schedules.length === 0 ? (
            <Card>
              <Text style={styles.emptyText}>Belum ada jadwal kelas untuk filter ini.</Text>
            </Card>
          ) : (
            schedules.map((sch) => (
              <Card key={sch.id}>
                <View style={styles.rowBetween}>
                  <StatusBadge status="primary" label={sch.day.toUpperCase()} />
                  <StatusBadge
                    status="active"
                    label={`${sch.start_time.slice(0, 5)} – ${sch.end_time.slice(0, 5)}`}
                  />
                </View>
                <Text style={styles.itemTitle}>{sch.kelas?.name || '—'}</Text>
                <Text style={styles.metaText}>
                  {sch.kelas?.course?.code} — {sch.kelas?.course?.name || '—'}
                </Text>
                <Text style={styles.metaText}>Ruangan: {sch.room || '—'}</Text>
                <View style={styles.itemActions}>
                  <ActionButton
                    title="Edit"
                    variant="outline"
                    onPress={() => openEditSchedule(sch)}
                    style={styles.smallBtn}
                  />
                  <ActionButton
                    title="Hapus"
                    variant="danger"
                    onPress={() =>
                      handleDelete(`jadwal ${sch.day} (${sch.kelas?.name || ''})`, () =>
                        deleteSchedule(sch.id),
                      )
                    }
                    style={styles.smallBtn}
                  />
                </View>
              </Card>
            ))
          )}
        </View>
      ) : null}

      {/* MODAL 1: MATA KULIAH */}
      <Modal
        visible={courseModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setCourseModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>
                {editingCourseId ? 'Edit Mata Kuliah' : 'Tambah Mata Kuliah Baru'}
              </Text>
              <Pressable onPress={() => setCourseModalOpen(false)}>
                <Text style={styles.closeText}>Tutup</Text>
              </Pressable>
            </View>
            <Banner message={modalError} tone="error" onDismiss={() => setModalError(null)} />

            <Text style={styles.fieldLabel}>Kode Mata Kuliah *</Text>
            <TextInput
              value={courseCode}
              onChangeText={setCourseCode}
              placeholder="Contoh: IF401"
              style={styles.input}
              autoCapitalize="characters"
            />
            <Text style={styles.fieldLabel}>Nama Mata Kuliah *</Text>
            <TextInput
              value={courseName}
              onChangeText={setCourseName}
              placeholder="Contoh: Pengolahan Citra Digital"
              style={styles.input}
            />
            <Text style={styles.fieldLabel}>Jumlah SKS *</Text>
            <TextInput
              value={courseSks}
              onChangeText={setCourseSks}
              keyboardType="numeric"
              placeholder="3"
              style={styles.input}
            />
            <ActionButton
              title="Simpan Mata Kuliah"
              loading={saving}
              onPress={handleSaveCourse}
              style={styles.saveModalBtn}
            />
          </View>
        </View>
      </Modal>

      {/* MODAL 2: KELAS */}
      <Modal
        visible={classModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setClassModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>
                {editingClassId ? 'Edit Kelas' : 'Tambah Kelas Baru'}
              </Text>
              <Pressable onPress={() => setClassModalOpen(false)}>
                <Text style={styles.closeText}>Tutup</Text>
              </Pressable>
            </View>
            <Banner message={modalError} tone="error" onDismiss={() => setModalError(null)} />

            <Text style={styles.fieldLabel}>Pilih Mata Kuliah *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
              {courses.map((c) => {
                const selected = classCourseId === c.id;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => setClassCourseId(c.id)}
                    style={[styles.chip, selected && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                      {c.code} — {c.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={styles.fieldLabel}>Nama Kelas *</Text>
            <TextInput
              value={className}
              onChangeText={setClassName}
              placeholder="Contoh: IF-4A"
              style={styles.input}
            />
            <Text style={styles.fieldLabel}>Semester *</Text>
            <TextInput
              value={classSemester}
              onChangeText={setClassSemester}
              keyboardType="numeric"
              placeholder="1"
              style={styles.input}
            />
            <Text style={styles.fieldLabel}>Tahun Ajaran *</Text>
            <TextInput
              value={classYear}
              onChangeText={setClassYear}
              placeholder="2025/2026"
              style={styles.input}
            />
            <ActionButton
              title="Simpan Kelas"
              loading={saving}
              onPress={handleSaveClass}
              style={styles.saveModalBtn}
            />
          </View>
        </View>
      </Modal>

      {/* MODAL 3: JADWAL */}
      <Modal
        visible={scheduleModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setScheduleModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>
                {editingScheduleId ? 'Edit Jadwal Kelas' : 'Tambah Jadwal Kelas'}
              </Text>
              <Pressable onPress={() => setScheduleModalOpen(false)}>
                <Text style={styles.closeText}>Tutup</Text>
              </Pressable>
            </View>
            <Banner message={modalError} tone="error" onDismiss={() => setModalError(null)} />

            <Text style={styles.fieldLabel}>Pilih Kelas *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
              {classes.map((cls) => {
                const selected = schClassId === cls.id;
                return (
                  <Pressable
                    key={cls.id}
                    onPress={() => setSchClassId(cls.id)}
                    style={[styles.chip, selected && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                      {cls.name} ({cls.course?.code ?? ''})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={styles.fieldLabel}>Hari *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
              {DAYS.map((d) => {
                const selected = schDay === d;
                return (
                  <Pressable
                    key={d}
                    onPress={() => setSchDay(d)}
                    style={[styles.chip, selected && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextActive]}>{d}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.timeRow}>
              <View style={styles.flex1}>
                <Text style={styles.fieldLabel}>Jam Mulai (HH:MM) *</Text>
                <TextInput
                  value={schStart}
                  onChangeText={setSchStart}
                  placeholder="08:00"
                  style={styles.input}
                />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.fieldLabel}>Jam Selesai (HH:MM) *</Text>
                <TextInput
                  value={schEnd}
                  onChangeText={setSchEnd}
                  placeholder="09:40"
                  style={styles.input}
                />
              </View>
            </View>

            <Text style={styles.fieldLabel}>Ruangan (Opsional)</Text>
            <TextInput
              value={schRoom}
              onChangeText={setSchRoom}
              placeholder="Contoh: Lab.3"
              style={styles.input}
            />
            <ActionButton
              title="Simpan Jadwal"
              loading={saving}
              onPress={handleSaveSchedule}
              style={styles.saveModalBtn}
            />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 28 },
  flex1: { flex: 1 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  pageTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  pageSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  addBtn: { minHeight: 38, paddingHorizontal: 12, paddingVertical: 8 },
  tabGrid: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 4,
    gap: 4,
    marginBottom: 8,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 10,
    alignItems: 'center',
  },
  tabBtnActive: { backgroundColor: COLORS.primary },
  tabNum: { fontSize: 11, fontWeight: '700', color: COLORS.muted, textAlign: 'center' },
  tabTextActive: { color: '#FFFFFF' },
  flowGuide: { fontSize: 11, color: COLORS.muted, marginBottom: 12 },
  flowHighlight: { fontWeight: '700', color: COLORS.primary },
  searchInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    backgroundColor: COLORS.surface,
    color: COLORS.text,
    marginBottom: 12,
  },
  filterScroll: { marginBottom: 10 },
  chip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    backgroundColor: COLORS.surface,
    marginRight: 8,
  },
  chipActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  chipText: { fontSize: 11, fontWeight: '600', color: COLORS.muted },
  chipTextActive: { color: COLORS.primaryDark, fontWeight: '700' },
  loader: { marginVertical: 24 },
  emptyText: { fontSize: 13, color: COLORS.muted, textAlign: 'center', paddingVertical: 8 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  codeText: { fontSize: 12, fontWeight: '800', color: COLORS.primary },
  itemTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text, marginTop: 6 },
  metaText: { fontSize: 12, color: COLORS.muted, marginTop: 3 },
  itemActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  smallBtn: { flex: 1, minHeight: 38, paddingVertical: 7 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalSheet: {
    width: '100%',
    maxWidth: 430,
    maxHeight: '85%',
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginBottom: 10 },
  closeText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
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
  timeRow: { flexDirection: 'row', gap: 10 },
  saveModalBtn: { marginTop: 12 },
});
