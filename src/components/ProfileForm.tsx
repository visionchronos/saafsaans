import type { FormEvent } from 'react';
import { BUDGET_LABEL, COMMUTE_LABEL, COOKING_LABEL } from '../engine/profile';
import type { Budget, CookingFuel, CommuteMode, Profile } from '../engine/types';
import { CITY_PRESETS } from '../data/cities';

interface Props {
  value: Profile;
  onChange: (next: Profile) => void;
  onSubmit: () => void;
  pending: boolean;
}

const COMMUTE_OPTIONS = Object.entries(COMMUTE_LABEL) as [CommuteMode, string][];
const COOKING_OPTIONS = Object.entries(COOKING_LABEL) as [CookingFuel, string][];
const BUDGET_OPTIONS = Object.entries(BUDGET_LABEL) as [Budget, string][];

export default function ProfileForm({ value, onChange, onSubmit, pending }: Props) {
  const set = <K extends keyof Profile>(key: K, next: Profile[K]) =>
    onChange({ ...value, [key]: next } as Profile);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <section className="panel" aria-labelledby="profile-heading">
      <div className="panel-head">
        <h2 id="profile-heading">Your household</h2>
        <p>Four answers are enough. They decide which actions apply to you; nothing is sent anywhere except the city name.</p>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="p-city">City or district</label>
          <input
            id="p-city"
            type="text"
            list="city-presets"
            autoComplete="address-level2"
            maxLength={60}
            placeholder="e.g. Delhi, Kanpur, Lahore"
            value={value.city}
            onChange={(event) => set('city', event.target.value)}
            aria-describedby="p-city-hint"
          />
          <datalist id="city-presets">
            {CITY_PRESETS.map((city) => (
              <option key={city.name} value={city.name}>
                {city.region}
              </option>
            ))}
          </datalist>
          <span className="hint" id="p-city-hint">
            Used to pull today’s live PM2.5. No account, no key, no tracking.
          </span>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="p-household">People at home</label>
            <input
              id="p-household"
              type="number"
              min={1}
              max={20}
              step={1}
              inputMode="numeric"
              value={Number.isFinite(value.householdSize) ? value.householdSize : ''}
              onChange={(event) => set('householdSize', Number(event.target.value))}
            />
          </div>
          <div className="field">
            <label htmlFor="p-outdoor">Hours outdoors a day</label>
            <input
              id="p-outdoor"
              type="range"
              min={0}
              max={12}
              step={0.5}
              value={value.outdoorHours}
              onChange={(event) => set('outdoorHours', Number(event.target.value))}
              aria-describedby="p-outdoor-value"
            />
            <span className="hint" id="p-outdoor-value">
              {value.outdoorHours} h, including commute, school run and exercise.
            </span>
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="p-commute">Main way you travel</label>
            <select
              id="p-commute"
              value={value.commute}
              onChange={(event) => set('commute', event.target.value as CommuteMode)}
            >
              {COMMUTE_OPTIONS.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="p-km">Distance a day (km)</label>
            <input
              id="p-km"
              type="number"
              min={0}
              max={300}
              step={1}
              inputMode="numeric"
              value={Number.isFinite(value.commuteKmPerDay) ? value.commuteKmPerDay : ''}
              onChange={(event) => set('commuteKmPerDay', Number(event.target.value))}
              aria-describedby="p-km-hint"
            />
            <span className="hint" id="p-km-hint">
              Round trip, used for CO₂ and fuel savings.
            </span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="p-cooking">Cooking fuel</label>
          <select
            id="p-cooking"
            value={value.cookingFuel}
            onChange={(event) => set('cookingFuel', event.target.value as CookingFuel)}
          >
            {COOKING_OPTIONS.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <fieldset>
          <legend>Who needs extra protection</legend>
          <span className="hint" id="vuln-hint">
            This changes what gets recommended first.
          </span>
          <label className="check">
            <input
              type="checkbox"
              checked={value.vulnerabilities.children}
              onChange={(event) =>
                onChange({ ...value, vulnerabilities: { ...value.vulnerabilities, children: event.target.checked } })
              }
              aria-describedby="vuln-hint"
            />
            <span>Children under 12</span>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={value.vulnerabilities.seniors}
              onChange={(event) =>
                onChange({ ...value, vulnerabilities: { ...value.vulnerabilities, seniors: event.target.checked } })
              }
            />
            <span>Older adults</span>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={value.vulnerabilities.respiratory}
              onChange={(event) =>
                onChange({ ...value, vulnerabilities: { ...value.vulnerabilities, respiratory: event.target.checked } })
              }
            />
            <span>Asthma, COPD or a heart condition</span>
          </label>
        </fieldset>

        <fieldset>
          <legend>Budget for upgrades</legend>
          <div className="segmented">
            {BUDGET_OPTIONS.map(([key, label]) => (
              <label key={key}>
                <input
                  type="radio"
                  name="budget"
                  value={key}
                  checked={value.budget === key}
                  onChange={() => set('budget', key)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <button type="submit" className="btn btn-block" disabled={pending}>
          {pending ? 'Checking today’s air…' : 'Build my clean-air plan'}
        </button>
      </form>
    </section>
  );
}
