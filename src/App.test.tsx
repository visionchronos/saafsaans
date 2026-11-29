import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('network unavailable'))),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('builds a plan when live data is unavailable, using a labelled estimate', async () => {
    render(<App />);

    fireEvent.change(screen.getByLabelText(/city or district/i), { target: { value: 'Delhi' } });
    fireEvent.click(screen.getByRole('button', { name: /build my clean-air plan/i }));

    expect(await screen.findByRole('heading', { level: 2, name: /4 people in Delhi/i })).toBeTruthy();
    expect(screen.getAllByText(/typical winter estimate/i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('heading', { name: /today’s air/i }).length).toBeGreaterThan(0);
  });

  it('answers a follow-up question from the built plan', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /build my clean-air plan/i }));
    // No city plus no air yet: the app asks for one of the two inputs.
    expect(screen.getByRole('status').textContent).toMatch(/add a city name|enter today’s aqi/i);

    fireEvent.change(screen.getByLabelText(/aqi value/i), { target: { value: '320' } });
    fireEvent.click(screen.getByRole('button', { name: /use this aqi/i }));

    expect(await screen.findByRole('heading', { level: 2, name: /4 people in your area/i })).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/ask about your air-quality plan/i), {
      target: { value: 'is it safe to run outside?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^ask$/i }));

    expect(await screen.findByText(/move the session indoors|good enough to be outside/i)).toBeTruthy();
  });

  it('exposes every control with an accessible label', async () => {
    render(<App />);

    expect(screen.getByLabelText(/city or district/i)).toBeTruthy();
    expect(screen.getByLabelText(/people at home/i)).toBeTruthy();
    expect(screen.getByLabelText(/main way you travel/i)).toBeTruthy();
    expect(screen.getByLabelText(/cooking fuel/i)).toBeTruthy();
    expect(screen.getByLabelText(/hours outdoors/i)).toBeTruthy();
    expect(screen.getByRole('group', { name: /budget for upgrades/i })).toBeTruthy();
    expect(screen.getByRole('group', { name: /who needs extra protection/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /skip to your plan/i })).toBeTruthy();
  });
});
