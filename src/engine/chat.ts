import type { Plan } from './types';
import { round, SEVERITY_GUIDANCE, SEVERITY_LABEL } from './aqi';
import { COOKING_LABEL, COMMUTE_LABEL } from './profile';

export interface ChatReply {
  text: string;
  /** Action ids the reply refers to, so the UI can highlight them. */
  actionIds: string[];
  /** Follow-up questions offered as buttons. */
  suggestions: string[];
}

interface Intent {
  id: string;
  patterns: RegExp;
  reply: (plan: Plan) => ChatReply;
}

const CRISIS = /chest pain|can(no|'?)t breathe|cannot breathe|blue lips|unconscious|severe breathless|gasping/;

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function pick(plan: Plan, id: string) {
  return plan.actions.find((a) => a.id === id);
}

function has(plan: Plan, id: string): boolean {
  return Boolean(pick(plan, id));
}

const INTENTS: Intent[] = [
  {
    id: 'crisis',
    patterns: CRISIS,
    reply: () => ({
      text: 'That needs medical help now, not a routine. Call your local emergency number or get to the nearest emergency department immediately — especially with chest pain, breathlessness at rest, blue lips or confusion. Keep the person sitting upright, calm and away from smoke, and take their reliever inhaler with you if they have one. I can help with prevention and daily routines, but I cannot assess an emergency.',
      actionIds: [],
      suggestions: [],
    }),
  },
  {
    id: 'purifier',
    patterns: /purifier|air cleaner|hepa|filter|clean room|air purif/i,
    reply: (plan) => {
      const room = pick(plan, 'clean-room') ?? pick(plan, 'diy-clean-room');
      const indoor = Math.round(plan.air.pm25 * 0.6);
      if (!room) {
        return {
          text: `A purifier only earns its place on days like today, and today's outdoor PM2.5 of ${Math.round(plan.air.pm25)} µg/m³ is low enough that a sealed, ventilated room is the better spend. If you want one for the season anyway: size the CADR to at least 2.5× the room's floor area in m², and run it in the bedroom rather than the living room.`,
          actionIds: [],
          suggestions: ['What should I do today?', 'How do I keep the house cool without smoke?'],
        };
      }
      return {
        text: `${room.title}. With windows shut your indoor air is probably around ${indoor} µg/m³ right now. ${room.benefit} The sizing rule that matters: clean-air delivery rate (CADR) should be at least 2.5× the room's floor area in square metres — a 12 m² bedroom needs about 200 m³/h. Run it on high for half an hour before sleep, then on low overnight, and keep that room's door shut. Filters need replacing every 6–8 weeks in smog season; a grey filter is a spent filter.`,
        actionIds: [room.id],
        suggestions: ['Can I make a cheaper version?', 'Do indoor plants help?'],
      };
    },
  },
  {
    id: 'diy',
    patterns: /cheap|cheaper|low.?cost|afford|budget|money|expensive|cost/i,
    reply: (plan) => {
      const budget = plan.actions.filter((a) => a.budget === 'low' && a.impact.exposureReduction > 0).slice(0, 3);
      const saved = plan.totals.rupeesSavedPerMonth;
      return {
        text: `Your budget tier is "${plan.profile.budget}", so I have already hidden anything above it. The cheapest high-impact moves today are: ${budget.map((a) => a.title.toLowerCase()).join('; ')}. Together the plan saves about ₹${saved.toLocaleString('en-IN')} a month, which usually more than covers the masks and filter.${has(plan, 'diy-clean-room') ? ' The fan-and-filter clean room costs roughly ₹2,000 once and about ₹125 a month in filters.' : ''}`,
        actionIds: budget.map((a) => a.id),
        suggestions: ['What is the single best thing to do?', 'How much does this cut my exposure?'],
      };
    },
  },
  {
    id: 'mask',
    patterns: /mask|n95|respirator|face cover/i,
    reply: (plan) => {
      const mask = pick(plan, 'n95-outdoors');
      return {
        text: `${mask ? mask.benefit : 'A fitted N95 filters about 90% of PM2.5.'} What matters is the seal, not the label: a cloth or surgical mask leaks at the edges and does very little for particles this small. Pinch the nose clip until your glasses stop fogging, replace it when damp, and use a child-size mask for children — never on a child under two. Indoors, a mask is the wrong tool; filter the air instead.`,
        actionIds: mask ? [mask.id] : [],
        suggestions: ['How long can I wear one?', 'What about the children?'],
      };
    },
  },
  {
    id: 'exercise',
    patterns: /exercise|run|jog|walk|cycl|gym|play|sport|yoga/i,
    reply: (plan) => {
      const indoor = pick(plan, 'indoor-workout');
      const outdoors = plan.air.aqiUs < 100;
      return {
        text: outdoors
          ? `Today's AQI is ${plan.air.aqiUs} — good enough to be outside. Keep hard sessions away from main roads, and prefer a park or a side street over a footpath beside traffic. If you are training for something, use this window; smog-season mornings are often the worst, not the best.`
          : `At AQI ${plan.air.aqiUs} I would move the session indoors or make it a rest day. Exercise multiplies the air you breathe by five to ten times, so a 30-minute run at this level is a much bigger dose than 30 minutes of sitting. ${indoor ? 'If you train indoors, do it in the filtered room, and keep hard intervals for a cleaner day.' : ''}`,
        actionIds: indoor ? [indoor.id] : [],
        suggestions: ['Is morning or evening better?', 'What about the children playing outside?'],
      };
    },
  },
  {
    id: 'cooking',
    patterns: /cook|chulha|biomass|lpg|gas stove|kitchen|smoke in (the )?kitchen|firewood|wood/i,
    reply: (plan) => {
      const fuel = pick(plan, 'switch-cooking-fuel');
      const exhaust = pick(plan, 'kitchen-exhaust');
      const base = `Your kitchen uses ${COOKING_LABEL[plan.profile.cookingFuel].toLowerCase()}.`;
      const text = fuel
        ? `${base} That is likely your household's largest controllable PM2.5 source — far bigger than what leaks in from the road. ${fuel.benefit} Start with one meal a day on the clean fuel, check LPG subsidy eligibility (Ujjwala-type schemes cover the deposit), and never run a chulha in a closed kitchen.`
        : `${base} The cheapest fix is airflow, not equipment: run the exhaust from a minute before you start until ten minutes after, confirm the duct actually vents outdoors, and cook on the back burners under the hood. A lid and a pressure cooker cut fuel use by about a fifth, which also means less moisture and smoke in the room.`;
      return {
        text,
        actionIds: [fuel?.id, exhaust?.id].filter((id): id is string => Boolean(id)),
        suggestions: ['Is my indoor air worse than outside?', 'What about incense and mosquito coils?'],
      };
    },
  },
  {
    id: 'children',
    patterns: /child|kid|school|baby|toddler|infant|son|daughter/i,
    reply: (plan) => ({
      text: `Children breathe more air per kilogram and are closer to the ground, so they take a bigger dose from the same street. At AQI ${plan.air.aqiUs}: ${plan.air.aqiUs >= 150 ? 'keep outdoor play short or move it indoors, and skip outdoor sport' : 'outdoor play is fine in the cleaner hours, away from traffic'}. Use a child-size N95 for the school walk, never on a child under two, and ask the school to stop cars idling at the gate — that queue sits at exactly their head height.${has(plan, 'share-school-run') ? ' A shared school run also cuts the queue itself.' : ''}`,
      actionIds: has(plan, 'share-school-run') ? ['share-school-run'] : [],
      suggestions: ['What should the school do?', 'How do I set up a clean room?'],
    }),
  },
  {
    id: 'seniors',
    patterns: /elder|older|senior|grandparent|grandmother|grandfather|parent/i,
    reply: (plan) => ({
      text: `Older adults feel a smog spike first, mostly as breathlessness, fatigue or a cough that will not settle. At AQI ${plan.air.aqiUs}, keep their outdoor errands to the cleanest hour, arrange the walk with someone rather than alone, and make sure the clean room is somewhere they can sit comfortably for an afternoon. Check that any heart or lung medicine is in stock before the season peaks, and treat new breathlessness at rest as a same-day clinic visit.`,
      actionIds: has(plan, 'shared-clean-room') ? ['shared-clean-room'] : [],
      suggestions: ['When should we see a doctor?', 'How do we share a clean room?'],
    }),
  },
  {
    id: 'asthma',
    patterns: /asthma|inhaler|copd|wheez|cough|breath|lung|chest|allerg/i,
    reply: (plan) => ({
      text: `With a lung condition, the plan that matters is the one made before the bad day: reliever inhalers in date and in two places, a written action plan, and a doctor's review before winter peaks. At AQI ${plan.air.aqiUs} keep outdoor time short, use a fitted N95 for unavoidable trips, and keep the filtered room available. If someone is breathless at rest, has chest tightness that does not settle, or their lips look blue, that is an emergency — go now, do not wait for the air to clear. I can help with routines; I cannot diagnose or dose medicine.`,
      actionIds: has(plan, 'respiratory-plan') ? ['respiratory-plan'] : [],
      suggestions: ['What are the warning signs?', 'What should I do today?'],
    }),
  },
  {
    id: 'plants',
    patterns: /plant|tree|garden|greenery|ivy|snake plant/i,
    reply: (plan) => ({
      text: `Honest answer: indoor plants do almost nothing for PM2.5. The chamber studies that showed an effect used hundreds of plants per square metre in a sealed box — a normal living room has a few, in a room that leaks air. Street trees are a different story: a mature canopy does measurably lower particulate at ground level, but only where the saplings survive. That is why the plan includes watering three street trees rather than buying a snake plant.`,
      actionIds: has(plan, 'water-street-trees') ? ['water-street-trees'] : [],
      suggestions: ['What actually works indoors?', 'How do I get the society involved?'],
    }),
  },
  {
    id: 'ventilation',
    patterns: /ventilat|window|open the|air out|stale|humidity|damp|mould|mold/i,
    reply: (plan) => {
      const isClean = plan.air.aqiUs <= 100;
      return {
        text: isClean
          ? `Today's air is clean enough (AQI ${plan.air.aqiUs}) that opening up is the cheapest purifier you own. Open opposite windows for 10–15 minutes to flush the room, ideally mid-afternoon, then close them. This matters more than most people expect: with windows shut all day, indoor CO₂ and cooking moisture build up and the room starts to feel stuffy.`
          : `Not today. At AQI ${plan.air.aqiUs}, opening the windows replaces filtered indoor air with dirtier outdoor air — you would be undoing the clean room. Keep them shut, seal the door gaps, and wait for the cleanest hour (often mid-afternoon on a breezy day). If the room feels stuffy, run the exhaust fan briefly instead.`,
        actionIds: has(plan, 'ventilate-clean-hour') ? ['ventilate-clean-hour'] : [],
        suggestions: ['Is my indoor air worse than outside?', 'What should I do today?'],
      };
    },
  },
  {
    id: 'transport',
    patterns: /commute|bus|metro|train|car|drive|travel|traffic|two.?wheeler|scooter|bike|carpool/i,
    reply: (plan) => {
      const swap = pick(plan, 'swap-commute');
      return {
        text: swap
          ? `${swap.why} ${swap.benefit} If a full switch is unrealistic, do it two days a week — the first switch is the hard one. Beyond your own commute, the biggest local lever is the school or office gate: idling cars put their exhaust exactly where children stand, so a no-idling sign and a shared run usually beat any individual change.`
          : `You already travel by ${COMMUTE_LABEL[plan.profile.commute].toLowerCase()}, which is one of the cleaner options — keep it. In smog season the bigger risk is the route: walking or cycling beside a main road concentrates your dose. Prefer a side street, and mask up on severe days.`,
        actionIds: [swap?.id, has(plan, 'no-idling') ? 'no-idling' : undefined].filter((id): id is string => Boolean(id)),
        suggestions: ['How much CO₂ does my plan save?', 'What should I do today?'],
      };
    },
  },
  {
    id: 'burning',
    patterns: /burn|leaf|leaves|garbage|waste|trash|bonfire|stubble|firecracker|cracker/i,
    reply: (plan) => ({
      text: `Open burning is the most concentrated PM2.5 source a neighbourhood can actually remove. One pile of leaves or waste on your street can beat the traffic contribution on a still winter evening, and it burns right at head height. Photograph it with the location on, file it on your municipal app the same day, and ask the RWA to repeat the report — inspectors act on patterns, not single complaints. Offer the sweeper a covered bin so there is nothing to burn.`,
      actionIds: has(plan, 'report-burning') ? ['report-burning'] : [],
      suggestions: ['What can our society do?', 'How bad is today?'],
    }),
  },
  {
    id: 'impact',
    patterns: /co2|carbon|emission|impact|save|how much|footprint|money|rupee|₹/i,
    reply: (plan) => ({
      text: `Adding up the plan for ${plan.profile.householdSize} people: about ${percent(plan.totals.exposureReduction)} less fine particulate breathed by the household each day, ${round(plan.totals.co2SavedKgPerDay, 1)} kg less CO₂ a day (${plan.totals.co2SavedKgPerYear} kg a year), ₹${plan.totals.rupeesSavedPerMonth.toLocaleString('en-IN')} a month saved against about ₹${plan.totals.rupeesCostPerMonth.toLocaleString('en-IN')} a month of running costs. ${plan.equivalents.join(' ')} Every number is a modelled estimate, not a measurement: exposure uses a simple indoor/outdoor dose model, and carbon uses published emission factors.`,
      actionIds: [],
      suggestions: ['Which action has the biggest effect?', 'What is the cheapest option?'],
    }),
  },
  {
    id: 'aqi',
    patterns: /aqi|air quality|how bad|pollut|pm2\.5|smog|haze/i,
    reply: (plan) => ({
      text: `Right now near ${plan.profile.city || 'you'}: PM2.5 at ${Math.round(plan.air.pm25)} µg/m³, which is AQI ${plan.air.aqiUs} (${SEVERITY_LABEL[plan.air.severity]}). ${SEVERITY_GUIDANCE[plan.air.severity]} The WHO's 24-hour guideline is 15 µg/m³, so ${Math.round(plan.air.pm25)} is roughly ${Math.max(1, Math.round(plan.air.pm25 / 15))}× that. ${plan.air.origin === 'live' ? 'This is a live reading from the public air-quality API.' : 'This figure is the one you entered, so treat it as an estimate.'}`,
      actionIds: [],
      suggestions: ['What should I do today?', 'How do I protect the children?'],
    }),
  },
  {
    id: 'society',
    patterns: /society|community|neighbour|neighbor|rwa|building|colony|group|together/i,
    reply: (plan) => ({
      text: `Community moves beat individual ones because the source is shared. In order of payoff: stop burning at the community bins, put a no-idling sign and a walk-in gate at the school, fund one purifier for the community hall instead of ten for flats, and water the young street trees. ${has(plan, 'shared-clean-room') ? 'Your plan already includes opening your clean room two afternoons a week — that is the cheapest form of shared protection there is.' : ''}`,
      actionIds: plan.community.slice(0, 3).map((a) => a.id),
      suggestions: ['How do we report burning?', 'How much CO₂ does my plan save?'],
    }),
  },
  {
    id: 'greeting',
    patterns: /^(hi|hello|hey|namaste|good (morning|evening|afternoon))\b/i,
    reply: (plan) => ({
      text: `Hello. I have your household profile for ${plan.profile.city || 'your city'} and today's air is AQI ${plan.air.aqiUs} (${SEVERITY_LABEL[plan.air.severity]}). Ask me about masks, a clean room, cooking smoke, the school run, or what to do in the next hour.`,
      actionIds: [],
      suggestions: ['What should I do today?', 'How do I set up a clean room?'],
    }),
  },
];

const DEFAULT_SUGGESTIONS = [
  'What should I do today?',
  'How do I set up a clean room?',
  'Is it safe to exercise outside?',
  'How much does my plan save?',
];

/** Deterministic, offline answer engine: intent match → plan-aware answer. */
export function answerQuestion(question: string, plan: Plan): ChatReply {
  const text = question.trim().slice(0, 400);
  if (text.length === 0) {
    return { text: 'Ask me anything about today’s air, or pick one of the questions below.', actionIds: [], suggestions: DEFAULT_SUGGESTIONS };
  }

  const intent = INTENTS.find((candidate) => candidate.patterns.test(text));
  if (intent) {
    const reply = intent.reply(plan);
    return { ...reply, suggestions: reply.suggestions.length > 0 ? reply.suggestions : DEFAULT_SUGGESTIONS };
  }

  if (/today|now|routine|first|start|best thing|advice|plan/i.test(text)) {
    const next = plan.routine[0]?.items[0] ?? plan.actions[0];
    return {
      text: next
        ? `Start here: ${next.title}. ${next.benefit} Then work down the routine — ${plan.routine.map((block) => block.label.split(' (')[0]).join(', ')} — picking the one action in each block that you will actually do. On a day like this (AQI ${plan.air.aqiUs}), protection ranks above emissions: a fitted mask and one filtered room matter more than any long-term upgrade.`
        : 'I do not have a plan for your household yet — fill in the profile above and I will build one.',
      actionIds: next ? [next.id] : [],
      suggestions: DEFAULT_SUGGESTIONS,
    };
  }

  const top = plan.actions.slice(0, 2);
  return {
    text: `I did not catch a specific topic there, so here is what matters most for your household right now. ${top.map((a) => `${a.title} — ${a.benefit}`).join(' ')} I can go deeper on masks, purifiers and clean rooms, cooking fuel, ventilation, the commute, children or older adults, community action, or the numbers behind the plan.`,
    actionIds: top.map((a) => a.id),
    suggestions: DEFAULT_SUGGESTIONS,
  };
}

export const STARTER_QUESTIONS = DEFAULT_SUGGESTIONS;
