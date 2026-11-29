import { describe, expect, it } from 'vitest';
import { answerQuestion } from './chat';
import { buildPlan } from './plan';
import { buildReading } from './aqi';
import { DEFAULT_PROFILE, sanitizeProfile } from './profile';
import type { Profile } from './types';

const profile = (overrides: Partial<Profile> = {}): Profile =>
  sanitizeProfile({ ...DEFAULT_PROFILE, city: 'Delhi', ...overrides });

const severePlan = buildPlan(
  profile({ cookingFuel: 'biomass', vulnerabilities: { children: true, seniors: true, respiratory: true } }),
  buildReading({ pm25: 210, stationLabel: 'Delhi (live)', origin: 'live', temperatureC: 7 }),
);

const cleanPlan = buildPlan(profile({ city: 'London' }), buildReading({ pm25: 6, stationLabel: 'London (live)' }));
const tightPlan = buildPlan(profile({ budget: 'low' }), buildReading({ pm25: 120, stationLabel: 'Delhi (live)' }));

describe('answerQuestion — safety', () => {
  it('routes an emergency to medical help instead of a routine', () => {
    const reply = answerQuestion('my father has chest pain and cannot breathe', severePlan);
    expect(reply.text).toMatch(/emergency/i);
    expect(reply.actionIds).toHaveLength(0);
  });

  it('does not label advice as medical treatment', () => {
    const reply = answerQuestion('should I take medicine for my cough', severePlan);
    expect(reply.text.toLowerCase()).not.toMatch(/take \d+ ?mg/);
    expect(severePlan.actions.every((a) => !/cure|treat the disease|diagnos/i.test(a.benefit))).toBe(true);
  });
});

describe('answerQuestion — personalisation', () => {
  it('quotes today’s own reading in air-quality answers', () => {
    const reply = answerQuestion('how bad is the air quality today?', severePlan);
    expect(reply.text).toContain(String(severePlan.air.aqiUs));
    expect(reply.text).toContain('µg/m³');
  });

  it('recommends the clean room a severe day deserves', () => {
    const reply = answerQuestion('do I need an air purifier?', severePlan);
    expect(reply.text).toMatch(/clean room|CADR|purifier/i);
    expect(reply.actionIds.length).toBeGreaterThan(0);
  });

  it('says no to opening windows when the air is severe', () => {
    expect(answerQuestion('should I open the windows?', severePlan).text).toMatch(/not today|keep them shut/i);
    expect(answerQuestion('should I open the windows?', cleanPlan).text).toMatch(/clean enough|open/i);
  });

  it('keeps outdoor exercise advice tied to the reading', () => {
    expect(answerQuestion('is it safe to run outside?', severePlan).text).toMatch(/indoors|rest day/i);
    expect(answerQuestion('is it safe to run outside?', cleanPlan).text).toMatch(/good enough to be outside/i);
  });

  it('answers a budget question with low-cost actions only', () => {
    const reply = answerQuestion('what is the cheapest thing I can do?', tightPlan);
    for (const id of reply.actionIds) {
      const action = tightPlan.actions.find((a) => a.id === id);
      expect(action?.budget).toBe('low');
    }
  });

  it('describes the modelled savings when asked about impact', () => {
    const reply = answerQuestion('how much CO2 does this save?', severePlan);
    expect(reply.text).toMatch(/kg less CO₂ a day/);
    expect(reply.text).toMatch(/estimate/i);
  });

  it('is honest that house plants do not clean the air', () => {
    expect(answerQuestion('do indoor plants help?', severePlan).text).toMatch(/almost nothing/i);
  });
});

describe('answerQuestion — robustness', () => {
  it('never returns an empty answer, even for nonsense', () => {
    for (const question of ['', '   ', 'asdkjhasd', '???', 'x'.repeat(2000)]) {
      const reply = answerQuestion(question, severePlan);
      expect(reply.text.length).toBeGreaterThan(20);
      expect(reply.text.length).toBeLessThan(2500);
    }
  });

  it('always offers follow-up questions', () => {
    const reply = answerQuestion('hello', severePlan);
    expect(reply.suggestions.length).toBeGreaterThan(0);
  });

  it('is deterministic for the same question and plan', () => {
    expect(answerQuestion('what should I do today?', severePlan).text).toBe(
      answerQuestion('what should I do today?', severePlan).text,
    );
  });
});
