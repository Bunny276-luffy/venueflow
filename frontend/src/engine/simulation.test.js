import { describe, it, expect } from 'vitest';
import {
  CrowdSimulation,
  SCENARIOS,
  MAX_JAM_DENSITY,
  THROUGHPUT_PER_LANE,
  ALERT_STORAGE_KEY,
  buildEventSimulationState,
  diagnoseSystemCause,
  getGlobalMassBalance,
  getZoneDensity,
  getGateApronDensity,
  getGateThroughput,
  loadPersistedAlerts,
  roundTo50,
} from './simulation';
import { predictCrowdPhysics } from './crowd_model_runner';
import { assessPreMatchRisk } from './prematch_risk';
import crowdModelBundle from './crowd_physics_model.json';
import catalogData from '../data/india_stadiums_catalog.json';
import eventsData from '../data/india_stadium_events.json';

describe('VenueFlow Hard Physics, Parity & Audit Regression Suite', () => {
  it('NEVER exceeds 5.5 people/m² physical jam density across 60 minutes (240 ticks) of extreme surge', () => {
    const chinn = catalogData.stadiums.find(s => s.stadium_id === 'in-ka-chinnaswamy');
    const stamp = eventsData.events.find(e => e.event_id === 'ev-chinn-2025-06-04');
    const sim = new CrowdSimulation(buildEventSimulationState({
      stadium: chinn,
      eventRecord: stamp,
      ticketsSold: 40000,
      unticketedOuterEstimate: 200000,
      gatesOpen: 5,
      gatesTotal: 21,
      operationalMode: 'historical_replay',
    }));

    for (let t = 0; t < 240; t++) {
      const s = sim.tick();
      for (const z of s.zones) {
        expect(getZoneDensity(z)).toBeLessThanOrEqual(MAX_JAM_DENSITY + 0.001);
      }
      for (const zx of s.zoneEx) {
        expect(getZoneDensity(zx)).toBeLessThanOrEqual(MAX_JAM_DENSITY + 0.001);
      }
      for (const g of s.gates) {
        expect(getGateApronDensity(g)).toBeLessThanOrEqual(MAX_JAM_DENSITY + 0.001);
      }
    }
  });

  it('maintains EXACT global mass conservation (0 lost/created people) across ingress, PA reroute, halftime, egress & evacuation', () => {
    const modi = catalogData.stadiums.find(s => s.stadium_id === 'in-gj-narendra-modi');
    const sim = new CrowdSimulation(buildEventSimulationState({
      stadium: modi,
      ticketsSold: 95000,
      unticketedOuterEstimate: 15000,
      gatesOpen: 10,
      gatesTotal: 12,
    }));
    const initialTotal = getGlobalMassBalance(sim.getState()).totalDispatched;
    sim.toggleTactic('perimeter_cordon_reroute');

    for (let i = 0; i < 40; i++) sim.tick();
    let mb = getGlobalMassBalance(sim.getState());
    expect(mb.conserved).toBe(true);
    expect(mb.accounted).toBe(initialTotal);

    sim.setScenario(SCENARIOS.POST_MATCH_EGRESS);
    for (let i = 0; i < 40; i++) sim.tick();
    mb = getGlobalMassBalance(sim.getState());
    expect(mb.conserved).toBe(true);
    expect(mb.accounted).toBe(initialTotal);

    sim.setScenario(SCENARIOS.EMERGENCY_EVACUATION);
    for (let i = 0; i < 40; i++) sim.tick();
    mb = getGlobalMassBalance(sim.getState());
    expect(mb.conserved).toBe(true);
    expect(mb.accounted).toBe(initialTotal);
  });

  it('enforces exact Tab 1 <-> Tab 2 gate/lane/tier/scannedTotal/throughput parity (zero 2.6x/4.7x mismatch)', () => {
    const chinn = catalogData.stadiums.find(s => s.stadium_id === 'in-ka-chinnaswamy');
    const gateStates = [
      { id: 'gate-a', name: 'Gate 4/5', lanes: 6, status: 'Open', tier: 'General', scannedTotal: 5000 },
      { id: 'gate-b', name: 'Gate 7/8', lanes: 5, status: 'Closed', tier: 'General', scannedTotal: 0 }, // Specifically lock Gate 2!
      { id: 'gate-c', name: 'Gate 9/10', lanes: 9, status: 'Open', tier: 'General Overflow', scannedTotal: 4200 },
      { id: 'gate-d', name: 'Gate 14/15', lanes: 4, status: 'Open', tier: 'VIP / Pavilion', scannedTotal: 1800 },
      { id: 'gate-e', name: 'Gate 16/17', lanes: 3, status: 'Open', tier: 'General', scannedTotal: 1000 },
    ];
    const directRate = gateStates.reduce((s, g) => s + (g.status === 'Open' ? g.lanes * THROUGHPUT_PER_LANE : 0), 0); // (6+9+4+3)*11 = 242
    const risk = assessPreMatchRisk({
      stadium: chinn,
      ticketsSold: 30000,
      unticketedOuterEstimate: 0,
      gateStates,
    });
    expect(risk.turnstileRatePerMin).toBe(directRate);
    expect(risk.gatesOpen).toBe(4);
    expect(risk.openLanesTotal).toBe(22);

    const simState = buildEventSimulationState({
      stadium: chinn,
      ticketsSold: 30000,
      unticketedOuterEstimate: 0,
      gateStates,
      outerEstimates: [
        { id: 'zone-ex-metro', estimate: 600 },
        { id: 'zone-ex-bus', estimate: 250 },
        { id: 'zone-ex-parking', estimate: 150 },
      ],
    });
    const simRate = simState.gates.reduce((s, g) => s + getGateThroughput(g), 0);
    expect(simRate).toBe(directRate);
    expect(simState.gates[1].status).toBe('Closed');
    expect(simState.gates[2].lanes).toBe(9);
    expect(simState.gates[2].tierAccess).toBe('General Overflow');
    expect(simState.totalAttendance).toBe(12000); // exact sum of scannedTotal!
  });

  it('reports 0 people/min BLOCKED and Critical risk when ALL gates or lanes are closed', () => {
    const uppal = catalogData.stadiums.find(s => s.stadium_id === 'in-ts-uppal-rgics');
    const allClosed = assessPreMatchRisk({
      stadium: uppal,
      ticketsSold: 35000,
      gatesOpen: 0,
      gatesTotal: 5,
      lanesPerGate: 0,
    });
    expect(allClosed.blocked).toBe(true);
    expect(allClosed.gatesOpen).toBe(0);
    expect(allClosed.openLanesTotal).toBe(0);
    expect(allClosed.turnstileRatePerMin).toBe(0);
    expect(allClosed.riskScore).toBe(100);
    expect(allClosed.riskTier.key).toBe('critical');
    expect(allClosed.riskTier.color).toBe('#B91C1C');
  });

  it('purges legacy v3/v4 localStorage alerts (stale 67.53 people/m² P=1.68 never resurrects)', () => {
    const store = {
      venueflow_alert_history_v3: JSON.stringify({
        schemaVersion: 3,
        alerts: [{ id: 1, message: 'STANDING LIMIT BREACH: Primary Transit / Road at 67.53 people/m² (P=1.68)', severity: 'danger', resolved: false }],
      }),
      venueflow_alert_history_v4: JSON.stringify({
        schemaVersion: 4,
        alerts: [{ id: 2, message: 'Old stale v4 migrated alert', severity: 'danger', resolved: false }],
      }),
    };
    const mockStorage = {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { store[k] = v; },
      removeItem: (k) => { delete store[k]; },
    };
    const loaded = loadPersistedAlerts(mockStorage);
    expect(loaded).toEqual([]);
    expect(store.venueflow_alert_history_v3).toBeUndefined();
    expect(store.venueflow_alert_history_v4).toBeUndefined();
    expect(ALERT_STORAGE_KEY).toBe('venueflow_alert_history_v5');
  });

  it('sweeps density smoothly across [0, 5.5] with ZERO hard cliffs at 3.5/m² and monotonic risk', () => {
    let prev = null;
    for (let i = 0; i <= 110; i++) {
      const rho = Number((i * 0.05).toFixed(2));
      const res = predictCrowdPhysics(crowdModelBundle, {
        density: rho,
        density_grad: 0,
        inflow_accel: 0,
        counter_flow_idx: 0.25,
        constriction_ratio: 0.7,
        lag_speed: prev ? prev.vPred : 1.15,
        lag_var_v: prev ? prev.varVPred : 0.04,
        regime_is_bottleneck: 1,
        regime_is_crossing: 1,
        regime_is_outdoor: 0,
      });
      if (prev) {
        // No step cliff > 0.12 m/s or > 0.12 efficiency drop in a 0.05 density step!
        expect(Math.abs(res.vPred - prev.vPred)).toBeLessThanOrEqual(0.12);
        expect(Math.abs(res.throughputEta - prev.throughputEta)).toBeLessThanOrEqual(0.12);
        // No significant non-monotonic reversal (allows <=0.03 GBC lag-speed tree step)
        if (rho >= 2.5) {
          expect(res.vPred).toBeLessThanOrEqual(prev.vPred + 0.01);
          expect(res.crushSurgeProb).toBeGreaterThanOrEqual(prev.crushSurgeProb - 0.03);
        }
      }
      prev = res;
    }
    expect(prev.vPred).toBeLessThanOrEqual(0.15);
    expect(prev.crushSurgeProb).toBeGreaterThanOrEqual(0.95);
  });

  it('scales inner areas linearly across small (5k) to mega (132k) stadiums with exact mass balance', () => {
    const small = catalogData.stadiums.find(s => s.seating_capacity === 5000);
    const mega = catalogData.stadiums.find(s => s.stadium_id === 'in-gj-narendra-modi');
    const stSmall = buildEventSimulationState({ stadium: small, ticketsSold: 5000 });
    const stMega = buildEventSimulationState({ stadium: mega, ticketsSold: 120000 });

    const smallMaxInner = stSmall.zones.reduce((s, z) => s + z.maxPhysicalPax, 0);
    const megaMaxInner = stMega.zones.reduce((s, z) => s + z.maxPhysicalPax, 0);
    // Linear area scaling keeps ratio close to capacity ratio (no 7.3x dilution on 5k grounds!)
    expect(smallMaxInner).toBeLessThan(15000);
    expect(megaMaxInner).toBeGreaterThan(smallMaxInner * 15);
    expect(getGlobalMassBalance(stSmall).conserved).toBe(true);
    expect(getGlobalMassBalance(stMega).conserved).toBe(true);
  });

  it('enforces strict ticketed turnstile cap and 2-min steward lag on openReliefTurnstiles()', () => {
    const chinn = catalogData.stadiums.find(s => s.stadium_id === 'in-ka-chinnaswamy');
    const stamp = eventsData.events.find(e => e.event_id === 'ev-chinn-2025-06-04');
    const sim = new CrowdSimulation(buildEventSimulationState({
      stadium: chinn,
      eventRecord: stamp,
      ticketsSold: 40000,
      unticketedOuterEstimate: 200000,
      gatesOpen: 21,
      gatesTotal: 21,
    }));

    const gA = sim.getState().gates.find(g => g.id === 'gate-a');
    const startLanes = gA.lanes;
    sim.openReliefTurnstiles('gate-a', 2); // default lag = 8 ticks (2.0 min)!
    expect(sim.getState().gates.find(g => g.id === 'gate-a').lanes).toBe(startLanes);
    for (let i = 0; i < 8; i++) sim.tick();
    expect(sim.getState().gates.find(g => g.id === 'gate-a').lanes).toBe(Math.min(gA.maxLanes, startLanes + 2));

    for (let i = 0; i < 120; i++) {
      const s = sim.tick();
      expect(s.totalAttendance).toBeLessThanOrEqual(chinn.seating_capacity);
    }
    expect(diagnoseSystemCause(sim.getState()).headline).toContain('UNTICKETED OUTER PERIMETER SURGE');
  });

  it('binds honest stadium metadata for non-anchor stadiums (never Uppal fallback)', () => {
    const eden = catalogData.stadiums.find(s => s.stadium_id === 'in-wb-eden-gardens');
    const st = buildEventSimulationState({ stadium: eden, ticketsSold: 60000, gatesOpen: 18, gatesTotal: 18 });
    expect(st.stadiumMeta.name).toBe('Eden Gardens');
    expect(st.stadiumMeta.isExactOsmTopology).toBe(false);
    expect(st.stadiumMeta.topologyLabel).toContain('Capacity-Scaled Layout');
    expect(roundTo50(1432)).toBe(1450);
  });

  it('starts T+00:00 clean with 0 premature queue alarms and conserves total lanes in vip_manual_qr_bypass', () => {
    const uppal = catalogData.stadiums.find(s => s.stadium_id === 'in-ts-uppal-rgics');
    const sim = new CrowdSimulation(buildEventSimulationState({ stadium: uppal, ticketsSold: 38000, gatesOpen: 4, gatesTotal: 5 }));
    expect(sim.getState().alerts).toHaveLength(0);

    // Ensure Gate D/E have spare lanes to transfer
    sim.updateGate('gate-d', { lanes: 6, status: 'Open' });
    sim.updateGate('gate-e', { lanes: 5, status: 'Open' });
    const lanesBefore = sim.getState().gates.reduce((s, g) => s + g.lanes, 0);
    sim.triggerAnomaly('qr_breakdown');
    sim.toggleTactic('vip_manual_qr_bypass');
    for (let i = 0; i < 10; i++) sim.tick();
    const lanesAfter = sim.getState().gates.reduce((s, g) => s + g.lanes, 0);
    expect(lanesAfter).toBe(lanesBefore); // Physically conserved — ZERO phantom lanes created!
    expect(sim.getState().gates.find(g => g.id === 'gate-a').qrDegraded).toBe(false);
    expect(sim.getState().gates.find(g => g.id === 'gate-d').lanes).toBeGreaterThanOrEqual(2);
    expect(sim.getState().gates.find(g => g.id === 'gate-e').lanes).toBeGreaterThanOrEqual(2);

    // Verify divertFlow & triggerLocalEgress conserve exact mass
    const moved = sim.divertFlow('north-concourse', 'south-concourse');
    const cleared = sim.triggerLocalEgress('lower-bowl');
    expect(moved).toBeGreaterThan(0);
    expect(cleared).toBeGreaterThan(0);
    expect(getGlobalMassBalance(sim.getState()).conserved).toBe(true);
  });

  it('keeps Exited === 0 and all spectators seated inside during long Pre-Match Surge ingress, with unified <=20m TTC', async () => {
    const { computeTimeToCrush } = await import('./regulatory_caps');
    const { formatBottleneckCountdown } = await import('../utils/risk_labels');

    const uppal = catalogData.stadiums.find(s => s.stadium_id === 'in-ts-uppal-rgics');
    const sim = new CrowdSimulation(buildEventSimulationState({
      stadium: uppal,
      ticketsSold: 36064,
      scenario: SCENARIOS.PRE_MATCH_SURGE,
    }));
    for (let i = 0; i < 600; i++) sim.tick();
    const s = sim.getState();
    const mb = getGlobalMassBalance(s);
    expect(mb.safelyExited).toBe(0);
    expect(mb.conserved).toBe(true);
    expect(s.totalAttendance).toBeLessThanOrEqual(36064);

    // Unified <= 20 min TTC cap across engine and plain-English formatter
    const far = computeTimeToCrush(1.5, 0.04); // 50 min away
    expect(far.ttcMinutes).toBeNull();
    expect(formatBottleneckCountdown(49.5).headline).toBe('No Bottleneck Forecast');
    expect(formatBottleneckCountdown(12.5).headline).toBe('12m 30s');
  });
});
