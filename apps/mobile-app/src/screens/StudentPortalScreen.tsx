import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ImagePickerAsset } from 'expo-image-picker';
import {
  changeStudentPassword,
  getStudentMyAttendance,
  logout,
  normalizeAttendanceStatus,
  uploadMyFace,
  type StudentPortalResponse,
  type User,
} from '../api/client';
import { AiStatusPill } from '../components/AiStatusPill';
import { ActionButton, Banner, COLORS, Card, SectionTitle, StatusBadge } from '../components/Ui';
import { formatDateTimeId, formatError, pickImageAsset } from '../utils/media';

export function StudentPortalScreen({
  user,
  onOpenSettings,
  onLoggedOut,
}: {
  user: User;
  onOpenSettings: () => void;
  onLoggedOut: () => void;
}) {
  const [portal, setPortal] = useState<StudentPortalResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [photoAsset, setPhotoAsset] = useState<ImagePickerAsset | null>(null);
  const [uploadingFace, setUploadingFace] = useState(false);
  const [faceMessage, setFaceMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Modal Ubah Password
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadPortal = useCallback(async () => {
    setError(null);
    try {
      const data = await getStudentMyAttendance();
      setPortal(data);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  async function handleLogout() {
    try {
      await logout();
    } finally {
      onLoggedOut();
    }
  }

  async function handlePickFace(source: 'camera' | 'library') {
    setFaceMessage(null);
    const { asset, error: pickErr } = await pickImageAsset(source);
    if (pickErr) {
      setFaceMessage({ type: 'error', text: pickErr });
      return;
    }
    if (asset) {
      setPhotoAsset(asset);
    }
  }

  async function handleUploadFace() {
    if (!photoAsset) return;
    setUploadingFace(true);
    setFaceMessage(null);
    try {
      await uploadMyFace(photoAsset, true);
      setFaceMessage({
        type: 'success',
        text: 'Foto wajah berhasil diunggah & disinkronkan ke AI Service.',
      });
      setPhotoAsset(null);
      await loadPortal();
    } catch (err) {
      setFaceMessage({ type: 'error', text: formatError(err) });
    } finally {
      setUploadingFace(false);
    }
  }

  async function handleChangePassword() {
    setPasswordMessage(null);
    if (!currentPassword || !newPassword) {
      setPasswordMessage({ type: 'error', text: 'Semua kolom password wajib diisi.' });
      return;
    }
    if (newPassword.length < 6) {
      setPasswordMessage({ type: 'error', text: 'Password baru minimal 6 karakter.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: 'error', text: 'Konfirmasi password baru tidak cocok.' });
      return;
    }

    setChangingPassword(true);
    try {
      const res = await changeStudentPassword({
        current_password: currentPassword,
        new_password: newPassword,
        new_password_confirmation: confirmPassword,
      });
      setPasswordMessage({ type: 'success', text: res.message });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordMessage({ type: 'error', text: formatError(err) });
    } finally {
      setChangingPassword(false);
    }
  }

  const student = portal?.student ?? user.student ?? null;
  const attendances = portal?.attendances ?? [];
  const faces = portal?.faces ?? [];

  const hadirCount = attendances.filter(
    (a) => a.status === 'present' || a.status === 'Hadir',
  ).length;
  const terlambatCount = attendances.filter(
    (a) => a.status === 'late' || a.status === 'Terlambat',
  ).length;
  const alphaCount = attendances.filter(
    (a) => a.status === 'absent' || a.status === 'Alpha',
  ).length;
  const totalSessions = attendances.length;
  const attendancePct =
    totalSessions > 0 ? Math.round(((hadirCount + terlambatCount) / totalSessions) * 100) : 0;
  const belowThreshold = totalSessions > 0 && attendancePct < 75;

  return (
    <View style={styles.root}>
      {/* Sticky Portal Header */}
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View style={styles.headerLeft}>
            <Text style={styles.headerTitle}>Portal Mahasiswa</Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              {student ? `${student.name} • NPM ${student.nim}` : user.name}
            </Text>
          </View>
          <AiStatusPill compact />
        </View>
        <View style={styles.headerActionRow}>
          <Pressable
            onPress={() => {
              setPasswordMessage(null);
              setPasswordModalOpen(true);
            }}
            style={styles.headerPillBtn}
          >
            <Text style={styles.headerPillText}>Ubah Password</Text>
          </Pressable>
          <Pressable onPress={onOpenSettings} style={styles.headerPillBtn}>
            <Text style={styles.headerPillText}>API & Server</Text>
          </Pressable>
          <Pressable onPress={handleLogout} style={[styles.headerPillBtn, styles.logoutPillBtn]}>
            <Text style={[styles.headerPillText, styles.logoutPillText]}>Keluar</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadPortal();
            }}
          />
        }
      >
        <Banner message={error} tone="error" onDismiss={() => setError(null)} />

        {loading && !portal ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loaderText}>Memuat data mahasiswa...</Text>
          </View>
        ) : (
          <>
            {/* Profil Mahasiswa */}
            <Card>
              <View style={styles.rowBetween}>
                <View style={styles.flex1}>
                  <Text style={styles.studentName}>{student?.name ?? user.name}</Text>
                  <Text style={styles.metaText}>
                    NPM: <Text style={styles.monoStrong}>{student?.nim ?? '-'}</Text> •{' '}
                    {student?.program_study ?? '-'}
                  </Text>
                  {student?.email ? <Text style={styles.metaText}>{student.email}</Text> : null}
                </View>
                <StatusBadge
                  status={portal?.face_registered ? 'active' : 'queued'}
                  label={
                    portal?.face_registered
                      ? `WAJAH TERDAFTAR (${portal.faces_count})`
                      : 'BELUM TERDAFTAR'
                  }
                />
              </View>
            </Card>

            {/* Ringkasan Kehadiran Pribadi */}
            <Card>
              <View style={styles.rowBetween}>
                <Text style={styles.cardHeading}>Ringkasan Kehadiran Pribadi</Text>
                <Text style={styles.monoMuted}>{totalSessions} sesi</Text>
              </View>

              <View style={styles.pctRow}>
                <Text style={styles.metaText}>Persentase Kehadiran</Text>
                <Text
                  style={[
                    styles.pctValue,
                    { color: belowThreshold ? COLORS.danger : COLORS.primary },
                  ]}
                >
                  {attendancePct}%
                </Text>
              </View>

              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(100, attendancePct)}%`,
                      backgroundColor: belowThreshold ? COLORS.danger : COLORS.primary,
                    },
                  ]}
                />
              </View>

              {belowThreshold ? (
                <Banner
                  tone="warning"
                  message="Peringatan: Persentase kehadiran Anda di bawah 75%. Harap hadir tepat waktu pada pertemuan berikutnya."
                />
              ) : null}

              <View style={styles.statGrid}>
                <View style={[styles.statBox, { backgroundColor: COLORS.successSoft, borderColor: '#A7F3D0' }]}>
                  <Text style={[styles.statLabel, { color: COLORS.success }]}>Hadir</Text>
                  <Text style={[styles.statNum, { color: COLORS.success }]}>{hadirCount}</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: COLORS.warningSoft, borderColor: '#FDE68A' }]}>
                  <Text style={[styles.statLabel, { color: COLORS.warning }]}>Terlambat</Text>
                  <Text style={[styles.statNum, { color: COLORS.warning }]}>{terlambatCount}</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: COLORS.dangerSoft, borderColor: '#FECDD3' }]}>
                  <Text style={[styles.statLabel, { color: COLORS.danger }]}>Alpha</Text>
                  <Text style={[styles.statNum, { color: COLORS.danger }]}>{alphaCount}</Text>
                </View>
              </View>
            </Card>

            {/* Registrasi / Perbarui Data Wajah */}
            <Card>
              <View style={styles.rowBetween}>
                <Text style={styles.cardHeading}>Registrasi / Perbarui Data Wajah</Text>
                <Text style={styles.metaText}>JPG / PNG</Text>
              </View>

              <View style={styles.guideBox}>
                <Text style={styles.guideText}>
                  Panduan Foto: Gunakan pencahayaan terang dan merata, hadap lurus ke kamera, tanpa masker atau kacamata gelap.
                </Text>
              </View>

              {faceMessage ? (
                <Banner
                  message={faceMessage.text}
                  tone={faceMessage.type === 'success' ? 'success' : 'error'}
                  onDismiss={() => setFaceMessage(null)}
                />
              ) : null}

              <View style={styles.actionRow}>
                <ActionButton
                  title="Ambil Kamera"
                  variant="outline"
                  onPress={() => handlePickFace('camera')}
                  style={styles.flex1}
                />
                <ActionButton
                  title="Pilih Galeri"
                  variant="outline"
                  onPress={() => handlePickFace('library')}
                  style={styles.flex1}
                />
              </View>

              {photoAsset ? (
                <View style={styles.previewBox}>
                  <Image
                    source={{ uri: photoAsset.uri }}
                    style={styles.previewImg}
                    resizeMode="cover"
                  />
                  <Pressable onPress={() => setPhotoAsset(null)} style={styles.clearPreviewBtn}>
                    <Text style={styles.clearPreviewText}>Hapus Preview</Text>
                  </Pressable>
                </View>
              ) : null}

              <ActionButton
                title="Unggah & Sinkronkan Wajah"
                disabled={!photoAsset}
                loading={uploadingFace}
                onPress={handleUploadFace}
                style={styles.uploadBtn}
              />

              {faces.length > 0 ? (
                <View style={styles.facesSection}>
                  <Text style={styles.facesLabel}>Foto Terdaftar ({faces.length})</Text>
                  <View style={styles.facesGrid}>
                    {faces.slice(0, 4).map((f) => (
                      <View key={f.id} style={styles.faceThumbWrap}>
                        {f.url ? (
                          <Image
                            source={{ uri: f.url }}
                            style={styles.faceThumb}
                            resizeMode="cover"
                          />
                        ) : (
                          <Text style={styles.metaText}>#{f.id}</Text>
                        )}
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}
            </Card>

            {/* Riwayat Presensi Pribadi */}
            <SectionTitle
              title={`Riwayat Presensi Pribadi (${attendances.length} sesi)`}
              subtitle="Catatan kehadiran yang telah dikonfirmasi pada setiap pertemuan"
            />
            {attendances.length === 0 ? (
              <Card>
                <Text style={styles.emptyText}>Belum ada riwayat presensi yang tercatat.</Text>
              </Card>
            ) : (
              attendances.map((item) => {
                const label = normalizeAttendanceStatus(item.status);
                return (
                  <Card key={item.id}>
                    <View style={styles.rowBetween}>
                      <View style={styles.flex1}>
                        <Text style={styles.courseTitle}>
                          {item.course_name || `Sesi #${item.attendance_session_id}`}
                          {item.class_name ? ` (${item.class_name})` : ''}
                        </Text>
                        <Text style={styles.metaText}>
                          {item.session_date || '—'}
                          {item.day ? ` • ${item.day}` : ''}
                          {item.start_time ? ` ${item.start_time.slice(0, 5)}` : ''}
                          {item.room ? ` • ${item.room}` : ''}
                        </Text>
                        <Text style={styles.timeText}>
                          Scan: {formatDateTimeId(item.confirmed_at)}
                        </Text>
                      </View>
                      <StatusBadge status={label} label={label.toUpperCase()} />
                    </View>
                  </Card>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      {/* Modal Ubah Password */}
      <Modal
        visible={passwordModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setPasswordModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Ubah Password</Text>
              <Pressable onPress={() => setPasswordModalOpen(false)} hitSlop={8}>
                <Text style={styles.closeText}>Tutup</Text>
              </Pressable>
            </View>

            {passwordMessage ? (
              <Banner
                message={passwordMessage.text}
                tone={passwordMessage.type === 'success' ? 'success' : 'error'}
                onDismiss={() => setPasswordMessage(null)}
              />
            ) : null}

            <Text style={styles.fieldLabel}>Password Lama</Text>
            <TextInput
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder="Masukkan password saat ini"
              secureTextEntry
              style={styles.input}
            />

            <Text style={styles.fieldLabel}>Password Baru (minimal 6 karakter)</Text>
            <TextInput
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Minimal 6 karakter"
              secureTextEntry
              style={styles.input}
            />

            <Text style={styles.fieldLabel}>Konfirmasi Password Baru</Text>
            <TextInput
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Ulangi password baru"
              secureTextEntry
              style={styles.input}
            />

            <ActionButton
              title="Simpan Password"
              loading={changingPassword}
              onPress={handleChangePassword}
              style={styles.savePwBtn}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  flex1: { flex: 1 },
  header: {
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: { flex: 1 },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
  },
  headerSub: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 2,
  },
  headerActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  headerPillBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  headerPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.text,
  },
  logoutPillBtn: {
    borderColor: '#FECDD3',
    backgroundColor: COLORS.dangerSoft,
  },
  logoutPillText: {
    color: COLORS.danger,
  },
  scroll: {
    padding: 16,
    paddingBottom: 28,
  },
  loaderBox: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 10,
  },
  loaderText: {
    fontSize: 13,
    color: COLORS.muted,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  studentName: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.text,
  },
  monoStrong: {
    fontWeight: '700',
    color: COLORS.primary,
  },
  monoMuted: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.muted,
  },
  metaText: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 3,
  },
  cardHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  pctRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 12,
    marginBottom: 6,
  },
  pctValue: {
    fontSize: 22,
    fontWeight: '800',
  },
  progressTrack: {
    height: 10,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  statGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  statBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  statNum: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 2,
  },
  guideBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    backgroundColor: COLORS.skySoft,
    padding: 10,
    marginTop: 10,
    marginBottom: 10,
  },
  guideText: {
    fontSize: 12,
    color: COLORS.skyDark,
    lineHeight: 17,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  previewBox: {
    marginTop: 10,
    alignItems: 'center',
  },
  previewImg: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
  },
  clearPreviewBtn: {
    marginTop: 6,
    padding: 4,
  },
  clearPreviewText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.danger,
  },
  uploadBtn: {
    marginTop: 10,
  },
  facesSection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  facesLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
    marginBottom: 8,
  },
  facesGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  faceThumbWrap: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceThumb: {
    width: '100%',
    height: '100%',
  },
  courseTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  timeText: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 4,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.muted,
    textAlign: 'center',
    paddingVertical: 10,
  },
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
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 10,
  },
  closeText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
    marginTop: 8,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    backgroundColor: COLORS.bg,
    color: COLORS.text,
  },
  savePwBtn: {
    marginTop: 14,
  },
});
