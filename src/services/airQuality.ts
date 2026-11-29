import { buildReading, clamp } from '../engine/aqi';
import type { AirReading } from '../engine/types';

/**
 * Live air quality, no API key and no backend.
 * Open-Meteo's air-quality and geocoding endpoints are public, CORS-enabled and
 * free for non-commercial use. The CSP in index.html allows exactly these two
 * origins and nothing else.
 */
const AIR_ENDPOINT = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const GEOCODE_ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';
// The air-quality endpoint returns PM2.5 only, so temperature and wind (which
// decide whether pollution disperses) come from the companion forecast API.
const WEATHER_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const TIMEOUT_MS = 8000;

export class AirQualityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AirQualityError';
  }
}

export interface Place {
  name: string;
  region: string;
  country: string;
  latitude: number;
  longitude: number;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

async function getJson(url: URL, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
      // No credentials are ever sent: this is a public, anonymous read.
      credentials: 'omit',
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
    if (!response.ok) {
      throw new AirQualityError(`Air-quality service returned ${response.status}.`);
    }
    return (await response.json()) as unknown;
  } catch (error) {
    if (error instanceof AirQualityError) throw error;
    throw new AirQualityError(
      error instanceof DOMException && error.name === 'AbortError'
        ? 'The air-quality service took too long to answer.'
        : 'Could not reach the air-quality service.',
    );
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function geocodeCity(query: string, signal?: AbortSignal): Promise<Place | null> {
  const name = query.trim().slice(0, 60);
  if (name.length < 2) return null;
  const url = new URL(GEOCODE_ENDPOINT);
  url.searchParams.set('name', name);
  url.searchParams.set('count', '1');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');

  const payload = (await getJson(url, signal)) as { results?: unknown };
  if (!Array.isArray(payload.results) || payload.results.length === 0) return null;
  const first = payload.results[0] as Record<string, unknown>;
  const latitude = numberOrNull(first.latitude);
  const longitude = numberOrNull(first.longitude);
  if (latitude === null || longitude === null) return null;
  return {
    name: typeof first.name === 'string' ? first.name.slice(0, 60) : name,
    region: typeof first.admin1 === 'string' ? first.admin1.slice(0, 60) : '',
    country: typeof first.country === 'string' ? first.country.slice(0, 60) : '',
    latitude: clamp(latitude, -90, 90),
    longitude: clamp(longitude, -180, 180),
  };
}

interface Weather {
  temperatureC: number | null;
  windKph: number | null;
}

/** Temperature and wind are a bonus: if they fail, the plan still builds. */
async function fetchWeather(
  place: { latitude: number; longitude: number },
  signal?: AbortSignal,
): Promise<Weather> {
  const url = new URL(WEATHER_ENDPOINT);
  url.searchParams.set('latitude', place.latitude.toFixed(4));
  url.searchParams.set('longitude', place.longitude.toFixed(4));
  url.searchParams.set('current', 'temperature_2m,wind_speed_10m');
  url.searchParams.set('timezone', 'UTC');
  const payload = (await getJson(url, signal)) as { current?: unknown };
  const current = payload.current as Record<string, unknown> | undefined;
  return {
    temperatureC: numberOrNull(current?.temperature_2m),
    windKph: numberOrNull(current?.wind_speed_10m),
  };
}

export async function fetchAirQuality(
  place: { name: string; latitude: number; longitude: number },
  signal?: AbortSignal,
): Promise<AirReading> {
  const weatherPromise = fetchWeather(place, signal).catch(() => ({ temperatureC: null, windKph: null }));

  const url = new URL(AIR_ENDPOINT);
  url.searchParams.set('latitude', place.latitude.toFixed(4));
  url.searchParams.set('longitude', place.longitude.toFixed(4));
  url.searchParams.set('current', 'pm2_5');
  // UTC keeps the timestamp unambiguous; the UI renders it in local time.
  url.searchParams.set('timezone', 'UTC');

  const payload = (await getJson(url, signal)) as { current?: unknown };
  const current = payload.current as Record<string, unknown> | undefined;
  const pm25 = numberOrNull(current?.pm2_5);
  if (pm25 === null) {
    throw new AirQualityError('The air-quality service had no PM2.5 reading for that place.');
  }
  const weather = await weatherPromise;
  return buildReading({
    pm25,
    temperatureC: weather.temperatureC,
    windKph: weather.windKph,
    observedAt: typeof current?.time === 'string' ? `${current.time}:00Z` : undefined,
    origin: 'live',
    stationLabel: `${place.name} (live model reading)`,
  });
}

/** Geocode then read: the whole "use my location" path in one call. */
export async function lookupCityAir(query: string, signal?: AbortSignal): Promise<{ place: Place; air: AirReading }> {
  const place = await geocodeCity(query, signal);
  if (!place) throw new AirQualityError('No place matched that name. Try a nearby larger city.');
  const air = await fetchAirQuality(place, signal);
  return { place, air };
}
