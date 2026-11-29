import type { Budget, CookingFuel, CommuteMode, Profile, Vulnerabilities } from './types';
import { clamp } from './aqi';

export const BUDGET_RANK: Record<Budget, number> = { low: 0, medium: 1, high: 2 };

export const COMMUTE_LABEL: Record<CommuteMode, string> = {
  walk: 'Walk',
  cycle: 'Cycle',
  bus: 'City bus',
  metro: 'Metro / train',
  'two-wheeler': 'Two-wheeler',
  'petrol-car': 'Petrol car',
  'diesel-car': 'Diesel car',
  wfh: 'Work from home',
};

export const COOKING_LABEL: Record<CookingFuel, string> = {
  lpg: 'LPG cylinder',
  'piped-gas': 'Piped gas',
  electric: 'Electric / induction',
  biomass: 'Wood, coal or dung (chulha)',
};

export const BUDGET_LABEL: Record<Budget, string> = {
  low: 'Tight budget',
  medium: 'Comfortable',
  high: 'Flexible',
};

export const DEFAULT_PROFILE: Profile = {
  city: '',
  householdSize: 4,
  commute: 'petrol-car',
  commuteKmPerDay: 14,
  cookingFuel: 'lpg',
  vulnerabilities: { children: true, seniors: false, respiratory: false },
  budget: 'medium',
  outdoorHours: 3,
};

const COMMUTE_MODES: CommuteMode[] = [
  'walk',
  'cycle',
  'bus',
  'metro',
  'two-wheeler',
  'petrol-car',
  'diesel-car',
  'wfh',
];

const COOKING_FUELS: CookingFuel[] = ['lpg', 'piped-gas', 'electric', 'biomass'];
const BUDGETS: Budget[] = ['low', 'medium', 'high'];

/** Free text that reaches the UI or the city lookup is bounded and stripped of control characters. */
export function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    // Control characters (including newlines) never belong in a city name or chip label.
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function pickEnum<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  return typeof value === 'string' && (allowed as string[]).includes(value)
    ? (value as T)
    : fallback;
}

function boundedNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''));
  if (!Number.isFinite(parsed)) return fallback;
  return clamp(parsed, min, max);
}

/**
 * Coerce any stored or user-supplied object into a valid Profile.
 * Everything downstream can then trust its ranges and enum values.
 */
export function sanitizeProfile(input: Partial<Profile> | null | undefined): Profile {
  const raw = input ?? {};
  const vulnerabilities = (raw.vulnerabilities ?? {}) as Partial<Vulnerabilities>;
  return {
    city: sanitizeText(raw.city, 60),
    householdSize: Math.round(boundedNumber(raw.householdSize, 1, 20, DEFAULT_PROFILE.householdSize)),
    commute: pickEnum(raw.commute, COMMUTE_MODES, DEFAULT_PROFILE.commute),
    commuteKmPerDay: Math.round(boundedNumber(raw.commuteKmPerDay, 0, 300, DEFAULT_PROFILE.commuteKmPerDay)),
    cookingFuel: pickEnum(raw.cookingFuel, COOKING_FUELS, DEFAULT_PROFILE.cookingFuel),
    vulnerabilities: {
      children: vulnerabilities.children === true,
      seniors: vulnerabilities.seniors === true,
      respiratory: vulnerabilities.respiratory === true,
    },
    budget: pickEnum(raw.budget, BUDGETS, DEFAULT_PROFILE.budget),
    outdoorHours: Math.round(boundedNumber(raw.outdoorHours, 0, 16, DEFAULT_PROFILE.outdoorHours) * 2) / 2,
  };
}

export function vulnerableLabels(v: Vulnerabilities): string[] {
  const labels: string[] = [];
  if (v.children) labels.push('children');
  if (v.seniors) labels.push('older adults');
  if (v.respiratory) labels.push('someone with a lung or heart condition');
  return labels;
}
