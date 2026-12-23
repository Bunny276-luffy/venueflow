import React, { useState, useEffect, useCallback, useRef } from 'react';
import StadiumBowl from './components/StadiumBowl';
import Controls from './components/Controls';
import AlertCenter from './components/AlertCenter';
import ExportPanel from './components/ExportPanel';
import OperatorDrawer from './components/OperatorDrawer';
import {
  CrowdSimulation,
  INITIAL_STATE,
  getAverageWaitTime,
  getBlockedGateCount
} from './engine/simulation';
import { Users, Timer, DoorOpen, ShieldAlert, Activity } from 'lucide-react';

const ALERT_STORAGE_KEY = 'venueflow_alert_history_v2';

function loadPersistedAlerts() {
  try {
    const raw = window.localStorage.getItem(ALERT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      a => a && typeof a === 'object' && a.id !== undefined && typeof a.message === 'string'
    );
  } catch {
    return [];
  }
}

function savePersistedAlerts(alerts) {
  try {
    window.localStorage.setItem(ALERT_STORAGE_KEY, JSON.stringify(alerts));
  } catch {
    // Ignore storage quota or private-mode access errors
  }
}

function createInitialSimulation() {
  const persistedAlerts = loadPersistedAlerts();
  return new CrowdSimulation({
    ...INITIAL_STATE,
    alerts: persistedAlerts
  });
}

function App() {
  const simRef = useRef(null);
  if (!simRef.current) {
    simRef.current = createInitialSimulation();
  }

  const dispatchTimersRef = useRef(new Set());

  const [simState, setSimState] = useState(() => simRef.current.getSnapshot());
  const [isPaused, setIsPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [lastActionAt, setLastActionAt] = useState(null);

  const syncState = useCallback(() => {
    setSimState(simRef.current.getSnapshot());
  }, []);

  const recordAction = useCallback(() => {
    setLastActionAt(new Date().toLocaleTimeString());
  }, []);

  const clearDispatchTimers = useCallback(() => {
    dispatchTimersRef.current.forEach(timerId => clearTimeout(timerId));
    dispatchTimersRef.current.clear();
  }, []);

  useEffect(() => {
    return () => {
      clearDispatchTimers();
    };
  }, [clearDispatchTimers]);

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
    simRef.current.setScenario(scenario);
    recordAction();
    syncState();
  };

  const handleUpdateGate = (id, updates) => {
    simRef.current.updateGate(id, updates);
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
    clearDispatchTimers();
    simRef.current.reset(true);
    setSelectedId(null);
    setIsPaused(true);
    recordAction();
    syncState();
  };

  const handleResolveAlert = useCallback((id) => {
    simRef.current.resolveAlert(id);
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

    const timerId = setTimeout(() => {
      dispatchTimersRef.current.delete(timerId);
      handleResolveAlert(id);
    }, 2000);
    dispatchTimersRef.current.add(timerId);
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

  const avgWaitTime = getAverageWaitTime(simState.gates);
  const blockedGateCount = getBlockedGateCount(simState.gates);
  const openGateCount = simState.gates.filter(g => g.status === 'Open').length;
  const activeAlerts = simState.alerts.filter(a => !a.resolved);
  const criticalCount = activeAlerts.filter(a => a.severity === 'danger').length;

  const exportMetrics = {
    scenario: simState.scenario,
    tickCount: simState.tickCount,
    totalAttendance: simState.totalAttendance,
    avgWaitTimeMinutes: avgWaitTime,
    blockedGates: blockedGateCount,
    gates: simState.gates,
    zones: simState.zones
  };

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-200 font-sans">
      {/* Background patterns */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-indigo-500/10 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-emerald-500/10 blur-[120px] rounded-full" />
      </div>

      <header className="relative border-b border-white/5 bg-slate-900/50 backdrop-blur-md px-8 py-4 flex justify-between items-center z-10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Activity className="text-white" size={24} />
          </div>
          <div>
            <h1 className="text-xl font-black tracking-tighter text-white">
              VENUE<span className="text-indigo-500">FLOW</span>{' '}
              <span className="text-[10px] font-bold bg-indigo-500/20 px-2 py-0.5 rounded-md text-indigo-400 ml-2">PRO v2.0</span>
            </h1>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
              Stadium Safety Command Center &bull; Tick #{simState.tickCount}
            </p>
          </div>
        </div>

        <div className="flex gap-8 items-center">
          <div className="flex flex-col items-end">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Total Attendance</span>
            <div className="flex items-center gap-2">
              <Users size={14} className="text-indigo-400" />
              <span className="text-xl font-mono font-bold text-slate-100">{simState.totalAttendance.toLocaleString()}</span>
            </div>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">System Status</span>
            <div className="flex items-center gap-2 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">
              <div className={`w-2 h-2 rounded-full bg-emerald-500 ${isPaused ? '' : 'animate-pulse'} shadow-[0_0_8px_#10b981]`} />
              <span className="text-[10px] font-black text-emerald-500 uppercase">
                {isPaused ? 'Paused' : 'Live'} Deterministic Engine
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="relative grid grid-cols-12 gap-6 p-8 z-10">
        {/* Left Column: Map & Controls */}
        <div className="col-span-8 flex flex-col gap-6">
          <section className="bg-slate-900/50 rounded-2xl border border-white/5 overflow-hidden shadow-2xl relative">
            <div className="absolute top-4 left-4 z-20 flex flex-col gap-1 pointer-events-none">
              <h2 className="text-xs font-bold text-slate-400 uppercase tracking-widest">Live Heatmap Overlay</h2>
              <div className="text-[10px] text-slate-500 font-mono italic">Click any zone or gate to inspect &amp; intervene</div>
            </div>
            <StadiumBowl
              zones={simState.zones}
              gates={simState.gates}
              selectedId={selectedId}
              onZoneClick={(id) => setSelectedId(id)}
            />
          </section>

          <div className="grid grid-cols-2 gap-6">
            <Controls
              scenario={simState.scenario}
              speed={speed}
              onScenarioChange={handleScenarioChange}
              onSpeedChange={setSpeed}
              onPlayPause={() => setIsPaused(prev => !prev)}
              isPaused={isPaused}
              onReset={handleReset}
            />
            <ExportPanel alerts={simState.alerts} metrics={exportMetrics} />
          </div>
        </div>

        {/* Right Column: Alerts & Real-time Metrics */}
        <div className="col-span-4 flex flex-col gap-6">
          <section className="grid grid-cols-2 gap-4">
            <div className="bg-slate-900/50 p-4 rounded-2xl border border-white/5 flex flex-col gap-1">
              <Timer size={16} className="text-indigo-400" />
              <span className="text-[10px] font-bold text-slate-500 uppercase mt-2">Avg Wait Time</span>
              <span className="text-2xl font-bold text-slate-100">
                {avgWaitTime} <small className="text-xs text-slate-500">min</small>
              </span>
              {blockedGateCount > 0 && (
                <span className="text-[10px] font-bold text-red-400 uppercase">
                  {blockedGateCount} gate{blockedGateCount > 1 ? 's' : ''} blocked
                </span>
              )}
            </div>
            <div className="bg-slate-900/50 p-4 rounded-2xl border border-white/5 flex flex-col gap-1">
              <DoorOpen size={16} className="text-emerald-400" />
              <span className="text-[10px] font-bold text-slate-500 uppercase mt-2">Open Gates</span>
              <span className="text-2xl font-bold text-slate-100">
                {openGateCount} <small className="text-xs text-slate-500">/ {simState.gates.length}</small>
              </span>
            </div>
            <div className="col-span-2 bg-slate-900/50 p-4 rounded-2xl border border-white/5 flex flex-col gap-1 relative overflow-hidden">
              <ShieldAlert size={16} className="text-red-400" />
              <span className="text-[10px] font-bold text-slate-500 uppercase mt-2">Critical Bottlenecks</span>
              <span className="text-2xl font-bold text-slate-100">{criticalCount}</span>
              <div className="absolute right-[-20px] bottom-[-20px] opacity-10 pointer-events-none">
                <ShieldAlert size={100} />
              </div>
            </div>
          </section>

          <section className="flex-1 bg-slate-900/50 rounded-2xl border border-white/5 p-6 flex flex-col gap-4 shadow-2xl">
            <div className="flex justify-between items-center">
              <h2 className="text-xs font-bold text-slate-100 uppercase tracking-widest">Live Alert Feed</h2>
              <span className="text-[10px] bg-red-500/20 text-red-500 px-2 py-0.5 rounded-md font-black">
                {activeAlerts.length} ACTIVE
              </span>
            </div>
            <AlertCenter
              alerts={simState.alerts}
              onResolve={handleResolveAlert}
              onAcknowledge={handleAcknowledgeAlert}
              onDispatch={handleDispatchSteward}
              onClearResolved={handleClearResolved}
            />
          </section>
        </div>
      </main>

      <OperatorDrawer
        selectedItem={selectedItem}
        zones={simState.zones}
        tickCount={simState.tickCount}
        lastActionAt={lastActionAt}
        onUpdateGate={handleUpdateGate}
        onDivertFlow={handleDivertFlow}
        onTriggerEgress={handleTriggerEgress}
        onClose={() => setSelectedId(null)}
      />

      <footer className="relative z-10 px-8 py-6 border-t border-white/5 text-center">
        <p className="text-[10px] font-bold text-slate-600 uppercase tracking-[0.2em]">
          Restricted Access &bull; Stadium Ops Command &bull; &copy; 2026 VenueFlow Systems
        </p>
      </footer>
    </div>
  );
}

export default App;
