import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  checkConnections,
  deriveDefaultAiUrl,
  getAiHealth,
  getAiUrlPresets,
  getApiConfig,
  getBaseUrlPresets,
  getUser,
  resetServerUrlsToDefault,
  saveAiServiceUrl,
  saveApiKey,
  saveBaseUrl,
  type AiHealthStatus,
  type ServiceStatus,
  type User,
} from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ActionButton, Banner, COLORS, Card, SectionTitle, StatusBadge } from '../components/Ui';
import { formatError } from '../utils/media';

function maskToken(token: string): string {
  if (!token) return '(kosong)';
  if (token.length <= 12) return '••••••••';
  return `${token.slice(0, 6)}••••••••${token.slice(-6)}`;
}

export function SettingsScreen({
  user,
  onUserUpdated,
  onLoggedOut,
  onBack,
}: {
  user: User;
  onUserUpdated: (user: User) => void;
  onLoggedOut: () => void;
  onBack?: () => void;
}) {
  const { logout } = useAuth();
  const initial = getApiConfig();
  const baseUrlPresets = getBaseUrlPresets();
  const aiUrlPresets = getAiUrlPresets();
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl);
  const [aiServiceUrl, setAiServiceUrl] = useState(initial.aiServiceUrl);
  const [apiKeyInput, setApiKeyInput] = useState(initial.apiKey);
  const [showFullToken, setShowFullToken] = useState(false);
  const [aiHealth, setAiHealth] = useState<AiHealthStatus | null>(null);
  const [connStatus, setConnStatus] = useState<ServiceStatus | null>(null);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSaveAndTest() {
    if (!apiKeyInput.trim()) {
      setError('API Key / Bearer Token tidak boleh kosong.');
      return;
    }
    setBusy('test');
    setError(null);
    setNotice(null);
    try {
      const savedUrl = await saveBaseUrl(baseUrl);
      const savedAi = await saveAiServiceUrl(aiServiceUrl || deriveDefaultAiUrl(savedUrl));
      await saveApiKey(apiKeyInput);
      setBaseUrl(savedUrl);
      setAiServiceUrl(savedAi);
      const [freshUser, health, status] = await Promise.all([
        getUser(),
        getAiHealth(savedAi),
        checkConnections(savedUrl, savedAi),
      ]);
      setAiHealth(health);
      setConnStatus(status);
      onUserUpdated(freshUser);
      setNotice(
        `Backend OK (${freshUser.name} · ${freshUser.role}). AI Service: ${
          health.online ? `Online (${health.loadedIdentities} identitas)` : status.aiMode
        }.`,
      );
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleTestConnectionsOnly() {
    setBusy('conn');
    setError(null);
    setNotice(null);
    try {
      const savedUrl = await saveBaseUrl(baseUrl);
      const savedAi = await saveAiServiceUrl(aiServiceUrl || deriveDefaultAiUrl(savedUrl));
      setBaseUrl(savedUrl);
      setAiServiceUrl(savedAi);
      const [status, health] = await Promise.all([
        checkConnections(savedUrl, savedAi),
        getAiHealth(savedAi),
      ]);
      setConnStatus(status);
      setAiHealth(health);
      setNotice(
        status.backendOk
          ? `Backend OK (${status.backendLatencyMs ?? 0} ms) · AI Mode: ${status.aiMode}`
          : status.backendMessage,
      );
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleResetDefault() {
    const defaults = await resetServerUrlsToDefault();
    setBaseUrl(defaults.baseUrl);
    setAiServiceUrl(defaults.aiServiceUrl);
    setConnStatus(null);
    setNotice(`URL direset ke default: ${defaults.baseUrl}`);
  }

  async function handleTestAiOnly() {
    setBusy('ai');
    setError(null);
    setNotice(null);
    try {
      const savedAi = await saveAiServiceUrl(aiServiceUrl);
      setAiServiceUrl(savedAi);
      const health = await getAiHealth(savedAi);
      setAiHealth(health);
      setNotice(
        health.online
          ? `AI Service aktif (${health.model}) — ${health.loadedIdentities} identitas, ${health.totalEmbeddings} vektor.`
          : `AI Service di ${savedAi} tidak merespons (Standby).`,
      );
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCopyOrShareToken() {
    const token = apiKeyInput.trim();
    if (!token) return;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(token);
      setNotice('Bearer Token disalin ke clipboard.');
      return;
    }
    await Share.share({ message: token });
  }

  async function handleLogout() {
    setBusy('logout');
    setError(null);
    try {
      await logout();
      onLoggedOut();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      {onBack ? (
        <Pressable onPress={onBack} style={styles.backBtn}>
          <Text style={styles.backBtnText}>← Kembali</Text>
        </Pressable>
      ) : null}

      <Banner message={error} tone="error" onDismiss={() => setError(null)} />
      <Banner message={notice} tone="success" onDismiss={() => setNotice(null)} />

      <SectionTitle title="Akun Pengguna Aktif" />
      <Card>
        <View style={styles.rowBetween}>
          <Text style={styles.userName}>{user.name}</Text>
          <StatusBadge status={user.role} label={user.role.toUpperCase()} />
        </View>
        <Text style={styles.userEmail}>{user.email}</Text>
      </Card>

      <SectionTitle
        title="Konfigurasi Backend, AI Service & API Key"
        subtitle="Atur alamat Laravel API dan AI Engine (YOLO11 + ArcFace)"
      />
      <Card>
        <Text style={styles.label}>Base URL Laravel API</Text>
        <TextInput
          value={baseUrl}
          onChangeText={(val) => {
            setBaseUrl(val);
            setAiServiceUrl(deriveDefaultAiUrl(val));
          }}
          placeholder="http://localhost:8000/api"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />

        <View style={styles.presetRow}>
          {baseUrlPresets.map((preset) => {
            const active = baseUrl.trim().replace(/\/+$/, '') === preset.url;
            return (
              <Pressable
                key={preset.url}
                onPress={() => {
                  setBaseUrl(preset.url);
                  setAiServiceUrl(deriveDefaultAiUrl(preset.url));
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>AI Service URL (Port 8001)</Text>
        <TextInput
          value={aiServiceUrl}
          onChangeText={setAiServiceUrl}
          placeholder="http://127.0.0.1:8001"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />

        <View style={styles.presetRow}>
          {aiUrlPresets.map((preset) => {
            const active = aiServiceUrl.trim().replace(/\/+$/, '') === preset.url;
            return (
              <Pressable
                key={preset.url}
                onPress={() => setAiServiceUrl(preset.url)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {connStatus ? (
          <View style={styles.connBox}>
            <Text
              style={[
                styles.connText,
                { color: connStatus.backendOk ? COLORS.success : COLORS.danger },
              ]}
            >
              Backend:{' '}
              {connStatus.backendOk
                ? `OK (${connStatus.backendLatencyMs ?? 0} ms)`
                : 'OFFLINE'}{' '}
              — {connStatus.backendMessage}
            </Text>
            <Text
              style={[
                styles.connText,
                {
                  color:
                    connStatus.aiMode === 'external'
                      ? COLORS.success
                      : connStatus.aiMode === 'mock-laravel'
                        ? COLORS.warning
                        : COLORS.danger,
                },
              ]}
            >
              AI Engine ({connStatus.aiMode}): {connStatus.aiMessage}
            </Text>
          </View>
        ) : null}

        {aiHealth ? (
          <View style={styles.aiStatusBox}>
            <StatusBadge
              status={aiHealth.online ? 'active' : 'queued'}
              label={aiHealth.online ? 'AI ONLINE' : 'AI STANDBY'}
            />
            <Text style={styles.aiStatusText}>
              {aiHealth.model} • {aiHealth.loadedIdentities} identitas • {aiHealth.totalEmbeddings}{' '}
              embedding
            </Text>
          </View>
        ) : null}

        <View style={styles.btnRow}>
          <ActionButton
            title="Uji Koneksi"
            variant="outline"
            loading={busy === 'conn'}
            onPress={handleTestConnectionsOnly}
            style={styles.flex1}
          />
          <ActionButton
            title="Uji AI (:8001)"
            variant="outline"
            loading={busy === 'ai'}
            onPress={handleTestAiOnly}
            style={styles.flex1}
          />
          <ActionButton
            title="Reset"
            variant="outline"
            onPress={handleResetDefault}
            style={styles.resetBtn}
          />
        </View>

        <View style={styles.tokenHeader}>
          <Text style={styles.label}>Active API Key (Sanctum Bearer Token)</Text>
          <Pressable onPress={() => setShowFullToken((v) => !v)}>
            <Text style={styles.linkText}>{showFullToken ? 'Sembunyikan' : 'Tampilkan'}</Text>
          </Pressable>
        </View>

        <View style={styles.tokenPreviewBox}>
          <Text selectable style={styles.tokenPreviewText}>
            {showFullToken ? apiKeyInput : maskToken(apiKeyInput)}
          </Text>
        </View>

        <Text style={styles.label}>Perbarui API Key Secara Manual</Text>
        <TextInput
          value={apiKeyInput}
          onChangeText={setApiKeyInput}
          placeholder="Tempel Bearer Token baru..."
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry={!showFullToken}
          style={styles.input}
        />

        <View style={styles.btnRow}>
          <ActionButton
            title="Salin Token"
            variant="outline"
            onPress={handleCopyOrShareToken}
            style={styles.flex1}
          />
          <ActionButton
            title="Simpan & Uji Koneksi"
            loading={busy === 'test'}
            onPress={handleSaveAndTest}
            style={styles.flex1}
          />
        </View>
      </Card>

      <ActionButton
        title="Logout (Cabut Token Ini)"
        variant="danger"
        loading={busy === 'logout'}
        onPress={handleLogout}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 28 },
  backBtn: { marginBottom: 10, paddingVertical: 6 },
  backBtnText: { color: COLORS.primary, fontSize: 14, fontWeight: '700' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  userName: { fontSize: 17, fontWeight: '700', color: COLORS.text },
  userEmail: { fontSize: 13, color: COLORS.muted, marginTop: 4 },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginTop: 10, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    backgroundColor: COLORS.bg,
    color: COLORS.text,
    marginBottom: 8,
  },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  chip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: COLORS.bg,
  },
  chipActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  chipText: { fontSize: 11, fontWeight: '600', color: COLORS.muted },
  chipTextActive: { color: COLORS.primaryDark },
  aiStatusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 6,
  },
  aiStatusText: { flex: 1, fontSize: 12, color: COLORS.muted, fontWeight: '600' },
  aiTestBtn: { marginTop: 8, marginBottom: 6 },
  tokenHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  linkText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  tokenPreviewBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 10,
    marginBottom: 6,
  },
  tokenPreviewText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  resetBtn: { paddingHorizontal: 12 },
  connBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    padding: 10,
    gap: 4,
    marginTop: 8,
  },
  connText: { fontSize: 11, fontWeight: '600', lineHeight: 16 },
  flex1: { flex: 1 },
});
