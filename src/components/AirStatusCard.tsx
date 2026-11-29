import { useState } from 'react';
import { SEVERITY_LABEL } from '../engine/aqi';
import type { AirReading } from '../engine/types';

interface Props {
  air: AirReading | null;
  status: 'idle' | 'loading' | 'live' | 'estimate' | 'error';
  onManualAqi: (aqi: number) => void;
}

function timeLabel(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? 'unknown time'
    : date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/** Where the reading came from, and the manual override when there is no station. */
export default function AirStatusCard({ air, status, onManualAqi }: Props) {
  const [manual, setManual] = useState('180');

  const apply = () => {
    const parsed = Number.parseInt(manual, 10);
    if (Number.isFinite(parsed)) onManualAqi(Math.min(500, Math.max(1, parsed)));
  };

  return (
    <section className="panel" aria-labelledby="air-heading">
      <div className="panel-head">
        <h2 id="air-heading">Today’s air</h2>
        <p>PM2.5 is the fine particulate that drives winter smog. AQI is the standard scale built from it.</p>
      </div>

      {air ? (
        <>
          <ul className="air-facts">
            <li>
              <b>Reading</b>
              {air.origin === 'live' ? 'Live' : 'Estimate'}
            </li>
            <li>
              <b>Station</b>
              {air.stationLabel}
            </li>
            {air.temperatureC !== null && (
              <li>
                <b>Temperature</b>
                {Math.round(air.temperatureC)} °C
              </li>
            )}
            {air.windKph !== null && (
              <li>
                <b>Wind</b>
                {Math.round(air.windKph)} km/h
              </li>
            )}
            <li>
              <b>Observed</b>
              {timeLabel(air.observedAt)}
            </li>
          </ul>
          <p className="air-source">
            {SEVERITY_LABEL[air.severity]} air at AQI {air.aqiUs}. PM2.5 is {Math.round(air.pm25)} µg/m³; the WHO 24-hour
            guideline is 15.
          </p>
        </>
      ) : (
        <p className="air-source">
          {status === 'loading'
            ? 'Checking live air quality…'
            : 'Add a city and I will pull today’s PM2.5. If the service is unreachable, type in an AQI from any source below.'}
        </p>
      )}

      <details className="manual">
        <summary>Enter today’s AQI instead</summary>
        <div className="field">
          <label htmlFor="manual-aqi">AQI value (1–500)</label>
          <input
            id="manual-aqi"
            type="number"
            min={1}
            max={500}
            inputMode="numeric"
            value={manual}
            onChange={(event) => setManual(event.target.value)}
            aria-describedby="manual-aqi-hint"
          />
          <span className="hint" id="manual-aqi-hint">
            Useful when your city is not covered, or when you are reading a figure from a newspaper or a monitor at home.
          </span>
        </div>
        <button type="button" className="btn btn-secondary" onClick={apply}>
          Use this AQI
        </button>
      </details>
    </section>
  );
}
