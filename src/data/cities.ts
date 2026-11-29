/**
 * Offline fallback air-quality data.
 * Values are approximate typical winter PM2.5 (µg/m³) for these cities, used
 * only when the live public API cannot be reached. They are labelled as
 * estimates everywhere they surface in the UI.
 */
export interface CityPreset {
  name: string;
  region: string;
  lat: number;
  lon: number;
  winterPm25: number;
}

export const CITY_PRESETS: readonly CityPreset[] = [
  { name: 'Delhi', region: 'India', lat: 28.6139, lon: 77.209, winterPm25: 180 },
  { name: 'Gurugram', region: 'India', lat: 28.4595, lon: 77.0266, winterPm25: 165 },
  { name: 'Noida', region: 'India', lat: 28.5355, lon: 77.391, winterPm25: 170 },
  { name: 'Kanpur', region: 'India', lat: 26.4499, lon: 80.3319, winterPm25: 155 },
  { name: 'Lucknow', region: 'India', lat: 26.8467, lon: 80.9462, winterPm25: 150 },
  { name: 'Patna', region: 'India', lat: 25.5941, lon: 85.1376, winterPm25: 160 },
  { name: 'Chandigarh', region: 'India', lat: 30.7333, lon: 76.7794, winterPm25: 120 },
  { name: 'Ludhiana', region: 'India', lat: 30.901, lon: 75.8573, winterPm25: 135 },
  { name: 'Kolkata', region: 'India', lat: 22.5726, lon: 88.3639, winterPm25: 105 },
  { name: 'Mumbai', region: 'India', lat: 19.076, lon: 72.8777, winterPm25: 72 },
  { name: 'Pune', region: 'India', lat: 18.5204, lon: 73.8567, winterPm25: 62 },
  { name: 'Ahmedabad', region: 'India', lat: 23.0225, lon: 72.5714, winterPm25: 78 },
  { name: 'Jaipur', region: 'India', lat: 26.9124, lon: 75.7873, winterPm25: 88 },
  { name: 'Hyderabad', region: 'India', lat: 17.385, lon: 78.4867, winterPm25: 55 },
  { name: 'Bengaluru', region: 'India', lat: 12.9716, lon: 77.5946, winterPm25: 42 },
  { name: 'Chennai', region: 'India', lat: 13.0827, lon: 80.2707, winterPm25: 40 },
  { name: 'Bhopal', region: 'India', lat: 23.2599, lon: 77.4126, winterPm25: 70 },
  { name: 'Lahore', region: 'Pakistan', lat: 31.5204, lon: 74.3587, winterPm25: 190 },
  { name: 'Dhaka', region: 'Bangladesh', lat: 23.8103, lon: 90.4125, winterPm25: 165 },
  { name: 'Kathmandu', region: 'Nepal', lat: 27.7172, lon: 85.324, winterPm25: 110 },
  { name: 'Ulaanbaatar', region: 'Mongolia', lat: 47.8864, lon: 106.9057, winterPm25: 145 },
  { name: 'Beijing', region: 'China', lat: 39.9042, lon: 116.4074, winterPm25: 95 },
  { name: 'Milan', region: 'Italy', lat: 45.4642, lon: 9.19, winterPm25: 62 },
  { name: 'Sarajevo', region: 'Bosnia and Herzegovina', lat: 43.8563, lon: 18.4131, winterPm25: 88 },
  { name: 'Warsaw', region: 'Poland', lat: 52.2297, lon: 21.0122, winterPm25: 55 },
  { name: 'London', region: 'United Kingdom', lat: 51.5072, lon: -0.1276, winterPm25: 18 },
  { name: 'New York', region: 'United States', lat: 40.7128, lon: -74.006, winterPm25: 12 },
  { name: 'Nairobi', region: 'Kenya', lat: -1.2921, lon: 36.8219, winterPm25: 35 },
];

export function findPreset(city: string): CityPreset | undefined {
  const needle = city.trim().toLowerCase();
  if (!needle) return undefined;
  return CITY_PRESETS.find((c) => c.name.toLowerCase() === needle);
}
