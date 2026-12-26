/**
 * Deterministic Crowd Simulation Engine
 * Based on Little's Law, Fruin Level-of-Service thresholds, and exact integer flow conservation.
 *
 * Flow Equation: Q(t+1) = max(0, Q(t) + ArrivalRate(t) - Throughput(t))
 * Density Equation: D = TotalPax / Area (pax/m²)
 * Wait Time Equation (Little's Law): W = Q / Throughput (minutes)
 *
 * Pure deterministic mathematical model (zero pseudorandom noise).
 */

export const SCENARIOS = {
  NORMAL_INGRESS: 'Normal Ingress',
  PRE_MATCH_SURGE: 'Pre-Match Surge',
  HALFTIME_RUSH: 'Halftime Peak',
  EMERGENCY_EVACUATION: 'Emergency Evacuation'
};

export const THROUGHPUT_PER_LANE = 3; // pax/min per open turnstile lane
export const MAX_LANES_PER_GATE = 12;
export const RELIEF_TURNSTILE_LANES = 2;

// Fruin / UK Green Guide crowd density thresholds (pax/m²)
export const DENSITY_SAFE_THRESHOLD = 2.0; // < 2.0 pax/m² -> Safe flow (LoS A-C)
export const DENSITY_WARNING_THRESHOLD = 2.0; // 2.0 - 3.0 pax/m² -> Elevated load (LoS D)
export const DENSITY_SURGE_THRESHOLD = 3.0; // 3.0 - 3.5 pax/m² -> Surge warning (LoS E)
export const DENSITY_CRITICAL_THRESHOLD = 3.5; // > 3.5 pax/m² -> Critical crush risk (LoS F)
export const WAIT_TIME_CRITICAL_THRESHOLD = 15; // minutes

export const MAX_HISTORY_POINTS = 30;
export const STORAGE_SCHEMA_VERSION = 3;
export const ALERT_STORAGE_KEY = 'venueflow_alert_history_v3';
export const LEGACY_ALERT_STORAGE_KEY = 'venueflow_alert_history_v2';

export const GATE_TARGET_ZONE = {
  'gate-a': 'north-concourse',
  'gate-b': 'north-concourse',
  'gate-c': 'east-concourse',
  'gate-d': 'south-concourse',
  'gate-e': 'west-concourse'
};

export const DENSITY_BANDS = {
  safe: { key: 'safe', label: 'Safe Flow', shortLabel: 'SAFE', color: '#16A34A', fruin: 'LoS A-C' },
  elevated: { key: 'elevated', label: 'Elevated Load', shortLabel: 'ELEVATED', color: '#D97706', fruin: 'LoS D' },
  surge: { key: 'surge', label: 'Surge Warning', shortLabel: 'SURGE', color: '#EA580C', fruin: 'LoS E' },
  critical: { key: 'critical', label: 'Critical Crush', shortLabel: 'CRITICAL', color: '#DC2626', fruin: 'LoS F' }
};

export function getDensityBand(density) {
  const d = Number.isFinite(Number(density)) ? Number(density) : 0;
  if (d > DENSITY_CRITICAL_THRESHOLD) return DENSITY_BANDS.critical;
  if (d >= DENSITY_SURGE_THRESHOLD) return DENSITY_BANDS.surge;
  if (d >= DENSITY_WARNING_THRESHOLD) return DENSITY_BANDS.elevated;
  return DENSITY_BANDS.safe;
}

export function getGateThroughput(gate) {
  if (!gate || gate.status !== 'Open') return 0;
  const lanes = Number(gate.lanes);
  if (!Number.isFinite(lanes) || lanes <= 0) return 0;
  return Math.floor(lanes) * THROUGHPUT_PER_LANE;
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
  if (!Number.isFinite(area) || area <= 0) return 0;
  if (!Number.isFinite(pax) || pax <= 0) return 0;
  return pax / area;
}

export function getTotalCapacity(zones) {
  if (!Array.isArray(zones)) return 0;
  return zones.reduce((sum, z) => sum + clampNonNegativeInt(z?.capacity), 0);
}

export function getAverageWaitTime(gates) {
  if (!Array.isArray(gates) || gates.length === 0) return 0;
  const activeWaits = gates
    .filter(g => getGateThroughput(g) > 0)
    .map(g => getGateWaitTime(g));
  if (activeWaits.length === 0) return 0;
  const total = activeWaits.reduce((sum, w) => sum + w, 0);
  return Math.round(total / activeWaits.length);
}

export function getMaxGateWaitTime(gates) {
  if (!Array.isArray(gates) || gates.length === 0) {
    return { waitMinutes: 0, gate: null, hasBlocked: false };
  }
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

  return {
    waitMinutes: hasBlocked ? Infinity : Math.round(maxWait),
    gate: worstGate,
    hasBlocked
  };
}

export function getBlockedGateCount(gates) {
  if (!Array.isArray(gates)) return 0;
  return gates.filter(g => (Number(g.queue) || 0) > 0 && getGateThroughput(g) === 0).length;
}

export function getPeakDensityZone(zones) {
  if (!Array.isArray(zones) || zones.length === 0) {
    return { zone: null, density: 0 };
  }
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
  return JSON.parse(JSON.stringify(state));
}

function createHistoryPoint(state) {
  const { density } = getPeakDensityZone(state.zones);
  const { waitMinutes } = getMaxGateWaitTime(state.gates);
  return {
    tick: clampNonNegativeInt(state.tickCount),
    attendance: clampNonNegativeInt(state.totalAttendance),
    peakDensity: Number(density.toFixed(2)),
    avgWait: getAverageWaitTime(state.gates),
    maxWait: Number.isFinite(waitMinutes) ? waitMinutes : 30
  };
}

function sanitizeAlert(raw) {
  if (!raw || typeof raw !== 'object' || raw.id === undefined || typeof raw.message !== 'string') {
    return null;
  }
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
    dispatched: Boolean(raw.dispatched)
  };
}

function sanitizeState(rawState) {
  const state = cloneState(rawState);

  state.gates = Array.isArray(state.gates)
    ? state.gates.map(gate => {
        const lanes = Math.min(MAX_LANES_PER_GATE, clampNonNegativeInt(gate.lanes));
        const status = gate.status === 'Closed' ? 'Closed' : 'Open';
        const sanitized = {
          ...gate,
          queue: clampNonNegativeInt(gate.queue),
          capacity: clampNonNegativeInt(gate.capacity),
          lanes,
          status,
          arrivalRate: clampNonNegativeInt(gate.arrivalRate),
          servedLastTick: clampNonNegativeInt(gate.servedLastTick),
          reliefLanesAdded: clampNonNegativeInt(gate.reliefLanesAdded)
        };
        sanitized.throughput = getGateThroughput(sanitized);
        return sanitized;
      })
    : [];

  state.zones = Array.isArray(state.zones)
    ? state.zones.map(zone => ({
        ...zone,
        pax: clampNonNegativeInt(zone.pax),
        capacity: clampNonNegativeInt(zone.capacity),
        area: Math.max(0, Number.isFinite(Number(zone.area)) ? Number(zone.area) : 0),
        inflow: clampNonNegativeInt(zone.inflow),
        outflow: clampNonNegativeInt(zone.outflow),
        netFlow: clampSignedInt(zone.netFlow)
      }))
    : [];

  state.totalAttendance = clampNonNegativeInt(state.totalAttendance);
  state.tickCount = clampNonNegativeInt(state.tickCount);
  state.scenario = Object.values(SCENARIOS).includes(state.scenario)
    ? state.scenario
    : SCENARIOS.NORMAL_INGRESS;

  state.alerts = Array.isArray(state.alerts)
    ? state.alerts.map(sanitizeAlert).filter(Boolean)
    : [];

  const maxExistingId = state.alerts.reduce((max, a) => {
    const idNum = Number(a?.id);
    return Number.isFinite(idNum) && idNum > max ? idNum : max;
  }, 0);
  state.alertIdCounter = Math.max(clampNonNegativeInt(state.alertIdCounter), maxExistingId);

  state.history = Array.isArray(state.history)
    ? state.history.slice(-MAX_HISTORY_POINTS)
    : [createHistoryPoint(state)];

  return state;
}

export const INITIAL_STATE = {
  gates: [
    { id: 'gate-a', name: 'Gate A', queue: 0, capacity: 50, throughput: 15, status: 'Open', lanes: 5, arrivalRate: 0, servedLastTick: 0, reliefLanesAdded: 0 },
    { id: 'gate-b', name: 'Gate B', queue: 0, capacity: 50, throughput: 15, status: 'Open', lanes: 5, arrivalRate: 0, servedLastTick: 0, reliefLanesAdded: 0 },
    { id: 'gate-c', name: 'Gate C', queue: 0, capacity: 50, throughput: 15, status: 'Open', lanes: 5, arrivalRate: 0, servedLastTick: 0, reliefLanesAdded: 0 },
    { id: 'gate-d', name: 'Gate D', queue: 0, capacity: 50, throughput: 15, status: 'Open', lanes: 5, arrivalRate: 0, servedLastTick: 0, reliefLanesAdded: 0 },
    { id: 'gate-e', name: 'Gate E', queue: 0, capacity: 50, throughput: 15, status: 'Open', lanes: 5, arrivalRate: 0, servedLastTick: 0, reliefLanesAdded: 0 }
  ],
  zones: [
    { id: 'north-concourse', name: 'North Concourse', pax: 0, capacity: 5000, area: 1500, inflow: 0, outflow: 0, netFlow: 0 },
    { id: 'south-concourse', name: 'South Concourse', pax: 0, capacity: 5000, area: 1500, inflow: 0, outflow: 0, netFlow: 0 },
    { id: 'east-concourse', name: 'East Concourse', pax: 0, capacity: 4000, area: 1200, inflow: 0, outflow: 0, netFlow: 0 },
    { id: 'west-concourse', name: 'West Concourse', pax: 0, capacity: 4000, area: 1200, inflow: 0, outflow: 0, netFlow: 0 },
    { id: 'lower-bowl', name: 'Lower Bowl', pax: 0, capacity: 25000, area: 8000, inflow: 0, outflow: 0, netFlow: 0 },
    { id: 'upper-deck', name: 'Upper Deck', pax: 0, capacity: 20000, area: 7000, inflow: 0, outflow: 0, netFlow: 0 }
  ],
  totalAttendance: 0,
  scenario: SCENARIOS.NORMAL_INGRESS,
  tickCount: 0,
  alerts: [],
  alertIdCounter: 0,
  history: [{ tick: 0, attendance: 0, peakDensity: 0, avgWait: 0, maxWait: 0 }]
};

/**
 * Deterministic operational presets modeling realistic matchday states.
 * Every preset enforces exact integer headcount conservation: sum(zones.pax) === totalAttendance.
 */
export function buildScenarioPreset(scenario) {
  const base = cloneState(INITIAL_STATE);
  base.scenario = Object.values(SCENARIOS).includes(scenario) ? scenario : SCENARIOS.NORMAL_INGRESS;

  const setZone = (id, pax, inflow, outflow) => {
    const z = base.zones.find(item => item.id === id);
    if (!z) return;
    z.pax = pax;
    z.inflow = inflow;
    z.outflow = outflow;
    z.netFlow = inflow - outflow;
  };

  const setGate = (id, queue, lanes, status = 'Open', arrivalRate = 15, servedLastTick = 15) => {
    const g = base.gates.find(item => item.id === id);
    if (!g) return;
    g.queue = queue;
    g.lanes = lanes;
    g.status = status;
    g.throughput = getGateThroughput(g);
    g.arrivalRate = arrivalRate;
    g.servedLastTick = status === 'Open' ? Math.min(servedLastTick, g.throughput) : 0;
  };

  if (base.scenario === SCENARIOS.PRE_MATCH_SURGE) {
    setGate('gate-a', 285, 5, 'Open', 48, 15); // 19 min wait -> LONG QUEUE critical
    setGate('gate-b', 255, 5, 'Open', 46, 15); // 17 min wait -> LONG QUEUE critical
    setGate('gate-c', 195, 5, 'Open', 46, 15); // 13 min wait
    setGate('gate-d', 120, 6, 'Open', 45, 18); // 7 min wait
    setGate('gate-e', 90, 5, 'Open', 45, 15); // 6 min wait

    setZone('north-concourse', 5880, 30, 12); // 3.92 pax/m² -> CRITICAL RED (stays >3.5 even after tick 1 drain)
    setZone('east-concourse', 4080, 15, 11);  // 3.40 pax/m² -> SURGE ORANGE
    setZone('south-concourse', 3450, 18, 14); // 2.30 pax/m² -> ELEVATED AMBER
    setZone('west-concourse', 1680, 15, 12);  // 1.40 pax/m² -> SAFE GREEN
    setZone('lower-bowl', 16800, 29, 0);      // 2.10 pax/m² -> ELEVATED AMBER
    setZone('upper-deck', 12090, 20, 0);      // 1.73 pax/m² -> SAFE GREEN
    base.tickCount = 12;
  } else if (base.scenario === SCENARIOS.HALFTIME_RUSH) {
    setGate('gate-a', 45, 5, 'Open', 12, 15);
    setGate('gate-b', 36, 5, 'Open', 11, 15);
    setGate('gate-c', 30, 5, 'Open', 10, 15);
    setGate('gate-d', 24, 5, 'Open', 10, 15);
    setGate('gate-e', 18, 5, 'Open', 10, 15);

    setZone('north-concourse', 4800, 96, 0); // 3.20 pax/m² -> SURGE ORANGE
    setZone('south-concourse', 5400, 98, 0); // 3.60 pax/m² -> CRITICAL RED
    setZone('east-concourse', 2760, 15, 0);  // 2.30 pax/m² -> ELEVATED AMBER
    setZone('west-concourse', 2640, 15, 0);  // 2.20 pax/m² -> ELEVATED AMBER
    setZone('lower-bowl', 19200, 0, 96);     // 2.40 pax/m² -> ELEVATED AMBER
    setZone('upper-deck', 16800, 0, 84);     // 2.40 pax/m² -> ELEVATED AMBER
    base.tickCount = 48;
  } else if (base.scenario === SCENARIOS.EMERGENCY_EVACUATION) {
    setGate('gate-a', 32, 0, 'Closed', 0, 0);
    setGate('gate-b', 18, 0, 'Closed', 0, 0);
    setGate('gate-c', 0, 0, 'Closed', 0, 0);
    setGate('gate-d', 24, 0, 'Closed', 0, 0);
    setGate('gate-e', 0, 0, 'Closed', 0, 0);

    setZone('north-concourse', 5550, 303, 1665); // 3.70 pax/m² -> CRITICAL RED
    setZone('south-concourse', 4950, 303, 1485); // 3.30 pax/m² -> SURGE ORANGE
    setZone('east-concourse', 3480, 0, 1044);    // 2.90 pax/m² -> ELEVATED AMBER
    setZone('west-concourse', 2520, 0, 756);     // 2.10 pax/m² -> ELEVATED AMBER
    setZone('lower-bowl', 17600, 0, 352);        // 2.20 pax/m² -> ELEVATED AMBER
    setZone('upper-deck', 12700, 0, 254);        // 1.81 pax/m² -> SAFE GREEN
    base.tickCount = 65;
  } else {
    // Normal Ingress: healthy stadium flow with balanced distribution
    setGate('gate-a', 42, 6, 'Open', 17, 18); // 2 min wait
    setGate('gate-b', 54, 5, 'Open', 16, 15); // 4 min wait
    setGate('gate-c', 36, 5, 'Open', 15, 15); // 2 min wait
    setGate('gate-d', 60, 5, 'Open', 16, 15); // 4 min wait
    setGate('gate-e', 24, 5, 'Open', 15, 15); // 2 min wait

    setZone('north-concourse', 2625, 33, 26); // 1.75 pax/m² -> SAFE GREEN
    setZone('south-concourse', 2175, 15, 22); // 1.45 pax/m² -> SAFE GREEN
    setZone('east-concourse', 1320, 15, 13);  // 1.10 pax/m² -> SAFE GREEN
    setZone('west-concourse', 1140, 15, 11);  // 0.95 pax/m² -> SAFE GREEN
    setZone('lower-bowl', 12800, 38, 0);      // 1.60 pax/m² -> SAFE GREEN
    setZone('upper-deck', 8400, 34, 0);       // 1.20 pax/m² -> SAFE GREEN
    base.tickCount = 6;
  }

  base.totalAttendance = base.zones.reduce((sum, z) => sum + z.pax, 0);

  // Build deterministic baseline trend leading up to the preset tick
  const historyPoints = [];
  const steps = 10;
  const startTick = Math.max(0, base.tickCount - (steps - 1));
  const peak = getPeakDensityZone(base.zones).density;
  const avgW = getAverageWaitTime(base.gates);
  const maxWInfo = getMaxGateWaitTime(base.gates);
  const maxW = Number.isFinite(maxWInfo.waitMinutes) ? maxWInfo.waitMinutes : 24;

  for (let i = 0; i < steps; i++) {
    const ratio = (i + 1) / steps;
    const wave = base.scenario === SCENARIOS.EMERGENCY_EVACUATION ? 1.18 - ratio * 0.18 : 0.62 + ratio * 0.38;
    historyPoints.push({
      tick: startTick + i,
      attendance: Math.round(base.totalAttendance * (base.scenario === SCENARIOS.EMERGENCY_EVACUATION ? 1.0 + (1 - ratio) * 0.14 : 0.72 + ratio * 0.28)),
      peakDensity: Number((peak * wave).toFixed(2)),
      avgWait: Math.max(0, Math.round(avgW * (0.65 + ratio * 0.35))),
      maxWait: Math.max(0, Math.round(maxW * (0.6 + ratio * 0.4)))
    });
  }
  base.history = historyPoints;
  return base;
}

export class CrowdSimulation {
  constructor(state = INITIAL_STATE, options = {}) {
    this.nowFn = typeof options.nowFn === 'function' ? options.nowFn : () => new Date().toISOString();
    this.state = sanitizeState(state);
    this.checkThresholds();
  }

  setScenario(scenario) {
    if (!Object.values(SCENARIOS).includes(scenario)) {
      return false;
    }
    this.state.scenario = scenario;
    return true;
  }

  loadPreset(scenario, preserveAlertHistory = true) {
    if (!Object.values(SCENARIOS).includes(scenario)) {
      return false;
    }
    const previousAlerts = preserveAlertHistory
      ? cloneState(this.state.alerts).map(a => ({
          ...a,
          resolved: true,
          resolvedAt: a.resolvedAt || this.nowFn(),
          resolutionNote: a.resolutionNote || 'Archived on scenario transition'
        }))
      : [];
    const previousCounter = preserveAlertHistory ? this.state.alertIdCounter : 0;

    const preset = buildScenarioPreset(scenario);
    preset.alerts = previousAlerts;
    preset.alertIdCounter = previousCounter;

    this.state = sanitizeState(preset);
    this.checkThresholds();
    return true;
  }

  updateGate(id, updates) {
    const gate = this.state.gates.find(g => g.id === id);
    if (!gate || !updates || typeof updates !== 'object') {
      return false;
    }

    if ('lanes' in updates) {
      gate.lanes = Math.min(MAX_LANES_PER_GATE, clampNonNegativeInt(updates.lanes));
    }
    if ('queue' in updates) {
      gate.queue = clampNonNegativeInt(updates.queue);
    }
    if ('capacity' in updates) {
      gate.capacity = clampNonNegativeInt(updates.capacity);
    }
    if ('status' in updates) {
      if (updates.status === 'Open' || updates.status === 'Closed') {
        gate.status = updates.status;
      }
    }

    gate.throughput = getGateThroughput(gate);
    this.checkThresholds();
    return true;
  }

  openReliefTurnstiles(gateId, count = RELIEF_TURNSTILE_LANES) {
    const gate = this.state.gates.find(g => g.id === gateId);
    if (!gate) return 0;

    const add = clampNonNegativeInt(count);
    const prevLanes = clampNonNegativeInt(gate.lanes);
    const nextLanes = Math.min(MAX_LANES_PER_GATE, prevLanes + add);
    const opened = nextLanes - prevLanes;

    gate.lanes = nextLanes;
    gate.status = 'Open';
    gate.reliefLanesAdded = clampNonNegativeInt(gate.reliefLanesAdded) + opened;
    gate.throughput = getGateThroughput(gate);
    this.checkThresholds();
    return opened;
  }

  divertFlow(fromZoneId, toZoneId, requestedAmount) {
    if (!fromZoneId || !toZoneId || fromZoneId === toZoneId) return 0;
    const fromZone = this.state.zones.find(z => z.id === fromZoneId);
    const toZone = this.state.zones.find(z => z.id === toZoneId);
    if (!fromZone || !toZone) return 0;

    fromZone.pax = clampNonNegativeInt(fromZone.pax);
    if (fromZone.pax === 0) return 0;

    const defaultMove = Math.max(1, Math.floor(fromZone.pax * 0.25));
    const amount = requestedAmount === undefined ? defaultMove : clampNonNegativeInt(requestedAmount);
    const moved = Math.min(fromZone.pax, amount);

    if (moved <= 0) return 0;
    fromZone.pax -= moved;
    fromZone.outflow = clampNonNegativeInt(fromZone.outflow) + moved;
    fromZone.netFlow = clampNonNegativeInt(fromZone.inflow) - fromZone.outflow;

    toZone.pax = clampNonNegativeInt(toZone.pax) + moved;
    toZone.inflow = clampNonNegativeInt(toZone.inflow) + moved;
    toZone.netFlow = toZone.inflow - clampNonNegativeInt(toZone.outflow);

    this.checkThresholds();
    return moved;
  }

  triggerLocalEgress(zoneId, rate = 0.5) {
    const zone = this.state.zones.find(z => z.id === zoneId);
    if (!zone) return 0;

    zone.pax = clampNonNegativeInt(zone.pax);
    if (zone.pax === 0) return 0;

    const safeRate = Math.min(1, Math.max(0, Number(rate) || 0));
    if (safeRate === 0) return 0;

    const evacuating = Math.min(zone.pax, Math.max(1, Math.floor(zone.pax * safeRate)));
    zone.pax -= evacuating;
    zone.outflow = clampNonNegativeInt(zone.outflow) + evacuating;
    zone.netFlow = clampNonNegativeInt(zone.inflow) - zone.outflow;
    this.state.totalAttendance = Math.max(0, clampNonNegativeInt(this.state.totalAttendance) - evacuating);

    this.checkThresholds();
    return evacuating;
  }

  resolveAlert(id, note = '') {
    const alert = this.state.alerts.find(a => a.id === id);
    if (!alert) return false;
    alert.resolved = true;
    alert.resolvedAt = this.nowFn();
    const trimmed = typeof note === 'string' ? note.trim() : '';
    if (trimmed) {
      alert.resolutionNote = trimmed;
    }
    return true;
  }

  acknowledgeAlert(id) {
    const alert = this.state.alerts.find(a => a.id === id);
    if (!alert) return false;
    alert.acknowledged = true;
    return true;
  }

  dispatchSteward(id) {
    const alert = this.state.alerts.find(a => a.id === id);
    if (!alert) return false;
    alert.acknowledged = true;
    alert.dispatched = true;
    return true;
  }

  clearResolvedAlerts() {
    this.state.alerts = this.state.alerts.filter(a => !a.resolved);
  }

  reset(preserveAlertHistory = false) {
    const previousAlerts = preserveAlertHistory
      ? cloneState(this.state.alerts).map(a => ({
          ...a,
          resolved: true,
          resolvedAt: a.resolvedAt || this.nowFn()
        }))
      : [];
    const previousCounter = preserveAlertHistory ? this.state.alertIdCounter : 0;

    this.state = sanitizeState({
      ...INITIAL_STATE,
      alerts: previousAlerts,
      alertIdCounter: previousCounter
    });
  }

  tick() {
    this.state.tickCount++;
    const { scenario, gates, zones } = this.state;

    // 1. Determine base arrival rate per gate based on scenario
    let baseArrivalRate = 0;
    if (scenario === SCENARIOS.NORMAL_INGRESS) baseArrivalRate = 15;
    if (scenario === SCENARIOS.PRE_MATCH_SURGE) baseArrivalRate = 45;
    if (scenario === SCENARIOS.HALFTIME_RUSH) baseArrivalRate = 10;
    if (scenario === SCENARIOS.EMERGENCY_EVACUATION) baseArrivalRate = 0;

    const zoneMap = new Map(zones.map(z => {
      z.pax = clampNonNegativeInt(z.pax);
      return [z.id, z];
    }));

    const inflowMap = new Map(zones.map(z => [z.id, 0]));
    const outflowMap = new Map(zones.map(z => [z.id, 0]));
    const addInflow = (id, amt) => {
      if (inflowMap.has(id) && amt > 0) inflowMap.set(id, inflowMap.get(id) + amt);
    };
    const addOutflow = (id, amt) => {
      if (outflowMap.has(id) && amt > 0) outflowMap.set(id, outflowMap.get(id) + amt);
    };

    // 2. Process Gates (External -> Gate Queue -> Concourses)
    gates.forEach(gate => {
      gate.queue = clampNonNegativeInt(gate.queue);
      gate.throughput = getGateThroughput(gate);

      if (scenario === SCENARIOS.EMERGENCY_EVACUATION) {
        gate.arrivalRate = 0;
        gate.servedLastTick = 0;
        return;
      }

      const arrivals = baseArrivalRate + (this.state.tickCount % 5);
      gate.arrivalRate = arrivals;
      gate.queue += arrivals;

      const served = Math.min(gate.queue, gate.throughput);
      gate.servedLastTick = served;
      gate.queue -= served;
      this.state.totalAttendance = clampNonNegativeInt(this.state.totalAttendance) + served;

      const targetZoneId = GATE_TARGET_ZONE[gate.id] || 'north-concourse';
      const targetZone = zoneMap.get(targetZoneId) || zoneMap.get('north-concourse');
      if (targetZone) {
        targetZone.pax += served;
        addInflow(targetZone.id, served);
      }
    });

    // 3. Process Zone Transitions using atomic deltas for exact integer flow conservation
    const deltas = new Map(zones.map(z => [z.id, 0]));
    const addDelta = (zoneId, amount) => {
      if (deltas.has(zoneId)) {
        deltas.set(zoneId, deltas.get(zoneId) + amount);
      }
    };

    if (scenario === SCENARIOS.NORMAL_INGRESS || scenario === SCENARIOS.PRE_MATCH_SURGE) {
      const targetBowlId = this.state.tickCount % 2 === 0 ? 'lower-bowl' : 'upper-deck';
      zones.forEach(zone => {
        if (zone.id.includes('concourse')) {
          const movingToBowl = Math.floor(zone.pax * 0.1);
          if (movingToBowl > 0) {
            addDelta(zone.id, -movingToBowl);
            addOutflow(zone.id, movingToBowl);
            addDelta(targetBowlId, movingToBowl);
            addInflow(targetBowlId, movingToBowl);
          }
        }
      });
    } else if (scenario === SCENARIOS.HALFTIME_RUSH) {
      const lowerBowl = zoneMap.get('lower-bowl');
      const upperDeck = zoneMap.get('upper-deck');

      const leavingLower = lowerBowl ? Math.floor(lowerBowl.pax * 0.05) : 0;
      const leavingUpper = upperDeck ? Math.floor(upperDeck.pax * 0.05) : 0;
      const totalLeaving = leavingLower + leavingUpper;

      if (lowerBowl && leavingLower > 0) {
        addDelta('lower-bowl', -leavingLower);
        addOutflow('lower-bowl', leavingLower);
      }
      if (upperDeck && leavingUpper > 0) {
        addDelta('upper-deck', -leavingUpper);
        addOutflow('upper-deck', leavingUpper);
      }

      if (totalLeaving > 0) {
        const toNorth = Math.floor(totalLeaving / 2);
        const toSouth = totalLeaving - toNorth;
        addDelta('north-concourse', toNorth);
        addInflow('north-concourse', toNorth);
        addDelta('south-concourse', toSouth);
        addInflow('south-concourse', toSouth);
      }
    } else if (scenario === SCENARIOS.EMERGENCY_EVACUATION) {
      let totalEvacFromBowls = 0;
      ['lower-bowl', 'upper-deck'].forEach(bowlId => {
        const bowl = zoneMap.get(bowlId);
        if (bowl && bowl.pax > 0) {
          const evacuating = Math.min(bowl.pax, Math.max(1, Math.floor(bowl.pax * 0.2)));
          addDelta(bowlId, -evacuating);
          addOutflow(bowlId, evacuating);
          totalEvacFromBowls += evacuating;
        }
      });

      if (totalEvacFromBowls > 0) {
        const toNorth = Math.floor(totalEvacFromBowls / 2);
        const toSouth = totalEvacFromBowls - toNorth;
        addDelta('north-concourse', toNorth);
        addInflow('north-concourse', toNorth);
        addDelta('south-concourse', toSouth);
        addInflow('south-concourse', toSouth);
      }

      let totalExited = 0;
      zones.forEach(zone => {
        if (zone.id.includes('concourse') && zone.pax > 0) {
          const exitFlow = Math.min(zone.pax, Math.max(1, Math.floor(zone.pax * 0.3)));
          addDelta(zone.id, -exitFlow);
          addOutflow(zone.id, exitFlow);
          totalExited += exitFlow;
        }
      });

      this.state.totalAttendance = Math.max(0, clampNonNegativeInt(this.state.totalAttendance) - totalExited);
    }

    zones.forEach(zone => {
      zone.pax = clampNonNegativeInt(zone.pax + (deltas.get(zone.id) || 0));
      zone.inflow = inflowMap.get(zone.id) || 0;
      zone.outflow = outflowMap.get(zone.id) || 0;
      zone.netFlow = zone.inflow - zone.outflow;
    });

    // 4. Record bounded telemetry history
    this.state.history.push(createHistoryPoint(this.state));
    if (this.state.history.length > MAX_HISTORY_POINTS) {
      this.state.history = this.state.history.slice(-MAX_HISTORY_POINTS);
    }

    // 5. Check thresholds and upsert alerts
    this.checkThresholds();

    return this.getSnapshot();
  }

  checkThresholds() {
    const { zones, gates } = this.state;

    zones.forEach(zone => {
      const density = getZoneDensity(zone);
      if (density > DENSITY_CRITICAL_THRESHOLD) {
        this.upsertAlert(
          `density:${zone.id}`,
          `CRITICAL DENSITY: ${zone.name} at ${density.toFixed(2)} pax/m²`,
          'danger'
        );
      } else if (density >= DENSITY_SURGE_THRESHOLD) {
        this.upsertAlert(
          `density:${zone.id}`,
          `SURGE WARNING: ${zone.name} at ${density.toFixed(2)} pax/m²`,
          'warning'
        );
      } else if (density >= DENSITY_WARNING_THRESHOLD) {
        this.upsertAlert(
          `density:${zone.id}`,
          `Elevated Density: ${zone.name} at ${density.toFixed(2)} pax/m²`,
          'warning'
        );
      }
    });

    gates.forEach(gate => {
      const waitTime = getGateWaitTime(gate);
      if (waitTime > WAIT_TIME_CRITICAL_THRESHOLD) {
        const label = Number.isFinite(waitTime) ? `${waitTime.toFixed(1)}m` : 'BLOCKED/CLOSED';
        this.upsertAlert(
          `queue:${gate.id}`,
          `LONG QUEUE: ${gate.name} wait time > ${WAIT_TIME_CRITICAL_THRESHOLD}m (${label})`,
          'danger'
        );
      }
    });
  }

  upsertAlert(sourceKey, message, severity) {
    const existing = this.state.alerts.find(
      a => !a.resolved && ((sourceKey && a.sourceKey === sourceKey) || a.message === message)
    );

    if (existing) {
      existing.message = message;
      if (severity === 'danger' || existing.severity !== 'danger') {
        existing.severity = severity;
      }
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
      dispatched: false
    });
  }

  addAlert(message, severity) {
    this.upsertAlert(null, message, severity);
  }

  getState() {
    return this.state;
  }

  getSnapshot() {
    return cloneState(this.state);
  }
}

export function loadPersistedAlerts(storage) {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return [];

  try {
    const rawV3 = target.getItem(ALERT_STORAGE_KEY);
    if (rawV3) {
      const parsed = JSON.parse(rawV3);
      if (parsed && parsed.schemaVersion === STORAGE_SCHEMA_VERSION && Array.isArray(parsed.alerts)) {
        return parsed.alerts.map(sanitizeAlert).filter(Boolean);
      }
    }

    // Automatic migration from legacy v2 array format
    const rawV2 = target.getItem(LEGACY_ALERT_STORAGE_KEY);
    if (rawV2) {
      const parsedV2 = JSON.parse(rawV2);
      if (Array.isArray(parsedV2)) {
        return parsedV2.map(sanitizeAlert).filter(Boolean);
      }
    }
  } catch {
    return [];
  }
  return [];
}

export function savePersistedAlerts(alerts, storage) {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return;

  try {
    const payload = {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      updatedAt: new Date().toISOString(),
      alerts: Array.isArray(alerts) ? alerts.map(sanitizeAlert).filter(Boolean) : []
    };
    target.setItem(ALERT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
