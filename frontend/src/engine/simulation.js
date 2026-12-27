/**
 * VenueFlow v2 — Strictly Conserving 3-Ring Coupled Crowd Safety Engine
 *
 * Hard Physics & Engineering Invariants:
 *   1. ZERO `Math.random()` anywhere in the engine — 100% deterministic.
 *   2. Hard Physical Jam-Density Ceiling (`5.5 people/m²`) enforced on EVERY ring:
 *      Zone Ex plazas, Gate aprons, Concourses, and Bowl tiers. Overflow ALWAYS
 *      spills strictly upstream into the preceding node / ExternalHoldPool.
 *   3. Exact Global Mass Conservation on every single tick:
 *      ExternalHoldPool + ZoneEx + GateBuffers + InTransit + Concourses + Bowl + Exited === TotalDispatched.
 *   4. Strict Ticketed Turnstile Gatekeeper:
 *      Turnstiles ONLY admit valid Ticketed/Accredited holders up to `ticketedTotal <= seatingCapacity`.
 *      Unticketed crowds accumulate strictly outside in Zone Ex / Gate Aprons and trigger
 *      UNTICKETED OUTER PERIMETER SURGE directives.
 *   5. Uniform `people/min` flow units across every variable (integrated by dt = 0.25 min).
 *   6. Uniform `1.5–3.0 min` steward deployment lag on ALL gate lane/VIP-conversion changes.
 */

import crowdModelBundle from './crowd_physics_model.json';
import { predictCrowdPhysics } from './crowd_model_runner.js';
import { REGULATORY_CAPS, computeTimeToCrush, getCorridorCapacityPerMin, getMaxPhysicalPax } from './regulatory_caps.js';
import {
  ANOMALIES,
  STADIUM_PROFILES,
  STADIUM_PROFILE_IDS,
  TACTICAL_LEVERS,
  getStadiumProfile,
} from './stadium_profiles.js';

export { ANOMALIES, REGULATORY_CAPS, STADIUM_PROFILES, STADIUM_PROFILE_IDS, TACTICAL_LEVERS, getStadiumProfile };

export const MODEL_METADATA = Object.freeze({
  schemaVersion: crowdModelBundle?.schema_version || '2.0',
  trainedAt: crowdModelBundle?.trained_at || null,
  conformalAlpha: crowdModelBundle?.conformal?.alpha ?? 0.1,
  varVQ90UpperOffset: crowdModelBundle?.conformal?.var_v_q90_upper ?? 0.06,
  conformalTestCoverage: crowdModelBundle?.conformal?.test_empirical_coverage_var_v ?? 0.9,
  heldOutMetrics: crowdModelBundle?.held_out_metrics || null,
});

export const SCENARIOS = {
  NORMAL_INGRESS: 'Normal Ingress',
  PRE_MATCH_SURGE: 'Pre-Match Surge',
  HALFTIME_RUSH: 'Halftime Peak',
  POST_MATCH_EGRESS: 'Post-Match Egress',
  EMERGENCY_EVACUATION: 'Emergency Evacuation',
  BACKTEST_REPLAY: 'Historical Replay',
};

export const TICK_DURATION_SEC = 15;
export const TICK_MINUTES = TICK_DURATION_SEC / 60; // 0.25 min/tick
export const THROUGHPUT_PER_LANE = REGULATORY_CAPS.turnstilePaxPerMin; // 11 people/min/lane (660/hr)
export const MAX_LANES_PER_GATE = 14;
export const RELIEF_TURNSTILE_LANES = 2;
export const STEWARD_GATE_LAG_TICKS = 8; // 2.0 min uniform steward lag for gate changes

export const DENSITY_SAFE_THRESHOLD = REGULATORY_CAPS.safeThreshold;
export const DENSITY_WARNING_THRESHOLD = REGULATORY_CAPS.safeThreshold;
export const DENSITY_SURGE_THRESHOLD = REGULATORY_CAPS.elevatedThreshold;
export const DENSITY_CRITICAL_THRESHOLD = REGULATORY_CAPS.criticalThreshold;
export const DENSITY_HARD_LIMIT = REGULATORY_CAPS.crushHardLimit;
export const MAX_JAM_DENSITY = REGULATORY_CAPS.maxJamDensity; // 5.5 people/m²
export const WAIT_TIME_CRITICAL_THRESHOLD = REGULATORY_CAPS.waitTimeCriticalMin;

export const MAX_HISTORY_POINTS = 48;
export const STORAGE_SCHEMA_VERSION = 5;
export const ALERT_STORAGE_KEY = 'venueflow_alert_history_v5';
export const OPS_STATE_STORAGE_KEY = 'venueflow_ops_state_v5';
export const LEGACY_ALERT_STORAGE_KEYS = [
  'venueflow_alert_history_v3',
  'venueflow_alert_history_v4',
];
export const MAX_PERSISTED_ALERTS = 100;

export const GATE_TARGET_ZONE = {
  'gate-a': 'north-concourse',
  'gate-b': 'north-concourse',
  'gate-c': 'east-concourse',
  'gate-d': 'south-concourse',
  'gate-e': 'west-concourse',
};

export const DENSITY_BANDS = {
  safe: { key: 'safe', label: 'Safe Flow', shortLabel: 'SAFE', color: '#15803D', fruin: 'LoS A-C' },
  elevated: { key: 'elevated', label: 'Elevated Load', shortLabel: 'ELEVATED', color: '#B45309', fruin: 'LoS D' },
  surge: { key: 'surge', label: 'Surge Warning', shortLabel: 'SURGE', color: '#C2410C', fruin: 'LoS E' },
  critical: { key: 'critical', label: 'Critical Crush', shortLabel: 'CRITICAL', color: '#B91C1C', fruin: 'LoS F' },
};

export function roundTo50(n) {
  return Math.max(0, Math.round((Number(n) || 0) / 50) * 50);
}

export function getDensityBand(density) {
  const d = Number.isFinite(Number(density)) ? Number(density) : 0;
  if (d > DENSITY_CRITICAL_THRESHOLD) return DENSITY_BANDS.critical;
  if (d >= DENSITY_SURGE_THRESHOLD) return DENSITY_BANDS.surge;
  if (d >= DENSITY_WARNING_THRESHOLD) return DENSITY_BANDS.elevated;
  return DENSITY_BANDS.safe;
}

export function getPressureBand(pressure) {
  const p = Number.isFinite(Number(pressure)) ? Number(pressure) : 0;
  if (p >= REGULATORY_CAPS.helbingPressureCritical) return { key: 'critical', label: 'Critical Crush Risk', color: '#B91C1C' };
  if (p >= REGULATORY_CAPS.helbingPressureWarn) return { key: 'surge', label: 'High Push Risk', color: '#C2410C' };
  if (p >= REGULATORY_CAPS.helbingPressureWatch) return { key: 'elevated', label: 'Moderate Push Risk', color: '#B45309' };
  return { key: 'safe', label: 'Low Push Risk', color: '#15803D' };
}

export function getGateThroughput(gate) {
  if (!gate || gate.status !== 'Open') return 0;
  const lanes = Number(gate.lanes);
  if (!Number.isFinite(lanes) || lanes <= 0) return 0;
  const scannerPenalty = gate.qrDegraded ? 0.35 : 1.0;
  return Math.max(1, Math.floor(Math.floor(lanes) * THROUGHPUT_PER_LANE * scannerPenalty));
}

export function getGateWaitTime(gate) {
  if (!gate) return 0;
  const queue = Number(gate.queue);
  if (!Number.isFinite(queue) || queue <= 0) return 0;
  const throughput = getGateThroughput(gate);
  if (throughput <= 0) return Infinity;
  return queue / throughput;
}

export function getZoneDensity(zone) {
  if (!zone) return 0;
  const area = Number(zone.area);
  const pax = Number(zone.pax);
  if (!Number.isFinite(area) || area <= 0 || !Number.isFinite(pax) || pax <= 0) return 0;
  return pax / area;
}

export function getGateApronDensity(gate) {
  if (!gate) return 0;
  const area = Math.max(50, Number(gate.bufferArea) || 200);
  const q = Math.max(0, Number(gate.queue) || 0);
  return q / area;
}

export function getTotalCapacity(zones) {
  if (!Array.isArray(zones)) return 0;
  return zones.reduce((sum, z) => sum + clampNonNegativeInt(z?.capacity), 0);
}

export function getAverageWaitTime(gates) {
  if (!Array.isArray(gates) || gates.length === 0) return 0;
  const activeWaits = gates.filter(g => getGateThroughput(g) > 0).map(g => getGateWaitTime(g));
  if (activeWaits.length === 0) return 0;
  return Math.round(activeWaits.reduce((sum, w) => sum + w, 0) / activeWaits.length);
}

export function getMaxGateWaitTime(gates) {
  if (!Array.isArray(gates) || gates.length === 0) return { waitMinutes: 0, gate: null, hasBlocked: false };
  let hasBlocked = false;
  let maxWait = 0;
  let worstGate = gates[0];
  gates.forEach(gate => {
    const w = getGateWaitTime(gate);
    if (!Number.isFinite(w)) {
      hasBlocked = true;
      worstGate = gate;
    } else if (!hasBlocked && w > maxWait) {
      maxWait = w;
      worstGate = gate;
    }
  });
  return { waitMinutes: hasBlocked ? Infinity : Math.round(maxWait), gate: worstGate, hasBlocked };
}

export function getBlockedGateCount(gates) {
  if (!Array.isArray(gates)) return 0;
  return gates.filter(g => (Number(g.queue) || 0) > 0 && getGateThroughput(g) === 0).length;
}

export function getPeakDensityZone(zones) {
  if (!Array.isArray(zones) || zones.length === 0) return { zone: null, density: 0 };
  let peakZone = zones[0];
  let peakDensity = getZoneDensity(zones[0]);
  for (let i = 1; i < zones.length; i++) {
    const d = getZoneDensity(zones[i]);
    if (d > peakDensity) {
      peakDensity = d;
      peakZone = zones[i];
    }
  }
  return { zone: peakZone, density: peakDensity };
}

export function getPeakPressureZone(zones) {
  if (!Array.isArray(zones) || zones.length === 0) return { zone: null, pressure: 0 };
  let peakZone = zones[0];
  let peakP = Number(zones[0]?.helbingPressure) || 0;
  for (let i = 1; i < zones.length; i++) {
    const p = Number(zones[i]?.helbingPressure) || 0;
    if (p > peakP) {
      peakP = p;
      peakZone = zones[i];
    }
  }
  return { zone: peakZone, pressure: peakP };
}

/**
 * Exact Global Mass Balance across ALL 3 rings + hold pool + in-transit + exited.
 */
export function getGlobalMassBalance(state) {
  const holdTicketed = clampNonNegativeInt(state?.externalHoldPoolTicketed);
  const holdUnticketed = clampNonNegativeInt(state?.externalHoldPoolUnticketed);
  const holdTotal = holdTicketed + holdUnticketed;
  const zoneExSum = (state?.zoneEx || []).reduce((s, z) => s + clampNonNegativeInt(z.pax), 0);
  const gateSum = (state?.gates || []).reduce((s, g) => s + clampNonNegativeInt(g.queue), 0);
  const inTransitSum = (state?.inTransitReroutes || []).reduce((s, b) => s + clampNonNegativeInt(b.pax), 0);
  const innerSum = (state?.zones || []).reduce((s, z) => s + clampNonNegativeInt(z.pax), 0);
  const exited = clampNonNegativeInt(state?.safelyExited);
  const accounted = holdTotal + zoneExSum + gateSum + inTransitSum + innerSum + exited;
  const totalDispatched = clampNonNegativeInt(state?.totalDispatched);
  return {
    externalHoldPool: holdTotal,
    zoneEx: zoneExSum,
    gateBuffers: gateSum,
    inTransit: inTransitSum,
    innerStadium: innerSum,
    safelyExited: exited,
    accounted,
    totalDispatched,
    delta: accounted - totalDispatched,
    conserved: accounted === totalDispatched,
  };
}

/**
 * Plain-English algorithmic cause-and-effect diagnostic generator.
 */
export function diagnoseSystemCause(state) {
  if (!state) return null;
  const zones = state.zones || [];
  const zoneEx = state.zoneEx || [];
  const gates = state.gates || [];

  const unticketedOuter =
    clampNonNegativeInt(state.externalHoldPoolUnticketed) +
    zoneEx.reduce((s, z) => s + clampNonNegativeInt(z.unticketedPax), 0) +
    gates.reduce((s, g) => s + clampNonNegativeInt(g.unticketedQueue), 0);

  const worstGate = gates.reduce((b, g) => {
    const score = g.spillbackBlocked ? 10000 : g.qrDegraded ? 5000 + g.queue : g.queue;
    if (!b || score > b.score) return { gate: g, score };
    return b;
  }, null)?.gate;

  const worstInner = getPeakDensityZone(zones);
  const worstEx = getPeakDensityZone(zoneEx);
  const closedGates = gates.filter(g => g.status === 'Closed').length;

  if (unticketedOuter >= 250 && unticketedOuter >= (state.stadiumMeta?.seating_capacity || 10000) * 0.1) {
    return {
      severity: 'critical',
      headline: 'UNTICKETED OUTER PERIMETER SURGE',
      cause: `~${roundTo50(unticketedOuter).toLocaleString()} (±50) unticketed fans are outside perimeter gates. Turnstiles cannot admit them inside (${(state.ticketedTotal || 0).toLocaleString()} ticketed cap).`,
      directive: 'Filter tickets 150m back at outer zig-zag barricades and hold approach roads. Do NOT open stadium bypass gates.',
      actionId: 'zigzag_metering',
      actionLabel: 'Deploy Zig-Zag Hold (150m)',
    };
  }
  if (worstGate?.qrDegraded) {
    return {
      severity: 'critical',
      headline: `${worstGate.name} Scanner Breakdown`,
      cause: `QR fault dropped ${worstGate.name} capacity to ${getGateThroughput(worstGate)} people/min while ${roundTo50(worstGate.queue)} (±50) wait outside.`,
      directive: 'Deploy manual QR bypass / convert idle VIP lanes (2.0 min setup lag).',
      actionId: 'vip_manual_qr_bypass',
      actionLabel: 'Manual QR / VIP Bypass',
    };
  }
  if (worstEx.density >= 3.5 && worstGate) {
    return {
      severity: 'critical',
      headline: `Exterior Approach Backed Up (${worstEx.density.toFixed(2)} people/m²)`,
      cause: `${worstEx.zone.name} inflow (${worstEx.zone.inflow} people/min) exceeds discharge (${worstEx.zone.outflow} people/min), stalling crowds at physical limit.`,
      directive: `Activate outer PA reroute walk to quiet gates${closedGates > 0 ? ' and open closed relief gates' : ''}.`,
      actionId: 'perimeter_cordon_reroute',
      actionLabel: 'PA Reroute Walk',
    };
  }
  if (worstInner.density >= 3.5) {
    return {
      severity: 'critical',
      headline: `${worstInner.zone.name} Overcrowded (${worstInner.density.toFixed(2)} people/m²)`,
      cause: `Inflow (${worstInner.zone.inflow} people/min) vs outflow (${worstInner.zone.outflow} people/min) pushed section past safe limit.`,
      directive: worstInner.zone.counterFlowIdx >= 0.35
        ? 'Lock One-Way Concourse Loop to stop opposing-stream conflict (1.5 min setup).'
        : 'Throttle Upper Deck exit stairs or pause feeder gates until concourse drops below 3.0 people/m².',
      actionId: worstInner.zone.counterFlowIdx >= 0.35 ? 'one_way_loop' : 'phased_upper_hold',
      actionLabel: worstInner.zone.counterFlowIdx >= 0.35 ? 'Lock One-Way Loop' : 'Phased Deck Hold',
    };
  }
  if (closedGates > 0 && worstGate && worstGate.queue >= 150) {
    return {
      severity: 'warning',
      headline: `${closedGates} Gate Group(s) Locked While Queues Build`,
      cause: `${worstGate.name} holds ~${roundTo50(worstGate.queue)} (±50) people while ${closedGates} relief gate(s) remain closed.`,
      directive: 'Open closed relief gate(s) or re-assign idle VIP lanes to General Overflow (2.0 min steward lag).',
      actionId: 'vip_manual_qr_bypass',
      actionLabel: 'Convert VIP / Relief Lanes',
    };
  }
  return {
    severity: 'safe',
    headline: 'Flows Balanced Within Green Guide Limits',
    cause: 'All exterior approaches, turnstile buffers, and inner sections remain below 3.5 people/m².',
    directive: 'Continue standard monitoring of transit pulses and rounded outer crowd estimates.',
    actionId: null,
    actionLabel: null,
  };
}

function clampNonNegativeInt(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.floor(num);
}

function clampSignedInt(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.trunc(num);
}

function cloneState(state) {
  if (!state || typeof state !== 'object') return state;
  const copy = { ...state };
  if (Array.isArray(state.zoneEx)) copy.zoneEx = state.zoneEx.map(z => ({ ...z }));
  if (Array.isArray(state.gates)) copy.gates = state.gates.map(g => ({ ...g }));
  if (Array.isArray(state.zones)) copy.zones = state.zones.map(z => ({ ...z }));
  if (Array.isArray(state.inTransitReroutes)) copy.inTransitReroutes = state.inTransitReroutes.map(b => ({ ...b }));
  if (Array.isArray(state.pendingGateOps)) copy.pendingGateOps = state.pendingGateOps.map(op => ({ ...op, updates: op.updates ? { ...op.updates } : op.updates }));
  if (Array.isArray(state.alerts)) copy.alerts = state.alerts.map(a => ({ ...a }));
  if (Array.isArray(state.auditLog)) copy.auditLog = state.auditLog.map(l => ({ ...l }));
  if (Array.isArray(state.history)) copy.history = state.history.map(h => ({ ...h }));
  if (state.stadiumMeta) copy.stadiumMeta = { ...state.stadiumMeta };
  if (state.ticketSplit) copy.ticketSplit = { ...state.ticketSplit };
  if (state.selectedEvent) copy.selectedEvent = { ...state.selectedEvent };
  if (state.tactics) {
    copy.tactics = {};
    for (const k of Object.keys(state.tactics)) copy.tactics[k] = { ...state.tactics[k] };
  }
  if (state.anomalies) {
    copy.anomalies = {};
    for (const k of Object.keys(state.anomalies)) copy.anomalies[k] = { ...state.anomalies[k] };
  }
  return copy;
}

function evaluateZonePhysics(zone, ctx) {
  const density = Math.min(MAX_JAM_DENSITY, getZoneDensity(zone));
  const prevDensity = Number.isFinite(zone.prevDensity) ? zone.prevDensity : density;
  const densityRatePerMin = (density - prevDensity) / TICK_MINUTES;

  // Aligned strictly in SI ped/(m·s) matching training script!
  const widthM = Math.max(1.0, Number(zone.corridorWidthM || zone.widthM) || 5.0);
  const qCur = ((Number(zone.inflow) || 0) / 60.0) / widthM;
  const qPrev = ((Number(zone.prevInflowPerMin) || 0) / 60.0) / widthM;
  const inflowAccel = Math.max(-3.0, Math.min(3.0, qCur - qPrev));
  const densityGrad = Math.max(-4.0, Math.min(4.0, (density - (ctx.neighborDensity ?? density)) / 4.0));

  const effWidth = Math.max(1.0, widthM * (zone.obstructionFactor ?? 1.0));
  const approachWidth = Math.max(effWidth, widthM * 1.45);
  const constrictionRatio = Math.max(0.15, Math.min(1.0, effWidth / approachWidth));

  let counterFlowIdx = Number.isFinite(zone.counterFlowIdx) ? zone.counterFlowIdx : 0.04;
  if (ctx.oneWayLoopActive && zone.ring !== 'zone_ex') {
    counterFlowIdx = Math.min(counterFlowIdx, 0.02);
  }

  const hasVomitoryConstriction = Boolean(zone.stairWidthM && zone.corridorWidthM && zone.stairWidthM < zone.corridorWidthM * 0.85);
  const pred = predictCrowdPhysics(crowdModelBundle, {
    density,
    density_grad: densityGrad,
    inflow_accel: inflowAccel,
    counter_flow_idx: counterFlowIdx,
    constriction_ratio: constrictionRatio,
    lag_speed: Number.isFinite(zone.vPred) ? zone.vPred : undefined,
    lag_var_v: Number.isFinite(zone.varVPred) ? zone.varVPred : undefined,
    regime_is_bottleneck: Boolean(zone.isStair || zone.obstructionFactor < 0.9 || zone.ring === 'zone_ex' || hasVomitoryConstriction),
    regime_is_crossing: counterFlowIdx >= 0.25,
    regime_is_outdoor: zone.ring === 'zone_ex',
  });

  const prevP = Number(zone.helbingPressure) || 0;
  const pRatePerMin = (pred.helbingPressure - prevP) / TICK_MINUTES;
  const ttc = computeTimeToCrush(density, densityRatePerMin, pred.helbingPressure, pRatePerMin);

  zone.vPred = pred.vPred;
  zone.vBaseline = pred.vBaseline;
  zone.varVPred = pred.varVPred;
  zone.varVUpper90 = pred.varVUpper90;
  zone.throughputEta = pred.throughputEta;
  zone.crushSurgeProb = pred.crushSurgeProb;
  zone.helbingPressure = pred.helbingPressure;
  zone.helbingPressureUpper90 = pred.helbingPressureUpper90;
  zone.counterFlowIdx = Number(counterFlowIdx.toFixed(3));
  zone.densityRatePerMin = Number(densityRatePerMin.toFixed(3));
  zone.ttcMinutes = ttc.ttcMinutes;
  zone.ttcLevel = ttc.level;
  zone.ttcBasis = ttc.basis;
  zone.prevDensity = density;
  zone.prevInflowPerMin = Number(zone.inflow) || 0;
  zone.modelSource = pred.modelSource;
}

function createInitialTactics() {
  const map = {};
  TACTICAL_LEVERS.forEach(l => {
    map[l.id] = { id: l.id, status: 'idle', remainingLagTicks: 0, activatedAtTick: null, completedAtTick: null };
  });
  return map;
}

function createInitialAnomalies() {
  const map = {};
  ANOMALIES.forEach(a => {
    map[a.id] = { id: a.id, active: false, triggeredAtTick: null, remainingPulseTicks: 0 };
  });
  return map;
}

function createHistoryPoint(state) {
  const allZones = [...(state.zones || []), ...(state.zoneEx || [])];
  const { density } = getPeakDensityZone(state.zones);
  const { density: zoneExPeak } = getPeakDensityZone(state.zoneEx || []);
  const { pressure: peakPressure } = getPeakPressureZone(allZones);
  const { waitMinutes } = getMaxGateWaitTime(state.gates);
  const peakZoneObj = getPeakDensityZone(allZones).zone;
  const minV = allZones.reduce((m, z) => Math.min(m, Number(z?.vPred) || 1.34), 1.34);

  return {
    tick: clampNonNegativeInt(state.tickCount),
    attendance: clampNonNegativeInt(state.totalAttendance),
    peakDensity: Number(Math.min(MAX_JAM_DENSITY, density).toFixed(2)),
    zoneExPeakDensity: Number(Math.min(MAX_JAM_DENSITY, zoneExPeak).toFixed(2)),
    peakPressure: Number(peakPressure.toFixed(3)),
    minSpeed: Number(minV.toFixed(2)),
    ttcMinutes: peakZoneObj?.ttcMinutes ?? null,
    avgWait: getAverageWaitTime(state.gates),
    maxWait: Number.isFinite(waitMinutes) ? waitMinutes : 30,
  };
}

function sanitizeAlert(raw) {
  if (!raw || typeof raw !== 'object' || raw.id === undefined || typeof raw.message !== 'string') return null;
  return {
    id: raw.id,
    sourceKey: typeof raw.sourceKey === 'string' ? raw.sourceKey : null,
    message: raw.message,
    severity: raw.severity === 'danger' ? 'danger' : 'warning',
    timestamp: typeof raw.timestamp === 'string' ? raw.timestamp : new Date(0).toISOString(),
    resolved: Boolean(raw.resolved),
    resolvedAt: typeof raw.resolvedAt === 'string' ? raw.resolvedAt : null,
    resolutionNote: typeof raw.resolutionNote === 'string' ? raw.resolutionNote : '',
    acknowledged: Boolean(raw.acknowledged),
    dispatched: Boolean(raw.dispatched),
  };
}

function buildInitialStateForProfile(profileId = STADIUM_PROFILE_IDS.UPPAL) {
  const profile = getStadiumProfile(profileId);
  const zoneEx = profile.zoneEx.map(zx => ({
    ...zx,
    ring: 'zone_ex',
    pax: 0,
    ticketedPax: 0,
    unticketedPax: 0,
    maxPhysicalPax: getMaxPhysicalPax(zx.area),
    inflow: 0,
    outflow: 0,
    netFlow: 0,
    counterFlowIdx: 0.14,
    obstructionFactor: 1.0,
    spillbackFlag: false,
    vPred: 1.12,
    vBaseline: 1.18,
    varVPred: 0.04,
    varVUpper90: 0.10,
    throughputEta: 0.96,
    crushSurgeProb: 0.05,
    helbingPressure: 0.04,
    helbingPressureUpper90: 0.1,
    ttcMinutes: null,
    ttcLevel: 'stable',
  }));

  const gates = profile.gates.map((g, idx) => ({
    ...g,
    ring: 'boundary',
    queue: 0,
    ticketedQueue: 0,
    unticketedQueue: 0,
    tierAccess: idx >= 3 ? 'VIP / Pavilion' : idx === 2 ? 'Student / General' : 'General',
    bufferArea: g.bufferArea || 280,
    maxPhysicalPax: getMaxPhysicalPax(g.bufferArea || 280),
    capacity: getMaxPhysicalPax(g.bufferArea || 280),
    status: 'Open',
    throughput: g.lanes * THROUGHPUT_PER_LANE,
    arrivalRate: 0, // strictly people/min!
    servedLastTick: 0,
    reliefLanesAdded: 0,
    qrDegraded: false,
    spillbackBlocked: false,
    maxLanes: g.maxLanes || MAX_LANES_PER_GATE,
  }));

  const zones = profile.zones.map(z => ({
    ...z,
    ring: 'inner',
    pax: 0,
    maxPhysicalPax: getMaxPhysicalPax(z.area),
    inflow: 0,
    outflow: 0,
    netFlow: 0,
    counterFlowIdx: 0.04,
    obstructionFactor: 1.0,
    spillbackFlag: false,
    vPred: 1.18,
    vBaseline: 1.24,
    varVPred: 0.035,
    varVUpper90: 0.10,
    throughputEta: 0.96,
    crushSurgeProb: 0.04,
    helbingPressure: 0.03,
    helbingPressureUpper90: 0.09,
    ttcMinutes: null,
    ttcLevel: 'stable',
  }));

  return {
    profileId: profile.id,
    operationalMode: 'standby',
    stadiumMeta: {
      stadium_id: profile.id === 'chinnaswamy' ? 'in-ka-chinnaswamy' : 'in-ts-uppal-rgics',
      name: profile.name,
      city: profile.city,
      state: profile.id === 'chinnaswamy' ? 'Karnataka' : 'Telangana',
      osm_id: profile.osmWayId,
      polygon_area_m2: profile.polygonAreaM2,
      seating_capacity: profile.designCapacity,
      safe_operational_capacity: profile.safeMatchdayCapacity,
      mapped_gates_total: profile.id === 'chinnaswamy' ? 21 : 9,
      outer_holding_pen: profile.id === 'chinnaswamy' ? 'zero_urban_footpath' : 'moderate_buffer',
      transit_note: profile.transitSource.primaryStation,
      transit_distance_m: profile.transitSource.primaryDistanceM,
      peak_headway_min: profile.transitSource.peakHeadwayMin,
      isExactOsmTopology: true,
    },
    zoneEx,
    gates,
    zones,
    ticketedTotal: profile.safeMatchdayCapacity,
    unticketedOuterEstimate: 0,
    externalHoldPoolTicketed: 0,
    externalHoldPoolUnticketed: 0,
    safelyExited: 0,
    totalDispatched: 0,
    inTransitReroutes: [], // { arriveAtTick, targetGateId, pax, ticketed }
    pendingGateOps: [], // { executeAtTick, gateId, kind, payload, label }
    tactics: createInitialTactics(),
    anomalies: createInitialAnomalies(),
    auditLog: [],
    auditIdCounter: 0,
    totalAttendance: 0,
    scenario: SCENARIOS.NORMAL_INGRESS,
    backTestActive: false,
    backTestLeadTimeMin: null,
    tickCount: 0,
    alerts: [],
    alertIdCounter: 0,
    history: [{ tick: 0, attendance: 0, peakDensity: 0, zoneExPeakDensity: 0, peakPressure: 0, minSpeed: 1.2, ttcMinutes: null, avgWait: 0, maxWait: 0 }],
  };
}

export const INITIAL_STATE = buildInitialStateForProfile(STADIUM_PROFILE_IDS.UPPAL);

function sanitizeState(rawState) {
  const profileId = rawState?.profileId || STADIUM_PROFILE_IDS.UPPAL;
  const fallback = buildInitialStateForProfile(profileId);
  const state = cloneState(rawState || fallback);
  state.profileId = profileId;

  state.zoneEx = Array.isArray(state.zoneEx) && state.zoneEx.length > 0
    ? state.zoneEx.map(zx => {
        const area = Math.max(50, Number.isFinite(Number(zx.area)) ? Number(zx.area) : 400);
        const pax = clampNonNegativeInt(zx.pax);
        const tPax = Math.min(pax, clampNonNegativeInt(zx.ticketedPax ?? pax));
        const uPax = Math.max(0, pax - tPax);
        return { ...zx, ring: 'zone_ex', area, pax, ticketedPax: tPax, unticketedPax: uPax, maxPhysicalPax: getMaxPhysicalPax(area), inflow: clampNonNegativeInt(zx.inflow), outflow: clampNonNegativeInt(zx.outflow), netFlow: clampSignedInt(zx.netFlow), obstructionFactor: Number.isFinite(zx.obstructionFactor) ? zx.obstructionFactor : 1.0 };
      })
    : fallback.zoneEx;

  state.gates = Array.isArray(state.gates)
    ? state.gates.map(gate => {
        const capLanes = Math.min(MAX_LANES_PER_GATE, Number(gate.maxLanes) || MAX_LANES_PER_GATE);
        const lanes = Math.min(capLanes, clampNonNegativeInt(gate.lanes));
        const status = gate.status === 'Closed' ? 'Closed' : 'Open';
        const q = clampNonNegativeInt(gate.queue);
        const tq = Math.min(q, clampNonNegativeInt(gate.ticketedQueue ?? q));
        const uq = Math.max(0, q - tq);
        const bufArea = Math.max(50, Number(gate.bufferArea) || 250);
        const s = {
          ...gate,
          ring: 'boundary',
          queue: q,
          ticketedQueue: tq,
          unticketedQueue: uq,
          bufferArea: bufArea,
          maxPhysicalPax: getMaxPhysicalPax(bufArea),
          capacity: getMaxPhysicalPax(bufArea),
          lanes,
          maxLanes: capLanes,
          status,
          arrivalRate: clampNonNegativeInt(gate.arrivalRate),
          servedLastTick: clampNonNegativeInt(gate.servedLastTick),
          reliefLanesAdded: clampNonNegativeInt(gate.reliefLanesAdded),
          qrDegraded: Boolean(gate.qrDegraded),
          spillbackBlocked: Boolean(gate.spillbackBlocked),
        };
        s.throughput = getGateThroughput(s);
        return s;
      })
    : fallback.gates;

  state.zones = Array.isArray(state.zones)
    ? state.zones.map(zone => {
        const area = Math.max(0, Number.isFinite(Number(zone.area)) ? Number(zone.area) : 0);
        return {
          ...zone,
          ring: 'inner',
          pax: clampNonNegativeInt(zone.pax),
          capacity: clampNonNegativeInt(zone.capacity),
          area,
          maxPhysicalPax: getMaxPhysicalPax(area),
          inflow: clampNonNegativeInt(zone.inflow),
          outflow: clampNonNegativeInt(zone.outflow),
          netFlow: clampSignedInt(zone.netFlow),
          obstructionFactor: Number.isFinite(zone.obstructionFactor) ? zone.obstructionFactor : 1.0,
        };
      })
    : fallback.zones;

  state.tactics = state.tactics || createInitialTactics();
  state.anomalies = state.anomalies || createInitialAnomalies();
  state.inTransitReroutes = Array.isArray(state.inTransitReroutes) ? state.inTransitReroutes : [];
  state.pendingGateOps = Array.isArray(state.pendingGateOps) ? state.pendingGateOps : [];
  state.auditLog = Array.isArray(state.auditLog) ? state.auditLog.slice(-160) : [];
  state.auditIdCounter = clampNonNegativeInt(state.auditIdCounter);
  state.externalHoldPoolTicketed = clampNonNegativeInt(state.externalHoldPoolTicketed);
  state.externalHoldPoolUnticketed = clampNonNegativeInt(state.externalHoldPoolUnticketed);
  state.safelyExited = clampNonNegativeInt(state.safelyExited);
  state.totalAttendance = state.zones.reduce((s, z) => s + z.pax, 0);
  // Sync totalDispatched on legacy/custom initial states so mass balance starts exact!
  const currentTotal =
    state.externalHoldPoolTicketed +
    state.externalHoldPoolUnticketed +
    state.zoneEx.reduce((s, z) => s + z.pax, 0) +
    state.gates.reduce((s, g) => s + g.queue, 0) +
    state.inTransitReroutes.reduce((s, b) => s + clampNonNegativeInt(b.pax), 0) +
    state.totalAttendance +
    state.safelyExited;
  state.totalDispatched = currentTotal;
  state.tickCount = clampNonNegativeInt(state.tickCount);
  state.scenario = Object.values(SCENARIOS).includes(state.scenario) ? state.scenario : SCENARIOS.NORMAL_INGRESS;
  state.alerts = Array.isArray(state.alerts) ? state.alerts.map(sanitizeAlert).filter(Boolean) : [];
  const maxExistingId = state.alerts.reduce((max, a) => (Number.isFinite(Number(a?.id)) && Number(a.id) > max ? Number(a.id) : max), 0);
  state.alertIdCounter = Math.max(clampNonNegativeInt(state.alertIdCounter), maxExistingId);
  state.history = Array.isArray(state.history) ? state.history.slice(-MAX_HISTORY_POINTS) : [createHistoryPoint(state)];
  return state;
}

/**
 * Construct a strictly conserving T = 00:00 Standby simulation state for ANY of the
 * 260 real Indian stadiums, honoring ticketed capacity cap & separate unticketed outer estimate.
 */
export function buildEventSimulationState({
  stadium,
  eventRecord = null,
  ticketSplit = { general: 62, vipPavilion: 18, studentConcession: 14, accreditedStaff: 6 },
  ticketsSold = null,
  unticketedOuterEstimate = null,
  gatesOpen = null,
  gatesTotal = null,
  gateStates = null,
  outerEstimates = null,
  operationalMode = 'what_if_sim',
  scenario = null,
} = {}) {
  const isAnchor = Boolean(stadium?.profile_engine_key);
  const profileKey = stadium?.profile_engine_key || STADIUM_PROFILE_IDS.UPPAL;
  const baseProfile = getStadiumProfile(profileKey);
  const seatCap = Math.max(500, Number(stadium?.seating_capacity) || baseProfile.designCapacity);
  const safeCap = Math.max(400, Number(stadium?.safe_operational_capacity) || Math.round(seatCap * 0.85));
  const scale = isAnchor ? 1.0 : seatCap / 40000;
  const hasExplicitGates = Array.isArray(gateStates) && gateStates.length === 5;
  const hasExplicitOuter = Array.isArray(outerEstimates) && outerEstimates.length > 0;

  // Hard rule: Ticketed allocation NEVER exceeds seating capacity!
  const rawDemand = Math.max(0, Math.round(ticketsSold ?? eventRecord?.reported_attendance ?? Math.round(safeCap * 0.88)));
  const ticketedCap = Math.min(seatCap, rawDemand);
  const autoUnticketed =
    unticketedOuterEstimate !== null
      ? Math.max(0, Math.round(unticketedOuterEstimate))
      : eventRecord?.ticket_allocation_type === 'Free_Unreserved_Pass' && rawDemand > seatCap
        ? rawDemand - seatCap
        : 0;

  const totalMapped = hasExplicitGates
    ? gateStates.length
    : Math.max(1, Number(gatesTotal || stadium?.mapped_gates_total || 5));
  const openCount = hasExplicitGates
    ? gateStates.filter(g => g.status === 'Open' && Math.max(0, Math.floor(Number(g.lanes) || 0)) > 0).length
    : Math.max(0, Math.min(totalMapped, Number(gatesOpen ?? eventRecord?.gates_open_vs_total?.open ?? totalMapped)));
  const numSimOpen = hasExplicitGates
    ? openCount
    : Math.max(0, Math.min(5, Math.round((openCount / totalMapped) * 5)));

  const genShare = (Number(ticketSplit?.general) || 60) / 100;
  const vipShare = (Number(ticketSplit?.vipPavilion) || 18) / 100;
  const stuShare = (Number(ticketSplit?.studentConcession) || 14) / 100;
  const isZeroPen = stadium?.outer_holding_pen === 'zero_urban_footpath';
  const bufFactor = isZeroPen ? 0.55 : stadium?.outer_holding_pen === 'large_plaza' ? 1.45 : 1.0;

  const state = buildInitialStateForProfile(profileKey);
  state.scenario = scenario || (eventRecord ? SCENARIOS.BACKTEST_REPLAY : SCENARIOS.PRE_MATCH_SURGE);
  state.operationalMode = operationalMode;
  state.tickCount = 0;
  state.ticketedTotal = ticketedCap;
  state.unticketedOuterEstimate = autoUnticketed;
  state.backTestActive = Boolean(eventRecord);
  state.backTestLeadTimeMin = eventRecord ? 12.5 : null;
  state.selectedEvent = eventRecord ? { ...eventRecord } : null;
  state.ticketSplit = { ...ticketSplit };
  state.plannedGatesOpen = openCount;
  state.plannedGatesTotal = totalMapped;

  // Bind REAL stadium metadata honestly (never Uppal fallback on other stadiums!)
  state.stadiumMeta = {
    stadium_id: stadium?.stadium_id || 'in-ts-uppal-rgics',
    name: stadium?.name || baseProfile.name,
    city: stadium?.city || baseProfile.city,
    state: stadium?.state || '',
    osm_id: stadium?.osm_id || null,
    polygon_area_m2: stadium?.polygon_area_m2 || null,
    seating_capacity: seatCap,
    safe_operational_capacity: safeCap,
    mapped_gates_total: stadium?.mapped_gates_total ?? null,
    outer_holding_pen: stadium?.outer_holding_pen || 'unknown_unmapped',
    transit_note: stadium?.transit_proximity?.nearest_station || 'Unmapped (regional ground)',
    transit_distance_m: stadium?.transit_proximity?.distance_m ?? null,
    peak_headway_min: isAnchor ? baseProfile.transitSource.peakHeadwayMin : 6.0,
    isExactOsmTopology: isAnchor,
    topologyLabel: isAnchor ? 'Exact OSM Gate Layout' : 'Capacity-Scaled Layout (OSM Gates Unmapped)',
  };

  // Wired scannedTotal carry-over from Gate Operations (capped at ticketedCap!)
  const explicitScannedTotal = hasExplicitGates
    ? Math.min(ticketedCap, gateStates.reduce((s, g) => s + Math.max(0, Math.round(Number(g.scannedTotal) || 0)), 0))
    : null;
  const initInsideTarget = explicitScannedTotal !== null ? explicitScannedTotal : Math.round(ticketedCap * 0.72);
  const initOuterTicketedPool = Math.max(0, ticketedCap - initInsideTarget);

  // Ring 1 Zone Ex — linear area scaling proportional to venue capacity (clamped sensible floor!)
  const zxAreas = state.zoneEx.map(zx => (isAnchor ? zx.area : Math.max(140, Math.round(zx.area * scale * bufFactor))));

  state.zoneEx = state.zoneEx.map((zx, idx) => {
    const area = zxAreas[idx];
    const maxP = getMaxPhysicalPax(area);
    const shortLabel = isAnchor
      ? zx.shortLabel
      : idx === 0
        ? 'Primary Transit / Road'
        : idx === 1
          ? 'Bus / Main Drop Zone'
          : 'Parking Walkway';
    const matchingOuter = hasExplicitOuter ? outerEstimates.find(o => o.id === zx.id) : null;
    const estTotal = matchingOuter ? Math.max(0, roundTo50(matchingOuter.estimate)) : null;

    let wantT;
    let wantU;
    if (estTotal !== null) {
      // Honor police ±50 outer estimate: allocate unticketed proportionally, rest ticketed (capped by available pools)
      const outerSumAll = Math.max(1, outerEstimates.reduce((s, o) => s + Math.max(0, roundTo50(o.estimate)), 0));
      wantU = Math.min(autoUnticketed, Math.round(autoUnticketed * (estTotal / outerSumAll)));
      wantT = Math.max(0, Math.min(initOuterTicketedPool, estTotal - wantU));
    } else {
      wantT = Math.round(initOuterTicketedPool * (idx === 0 ? 0.14 : idx === 1 ? 0.09 : 0.06));
      wantU = Math.round(autoUnticketed * (idx === 0 ? 0.06 : idx === 1 ? 0.03 : 0.02));
    }

    const tPax = Math.min(Math.floor(maxP * 0.65), wantT);
    const uPax = Math.min(Math.floor(maxP * 0.30), wantU);
    return {
      ...zx,
      name: isAnchor ? zx.name : shortLabel,
      shortLabel,
      area,
      capacity: maxP,
      maxPhysicalPax: maxP,
      widthM: Math.max(2.2, Math.round(zx.widthM * Math.sqrt(scale) * 10) / 10),
      baseArrival: Math.max(12, Math.round(zx.baseArrival * scale)),
      pax: tPax + uPax,
      ticketedPax: tPax,
      unticketedPax: uPax,
      counterFlowIdx: eventRecord?.record_type === 'crowd_incident' ? 0.42 : 0.12,
    };
  });

  // Ring 2 Gates — EXACT carry-over when gateStates provided!
  const gateShares = [
    Math.max(0.18, genShare * 0.46),
    Math.max(0.16, genShare * 0.38),
    Math.max(0.12, stuShare * 0.8 + genShare * 0.1),
    Math.max(0.08, vipShare * 0.65),
    Math.max(0.06, vipShare * 0.35),
  ];
  const shareSum = gateShares.reduce((a, b) => a + b, 0);
  const normShares = gateShares.map(x => Number((x / shareSum).toFixed(3)));

  const assignedZxT = state.zoneEx.reduce((s, z) => s + z.ticketedPax, 0);
  const assignedZxU = state.zoneEx.reduce((s, z) => s + z.unticketedPax, 0);
  let remGateT = Math.max(0, initOuterTicketedPool - assignedZxT);
  let remGateU = Math.max(0, autoUnticketed - assignedZxU);

  state.gates = state.gates.map((g, idx) => {
    const exp = hasExplicitGates ? gateStates[idx] : null;
    const isOpen = exp ? exp.status === 'Open' : idx < numSimOpen;
    const expLanes = exp ? Math.min(MAX_LANES_PER_GATE, Math.max(0, Math.floor(Number(exp.lanes) || 0))) : null;
    const lanes = expLanes !== null
      ? expLanes
      : (isOpen ? Math.max(3, Math.round(g.lanes * Math.max(0.65, Math.sqrt(scale)))) : 0);
    const label = exp?.name || (isAnchor ? g.name : idx >= 3 ? `Gate ${idx + 1} (VIP / Pavilion)` : idx === 2 ? 'Gate 3 (Student / Gen)' : `Gate ${idx + 1} (General)`);
    const tierAccess = exp?.tier || (idx >= 3 ? 'VIP / Pavilion' : idx === 2 ? 'Student / General' : 'General');
    const bufArea = isAnchor ? Math.max(200, g.bufferArea) : Math.max(120, Math.round(g.bufferArea * scale * bufFactor));
    const maxP = getMaxPhysicalPax(bufArea);
    const tq = Math.min(Math.floor(maxP * 0.45), Math.round(remGateT * normShares[idx] * 0.35));
    const uq = Math.min(Math.floor(maxP * 0.25), Math.round(remGateU * normShares[idx] * 0.15));
    remGateT -= tq;
    remGateU -= uq;
    const s = {
      ...g,
      name: label,
      tierAccess,
      scannedTotalInit: exp ? Math.max(0, Math.round(Number(exp.scannedTotal) || 0)) : 0,
      arrivalShare: normShares[idx],
      bufferArea: bufArea,
      maxPhysicalPax: maxP,
      capacity: maxP,
      lanes,
      status: isOpen ? 'Open' : 'Closed',
      queue: tq + uq,
      ticketedQueue: tq,
      unticketedQueue: uq,
      qrDegraded: Boolean(eventRecord?.record_type === 'crowd_incident' && idx === 0 && eventRecord?.stadium_id === 'in-ka-chinnaswamy'),
    };
    s.throughput = getGateThroughput(s);
    return s;
  });

  // Ring 3 Inner Zones — LINEAR area scaling matching capacity scaling (fixes 7.3× small-ground dilution!)
  const isPostOrEvac = state.scenario === SCENARIOS.POST_MATCH_EGRESS || state.scenario === SCENARIOS.EMERGENCY_EVACUATION;
  const dist = [
    { id: 'north-concourse', f: isPostOrEvac ? 0.16 : 0.12 },
    { id: 'south-concourse', f: 0.09 },
    { id: 'east-concourse', f: 0.08 },
    { id: 'west-concourse', f: 0.06 },
    { id: 'lower-bowl', f: 0.38 },
    { id: 'upper-deck', f: 0.27 },
  ];
  let remInside = isPostOrEvac ? ticketedCap : initInsideTarget;
  state.zones = state.zones.map((z, idx) => {
    const area = isAnchor ? z.area : Math.max(120, Math.round(z.area * scale));
    const maxP = getMaxPhysicalPax(area);
    const cap = isAnchor ? Math.min(maxP, z.capacity) : Math.min(maxP, Math.max(180, Math.round(z.capacity * scale)));
    const dItem = dist.find(x => x.id === z.id);
    const want = idx === state.zones.length - 1 ? remInside : Math.round((isPostOrEvac ? ticketedCap : initInsideTarget) * (dItem?.f || 0.1));
    const placed = Math.min(maxP, Math.max(0, Math.min(remInside, want)));
    remInside -= placed;
    return {
      ...z,
      area,
      capacity: cap,
      maxPhysicalPax: maxP,
      corridorWidthM: Math.max(2.0, Math.round((z.corridorWidthM || 5) * Math.sqrt(scale) * 10) / 10),
      stairWidthM: Math.max(1.8, Math.round((z.stairWidthM || 4) * Math.sqrt(scale) * 10) / 10),
      pax: placed,
      counterFlowIdx: eventRecord?.record_type === 'crowd_incident' && z.id === 'north-concourse' ? 0.55 : 0.05,
    };
  });

  // Any leftover ticketed or unticketed people sit strictly inside the conserved ExternalHoldPool!
  state.externalHoldPoolTicketed = isPostOrEvac ? 0 : Math.max(0, remGateT + remInside);
  state.externalHoldPoolUnticketed = Math.max(0, remGateU);
  state.safelyExited = 0;
  state.totalAttendance = state.zones.reduce((s, z) => s + z.pax, 0);
  state.totalDispatched =
    state.externalHoldPoolTicketed +
    state.externalHoldPoolUnticketed +
    state.zoneEx.reduce((s, z) => s + z.pax, 0) +
    state.gates.reduce((s, g) => s + g.queue, 0) +
    state.totalAttendance;

  if (eventRecord?.record_type === 'crowd_incident') {
    state.anomalies.double_train_pulse = { id: 'double_train_pulse', active: true, triggeredAtTick: 0, remainingPulseTicks: 6 };
    if (eventRecord.stadium_id === 'in-ka-chinnaswamy') {
      state.anomalies.qr_breakdown = { id: 'qr_breakdown', active: true, triggeredAtTick: 0, remainingPulseTicks: 0 };
      state.anomalies.counter_flow_push = { id: 'counter_flow_push', active: true, triggeredAtTick: 0, remainingPulseTicks: 0 };
    }
  }

  const avgIn = state.zones.reduce((s, z) => s + getZoneDensity(z), 0) / Math.max(1, state.zones.length);
  state.zones.forEach(z => evaluateZonePhysics(z, { neighborDensity: avgIn, oneWayLoopActive: false }));
  state.zoneEx.forEach(zx => evaluateZonePhysics(zx, { neighborDensity: getZoneDensity(state.zones[0]), oneWayLoopActive: false }));
  state.history = [createHistoryPoint(state)];
  return state;
}

export function buildScenarioPreset(scenario, profileId = STADIUM_PROFILE_IDS.UPPAL) {
  const p = getStadiumProfile(profileId);
  return buildEventSimulationState({
    stadium: {
      stadium_id: profileId === 'chinnaswamy' ? 'in-ka-chinnaswamy' : 'in-ts-uppal-rgics',
      name: p.name,
      city: p.city,
      state: profileId === 'chinnaswamy' ? 'Karnataka' : 'Telangana',
      osm_id: p.osmWayId,
      polygon_area_m2: p.polygonAreaM2,
      seating_capacity: p.designCapacity,
      safe_operational_capacity: p.safeMatchdayCapacity,
      mapped_gates_total: profileId === 'chinnaswamy' ? 21 : 9,
      outer_holding_pen: profileId === 'chinnaswamy' ? 'zero_urban_footpath' : 'moderate_buffer',
      transit_proximity: { nearest_station: p.transitSource.primaryStation, distance_m: p.transitSource.primaryDistanceM },
      profile_engine_key: profileId,
    },
    ticketsSold: Math.round(p.safeMatchdayCapacity * (scenario === SCENARIOS.NORMAL_INGRESS ? 0.65 : 0.94)),
    unticketedOuterEstimate: scenario === SCENARIOS.BACKTEST_REPLAY ? Math.round(p.designCapacity * 0.25) : 0,
    operationalMode: scenario === SCENARIOS.BACKTEST_REPLAY ? 'historical_replay' : 'what_if_sim',
    scenario,
  });
}

export class CrowdSimulation {
  constructor(state = INITIAL_STATE, options = {}) {
    this.nowFn = typeof options.nowFn === 'function' ? options.nowFn : () => new Date().toISOString();
    this.state = sanitizeState(state);
    // Do NOT emit premature queue-wait alarms at T+00:00 before the scenario starts!
    if (options.checkInitialThresholds === true || this.state.tickCount > 0) {
      this.checkThresholds();
    }
  }

  logAudit(category, summary, detail = '') {
    this.state.auditIdCounter = clampNonNegativeInt(this.state.auditIdCounter) + 1;
    this.state.auditLog.push({
      id: this.state.auditIdCounter,
      timestamp: this.nowFn(),
      tick: this.state.tickCount,
      profileId: this.state.stadiumMeta?.stadium_id || this.state.profileId,
      category,
      summary,
      detail,
    });
    if (this.state.auditLog.length > 160) this.state.auditLog = this.state.auditLog.slice(-160);
  }

  setProfile(profileId) {
    if (!STADIUM_PROFILES[profileId]) return false;
    const preset = buildScenarioPreset(this.state.scenario, profileId);
    preset.auditLog = cloneState(this.state.auditLog);
    preset.auditIdCounter = this.state.auditIdCounter;
    this.state = sanitizeState(preset);
    this.logAudit('PROFILE', `Switched stadium to ${getStadiumProfile(profileId).name}`);
    this.checkThresholds();
    return true;
  }

  setScenario(scenario) {
    if (!Object.values(SCENARIOS).includes(scenario)) return false;
    this.state.scenario = scenario;
    this.logAudit('SCENARIO', `Scenario phase set to ${scenario}`);
    return true;
  }

  loadPreset(scenario, preserveAlertHistory = true) {
    if (!Object.values(SCENARIOS).includes(scenario)) return false;
    const preset = buildScenarioPreset(scenario, this.state.profileId);
    if (preserveAlertHistory) {
      preset.alerts = cloneState(this.state.alerts).map(a => ({ ...a, resolved: true, resolvedAt: a.resolvedAt || this.nowFn() }));
      preset.alertIdCounter = this.state.alertIdCounter;
      preset.auditLog = cloneState(this.state.auditLog);
      preset.auditIdCounter = this.state.auditIdCounter;
    }
    this.state = sanitizeState(preset);
    this.logAudit('SCENARIO', `Loaded scenario: ${scenario}`);
    this.checkThresholds();
    return true;
  }

  /**
   * Queue a gate change with uniform 2.0-min steward lag (or force immediate override).
   */
  queueGateUpdate(gateId, updates, { forceImmediate = false, reason = '' } = {}) {
    const gate = this.state.gates.find(g => g.id === gateId);
    if (!gate || !updates || typeof updates !== 'object') return false;
    if (forceImmediate) {
      return this.updateGate(gateId, updates, reason || 'Manual immediate override');
    }
    this.state.pendingGateOps.push({
      executeAtTick: this.state.tickCount + STEWARD_GATE_LAG_TICKS,
      gateId,
      updates: { ...updates },
      reason: reason || `Steward update on ${gate.name}`,
    });
    this.logAudit('GATE_QUEUED', `Ordered on ${gate.name} (2.0 min steward lag)`, reason || JSON.stringify(updates));
    return true;
  }

  updateGate(id, updates, note = '') {
    const gate = this.state.gates.find(g => g.id === id);
    if (!gate || !updates || typeof updates !== 'object') return false;
    const maxL = gate.maxLanes || MAX_LANES_PER_GATE;
    if ('lanes' in updates) gate.lanes = Math.min(maxL, clampNonNegativeInt(updates.lanes));
    if ('status' in updates && (updates.status === 'Open' || updates.status === 'Closed')) gate.status = updates.status;
    if ('tierAccess' in updates && typeof updates.tierAccess === 'string') gate.tierAccess = updates.tierAccess;
    if ('qrDegraded' in updates) gate.qrDegraded = Boolean(updates.qrDegraded);
    gate.throughput = getGateThroughput(gate);
    this.logAudit('GATE', `Updated ${gate.name}`, note || `Status=${gate.status}, Lanes=${gate.lanes}/${maxL}, Tier=${gate.tierAccess}`);
    this.checkThresholds();
    return true;
  }

  openReliefTurnstiles(gateId, count = RELIEF_TURNSTILE_LANES, { forceImmediate = false } = {}) {
    const gate = this.state.gates.find(g => g.id === gateId);
    if (!gate) return 0;
    const add = clampNonNegativeInt(count);
    const maxL = gate.maxLanes || MAX_LANES_PER_GATE;
    const targetLanes = Math.min(maxL, clampNonNegativeInt(gate.lanes) + add);
    if (!forceImmediate) {
      this.queueGateUpdate(gateId, { lanes: targetLanes, status: 'Open', qrDegraded: false }, { reason: `Open +${add} relief lanes` });
      return targetLanes - gate.lanes;
    }
    const opened = targetLanes - gate.lanes;
    gate.lanes = targetLanes;
    gate.status = 'Open';
    gate.qrDegraded = false;
    gate.reliefLanesAdded = clampNonNegativeInt(gate.reliefLanesAdded) + opened;
    gate.throughput = getGateThroughput(gate);
    this.logAudit('GATE', `Opened +${opened} relief turnstiles at ${gate.name}`, `Now ${gate.lanes}/${maxL} lanes (${gate.throughput} people/min)`);
    this.checkThresholds();
    return opened;
  }

  triggerAnomaly(anomalyId) {
    const def = ANOMALIES.find(a => a.id === anomalyId);
    const slot = this.state.anomalies?.[anomalyId];
    if (!def || !slot) return false;
    slot.active = true;
    slot.triggeredAtTick = this.state.tickCount;
    if (anomalyId === 'qr_breakdown') {
      const ga = this.state.gates.find(g => g.id === 'gate-a');
      if (ga) { ga.qrDegraded = true; ga.throughput = getGateThroughput(ga); }
    } else if (anomalyId === 'fallen_spectator') {
      const nc = this.state.zones.find(z => z.id === 'north-concourse');
      if (nc) nc.obstructionFactor = 0.55;
    } else if (anomalyId === 'counter_flow_push') {
      const nc = this.state.zones.find(z => z.id === 'north-concourse');
      if (nc) nc.counterFlowIdx = 0.78;
    } else if (anomalyId === 'double_train_pulse') {
      slot.remainingPulseTicks = 6;
    }
    this.logAudit('ANOMALY', `Triggered: ${def.label}`, def.description);
    this.checkThresholds();
    return true;
  }

  clearAnomaly(anomalyId) {
    const def = ANOMALIES.find(a => a.id === anomalyId);
    const slot = this.state.anomalies?.[anomalyId];
    if (!def || !slot) return false;
    slot.active = false;
    slot.remainingPulseTicks = 0;
    if (anomalyId === 'qr_breakdown') {
      const ga = this.state.gates.find(g => g.id === 'gate-a');
      if (ga) { ga.qrDegraded = false; ga.throughput = getGateThroughput(ga); }
    } else if (anomalyId === 'fallen_spectator') {
      const nc = this.state.zones.find(z => z.id === 'north-concourse');
      if (nc) nc.obstructionFactor = 1.0;
    } else if (anomalyId === 'counter_flow_push') {
      const nc = this.state.zones.find(z => z.id === 'north-concourse');
      if (nc) nc.counterFlowIdx = 0.08;
    }
    this.logAudit('ANOMALY', `Cleared: ${def.label}`);
    return true;
  }

  toggleTactic(tacticId) {
    const def = TACTICAL_LEVERS.find(l => l.id === tacticId);
    const slot = this.state.tactics?.[tacticId];
    if (!def || !slot) return false;
    if (slot.status === 'idle') {
      slot.status = 'deploying';
      slot.remainingLagTicks = def.deployLagTicks;
      slot.activatedAtTick = this.state.tickCount;
      this.logAudit('TACTIC', `Ordered: ${def.label}`, `Setup lag: ${(def.deployLagTicks * TICK_MINUTES).toFixed(1)} min`);
      return true;
    }
    slot.status = 'idle';
    slot.remainingLagTicks = 0;
    slot.completedAtTick = null;
    this.logAudit('TACTIC', `Stood down: ${def.label}`);
    return true;
  }

  _onTacticDeployed(tacticId) {
    const def = TACTICAL_LEVERS.find(l => l.id === tacticId);
    this.logAudit('TACTIC', `ACTIVE: ${def?.label || tacticId}`, 'Crew in position');
    if (tacticId === 'one_way_loop') {
      this.state.zones.forEach(z => { z.counterFlowIdx = 0.02; });
      if (this.state.anomalies?.counter_flow_push) this.state.anomalies.counter_flow_push.active = false;
    } else if (tacticId === 'vip_manual_qr_bypass') {
      // Physically TRANSFER idle VIP lanes from Gate D/E to Gate A/B (conserves total turnstiles!)
      const minKeepVip = 2;
      const donors = ['gate-d', 'gate-e']
        .map(id => this.state.gates.find(x => x.id === id))
        .filter(Boolean);
      const targets = [
        { gate: this.state.gates.find(x => x.id === 'gate-a'), want: 3 },
        { gate: this.state.gates.find(x => x.id === 'gate-b'), want: 2 },
      ].filter(t => t.gate);

      let totalMoved = 0;
      targets.forEach(({ gate: dst, want }) => {
        const room = Math.max(0, (dst.maxLanes || MAX_LANES_PER_GATE) - dst.lanes);
        let need = Math.min(want, room);
        donors.forEach(src => {
          if (need <= 0) return;
          const spare = Math.max(0, src.lanes - minKeepVip);
          const mv = Math.min(need, spare);
          if (mv > 0) {
            src.lanes -= mv;
            src.throughput = getGateThroughput(src);
            dst.lanes += mv;
            need -= mv;
            totalMoved += mv;
          }
        });
        dst.qrDegraded = false;
        dst.status = 'Open';
        dst.tierAccess = 'General Overflow';
        dst.throughput = getGateThroughput(dst);
      });
      if (this.state.anomalies?.qr_breakdown) this.state.anomalies.qr_breakdown.active = false;
      this.logAudit('GATE', `Transferred ${totalMoved} VIP lane(s) from Gate D/E to Gate A/B & cleared QR fault`, 'Total turnstiles conserved');
    } else if (tacticId === 'ramt_preposition') {
      const nc = this.state.zones.find(z => z.id === 'north-concourse');
      if (nc) nc.obstructionFactor = 1.0;
      if (this.state.anomalies?.fallen_spectator) this.state.anomalies.fallen_spectator.active = false;
    } else if (tacticId === 'invacuation_lockdown') {
      this.state.gates.forEach(g => { g.status = 'Closed'; g.throughput = 0; });
    }
  }

  divertFlow(fromZoneId, toZoneId, requestedAmount) {
    if (!fromZoneId || !toZoneId || fromZoneId === toZoneId) return 0;
    const fromZone = this.state.zones.find(z => z.id === fromZoneId);
    const toZone = this.state.zones.find(z => z.id === toZoneId);
    if (!fromZone || !toZone || fromZone.pax <= 0) return 0;
    const freeSlots = Math.max(0, toZone.maxPhysicalPax - toZone.pax);
    const amount = requestedAmount === undefined ? Math.max(1, Math.floor(fromZone.pax * 0.25)) : clampNonNegativeInt(requestedAmount);
    const moved = Math.min(fromZone.pax, amount, freeSlots);
    if (moved <= 0) return 0;
    fromZone.pax -= moved;
    fromZone.outflow += Math.round(moved / TICK_MINUTES);
    toZone.pax += moved;
    toZone.inflow += Math.round(moved / TICK_MINUTES);
    this.logAudit('ZONE', `Redirected ${moved.toLocaleString()} people`, `${fromZone.name} -> ${toZone.name}`);
    this.checkThresholds();
    return moved;
  }

  triggerLocalEgress(zoneId, rate = 0.5) {
    const zone = this.state.zones.find(z => z.id === zoneId);
    if (!zone || zone.pax <= 0) return 0;
    const evac = Math.min(zone.pax, Math.max(1, Math.floor(zone.pax * Math.min(1, Math.max(0, Number(rate) || 0)))));
    zone.pax -= evac;
    zone.outflow += Math.round(evac / TICK_MINUTES);
    this.state.safelyExited += evac;
    this.state.totalAttendance = Math.max(0, this.state.totalAttendance - evac);
    this.logAudit('EGRESS', `Local egress on ${zone.name}`, `Released ${evac.toLocaleString()} people`);
    this.checkThresholds();
    return evac;
  }

  resolveAlert(id, note = '') {
    const alert = this.state.alerts.find(a => a.id === id);
    if (!alert) return false;
    alert.resolved = true;
    alert.resolvedAt = this.nowFn();
    if (typeof note === 'string' && note.trim()) alert.resolutionNote = note.trim();
    this.logAudit('INCIDENT', `Resolved alert #${id}`, alert.resolutionNote || 'Resolved by operator');
    return true;
  }

  acknowledgeAlert(id) {
    const alert = this.state.alerts.find(a => a.id === id);
    if (!alert) return false;
    alert.acknowledged = true;
    this.logAudit('INCIDENT', `Acknowledged alert #${id}`, alert.message);
    return true;
  }

  dispatchSteward(id) {
    const alert = this.state.alerts.find(a => a.id === id);
    if (!alert) return false;
    alert.acknowledged = true;
    alert.dispatched = true;
    this.logAudit('DISPATCH', `Dispatched steward/RAMT for alert #${id}`, alert.message);
    return true;
  }

  clearResolvedAlerts() {
    this.state.alerts = this.state.alerts.filter(a => !a.resolved);
  }

  reset(preserveAlertHistory = false) {
    const preset = buildScenarioPreset(this.state.scenario, this.state.profileId);
    if (preserveAlertHistory) {
      preset.alerts = cloneState(this.state.alerts).map(a => ({ ...a, resolved: true, resolvedAt: a.resolvedAt || this.nowFn() }));
      preset.alertIdCounter = this.state.alertIdCounter;
      preset.auditLog = cloneState(this.state.auditLog);
      preset.auditIdCounter = this.state.auditIdCounter;
    }
    this.state = sanitizeState(preset);
    this.logAudit('SYSTEM', 'Simulation reset to T+00:00');
  }

  tick() {
    this.state.tickCount++;
    const { scenario, gates, zones, zoneEx, tactics, anomalies } = this.state;

    // 0a. Execute pending lagged gate operations (uniform 2.0-min steward delay!)
    const stillPending = [];
    this.state.pendingGateOps.forEach(op => {
      if (op.executeAtTick <= this.state.tickCount) {
        this.updateGate(op.gateId, op.updates, `${op.reason} (steward lag complete)`);
      } else {
        stillPending.push(op);
      }
    });
    this.state.pendingGateOps = stillPending;

    // 0b. Advance lagged tactical deployments
    Object.values(tactics).forEach(t => {
      if (t.status === 'deploying') {
        t.remainingLagTicks = Math.max(0, (t.remainingLagTicks || 0) - 1);
        if (t.remainingLagTicks === 0) {
          t.status = 'active';
          t.completedAtTick = this.state.tickCount;
          this._onTacticDeployed(t.id);
        }
      }
    });

    const isActive = (id) => tactics[id]?.status === 'active';
    const zigzagOn = isActive('zigzag_metering');
    const rerouteOn = isActive('perimeter_cordon_reroute');
    const oneWayOn = isActive('one_way_loop');
    const phasedHoldOn = isActive('phased_upper_hold');
    const invacOn = isActive('invacuation_lockdown');
    const metroBackpressure = Boolean(anomalies?.metro_backpressure?.active) || scenario === SCENARIOS.POST_MATCH_EGRESS;
    const isPreIngress = scenario === SCENARIOS.NORMAL_INGRESS || scenario === SCENARIOS.PRE_MATCH_SURGE || scenario === SCENARIOS.BACKTEST_REPLAY;

    const zxInTick = new Map(zoneEx.map(z => [z.id, 0]));
    const zxOutTick = new Map(zoneEx.map(z => [z.id, 0]));
    const inTick = new Map(zones.map(z => [z.id, 0]));
    const outTick = new Map(zones.map(z => [z.id, 0]));
    const gateArrTick = new Map(gates.map(g => [g.id, 0]));
    const zoneMap = new Map(zones.map(z => [z.id, z]));
    const metroZone = zoneEx.find(z => z.id === 'zone-ex-metro');

    // Track double-train burst multiplier (scaled proportionally to venue width/capacity!)
    const doubleTrain = anomalies?.double_train_pulse;
    let pulseMult = 1.0;
    if (doubleTrain?.active && doubleTrain.remainingPulseTicks > 0) {
      pulseMult = 2.0;
      doubleTrain.remainingPulseTicks--;
      if (doubleTrain.remainingPulseTicks === 0) doubleTrain.active = false;
    }

    // 1. Move FINITE demand from ExternalHoldPool -> Ring 1 Zone Ex (STRICTLY clamped to 5.5 people/m² free slots!)
    if (isPreIngress && !invacOn) {
      zoneEx.forEach((zx, idx) => {
        const freeSlots = Math.max(0, zx.maxPhysicalPax - zx.pax);
        const capPerMin = getCorridorCapacityPerMin(zx.widthM, zx.isStair, 0.95);
        const mult = idx === 0 ? pulseMult : 1.0;
        const maxWant = Math.min(freeSlots, Math.max(0, Math.floor(capPerMin * TICK_MINUTES * mult * 0.85)));
        if (maxWant <= 0) {
          zx.spillbackFlag = true;
          return;
        }
        // Ticketed fans move first; unticketed outer estimate also fills remaining road space
        const takeT = Math.min(this.state.externalHoldPoolTicketed, Math.ceil(maxWant * 0.65));
        const takeU = Math.min(this.state.externalHoldPoolUnticketed, Math.max(0, maxWant - takeT));
        const extraT = Math.min(this.state.externalHoldPoolTicketed - takeT, Math.max(0, maxWant - takeT - takeU));
        const movedT = takeT + extraT;
        const movedU = takeU;
        if (movedT + movedU > 0) {
          this.state.externalHoldPoolTicketed -= movedT;
          this.state.externalHoldPoolUnticketed -= movedU;
          zx.ticketedPax += movedT;
          zx.unticketedPax += movedU;
          zx.pax = zx.ticketedPax + zx.unticketedPax;
          zxInTick.set(zx.id, movedT + movedU);
        }
        zx.spillbackFlag = getZoneDensity(zx) >= REGULATORY_CAPS.criticalThreshold;
      });
    }

    // 2. Deliver lagged exterior PA reroute walkers (STRICTLY clamped to gate apron 5.5 people/m²!)
    const stillWalking = [];
    this.state.inTransitReroutes.forEach(batch => {
      if (batch.arriveAtTick <= this.state.tickCount) {
        const target = gates.find(g => g.id === batch.targetGateId);
        if (target) {
          const free = Math.max(0, target.maxPhysicalPax - target.queue);
          const admit = Math.min(free, batch.pax);
          if (batch.ticketed) {
            target.ticketedQueue += admit;
          } else {
            target.unticketedQueue += admit;
          }
          target.queue = target.ticketedQueue + target.unticketedQueue;
          gateArrTick.set(target.id, gateArrTick.get(target.id) + admit);
          // Overflow remains walking/waiting safely outside without disappearing!
          const rem = batch.pax - admit;
          if (rem > 0) {
            stillWalking.push({ ...batch, pax: rem, arriveAtTick: this.state.tickCount + 1 });
          }
        }
      } else {
        stillWalking.push(batch);
      }
    });
    this.state.inTransitReroutes = stillWalking;

    // 3. Coupled Transfer: Ring 1 Zone Ex <-> Ring 2 Gate Aprons <-> Ring 3 Concourses <-> Bowls
    if (isPreIngress && !invacOn) {
      // Explicit safety guard: ingress never exits spectators out of the stadium!
      const prevExited = this.state.safelyExited;
      // 3a. Zone Ex -> Gate Aprons (geometry-derived serpentine zig-zag cap = 1.8m chute * 66/m/min!)
      zoneEx.forEach(zx => {
        const effW = zigzagOn && zx.id === 'zone-ex-metro' ? Math.min(zx.widthM, 1.8) : zx.widthM;
        const capPerMin = getCorridorCapacityPerMin(effW, zx.isStair, zx.throughputEta || 0.9);
        let budget = Math.min(zx.pax, Math.floor(capPerMin * TICK_MINUTES));
        let sent = 0;

        gates.forEach(g => {
          if (budget <= 0 || zx.pax <= 0) return;
          const freeApron = Math.max(0, g.maxPhysicalPax - g.queue);
          const want = Math.min(budget, Math.round(capPerMin * TICK_MINUTES * (g.arrivalShare || 0.2)));
          if (want <= 0) return;

          if (rerouteOn && (g.id === 'gate-a' || g.id === 'gate-b')) {
            const quietTarget = g.id === 'gate-a' ? gates.find(x => x.id === 'gate-d') : gates.find(x => x.id === 'gate-e');
            const divertW = Math.min(want, Math.floor(want * 0.45));
            const moveT = Math.min(zx.ticketedPax, divertW);
            const moveU = Math.min(zx.unticketedPax, divertW - moveT);
            if (quietTarget && moveT + moveU > 0) {
              zx.ticketedPax -= moveT;
              zx.unticketedPax -= moveU;
              zx.pax = zx.ticketedPax + zx.unticketedPax;
              if (moveT > 0) this.state.inTransitReroutes.push({ arriveAtTick: this.state.tickCount + 14, targetGateId: quietTarget.id, pax: moveT, ticketed: true });
              if (moveU > 0) this.state.inTransitReroutes.push({ arriveAtTick: this.state.tickCount + 14, targetGateId: quietTarget.id, pax: moveU, ticketed: false });
              budget -= moveT + moveU;
              sent += moveT + moveU;
            }
          }

          const direct = Math.min(budget, freeApron, want);
          const moveT = Math.min(zx.ticketedPax, direct);
          const moveU = Math.min(zx.unticketedPax, direct - moveT);
          if (moveT + moveU > 0) {
            zx.ticketedPax -= moveT;
            zx.unticketedPax -= moveU;
            zx.pax = zx.ticketedPax + zx.unticketedPax;
            g.ticketedQueue += moveT;
            g.unticketedQueue += moveU;
            g.queue = g.ticketedQueue + g.unticketedQueue;
            gateArrTick.set(g.id, gateArrTick.get(g.id) + moveT + moveU);
            budget -= moveT + moveU;
            sent += moveT + moveU;
          }
        });
        zxOutTick.set(zx.id, sent);
      });
      this.state.safelyExited = prevExited;

      // 3b. Ring 2 Gates -> Ring 3 Concourses (ONLY ticketed holders pass turnstiles! Hard cap 5.5/m² & ticketedTotal!)
      let insideNow = zones.reduce((s, z) => s + z.pax, 0);
      gates.forEach(gate => {
        gate.throughput = getGateThroughput(gate);
        const targetZoneId = gate.targetZone || GATE_TARGET_ZONE[gate.id] || 'north-concourse';
        const targetZone = zoneMap.get(targetZoneId);
        const freeZone = targetZone ? Math.max(0, targetZone.maxPhysicalPax - targetZone.pax) : 0;
        const capRemaining = Math.max(0, (this.state.ticketedTotal || 0) - insideNow);
        const blockedByDensity = !targetZone || getZoneDensity(targetZone) >= REGULATORY_CAPS.crushHardLimit || freeZone <= 0;
        gate.spillbackBlocked = Boolean(blockedByDensity || (capRemaining <= 0 && gate.ticketedQueue > 0));

        const maxServe = gate.spillbackBlocked ? 0 : Math.floor(gate.throughput * TICK_MINUTES);
        const served = Math.min(gate.ticketedQueue, maxServe, freeZone, capRemaining);
        gate.servedLastTick = served;
        if (served > 0 && targetZone) {
          gate.ticketedQueue -= served;
          gate.queue = gate.ticketedQueue + gate.unticketedQueue;
          targetZone.pax += served;
          insideNow += served;
          inTick.set(targetZone.id, inTick.get(targetZone.id) + served);
        }
        gate.arrivalRate = Math.round((gateArrTick.get(gate.id) || 0) / TICK_MINUTES); // STRICT people/min!
      });

      // 3c. Concourses -> Bowls (strictly clamped to bowl 5.5 people/m²; clears last stragglers!)
      const targetBowlId = this.state.tickCount % 2 === 0 ? 'lower-bowl' : 'upper-deck';
      const targetBowl = zoneMap.get(targetBowlId);
      zones.forEach(z => {
        if (!z.id.includes('concourse') || !targetBowl || z.pax <= 0) return;
        const effW = (z.stairWidthM || 4.0) * (z.obstructionFactor ?? 1.0);
        const capTick = Math.max(1, Math.floor(getCorridorCapacityPerMin(effW, true, z.throughputEta || 0.9) * TICK_MINUTES));
        const freeBowl = Math.max(0, targetBowl.maxPhysicalPax - targetBowl.pax);
        const move = Math.min(z.pax, capTick, freeBowl, Math.max(1, Math.floor(z.pax * 0.04)));
        if (move > 0) {
          z.pax -= move;
          targetBowl.pax += move;
          outTick.set(z.id, outTick.get(z.id) + move);
          inTick.set(targetBowl.id, inTick.get(targetBowl.id) + move);
        }
      });
    } else if (scenario === SCENARIOS.HALFTIME_RUSH) {
      gates.forEach(g => { g.arrivalRate = 0; g.servedLastTick = 0; g.throughput = getGateThroughput(g); });
      const concTargets = ['north-concourse', 'south-concourse'];
      ['lower-bowl', 'upper-deck'].forEach(bid => {
        const b = zoneMap.get(bid);
        if (!b || b.pax <= 0) return;
        const rate = bid === 'upper-deck' && phasedHoldOn ? 0.008 : 0.018;
        const cap = Math.floor(getCorridorCapacityPerMin(b.stairWidthM || 6.0, true, b.throughputEta || 0.9) * TICK_MINUTES);
        let want = Math.min(b.pax, cap, Math.floor(b.pax * rate));
        concTargets.forEach(cid => {
          const c = zoneMap.get(cid);
          if (!c || want <= 0) return;
          const free = Math.max(0, c.maxPhysicalPax - c.pax);
          const mv = Math.min(free, Math.ceil(want / 2));
          if (mv > 0) {
            b.pax -= mv;
            c.pax += mv;
            outTick.set(b.id, outTick.get(b.id) + mv);
            inTick.set(c.id, inTick.get(c.id) + mv);
            want -= mv;
          }
        });
      });
    } else if (scenario === SCENARIOS.POST_MATCH_EGRESS || scenario === SCENARIOS.EMERGENCY_EVACUATION) {
      const isEvac = scenario === SCENARIOS.EMERGENCY_EVACUATION;
      gates.forEach(g => { g.arrivalRate = 0; g.servedLastTick = 0; g.throughput = getGateThroughput(g); });

      // 3a. Zone Ex drains OUT to SafelyExited (restricted if Metro back-pressure active!)
      zoneEx.forEach(zx => {
        const isMetro = zx.id === 'zone-ex-metro';
        const capPerMin = getCorridorCapacityPerMin(zx.widthM, zx.isStair, zx.throughputEta || 0.85);
        const effMult = isMetro && metroBackpressure ? 0.35 : 0.9;
        const drain = Math.min(zx.pax, Math.floor(capPerMin * TICK_MINUTES * effMult));
        if (drain > 0) {
          const dT = Math.min(zx.ticketedPax, drain);
          const dU = drain - dT;
          zx.ticketedPax -= dT;
          zx.unticketedPax -= dU;
          zx.pax = zx.ticketedPax + zx.unticketedPax;
          this.state.safelyExited += drain;
          zxOutTick.set(zx.id, drain);
        }
        zx.spillbackFlag = isMetro && metroBackpressure && getZoneDensity(zx) >= 2.8;
      });

      // 3b. Concourses -> Zone Ex (strictly clamped to Zone Ex 5.5 people/m² free slots!)
      zones.forEach(z => {
        if (!z.id.includes('concourse') || z.pax <= 0) return;
        const effW = (z.corridorWidthM || 5.0) * (z.obstructionFactor ?? 1.0);
        const capTick = Math.floor(getCorridorCapacityPerMin(effW, false, z.throughputEta || 0.85) * TICK_MINUTES);
        const rate = isEvac ? 0.09 : 0.055;
        let want = Math.min(z.pax, capTick, Math.max(1, Math.floor(z.pax * rate)));
        const targetEx = z.id === 'north-concourse' ? zoneEx[0] : z.id === 'east-concourse' ? zoneEx[1] : zoneEx[2] || zoneEx[0];
        if (targetEx) {
          const free = Math.max(0, targetEx.maxPhysicalPax - targetEx.pax);
          const mv = Math.min(want, free);
          z.spillbackFlag = mv < want && getZoneDensity(targetEx) >= 3.2;
          if (mv > 0) {
            z.pax -= mv;
            targetEx.ticketedPax += mv;
            targetEx.pax = targetEx.ticketedPax + targetEx.unticketedPax;
            outTick.set(z.id, outTick.get(z.id) + mv);
            zxInTick.set(targetEx.id, zxInTick.get(targetEx.id) + mv);
          }
        }
      });

      // 3c. Bowls -> Concourses (strictly clamped to concourse 5.5 people/m²!)
      ['lower-bowl', 'upper-deck'].forEach(bid => {
        const b = zoneMap.get(bid);
        if (!b || b.pax <= 0) return;
        const rate = isEvac ? 0.06 : bid === 'upper-deck' && phasedHoldOn ? 0.016 : 0.036;
        const cap = Math.floor(getCorridorCapacityPerMin(b.stairWidthM || 6.0, true, b.throughputEta || 0.9) * TICK_MINUTES);
        let budget = Math.min(b.pax, cap, Math.max(1, Math.floor(b.pax * rate)));
        ['north-concourse', 'south-concourse'].forEach(cid => {
          const c = zoneMap.get(cid);
          if (!c || budget <= 0) return;
          const free = Math.max(0, c.maxPhysicalPax - c.pax);
          const mv = Math.min(free, Math.ceil(budget / 2));
          if (mv > 0) {
            b.pax -= mv;
            c.pax += mv;
            outTick.set(b.id, outTick.get(b.id) + mv);
            inTick.set(c.id, inTick.get(c.id) + mv);
            budget -= mv;
          }
        });
      });
    }

    // 4. Write STRICT people/min telemetry across every ring!
    zones.forEach(z => {
      z.inflow = Math.round((inTick.get(z.id) || 0) / TICK_MINUTES);
      z.outflow = Math.round((outTick.get(z.id) || 0) / TICK_MINUTES);
      z.netFlow = z.inflow - z.outflow;
    });
    zoneEx.forEach(zx => {
      zx.inflow = Math.round((zxInTick.get(zx.id) || 0) / TICK_MINUTES);
      zx.outflow = Math.round((zxOutTick.get(zx.id) || 0) / TICK_MINUTES);
      zx.netFlow = zx.inflow - zx.outflow;
      if (scenario === SCENARIOS.POST_MATCH_EGRESS && zx.id === 'zone-ex-metro' && zx.inflow > 0 && zx.outflow > 0) {
        zx.counterFlowIdx = Math.min(0.65, 0.15 + Math.min(zx.inflow, zx.outflow) / Math.max(1, zx.inflow + zx.outflow));
      }
    });
    this.state.totalAttendance = zones.reduce((s, z) => s + z.pax, 0);

    // 5. Re-evaluate stream-decomposed crowd physics
    const avgInnerDensity = zones.reduce((s, z) => s + getZoneDensity(z), 0) / Math.max(1, zones.length);
    zones.forEach(z => {
      if (anomalies?.counter_flow_push?.active && z.id === 'north-concourse' && !oneWayOn) {
        z.counterFlowIdx = Math.max(z.counterFlowIdx || 0, 0.78);
      }
      evaluateZonePhysics(z, { neighborDensity: avgInnerDensity, oneWayLoopActive: oneWayOn });
    });
    const northDensity = getZoneDensity(zoneMap.get('north-concourse'));
    zoneEx.forEach(zx => evaluateZonePhysics(zx, { neighborDensity: northDensity, oneWayLoopActive: false }));

    // 6. History & plain-English alerts
    this.state.history.push(createHistoryPoint(this.state));
    if (this.state.history.length > MAX_HISTORY_POINTS) this.state.history = this.state.history.slice(-MAX_HISTORY_POINTS);
    this.checkThresholds();
    return this.getSnapshot();
  }

  checkThresholds() {
    const { zones, gates, zoneEx } = this.state;
    const untickOutside =
      clampNonNegativeInt(this.state.externalHoldPoolUnticketed) +
      zoneEx.reduce((s, z) => s + clampNonNegativeInt(z.unticketedPax), 0) +
      gates.reduce((s, g) => s + clampNonNegativeInt(g.unticketedQueue), 0);

    if (untickOutside >= 250) {
      this.upsertAlert(
        'unticketed:outer',
        `UNTICKETED OUTER PERIMETER SURGE: ~${roundTo50(untickOutside).toLocaleString()} (±50) unticketed fans outside. Filter 150m back; do NOT open bypass gates.`,
        'danger'
      );
    }

    [...zones, ...zoneEx].forEach(zone => {
      const density = getZoneDensity(zone);
      if (density > DENSITY_CRITICAL_THRESHOLD) {
        const label = density >= DENSITY_HARD_LIMIT ? 'STANDING LIMIT BREACH' : 'CRITICAL CROWDING';
        this.upsertAlert(`density:${zone.id}`, `${label}: ${zone.name} at ${density.toFixed(2)} people/m²`, 'danger');
      } else if (density >= DENSITY_SURGE_THRESHOLD) {
        this.upsertAlert(`density:${zone.id}`, `SURGE WARNING: ${zone.name} at ${density.toFixed(2)} people/m²`, 'warning');
      } else if (density >= DENSITY_WARNING_THRESHOLD && zone.ring === 'inner') {
        this.upsertAlert(`density:${zone.id}`, `Elevated Crowding: ${zone.name} at ${density.toFixed(2)} people/m²`, 'warning');
      }
    });

    gates.forEach(gate => {
      const waitTime = getGateWaitTime(gate);
      if (waitTime > WAIT_TIME_CRITICAL_THRESHOLD) {
        const label = Number.isFinite(waitTime) ? `${waitTime.toFixed(1)} min` : 'CLOSED / BLOCKED';
        this.upsertAlert(`queue:${gate.id}`, `LONG QUEUE: ${gate.name} wait time > ${WAIT_TIME_CRITICAL_THRESHOLD} min (${label})`, 'danger');
      } else if (gate.spillbackBlocked) {
        this.upsertAlert(`spillback:${gate.id}`, `BACKWARD SPILLBACK: ${gate.name} held by downstream limit or ticket cap`, 'danger');
      }
    });
  }

  upsertAlert(sourceKey, message, severity) {
    const existing = this.state.alerts.find(a => !a.resolved && ((sourceKey && a.sourceKey === sourceKey) || a.message === message));
    if (existing) {
      existing.message = message;
      if (severity === 'danger' || existing.severity !== 'danger') existing.severity = severity;
      return;
    }
    this.state.alertIdCounter++;
    this.state.alerts.push({
      id: this.state.alertIdCounter,
      sourceKey,
      message,
      severity,
      timestamp: this.nowFn(),
      resolved: false,
      resolvedAt: null,
      resolutionNote: '',
      acknowledged: false,
      dispatched: false,
    });
  }

  addAlert(message, severity) {
    this.upsertAlert(null, message, severity);
  }

  getState() { return this.state; }
  getSnapshot() { return cloneState(this.state); }
}

export function loadPersistedAlerts(storage) {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return [];
  try {
    // Purge obsolete v3/v4 keys so stale physics messages (e.g. 67.53/m² P=1.68) never resurrect!
    LEGACY_ALERT_STORAGE_KEYS.forEach(oldKey => {
      try { target.removeItem?.(oldKey); } catch { /* ignore */ }
    });
    const raw = target.getItem(ALERT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.schemaVersion === STORAGE_SCHEMA_VERSION && Array.isArray(parsed.alerts)) {
        return parsed.alerts
          .map(sanitizeAlert)
          .filter(Boolean)
          .slice(-MAX_PERSISTED_ALERTS);
      }
    }
  } catch { return []; }
  return [];
}

export function savePersistedAlerts(alerts, storage) {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return;
  try {
    const safeList = Array.isArray(alerts) ? alerts.slice(-MAX_PERSISTED_ALERTS) : [];
    target.setItem(
      ALERT_STORAGE_KEY,
      JSON.stringify({ schemaVersion: STORAGE_SCHEMA_VERSION, updatedAt: new Date().toISOString(), alerts: safeList })
    );
  } catch { /* ignore */ }
}

export function loadPersistedOpsState(storage) {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return null;
  try {
    const raw = target.getItem(OPS_STATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.schemaVersion === STORAGE_SCHEMA_VERSION) {
      return parsed;
    }
  } catch { return null; }
  return null;
}

export function savePersistedOpsState(opsState, storage) {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return;
  try {
    target.setItem(
      OPS_STATE_STORAGE_KEY,
      JSON.stringify({ ...opsState, schemaVersion: STORAGE_SCHEMA_VERSION, updatedAt: new Date().toISOString() })
    );
  } catch { /* ignore */ }
}
