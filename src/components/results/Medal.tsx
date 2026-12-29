/** Gold, silver and bronze for ranks 1–3: a ribboned medal with the rank on it. */
const TONES = {
  1: { face: '#F2C230', rim: '#B8860B', text: '#5C4100', label: 'Gold' },
  2: { face: '#D5D9E0', rim: '#8E949E', text: '#3B4048', label: 'Silver' },
  3: { face: '#E2A26B', rim: '#9A5B2A', text: '#4A2A0E', label: 'Bronze' },
} as const;

export function Medal({ rank, size = 32 }: { rank: 1 | 2 | 3; size?: number }) {
  const t = TONES[rank];
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={`${t.label} — rank ${rank}`} className="shrink-0">
      <path d="M9 2h5l3 8h-5z" fill="#EA5A2A" />
      <path d="M23 2h-5l-3 8h5z" fill="#1C1917" />
      <circle cx="16" cy="20" r="10" fill={t.rim} />
      <circle cx="16" cy="20" r="8" fill={t.face} />
      <text x="16" y="24.2" textAnchor="middle" fontSize="11" fontWeight="800" fontFamily="Sora, Inter, sans-serif" fill={t.text}>
        {rank}
      </text>
    </svg>
  );
}

export const isMedal = (rank: number | null): rank is 1 | 2 | 3 => rank === 1 || rank === 2 || rank === 3;
