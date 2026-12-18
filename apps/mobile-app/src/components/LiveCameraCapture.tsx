import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PhotoAsset } from '../api/client';
import { ActionButton, Banner, COLORS } from './Ui';

export interface CameraSnapshot {
  asset: PhotoAsset;
  width: number;
  height: number;
}

interface LiveCameraCaptureProps {
  onCapture?: (asset: PhotoAsset) => void;
  captureLabel?: string;
  disabled?: boolean;
  showCaptureButton?: boolean;
  onActiveChange?: (active: boolean) => void;
  captureSnapshotRef?: React.MutableRefObject<(() => Promise<CameraSnapshot | null>) | null>;
  overlay?: React.ReactNode;
}

export function LiveCameraCapture({
  onCapture,
  captureLabel = 'Ambil Foto',
  disabled = false,
  showCaptureButton = true,
  onActiveChange,
  captureSnapshotRef,
  overlay,
}: LiveCameraCaptureProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [isActive, setIsActive] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [facing, setFacing] = useState<CameraType>('front');
  const [error, setError] = useState<string | null>(null);

  const cameraRef = useRef<CameraView | null>(null);
  const cameraReadyRef = useRef(false);
  const isCapturingRef = useRef(false);

  const stopCamera = useCallback(() => {
    cameraReadyRef.current = false;
    isCapturingRef.current = false;
    setIsActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setError(null);
    setIsStarting(true);
    try {
      if (!permission?.granted) {
        const res = await requestPermission();
        if (!res.granted) {
          setError(
            'Izin kamera ditolak. Aktifkan izin kamera di pengaturan perangkat atau browser lalu coba lagi.',
          );
          return;
        }
      }
      cameraReadyRef.current = false;
      setIsActive(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka kamera.');
    } finally {
      setIsStarting(false);
    }
  }, [permission?.granted, requestPermission]);

  useEffect(() => {
    onActiveChange?.(isActive);
  }, [isActive, onActiveChange]);

  useEffect(() => {
    return () => {
      cameraReadyRef.current = false;
      isCapturingRef.current = false;
      if (captureSnapshotRef) {
        captureSnapshotRef.current = null;
      }
    };
  }, [captureSnapshotRef]);

  const captureSnapshot = useCallback(async (): Promise<CameraSnapshot | null> => {
    if (!cameraRef.current || !isActive || !cameraReadyRef.current || isCapturingRef.current) {
      return null;
    }
    isCapturingRef.current = true;
    try {
      const pic = await cameraRef.current.takePictureAsync({
        quality: 0.65,
        shutterSound: false,
        skipProcessing: false,
      });
      if (!pic?.uri) return null;
      return {
        asset: {
          uri: pic.uri,
          fileName: `camera-${Date.now()}.jpg`,
          mimeType: 'image/jpeg',
        },
        width: pic.width,
        height: pic.height,
      };
    } catch {
      return null;
    } finally {
      isCapturingRef.current = false;
    }
  }, [isActive]);

  useEffect(() => {
    if (!captureSnapshotRef) return;
    captureSnapshotRef.current = isActive ? captureSnapshot : null;
    return () => {
      captureSnapshotRef.current = null;
    };
  }, [captureSnapshotRef, captureSnapshot, isActive]);

  const handleManualCapture = useCallback(async () => {
    const snap = await captureSnapshot();
    if (snap && onCapture) {
      onCapture(snap.asset);
    }
  }, [captureSnapshot, onCapture]);

  const handleFlipCamera = useCallback(() => {
    cameraReadyRef.current = false;
    setFacing((prev) => (prev === 'front' ? 'back' : 'front'));
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.frame}>
        {isActive ? (
          <>
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing={facing}
              mirror={facing === 'front'}
              onCameraReady={() => {
                cameraReadyRef.current = true;
              }}
            />
            <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
              {overlay}
            </View>
          </>
        ) : (
          <View style={styles.idleBox}>
            <View style={styles.idleIconWrap}>
              <Text style={styles.idleIconText}>CAM</Text>
            </View>
            <Text style={styles.idleTitle}>Kamera Belum Aktif</Text>
            <Text style={styles.idleSub}>
              Aktifkan kamera untuk memulai pemindaian wajah biometrik.
            </Text>
            <ActionButton
              title={isStarting ? 'Membuka Kamera...' : 'Nyalakan Kamera'}
              loading={isStarting}
              onPress={startCamera}
              style={styles.startBtn}
            />
          </View>
        )}
      </View>

      <Banner message={error} tone="error" onDismiss={() => setError(null)} />

      <View style={styles.controlsRow}>
        {isActive ? (
          <>
            {showCaptureButton ? (
              <ActionButton
                title={captureLabel}
                disabled={disabled}
                onPress={handleManualCapture}
                style={styles.captureBtn}
              />
            ) : null}
            <Pressable onPress={stopCamera} style={styles.ctrlBtn}>
              <Text style={styles.stopText}>Matikan</Text>
            </Pressable>
            <Pressable onPress={handleFlipCamera} style={styles.ctrlBtn}>
              <Text style={styles.ctrlText}>
                Balik ({facing === 'front' ? 'Depan' : 'Belakang'})
              </Text>
            </Pressable>
          </>
        ) : (
          <Pressable onPress={startCamera} disabled={isStarting} style={styles.ctrlBtn}>
            <Text style={styles.ctrlText}>Coba Buka Kamera</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
  },
  frame: {
    width: '100%',
    aspectRatio: 3 / 4,
    maxHeight: 380,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#0F172A',
    overflow: 'hidden',
    alignSelf: 'center',
  },
  idleBox: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  idleIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  idleIconText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primary,
  },
  idleTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  idleSub: {
    fontSize: 12,
    color: COLORS.muted,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 17,
  },
  startBtn: {
    marginTop: 14,
    paddingHorizontal: 18,
  },
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  captureBtn: {
    flex: 1,
    minHeight: 40,
    paddingVertical: 8,
  },
  ctrlBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  ctrlText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  stopText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.danger,
  },
});
