import React, { useState, useEffect, useCallback, useRef } from 'react';
import StadiumBowl from './components/StadiumBowl';
import Controls from './components/Controls';
import TelemetryTrend from './components/TelemetryTrend';
import TacticalOpsPanel from './components/TacticalOpsPanel';
import AlertCenter from './components/AlertCenter';
import ExportPanel from './components/ExportPanel';
import OperatorDrawer from './components/OperatorDrawer';
import MatchdayConsole from './components/MatchdayConsole';
import OperatorManualModal from './components/OperatorManualModal';
import catalogData from './data/india_stadiums_catalog.json';
import {
  CrowdSimulation,
  MAX_JAM_DENSITY,
  SCENARIOS,
  buildEventSimulationState,
  diagnoseSystemCause,
  getGlobalMassBalance,
  getMaxGateWaitTime,
  getPeakDensityZone,
  getPeakPressureZone,
  getZoneDensity,
  loadPersistedAlerts,
  loadPersistedOpsState,
  roundTo50,
  savePersistedAlerts,
  savePersistedOpsState,
} from './engine/simulation';
import { DEFAULT_TICKET_SPLIT, normalizeTicketSplit } from './engine/prematch_risk';
import {
  formatBottleneckCountdown,
  getCrowdDensityPlain,
  getCrowdPushRiskPlain,
} from './utils/risk_labels';
import { ENGINE_STATUS } from './config/api';
import { Users, Clock, AlertTriangle, DoorOpen, Info, ShieldCheck, FlaskConical, CheckCircle, RefreshCw, ChevronDown, ChevronUp, Sun, Moon, BookOpen } from 'lucide-react';

const THEME_STORAGE_KEY = 'venueflow_theme_v5';

function loadInitialTheme() {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

const DEFAULT_STADIUM =
  (catalogData.stadiums || []).find(s => s.stadium_id === 'in-ts-uppal-rgics') || catalogData.stadiums[0];

const MAX_UNIFIED_LOG = 1000;

function BrandMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="5" width="20" height="14" rx="5.5" stroke="#60A5FA" strokeWidth="2.2" />
      <rect x="6.5" y="9" width="11" height="6" rx="1" fill="#22C55E" fillOpacity="0.95" />
      <line x1="12" y1="9" x2="12" y2="15" stroke="#0F172A" strokeWidth="1.2" />
      <circle cx="12" cy="12" r="1.4" stroke="#0F172A" strokeWidth="0.9" />
    </svg>
  );
}

function makeInitialGateStates(stadium) {
  const isAnchor = Boolean(stadium?.profile_engine_key);
  const scale = (stadium?.seating_capacity || 40000) / 40000;
  const lanes = Math.max(3, Math.round(6 * Math.max(0.65, Math.sqrt(scale))));
  const names = isAnchor && stadium.profile_engine_key === 'chinnaswamy'
    ? ['Gate 4/5 (N Footpath)', 'Gate 7/8 (E Narrow)', 'Gate 9/10 (SE MG Rd)', 'Gate 14/15 (VIP/SW)', 'Gate 16/17 (W Reserve)']
    : ['Gate 1 (Primary Metro)', 'Gate 2 (Main Approach)', 'Gate 3 (East / Student)', 'Gate 4 (VIP / Pavilion)', 'Gate 5 (West Reserve)'];
  return names.map((name, i) => ({
    id: `gate-${['a', 'b', 'c', 'd', 'e'][i]}`,
    name,
    lanes: i === 4 ? Math.max(2, lanes - 1) : lanes,
    status: i === 4 ? 'Closed' : 'Open',
    tier: i >= 3 ? 'VIP / Pavilion' : i === 2 ? 'Student / General' : 'General',
    scannedTotal: 0,
  }));
}

function makeInitialOuterEstimates(stadium) {
  const isChinn = stadium?.profile_engine_key === 'chinnaswamy';
  return [
    { id: 'zone-ex-metro', label: isChinn ? 'Cubbon Park Metro & Footpath' : 'Primary Transit / Metro Approach', estimate: 450 },
    { id: 'zone-ex-bus', label: isChinn ? 'MG Rd / Queen’s Rd Footpath' : 'Bus Drop & Arterial Plaza', estimate: 300 },
    { id: 'zone-ex-parking', label: 'Parking Walkways', estimate: 200 },
  ];
}

function computeConfigFingerprint(stadium, manifest, gateStates, outerEstimates) {
  return JSON.stringify({
    id: stadium?.stadium_id,
    t: manifest.ticketsSold,
    u: manifest.unticketedOuter,
    sp: manifest.ticketSplit,
    g: gateStates.map(x => [x.id, x.status, x.lanes, x.tier, x.scannedTotal]),
    o: outerEstimates.map(x => [x.id, x.estimate]),
  });
}

function loadInitialOps() {
  const saved = loadPersistedOpsState();
  if (saved?.stadiumId) {
    const found = (catalogData.stadiums || []).find(s => s.stadium_id === saved.stadiumId);
    if (found && saved.manifest && Array.isArray(saved.gateStates) && saved.gateStates.length === 5 && Array.isArray(saved.outerEstimates)) {
      return {
        stadium: found,
        manifest: saved.manifest,
        gateStates: saved.gateStates,
        outerEstimates: saved.outerEstimates,
        radioLog: Array.isArray(saved.radioLog) && saved.radioLog.length > 0 ? saved.radioLog.slice(-MAX_UNIFIED_LOG) : null,
      };
    }
  }
  return {
    stadium: DEFAULT_STADIUM,
    manifest: {
      ticketsSold: Math.round((DEFAULT_STADIUM?.safe_operational_capacity || 35000) * 0.92),
      unticketedOuter: 0,
      ticketSplit: { ...DEFAULT_TICKET_SPLIT },
    },
    gateStates: makeInitialGateStates(DEFAULT_STADIUM),
    outerEstimates: makeInitialOuterEstimates(DEFAULT_STADIUM),
    radioLog: null,
  };
}

function App() {
  const initOpsRef = useRef(null);
  if (!initOpsRef.current) initOpsRef.current = loadInitialOps();

  const [workspace, setWorkspace] = useState('ops'); // 'ops' (Gate Operations) | 'scenario' (Scenario Testing)
  const [selectedStadium, setSelectedStadium] = useState(initOpsRef.current.stadium);
  const [manifest, setManifest] = useState(initOpsRef.current.manifest);
  const [gateStates, setGateStates] = useState(initOpsRef.current.gateStates);
  const [outerEstimates, setOuterEstimates] = useState(initOpsRef.current.outerEstimates);
  const [radioLog, setRadioLog] = useState(() =>
    initOpsRef.current.radioLog || [
      {
        id: 1,
        timestamp: new Date().toISOString(),
        category: 'SYSTEM',
        summary: `Gate Operations desk ready for ${initOpsRef.current.stadium.name}`,
        detail: 'Offline mode. Enter bulk tickets, ±50 police outer estimates, and wired turnstile tallies.',
      },
    ]
  );
  const [armedTactics, setArmedTactics] = useState({ perimeterFilter: false, phasedHold: false });

  const currentFingerprint = computeConfigFingerprint(selectedStadium, manifest, gateStates, outerEstimates);
  const [syncedFingerprint, setSyncedFingerprint] = useState(currentFingerprint);
  const hasUnsyncedChanges = syncedFingerprint !== currentFingerprint;

  const simRef = useRef(null);
  if (!simRef.current) {
    const persistedAlerts = loadPersistedAlerts();
    const initialSim = buildEventSimulationState({
      stadium: initOpsRef.current.stadium,
      ticketSplit: normalizeTicketSplit(initOpsRef.current.manifest.ticketSplit),
      ticketsSold: initOpsRef.current.manifest.ticketsSold,
      unticketedOuterEstimate: initOpsRef.current.manifest.unticketedOuter,
      gateStates: initOpsRef.current.gateStates,
      outerEstimates: initOpsRef.current.outerEstimates,
      operationalMode: 'scenario_test',
      scenario: SCENARIOS.PRE_MATCH_SURGE,
    });
    simRef.current = new CrowdSimulation({ ...initialSim, alerts: persistedAlerts });
  }

  const [simState, setSimState] = useState(() => simRef.current.getSnapshot());
  const [isPaused, setIsPaused] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [selectedId, setSelectedId] = useState('north-concourse');
  const [lastActionAt, setLastActionAt] = useState(null);
  const [showFormula, setShowFormula] = useState(false);
  const [dockTab, setDockTab] = useState('zone'); // 'zone' | 'tactics' | 'incidents'
  const [showBottomDetails, setShowBottomDetails] = useState(false);
  const [theme, setTheme] = useState(loadInitialTheme);
  const [showManual, setShowManual] = useState(false);
  const [scenarioNotice, setScenarioNotice] = useState('');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch { /* ignore */ }
  }, [theme]);

  const appendRadioLog = useCallback((category, summary, detail = '') => {
    setRadioLog(prev => [
      ...prev,
      { id: (prev[prev.length - 1]?.id || 0) + 1, timestamp: new Date().toISOString(), category, summary, detail },
    ]);
  }, []);

  // Persist Gate Operations state offline (v5 schema)
  useEffect(() => {
    savePersistedOpsState({
      stadiumId: selectedStadium?.stadium_id,
      manifest,
      gateStates,
      outerEstimates,
      radioLog,
    });
  }, [selectedStadium, manifest, gateStates, outerEstimates, radioLog]);

  // Persist alerts offline (v5 schema; v3/v4 purged on load)
  useEffect(() => {
    savePersistedAlerts(simState.alerts);
  }, [simState.alerts]);

  const syncState = useCallback(() => {
    setSimState(simRef.current.getSnapshot());
  }, []);

  const recordAction = useCallback(() => {
    setLastActionAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  }, []);

  const tick = useCallback(() => {
    if (isPaused || workspace !== 'scenario') return;
    setSimState(simRef.current.tick());
  }, [isPaused, workspace]);

  useEffect(() => {
    const interval = setInterval(tick, 1000 / speed);
    return () => clearInterval(interval);
  }, [tick, speed]);

  const handleSelectStadium = (stadium) => {
    setSelectedStadium(stadium);
    setManifest({
      ticketsSold: Math.round((stadium?.safe_operational_capacity || 10000) * 0.9),
      unticketedOuter: 0,
      ticketSplit: { ...DEFAULT_TICKET_SPLIT },
    });
    setGateStates(makeInitialGateStates(stadium));
    setOuterEstimates(makeInitialOuterEstimates(stadium));
    setArmedTactics({ perimeterFilter: false, phasedHold: false });
    appendRadioLog('VENUE', `Switched control desk to ${stadium.name} (${stadium.city})`);
  };

  const handleChangeGateState = (gateId, updates) => {
    setGateStates(prev => prev.map(g => (g.id === gateId ? { ...g, ...updates } : g)));
    const target = gateStates.find(g => g.id === gateId);
    if ('status' in updates || 'tier' in updates) {
      const desc = Object.entries(updates).map(([k, v]) => `${k}=${v}`).join(', ');
      appendRadioLog('MANUAL_OVERRIDE', `${target?.name || gateId}: ${desc}`);
    }
  };

  const handleAdjustOuter = (zoneId, delta) => {
    setOuterEstimates(prev =>
      prev.map(z => (z.id === zoneId ? { ...z, estimate: Math.max(0, roundTo50(z.estimate + delta)) } : z))
    );
  };

  // Explicit lossless sync from Tab 1 -> Tab 2 (carries exact per-gate status/lanes/tier/scannedTotal + outerEstimates + unified audit log!)
  const handleSyncFromGateOps = useCallback((switchTab = true) => {
    const st = buildEventSimulationState({
      stadium: selectedStadium,
      ticketSplit: normalizeTicketSplit(manifest.ticketSplit),
      ticketsSold: manifest.ticketsSold,
      unticketedOuterEstimate: manifest.unticketedOuter,
      gateStates,
      outerEstimates,
      operationalMode: 'scenario_test',
      scenario: SCENARIOS.PRE_MATCH_SURGE,
    });
    const mergedAudit = radioLog.map(r => ({
      id: r.id,
      timestamp: r.timestamp,
      tick: 0,
      profileId: selectedStadium?.stadium_id,
      category: r.category,
      summary: r.summary,
      detail: r.detail || '',
    }));
    const nextSim = new CrowdSimulation({
      ...st,
      alerts: [], // Clean T+00:00 slate — prevents resolved alert accumulation (no Clear (129)!)
      auditLog: mergedAudit.slice(-160),
      auditIdCounter: mergedAudit[mergedAudit.length - 1]?.id || 0,
    });
    if (armedTactics.perimeterFilter) {
      nextSim.getState().tactics.zigzag_metering = {
        id: 'zigzag_metering',
        status: 'active',
        remainingLagTicks: 0,
        activatedAtTick: 0,
        completedAtTick: 0,
      };
    }
    if (armedTactics.phasedHold) {
      nextSim.getState().tactics.phased_upper_hold = {
        id: 'phased_upper_hold',
        status: 'active',
        remainingLagTicks: 0,
        activatedAtTick: 0,
        completedAtTick: 0,
      };
    }
    simRef.current = nextSim;
    setSyncedFingerprint(computeConfigFingerprint(selectedStadium, manifest, gateStates, outerEstimates));
    setIsPaused(true);
    setSelectedId('north-concourse');
    setScenarioNotice('');
    if (switchTab) setWorkspace('scenario');
    syncState();
    appendRadioLog('SYNC', `Synced exact Gate Operations setup (${gateStates.filter(g => g.status === 'Open').length}/5 gates open, ${gateStates.reduce((s, g) => s + (g.status === 'Open' ? g.lanes : 0), 0)} lanes) into Scenario Testing`);
  }, [selectedStadium, manifest, gateStates, outerEstimates, radioLog, armedTactics, syncState, appendRadioLog]);

  // Clicking top nav "2. Scenario Testing" PRESERVES running/paused scenario state!
  const handleOpenScenarioTab = () => {
    setWorkspace('scenario');
  };

  const handleScenarioChange = (scenario) => {
    const exitedNow = simRef.current.getState().safelyExited || 0;
    const enteringIngress = scenario === SCENARIOS.PRE_MATCH_SURGE || scenario === SCENARIOS.NORMAL_INGRESS;
    if (enteringIngress && exitedNow > 0) {
      setScenarioNotice(`${exitedNow.toLocaleString()} spectators already exited in a prior egress phase. Click Reset to reload a fresh Pre-Match Surge ingress.`);
    } else {
      setScenarioNotice('');
    }
    simRef.current.setScenario(scenario);
    recordAction();
    syncState();
  };

  const handleReset = () => {
    handleSyncFromGateOps(true);
  };

  // Merge Tab 2 audit events back cleanly for unified export (no silent truncation)
  const unifiedAuditLog = [
    ...radioLog.map(r => ({ id: r.id, timestamp: r.timestamp, tick: 0, category: r.category, summary: r.summary, detail: r.detail || '' })),
    ...(simState.auditLog || []).filter(a => a.tick > 0).map(a => ({ ...a, id: 10000 + a.id })),
  ];

  const allZones = [...simState.zones, ...(simState.zoneEx || [])];
  const selectedItem = simState.gates.find(g => g.id === selectedId) || allZones.find(z => z.id === selectedId) || null;
  const seatCap = simState.stadiumMeta?.seating_capacity || selectedStadium?.seating_capacity || 40000;
  const ticketedCap = simState.ticketedTotal || seatCap;
  const { zone: peakZone, density: peakDensity } = getPeakDensityZone(simState.zones);
  const densityPlain = getCrowdDensityPlain(peakDensity);
  const { zone: peakPZone, pressure: peakPressure } = getPeakPressureZone(allZones);
  const pushPlain = getCrowdPushRiskPlain(peakPressure);
  const worstTtcZone = allZones.reduce((best, z) => {
    if (z.ttcMinutes === null || z.ttcMinutes === undefined) return best;
    return !best || z.ttcMinutes < best.ttcMinutes ? z : best;
  }, null);
  const ttcPlain = formatBottleneckCountdown(worstTtcZone?.ttcMinutes ?? null);
  const mass = getGlobalMassBalance(simState);
  const diag = diagnoseSystemCause(simState);
  const gatesOpenNow = simState.gates.filter(g => g.status === 'Open' && g.lanes > 0).length;
  const totalOpenLanesNow = simState.gates.reduce((s, g) => s + (g.status === 'Open' ? g.lanes : 0), 0);
  const totalRateNow = totalOpenLanesNow * 11;
  const maxWaitInfo = getMaxGateWaitTime(simState.gates);
  const inTransitCount = (simState.inTransitReroutes || []).reduce((s, b) => s + (Number(b.pax) || 0), 0);

  const exportMetrics = {
    mode: 'Scenario Testing',
    stadium: simState.stadiumMeta,
    globalMassBalance: mass,
    ticketedCap,
    unticketedOuterEstimate: simState.unticketedOuterEstimate || 0,
    openGates: gatesOpenNow,
    openLanes: totalOpenLanesNow,
    turnstileRatePeoplePerMin: totalRateNow,
    peakDensityPeoplePerM2: Number(peakDensity.toFixed(2)),
    maxPhysicalJamCap: MAX_JAM_DENSITY,
    crowdPushRisk: pushPlain.label,
    maxWaitMinutes: Number.isFinite(maxWaitInfo.waitMinutes) ? maxWaitInfo.waitMinutes : 'BLOCKED',
    zones: simState.zones.map(z => ({ id: z.id, name: z.name, people: z.pax, densityPeoplePerM2: Number(getZoneDensity(z).toFixed(2)) })),
    gates: simState.gates,
  };

  return (
    <div className="app-shell">
      <header className="command-header">
        <div className="brand-group">
          <div className="brand-mark"><BrandMark /></div>
          <div>
            <div className="brand-title-row">
              <h1 className="brand-title">VENUEFLOW</h1>
              <span className={`header-mode-pill ${workspace === 'ops' ? 'ops' : 'sim'}`}>
                {workspace === 'ops' ? 'Offline Operations' : 'Scenario Testing'}
              </span>
            </div>
            <p className="brand-subtitle">
              Stadium Crowd Safety &amp; Gate Operations · 260 Real Indian Venues · 5.5 people/m² Hard Cap
            </p>
          </div>
        </div>

        <nav className="stepper-bar" aria-label="Control center workspaces">
          <button
            type="button"
            onClick={() => { setIsPaused(true); setWorkspace('ops'); }}
            aria-current={workspace === 'ops' ? 'page' : undefined}
            className={`stepper-btn ${workspace === 'ops' ? 'active' : ''}`}
          >
            <ShieldCheck size={14} />
            <span>1. Gate Operations</span>
          </button>
          <button
            type="button"
            onClick={handleOpenScenarioTab}
            aria-current={workspace === 'scenario' ? 'page' : undefined}
            className={`stepper-btn ${workspace === 'scenario' ? 'active' : ''}`}
          >
            <FlaskConical size={14} />
            <span>2. Scenario Testing</span>
          </button>
          <button
            type="button"
            className="header-util-btn"
            onClick={() => setShowManual(true)}
            aria-label="Open Operator Manual"
          >
            <BookOpen size={14} />
            <span>Manual</span>
          </button>
          <button
            type="button"
            className="header-util-btn"
            onClick={() => setTheme(prev => (prev === 'light' ? 'dark' : 'light'))}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            title={theme === 'light' ? 'Switch to Night Control-Room Dark Mode' : 'Switch to Daytime Light Mode'}
          >
            {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
            <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
          </button>
        </nav>
      </header>

      <main className="workspace">
        {workspace === 'ops' && (
          <MatchdayConsole
            stadium={selectedStadium}
            onSelectStadium={handleSelectStadium}
            manifest={manifest}
            onChangeManifest={setManifest}
            gateStates={gateStates}
            onChangeGateState={handleChangeGateState}
            outerEstimates={outerEstimates}
            onAdjustOuter={handleAdjustOuter}
            radioLog={radioLog}
            onLogOrder={appendRadioLog}
            armedTactics={armedTactics}
            onArmTactic={(key, val) => setArmedTactics(prev => ({ ...prev, [key]: val }))}
            onSendToSimulator={() => handleSyncFromGateOps(true)}
            hasUnsyncedChanges={hasUnsyncedChanges}
          />
        )}

        {workspace === 'scenario' && (
          <>
            {/* Explicit Sync Banner when Gate Operations changed while Scenario Testing was kept intact */}
            {hasUnsyncedChanges && (
              <div className="directive-banner sync" role="status">
                <RefreshCw size={16} color="var(--color-blue)" style={{ flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div className="directive-title">Gate Operations setup was updated</div>
                  <div className="directive-sub">
                    Your current scenario run was preserved. Click sync to load the latest stadium, gates, lanes, ticket tiers, and ±50 outer estimates.
                  </div>
                </div>
                <button type="button" className="ops-btn blue" onClick={() => handleSyncFromGateOps(false)}>
                  <RefreshCw size={13} />
                  Sync Latest Gate Setup from Gate Operations
                </button>
              </div>
            )}

            <div className="sim-subbar">
              <div style={{ minWidth: 0 }}>
                <div className="sim-venue-title" title={simState.stadiumMeta?.name || selectedStadium?.name}>
                  {simState.stadiumMeta?.name || selectedStadium?.name}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {`${simState.stadiumMeta?.topologyLabel || ''} · ${gatesOpenNow}/5 gates open (${totalRateNow.toLocaleString()} people/min) · ${mass.conserved ? 'Mass Balance Verified' : `Mass Off by ${mass.delta}`}`}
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
            </div>

            {scenarioNotice && (
              <div className="directive-banner warning" role="status">
                <AlertTriangle size={16} color="var(--color-amber)" style={{ flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div className="directive-sub">{scenarioNotice}</div>
                </div>
                <button type="button" className="ops-btn blue sm" onClick={handleReset}>
                  Reset to Pre-Match Ingress
                </button>
              </div>
            )}

            {diag && (
              <div className={`directive-banner ${diag.severity}`} role="status">
                {diag.severity === 'safe' ? (
                  <CheckCircle size={17} color="var(--color-green)" style={{ flexShrink: 0 }} />
                ) : (
                  <AlertTriangle size={17} color={diag.severity === 'critical' ? 'var(--color-red)' : 'var(--color-amber)'} style={{ flexShrink: 0 }} />
                )}
                <div style={{ flex: 1 }}>
                  <div className="directive-title">{`${diag.headline}: ${diag.cause}`}</div>
                  <div className="directive-sub">
                    <strong>Recommended Action:</strong> {diag.directive}
                  </div>
                </div>
                {diag.actionId && (
                  <button
                    type="button"
                    className="ops-btn blue sm"
                    onClick={() => { simRef.current.toggleTactic(diag.actionId); recordAction(); syncState(); }}
                  >
                    {diag.actionLabel}
                  </button>
                )}
              </div>
            )}

            {/* Clean 4-Card KPI Strip */}
            <section className="kpi-strip-4" aria-label="Scenario safety telemetry">
              <div className="kpi-card accent-blue">
                <div className="kpi-top">
                  <span className="kpi-label">Seated / Inside (Capped)</span>
                  <Users size={15} color="var(--color-blue)" />
                </div>
                <div className="kpi-value-row">
                  <span className="kpi-value">{simState.totalAttendance.toLocaleString()}</span>
                  <span className="kpi-unit">{`/ ${ticketedCap.toLocaleString()}`}</span>
                </div>
                <div className="meter-track">
                  <div className="meter-fill" style={{ width: `${Math.min(100, Math.round((simState.totalAttendance / Math.max(1, ticketedCap)) * 100))}%`, background: 'var(--color-blue)' }} />
                </div>
                <div className="kpi-foot">
                  <span>{`Outer hold: ~${roundTo50(mass.externalHoldPool + mass.zoneEx + mass.gateBuffers).toLocaleString()} (±50)`}</span>
                  <span>{`Exited: ${mass.safelyExited.toLocaleString()}`}</span>
                </div>
              </div>

              <button
                type="button"
                className={`kpi-card clickable accent-${densityPlain.key === 'critical' ? 'red' : densityPlain.key === 'surge' ? 'orange' : densityPlain.key === 'elevated' ? 'amber' : 'green'}`}
                onClick={() => { if (peakZone) { setSelectedId(peakZone.id); setDockTab('zone'); } }}
              >
                <div className="kpi-top">
                  <span className="kpi-label">Most Crowded Zone</span>
                  <span className={`kpi-badge ${densityPlain.key}`}>{densityPlain.range}</span>
                </div>
                <div className="kpi-value-row">
                  <span className="kpi-value">{peakDensity.toFixed(2)}</span>
                  <span className="kpi-unit">people/m²</span>
                </div>
                <div className="meter-track">
                  <div className="meter-fill" style={{ width: `${Math.min(100, (peakDensity / MAX_JAM_DENSITY) * 100)}%`, background: densityPlain.color }} />
                </div>
                <div className="kpi-foot">
                  <span>{peakZone?.name || 'All Clear'}</span>
                  <span>{`Max limit ${MAX_JAM_DENSITY}`}</span>
                </div>
              </button>

              <div className={`kpi-card accent-${pushPlain.key === 'critical' ? 'red' : pushPlain.key === 'surge' ? 'orange' : pushPlain.key === 'elevated' ? 'amber' : 'green'}`}>
                <div className="kpi-top">
                  <span className="kpi-label">Crowd Push Risk</span>
                  <button type="button" className="link-info-btn" onClick={() => setShowFormula(p => !p)}>
                    <Info size={13} /> Details
                  </button>
                </div>
                <div className="kpi-value-row">
                  <span className="kpi-value" style={{ fontSize: 18, color: pushPlain.color }}>{pushPlain.label}</span>
                </div>
                <div className="kpi-foot" style={{ marginTop: 2 }}>
                  <span>{showFormula ? `P = ${peakPressure.toFixed(3)} · Speed ${(peakPZone?.vPred ?? 1).toFixed(2)} m/s` : pushPlain.hint}</span>
                </div>
              </div>

              <button
                type="button"
                className={`kpi-card clickable accent-${ttcPlain.key === 'critical' ? 'red' : ttcPlain.key === 'surge' ? 'orange' : ttcPlain.key === 'elevated' ? 'amber' : 'green'}`}
                onClick={() => { if (worstTtcZone) { setSelectedId(worstTtcZone.id); setDockTab('zone'); } }}
              >
                <div className="kpi-top">
                  <span className="kpi-label">Time Until Bottleneck</span>
                  <Clock size={15} color={ttcPlain.color} />
                </div>
                <div className="kpi-value-row">
                  <span className="kpi-value" style={{ fontSize: ttcPlain.headline.length > 10 ? 16 : 22, color: ttcPlain.color }}>
                    {ttcPlain.headline}
                  </span>
                </div>
                <div className="kpi-foot" style={{ marginTop: 2 }}>
                  <span>{worstTtcZone ? worstTtcZone.name : ttcPlain.sub}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <DoorOpen size={12} /> {`${gatesOpenNow}/5 open`}
                  </span>
                </div>
              </button>
            </section>

            {/* Single-Viewport Calm Workstation: Map Left 64% | 3-Tab Operational Dock Right 36% */}
            <section className="sim-split-grid">
              <StadiumBowl
                zones={simState.zones}
                zoneEx={simState.zoneEx}
                gates={simState.gates}
                scenario={simState.scenario}
                selectedId={selectedId}
                inTransitCount={inTransitCount}
                stadiumMeta={simState.stadiumMeta}
                theme={theme}
                onZoneClick={(id) => { setSelectedId(id); setDockTab('zone'); }}
              />

              <div className="dock-panel">
                <div className="dock-tab-bar" role="tablist" aria-label="Operations dock tabs">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dockTab === 'zone'}
                    className={`dock-tab-btn ${dockTab === 'zone' ? 'active' : ''}`}
                    onClick={() => setDockTab('zone')}
                  >
                    Zone Control
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dockTab === 'tactics'}
                    className={`dock-tab-btn ${dockTab === 'tactics' ? 'active' : ''}`}
                    onClick={() => setDockTab('tactics')}
                  >
                    Tactics &amp; Disruptions
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dockTab === 'incidents'}
                    className={`dock-tab-btn ${dockTab === 'incidents' ? 'active' : ''}`}
                    onClick={() => setDockTab('incidents')}
                  >
                    {`Incidents (${simState.alerts.filter(a => !a.resolved).length})`}
                  </button>
                </div>

                <div className="dock-body">
                  {dockTab === 'zone' && (
                    <OperatorDrawer
                      selectedItem={selectedItem}
                      zones={simState.zones}
                      tickCount={simState.tickCount}
                      lastActionAt={lastActionAt}
                      onUpdateGate={(id, u) => { simRef.current.updateGate(id, u); recordAction(); syncState(); }}
                      onOpenReliefTurnstiles={(id, c) => { simRef.current.openReliefTurnstiles(id, c, { forceImmediate: false }); recordAction(); syncState(); }}
                      onDivertFlow={(f, t) => { simRef.current.divertFlow(f, t); recordAction(); syncState(); }}
                      onTriggerEgress={(id) => { simRef.current.triggerLocalEgress(id); recordAction(); syncState(); }}
                      onClose={() => setSelectedId(null)}
                    />
                  )}
                  {dockTab === 'tactics' && (
                    <TacticalOpsPanel
                      compactMode
                      stadiumMeta={simState.stadiumMeta}
                      anomalies={simState.anomalies}
                      tactics={simState.tactics}
                      inTransitCount={inTransitCount}
                      onToggleAnomaly={(id, act) => { act ? simRef.current.triggerAnomaly(id) : simRef.current.clearAnomaly(id); recordAction(); syncState(); }}
                      onToggleTactic={(id) => { simRef.current.toggleTactic(id); recordAction(); syncState(); }}
                    />
                  )}
                  {dockTab === 'incidents' && (
                    <>
                      <AlertCenter
                        alerts={simState.alerts}
                        onResolve={(id, n) => { simRef.current.resolveAlert(id, n); recordAction(); syncState(); }}
                        onAcknowledge={(id) => { simRef.current.acknowledgeAlert(id); recordAction(); syncState(); }}
                        onDispatch={(id) => { simRef.current.dispatchSteward(id); recordAction(); syncState(); }}
                        onClearResolved={() => { simRef.current.clearResolvedAlerts(); recordAction(); syncState(); }}
                      />
                      <ExportPanel
                        alerts={simState.alerts}
                        auditLog={unifiedAuditLog}
                        metrics={exportMetrics}
                      />
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* Collapsible Bottom Accordion (collapsed by default to keep Scenario Testing ~960px tall!) */}
            <section>
              <button
                type="button"
                className="accordion-toggle"
                aria-expanded={showBottomDetails}
                onClick={() => setShowBottomDetails(prev => !prev)}
              >
                <span>{`Detailed Zone Table, Crowding Chart & Fixed Venue Geo (${allZones.length} Zones)`}</span>
                {showBottomDetails ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
              {showBottomDetails && (
                <div className="accordion-body" style={{ marginTop: 10 }}>
                  <TelemetryTrend
                    history={simState.history}
                    zones={simState.zones}
                    zoneEx={simState.zoneEx}
                    selectedId={selectedId}
                    theme={theme}
                    onSelectZone={(id) => { setSelectedId(id); setDockTab('zone'); }}
                  />
                  <TacticalOpsPanel stadiumMeta={simState.stadiumMeta} />
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <footer className="ops-footer">
        <span>{ENGINE_STATUS.label}</span>
        <span>100% OFFLINE · SGSA 660/HR/LANE · 5.5 PEOPLE/M² HARD LIMIT · EXACT MASS BALANCE</span>
      </footer>

      {showManual && <OperatorManualModal onClose={() => setShowManual(false)} />}
    </div>
  );
}

export default App;
