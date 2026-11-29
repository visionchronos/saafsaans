import type { CSSProperties } from 'react';
import type { Severity } from '../engine/types';

/**
 * The horizon behind the masthead. Its haze thickens with today's PM2.5, so the
 * first thing a reader sees is calibrated to the actual reading rather than
 * being decoration: clear air is a thin, quiet band; hazardous air fills the sky.
 */

const RIDGES = [
  // far ridge
  'M0 246 C 160 218 282 254 424 238 C 566 222 646 188 786 198 C 926 208 1042 246 1200 228 L1200 560 L0 560 Z',
  // middle ridge
  'M0 352 C 122 328 212 300 332 318 C 452 336 522 380 642 372 C 762 364 842 320 962 318 C 1076 316 1140 342 1200 332 L1200 560 L0 560 Z',
  // near bank
  'M0 436 C 142 408 242 386 382 398 C 522 410 612 446 742 440 C 872 434 982 398 1102 404 C 1152 406 1180 418 1200 410 L1200 560 L0 560 Z',
];

/** Deterministic particulate field, so the sky looks the same on every render. */
function particles(count: number) {
  let seed = 20260114;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  return Array.from({ length: count }, () => ({
    cx: Number((rand() * 1200).toFixed(1)),
    cy: Number((150 + rand() * 330).toFixed(1)),
    r: Number((0.7 + rand() * 2.1).toFixed(1)),
    o: Number((0.2 + rand() * 0.42).toFixed(2)),
  }));
}

const DOTS = particles(88);

const TINT: Record<Severity, string> = {
  good: '#9ed8b3',
  moderate: '#e8c877',
  poor: '#f0b58a',
  severe: '#efa7ae',
  hazardous: '#cf5b66',
};

export default function HazeHorizon({ pm25, severity }: { pm25: number | null; severity: Severity | null }) {
  const density =
    pm25 === null || severity === null
      ? 0.3
      : Math.min(1, Math.max(0.3, 0.3 + pm25 / 260));

  const style = {
    '--haze-tint': severity ? TINT[severity] : '#8e938a',
    '--haze-density': density.toFixed(2),
  } as CSSProperties;

  return (
    <div className="haze" style={style} aria-hidden="true">
      <svg viewBox="0 0 1200 560" preserveAspectRatio="xMidYMax slice" focusable="false">
        <defs>
          <filter id="haze-soft" x="-15%" y="-15%" width="130%" height="130%">
            <feGaussianBlur stdDeviation="15" />
          </filter>
        </defs>
        <ellipse cx="950" cy="130" rx="290" ry="96" fill="currentColor" opacity="0.09" filter="url(#haze-soft)" />
        <g filter="url(#haze-soft)">
          <path d={RIDGES[0]} fill="currentColor" opacity="0.08" />
          <path d={RIDGES[1]} fill="currentColor" opacity="0.14" />
          <path d={RIDGES[2]} fill="currentColor" opacity="0.24" />
        </g>
        <g fill="currentColor">
          {DOTS.map((dot, index) => (
            <circle key={index} cx={dot.cx} cy={dot.cy} r={dot.r} opacity={dot.o} />
          ))}
        </g>
      </svg>
    </div>
  );
}
