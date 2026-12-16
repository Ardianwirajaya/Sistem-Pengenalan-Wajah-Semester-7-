import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getAiHealth, type AiHealthStatus } from '../api/client';
import { COLORS } from './Ui';

export function AiStatusPill({ compact = false }: { compact?: boolean }) {
  const [health, setHealth] = useState<AiHealthStatus | null>(null);
  const [showDetail, setShowDetail] = useState(false);

  const load = useCallback(async () => {
    const res = await getAiHealth();
    setHealth(res);
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [load]);

  const online = health?.online ?? false;

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => {
          load();
          setShowDetail((v) => !v);
        }}
        style={[styles.pill, online ? styles.pillOnline : styles.pillStandby]}
      >
        <View style={[styles.dot, online ? styles.dotOnline : styles.dotStandby]} />
        <Text style={[styles.text, online ? styles.textOnline : styles.textStandby]} numberOfLines={1}>
          {online
            ? compact
              ? 'AI Active'
              : `AI Active • ${health?.model || 'YOLO11'}`
            : compact
              ? 'AI Standby'
              : 'AI Standby • :8001'}
        </Text>
      </Pressable>
      {showDetail && health ? (
        <Text style={styles.detail}>
          {health.online
            ? `${health.loadedIdentities} identitas • ${health.totalEmbeddings} embedding`
            : 'AI Service belum aktif'}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'flex-end',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pillOnline: {
    borderColor: '#A7F3D0',
    backgroundColor: COLORS.successSoft,
  },
  pillStandby: {
    borderColor: '#FDE68A',
    backgroundColor: COLORS.warningSoft,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  dotOnline: {
    backgroundColor: COLORS.success,
  },
  dotStandby: {
    backgroundColor: COLORS.warning,
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
  },
  textOnline: {
    color: COLORS.success,
  },
  textStandby: {
    color: COLORS.warning,
  },
  detail: {
    fontSize: 10,
    color: COLORS.muted,
    marginTop: 2,
  },
});
