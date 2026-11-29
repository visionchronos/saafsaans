import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AirReading, Profile } from './engine/types';
import { aqiToPm25, buildReading, clamp } from './engine/aqi';
import { buildPlan } from './engine/plan';
import { DEFAULT_PROFILE, sanitizeProfile } from './engine/profile';
import { findPreset } from './data/cities';
import { lookupCityAir } from './services/airQuality';
import ProfileForm from './components/ProfileForm';
import AirStatusCard from './components/AirStatusCard';
import AirReadout from './components/AirReadout';
import HazeHorizon from './components/HazeHorizon';
import PlanView from './components/PlanView';
import ChatPanel from './components/ChatPanel';
import SamplePlan from './components/SamplePlan';

type AirStatus = 'idle' | 'loading' | 'live' | 'estimate' | 'error';

interface AirState {
  status: AirStatus;
  air: AirReading | null;
  message: string | null;
}

const IDLE: AirState = { status: 'idle', air: null, message: null };

function BrandMark() {
  return (
    <svg className="brand-mark" width="30" height="30" viewBox="0 0 30 30" aria-hidden="true" focusable="false">
      <rect x="0.5" y="0.5" width="29" height="29" fill="none" stroke="currentColor" />
      <circle cx="9" cy="10" r="2.4" fill="currentColor" />
      <circle cx="19" cy="9" r="1.3" fill="currentColor" />
      <circle cx="22" cy="18" r="2" fill="currentColor" />
      <circle cx="10" cy="20.5" r="1.2" fill="currentColor" />
      <circle cx="15.5" cy="14.5" r="1" fill="currentColor" opacity="0.7" />
    </svg>
  );
}

export default function App() {
  const [draft, setDraft] = useState<Profile>(DEFAULT_PROFILE);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [airState, setAirState] = useState<AirState>(IDLE);
  const [pending, setPending] = useState(false);

  const resultsRef = useRef<HTMLDivElement>(null);
  const focusResults = useRef(false);
  const inFlight = useRef<AbortController | null>(null);

  const plan = useMemo(
    () => (profile && airState.air ? buildPlan(profile, airState.air) : null),
    [profile, airState.air],
  );

  // Move focus to the plan after it is built, so keyboard and screen-reader
  // users are not left at the bottom of the form.
  useEffect(() => {
    if (plan && focusResults.current) {
      focusResults.current = false;
      resultsRef.current?.focus();
    }
  }, [plan]);

  useEffect(() => () => inFlight.current?.abort(), []);

  const handleBuild = useCallback(async () => {
    const clean = sanitizeProfile(draft);
    focusResults.current = true;
    setProfile(clean);

    inFlight.current?.abort();
    const city = clean.city;

    if (city.length < 2) {
      setAirState({
        status: 'error',
        air: null,
        message: 'Add a city name to fetch live air, or enter today’s AQI in the box under “Today’s air”.',
      });
      return;
    }

    const controller = new AbortController();
    inFlight.current = controller;
    setPending(true);
    setAirState({ status: 'loading', air: null, message: `Checking live PM2.5 near ${city}…` });

    try {
      const { place, air } = await lookupCityAir(city, controller.signal);
      if (controller.signal.aborted) return;
      setAirState({
        status: 'live',
        air,
        message: `Live reading for ${place.name}${place.region ? `, ${place.region}` : ''}.`,
      });
      setProfile({ ...clean, city: place.name });
    } catch (error) {
      if (controller.signal.aborted) return;
      const reason = error instanceof Error ? error.message : 'The air-quality service is unreachable.';
      const preset = findPreset(city);
      if (preset) {
        setAirState({
          status: 'estimate',
          air: buildReading({
            pm25: preset.winterPm25,
            origin: 'manual',
            stationLabel: `${preset.name}, typical winter estimate`,
          }),
          message: `${reason} Using a typical winter level for ${preset.name} instead. Enter today’s AQI for a sharper plan.`,
        });
      } else {
        setAirState({
          status: 'error',
          air: null,
          message: `${reason} Enter today’s AQI under “Today’s air” and the plan will still build.`,
        });
      }
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }, [draft]);

  const handleManualAqi = useCallback(
    (aqi: number) => {
      const clean = sanitizeProfile(draft);
      focusResults.current = true;
      setProfile(clean);
      setAirState({
        status: 'estimate',
        air: buildReading({
          pm25: aqiToPm25(clamp(aqi, 1, 500)),
          origin: 'manual',
          stationLabel: `AQI ${Math.round(aqi)}, entered by you`,
        }),
        message: 'Using the AQI you entered. All impacts are modelled from that figure.',
      });
    },
    [draft],
  );

  return (
    <>
      <a className="skip-link" href="#plan">
        Skip to your plan
      </a>

      <div className="hero">
        <HazeHorizon pm25={airState.air?.pm25 ?? null} severity={airState.air?.severity ?? null} />

        <div className="hero-inner">
          <header className="masthead">
            <div className="brand">
              <BrandMark />
              <span>
                <span className="brand-name">SaafSaans</span>
                <span className="brand-tag">Clean-air routines for smog season</span>
              </span>
            </div>
            <p className="masthead-note">No account. No tracking. Nothing stored.</p>
          </header>

          <div className="hero-grid">
            <div className="hero-copy">
              <h1>What today’s air means for your family, and what to do about it.</h1>
              <p className="lede">
                A plan built around your street, your commute, your kitchen and your budget. Every suggestion says what it changes:
                the fine particulate your household breathes, the CO₂ it avoids, and what it costs or saves.
              </p>
              <ul className="hero-facts">
                <li>Live PM2.5</li>
                <li>Indoor air fixes</li>
                <li>Low-emission commutes</li>
                <li>Community actions</li>
              </ul>
            </div>

            <AirReadout air={airState.air} status={airState.status} />
          </div>
        </div>
      </div>

      <div className="page">
        <main className="layout">
          <div className="rail">
            <ProfileForm value={draft} onChange={setDraft} onSubmit={handleBuild} pending={pending} />
            <AirStatusCard air={airState.air} status={airState.status} onManualAqi={handleManualAqi} />
          </div>

          <div>
            <p className={airState.status === 'error' ? 'status-line is-error' : 'status-line'} role="status" aria-live="polite">
              {airState.message ?? (plan ? null : 'Your plan appears here once I know today’s air.')}
            </p>

            <div ref={resultsRef} tabIndex={-1} id="plan" aria-label="Your clean-air plan">
              {plan ? (
                <PlanView plan={plan} />
              ) : (
                <div className="empty-stack">
                  <section className="panel" aria-labelledby="empty-heading">
                    <div className="panel-head">
                      <h2 id="empty-heading">How this works</h2>
                    </div>
                    <ol className="steps-list">
                      <li>
                        <strong>Add your city.</strong> SaafSaans pulls today’s PM2.5 from a public air-quality service. No key, no
                        account.
                      </li>
                      <li>
                        <strong>Four quick answers.</strong> Household size, commute, cooking fuel and budget decide which actions
                        actually apply.
                      </li>
                      <li>
                        <strong>Get a routine, not a lecture.</strong> Morning to night, each block has the one or two things worth
                        doing today.
                      </li>
                      <li>
                        <strong>See the trade-off.</strong> Every action carries the PM2.5 dose it avoids, the CO₂ it saves and the
                        rupees it costs or saves.
                      </li>
                    </ol>
                    <p className="mini-note">
                      Nothing is stored server-side: the city name goes to the public weather service and everything else stays in
                      this page.
                    </p>
                  </section>
                  <SamplePlan />
                </div>
              )}
            </div>

            {plan && (
              <ChatPanel
                key={`${plan.profile.city}-${plan.air.aqiUs}-${plan.profile.budget}-${plan.profile.householdSize}`}
                plan={plan}
              />
            )}
          </div>
        </main>

        <footer className="site-footer">
          <div className="foot-grid">
            <div>
              <h2>How the numbers are worked out</h2>
              <p>
                Exposure is a screening model, not a measurement: outdoor PM2.5 is multiplied by hours spent outdoors, indoor PM2.5
                by hours indoors (indoor ≈ 60% of outdoor with windows shut, plus an allowance for cooking fuel). Actions are
                combined multiplicatively so they cannot double-count, and the carbon total is capped at what the household
                plausibly emits. Nothing here is medical advice or a substitute for a monitor at home.
              </p>
            </div>
            <div>
              <h2>Sources</h2>
              <ul>
                <li>AQI: US EPA 2024 PM2.5 breakpoints. WHO 24-hour guideline: 15 µg/m³.</li>
                <li>Carbon: DEFRA/BEIS 2023 passenger-transport factors; LPG at 2.98 kg CO₂ per kg of fuel.</li>
                <li>Filtration: HEPA field studies report 60–85% indoor PM2.5 reduction in a closed room.</li>
                <li>Live data: Open-Meteo air-quality, forecast and geocoding APIs, queried from your browser.</li>
              </ul>
            </div>
          </div>
          <p className="foot-alert">
            SaafSaans gives general guidance for families and neighbourhood groups. If someone has breathlessness at rest, chest
            pain or blue lips, seek emergency care.
          </p>
        </footer>
      </div>
    </>
  );
}
