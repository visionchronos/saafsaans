import type { AirReading, Severity } from './types';

/**
 * PM2.5 → US EPA Air Quality Index.
 * Breakpoints follow the 2024 revision of the EPA AQI (µg/m³, 24-hour PM2.5).
 * Source: US EPA, "Technical Assistance Document for the Reporting of Daily Air
 * Quality – the Air Quality Index (AQI)", 2024 breakpoint table.
 */
const PM25_BREAKPOINTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 9.0, 0, 50],
  [9.1, 35.4, 51, 100],
  [35.5, 55.4, 101, 150],
  [55.5, 125.4, 151, 200],
  [125.5, 225.4, 201, 300],
  [225.5, 325.4, 301, 500],
];

export function pm25ToAqi(pm25: number): number {
  const value = clamp(pm25, 0, 325.4);
  for (const [cLow, cHigh, iLow, iHigh] of PM25_BREAKPOINTS) {
    if (value <= cHigh) {
      const aqi = ((iHigh - iLow) / (cHigh - cLow)) * (value - cLow) + iLow;
      return Math.round(clamp(aqi, 0, 500));
    }
  }
  return 500;
}

/** Inverse of {@link pm25ToAqi}: turn a user-entered AQI back into a PM2.5 concentration. */
export function aqiToPm25(aqi: number): number {
  const value = clamp(aqi, 0, 500);
  for (const [cLow, cHigh, iLow, iHigh] of PM25_BREAKPOINTS) {
    if (value <= iHigh) {
      const pm = ((cHigh - cLow) / (iHigh - iLow)) * (value - iLow) + cLow;
      return round(clamp(pm, 0, 500), 1);
    }
  }
  return 325.4;
}

export function aqiToSeverity(aqi: number): Severity {
  if (aqi <= 50) return 'good';
  if (aqi <= 100) return 'moderate';
  if (aqi <= 150) return 'poor';
  if (aqi <= 200) return 'severe';
  return 'hazardous';
}

export const SEVERITY_LABEL: Record<Severity, string> = {
  good: 'Good',
  moderate: 'Moderate',
  poor: 'Poor',
  severe: 'Severe',
  hazardous: 'Hazardous',
};

/** Plain-language health guidance, written for a household rather than a clinician. */
export const SEVERITY_GUIDANCE: Record<Severity, string> = {
  good: 'Air is clean today. This is the best window for outdoor errands, exercise and airing out the house.',
  moderate:
    'Most people are fine. Keep outdoor exercise shorter, and let in outside air during the cleanest hours.',
  poor:
    'Sensitive groups — children, older adults, anyone with asthma or heart disease — should cut prolonged outdoor exertion. Everyone else: keep it moderate and avoid busy roads.',
  severe:
    'Treat today as an indoor day where you can. Masks outdoors, purifiers or a clean room indoors, no outdoor exercise, and no burning of any kind.',
  hazardous:
    'Emergency-level air. Stay indoors in a filtered room, seal gaps, keep everyone hydrated, and move outdoor work to another day. Seek medical advice for breathlessness, chest pain or wheeze.',
};

/** Severity as an ordered level, handy for thresholds and tests. */
export const SEVERITY_LEVEL: Record<Severity, number> = {
  good: 0,
  moderate: 1,
  poor: 2,
  severe: 3,
  hazardous: 4,
};

export interface SeverityTheme {
  /** Text colour that keeps ≥ 4.5:1 contrast on the card background. */
  ink: string;
  background: string;
  border: string;
}

export const SEVERITY_THEME: Record<Severity, SeverityTheme> = {
  good: { ink: '#0b5132', background: '#e7f6ec', border: '#9ed8b3' },
  moderate: { ink: '#5a4000', background: '#fdf3d8', border: '#e8c877' },
  poor: { ink: '#7a3300', background: '#fdeade', border: '#f0b58a' },
  severe: { ink: '#7d1220', background: '#fbe4e6', border: '#efa7ae' },
  hazardous: { ink: '#ffffff', background: '#7d1220', border: '#7d1220' },
};

/** Rough AQI band used for display; keeps the number meaningful to a family. */
export function bandDescription(aqi: number): string {
  const severity = aqiToSeverity(aqi);
  switch (severity) {
    case 'good':
      return 'air is clean';
    case 'moderate':
      return 'acceptable, with some risk for sensitive people';
    case 'poor':
      return 'unhealthy for children, older adults and anyone with a lung or heart condition';
    case 'severe':
      return 'unhealthy for everyone';
    case 'hazardous':
      return 'a health emergency for the whole household';
  }
}

export function buildReading(input: {
  pm25: number;
  temperatureC?: number | null;
  windKph?: number | null;
  observedAt?: string;
  origin?: AirReading['origin'];
  stationLabel: string;
}): AirReading {
  const pm25 = round(clamp(Number.isFinite(input.pm25) ? input.pm25 : 0, 0, 1000), 1);
  const aqiUs = pm25ToAqi(pm25);
  return {
    pm25,
    aqiUs,
    severity: aqiToSeverity(aqiUs),
    temperatureC:
      typeof input.temperatureC === 'number' && Number.isFinite(input.temperatureC)
        ? round(input.temperatureC, 1)
        : null,
    windKph:
      typeof input.windKph === 'number' && Number.isFinite(input.windKph)
        ? round(input.windKph, 1)
        : null,
    observedAt: input.observedAt ?? new Date().toISOString(),
    origin: input.origin ?? 'manual',
    stationLabel: input.stationLabel,
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function round(value: number, decimals = 0): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
