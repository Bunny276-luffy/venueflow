// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, screen } from '@testing-library/react';
import App from './App';
import { ALERT_STORAGE_KEY, SCENARIOS, STORAGE_SCHEMA_VERSION } from './engine/simulation';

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

  it('renders command center, switches scenarios, supports gate/zone mitigation, alert resolution notes, and CSV/JSON export', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    window.localStorage.setItem(ALERT_STORAGE_KEY, JSON.stringify({
      schemaVersion: STORAGE_SCHEMA_VERSION,
      updatedAt: '2026-12-26T15:00:00.000Z',
      alerts: [
        {
          id: 1,
          sourceKey: 'density:north-concourse',
          message: 'CRITICAL DENSITY: North Concourse at 3.80 pax/m²',
          severity: 'danger',
          timestamp: '2026-12-26T15:00:00.000Z',
          resolved: false,
          resolvedAt: null,
          resolutionNote: '',
          acknowledged: false,
          dispatched: false
        }
      ]
    }));

    const { container } = render(<App />);

    // Persisted alert rendered
    expect(screen.getByText(/CRITICAL DENSITY: North Concourse/i)).toBeTruthy();

    // Switch scenarios via top command bar
    const halftimeBtn = screen.getByRole('button', { name: SCENARIOS.HALFTIME_RUSH });
    fireEvent.click(halftimeBtn);
    expect(halftimeBtn.getAttribute('aria-pressed')).toBe('true');

    const surgeBtn = screen.getByRole('button', { name: SCENARIOS.PRE_MATCH_SURGE });
    fireEvent.click(surgeBtn);
    expect(surgeBtn.getAttribute('aria-pressed')).toBe('true');

    // Click a zone on SVG bowl
    const northZone = container.querySelector('#north-concourse');
    expect(northZone).toBeTruthy();
    fireEvent.click(northZone);
    expect(screen.getByText('Zone Control')).toBeTruthy();
    expect(screen.getByText('Redirect Flow (25%)')).toBeTruthy();
    expect(screen.getByText(/Trigger Local Egress/i)).toBeTruthy();

    // Close inspector
    fireEvent.click(screen.getByLabelText(/Close operator drawer/i));
    expect(screen.queryByText('Zone Control')).toBeNull();

    // Click Gate A marker on SVG bowl and operate relief turnstiles + lane/status toggles
    const gateA = screen.getByLabelText(/Gate A:/i);
    fireEvent.click(gateA);
    expect(screen.getByText('Gate Control')).toBeTruthy();
    fireEvent.click(screen.getByText(/Open Relief Turnstiles/i));
    fireEvent.click(screen.getByText('Open Auxiliary Lane'));
    fireEvent.click(screen.getByText('Close Turnstile Lane'));
    fireEvent.click(screen.getByText('Emergency Close'));
    expect(screen.getByText('Reopen Gate')).toBeTruthy();

    // Acknowledge and resolve alert with an audit trail note
    const ackButtons = screen.getAllByText('Acknowledge');
    fireEvent.click(ackButtons[0]);

    const resolveButtons = screen.getAllByLabelText('Resolve alert');
    fireEvent.click(resolveButtons[0]);
    const noteInput = screen.getByLabelText('Resolution note');
    fireEvent.change(noteInput, { target: { value: 'Opened Gate A relief lanes' } });
    fireEvent.click(screen.getByText('Confirm'));

    expect(screen.getByText(/Opened Gate A relief lanes/i)).toBeTruthy();

    // LocalStorage v3 updated with resolution note
    const saved = JSON.parse(window.localStorage.getItem(ALERT_STORAGE_KEY));
    expect(saved.schemaVersion).toBe(STORAGE_SCHEMA_VERSION);
    expect(saved.alerts.some(a => a.resolved && a.resolutionNote === 'Opened Gate A relief lanes')).toBe(true);

    // Export CSV and JSON reports cleanly with object URL revoked
    fireEvent.click(screen.getByText('Export CSV'));
    fireEvent.click(screen.getByText('Export JSON'));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);

    // Reset simulation preserves resolved alert history
    fireEvent.click(screen.getByLabelText('Reset simulation'));
    expect(screen.getByText(/Clear \(/i)).toBeTruthy();

    // Clear resolved history
    fireEvent.click(screen.getByText(/Clear \(/i));
    expect(screen.getByText('All zones clear')).toBeTruthy();

    // Zero console errors
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
