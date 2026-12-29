import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import type { UploadablePhotoAsset } from '../api/client';
import { ActionButton, COLORS } from './Ui';

export type BiometricStatusTone = 'idle' | 'scanning' | 'success' | 'failed' | 'warning';

interface LiveBiometricCameraProps {
  active: boolean;
  onActiveChange: (active: boolean) => void;
  captureSnapshotRef: React.MutableRefObject<(() => Promise<UploadablePhotoAsset | null>) | null>;
  statusBadgeText: string;
  statusTone: BiometricStatusTone;
  overlayFooter?: React.ReactNode;
}

export function LiveBiometricCamera({
  active,
  onActiveChange,
  captureSnapshotRef,
  statusBadgeText,
  statusTone,
  overlayFooter,
}: LiveBiometricCameraProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('front');
  const [cameraReady, setCameraReady] = useState(false);
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const cameraRef = useRef<CameraView | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (!active) {
      setCameraReady(false);
      inFlightRef.current = false;
    }
  }, [active]);

  const handleStart = useCallback(async () => {
    setCameraError(null);
    setStarting(true);
    try {
      const currentGranted = permission?.granted ?? false;
      if (!currentGranted) {
        const res = await requestPermission();
        if (!res.granted) {
          setCameraError(
            'Izin kamera ditolak. Aktifkan izin kamera pada pengaturan browser atau perangkat.',
          );
          onActiveChange(false);
          return;
        }
      }
      onActiveChange(true);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Gagal membuka kamera.');
      onActiveChange(false);
    } finally {
      setStarting(false);
    }
  }, [permission?.granted, requestPermission, onActiveChange]);

  const handleStop = useCallback(() => {
    setCameraReady(false);
    inFlightRef.current = false;
    onActiveChange(false);
  }, [onActiveChange]);

  const captureSnapshot = useCallback(async (): Promise<UploadablePhotoAsset | null> => {
    if (!active || !cameraReady || !cameraRef.current || inFlightRef.current) {
      return null;
    }
    inFlightRef.current = true;
    try {
      const picture = await cameraRef.current.takePictureAsync({
        quality: 0.55,
        skipProcessing: true,
        shutterSound: false,
      });
      if (!picture?.uri) return null;
      return {
        uri: picture.uri,
        fileName: `live-${Date.now()}.jpg`,
        mimeType: 'image/jpeg',
      };
    } catch {
      return null;
    } finally {
      inFlightRef.current = false;
    }
  }, [active, cameraReady]);

  useEffect(() => {
    captureSnapshotRef.current = active && cameraReady ? captureSnapshot : null;
    return () => {
      captureSnapshotRef.current = null;
    };
  }, [active, cameraReady, captureSnapshot, captureSnapshotRef]);

  const badgeColors =
    statusTone === 'success'
      ? { bg: COLORS.success, fg: '#FFFFFF', dot: '#FFFFFF' }
      : statusTone === 'failed'
        ? { bg: COLORS.danger, fg: '#FFFFFF', dot: '#FFFFFF' }
        : statusTone === 'warning'
          ? { bg: COLORS.warningSoft, fg: COLORS.warning, dot: COLORS.warning }
          : statusTone === 'scanning'
            ? { bg: 'rgba(255,255,255,0.95)', fg: COLORS.primaryDark, dot: COLORS.sky }
            : { bg: 'rgba(255,255,255,0.92)', fg: COLORS.text, dot: COLORS.success };

  return (
    <View style={styles.wrap}>
      <View style={styles.viewport}>
        {active ? (
          <>
            <CameraView
              ref={cameraRef}
              style={styles.camera}
              facing={facing}
              mirror={facing === 'front'}
              animateShutter={false}
              onCameraReady={() => setCameraReady(true)}
              onMountError={(e) => {
                setCameraError(e.message || 'Kamera tidak tersedia pada perangkat ini.');
                onActiveChange(false);
              }}
            />

            {/* Corner Biometric Brackets + Overlay */}
            <View style={styles.overlay} pointerEvents="none">
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />

              <View style={[styles.statusPill, { backgroundColor: badgeColors.bg }]}>
                <View style={[styles.statusDot, { backgroundColor: badgeColors.dot }]} />
                <Text style={[styles.statusText, { color: badgeColors.fg }]} numberOfLines={1}>
                  {statusBadgeText}
                </Text>
              </View>

              {!cameraReady ? (
                <View style={styles.loadingOverlay}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.loadingText}>Menyiapkan kamera...</Text>
                </View>
              ) : null}

              {overlayFooter ? <View style={styles.footerSlot}>{overlayFooter}</View> : null}
            </View>
          </>
        ) : (
          <View style={styles.placeholder}>
            <View style={styles.placeholderIcon}>
              <Text style={styles.placeholderIconText}>AI</Text>
            </View>
            <Text style={styles.placeholderTitle}>Kamera Belum Aktif</Text>
            <Text style={styles.placeholderSub}>
              Nyalakan kamera untuk memulai pemindaian wajah biometrik 5 detik otomatis.
            </Text>
            <ActionButton
              title={starting ? 'Membuka Kamera...' : 'Nyalakan Kamera'}
              loading={starting}
              onPress={handleStart}
              style={styles.startBtn}
            />
          </View>
        )}
      </View>

      {cameraError ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{cameraError}</Text>
        </View>
      ) : null}

      {active ? (
        <View style={styles.controlsRow}>
          <Pressable onPress={handleStop} style={[styles.ctrlBtn, styles.ctrlDanger]}>
            <Text style={styles.ctrlDangerText}>Matikan Kamera</Text>
          </Pressable>
          <Pressable
            onPress={() => setFacing((f) => (f === 'front' ? 'back' : 'front'))}
            style={styles.ctrlBtn}
          >
            <Text style={styles.ctrlText}>
              Balik ({facing === 'front' ? 'Depan' : 'Belakang'})
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
  },
  viewport: {
    height: 300,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#0F172A',
  },
  camera: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    padding: 12,
    justifyContent: 'space-between',
  },
  corner: {
    position: 'absolute',
    width: 24,
    height: 24,
  },
  cornerTL: {
    top: 12,
    left: 12,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderColor: '#38BDF8',
    borderTopLeftRadius: 8,
  },
  cornerTR: {
    top: 12,
    right: 12,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderColor: '#818CF8',
    borderTopRightRadius: 8,
  },
  cornerBL: {
    bottom: 12,
    left: 12,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderColor: '#818CF8',
    borderBottomLeftRadius: 8,
  },
  cornerBR: {
    bottom: 12,
    right: 12,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderColor: '#38BDF8',
    borderBottomRightRadius: 8,
  },
  statusPill: {
    alignSelf: 'flex-start',
    marginLeft: 16,
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  loadingOverlay: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  loadingText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  footerSlot: {
    alignSelf: 'flex-end',
    marginBottom: 4,
    marginRight: 4,
  },
  placeholder: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  placeholderIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  placeholderIconText: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primary,
  },
  placeholderTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  placeholderSub: {
    fontSize: 12,
    color: COLORS.muted,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 14,
    lineHeight: 17,
  },
  startBtn: {
    minWidth: 170,
  },
  errorBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FECDD3',
    backgroundColor: COLORS.dangerSoft,
    padding: 10,
  },
  errorText: {
    fontSize: 12,
    color: COLORS.danger,
    fontWeight: '600',
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  ctrlBtn: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingVertical: 9,
    alignItems: 'center',
  },
  ctrlDanger: {
    borderColor: '#FECDD3',
    backgroundColor: COLORS.dangerSoft,
  },
  ctrlText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  ctrlDangerText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.danger,
  },
});
