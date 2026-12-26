import React, { useState, useEffect, useCallback, useRef } from 'react';
import StadiumBowl from './components/StadiumBowl';
import Controls from './components/Controls';
import TelemetryTrend from './components/TelemetryTrend';
import AlertCenter from './components/AlertCenter';
import ExportPanel from './components/ExportPanel';
import OperatorDrawer from './components/OperatorDrawer';
import {
  CrowdSimulation,
  SCENARIOS,
  MAX_LANES_PER_GATE,
  buildScenarioPreset,
  getAverageWaitTime,
  getBlockedGateCount,
  getDensityBand,
  getMaxGateWaitTime,
  getPeakDensityZone,
  getTotalCapacity,
  getZoneDensity,
  loadPersistedAlerts,
  savePersistedAlerts
} from './engine/simulation';
import { checkBackendHealth } from './config/api';
import { Users, Activity, Clock, ShieldAlert } from 'lucide-react';

function createInitialSimulation() {
  const persistedAlerts = loadPersistedAlerts();
  const preset = buildScenarioPreset(SCENARIOS.PRE_MATCH_SURGE);
  return new CrowdSimulation({
    ...preset,
    alerts: persistedAlerts
  });
}

function BrandMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="5" width="20" height="14" rx="5.5" stroke="#2563EB" strokeWidth="2.2" />
      <rect x="6.5" y="9" width="11" height="6" rx="1" fill="#16A34A" fillOpacity="0.9" />
      <line x1="12" y1="9" x2="12" y2="15" stroke="#090D16" strokeWidth="1.2" />
      <circle cx="12" cy="12" r="1.4" stroke="#090D16" strokeWidth="0.9" />
    </svg>
  );
}

function App() {
  const simRef = useRef(null);
  if (!simRef.current) {
    simRef.current = createInitialSimulation();
  }

  const [simState, setSimState] = useState(() => simRef.current.getSnapshot());
  const [isPaused, setIsPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [selectedId, setSelectedId] = useState('north-concourse');
  const [lastActionAt, setLastActionAt] = useState(null);
  const [apiStatus, setApiStatus] = useState({
    mode: 'standalone',
    ok: true,
    label: 'Standalone Client Engine'
  });

  const syncState = useCallback(() => {
    setSimState(simRef.current.getSnapshot());
  }, []);

  const recordAction = useCallback(() => {
    setLastActionAt(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    checkBackendHealth(controller.signal).then(result => {
      setApiStatus(result);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    savePersistedAlerts(simState.alerts);
  }, [simState.alerts]);

  const tick = useCallback(() => {
    if (isPaused) return;
    setSimState(simRef.current.tick());
  }, [isPaused]);

  useEffect(() => {
    const interval = setInterval(tick, 1000 / speed);
    return () => clearInterval(interval);
  }, [tick, speed]);

  const handleScenarioChange = (scenario) => {
    if (scenario === SCENARIOS.EMERGENCY_EVACUATION && simRef.current.getState().totalAttendance > 0) {
      // Invert flow on the live stadium crowd during an emergency evacuation
      simRef.current.setScenario(scenario);
    } else {
      simRef.current.loadPreset(scenario, true);
    }
    recordAction();
    syncState();
  };

  const handleUpdateGate = (id, updates) => {
    simRef.current.updateGate(id, updates);
    recordAction();
    syncState();
  };

  const handleOpenReliefTurnstiles = (id, count) => {
    simRef.current.openReliefTurnstiles(id, count);
    recordAction();
    syncState();
  };

  const handleDivertFlow = (fromZoneId, toZoneId) => {
    simRef.current.divertFlow(fromZoneId, toZoneId);
    recordAction();
    syncState();
  };

  const handleTriggerEgress = (zoneId) => {
    simRef.current.triggerLocalEgress(zoneId);
    recordAction();
    syncState();
  };

  const handleReset = () => {
    simRef.current.reset(true);
    setSelectedId(null);
    setIsPaused(true);
    recordAction();
    syncState();
  };

  const handleResolveAlert = useCallback((id, note) => {
    simRef.current.resolveAlert(id, note);
    recordAction();
    syncState();
  }, [recordAction, syncState]);

  const handleAcknowledgeAlert = (id) => {
    simRef.current.acknowledgeAlert(id);
    recordAction();
    syncState();
  };

  const handleDispatchSteward = (id) => {
    const dispatched = simRef.current.dispatchSteward(id);
    if (!dispatched) return;
    recordAction();
    syncState();
  };

  const handleClearResolved = () => {
    simRef.current.clearResolvedAlerts();
    recordAction();
    syncState();
  };

  const selectedItem =
    simState.gates.find(g => g.id === selectedId) ||
    simState.zones.find(z => z.id === selectedId) ||
    null;

  const totalCapacity = getTotalCapacity(simState.zones);
  const capacityPct = totalCapacity > 0
    ? Math.min(100, Math.round((simState.totalAttendance / totalCapacity) * 100))
    : 0;
  const totalNetFlow = simState.zones.reduce((sum, z) => sum + (Number(z.netFlow) || 0), 0);

  const { zone: peakZone, density: peakDensity } = getPeakDensityZone(simState.zones);
  const peakBand = getDensityBand(peakDensity);

  const avgWaitTime = getAverageWaitTime(simState.gates);
  const maxWaitInfo = getMaxGateWaitTime(simState.gates);
  const blockedGateCount = getBlockedGateCount(simState.gates);
  const totalOpenLanes = simState.gates.reduce(
    (sum, g) => sum + (g.status === 'Open' ? g.lanes : 0),
    0
  );
  const maxTotalLanes = simState.gates.length * MAX_LANES_PER_GATE;

  const activeAlerts = simState.alerts.filter(a => !a.resolved);
  const criticalCount = activeAlerts.filter(a => a.severity === 'danger').length;
  const warningCount = activeAlerts.length - criticalCount;

  const exportMetrics = {
    scenario: simState.scenario,
    tickCount: simState.tickCount,
    totalAttendance: simState.totalAttendance,
    capacityUtilizationPct: capacityPct,
    peakDensityPaxPerM2: Number(peakDensity.toFixed(2)),
    peakZone: peakZone?.name || null,
    avgWaitTimeMinutes: avgWaitTime,
    maxWaitTimeMinutes: Number.isFinite(maxWaitInfo.waitMinutes) ? maxWaitInfo.waitMinutes : 'BLOCKED',
    blockedGates: blockedGateCount,
    gates: simState.gates,
    zones: simState.zones.map(z => ({
      ...z,
      densityPaxPerM2: Number(getZoneDensity(z).toFixed(2)),
      fruinBand: getDensityBand(getZoneDensity(z)).fruin
    }))
  };

  const maxWaitAccent = maxWaitInfo.hasBlocked || maxWaitInfo.waitMinutes > 15
    ? 'accent-red'
    : maxWaitInfo.waitMinutes >= 8
      ? 'accent-amber'
      : 'accent-green';

  const peakAccent = peakBand.key === 'critical'
    ? 'accent-red'
    : peakBand.key === 'surge'
      ? 'accent-orange'
      : peakBand.key === 'elevated'
        ? 'accent-amber'
        : 'accent-green';

  return (
    <div className="app-shell">
      <header className="command-header">
        <div className="brand-group">
          <div className="brand-mark">
            <BrandMark />
          </div>
          <div>
            <div className="brand-title-row">
              <h1 className="brand-title">VENUEFLOW</h1>
              <span className="brand-tag">Ops Command</span>
            </div>
            <p className="brand-subtitle">
              Deterministic Crowd Safety Engine · Little&apos;s Law &amp; Fruin LoS
            </p>
          </div>
        </div>

        <Controls
          scenario={simState.scenario}
          speed={speed}
          tickCount={simState.tickCount}
          onScenarioChange={handleScenarioChange}
          onSpeedChange={setSpeed}
          onPlayPause={() => setIsPaused(prev => !prev)}
          isPaused={isPaused}
          onReset={handleReset}
        />
      </header>

      <main className="workspace">
        {/* Top KPI Telemetry Strip */}
        <section className="kpi-strip" aria-label="Key telemetry metrics">
          <div className="kpi-card accent-blue">
            <div className="kpi-top">
              <span className="kpi-label">Total Attendance</span>
              <Users size={13} color="#60A5FA" />
            </div>
            <div className="kpi-value-row">
              <span className="kpi-value">{simState.totalAttendance.toLocaleString()}</span>
              <span className="kpi-unit">{`/ ${(totalCapacity / 1000).toFixed(0)}k`}</span>
            </div>
            <div className="meter-track">
              <div className="meter-fill" style={{ width: `${capacityPct}%`, backgroundColor: '#2563EB' }} />
            </div>
            <div className="kpi-foot">
              <span>{`${capacityPct}% capacity`}</span>
              <span className="mono">{`Net ${totalNetFlow >= 0 ? '+' : ''}${totalNetFlow}/m`}</span>
            </div>
          </div>

          <button
            type="button"
            className={`kpi-card clickable ${peakAccent}`}
            onClick={() => peakZone && setSelectedId(peakZone.id)}
          >
            <div className="kpi-top">
              <span className="kpi-label">Peak Density</span>
              <span className={`kpi-badge ${peakBand.key}`}>{peakBand.shortLabel}</span>
            </div>
            <div className="kpi-value-row">
              <span className="kpi-value">{peakDensity.toFixed(2)}</span>
              <span className="kpi-unit">pax/m²</span>
            </div>
            <div className="meter-track">
              <div
                className="meter-fill"
                style={{ width: `${Math.min(100, (peakDensity / 4.2) * 100)}%`, backgroundColor: peakBand.color }}
              />
            </div>
            <div className="kpi-foot">
              <span>{peakZone ? peakZone.name : 'No data'}</span>
              <span className="mono">{peakBand.fruin}</span>
            </div>
          </button>

          <button
            type="button"
            className={`kpi-card clickable ${maxWaitAccent}`}
            onClick={() => maxWaitInfo.gate && setSelectedId(maxWaitInfo.gate.id)}
          >
            <div className="kpi-top">
              <span className="kpi-label">Max Gate Queue Wait</span>
              <Clock size={13} color={maxWaitInfo.hasBlocked || maxWaitInfo.waitMinutes > 15 ? '#DC2626' : '#94A3B8'} />
            </div>
            <div className="kpi-value-row">
              <span className="kpi-value">
                {maxWaitInfo.hasBlocked ? 'BLOCKED' : maxWaitInfo.waitMinutes}
              </span>
              {!maxWaitInfo.hasBlocked && <span className="kpi-unit">min</span>}
            </div>
            <div className="kpi-foot" style={{ marginTop: 4 }}>
              <span>{maxWaitInfo.gate ? `${maxWaitInfo.gate.name} · avg ${avgWaitTime}m` : 'No gates'}</span>
              <span className="mono">{`${totalOpenLanes}/${maxTotalLanes} lanes`}</span>
            </div>
          </button>

          <div className={`kpi-card ${criticalCount > 0 ? 'accent-red' : warningCount > 0 ? 'accent-amber' : 'accent-green'}`}>
            <div className="kpi-top">
              <span className="kpi-label">Active Safety Alerts</span>
              <ShieldAlert size={13} color={criticalCount > 0 ? '#DC2626' : warningCount > 0 ? '#D97706' : '#16A34A'} />
            </div>
            <div className="kpi-value-row">
              <span className="kpi-value">{activeAlerts.length}</span>
              <span className="kpi-unit">{`${criticalCount} crit · ${warningCount} warn`}</span>
            </div>
            <div className="kpi-foot" style={{ marginTop: 4 }}>
              <span>{blockedGateCount > 0 ? `${blockedGateCount} gate blocked` : 'All turnstiles reporting'}</span>
              <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Activity size={11} />
                {simState.alerts.length} log
              </span>
            </div>
          </div>
        </section>

        {/* Main Command Grid */}
        <section className="ops-grid">
          <div className="left-column">
            <StadiumBowl
              zones={simState.zones}
              gates={simState.gates}
              scenario={simState.scenario}
              selectedId={selectedId}
              onZoneClick={(id) => setSelectedId(id)}
            />
            <TelemetryTrend
              history={simState.history}
              zones={simState.zones}
              selectedId={selectedId}
              onSelectZone={(id) => setSelectedId(id)}
            />
          </div>

          <div className="right-column">
            <OperatorDrawer
              selectedItem={selectedItem}
              zones={simState.zones}
              tickCount={simState.tickCount}
              lastActionAt={lastActionAt}
              onUpdateGate={handleUpdateGate}
              onOpenReliefTurnstiles={handleOpenReliefTurnstiles}
              onDivertFlow={handleDivertFlow}
              onTriggerEgress={handleTriggerEgress}
              onClose={() => setSelectedId(null)}
            />

            <AlertCenter
              alerts={simState.alerts}
              onResolve={handleResolveAlert}
              onAcknowledge={handleAcknowledgeAlert}
              onDispatch={handleDispatchSteward}
              onClearResolved={handleClearResolved}
            />

            <ExportPanel
              alerts={simState.alerts}
              metrics={exportMetrics}
              apiStatus={apiStatus}
            />
          </div>
        </section>
      </main>

      <footer className="ops-footer">
        <span>VENUEFLOW DETERMINISTIC SAFETY SIMULATION · ZERO RANDOM NOISE</span>
        <span>THRESHOLD MODEL: FRUIN / UK GREEN GUIDE (&gt; 3.5 PAX/M² CRITICAL CRUSH)</span>
      </footer>
    </div>
  );
}

export default App;
