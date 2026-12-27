import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  checkConnections,
  deriveDefaultAiUrl,
  getAiUrlPresets,
  getApiConfig,
  getBaseUrlPresets,
  resetServerUrlsToDefault,
  saveAiServiceUrl,
  saveBaseUrl,
  USE_MOCK_API,
  type ServiceStatus,
  type User,
} from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ActionButton, Banner, COLORS, Card } from '../components/Ui';
import { formatError } from '../utils/media';

const DEMO_ACCOUNTS = [
  { label: 'Admin Sistem', login: 'admin@example.com', password: 'password', role: 'Admin' },
  { label: 'Dr. Budi Santoso', login: 'budi@example.com', password: 'password', role: 'Dosen' },
  { label: 'Dika (Mhs)', login: '2025005', password: '2025005', role: 'Mahasiswa' },
] as const;

export function AuthScreen({ onAuthenticated }: { onAuthenticated: (user: User) => void }) {
  const { login, loginWithToken } = useAuth();
  const initial = getApiConfig();
  const baseUrlPresets = getBaseUrlPresets();
  const aiUrlPresets = getAiUrlPresets();
  const [mode, setMode] = useState<'login' | 'token'>('login');
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl);
  const [aiServiceUrl, setAiServiceUrl] = useState(initial.aiServiceUrl);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [tokenInput, setTokenInput] = useState(initial.apiKey);
  const [loading, setLoading] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connStatus, setConnStatus] = useState<ServiceStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function persistServerUrls() {
    const savedBase = await saveBaseUrl(baseUrl);
    const savedAi = await saveAiServiceUrl(aiServiceUrl || deriveDefaultAiUrl(savedBase));
    setBaseUrl(savedBase);
    setAiServiceUrl(savedAi);
    return { savedBase, savedAi };
  }

  async function handleTestConnections() {
    setTestingConn(true);
    setError(null);
    try {
      const { savedBase, savedAi } = await persistServerUrls();
      const status = await checkConnections(savedBase, savedAi);
      setConnStatus(status);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setTestingConn(false);
    }
  }

  async function handleResetDefaultUrls() {
    const defaults = await resetServerUrlsToDefault();
    setBaseUrl(defaults.baseUrl);
    setAiServiceUrl(defaults.aiServiceUrl);
    setConnStatus(null);
  }

  async function handleLogin(targetIdentifier = identifier, targetPassword = password) {
    if (!targetIdentifier.trim() || !targetPassword) {
      setError('Email/NPM dan password wajib diisi.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await persistServerUrls();
      const loggedUser = await login(targetIdentifier.trim(), targetPassword);
      onAuthenticated(loggedUser);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleConnectToken() {
    if (!tokenInput.trim()) {
      setError('Masukkan Bearer Token / API Key terlebih dahulu.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await persistServerUrls();
      const loggedUser = await loginWithToken(tokenInput);
      onAuthenticated(loggedUser);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Clean White AI Hero */}
        <Card style={styles.heroCard}>
          <View style={styles.brandRow}>
            <View style={styles.brandBadge}>
              <Text style={styles.brandBadgeText}>AI</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.brandName}>FacePresensi AI</Text>
              <Text style={styles.brandSub}>Biometric Attendance Platform</Text>
            </View>
          </View>
          <Text style={styles.title}>Selamat Datang</Text>
          <Text style={styles.subtitle}>
            Masuk dengan Email (Admin/Dosen) atau NPM (Mahasiswa) untuk mengakses presensi biometrik YOLO11 + ArcFace.
          </Text>
          <View style={styles.featureRow}>
            <View style={styles.featurePill}>
              <Text style={styles.featureText}>YOLO11 + ArcFace</Text>
            </View>
            <View style={styles.featurePill}>
              <Text style={styles.featureText}>Auto Hadir / Telat</Text>
            </View>
            <View style={styles.featurePill}>
              <Text style={styles.featureText}>Portal NPM</Text>
            </View>
          </View>
        </Card>

        <Banner
          message={
            USE_MOCK_API
              ? 'Mode Mock API aktif (USE_MOCK_API = true). Kamu bisa tes semua alur tanpa backend aktif.'
              : null
          }
          tone="info"
        />
        <Banner message={error} tone="error" onDismiss={() => setError(null)} />

        {/* Login / Token Card */}
        <Card>
          <View style={styles.tabRow}>
            <Pressable
              onPress={() => {
                setMode('login');
                setError(null);
              }}
              style={[styles.modeTab, mode === 'login' && styles.modeTabActive]}
            >
              <Text style={[styles.modeTabText, mode === 'login' && styles.modeTabTextActive]}>
                Login Email / NPM
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMode('token');
                setError(null);
              }}
              style={[styles.modeTab, mode === 'token' && styles.modeTabActive]}
            >
              <Text style={[styles.modeTabText, mode === 'token' && styles.modeTabTextActive]}>
                API Key / Token
              </Text>
            </Pressable>
          </View>

          {mode === 'login' ? (
            <View>
              <Text style={styles.label}>Email / NPM</Text>
              <TextInput
                value={identifier}
                onChangeText={setIdentifier}
                placeholder="admin@example.com atau 2025005"
                keyboardType="default"
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />

              <Text style={styles.label}>Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                secureTextEntry
                style={styles.input}
              />

              <ActionButton
                title="Masuk ke Sistem"
                onPress={() => handleLogin()}
                loading={loading}
                style={styles.submitBtn}
              />

              <Text style={styles.demoHeading}>Akun Demo Cepat:</Text>
              <View style={styles.demoGrid}>
                {DEMO_ACCOUNTS.map((acc) => (
                  <Pressable
                    key={acc.login}
                    disabled={loading}
                    onPress={() => {
                      setIdentifier(acc.login);
                      setPassword(acc.password);
                      handleLogin(acc.login, acc.password);
                    }}
                    style={styles.demoChip}
                  >
                    <Text style={styles.demoChipTitle}>{acc.label}</Text>
                    <Text style={styles.demoChipSub}>
                      {acc.role} • {acc.login}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <View>
              <Text style={styles.label}>Bearer Token / API Key (Laravel Sanctum)</Text>
              <TextInput
                value={tokenInput}
                onChangeText={setTokenInput}
                placeholder="Tempel token dari POST /api/auth/login (mis. 1|abcde...)"
                autoCapitalize="none"
                autoCorrect={false}
                multiline
                numberOfLines={3}
                style={[styles.input, styles.tokenInput]}
              />
              <Text style={styles.hint}>
                Token akan dikirim sebagai header Authorization: Bearer &lt;token&gt; dan diverifikasi ke GET /api/user.
              </Text>
              <ActionButton
                title="Hubungkan dengan API Key"
                onPress={handleConnectToken}
                loading={loading}
                style={styles.submitBtn}
              />
            </View>
          )}
        </Card>

        {/* Collapsible Server Configuration */}
        <Card>
          <Pressable
            onPress={() => setShowServerConfig((v) => !v)}
            style={styles.serverToggleRow}
          >
            <View style={styles.flex}>
              <Text style={styles.serverToggleTitle}>Konfigurasi Server Backend & AI</Text>
              <Text style={styles.serverToggleSub} numberOfLines={1}>
                API: {baseUrl}
              </Text>
            </View>
            <Text style={styles.serverToggleAction}>
              {showServerConfig ? 'Tutup' : 'Ubah URL'}
            </Text>
          </Pressable>

          {showServerConfig ? (
            <View style={styles.serverConfigBody}>
              <Text style={styles.label}>Laravel API URL</Text>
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

              <Text style={styles.label}>AI Service URL (YOLO11 + ArcFace)</Text>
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

              <View style={styles.serverBtnRow}>
                <ActionButton
                  title="Uji Koneksi Backend & AI"
                  variant="outline"
                  loading={testingConn}
                  onPress={handleTestConnections}
                  style={styles.flex}
                />
                <ActionButton
                  title="Reset Default"
                  variant="outline"
                  onPress={handleResetDefaultUrls}
                  style={styles.resetBtn}
                />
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

              <Text style={styles.hint}>
                Default otomatis menyesuaikan perangkat: Web pakai 127.0.0.1:8000, Expo Go di HP otomatis memakai IP LAN bundler.
              </Text>
            </View>
          ) : null}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: {
    padding: 16,
    paddingBottom: 32,
  },
  heroCard: {
    backgroundColor: COLORS.surface,
    borderColor: '#C7D2FE',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  brandBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandBadgeText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  brandName: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
  },
  brandSub: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 1,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.text,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.muted,
    marginTop: 4,
    lineHeight: 19,
  },
  featureRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
  },
  featurePill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  featureText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 6,
    marginTop: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
    marginBottom: 6,
  },
  tokenInput: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 6,
  },
  chip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: COLORS.bg,
  },
  chipActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.muted,
  },
  chipTextActive: {
    color: COLORS.primaryDark,
  },
  hint: {
    fontSize: 11,
    color: COLORS.muted,
    lineHeight: 16,
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 4,
    marginBottom: 10,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },
  modeTabTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  submitBtn: {
    marginTop: 10,
  },
  demoHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.muted,
    marginTop: 16,
    marginBottom: 8,
  },
  demoGrid: {
    gap: 8,
  },
  demoChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  demoChipTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  demoChipSub: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 1,
  },
  serverToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  serverToggleTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  serverToggleSub: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 2,
  },
  serverToggleAction: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  serverConfigBody: {
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 8,
  },
  serverBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
    marginBottom: 8,
  },
  resetBtn: {
    paddingHorizontal: 12,
  },
  connBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    padding: 10,
    gap: 4,
    marginBottom: 8,
  },
  connText: {
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 16,
  },
});
