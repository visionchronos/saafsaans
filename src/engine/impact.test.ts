import { describe, expect, it } from 'vitest';
import { combineReductions, commuteSavings, dailyDose, idlingImpact, indoorConcentration } from './impact';
import type { ActionContext } from './types';
import { buildReading } from './aqi';
import { DEFAULT_PROFILE } from './profile';

const ctx: ActionContext = {
  profile: { ...DEFAULT_PROFILE, city: 'Delhi', outdoorHours: 4, cookingFuel: 'lpg' },
  air: buildReading({ pm25: 150, stationLabel: 'Delhi' }),
};

describe('dailyDose', () => {
  it('splits a day into an outdoor and an indoor component', () => {
    const dose = dailyDose(ctx);
    expect(dose.outdoor).toBeCloseTo(150 * 4, 5);
    expect(dose.indoor).toBeCloseTo(indoorConcentration(150, 'lpg') * 20, 5);
    expect(dose.total).toBeCloseTo(dose.outdoor + dose.indoor, 5);
  });

  it('counts solid-fuel cooking as a far larger indoor source', () => {
    const biomass = dailyDose({ ...ctx, profile: { ...ctx.profile, cookingFuel: 'biomass' } });
    expect(biomass.indoor).toBeGreaterThan(dailyDose(ctx).indoor * 1.5);
  });

  it('never goes negative when someone is outdoors all day', () => {
    const allDay = dailyDose({ ...ctx, profile: { ...ctx.profile, outdoorHours: 24 } });
    expect(allDay.indoor).toBe(0);
    expect(allDay.total).toBeGreaterThan(0);
  });
});

describe('combineReductions', () => {
  it('does not add reductions linearly', () => {
    expect(combineReductions([0.5, 0.5])).toBeCloseTo(0.75, 5);
  });

  it('is bounded even with many actions', () => {
    expect(combineReductions(Array.from({ length: 40 }, () => 0.4))).toBeLessThanOrEqual(0.95);
    expect(combineReductions([])).toBe(0);
  });
});

describe('commuteSavings', () => {
  it('saves nothing when the household already walks', () => {
    expect(commuteSavings('walk', 'walk', 20)).toEqual({ co2KgPerDay: 0, rupeesPerMonth: 0 });
  });

  it('saves more when a car is replaced by metro than by bus', () => {
    const metro = commuteSavings('petrol-car', 'metro', 20);
    const bus = commuteSavings('petrol-car', 'bus', 20);
    expect(metro.co2KgPerDay).toBeGreaterThan(bus.co2KgPerDay);
    expect(metro.rupeesPerMonth).toBeGreaterThan(0);
  });

  it('scales with distance', () => {
    expect(commuteSavings('petrol-car', 'metro', 40).co2KgPerDay).toBeCloseTo(
      commuteSavings('petrol-car', 'metro', 20).co2KgPerDay * 2,
      5,
    );
  });
});

describe('idlingImpact', () => {
  it('is zero with no idling and grows with minutes', () => {
    expect(idlingImpact(0).co2KgPerDay).toBe(0);
    expect(idlingImpact(20).co2KgPerDay).toBeGreaterThan(idlingImpact(10).co2KgPerDay);
  });
});
