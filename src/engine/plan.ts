import type { Action, ActionContext, AirReading, Plan, Profile, Severity } from './types';
import {
  ACTION_CATALOG,
  isAffordable,
  isRelevant,
  personalize,
  scoreAction,
  SLOT_LABEL,
  SLOT_ORDER,
} from './actions';
import { buildEquivalents, CO2_PER_KM, combineReductions } from './impact';
import { SEVERITY_GUIDANCE, SEVERITY_LABEL, bandDescription, round } from './aqi';
import { vulnerableLabels } from './profile';

const HOUSEHOLD_BASE_CO2_KG_PER_DAY = 1.5;

export function buildPlan(profile: Profile, air: AirReading): Plan {
  const ctx: ActionContext = { profile, air };

  const recommended = ACTION_CATALOG.filter((a) => isRelevant(a, ctx) && isAffordable(a, profile.budget))
    .map((a) => personalize(a, ctx))
    .sort((a, b) => scoreAction(b, ctx) - scoreAction(a, ctx));

  const measurable = recommended.filter((a) => a.impact.exposureReduction > 0 || a.impact.co2SavedKgPerDay > 0);

  const exposureReduction = combineReductions(measurable.map((a) => a.impact.exposureReduction));

  // A plan must never claim more carbon saved than the household plausibly
  // emits: transport emissions are capped, so overlapping car-related actions
  // cannot stack into a fantasy number.
  const transportEmissions =
    CO2_PER_KM[profile.commute] * profile.commuteKmPerDay + HOUSEHOLD_BASE_CO2_KG_PER_DAY;
  const rawCo2 = recommended.reduce((sum, a) => sum + a.impact.co2SavedKgPerDay, 0);
  const co2SavedKgPerDay = round(Math.min(rawCo2, transportEmissions * 0.9), 2);

  const rupeesSavedPerMonth = recommended.reduce((sum, a) => sum + a.impact.rupeesSavedPerMonth, 0);
  const rupeesCostPerMonth = recommended.reduce((sum, a) => sum + a.impact.rupeesCostPerMonth, 0);

  const routine = SLOT_ORDER.map((slot) => ({
    slot,
    label: SLOT_LABEL[slot],
    items: recommended.filter((a) => a.slots.includes(slot)).slice(0, 3),
  })).filter((block) => block.items.length > 0);

  const people = vulnerableLabels(profile.vulnerabilities);

  return {
    profile,
    air,
    headline: headline(air, people),
    guidance: guidance(air, people, profile),
    actions: recommended,
    routine,
    indoor: recommended.filter((a) => a.tags.includes('indoor')),
    community: recommended.filter((a) => a.category === 'community'),
    totals: {
      exposureReduction,
      co2SavedKgPerDay,
      co2SavedKgPerYear: Math.round(co2SavedKgPerDay * 365),
      rupeesSavedPerMonth,
      rupeesCostPerMonth,
    },
    equivalents: buildEquivalents(co2SavedKgPerDay * 365, rupeesSavedPerMonth),
    vulnerableMembers: people,
  };
}

function headline(air: AirReading, people: string[]): string {
  const who = people.length > 0 ? people.join(' and ') : 'everyone in the household';
  const opening = `AQI ${air.aqiUs} · ${SEVERITY_LABEL[air.severity]}`;
  switch (air.severity) {
    case 'good':
      return `${opening} — a good day to be outside with ${who}.`;
    case 'moderate':
      return `${opening} — mostly fine for ${who}, with care around traffic.`;
    case 'poor':
      return `${opening} — ${who} should keep outdoor time short today.`;
    case 'severe':
      return `${opening} — an indoor-first day for ${who}.`;
    case 'hazardous':
      return `${opening} — treat today as a health emergency for ${who}.`;
  }
}

function guidance(air: AirReading, people: string[], profile: Profile): string {
  const parts = [
    `Outdoor fine particulate (PM2.5) is ${Math.round(air.pm25)} µg/m³ near ${profile.city || 'you'}, which is ${bandDescription(air.aqiUs)}.`,
    SEVERITY_GUIDANCE[air.severity],
  ];
  if (people.length > 0) {
    parts.push(`Because your household includes ${people.join(' and ')}, the plan starts with protection before it starts with emissions.`);
  }
  if (profile.cookingFuel === 'biomass') {
    parts.push('Solid-fuel cooking is likely a larger indoor source than the air outside, so fuel switching ranks high here.');
  }
  if (air.temperatureC !== null && air.temperatureC <= 10) {
    parts.push('Cold, still air traps pollution near the ground, so early morning is likely the worst window — not the best one.');
  } else if (air.windKph !== null && air.windKph >= 20) {
    parts.push('There is a breeze today, which usually means the air clears faster than on a still day.');
  }
  return parts.join(' ');
}

/** Severity ordering helper used by the UI badge. */
export const SEVERITY_ORDER: Record<Severity, number> = {
  good: 0,
  moderate: 1,
  poor: 2,
  severe: 3,
  hazardous: 4,
};

export function topActions(plan: Plan, count = 3): Action[] {
  return plan.actions.slice(0, count);
}
