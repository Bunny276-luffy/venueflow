// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, screen } from '@testing-library/react';
import App from './App';
import { SCENARIOS } from './engine/simulation';

describe('App live UI wiring', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    window.localStorage.clear();
    URL.createObjectURL = vi.fn(() => 'blob:mock-report');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it('renders cleanly, persists alerts, supports zone/gate drawer controls, scenario switch, and exports', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // Pre-seed persisted alert history in localStorage
    window.localStorage.setItem('venueflow_alert_history_v2', JSON.stringify([
      {
        id: 1,
        sourceKey: 'density:north-concourse',
        message: 'CRITICAL DENSITY: North Concourse at 3.80 pax/m²',
        severity: 'danger',
        timestamp: '2026-12-23T15:00:00.000Z',
        resolved: false,
        acknowledged: false,
        dispatched: false
      }
    ]));

    const { container } = render(<App />);

    // Persisted alert rendered
    expect(screen.getByText(/CRITICAL DENSITY: North Concourse/i)).toBeTruthy();

    // Switch scenario
    const select = screen.getByLabelText(/Matchday Scenario/i);
    fireEvent.change(select, { target: { value: SCENARIOS.PRE_MATCH_SURGE } });
    expect(select.value).toBe(SCENARIOS.PRE_MATCH_SURGE);

    // Click a zone on SVG bowl
    const northZone = container.querySelector('#north-concourse');
    expect(northZone).toBeTruthy();
    fireEvent.click(northZone);
    expect(screen.getByText('Zone Control')).toBeTruthy();
    expect(screen.getByText('Redirect Flow (25%)')).toBeTruthy();
    expect(screen.getByText('Trigger Local Egress')).toBeTruthy();

    // Close drawer
    fireEvent.click(screen.getByLabelText(/Close operator drawer/i));
    expect(screen.queryByText('Zone Control')).toBeNull();

    // Click Gate A marker on SVG bowl and toggle lane & status
    const gateA = screen.getByLabelText(/Gate A:/i);
    fireEvent.click(gateA);
    expect(screen.getByText('Gate Control')).toBeTruthy();
    fireEvent.click(screen.getByText('Open Auxiliary Lane'));
    fireEvent.click(screen.getByText('Close Turnstile Lane'));
    fireEvent.click(screen.getByText('Emergency Close'));
    expect(screen.getByText('Reopen Gate')).toBeTruthy();

    // Acknowledge and resolve persisted alert
    fireEvent.click(screen.getByText('Acknowledge'));
    fireEvent.click(screen.getByLabelText('Resolve alert'));
    expect(screen.getByText(/Clear Resolved History/i)).toBeTruthy();

    // LocalStorage updated with resolved status
    const saved = JSON.parse(window.localStorage.getItem('venueflow_alert_history_v2'));
    expect(saved[0].resolved).toBe(true);
    expect(saved[0].acknowledged).toBe(true);

    // Export CSV and JSON reports cleanly with object URL revoked
    fireEvent.click(screen.getByText('Export CSV'));
    fireEvent.click(screen.getByText('Export JSON'));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);

    // Reset simulation preserves resolved alert history
    fireEvent.click(screen.getByLabelText('Reset simulation'));
    expect(screen.getByText(/Clear Resolved History/i)).toBeTruthy();

    // Clear resolved history
    fireEvent.click(screen.getByText(/Clear Resolved History/i));
    expect(screen.getByText('All zones clear')).toBeTruthy();

    // Zero console errors
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
