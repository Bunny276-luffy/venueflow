/**
 * Deterministic Crowd Simulation Engine
 * Based on Little's Law and Flow Conservation principles.
 *
 * Flow Equation: Q(t+1) = max(0, Q(t) + ArrivalRate(t) - Throughput(t))
 * Density Equation: D = TotalPax / Area
 * Wait Time Equation (Little's Law): W = Q / Throughput
 */

export const SCENARIOS = {
  NORMAL_INGRESS: 'Normal Ingress',
  PRE_MATCH_SURGE: 'Pre-Match Surge',
  HALFTIME_RUSH: 'Halftime Rush',
  EMERGENCY_EVACUATION: 'Emergency Evacuation'
};

export const THROUGHPUT_PER_LANE = 3; // pax/min per open turnstile lane
export const MAX_LANES_PER_GATE = 12;
export const DENSITY_WARNING_THRESHOLD = 2.5; // pax/m²
export const DENSITY_CRITICAL_THRESHOLD = 3.5; // pax/m²
export const WAIT_TIME_CRITICAL_THRESHOLD = 15; // minutes

export const GATE_TARGET_ZONE = {
  'gate-a': 'north-concourse',
  'gate-b': 'north-concourse',
  'gate-c': 'east-concourse',
  'gate-d': 'south-concourse',
  'gate-e': 'west-concourse'
};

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

export function getAverageWaitTime(gates) {
  if (!Array.isArray(gates) || gates.length === 0) return 0;
  const activeWaits = gates
    .filter(g => getGateThroughput(g) > 0)
    .map(g => getGateWaitTime(g));
  if (activeWaits.length === 0) return 0;
  const total = activeWaits.reduce((sum, w) => sum + w, 0);
  return Math.round(total / activeWaits.length);
}

export function getBlockedGateCount(gates) {
  if (!Array.isArray(gates)) return 0;
  return gates.filter(g => (Number(g.queue) || 0) > 0 && getGateThroughput(g) === 0).length;
}

function clampNonNegativeInt(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.floor(num);
}

function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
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
          status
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
        area: Math.max(0, Number.isFinite(Number(zone.area)) ? Number(zone.area) : 0)
      }))
    : [];

  state.totalAttendance = clampNonNegativeInt(state.totalAttendance);
  state.tickCount = clampNonNegativeInt(state.tickCount);
  state.scenario = Object.values(SCENARIOS).includes(state.scenario)
    ? state.scenario
    : SCENARIOS.NORMAL_INGRESS;
  state.alerts = Array.isArray(state.alerts) ? state.alerts : [];

  const maxExistingId = state.alerts.reduce((max, a) => {
    const idNum = Number(a?.id);
    return Number.isFinite(idNum) && idNum > max ? idNum : max;
  }, 0);
  state.alertIdCounter = Math.max(clampNonNegativeInt(state.alertIdCounter), maxExistingId);

  return state;
}

export const INITIAL_STATE = {
  gates: [
    { id: 'gate-a', name: 'Gate A', queue: 0, capacity: 50, throughput: 15, status: 'Open', lanes: 5 },
    { id: 'gate-b', name: 'Gate B', queue: 0, capacity: 50, throughput: 15, status: 'Open', lanes: 5 },
    { id: 'gate-c', name: 'Gate C', queue: 0, capacity: 50, throughput: 15, status: 'Open', lanes: 5 },
    { id: 'gate-d', name: 'Gate D', queue: 0, capacity: 50, throughput: 15, status: 'Open', lanes: 5 },
    { id: 'gate-e', name: 'Gate E', queue: 0, capacity: 50, throughput: 15, status: 'Open', lanes: 5 },
  ],
  zones: [
    { id: 'north-concourse', name: 'North Concourse', pax: 0, capacity: 5000, area: 1500 },
    { id: 'south-concourse', name: 'South Concourse', pax: 0, capacity: 5000, area: 1500 },
    { id: 'east-concourse', name: 'East Concourse', pax: 0, capacity: 4000, area: 1200 },
    { id: 'west-concourse', name: 'West Concourse', pax: 0, capacity: 4000, area: 1200 },
    { id: 'lower-bowl', name: 'Lower Bowl', pax: 0, capacity: 25000, area: 8000 },
    { id: 'upper-deck', name: 'Upper Deck', pax: 0, capacity: 20000, area: 7000 },
  ],
  totalAttendance: 0,
  scenario: SCENARIOS.NORMAL_INGRESS,
  tickCount: 0,
  alerts: [],
  alertIdCounter: 0
};

export class CrowdSimulation {
  constructor(state = INITIAL_STATE, options = {}) {
    this.nowFn = typeof options.nowFn === 'function' ? options.nowFn : () => new Date().toISOString();
    this.state = sanitizeState(state);
  }

  setScenario(scenario) {
    if (!Object.values(SCENARIOS).includes(scenario)) {
      return false;
    }
    this.state.scenario = scenario;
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
    toZone.pax = clampNonNegativeInt(toZone.pax) + moved;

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
    this.state.totalAttendance = Math.max(0, clampNonNegativeInt(this.state.totalAttendance) - evacuating);

    this.checkThresholds();
    return evacuating;
  }

  resolveAlert(id) {
    const alert = this.state.alerts.find(a => a.id === id);
    if (!alert) return false;
    alert.resolved = true;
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
      ? cloneState(this.state.alerts).map(a => ({ ...a, resolved: true }))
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

    // 2. Process Gates (External -> Gate Queue -> Concourses)
    gates.forEach(gate => {
      gate.queue = clampNonNegativeInt(gate.queue);
      gate.throughput = getGateThroughput(gate);

      if (scenario === SCENARIOS.EMERGENCY_EVACUATION) {
        // External arrivals and inbound ingress stop during evacuation
        return;
      }

      const arrivals = baseArrivalRate + (this.state.tickCount % 5);
      gate.queue += arrivals;

      const served = Math.min(gate.queue, gate.throughput);
      gate.queue -= served;
      this.state.totalAttendance = clampNonNegativeInt(this.state.totalAttendance) + served;

      const targetZoneId = GATE_TARGET_ZONE[gate.id] || 'north-concourse';
      const targetZone = zoneMap.get(targetZoneId) || zoneMap.get('north-concourse');
      if (targetZone) targetZone.pax += served;
    });

    // 3. Process Zone Transitions using atomic deltas for exact flow conservation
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
            addDelta(targetBowlId, movingToBowl);
          }
        }
      });
    } else if (scenario === SCENARIOS.HALFTIME_RUSH) {
      const lowerBowl = zoneMap.get('lower-bowl');
      const upperDeck = zoneMap.get('upper-deck');

      const leavingLower = lowerBowl ? Math.floor(lowerBowl.pax * 0.05) : 0;
      const leavingUpper = upperDeck ? Math.floor(upperDeck.pax * 0.05) : 0;
      const totalLeaving = leavingLower + leavingUpper;

      if (lowerBowl && leavingLower > 0) addDelta('lower-bowl', -leavingLower);
      if (upperDeck && leavingUpper > 0) addDelta('upper-deck', -leavingUpper);

      if (totalLeaving > 0) {
        const toNorth = Math.floor(totalLeaving / 2);
        const toSouth = totalLeaving - toNorth;
        addDelta('north-concourse', toNorth);
        addDelta('south-concourse', toSouth);
      }
    } else if (scenario === SCENARIOS.EMERGENCY_EVACUATION) {
      let totalEvacFromBowls = 0;
      ['lower-bowl', 'upper-deck'].forEach(bowlId => {
        const bowl = zoneMap.get(bowlId);
        if (bowl && bowl.pax > 0) {
          const evacuating = Math.min(bowl.pax, Math.max(1, Math.floor(bowl.pax * 0.2)));
          addDelta(bowlId, -evacuating);
          totalEvacFromBowls += evacuating;
        }
      });

      if (totalEvacFromBowls > 0) {
        const toNorth = Math.floor(totalEvacFromBowls / 2);
        const toSouth = totalEvacFromBowls - toNorth;
        addDelta('north-concourse', toNorth);
        addDelta('south-concourse', toSouth);
      }

      let totalExited = 0;
      zones.forEach(zone => {
        if (zone.id.includes('concourse') && zone.pax > 0) {
          const exitFlow = Math.min(zone.pax, Math.max(1, Math.floor(zone.pax * 0.3)));
          addDelta(zone.id, -exitFlow);
          totalExited += exitFlow;
        }
      });

      this.state.totalAttendance = Math.max(0, clampNonNegativeInt(this.state.totalAttendance) - totalExited);
    }

    zones.forEach(zone => {
      zone.pax = clampNonNegativeInt(zone.pax + (deltas.get(zone.id) || 0));
    });

    // 4. Check thresholds and upsert alerts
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
      } else if (density > DENSITY_WARNING_THRESHOLD) {
        this.upsertAlert(
          `density:${zone.id}`,
          `High Density: ${zone.name} at ${density.toFixed(2)} pax/m²`,
          'warning'
        );
      }
    });

    gates.forEach(gate => {
      const waitTime = getGateWaitTime(gate);
      if (waitTime > WAIT_TIME_CRITICAL_THRESHOLD) {
        const label = Number.isFinite(waitTime) ? `${Math.floor(waitTime)}m` : 'BLOCKED/CLOSED';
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
      // Preserve danger severity if already escalated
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
