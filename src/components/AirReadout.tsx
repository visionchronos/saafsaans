import { SEVERITY_LABEL, SEVERITY_THEME, bandDescription } from '../engine/aqi';
import type { AirReading, Severity } from '../engine/types';

interface Props {
  air: AirReading | null;
  status: 'idle' | 'loading' | 'live' | 'estimate' | 'error';
}

const SCALE: Severity[] = ['good', 'moderate', 'poor', 'severe', 'hazardous'];

/** The headline reading: one figure, its band, and the plain-language sentence. */
export default function AirReadout({ air, status }: Props) {
  const theme = air ? SEVERITY_THEME[air.severity] : null;

  return (
    <div className="readout">
      <p className="readout-label">Today’s air</p>

      {air && theme ? (
        <>
          <div className="readout-top">
            <span className="readout-num">
              {air.aqiUs}
              <span className="readout-unit">
                AQI
                <br />
                US EPA
              </span>
            </span>
            <span className="band-chip" style={{ background: theme.background, color: theme.ink }}>
              {SEVERITY_LABEL[air.severity]}
            </span>
          </div>

          <p className="readout-sentence">The air here is {bandDescription(air.aqiUs)}.</p>

          <ul className="readout-foot">
            <li>PM2.5 {Math.round(air.pm25)} µg/m³</li>
            <li>WHO 24-hour guide 15</li>
            <li>{air.origin === 'live' ? 'Live reading' : 'Your estimate'}</li>
          </ul>

          <div className="scale" aria-hidden="true">
            {SCALE.map((level) => (
              <span
                key={level}
                data-current={level === air.severity}
                style={{ background: SEVERITY_THEME[level].border }}
              />
            ))}
          </div>
        </>
      ) : (
        <p className="readout-empty">
          {status === 'loading'
            ? 'Checking live PM2.5…'
            : 'Add your city below and this reads today’s air before building your plan.'}
        </p>
      )}
    </div>
  );
}
