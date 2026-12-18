import React, { useEffect, useState } from 'react';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  clearApiKey,
  getUser,
  loadStoredAuthConfig,
  setOnUnauthorized,
  type User,
} from './src/api/client';
import { AiStatusPill } from './src/components/AiStatusPill';
import { COLORS } from './src/components/Ui';
import { AcademicScreen } from './src/screens/AcademicScreen';
import { AttendanceScreen } from './src/screens/AttendanceScreen';
import { AuthScreen } from './src/screens/AuthScreen';
import { DashboardScreen, type StaffNavTarget } from './src/screens/DashboardScreen';
import { ReportsScreen } from './src/screens/ReportsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { StudentPortalScreen } from './src/screens/StudentPortalScreen';
import { StudentsScreen } from './src/screens/StudentsScreen';
import { UsersScreen } from './src/screens/UsersScreen';

type StaffTabKey = 'dashboard' | 'attendance' | 'students' | 'reports' | 'academic' | 'users';

const STAFF_TABS: { key: StaffTabKey; label: string; title: string; adminOnly?: boolean }[] = [
  { key: 'dashboard', label: 'Dashboard', title: 'FacePresensi AI' },
  { key: 'attendance', label: 'Presensi', title: 'Kamera Presensi' },
  { key: 'students', label: 'Mahasiswa', title: 'Mahasiswa & Wajah' },
  { key: 'reports', label: 'Laporan', title: 'Rekap & Laporan' },
  { key: 'academic', label: 'Akademik', title: 'Akademik & Jadwal' },
  { key: 'users', label: 'Pengguna', title: 'Pengelolaan Akun', adminOnly: true },
];

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<StaffTabKey>('dashboard');
  const [studentsSegment, setStudentsSegment] = useState<'list' | 'register'>('list');
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    setOnUnauthorized(() => {
      clearApiKey();
      setUser(null);
      setShowSettings(false);
    });

    let mounted = true;
    async function bootstrap() {
      try {
        const { apiKey } = await loadStoredAuthConfig();
        if (apiKey) {
          const currentUser = await getUser();
          if (mounted) setUser(currentUser);
        }
      } catch {
        await clearApiKey();
        if (mounted) setUser(null);
      } finally {
        if (mounted) setBooting(false);
      }
    }
    bootstrap();

    return () => {
      mounted = false;
      setOnUnauthorized(null);
    };
  }, []);

  function handleStaffNavigate(
    tab: StaffNavTarget,
    opts?: { studentsSegment?: 'list' | 'register' },
  ) {
    if (opts?.studentsSegment) {
      setStudentsSegment(opts.studentsSegment);
    } else if (tab === 'students') {
      setStudentsSegment('list');
    }
    setShowSettings(false);
    setActiveTab(tab);
  }

  const currentTabMeta = STAFF_TABS.find((t) => t.key === activeTab) ?? STAFF_TABS[0];

  return (
    <View style={styles.outerBackdrop}>
      <SafeAreaView style={styles.mobileShell}>
        <ExpoStatusBar style="dark" />
        {booting ? (
          <View style={styles.bootContainer}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.bootText}>Memverifikasi sesi &amp; koneksi API...</Text>
          </View>
        ) : !user ? (
          <AuthScreen
            onAuthenticated={(authedUser) => {
              setUser(authedUser);
              setShowSettings(false);
              setActiveTab('dashboard');
            }}
          />
        ) : showSettings ? (
          <View style={styles.appContainer}>
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <Text style={styles.headerTitle}>API &amp; Pengaturan Akun</Text>
                <Text style={styles.headerSubtitle} numberOfLines={1}>
                  {user.name} · {user.role.toUpperCase()}
                </Text>
              </View>
              <AiStatusPill compact />
            </View>
            <View style={styles.content}>
              <SettingsScreen
                user={user}
                onUserUpdated={setUser}
                onLoggedOut={() => {
                  setUser(null);
                  setShowSettings(false);
                }}
                onBack={() => setShowSettings(false)}
              />
            </View>
          </View>
        ) : user.role === 'mahasiswa' ? (
          <StudentPortalScreen
            user={user}
            onOpenSettings={() => setShowSettings(true)}
            onLoggedOut={() => {
              setUser(null);
              setShowSettings(false);
            }}
          />
        ) : (
          <View style={styles.appContainer}>
            {/* Sticky Mobile Top Header */}
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <Text style={styles.headerTitle}>{currentTabMeta.title}</Text>
                <Text style={styles.headerSubtitle} numberOfLines={1}>
                  {user.name} · {user.role.toUpperCase()}
                </Text>
              </View>
              <View style={styles.headerRight}>
                <AiStatusPill compact />
                <Pressable onPress={() => setShowSettings(true)} style={styles.settingsPill}>
                  <Text style={styles.settingsPillText}>API/Akun</Text>
                </Pressable>
              </View>
            </View>

            {/* Active Screen Content */}
            <View style={styles.content}>
              {activeTab === 'dashboard' ? (
                <DashboardScreen onNavigate={handleStaffNavigate} />
              ) : null}
              {activeTab === 'attendance' ? <AttendanceScreen /> : null}
              {activeTab === 'students' ? (
                <StudentsScreen initialSegment={studentsSegment} />
              ) : null}
              {activeTab === 'reports' ? <ReportsScreen /> : null}
              {activeTab === 'academic' ? <AcademicScreen /> : null}
              {activeTab === 'users' && user.role === 'admin' ? <UsersScreen /> : null}
            </View>

            {/* Bottom Navigation Bar */}
            <View style={styles.bottomNav}>
              {STAFF_TABS.filter((tab) => !tab.adminOnly || user.role === 'admin').map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => {
                      if (tab.key === 'students') {
                        setStudentsSegment('list');
                      }
                      setActiveTab(tab.key);
                    }}
                    style={[styles.navItem, active && styles.navItemActive]}
                  >
                    <View style={[styles.navDot, active && styles.navDotActive]} />
                    <Text
                      style={[styles.navLabel, active && styles.navLabelActive]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.82}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  outerBackdrop: {
    flex: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
  },
  mobileShell: {
    flex: 1,
    width: '100%',
    maxWidth: 430,
    backgroundColor: COLORS.bg,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0,
  },
  bootContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  bootText: {
    fontSize: 13,
    color: COLORS.muted,
    fontWeight: '600',
  },
  appContainer: {
    flex: 1,
  },
  header: {
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
  },
  headerSubtitle: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 2,
  },
  settingsPill: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  settingsPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  content: {
    flex: 1,
  },
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingVertical: 7,
    paddingHorizontal: 4,
    gap: 2,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 2,
    borderRadius: 10,
  },
  navItemActive: {
    backgroundColor: COLORS.primarySoft,
  },
  navDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    backgroundColor: 'transparent',
    marginBottom: 3,
  },
  navDotActive: {
    backgroundColor: COLORS.primary,
  },
  navLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.muted,
  },
  navLabelActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
});
