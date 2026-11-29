import { SLOT_LABEL } from '../engine/actions';
import type { Plan } from '../engine/types';
import ActionCard from './ActionCard';

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function kg(value: number): string {
  return value.toFixed(1).replace(/\.0$/, '');
}

function slotParts(label: string): { name: string; hours: string | null } {
  const [name = label, hours] = label.split(' (');
  return { name, hours: hours ? hours.replace(')', '') : null };
}

export default function PlanView({ plan }: { plan: Plan }) {
  const [start, ...rest] = plan.actions;
  const dose = pct(plan.totals.exposureReduction);
  const doseFigure = Math.round(plan.totals.exposureReduction * 100) > 0 ? `−${dose}` : '0%';

  return (
    <div className="plan" aria-labelledby="plan-heading">
      <header className="plan-head">
        <h2 id="plan-heading">
          {plan.profile.householdSize} {plan.profile.householdSize === 1 ? 'person' : 'people'} in{' '}
          {plan.profile.city || 'your area'}
        </h2>
        <p className="plan-headline">{plan.headline}</p>
      </header>

      <p className="guidance">{plan.guidance}</p>

      <section className="dose" aria-labelledby="dose-heading">
        <h3 className="sr-only" id="dose-heading">
          What this plan adds up to, per day
        </h3>

        <div className="dose-row">
          <div>
            <p className="dose-number">{doseFigure}</p>
            <p className="dose-caption">of the PM2.5 your household breathes, modelled over one day</p>
          </div>
          <div className="meter-wrap">
            <div className="meter" role="img" aria-label={`${dose} of the modelled daily dose avoided`}>
              <span style={{ width: dose }} />
            </div>
            <p className="meter-label">
              {plan.actions.length} actions stacked, so effects add up without double counting
            </p>
          </div>
        </div>

        <dl className="totals">
          <div className="total">
            <dt>CO₂ avoided</dt>
            <dd>
              {kg(plan.totals.co2SavedKgPerDay)} kg <span>a day</span>
            </dd>
            <dd className="total-note">{plan.totals.co2SavedKgPerYear} kg a year</dd>
          </div>
          <div className="total">
            <dt>Money saved</dt>
            <dd>
              ₹{plan.totals.rupeesSavedPerMonth.toLocaleString('en-IN')} <span>a month</span>
            </dd>
            <dd className="total-note">
              about ₹{plan.totals.rupeesCostPerMonth.toLocaleString('en-IN')} a month to run
            </dd>
          </div>
          <div className="total">
            <dt>Actions that fit</dt>
            <dd>{plan.actions.length}</dd>
            <dd className="total-note">inside your budget and routine</dd>
          </div>
        </dl>

        {plan.equivalents.length > 0 && (
          <ul className="equivalents">
            {plan.equivalents.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
      </section>

      {plan.routine.length > 0 && (
        <section className="block" aria-labelledby="routine-heading">
          <h3 id="routine-heading">Your day, block by block</h3>
          <p className="note">
            Timing matters as much as the action: winter smog usually peaks before sunrise and again after sunset.
          </p>
          <ol className="schedule">
            {plan.routine.map((block) => {
              const { name, hours } = slotParts(SLOT_LABEL[block.slot]);
              return (
                <li key={block.slot}>
                  <div className="slot">
                    {hours && <span className="slot-hours">{hours}</span>}
                    <span className="slot-name">{name}</span>
                  </div>
                  <ul>
                    {block.items.map((item) => (
                      <li key={item.id}>
                        <strong>{item.title}</strong> <span className="slot-note">({item.benefit})</span>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {start && (
        <section className="block" aria-labelledby="lead-heading">
          <h3 id="lead-heading">Start with this one</h3>
          <p className="note">
            Highest modelled effect for your household today, given your budget and who lives with you.
          </p>
          <div className="rows">
            <ActionCard action={start} lead />
          </div>
        </section>
      )}

      {rest.length > 0 && (
        <section className="block" aria-labelledby="rest-heading">
          <h3 id="rest-heading">Everything else that fits</h3>
          <p className="note">
            Sorted by effect. Anything beyond your budget tier, or not relevant to your routine, is left out rather than shown
            with a zero.
          </p>
          <div className="rows">
            {rest.map((action) => (
              <ActionCard key={action.id} action={action} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
