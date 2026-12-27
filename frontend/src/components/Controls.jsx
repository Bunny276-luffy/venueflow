import React from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { SCENARIOS, TICK_DURATION_SEC } from '../engine/simulation';

function formatSimClock(tickCount) {
  const totalSeconds = Math.max(0, Math.floor(Number(tickCount) || 0)) * TICK_DURATION_SEC;
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `T+${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function Controls({
  scenario,
  speed,
  tickCount = 0,
  onScenarioChange,
  onSpeedChange,
  onPlayPause,
  isPaused,
  onReset,
}) {
  return (
    <div className="command-controls">
      <div className="scenario-bar" role="group" aria-label="Simulation Phase">
        {[SCENARIOS.PRE_MATCH_SURGE, SCENARIOS.HALFTIME_RUSH, SCENARIOS.POST_MATCH_EGRESS, SCENARIOS.EMERGENCY_EVACUATION].map(s => {
          const active = scenario === s;
          const evac = s === SCENARIOS.EMERGENCY_EVACUATION;
          return (
            <button
              type="button"
              key={s}
              onClick={() => onScenarioChange(s)}
              aria-pressed={active}
              className={`scenario-btn ${active ? 'active' : ''} ${evac ? 'evac' : ''}`}
            >
              {s}
            </button>
          );
        })}
      </div>

      <div className="playback-group">
        <div className="sim-clock" aria-label="Simulation Clock">
          <span className="sim-clock-time">{formatSimClock(tickCount)}</span>
          <span className="sim-clock-meta">{`Step #${tickCount}`}</span>
        </div>

        <button
          type="button"
          onClick={onPlayPause}
          aria-label={isPaused ? 'Start simulation' : 'Pause simulation'}
          className="ops-btn blue sm"
          style={{ minWidth: 120 }}
        >
          {isPaused ? <Play size={12} fill="currentColor" /> : <Pause size={12} fill="currentColor" />}
          {isPaused ? (tickCount === 0 ? 'Start Scenario' : 'Resume') : 'Pause'}
        </button>

        <div className="speed-group" role="group" aria-label="Simulation speed">
          {[1, 2, 5].map(s => (
            <button
              type="button"
              key={s}
              onClick={() => onSpeedChange(s)}
              aria-pressed={speed === s}
              className={`speed-btn ${speed === s ? 'active' : ''}`}
            >
              {`${s}x`}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onReset}
          aria-label="Reset simulation"
          title="Reset scenario clock to T+00:00 and re-sync from Gate Operations"
          className="icon-btn"
        >
          <RotateCcw size={14} />
        </button>
      </div>
    </div>
  );
}
