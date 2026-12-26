import React from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { SCENARIOS } from '../engine/simulation';

function formatSimClock(tickCount) {
  const totalSeconds = Math.max(0, Math.floor(Number(tickCount) || 0)) * 15;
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
  onReset
}) {
  const isEvac = scenario === SCENARIOS.EMERGENCY_EVACUATION;

  return (
    <div className="command-controls">
      <div className="scenario-bar" role="group" aria-label="Matchday Scenario">
        {Object.values(SCENARIOS).map(s => {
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
          <span className="sim-clock-meta">{`TICK #${tickCount}`}</span>
        </div>

        <button
          type="button"
          onClick={onPlayPause}
          aria-label={isPaused ? 'Resume simulation' : 'Pause simulation'}
          title={isPaused ? 'Resume simulation' : 'Pause simulation'}
          className="icon-btn primary"
        >
          {isPaused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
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
          title="Reset simulation to zero state (preserves resolved alert trail)"
          className="icon-btn"
        >
          <RotateCcw size={14} />
        </button>

        <span className={`status-pill ${isEvac ? 'evac' : isPaused ? 'paused' : 'live'}`}>
          <span className={`status-dot ${isPaused ? '' : 'pulse'}`} />
          {isEvac ? 'Evac' : isPaused ? 'Paused' : 'Live'}
        </span>
      </div>
    </div>
  );
}
