import { aqiToPm25, buildReading } from '../engine/aqi';
import { buildPlan } from '../engine/plan';
import { DEFAULT_PROFILE } from '../engine/profile';
import { CATEGORY_LABEL } from '../engine/actions';
import type { Action } from '../engine/types';

/** A real modelled plan for fixed sample inputs, so the empty state shows the
 *  shape of the output without pretending to be the visitor's own numbers. */
const SAMPLE = buildPlan(
  {
    ...DEFAULT_PROFILE,
    city: 'Delhi',
    vulnerabilities: { children: true, seniors: true, respiratory: false },
  },
  buildReading({ pm25: aqiToPm25(240), origin: 'manual', stationLabel: 'AQI 240, sample' }),
);

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function metrics(action: Action): { value: string; label: string }[] {
  const list: { value: string; label: string }[] = [];
  const exposure = Math.round(action.impact.exposureReduction * 100);
  if (exposure >= 1) list.push({ value: `−${exposure}%`, label: 'breathed PM2.5' });
  if (action.impact.co2SavedKgPerDay >= 0.05) {
    const kg = action.impact.co2SavedKgPerDay;
    list.push({ value: `${kg >= 10 ? Math.round(kg) : kg.toFixed(1).replace(/\.0$/, '')} kg`, label: 'CO₂ a day' });
  }
  if (action.impact.rupeesSavedPerMonth > 0) {
    list.push({ value: `₹${action.impact.rupeesSavedPerMonth.toLocaleString('en-IN')}`, label: 'saved a month' });
  } else if (action.impact.rupeesCostPerMonth > 0) {
    list.push({ value: `₹${action.impact.rupeesCostPerMonth.toLocaleString('en-IN')}`, label: 'a month to run' });
  }
  return list.slice(0, 2);
}

export default function SamplePlan() {
  const dose = Math.round(SAMPLE.totals.exposureReduction * 100);
  const figure = dose > 0 ? `−${dose}%` : '0%';
  const shown = SAMPLE.actions.slice(0, 4);

  return (
    <section className="panel sample" aria-labelledby="sample-heading">
      <div className="panel-head">
        <h2 id="sample-heading">What a plan looks like</h2>
        <p>
          Sample output for four people in Delhi at AQI 240. Not your data: yours is built from today’s reading and the answers
          on the left.
        </p>
      </div>

      <div className="sample-dose">
        <div>
          <p className="dose-number">{figure}</p>
          <p className="dose-caption">of the PM2.5 this household breathes in a day</p>
        </div>
        <div className="meter-wrap">
          <div className="meter" role="img" aria-label={`${pct(SAMPLE.totals.exposureReduction)} of the sample daily dose avoided`}>
            <span style={{ width: pct(SAMPLE.totals.exposureReduction) }} />
          </div>
          <p className="meter-label">
            {SAMPLE.actions.length} actions fit this household, so effects stack without double counting
          </p>
        </div>
      </div>

      <dl className="sample-totals">
        <div>
          <dt>CO₂ avoided</dt>
          <dd>{SAMPLE.totals.co2SavedKgPerDay.toFixed(1).replace(/\.0$/, '')} kg a day</dd>
        </div>
        <div>
          <dt>Money saved</dt>
          <dd>₹{SAMPLE.totals.rupeesSavedPerMonth.toLocaleString('en-IN')} a month</dd>
        </div>
        <div>
          <dt>Actions that fit</dt>
          <dd>{SAMPLE.actions.length}</dd>
        </div>
      </dl>

      <ul className="sample-rows">
        {shown.map((action, index) => (
          <li key={action.id}>
            <span className="sample-rank">{String(index + 1).padStart(2, '0')}</span>
            <span className="sample-title">
              {action.title}
              <span className="sample-cat">{CATEGORY_LABEL[action.category]}</span>
            </span>
            <span className="sample-metrics">
              {metrics(action).map((metric) => (
                <span className="metric" key={metric.label}>
                  <b>{metric.value}</b>
                  <span>{metric.label}</span>
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>

      <p className="mini-note">
        The four biggest effects are shown. Each row opens into why it applies to you, how to do it in the time you have, and the
        study the number is based on.
      </p>
    </section>
  );
}
