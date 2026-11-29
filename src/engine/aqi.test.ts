import { describe, expect, it } from 'vitest';
import { aqiToPm25, aqiToSeverity, buildReading, pm25ToAqi } from './aqi';

describe('pm25ToAqi', () => {
  it('matches the published EPA breakpoint edges', () => {
    expect(pm25ToAqi(0)).toBe(0);
    expect(pm25ToAqi(9)).toBe(50);
    expect(pm25ToAqi(35.4)).toBe(100);
    expect(pm25ToAqi(55.4)).toBe(150);
    expect(pm25ToAqi(125.4)).toBe(200);
    expect(pm25ToAqi(225.4)).toBe(300);
  });

  it('interpolates inside a band', () => {
    // Midpoint of the 35.5–55.4 band should land mid-way between 101 and 150.
    const aqi = pm25ToAqi(45.45);
    expect(aqi).toBeGreaterThan(120);
    expect(aqi).toBeLessThan(130);
  });

  it('clamps beyond the top of the scale instead of returning NaN', () => {
    expect(pm25ToAqi(500)).toBe(500);
    expect(pm25ToAqi(-4)).toBe(0);
  });

  it('round-trips through aqiToPm25 within a microgram', () => {
    for (const pm25 of [2, 12, 48, 90, 180, 260, 320]) {
      expect(Math.abs(aqiToPm25(pm25ToAqi(pm25)) - pm25)).toBeLessThan(1);
    }
  });
});

describe('aqiToSeverity', () => {
  it('bands the index the way the card labels it', () => {
    expect(aqiToSeverity(20)).toBe('good');
    expect(aqiToSeverity(50)).toBe('good');
    expect(aqiToSeverity(51)).toBe('moderate');
    expect(aqiToSeverity(151)).toBe('severe');
    expect(aqiToSeverity(301)).toBe('hazardous');
  });
});

describe('buildReading', () => {
  it('derives severity and provenance from concentration', () => {
    const reading = buildReading({ pm25: 60, stationLabel: 'Delhi', origin: 'live', temperatureC: 9, windKph: 4 });
    expect(reading.aqiUs).toBe(154);
    expect(reading.severity).toBe('severe');
    expect(reading.origin).toBe('live');
    expect(reading.pm25).toBe(60);
  });

  it('rejects non-numeric input rather than showing NaN', () => {
    const reading = buildReading({ pm25: Number.NaN, stationLabel: 'Nowhere' });
    expect(reading.pm25).toBe(0);
    expect(reading.aqiUs).toBe(0);
  });
});
