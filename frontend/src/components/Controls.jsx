import React from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { SCENARIOS } from '../engine/simulation';

export default function Controls({ scenario, speed, onScenarioChange, onSpeedChange, onPlayPause, isPaused, onReset }) {
  return (
    <div className="flex flex-col gap-4 bg-slate-900/50 p-6 rounded-2xl border border-white/5 backdrop-blur-xl">
      <div className="flex flex-col gap-2">
        <label htmlFor="scenario-select" className="text-xs font-bold text-slate-500 uppercase tracking-widest">
          Matchday Scenario
        </label>
        <select
          id="scenario-select"
          value={scenario}
          onChange={(e) => onScenarioChange(e.target.value)}
          className="bg-slate-800 text-slate-200 border border-white/10 rounded-lg p-2 focus:ring-2 outline-none cursor-pointer"
        >
          {Object.values(SCENARIOS).map(s => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      <div className="flex items-center justify-between gap-4 mt-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onPlayPause}
            aria-label={isPaused ? 'Resume simulation' : 'Pause simulation'}
            title={isPaused ? 'Resume' : 'Pause'}
            className="w-10 h-10 flex items-center justify-center rounded-full bg-indigo-600 hover:bg-indigo-500 transition-colors shadow-lg shadow-indigo-500/20"
          >
            {isPaused ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}
          </button>
          <button
            type="button"
            onClick={onReset}
            aria-label="Reset simulation"
            title="Reset simulation"
            className="w-10 h-10 flex items-center justify-center rounded-full bg-slate-800 hover:bg-slate-700 transition-colors border border-white/5"
          >
            <RotateCcw size={18} />
          </button>
        </div>

        <div className="flex bg-slate-800 rounded-lg p-1 border border-white/5" role="group" aria-label="Simulation speed">
          {[1, 2, 5].map(s => (
            <button
              type="button"
              key={s}
              onClick={() => onSpeedChange(s)}
              aria-pressed={speed === s}
              className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${speed === s ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
            >
              {s}x
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
