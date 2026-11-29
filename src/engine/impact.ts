import type { ActionContext, CommuteMode, CookingFuel, Impact } from './types';
import { clamp } from './aqi';

/**
 * Exposure model
 * --------------
 * We estimate the household's daily inhaled PM2.5 "dose" in µg/m³·hours: the
 * concentration a person breathes, multiplied by the hours spent breathing it.
 * It is a deliberately simple screening model (the same shape used in WHO and
 * US EPA exposure assessments), not a medical prediction.
 *
 *   outdoor dose = outdoor PM2.5 × outdoor hours
 *   indoor  dose = indoor PM2.5 × indoor hours
 *   indoor  PM2.5 ≈ outdoor PM2.5 × infiltration factor (0.6 for a typical home
 *                   with windows shut, the mid-point of published indoor/outdoor
 *                   ratios for PM2.5 in urban homes)
 *
 * Solid-fuel cooking adds a large indoor source, which is why the biomass
 * multiplier is far bigger than any outdoor change.
 */
export const INDOOR_INFILTRATION = 0.6;

export function indoorConcentration(outdoorPm25: number, cookingFuel: CookingFuel): number {
  const base = outdoorPm25 * INDOOR_INFILTRATION;
  if (cookingFuel === 'biomass') return base + 90;
  if (cookingFuel === 'piped-gas' || cookingFuel === 'lpg') return base + 12;
  return base + 4;
}

export function dailyDose(ctx: ActionContext): { total: number; outdoor: number; indoor: number } {
  const { profile, air } = ctx;
  const outdoorHours = clamp(profile.outdoorHours, 0, 24);
  const indoorHours = 24 - outdoorHours;
  const outdoor = air.pm25 * outdoorHours;
  const indoor = indoorConcentration(air.pm25, profile.cookingFuel) * indoorHours;
  return { total: outdoor + indoor, outdoor, indoor };
}

/** Dose reduction from cutting time outdoors, e.g. moving exercise inside. */
export function outdoorShiftReduction(ctx: ActionContext, hoursMovedIndoors: number): number {
  const { total, outdoor } = dailyDose(ctx);
  if (total <= 0) return 0;
  const perHour = outdoor / Math.max(1, clamp(ctx.profile.outdoorHours, 0, 24));
  return clamp((perHour * hoursMovedIndoors) / total, 0, 0.9);
}

/**
 * Emission and cost factors.
 * - Petrol car 0.171 kg CO2/km, diesel 0.168 kg CO2/km: UK DEFRA/BEIS 2023
 *   conversion factors for average passenger cars.
 * - Two-wheeler 0.045 kg CO2/km, city bus 0.035 kg CO2/passenger-km,
 *   metro 0.020 kg CO2/passenger-km (typical Indian urban load factors).
 * - Fuel cost uses ₹8/km for a petrol car (≈₹105/litre at 13 km/l),
 *   ₹2.5/km for a two-wheeler, ₹1.5/km bus and ₹1.2/km metro fare.
 */
export const CO2_PER_KM: Record<CommuteMode, number> = {
  walk: 0,
  cycle: 0,
  bus: 0.035,
  metro: 0.02,
  'two-wheeler': 0.045,
  'petrol-car': 0.171,
  'diesel-car': 0.168,
  wfh: 0,
};

export const RUPEES_PER_KM: Record<CommuteMode, number> = {
  walk: 0,
  cycle: 0,
  bus: 1.5,
  metro: 1.2,
  'two-wheeler': 2.5,
  'petrol-car': 8,
  'diesel-car': 7.4,
  wfh: 0,
};

export const CLEANER_ALTERNATIVES: Record<CommuteMode, CommuteMode[]> = {
  walk: [],
  cycle: [],
  bus: ['metro'],
  // A metro trip is already the lowest-carbon motorised option; a bus is not an upgrade.
  metro: [],
  'two-wheeler': ['bus', 'metro'],
  'petrol-car': ['metro', 'bus', 'cycle'],
  'diesel-car': ['metro', 'bus', 'cycle'],
  wfh: [],
};

export function commuteSavings(
  from: CommuteMode,
  to: CommuteMode,
  kmPerDay: number,
): { co2KgPerDay: number; rupeesPerMonth: number } {
  const co2 = Math.max(0, CO2_PER_KM[from] - CO2_PER_KM[to]) * kmPerDay;
  const rupees = Math.max(0, RUPEES_PER_KM[from] - RUPEES_PER_KM[to]) * kmPerDay * 26;
  return { co2KgPerDay: round3(co2), rupeesPerMonth: Math.round(rupees) };
}

/**
 * Idling: a stationary car with the engine running burns roughly 0.6 litres per
 * hour (US DOE idle-fuel estimates for a 2-litre engine). 10 minutes a day over
 * a month is 3 hours of idling.
 */
export function idlingImpact(minutesPerDay: number): { co2KgPerDay: number; rupeesPerMonth: number } {
  const litresPerDay = (minutesPerDay / 60) * 0.6;
  return {
    co2KgPerDay: round3(litresPerDay * 2.31),
    rupeesPerMonth: Math.round(litresPerDay * 105 * 30),
  };
}

/** LPG cylinder ≈ ₹850 for 14.2 kg; a household uses ~1 cylinder a month. */
export const LPG_REPLACEMENT_RUPEES_PER_MONTH = 850;

export function makeImpact(partial: Partial<Impact>): Impact {
  return {
    exposureReduction: clamp(partial.exposureReduction ?? 0, 0, 0.9),
    co2SavedKgPerDay: Math.max(0, partial.co2SavedKgPerDay ?? 0),
    rupeesSavedPerMonth: Math.max(0, Math.round(partial.rupeesSavedPerMonth ?? 0)),
    rupeesCostPerMonth: Math.max(0, Math.round(partial.rupeesCostPerMonth ?? 0)),
  };
}

/**
 * Combine several independent reductions without double counting:
 * the dose avoided by a set of actions is 1 − Π(1 − rᵢ).
 */
export function combineReductions(reductions: number[]): number {
  const remaining = reductions.reduce((acc, r) => acc * (1 - clamp(r, 0, 1)), 1);
  return clamp(1 - remaining, 0, 0.95);
}

export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** 1 tree absorbs about 21 kg CO2 per year (US EPA estimate). */
export const KG_CO2_PER_TREE_YEAR = 21;

export function buildEquivalents(co2PerYear: number, rupeesPerMonth: number): string[] {
  const out: string[] = [];
  if (co2PerYear >= 1) {
    const trees = Math.max(1, Math.round(co2PerYear / KG_CO2_PER_TREE_YEAR));
    out.push(
      `About ${Math.round(co2PerYear)} kg less CO₂ a year — the yearly uptake of roughly ${trees} mature ${trees === 1 ? 'tree' : 'trees'}.`,
    );
    out.push(
      `Same CO₂ as driving about ${Math.round((co2PerYear / CO2_PER_KM['petrol-car']) ) .toLocaleString('en-IN')} km in a petrol car.`,
    );
  }
  if (rupeesPerMonth > 0) {
    out.push(`₹${rupeesPerMonth.toLocaleString('en-IN')} a month back in the household budget.`);
  }
  return out;
}
