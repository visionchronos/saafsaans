import type { Action, ActionContext, ActionCategory, Budget, Slot } from './types';
import { clamp, SEVERITY_LEVEL } from './aqi';
import {
  CLEANER_ALTERNATIVES,
  CO2_PER_KM,
  commuteSavings,
  dailyDose,
  RUPEES_PER_KM,
  indoorConcentration,
  INDOOR_INFILTRATION,
  LPG_REPLACEMENT_RUPEES_PER_MONTH,
  makeImpact,
  outdoorShiftReduction,
} from './impact';
import { BUDGET_RANK, COMMUTE_LABEL, COOKING_LABEL, vulnerableLabels } from './profile';

export const SLOT_ORDER: Slot[] = ['early-morning', 'morning', 'midday', 'evening', 'night'];

export const SLOT_LABEL: Record<Slot, string> = {
  'early-morning': 'Early morning (5–8 am)',
  morning: 'Morning (8 am–12 pm)',
  midday: 'Midday (12–4 pm)',
  evening: 'Evening (4–8 pm)',
  night: 'Night (8 pm–bed)',
};

export const CATEGORY_LABEL: Record<ActionCategory, string> = {
  transport: 'Getting around',
  home: 'Indoor air',
  cooking: 'Cooking & fuel',
  health: 'Health & protection',
  community: 'Community',
  energy: 'Energy & bills',
};

const indoorHours = (ctx: ActionContext) => 24 - clamp(ctx.profile.outdoorHours, 0, 24);
const outdoorHours = (ctx: ActionContext) => clamp(ctx.profile.outdoorHours, 0, 24);
const doseShare = (ctx: ActionContext, dose: number) => {
  const total = dailyDose(ctx).total;
  return total <= 0 ? 0 : clamp(dose / total, 0, 0.9);
};
const sensitive = (ctx: ActionContext) => {
  const v = ctx.profile.vulnerabilities;
  return v.children || v.seniors || v.respiratory;
};

/** Best cleaner alternative to the household's current commute, if any. */
export function bestAlternative(ctx: ActionContext) {
  return CLEANER_ALTERNATIVES[ctx.profile.commute][0] ?? null;
}

function buildActions(): Action[] {
  return [
    // ---------------------------------------------------------------- transport
    {
      id: 'swap-commute',
      title: 'Shift the daily commute to metro or bus',
      category: 'transport',
      summary: 'Same journey, a fraction of the tailpipe emissions — and far less air pulled into your lungs.',
      steps: [
        'Pick the two days this week with the longest commute and try metro or bus on those days first.',
        'Check whether your workplace or school offers a shuttle or a metro feeder service.',
        'Keep a mask and a spare top-up card in your bag so the switch is frictionless.',
        'Log the trips you actually swapped — three weeks is usually enough for it to stick.',
      ],
      budget: 'low',
      effort: 2,
      slots: ['morning', 'evening'],
      tags: ['routine', 'outdoor'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'DEFRA/BEIS 2023 greenhouse-gas conversion factors for passenger transport.',
    },
    {
      id: 'combine-trips',
      title: 'Chain errands into one trip instead of four',
      category: 'transport',
      summary: 'Cold starts and short hops are the dirtiest kilometres a car does. One loop beats four.',
      steps: [
        'Write the week’s errands on one list and sort them by direction.',
        'Do them in a single loop, starting with the furthest stop so the engine is warm.',
        'Where possible, move a stop to a walking or delivery option.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['midday'],
      tags: ['routine'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Short-trip fuel penalty from US DOE / Oak Ridge cold-start data.',
    },
    {
      id: 'no-idling',
      title: 'Switch the engine off while waiting',
      category: 'transport',
      summary: 'School gates and signals are where idling quietly adds up — for the car and for the children standing beside it.',
      steps: [
        'Switch off if you will be stationary for more than 30 seconds (modern engines restart cheaply).',
        'At the school gate, park and walk the last 100 m instead of queueing with the engine on.',
        'Ask your society or school to put up a no-idling sign at the gate.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['morning', 'evening'],
      tags: ['routine', 'low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Idle fuel use ≈ 0.6 l/h for a 2-litre engine (US DOE idle-reduction estimates).',
    },
    {
      id: 'short-trips-on-foot',
      title: 'Walk or cycle anything under 2 km',
      category: 'transport',
      summary: 'Short car trips are the most polluting per kilometre. On clean hours they are also the easiest to replace.',
      steps: [
        'Mark the three trips you make most often that are under 2 km.',
        'Replace one of them this week with walking or cycling, on the cleanest hour of the day.',
        'Keep a basket or backpack ready so shopping trips do not need a car.',
      ],
      budget: 'low',
      effort: 2,
      slots: ['morning', 'evening'],
      tags: ['outdoor', 'routine'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'DEFRA/BEIS 2023: walking and cycling are zero-emission at the tailpipe.',
    },

    // --------------------------------------------------------------------- home
    {
      id: 'clean-room',
      title: 'Set up one filtered clean room',
      category: 'home',
      summary: 'A HEPA purifier sized to one bedroom cuts that room’s PM2.5 by roughly 80% while it runs.',
      steps: [
        'Choose the room where the household sleeps or spends the most time.',
        'Pick a purifier whose CADR is at least 2.5× the room’s floor area in m² (a 12 m² room needs ~200 m³/h of clean-air delivery).',
        'Run it on high for 30 minutes before sleep, then on low or auto overnight.',
        'Keep doors and windows shut in that room; re-circulate rather than pull in outside air.',
      ],
      budget: 'medium',
      effort: 1,
      slots: ['evening', 'night'],
      tags: ['indoor'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'HEPA filtration field studies report 60–85% indoor PM2.5 reduction in a closed room.',
    },
    {
      id: 'diy-clean-room',
      title: 'Build a low-cost fan-and-filter clean room',
      category: 'home',
      summary: 'A box fan with a high-efficiency furnace filter is a well-tested budget alternative when a purifier is out of reach.',
      steps: [
        'Get a box fan and a MERV-13 (or F7–F9) filter of the same size.',
        'Fix the filter to the intake side with the arrow pointing towards the fan, and seal the edges with tape.',
        'Run it in the bedroom with the door shut, 1–2 hours before sleep.',
        'Replace the filter when it turns grey — usually every 6–8 weeks in smog season.',
      ],
      budget: 'low',
      effort: 2,
      slots: ['evening', 'night'],
      tags: ['indoor', 'low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Public-health guidance on DIY portable air cleaners (e.g. US EPA indoor-air filtration guidance).',
    },
    {
      id: 'shut-the-gaps',
      title: 'Seal the gaps and keep windows shut on bad days',
      category: 'home',
      summary: 'Most indoor PM2.5 on a smog day leaks in through cracks, not through the walls.',
      steps: [
        'Run a strip of weather seal along the bottom of doors and around window frames.',
        'Keep windows and doors closed while outdoor air is poor, and open them only in the cleanest hour.',
        'Use a damp cloth along window sills weekly — that is where the dust settles first.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['morning'],
      tags: ['indoor', 'low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Indoor/outdoor PM2.5 ratios in urban homes: infiltration ≈ 0.5–0.7 with windows closed.',
    },
    {
      id: 'wet-dust',
      title: 'Wet-mop instead of dry sweeping',
      category: 'home',
      summary: 'Dry sweeping lifts settled dust back into the air your children breathe.',
      steps: [
        'Replace the broom with a damp mop or a damp microfibre cloth once a day.',
        'Wipe high surfaces and fan blades monthly — that is where the dust reservoir sits.',
        'Avoid vacuuming without a HEPA filter on a severe day.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['midday'],
      tags: ['indoor', 'low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Resuspension of settled dust is a recognised indoor PM source (US EPA indoor air quality).',
    },
    {
      id: 'no-indoor-smoke',
      title: 'Drop incense, candles and mosquito coils indoors',
      category: 'home',
      summary: 'A single coil can produce as much fine particulate as dozens of cigarettes. In smog season the indoor source matters more than the outdoor one.',
      steps: [
        'Move any burning — incense, camphor, candles, coils — outdoors or stop it entirely.',
        'Use a plug-in or lotion-based mosquito repellent instead of a coil.',
        'If your household will not give up incense, burn it with an exhaust fan running and the room ventilated afterwards.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['evening'],
      tags: ['indoor', 'low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Chamber studies of mosquito coils and incense report very high PM2.5 emission rates indoors.',
    },
    {
      id: 'kitchen-exhaust',
      title: 'Run the kitchen exhaust every time you cook',
      category: 'home',
      summary: 'Cooking is the biggest indoor PM source in most homes. The chimney only helps if it is actually switched on — and vented outside.',
      steps: [
        'Start the exhaust fan a minute before the pan heats and leave it on for 10 minutes after.',
        'Check that the duct actually leads outdoors, not just into the loft or the next room.',
        'Cook on the back burners, which sit under the hood’s suction.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['morning', 'evening'],
      tags: ['indoor', 'low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Cooking is identified as the dominant indoor PM2.5 source in Indian household studies.',
    },

    // -------------------------------------------------------------- cooking/fuel
    {
      id: 'switch-cooking-fuel',
      title: 'Move cooking off wood, coal or dung',
      category: 'cooking',
      summary: 'A solid-fuel chulha is the single largest source of PM2.5 a household can control.',
      steps: [
        'Check whether your household qualifies for a subsidised LPG connection (Ujjwala-type schemes) or a free induction hob scheme.',
        'Move one meal a day to the clean fuel first — breakfast is usually the easiest.',
        'Keep the old stove only for outdoor use, never inside a closed kitchen.',
        'If a cylinder deposit is the blocker, ask your local distributor about the EMI or refill-only option.',
      ],
      budget: 'medium',
      effort: 3,
      slots: ['morning', 'evening'],
      tags: ['indoor'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'WHO household air pollution estimates: solid-fuel cooking drives very high indoor PM2.5.',
    },
    {
      id: 'pressure-cooker',
      title: 'Cover the pan and use the pressure cooker',
      category: 'energy',
      summary: 'Lids and pressure cooking cut fuel use by around a fifth — less gas burnt, less moisture and smoke in the kitchen.',
      steps: [
        'Use a lid on every pan, and match the burner size to the pan base.',
        'Soak lentils and beans before cooking to shorten the boil.',
        'Switch off the gas two minutes before the dish is done and let the retained heat finish it.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['morning', 'evening'],
      tags: ['low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Fuel-saving potential of lidded and pressure cooking ≈ 20% (household energy studies).',
    },

    // -------------------------------------------------------------------- health
    {
      id: 'n95-outdoors',
      title: 'Wear a fitted N95 outdoors',
      category: 'health',
      summary: 'A well-sealed N95 filters about 90% of the fine particles you would otherwise breathe on the street.',
      steps: [
        'Choose an N95/FFP2 with a nose clip — surgical and cloth masks leak at the edges and do very little for PM2.5.',
        'Pinch the clip so no air escapes around the nose; a quick check is that your glasses stop fogging.',
        'Replace it when it gets damp or dirty; do not reuse a mask that has been crushed in a pocket.',
        'Children need a child-size mask, and children under two should not wear one at all.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['morning', 'evening'],
      tags: ['outdoor', 'low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Fit-tested N95 respirators show ≈ 90% filtration of PM2.5-sized particles.',
    },
    {
      id: 'indoor-workout',
      title: 'Move the workout and playtime indoors',
      category: 'health',
      summary: 'Exercise multiplies the air you pull in. On a severe day that turns a jog into a big dose.',
      steps: [
        'Shift the walk, run or cycle to an indoor routine on any day above AQI 150.',
        'Keep indoor play to the clean room, and skip high-intensity indoor exercise if the room is unfiltered.',
        'Reschedule outdoor sport for the cleanest morning of the week instead of cancelling it.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['morning', 'evening'],
      tags: ['indoor', 'low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Minute ventilation rises 5–10× during vigorous exercise, multiplying inhaled dose.',
    },
    {
      id: 'respiratory-plan',
      title: 'Keep the inhaler and the action plan within reach',
      category: 'health',
      summary: 'On smog days, an asthma or COPD flare is more likely — and it is easier to handle when nothing has to be found in a hurry.',
      steps: [
        'Check that reliever inhalers are in date and not empty, and keep one in the bag and one at home.',
        'Agree with the household where the written action plan and the doctor’s number live.',
        'Know the warning signs: breathlessness at rest, chest tightness, blue lips — go to a clinic the same day.',
        'Ask the doctor before smog season about a winter dose review.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['early-morning'],
      tags: ['low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'WHO and GINA guidance on asthma management during air-pollution episodes.',
    },
    {
      id: 'avoid-solid-fuel-heating',
      title: 'Do not burn coal, wood or waste for warmth',
      category: 'health',
      summary: 'Burning anything indoors for heat moves the pollution source inside the room.',
      steps: [
        'Warm the person, not the street: an electric blanket or hot-water bag heats you for a fraction of the energy.',
        'Never burn coal, wood, plastic or waste indoors — including in an angeethi or a sigri.',
        'If power is unreliable, use a hot-water bag and keep one room insulated and draught-sealed instead.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['night'],
      tags: ['indoor', 'low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Solid-fuel combustion indoors is a major PM2.5 and carbon-monoxide source (WHO).',
    },
    {
      id: 'hydrate-saline',
      title: 'Keep everyone hydrated and rinse the nose',
      category: 'health',
      summary: 'A saline nasal rinse and steady water intake ease the irritation that smog days cause.',
      steps: [
        'Keep water bottles where the family can see them; aim for pale-yellow urine as the simple check.',
        'Use a saline spray or a plain saline rinse after time outdoors.',
        'Wash face and hands after the commute, before touching food.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['morning', 'evening'],
      tags: ['low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Standard clinical advice for particulate-related airway irritation.',
    },
    {
      id: 'ventilate-clean-hour',
      title: 'Air the house in its cleanest hour',
      category: 'home',
      summary: 'Indoor air can be dirtier than outdoor air. When the outside air is genuinely clean, opening up is the cheapest purifier there is.',
      steps: [
        'Check the AQI before opening windows; the cleanest window in most Indian cities is mid-afternoon.',
        'Open opposite windows for 10–15 minutes to flush the room, then close them again.',
        'Skip this entirely on a severe or hazardous day.',
      ],
      budget: 'low',
      effort: 1,
      slots: ['midday'],
      tags: ['indoor', 'low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Indoor CO₂ and VOC build-up under closed-window conditions; ventilation resets it.',
    },

    // ----------------------------------------------------------------- community
    {
      id: 'share-school-run',
      title: 'Share the school run with two neighbours',
      category: 'community',
      summary: 'Four cars making the same trip become one. The emissions drop in the same proportion as the queue at the gate.',
      steps: [
        'Find two families on your route and agree a weekly rotation.',
        'Fix the pickup time and share a group chat so nobody waits with the engine running.',
        'On severe days, one adult can escort all the children instead of four separate cars.',
      ],
      budget: 'low',
      effort: 2,
      slots: ['morning', 'evening'],
      tags: ['routine'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Vehicle occupancy is the strongest lever on per-child commute emissions.',
    },
    {
      id: 'report-burning',
      title: 'Report open waste and leaf burning',
      category: 'community',
      summary: 'A single burning pile is a local PM2.5 source for the whole street — and most municipalities act on a geotagged report.',
      steps: [
        'Photograph the pile with the location switched on.',
        'File it on your municipal app or the national air-quality complaint channel the same day.',
        'Tell the local resident group; repeat reports on the same spot are what trigger an inspection.',
        'Offer the sweeper or gardener a covered bin instead of a match.',
      ],
      budget: 'low',
      effort: 2,
      slots: ['morning', 'evening'],
      tags: ['outdoor'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Municipal solid-waste burning is a documented local PM2.5 hotspot in Indian cities.',
    },
    {
      id: 'shared-clean-room',
      title: 'Open your clean room to a neighbour who has none',
      category: 'community',
      summary: 'Not every household can buy a purifier. A shared clean room protects the people who cannot.',
      steps: [
        'Pick two afternoons a week when the clean room is open to older neighbours or a family with a newborn.',
        'Keep masks and water at the door, and a chair by the purifier.',
        'If your building has a community hall, ask the RWA to fund one shared purifier for it.',
      ],
      budget: 'medium',
      effort: 2,
      slots: ['midday', 'evening'],
      tags: ['indoor'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Clean-room sharing is a common community response in severe-episode public-health guidance.',
    },
    {
      id: 'water-street-trees',
      title: 'Adopt the street trees on your route',
      category: 'community',
      summary: 'A mature tree canopy measurably lowers particulate levels at street level — but only if the saplings survive their first summers.',
      steps: [
        'Pick three young trees near your home and water them twice a week in the dry months.',
        'Ask the RWA to protect the base with a guard so they are not paved over.',
        'Add tree pits to the next municipal complaint list rather than planting new saplings that nobody waters.',
      ],
      budget: 'low',
      effort: 2,
      slots: ['early-morning'],
      tags: ['outdoor', 'low-cost'],
      why: '',
      benefit: '',
      impact: makeImpact({}),
      source: 'Urban canopy studies report local PM reductions of a few percent to ~15% under canopy.',
    },
  ];
}

export const ACTION_CATALOG: readonly Action[] = buildActions();

export function actionById(id: string): Action | undefined {
  return ACTION_CATALOG.find((a) => a.id === id);
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/**
 * Fill in the personalised reasoning and the modelled impact for one action.
 * Kept pure so every number in the UI can be reproduced in a test.
 */
export function personalize(action: Action, ctx: ActionContext): Action {
  const { profile, air } = ctx;
  const indoor = indoorHours(ctx);
  const outdoor = outdoorHours(ctx);
  const people = vulnerableLabels(profile.vulnerabilities);
  const who = people.length > 0 ? people.join(' and ') : 'your household';
  const hoursLabel = round1(Math.max(0, outdoor));
  let impact = action.impact;
  let why = '';
  let benefit = '';

  switch (action.id) {
    case 'swap-commute': {
      const alternative = bestAlternative(ctx);
      if (!alternative) break;
      const km = profile.commuteKmPerDay;
      const saving = commuteSavings(profile.commute, alternative, km);
      impact = makeImpact({
        co2SavedKgPerDay: saving.co2KgPerDay,
        rupeesSavedPerMonth: saving.rupeesPerMonth,
        // Less time beside traffic = a modest exposure cut.
        exposureReduction: 0.03,
      });
      why = `You drive ${km} km a day in a ${COMMUTE_LABEL[profile.commute].toLowerCase()}. Switching to ${COMMUTE_LABEL[alternative].toLowerCase()} is available on most of that route.`;
      benefit = `Cuts about ${round1(saving.co2KgPerDay)} kg of CO₂ a day and saves roughly ₹${saving.rupeesPerMonth} a month, with less time breathing traffic fumes.`;
      break;
    }
    case 'combine-trips': {
      const savedKm = clamp(profile.commuteKmPerDay * 0.25, 1, 12);
      const co2 = CO2_PER_KM[profile.commute] * savedKm;
      const rupees = Math.round(RUPEES_PER_KM[profile.commute] * savedKm * 8);
      impact = makeImpact({ co2SavedKgPerDay: co2, rupeesSavedPerMonth: rupees, exposureReduction: 0.01 });
      why = `Your errands add roughly ${Math.round(savedKm)} km of driving a week that a single loop would remove.`;
      benefit = `About ${round1(co2)} kg CO₂ and ₹${rupees} a month saved, and fewer cold-start minutes in traffic.`;
      break;
    }
    case 'no-idling': {
      const idleMinutes = clamp(profile.commuteKmPerDay >= 10 ? 12 : 6, 4, 20);
      const co2 = (idleMinutes / 60) * 0.6 * 2.31;
      const rupees = Math.round((idleMinutes / 60) * 0.6 * 105 * 30);
      impact = makeImpact({ co2SavedKgPerDay: round1(co2 * 10) / 10, rupeesSavedPerMonth: rupees, exposureReduction: 0.02 });
      why = `A commute of ${profile.commuteKmPerDay} km usually means ${idleMinutes} minutes a day stationary with the engine running.`;
      benefit = `Stops about ${round1(co2)} kg of CO₂ a day and keeps the exhaust away from the ${people.includes('children') ? 'children at the gate' : 'people around you'}.`;
      break;
    }
    case 'short-trips-on-foot': {
      if (profile.commute === 'walk' || profile.commute === 'cycle' || profile.commute === 'wfh') break;
      const co2 = CO2_PER_KM[profile.commute] * 4;
      const rupees = Math.round(RUPEES_PER_KM[profile.commute] * 4 * 8);
      impact = makeImpact({ co2SavedKgPerDay: co2, rupeesSavedPerMonth: rupees, exposureReduction: 0.01 });
      why = `Some of your ${profile.commuteKmPerDay} km of daily travel is short enough to walk.`;
      benefit = `Roughly ${round1(co2)} kg CO₂ a day and ₹${rupees} a month saved on short hops.`;
      break;
    }
    case 'clean-room': {
      const coverage = 0.5;
      const exposureReduction = coverage * 0.8 * (indoor / 24);
      impact = makeImpact({
        exposureReduction,
        // Purifier ~₹9,000 spread over a five-year life, plus filter changes.
        rupeesCostPerMonth: 400,
      });
      why = `With windows shut, indoor PM2.5 sits near ${Math.round(indoorConcentration(air.pm25, profile.cookingFuel))} µg/m³ in your home today. You are indoors about ${round1(indoor)} hours a day.`;
      benefit = `Roughly ${Math.round(exposureReduction * 100)}% less fine particulate breathed by the household, concentrated where you sleep.`;
      break;
    }
    case 'diy-clean-room': {
      const exposureReduction = 0.3 * 0.65 * (indoor / 24);
      impact = makeImpact({ exposureReduction, rupeesCostPerMonth: 125 });
      why = `A purifier is priced out of your budget tier, but the filtration principle is not. You are indoors ${round1(indoor)} hours a day.`;
      benefit = `About ${Math.round(exposureReduction * 100)}% less particulate in the room where the household sleeps, for the price of a fan and a filter.`;
      break;
    }
    case 'shut-the-gaps': {
      const before = indoorConcentration(air.pm25, profile.cookingFuel);
      const sealed = air.pm25 * 0.45 + (before - air.pm25 * INDOOR_INFILTRATION);
      const removed = (before - sealed) * indoor;
      impact = makeImpact({ exposureReduction: doseShare(ctx, removed) });
      why = `Outdoor air is ${Math.round(air.pm25)} µg/m³; about 60% of that is leaking indoors through gaps.`;
      benefit = `A few percent off the household’s daily dose, and a warmer room for the same heating.`;
      break;
    }
    case 'wet-dust': {
      const removed = 18 * 1 * (indoor / 24);
      impact = makeImpact({ exposureReduction: doseShare(ctx, removed) });
      why = `Settled dust is resuspended every time the floor is swept dry — and ${who} are closest to floor level.`;
      benefit = `Trims a small but constant slice of indoor particulate, especially in the rooms used most.`;
      break;
    }
    case 'no-indoor-smoke': {
      const removed = 26 * 2 * (indoor / 24);
      impact = makeImpact({ exposureReduction: doseShare(ctx, removed) });
      why = `Burning anything indoors adds a source the purifier then has to fight all evening.`;
      benefit = `Removes an indoor source worth several tens of µg/m³ during the hours it burns.`;
      break;
    }
    case 'kitchen-exhaust': {
      const removed = 24 * 1.5 * (indoor / 24);
      impact = makeImpact({ exposureReduction: doseShare(ctx, removed) });
      why = `Cooking peaks are the dirtiest half-hour of the indoor day, and your kitchen uses ${COOKING_LABEL[profile.cookingFuel].toLowerCase()}.`;
      benefit = `Vents the cooking plume outside instead of letting it settle across the house.`;
      break;
    }
    case 'switch-cooking-fuel': {
      const before = indoorConcentration(air.pm25, 'biomass');
      const after = indoorConcentration(air.pm25, 'lpg');
      const removed = (before - after) * indoor;
      impact = makeImpact({
        exposureReduction: doseShare(ctx, removed),
        rupeesCostPerMonth: LPG_REPLACEMENT_RUPEES_PER_MONTH - 120,
      });
      why = `Solid-fuel cooking is adding roughly ${Math.round(before - air.pm25 * INDOOR_INFILTRATION)} µg/m³ indoors every day — an order of magnitude more than traffic leaking in.`;
      benefit = `The largest single exposure cut available to this household, and it protects whoever cooks.`;
      break;
    }
    case 'pressure-cooker': {
      const monthlyLpgCo2 = 14.2 * 2.98;
      impact = makeImpact({
        co2SavedKgPerDay: (monthlyLpgCo2 * 0.2) / 30,
        rupeesSavedPerMonth: Math.round(LPG_REPLACEMENT_RUPEES_PER_MONTH * 0.2),
        exposureReduction: 0.005,
      });
      why = `Every meal cooked with a lid uses about a fifth less fuel than the same meal uncovered.`;
      benefit = `Around ${round1((monthlyLpgCo2 * 0.2) / 30)} kg CO₂ a day and ₹${Math.round(LPG_REPLACEMENT_RUPEES_PER_MONTH * 0.2)} a month off the gas bill.`;
      break;
    }
    case 'n95-outdoors': {
      const exposureReduction = 0.9 * (outdoor / 24);
      impact = makeImpact({ exposureReduction, rupeesCostPerMonth: 120 });
      why = `You are outdoors about ${hoursLabel} hours a day, breathing ${Math.round(air.pm25)} µg/m³ while you are out.`;
      benefit = `Cuts the outdoor share of the household dose by about ${Math.round(exposureReduction * 100)}% — the single cheapest protection on a bad day.`;
      break;
    }
    case 'indoor-workout': {
      const exposureReduction = outdoorShiftReduction(ctx, 1);
      impact = makeImpact({ exposureReduction });
      why = `Outdoor exercise multiplies the air you breathe; ${who} are the most exposed to that multiplier.`;
      benefit = `Moves about an hour of hard breathing out of ${Math.round(air.pm25)} µg/m³ air.`;
      break;
    }
    case 'respiratory-plan': {
      impact = makeImpact({ exposureReduction: 0 });
      why = people.length
        ? `Your household includes ${people}, who are the first to feel a smog spike.`
        : `Even without a known condition, a smog spike is when a first asthma episode tends to appear.`;
      benefit = `Turns a flare-up into something already prepared for. No exposure number to claim — this one is about response time.`;
      break;
    }
    case 'avoid-solid-fuel-heating': {
      const removed = 35 * 5 * (indoor / 24);
      impact = makeImpact({ exposureReduction: doseShare(ctx, removed) });
      why = `Cold nights plus a closed room is when indoor burning happens — and it lands entirely inside the home.`;
      benefit = `Avoids a large indoor source on exactly the nights the windows stay shut.`;
      break;
    }
    case 'hydrate-saline': {
      impact = makeImpact({ exposureReduction: 0 });
      why = `Dry, particulate-heavy air irritates the airway whether or not the AQI is in the news.`;
      benefit = `Reduces the sore throat, burning eyes and blocked nose that come with ${SEVERITY_LEVEL[air.severity] >= 2 ? 'a severe spell' : 'dry winter air'}. No dose change claimed.`;
      break;
    }
    case 'ventilate-clean-hour': {
      const before = indoorConcentration(air.pm25, profile.cookingFuel);
      const removed = Math.max(0, before - air.pm25) * 3 * (indoor / 24);
      impact = makeImpact({ exposureReduction: doseShare(ctx, removed) });
      why = `Today’s outdoor air (${Math.round(air.pm25)} µg/m³) is cleaner than your indoor air (about ${Math.round(before)} µg/m³).`;
      benefit = `Flushes stale indoor air for free during the cleanest part of the day.`;
      break;
    }
    case 'share-school-run': {
      const sharing = profile.commute === 'petrol-car' || profile.commute === 'diesel-car' || profile.commute === 'two-wheeler';
      if (!sharing) break;
      const halfKm = profile.commuteKmPerDay * 0.5;
      const co2 = CO2_PER_KM[profile.commute] * halfKm;
      const rupees = Math.round(RUPEES_PER_KM[profile.commute] * halfKm * 26);
      impact = makeImpact({ co2SavedKgPerDay: co2, rupeesSavedPerMonth: rupees, exposureReduction: 0.01 });
      why = `If three families on your route share one car, each car’s ${profile.commuteKmPerDay} km becomes a third of that.`;
      benefit = `About ${round1(co2)} kg CO₂ a day and ₹${rupees} a month for your household, plus a shorter queue of idling cars at the gate.`;
      break;
    }
    case 'report-burning': {
      impact = makeImpact({ exposureReduction: 0.02, co2SavedKgPerDay: 0.6 });
      why = `Waste burning within a few hundred metres is a bigger local PM2.5 source than traffic on most winter evenings.`;
      benefit = `One removed pile means measurably cleaner air on your street, not just in your flat.`;
      break;
    }
    case 'shared-clean-room': {
      impact = makeImpact({ exposureReduction: 0.01, rupeesCostPerMonth: 150 });
      why = `Your clean room is running anyway; the marginal cost of two afternoons a week is close to zero.`;
      benefit = `Extends filtered air to ${profile.householdSize >= 4 ? 'a neighbouring family' : 'an older neighbour'} who cannot buy a purifier.`;
      break;
    }
    case 'water-street-trees': {
      impact = makeImpact({ exposureReduction: 0.005, co2SavedKgPerDay: 0.15 });
      why = `Street trees only shade and filter once they survive — and most urban saplings die of thirst, not pollution.`;
      benefit = `Keeps a few percent of local particulate capture alive on your own street.`;
      break;
    }
  }

  return { ...action, impact, why: why || action.summary, benefit: benefit || action.summary };
}

/**
 * Ranking score. Exposure reduction dominates because the product is an
 * air-quality assistant; emissions and money break ties; effort is a small
 * penalty so the plan reads as doable rather than aspirational.
 */
export function scoreAction(action: Action, ctx: ActionContext): number {
  const exposure = action.impact.exposureReduction * 1000;
  const carbon = action.impact.co2SavedKgPerDay * 12;
  const money = action.impact.rupeesSavedPerMonth * 0.4;
  const healthBoost =
    action.category === 'health' && sensitive(ctx) ? 60 : 0;
  const effortPenalty = action.effort * 8;
  const costPenalty = BUDGET_RANK[action.budget] * 10;
  return exposure + carbon + money + healthBoost - effortPenalty - costPenalty;
}

export function isAffordable(action: Action, budget: Budget): boolean {
  return BUDGET_RANK[action.budget] <= BUDGET_RANK[budget];
}

/** Actions whose preconditions do not hold are dropped rather than shown with a zero impact. */
export function isRelevant(action: Action, ctx: ActionContext): boolean {
  switch (action.id) {
    case 'swap-commute':
      return bestAlternative(ctx) !== null && ctx.profile.commuteKmPerDay >= 3;
    case 'combine-trips':
      return ctx.profile.commute !== 'wfh' && ctx.profile.commuteKmPerDay >= 5 && CO2_PER_KM[ctx.profile.commute] > 0;
    case 'no-idling':
      return CO2_PER_KM[ctx.profile.commute] > 0.1;
    case 'short-trips-on-foot':
      return CO2_PER_KM[ctx.profile.commute] > 0 && ctx.profile.commute !== 'bus' && ctx.profile.commute !== 'metro';
    case 'clean-room':
      return ctx.air.aqiUs >= 100;
    case 'diy-clean-room':
      return ctx.air.aqiUs >= 100;
    case 'shut-the-gaps':
      return ctx.air.aqiUs >= 100;
    case 'switch-cooking-fuel':
      return ctx.profile.cookingFuel === 'biomass';
    case 'pressure-cooker':
      return ctx.profile.cookingFuel !== 'electric';
    case 'n95-outdoors':
      return ctx.profile.outdoorHours > 0 && ctx.air.aqiUs >= 100;
    case 'indoor-workout':
      return ctx.profile.outdoorHours > 0 && ctx.air.aqiUs >= 150;
    case 'respiratory-plan':
      return sensitive(ctx);
    case 'avoid-solid-fuel-heating':
      return ctx.air.severity === 'severe' || ctx.air.severity === 'hazardous' || (ctx.air.temperatureC ?? 20) <= 10;
    case 'hydrate-saline':
      return ctx.air.aqiUs >= 100;
    case 'ventilate-clean-hour':
      return ctx.air.aqiUs <= 100;
    case 'share-school-run':
      return ctx.profile.vulnerabilities.children && CO2_PER_KM[ctx.profile.commute] > 0.1;
    case 'report-burning':
      return ctx.air.aqiUs >= 100;
    case 'shared-clean-room':
      return ctx.air.aqiUs >= 150;
    case 'water-street-trees':
      return true;
    case 'wet-dust':
      return true;
    case 'no-indoor-smoke':
      return true;
    case 'kitchen-exhaust':
      return true;
    default:
      return true;
  }
}

/** Only actions that actually change something get a headline number. */
export function hasMeasurableImpact(action: Action): boolean {
  return action.impact.exposureReduction > 0 || action.impact.co2SavedKgPerDay > 0;
}
