import { CATEGORY_LABEL } from '../engine/actions';
import type { Action } from '../engine/types';

function fmtKg(value: number): string {
  return value >= 10 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, '');
}

interface Metric {
  value: string;
  label: string;
}

/** The modelled impact of a choice, set beside the action so the trade-off is visible. */
function metrics(action: Action): Metric[] {
  const list: Metric[] = [];
  const exposure = Math.round(action.impact.exposureReduction * 100);
  if (exposure >= 1) {
    list.push({ value: `−${exposure}%`, label: 'PM2.5 breathed' });
  }
  if (action.impact.co2SavedKgPerDay >= 0.05) {
    list.push({ value: `${fmtKg(action.impact.co2SavedKgPerDay)} kg`, label: 'CO₂ a day' });
  }
  if (action.impact.rupeesSavedPerMonth > 0) {
    list.push({ value: `₹${action.impact.rupeesSavedPerMonth.toLocaleString('en-IN')}`, label: 'saved a month' });
  }
  if (action.impact.rupeesCostPerMonth > 0) {
    list.push({ value: `₹${action.impact.rupeesCostPerMonth.toLocaleString('en-IN')}`, label: 'a month to run' });
  }
  if (list.length === 0) {
    list.push({ value: 'Not measured', label: 'readiness, not a number' });
  }
  return list;
}

export default function ActionCard({ action, lead = false }: { action: Action; lead?: boolean }) {
  return (
    <article className={lead ? 'row row-lead' : 'row'}>
      <details>
        <summary>
          <span className="row-title">{action.title}</span>
          <span className="row-metrics">
            {metrics(action).map((metric) => (
              <span className="metric" key={metric.label}>
                <b>{metric.value}</b>
                <span>{metric.label}</span>
              </span>
            ))}
          </span>
        </summary>

        <div className="row-body">
          <p>{action.summary}</p>

          <h4>Why this applies to you</h4>
          <p>{action.why}</p>

          <h4>What changes</h4>
          <p>{action.benefit}</p>

          <h4>How to do it</h4>
          <ol className="steps">
            {action.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>

          <ul className="tags">
            <li className="tag">{CATEGORY_LABEL[action.category]}</li>
            <li className="tag">Effort {action.effort}/3</li>
            <li className="tag tag-plain">
              {action.budget === 'low' ? 'No/low cost' : action.budget === 'medium' ? 'Mid cost' : 'Higher cost'}
            </li>
          </ul>

          <p className="source">Basis: {action.source}</p>
        </div>
      </details>
    </article>
  );
}
