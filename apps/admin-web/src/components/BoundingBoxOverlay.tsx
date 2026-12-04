import { useEffect, useState } from 'react';
import type { RecognitionResult } from '../types/api';

interface BoundingBoxOverlayProps {
  imageUrl: string;
  results: RecognitionResult[];
  selectedResultId?: number | null;
  onSelectResult?: (result: RecognitionResult) => void;
}

export function BoundingBoxOverlay({
  imageUrl,
  results,
  selectedResultId,
  onSelectResult,
}: BoundingBoxOverlayProps) {
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    setNaturalSize(null);
  }, [imageUrl]);

  // Hitung batas koordinat referensi: jika koordinat bbox dari MockAiService melebihi dimensi gambar kecil,
  // skalakan berdasarkan max(naturalWidth, maxX) agar bounding box tetap tampil rapi di dalam frame.
  const maxBoxX = results.reduce((acc, r) => {
    const x2 = Array.isArray(r.bbox) && r.bbox.length >= 4 ? Number(r.bbox[2]) : 0;
    return Math.max(acc, x2);
  }, 0);
  const maxBoxY = results.reduce((acc, r) => {
    const y2 = Array.isArray(r.bbox) && r.bbox.length >= 4 ? Number(r.bbox[3]) : 0;
    return Math.max(acc, y2);
  }, 0);

  const refWidth = naturalSize ? Math.max(naturalSize.width, maxBoxX + 40, 1) : 1;
  const refHeight = naturalSize ? Math.max(naturalSize.height, maxBoxY + 40, 1) : 1;

  return (
    <div className="flex w-full items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1">
      <div className="relative inline-block max-w-full">
        <img
          src={imageUrl}
          alt="Hasil deteksi wajah"
          onLoad={(e) => {
            const img = e.currentTarget;
            setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
          }}
          className="block max-w-full max-h-[460px] w-auto h-auto rounded-lg"
        />

        {naturalSize && results.length > 0 && (
          <div className="pointer-events-none absolute inset-0">
            {results.map((res, idx) => {
              if (!Array.isArray(res.bbox) || res.bbox.length < 4) return null;
              const [x1, y1, x2, y2] = res.bbox.map(Number);
              const leftPct = Math.max(0, Math.min(100, (x1 / refWidth) * 100));
              const topPct = Math.max(0, Math.min(100, (y1 / refHeight) * 100));
              const widthPct = Math.max(4, Math.min(100 - leftPct, ((x2 - x1) / refWidth) * 100));
              const heightPct = Math.max(4, Math.min(100 - topPct, ((y2 - y1) / refHeight) * 100));

              const isMatched = res.status === 'matched' && res.candidate_student;
              const isSelected = selectedResultId === res.id;
              const scorePct =
                res.similarity_score !== null && res.similarity_score !== undefined
                  ? `${Math.round(res.similarity_score * 100)}%`
                  : '';

              const label = isMatched
                ? `${res.candidate_student?.name} (${scorePct})`
                : `Unknown ${scorePct ? `(${scorePct})` : `#${idx + 1}`}`;

              return (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => onSelectResult?.(res)}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                  }}
                  className={`pointer-events-auto absolute rounded-md border-2 transition cursor-pointer ${
                    isMatched
                      ? 'border-emerald-400 bg-emerald-400/10'
                      : 'border-amber-400 bg-amber-400/10'
                  } ${isSelected ? 'ring-2 ring-white shadow-lg' : ''}`}
                >
                  <span
                    className={`absolute -top-6 left-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold shadow ${
                      isMatched
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
