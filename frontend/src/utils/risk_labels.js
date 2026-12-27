/**
 * Plain-English Crowd Safety Labels & Risk Tiers
 * Single source of truth: derives ALL thresholds directly from REGULATORY_CAPS
 * so KPI cards, map overlays, inspector popovers, and TTC alerts NEVER disagree.
 */
import { REGULATORY_CAPS } from '../engine/regulatory_caps.js';

export const OPERATIONAL_MODES = Object.freeze({
  GATE_OPS: {
    id: 'gate_ops',
    badge: 'GATE OPERATIONS',
    shortBadge: 'GATE OPS',
    tone: 'green',
    description: 'Manual offline gate tally, ±50 police outer estimates, and SGSA/NDMA risk directives.',
  },
  SCENARIO_TEST: {
    id: 'scenario_test',
    badge: 'SCENARIO TESTING',
    shortBadge: 'SCENARIO',
    tone: 'blue',
    description: 'Deterministic replay testing crowd surges, anomalies, and lagged steward tactics.',
  },
});

export function getCrowdDensityPlain(density) {
  const d = Number(density) || 0;
  if (d >= REGULATORY_CAPS.crushHardLimit) {
    return { label: 'Max Limit Breach', range: `≥ ${REGULATORY_CAPS.crushHardLimit} people/m²`, key: 'critical', color: '#B91C1C' };
  }
  if (d > REGULATORY_CAPS.criticalThreshold) {
    return { label: 'Danger — Crush Risk', range: `> ${REGULATORY_CAPS.criticalThreshold} people/m²`, key: 'critical', color: '#B91C1C' };
  }
  if (d >= REGULATORY_CAPS.elevatedThreshold) {
    return { label: 'Surge Warning', range: `${REGULATORY_CAPS.elevatedThreshold}–${REGULATORY_CAPS.criticalThreshold} people/m²`, key: 'surge', color: '#C2410C' };
  }
  if (d >= REGULATORY_CAPS.safeThreshold) {
    return { label: 'Crowded — Slow Flow', range: `${REGULATORY_CAPS.safeThreshold}–${REGULATORY_CAPS.elevatedThreshold} people/m²`, key: 'elevated', color: '#B45309' };
  }
  return { label: 'Safe — Free Flow', range: `Safe < ${REGULATORY_CAPS.safeThreshold} people/m²`, key: 'safe', color: '#15803D' };
}

export function getCrowdPushRiskPlain(helbingPressure) {
  const p = Number(helbingPressure) || 0;
  if (p >= REGULATORY_CAPS.helbingPressureCritical) {
    return { label: 'Critical Crush Risk', short: 'CRITICAL', key: 'critical', color: '#B91C1C', hint: 'Severe speed mismatch & pushing turbulence.' };
  }
  if (p >= REGULATORY_CAPS.helbingPressureWarn) {
    return { label: 'High Push Risk', short: 'HIGH', key: 'surge', color: '#C2410C', hint: 'Sustained jostling and slowing at pinch points.' };
  }
  if (p >= REGULATORY_CAPS.helbingPressureWatch) {
    return { label: 'Moderate Push Risk', short: 'MODERATE', key: 'elevated', color: '#B45309', hint: 'Early queuing turbulence forming.' };
  }
  return { label: 'Low Push Risk', short: 'LOW', key: 'safe', color: '#15803D', hint: 'Smooth, predictable spectator movement.' };
}

export function formatBottleneckCountdown(ttcMinutes) {
  if (ttcMinutes === null || ttcMinutes === undefined || !Number.isFinite(Number(ttcMinutes)) || Number(ttcMinutes) > 20) {
    return { headline: 'No Bottleneck Forecast', sub: 'Clear (>20m at current inflow)', key: 'safe', color: '#15803D' };
  }
  const m = Math.max(0, Number(ttcMinutes));
  if (m <= 0.1) {
    return { headline: 'Bottleneck Now', sub: 'At or above safe limit', key: 'critical', color: '#B91C1C' };
  }
  const mins = Math.floor(m);
  const secs = Math.round((m - mins) * 60);
  const formatted = mins > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${secs}s`;
  if (m <= 5) return { headline: formatted, sub: 'Urgent — open relief gates or hold inflow', key: 'critical', color: '#B91C1C' };
  if (m <= 15) return { headline: formatted, sub: 'Early warning window — deploy stewards now', key: 'surge', color: '#C2410C' };
  return { headline: formatted, sub: 'Monitor approach queues (15–20m)', key: 'elevated', color: '#B45309' };
}
