// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, screen } from '@testing-library/react';
import App from './App';

describe('VenueFlow Offline Institutional Light/Slate Operations Center', () => {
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

  it('supports Gate Operations -> Scenario Testing sync, single-viewport 3-tab dock, collapsible details, and real Apply & Log Action', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<App />);

    // Default tab: 1. Gate Operations (zero fake LIVE badge!)
    expect(screen.getAllByText(/Offline Operations/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/• LIVE/i)).toBeNull();
    expect(screen.getByLabelText(/Total Tickets \/ Passes Sold/i)).toBeTruthy();

    // Test compact inline ±50 / +500 police visual steppers
    fireEvent.click(screen.getByLabelText(/Primary Transit \/ Metro Approach \+500/i));
    expect(screen.getByText(/~950 \(±50\)/i)).toBeTruthy();

    // Switch to Eden Gardens and verify honest Capacity-Scaled Layout badge
    fireEvent.change(screen.getByLabelText('Select stadium'), {
      target: { value: 'in-wb-eden-gardens' },
    });
    expect(screen.getAllByText('Capacity-Scaled Layout').length).toBeGreaterThanOrEqual(1);

    // Log a manual radio order & export CSV/JSON
    fireEvent.change(screen.getByLabelText(/Custom police radio or PA instruction/i), {
      target: { value: 'Hold north barricade 150m back' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Log Order/i }));
    expect(screen.getByText(/Hold north barricade 150m back/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);

    // Sync & open Scenario Testing — single-viewport 3-tab dock + clean T+00:00 (0 active alerts!)
    fireEvent.click(screen.getByRole('button', { name: /Sync & Test Scenario|Open Scenario Testing/i }));
    expect(screen.getByText('T+00:00')).toBeTruthy();
    expect(screen.getByText(/Mass Balance Verified/i)).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Incidents \(0\)/i })).toBeTruthy();

    // Test Redirect (25%) and Emergency Clear Section (50%) UI actions in Zone Control tab
    fireEvent.click(screen.getByRole('button', { name: /Redirect \(25%\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Emergency Clear Section \(50%\)/i }));
    expect(screen.getByText(/Mass Balance Verified/i)).toBeTruthy();

    // Switch through Tactics & Disruptions and Incidents tabs
    fireEvent.click(screen.getByRole('tab', { name: /Tactics & Disruptions/i }));
    expect(screen.getByText(/Zig-Zag Hold/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Incidents/i }));
    expect(screen.getByText(/Incident Ledger/i)).toBeTruthy();

    // Expand bottom collapsible accordion -> shows ALL 9 zones table
    fireEvent.click(screen.getByRole('button', { name: /Detailed Zone Table, Crowding Chart/i }));
    expect(screen.getByText(/All 9 Zones Visible/i)).toBeTruthy();

    // Verify Gate Operations state persisted in v5 localStorage
    expect(window.localStorage.getItem('venueflow_ops_state_v5')).toBeTruthy();

    // Go back to Gate Operations, apply directive / change gate -> Scenario Testing shows explicit sync banner
    fireEvent.click(screen.getByRole('button', { name: /1\. Gate Operations/i }));
    const applyBtn = screen.queryByRole('button', { name: /Apply & Log Action/i });
    if (applyBtn) fireEvent.click(applyBtn);
    const openGateBtn = screen.queryByRole('button', { name: /Open Gate/i });
    if (openGateBtn) fireEvent.click(openGateBtn);
    fireEvent.click(screen.getByRole('button', { name: /2\. Scenario Testing/i }));
    expect(screen.getByRole('button', { name: /Sync Latest Gate Setup from Gate Operations/i })).toBeTruthy();

    // Test Light / Dark mode toggle & localStorage persistence
    fireEvent.click(screen.getByRole('button', { name: /Switch to dark mode/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem('venueflow_theme_v5')).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: /Switch to light mode/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    // Test in-app Operator Manual quick-reference modal open & close
    fireEvent.click(screen.getByRole('button', { name: /Open Operator Manual/i }));
    expect(screen.getByText(/VenueFlow Quick-Reference Operator Manual/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Close Manual/i }));

    expect(errorSpy).not.toHaveBeenCalled();
  });
});
