import React, { useState } from 'react';
import {
  ActivityIndicator,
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
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteUser,
  getUsers,
  registerUser,
  updateUser,
  type User,
} from '../api/client';
import { ActionButton, Banner, COLORS, Card, SectionTitle, StatusBadge } from '../components/Ui';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { confirmAction, formatError } from '../utils/media';

export function UsersScreen() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);

  const usersQuery = useQuery({
    queryKey: ['users', debouncedSearch],
    queryFn: () => getUsers(debouncedSearch.trim() || undefined),
  });

  const users = usersQuery.data ?? [];
  const loading = usersQuery.isPending;
  const fetchError =
    usersQuery.error instanceof Error
      ? usersQuery.error.message
      : usersQuery.error
        ? 'Gagal memuat daftar pengguna.'
        : null;

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [role, setRole] = useState<'dosen' | 'admin'>('dosen');
  const [isActive, setIsActive] = useState(true);

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setEmail('');
    setPassword('');
    setConfirm('');
    setRole('dosen');
    setIsActive(true);
    setModalError(null);
    setModalOpen(true);
  };

  const openEdit = (u: User) => {
    setEditingId(u.id);
    setName(u.name);
    setEmail(u.email);
    setPassword('');
    setConfirm('');
    setRole(u.role === 'admin' ? 'admin' : 'dosen');
    setIsActive(u.is_active !== false);
    setModalError(null);
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    if (!name.trim() || !email.trim()) {
      setModalError('Nama lengkap dan email wajib diisi.');
      return;
    }
    if (!editingId && password.length < 6) {
      setModalError('Password minimal 6 karakter.');
      return;
    }
    if (password && password.length < 6) {
      setModalError('Password baru minimal 6 karakter.');
      return;
    }
    if ((password || !editingId) && password !== confirm) {
      setModalError('Konfirmasi password tidak cocok.');
      return;
    }

    setSaving(true);
    setModalError(null);
    setNotice(null);
    try {
      if (editingId) {
        const payload: Parameters<typeof updateUser>[1] = {
          name: name.trim(),
          email: email.trim(),
          role,
          is_active: isActive,
        };
        if (password) {
          payload.password = password;
          payload.password_confirmation = confirm;
        }
        const res = await updateUser(editingId, payload);
        setNotice(res.message);
      } else {
        const res = await registerUser({
          name: name.trim(),
          email: email.trim(),
          password,
          password_confirmation: confirm,
          role,
          is_active: isActive,
        });
        setNotice(res.message);
      }
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['users'] });
    } catch (err) {
      setModalError(formatError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (u: User) => {
    confirmAction('Hapus Akun', `Hapus akun "${u.name}" (${u.email})?`, async () => {
      setError(null);
      setNotice(null);
      try {
        const res = await deleteUser(u.id);
        setNotice(res.message);
        await queryClient.invalidateQueries({ queryKey: ['users'] });
      } catch (err) {
        setError(formatError(err));
      }
    });
  };

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={usersQuery.isRefetching}
          onRefresh={() => {
            void usersQuery.refetch();
          }}
        />
      }
    >
      <View style={styles.headerRow}>
        <View style={styles.flex1}>
          <Text style={styles.pageTitle}>Pengelolaan Akun</Text>
          <Text style={styles.pageSub}>
            Kelola akun admin dan dosen. Akun mahasiswa dibuat otomatis dari data mahasiswa (NIM).
          </Text>
        </View>
        <ActionButton title="+ Tambah Akun" onPress={openCreate} style={styles.addBtn} />
      </View>

      <Banner message={error ?? fetchError} tone="error" onDismiss={() => setError(null)} />
      <Banner message={notice} tone="success" onDismiss={() => setNotice(null)} />

      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Cari nama atau email..."
        autoCapitalize="none"
        style={styles.searchInput}
      />

      <SectionTitle title={`Daftar Pengguna (${users.length})`} />

      {loading ? (
        <ActivityIndicator size="large" color={COLORS.primary} style={styles.loader} />
      ) : users.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>Belum ada akun admin atau dosen.</Text>
        </Card>
      ) : (
        users.map((u) => (
          <Card key={u.id}>
            <View style={styles.rowBetween}>
              <View style={styles.flex1}>
                <Text style={styles.userName}>{u.name}</Text>
                <Text style={styles.userEmail}>{u.email}</Text>
              </View>
              <View style={styles.badgeCol}>
                <StatusBadge status={u.role} label={u.role.toUpperCase()} />
                <StatusBadge
                  status={u.is_active !== false ? 'active' : 'inactive'}
                  label={u.is_active !== false ? 'AKTIF' : 'NONAKTIF'}
                />
              </View>
            </View>

            <View style={styles.actionRow}>
              <ActionButton
                title="Edit"
                variant="outline"
                onPress={() => openEdit(u)}
                style={styles.smallBtn}
              />
              <ActionButton
                title="Hapus"
                variant="danger"
                onPress={() => handleDelete(u)}
                style={styles.smallBtn}
              />
            </View>
          </Card>
        ))
      )}

      <Modal
        visible={modalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>
                {editingId ? 'Edit Akun' : 'Tambah Akun Baru'}
              </Text>
              <Pressable onPress={() => setModalOpen(false)} hitSlop={8}>
                <Text style={styles.closeText}>Tutup</Text>
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled">
              <Banner message={modalError} tone="error" onDismiss={() => setModalError(null)} />

              <Text style={styles.fieldLabel}>Nama Lengkap *</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Contoh: Dr. Andi Wijaya"
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Email *</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="nama@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Peran *</Text>
              <View style={styles.roleRow}>
                {(['dosen', 'admin'] as const).map((r) => {
                  const active = role === r;
                  return (
                    <Pressable
                      key={r}
                      onPress={() => setRole(r)}
                      style={[styles.roleBtn, active && styles.roleBtnActive]}
                    >
                      <Text style={[styles.roleBtnText, active && styles.roleBtnTextActive]}>
                        {r === 'admin' ? 'Admin' : 'Dosen'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Status Akun Aktif</Text>
                <Switch value={isActive} onValueChange={setIsActive} />
              </View>

              <Text style={styles.fieldLabel}>
                {editingId ? 'Password Baru (opsional)' : 'Password *'}
              </Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder={editingId ? 'Kosongkan jika tetap' : 'Minimal 6 karakter'}
                secureTextEntry
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>
                Konfirmasi Password {editingId ? '' : '*'}
              </Text>
              <TextInput
                value={confirm}
                onChangeText={setConfirm}
                placeholder="Ulangi password"
                secureTextEntry
                style={styles.input}
              />

              <ActionButton
                title={editingId ? 'Simpan Perubahan' : 'Buat Akun'}
                loading={saving}
                onPress={handleSubmit}
                style={styles.saveBtn}
              />
            </ScrollView>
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
  loader: { marginVertical: 24 },
  emptyText: {
    fontSize: 13,
    color: COLORS.muted,
    textAlign: 'center',
    paddingVertical: 14,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  userName: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  userEmail: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  badgeCol: { alignItems: 'flex-end', gap: 4 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  smallBtn: { flex: 1, minHeight: 36, paddingVertical: 6 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalSheet: {
    width: '100%',
    maxWidth: 430,
    maxHeight: '88%',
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
  closeText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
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
  roleRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  roleBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
  },
  roleBtnActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  roleBtnText: { fontSize: 13, fontWeight: '600', color: COLORS.muted },
  roleBtnTextActive: { color: COLORS.primaryDark, fontWeight: '700' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingVertical: 4,
  },
  switchLabel: { fontSize: 13, fontWeight: '600', color: COLORS.text },
  saveBtn: { marginTop: 16, marginBottom: 8 },
});
