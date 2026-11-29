/** Shared domain types for the SaafSaans assistant. */

export type Budget = 'low' | 'medium' | 'high';

export type CommuteMode =
  | 'walk'
  | 'cycle'
  | 'bus'
  | 'metro'
  | 'two-wheeler'
  | 'petrol-car'
  | 'diesel-car'
  | 'wfh';

export type CookingFuel = 'lpg' | 'piped-gas' | 'electric' | 'biomass';

export type Severity = 'good' | 'moderate' | 'poor' | 'severe' | 'hazardous';

export interface Vulnerabilities {
  children: boolean;
  seniors: boolean;
  respiratory: boolean;
}

export interface Profile {
  /** Display name of the city the plan is built for. */
  city: string;
  householdSize: number;
  commute: CommuteMode;
  commuteKmPerDay: number;
  cookingFuel: CookingFuel;
  vulnerabilities: Vulnerabilities;
  budget: Budget;
  /** Hours per day spent outdoors (commute, school run, work, exercise). */
  outdoorHours: number;
}

export interface AirReading {
  pm25: number;
  aqiUs: number;
  severity: Severity;
  temperatureC: number | null;
  windKph: number | null;
  /** ISO timestamp of the reading. */
  observedAt: string;
  /** `live` = fetched from the public air-quality API, `manual` = user supplied. */
  origin: 'live' | 'manual';
  stationLabel: string;
}

export type ActionCategory =
  | 'transport'
  | 'home'
  | 'cooking'
  | 'health'
  | 'community'
  | 'energy';

export type Slot = 'early-morning' | 'morning' | 'midday' | 'evening' | 'night';

/** Modelled effect of one action, all values per household per day unless noted. */
export interface Impact {
  /** Share (0..1) of the household's daily PM2.5 inhaled dose that is avoided. */
  exposureReduction: number;
  co2SavedKgPerDay: number;
  /** Rupees saved per month (0 when the action costs money instead). */
  rupeesSavedPerMonth: number;
  /** Rupees spent per month (0 when the action is free). */
  rupeesCostPerMonth: number;
}

export interface ActionContext {
  profile: Profile;
  air: AirReading;
}

export interface Action {
  id: string;
  title: string;
  category: ActionCategory;
  summary: string;
  /** Concrete, ordered steps a family can follow today. */
  steps: string[];
  /** Minimum budget tier needed. */
  budget: Budget;
  effort: 1 | 2 | 3;
  slots: Slot[];
  tags: readonly ('indoor' | 'outdoor' | 'routine' | 'low-cost')[];
  /** Personalised "why this applies to you" sentence. */
  why: string;
  /** Plain-language statement of what changes for the household. */
  benefit: string;
  impact: Impact;
  source: string;
}

export interface Plan {
  profile: Profile;
  air: AirReading;
  headline: string;
  guidance: string;
  actions: Action[];
  routine: { slot: Slot; label: string; items: Action[] }[];
  indoor: Action[];
  community: Action[];
  totals: {
    exposureReduction: number;
    co2SavedKgPerDay: number;
    co2SavedKgPerYear: number;
    rupeesSavedPerMonth: number;
    rupeesCostPerMonth: number;
  };
  /** Human-readable equivalents so the numbers mean something. */
  equivalents: string[];
  vulnerableMembers: string[];
}
