import { describe, it, expect, beforeEach } from 'vitest';
import {
  CrowdSimulation,
  SCENARIOS,
  INITIAL_STATE,
  MAX_LANES_PER_GATE,
  THROUGHPUT_PER_LANE,
  ALERT_STORAGE_KEY,
  LEGACY_ALERT_STORAGE_KEY,
  STORAGE_SCHEMA_VERSION,
  buildScenarioPreset,
  getDensityBand,
  getGateThroughput,
  getGateWaitTime,
  getZoneDensity,
  getAverageWaitTime,
  getMaxGateWaitTime,
  getBlockedGateCount,
  getPeakDensityZone,
  loadPersistedAlerts,
  savePersistedAlerts
} from './simulation';

describe('CrowdSimulation Engine', () => {
  let sim;

  beforeEach(() => {
    sim = new CrowdSimulation(INITIAL_STATE, {
      nowFn: () => '2026-12-26T15:00:00.000Z'
    });
  });

  it('should initialize with the default state and synced gate throughput', () => {
    const state = sim.getState();
    expect(state.scenario).toBe(SCENARIOS.NORMAL_INGRESS);
    expect(state.totalAttendance).toBe(0);
    expect(state.gates.length).toBe(5);
    expect(state.gates.every(g => g.throughput === g.lanes * THROUGHPUT_PER_LANE)).toBe(true);
    expect(Array.isArray(state.history)).toBe(true);
  });

  it('should be 100% deterministic across identical runs', () => {
    const simA = new CrowdSimulation(INITIAL_STATE, { nowFn: () => '2026-12-26T15:00:00.000Z' });
    const simB = new CrowdSimulation(INITIAL_STATE, { nowFn: () => '2026-12-26T15:00:00.000Z' });

    for (let i = 0; i < 15; i++) {
      simA.tick();
      simB.tick();
    }

    expect(simA.getSnapshot()).toEqual(simB.getSnapshot());
  });

  it('should process arrivals in NORMAL_INGRESS scenario and conserve flow', () => {
    sim.tick();
    const state = sim.getState();
    expect(state.gates[0].queue).toBe(1);
    expect(state.totalAttendance).toBe(75);
    const totalZonePax = state.zones.reduce((sum, z) => sum + z.pax, 0);
    expect(totalZonePax).toBe(state.totalAttendance);
    expect(state.zones.find(z => z.id === 'north-concourse').pax).toBe(27);
    expect(state.zones.find(z => z.id === 'east-concourse').pax).toBe(14);
    expect(state.zones.find(z => z.id === 'south-concourse').pax).toBe(14);
    expect(state.zones.find(z => z.id === 'west-concourse').pax).toBe(14);
    expect(state.zones.find(z => z.id === 'upper-deck').pax).toBe(6);
    expect(state.zones.find(z => z.id === 'north-concourse').inflow).toBe(30);
    expect(state.zones.find(z => z.id === 'north-concourse').outflow).toBe(3);
    expect(state.zones.find(z => z.id === 'north-concourse').netFlow).toBe(27);
  });

  it('should handle PRE_MATCH_SURGE correctly', () => {
    sim.setScenario(SCENARIOS.PRE_MATCH_SURGE);
    sim.tick();
    const state = sim.getState();
    expect(state.gates[0].queue).toBe(31);
    expect(state.totalAttendance).toBe(15 * 5);
  });

  it('should enforce exact headcount conservation across all scenario presets', () => {
    Object.values(SCENARIOS).forEach(scenario => {
      const preset = buildScenarioPreset(scenario);
      const sumZones = preset.zones.reduce((sum, z) => sum + z.pax, 0);
      expect(sumZones).toBe(preset.totalAttendance);
      expect(preset.totalAttendance).toBeGreaterThan(0);
      expect(preset.history.length).toBeGreaterThanOrEqual(5);
    });

    const surge = buildScenarioPreset(SCENARIOS.PRE_MATCH_SURGE);
    const peak = getPeakDensityZone(surge.zones);
    expect(peak.density).toBeGreaterThan(3.5);
    expect(getDensityBand(peak.density).key).toBe('critical');
  });

  it('should map Fruin density bands accurately across thresholds', () => {
    expect(getDensityBand(0.5).key).toBe('safe');
    expect(getDensityBand(1.99).key).toBe('safe');
    expect(getDensityBand(2.0).key).toBe('elevated');
    expect(getDensityBand(2.99).key).toBe('elevated');
    expect(getDensityBand(3.0).key).toBe('surge');
    expect(getDensityBand(3.5).key).toBe('surge');
    expect(getDensityBand(3.51).key).toBe('critical');
  });

  it('should conserve exact integer headcount on odd splits during HALFTIME_RUSH', () => {
    const state = sim.getState();
    state.zones.find(z => z.id === 'lower-bowl').pax = 2020;
    state.zones.find(z => z.id === 'upper-deck').pax = 0;
    state.totalAttendance = 2020;

    sim.setScenario(SCENARIOS.HALFTIME_RUSH);
    sim.tick();

    const after = sim.getState();
    const totalInZones = after.zones.reduce((sum, z) => sum + z.pax, 0);
    expect(totalInZones).toBe(after.totalAttendance);
  });

  it('should evacuate bowl and concourses completely during EMERGENCY_EVACUATION', () => {
    const state = sim.getState();
    state.zones.find(z => z.id === 'north-concourse').pax = 1000;
    state.zones.find(z => z.id === 'lower-bowl').pax = 201;
    state.gates[0].queue = 50;
    state.totalAttendance = 1201;

    sim.setScenario(SCENARIOS.EMERGENCY_EVACUATION);
    sim.tick();

    const after = sim.getState();
    const totalInZones = after.zones.reduce((sum, z) => sum + z.pax, 0);
    expect(totalInZones).toBe(after.totalAttendance);
    expect(after.gates[0].queue).toBe(50);
    expect(after.totalAttendance).toBeLessThan(1201);

    for (let i = 0; i < 60; i++) {
      sim.tick();
    }
    const finalState = sim.getState();
    expect(finalState.totalAttendance).toBe(0);
    expect(finalState.zones.every(z => z.pax === 0)).toBe(true);
  });

  it('should trigger density alerts and deduplicate across ticks', () => {
    const state = sim.getState();
    state.zones[0].pax = 5500; // area 1500 -> 3.67 pax/m2
    sim.checkThresholds();
    expect(sim.getState().alerts.length).toBe(1);
    expect(sim.getState().alerts[0].severity).toBe('danger');
    expect(sim.getState().alerts[0].message).toContain('CRITICAL DENSITY');

    state.zones[0].pax = 6000; // 4.00 pax/m2
    sim.checkThresholds();
    expect(sim.getState().alerts.length).toBe(1);
    expect(sim.getState().alerts[0].message).toContain('4.00 pax/m²');
  });

  it('should trigger wait-time alert when queue exceeds 15 min or gate is closed with queue', () => {
    sim.updateGate('gate-a', { queue: 240 }); // 240 / 15 = 16.0 min
    expect(sim.getState().alerts.some(a => a.message.includes('LONG QUEUE') && a.message.includes('16.0m'))).toBe(true);

    sim.updateGate('gate-b', { status: 'Closed', queue: 10 });
    expect(getGateWaitTime(sim.getState().gates.find(g => g.id === 'gate-b'))).toBe(Infinity);
    expect(getBlockedGateCount(sim.getState().gates)).toBe(1);
    expect(getMaxGateWaitTime(sim.getState().gates).hasBlocked).toBe(true);
    expect(sim.getState().alerts.some(a => a.message.includes('Gate B') && a.message.includes('BLOCKED/CLOSED'))).toBe(true);
  });

  it('should reduce wait time deterministically when relief turnstiles are opened', () => {
    sim.updateGate('gate-a', { lanes: 5, queue: 285 }); // 285 / 15 = 19 min
    const beforeWait = getGateWaitTime(sim.getState().gates.find(g => g.id === 'gate-a'));
    expect(beforeWait).toBe(19);

    const added = sim.openReliefTurnstiles('gate-a', 2);
    expect(added).toBe(2);
    const gateAfter = sim.getState().gates.find(g => g.id === 'gate-a');
    expect(gateAfter.lanes).toBe(7);
    expect(gateAfter.throughput).toBe(21);
    expect(gateAfter.reliefLanesAdded).toBe(2);
    expect(getGateWaitTime(gateAfter)).toBeCloseTo(285 / 21, 5);
  });

  it('should safely handle 0 area, 0 capacity, 0 lanes, and negative values', () => {
    const edgeSim = new CrowdSimulation({
      ...INITIAL_STATE,
      totalAttendance: -50,
      gates: [{ id: 'gate-a', name: 'Gate A', queue: -10, capacity: 0, throughput: 0, status: 'Open', lanes: 0 }],
      zones: [{ id: 'north-concourse', name: 'North Concourse', pax: -100, capacity: 0, area: 0 }]
    });

    const state = edgeSim.getState();
    expect(state.totalAttendance).toBe(0);
    expect(state.gates[0].queue).toBe(0);
    expect(state.gates[0].throughput).toBe(0);
    expect(state.zones[0].pax).toBe(0);
    expect(getZoneDensity(state.zones[0])).toBe(0);
    expect(getGateThroughput(state.gates[0])).toBe(0);
    expect(getGateWaitTime(state.gates[0])).toBe(0);
    expect(getAverageWaitTime([])).toBe(0);
    expect(Number.isFinite(getAverageWaitTime(state.gates))).toBe(true);

    edgeSim.tick();
    expect(Number.isNaN(edgeSim.getState().totalAttendance)).toBe(false);
    expect(edgeSim.getState().zones[0].pax).toBe(0);
  });

  it('should support operator lane updates, flow diversion, and local egress', () => {
    sim.updateGate('gate-a', { lanes: 10 });
    expect(sim.getState().gates.find(g => g.id === 'gate-a').lanes).toBe(10);
    expect(sim.getState().gates.find(g => g.id === 'gate-a').throughput).toBe(10 * THROUGHPUT_PER_LANE);

    sim.updateGate('gate-a', { lanes: 999 });
    expect(sim.getState().gates.find(g => g.id === 'gate-a').lanes).toBe(MAX_LANES_PER_GATE);
    sim.updateGate('gate-a', { lanes: -5 });
    expect(sim.getState().gates.find(g => g.id === 'gate-a').lanes).toBe(0);

    expect(sim.setScenario('Fake Scenario')).toBe(false);
    expect(sim.getState().scenario).toBe(SCENARIOS.NORMAL_INGRESS);

    const state = sim.getState();
    state.zones.find(z => z.id === 'north-concourse').pax = 1000;
    state.totalAttendance = 1000;
    const moved = sim.divertFlow('north-concourse', 'east-concourse');
    expect(moved).toBe(250);
    expect(sim.getState().zones.find(z => z.id === 'north-concourse').pax).toBe(750);
    expect(sim.getState().zones.find(z => z.id === 'east-concourse').pax).toBe(250);

    const evacuated = sim.triggerLocalEgress('north-concourse', 0.5);
    expect(evacuated).toBe(375);
    expect(sim.getState().zones.find(z => z.id === 'north-concourse').pax).toBe(375);
    expect(sim.getState().totalAttendance).toBe(625);
  });

  it('should manage alert lifecycle with resolution audit notes and preserve history on reset', () => {
    sim.getState().zones[0].pax = 6000;
    sim.checkThresholds();
    const alertId = sim.getState().alerts[0].id;

    expect(sim.acknowledgeAlert(alertId)).toBe(true);
    expect(sim.getState().alerts[0].acknowledged).toBe(true);

    expect(sim.dispatchSteward(alertId)).toBe(true);
    expect(sim.getState().alerts[0].dispatched).toBe(true);

    expect(sim.resolveAlert(alertId, 'Opened auxiliary turnstiles at Gate A')).toBe(true);
    const resolved = sim.getState().alerts[0];
    expect(resolved.resolved).toBe(true);
    expect(resolved.resolvedAt).toBe('2026-12-26T15:00:00.000Z');
    expect(resolved.resolutionNote).toBe('Opened auxiliary turnstiles at Gate A');

    sim.reset(true);
    expect(sim.getState().tickCount).toBe(0);
    expect(sim.getState().totalAttendance).toBe(0);
    expect(sim.getState().alerts.length).toBe(1);
    expect(sim.getState().alerts[0].resolved).toBe(true);

    sim.clearResolvedAlerts();
    expect(sim.getState().alerts.length).toBe(0);
  });

  it('should migrate legacy v2 alert history to versioned v3 localStorage schema', () => {
    const store = new Map();
    const mockStorage = {
      getItem: (k) => store.has(k) ? store.get(k) : null,
      setItem: (k, v) => store.set(k, v)
    };

    mockStorage.setItem(LEGACY_ALERT_STORAGE_KEY, JSON.stringify([
      { id: 7, sourceKey: 'density:north-concourse', message: 'Legacy alert', severity: 'danger', timestamp: '2026-12-23T15:00:00.000Z', resolved: false }
    ]));

    const migrated = loadPersistedAlerts(mockStorage);
    expect(migrated.length).toBe(1);
    expect(migrated[0].resolutionNote).toBe('');
    expect(migrated[0].resolvedAt).toBeNull();

    savePersistedAlerts(migrated, mockStorage);
    const rawV3 = JSON.parse(mockStorage.getItem(ALERT_STORAGE_KEY));
    expect(rawV3.schemaVersion).toBe(STORAGE_SCHEMA_VERSION);
    expect(rawV3.alerts.length).toBe(1);
  });

  it('should return deep-cloned snapshots so React state is never mutated in place', () => {
    const snap1 = sim.getSnapshot();
    sim.tick();
    const snap2 = sim.getSnapshot();
    expect(snap1.totalAttendance).toBe(0);
    expect(snap2.totalAttendance).toBe(75);
    expect(snap1.gates).not.toBe(snap2.gates);
    expect(snap1.zones).not.toBe(snap2.zones);
  });
});
