import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { AiHealthStatus } from '../types/api';

export function AiStatusPill() {
  const [health, setHealth] = useState<AiHealthStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const res = await api.getAiHealth();
      if (!cancelled) setHealth(res);
    };
    load();
    const timer = window.setInterval(load, 20000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const online = health?.online ?? false;

  return (
    <div
      title={
        online
          ? `${health?.loadedIdentities ?? 0} identitas • ${health?.totalEmbeddings ?? 0} embedding siap`
          : 'AI Service belum dijalankan di port 8001'
      }
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium shadow-2xs transition ${
        online
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
          : 'border-amber-200 bg-amber-50 text-amber-700'
      }`}
    >
      <span className="relative flex h-2 w-2">
        {online && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        )}
        <span
          className={`relative inline-flex h-2 w-2 rounded-full ${
            online ? 'bg-emerald-500' : 'bg-amber-500'
          }`}
        />
      </span>
      <span className="whitespace-nowrap">
        {online ? `AI Engine Active • ${health?.model || 'YOLO11 + ArcFace'}` : 'AI Engine Standby • Port 8001'}
      </span>
    </div>
  );
}
