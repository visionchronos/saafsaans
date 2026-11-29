import { describe, expect, it } from 'vitest';
import { buildPlan } from './plan';
import { buildReading } from './aqi';
import { DEFAULT_PROFILE } from './profile';
import type { Profile } from './types';
import { ACTION_CATALOG } from './actions';

function profile(overrides: Partial<Profile> = {}): Profile {
  return { ...DEFAULT_PROFILE, city: 'Delhi', ...overrides };
}

const severeAir = buildReading({ pm25: 190, stationLabel: 'Delhi (live)', origin: 'live', temperatureC: 8, windKph: 3 });
const cleanAir = buildReading({ pm25: 8, stationLabel: 'London (live)', origin: 'live', temperatureC: 14, windKph: 18 });

describe('buildPlan — relevance', () => {
  it('never recommends a purifier on a clean day', () => {
    const plan = buildPlan(profile({ city: 'London' }), cleanAir);
    expect(plan.actions.map((a) => a.id)).not.toContain('clean-room');
    expect(plan.actions.map((a) => a.id)).not.toContain('diy-clean-room');
  });

  it('recommends masks and a clean room when the air is severe', () => {
    const ids = buildPlan(profile(), severeAir).actions.map((a) => a.id);
    expect(ids).toContain('n95-outdoors');
    expect(ids).toContain('clean-room');
  });

  it('drops actions above the household budget', () => {
    const lowBudget = buildPlan(profile({ budget: 'low' }), severeAir).actions;
    expect(lowBudget.every((a) => a.budget !== 'high')).toBe(true);
    expect(lowBudget.every((a) => a.budget !== 'medium')).toBe(true);
  });

  it('only suggests fuel switching to households that burn solid fuel', () => {
    expect(buildPlan(profile({ cookingFuel: 'lpg' }), severeAir).actions.map((a) => a.id)).not.toContain(
      'switch-cooking-fuel',
    );
    expect(buildPlan(profile({ cookingFuel: 'biomass' }), severeAir).actions.map((a) => a.id)).toContain(
      'switch-cooking-fuel',
    );
  });

  it('drops outdoor-protection advice for someone who is never outdoors', () => {
    const ids = buildPlan(profile({ outdoorHours: 0 }), severeAir).actions.map((a) => a.id);
    expect(ids).not.toContain('n95-outdoors');
    expect(ids).not.toContain('indoor-workout');
  });

  it('offers travel swaps only when a cleaner alternative exists', () => {
    const metroUser = buildPlan(profile({ commute: 'metro', commuteKmPerDay: 20 }), severeAir).actions.map((a) => a.id);
    expect(metroUser).not.toContain('swap-commute');

    const driver = buildPlan(profile({ commute: 'petrol-car', commuteKmPerDay: 20 }), severeAir).actions.map((a) => a.id);
    expect(driver).toContain('swap-commute');
  });
});

describe('buildPlan — personalisation', () => {
  it('puts the inhaler/action plan in front of a household with a lung condition', () => {
    const ids = buildPlan(
      profile({ vulnerabilities: { children: false, seniors: false, respiratory: true } }),
      severeAir,
    ).actions.map((a) => a.id);
    expect(ids).toContain('respiratory-plan');

    const healthy = buildPlan(
      profile({ vulnerabilities: { children: false, seniors: false, respiratory: false } }),
      severeAir,
    ).actions.map((a) => a.id);
    expect(healthy).not.toContain('respiratory-plan');
  });

  it('ranks fuel switching near the top for a biomass household', () => {
    const plan = buildPlan(profile({ cookingFuel: 'biomass' }), severeAir);
    const index = plan.actions.findIndex((a) => a.id === 'switch-cooking-fuel');
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThan(5);
  });

  it('names the vulnerable members in the headline and guidance', () => {
    const plan = buildPlan(profile({ vulnerabilities: { children: true, seniors: true, respiratory: false } }), severeAir);
    expect(plan.headline).toContain('children');
    expect(plan.headline).toContain('older adults');
    expect(plan.vulnerableMembers).toEqual(['children', 'older adults']);
  });

  it('explains every recommended action in the household’s own terms', () => {
    for (const action of buildPlan(profile(), severeAir).actions) {
      expect(action.why.length).toBeGreaterThan(20);
      expect(action.benefit.length).toBeGreaterThan(10);
      expect(action.steps.length).toBeGreaterThan(0);
      expect(action.source.length).toBeGreaterThan(5);
    }
  });
});

describe('buildPlan — accounting', () => {
  it('keeps the exposure reduction a plausible fraction', () => {
    const plan = buildPlan(profile(), severeAir);
    expect(plan.totals.exposureReduction).toBeGreaterThan(0);
    expect(plan.totals.exposureReduction).toBeLessThanOrEqual(0.95);
  });

  it('never claims more carbon saved than the household plausibly emits', () => {
    // 14 km/day in a petrol car ≈ 2.4 kg + 1.5 kg household baseline.
    const plan = buildPlan(profile({ commuteKmPerDay: 14 }), severeAir);
    expect(plan.totals.co2SavedKgPerDay).toBeLessThanOrEqual(2.4 + 1.5);
  });

  it('is stable across repeated runs', () => {
    const a = buildPlan(profile(), severeAir);
    const b = buildPlan(profile(), severeAir);
    expect(a.actions.map((x) => x.id)).toEqual(b.actions.map((x) => x.id));
    expect(a.totals).toEqual(b.totals);
  });

  it('produces a routine with at most three items per block and no empty blocks', () => {
    const plan = buildPlan(profile(), severeAir);
    expect(plan.routine.length).toBeGreaterThan(0);
    for (const block of plan.routine) {
      expect(block.items.length).toBeGreaterThan(0);
      expect(block.items.length).toBeLessThanOrEqual(3);
    }
  });

  it('has a unique action id in the catalog', () => {
    const ids = ACTION_CATALOG.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
