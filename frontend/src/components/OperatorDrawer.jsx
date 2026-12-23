import React, { useState, useEffect } from 'react';
import { X, ArrowRightCircle, MinusCircle, ShieldOff, Users, Sliders } from 'lucide-react';
import {
  MAX_LANES_PER_GATE,
  THROUGHPUT_PER_LANE,
  getGateThroughput,
  getGateWaitTime,
  getZoneDensity
} from '../engine/simulation';

export default function OperatorDrawer({
  selectedItem,
  zones = [],
  tickCount = 0,
  lastActionAt = null,
  onUpdateGate,
  onDivertFlow,
  onTriggerEgress,
  onClose
}) {
  const isGate = Boolean(selectedItem?.id?.startsWith('gate'));
  const adjacentZones = zones.filter(z => z.id !== selectedItem?.id);
  const [targetZoneId, setTargetZoneId] = useState(adjacentZones[0]?.id || '');

  useEffect(() => {
    if (!isGate && selectedItem?.id) {
      const firstValid = zones.find(z => z.id !== selectedItem.id);
      if (firstValid && !zones.some(z => z.id === targetZoneId && z.id !== selectedItem.id)) {
        setTargetZoneId(firstValid.id);
      }
    }
  }, [isGate, selectedItem?.id, zones, targetZoneId]);

  if (!selectedItem || !selectedItem.id) return null;

  const throughput = isGate ? getGateThroughput(selectedItem) : 0;
  const waitTime = isGate ? getGateWaitTime(selectedItem) : 0;
  const waitLabel = !Number.isFinite(waitTime) ? 'Blocked' : `${Math.round(waitTime)}m`;
  const density = isGate ? null : getZoneDensity(selectedItem);
  const occupancyPct = !isGate && selectedItem.capacity > 0
    ? Math.round((selectedItem.pax / selectedItem.capacity) * 100)
    : 0;

  return (
    <div className="fixed inset-y-0 right-0 w-80 bg-[#0F172A] border-l border-white/10 shadow-2xl z-50 p-6 flex flex-col gap-6 animate-in slide-in-from-right duration-300 overflow-y-auto custom-scrollbar">
      <div className="flex justify-between items-center">
        <div className="flex flex-col">
          <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-widest">
            {isGate ? 'Gate Control' : 'Zone Control'}
          </span>
          <h2 className="text-lg font-bold text-slate-100">{selectedItem.name}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close operator drawer"
          className="p-2 hover:bg-white/5 rounded-lg text-slate-500 hover:text-white"
        >
          <X size={20} />
        </button>
      </div>

      <div className="bg-slate-800/50 rounded-xl p-4 border border-white/5">
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col">
            <span className="text-[10px] text-slate-500 uppercase">Current Load</span>
            <span className="text-lg font-bold text-slate-200">
              {isGate ? selectedItem.queue.toLocaleString() : selectedItem.pax.toLocaleString()}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-[10px] text-slate-500 uppercase">{isGate ? 'Est. Wait' : 'Density'}</span>
            <span className="text-lg font-bold text-slate-200">
              {isGate ? waitLabel : (
                <>
                  {density.toFixed(2)} <small className="text-[8px]">pax/m²</small>
                </>
              )}
            </span>
          </div>
          {isGate ? (
            <>
              <div className="flex flex-col">
                <span className="text-[10px] text-slate-500 uppercase">Lanes / Status</span>
                <span className="text-xs font-bold text-slate-200">
                  {selectedItem.lanes} &bull; {selectedItem.status}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] text-slate-500 uppercase">Throughput</span>
                <span className="text-xs font-bold text-emerald-400">
                  {throughput} pax/min
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col">
                <span className="text-[10px] text-slate-500 uppercase">Capacity</span>
                <span className="text-xs font-bold text-slate-200">
                  {selectedItem.capacity.toLocaleString()} pax
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] text-slate-500 uppercase">Occupancy</span>
                <span className="text-xs font-bold text-indigo-400">
                  {occupancyPct}%
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
          <Sliders size={14} /> Tactical Interventions
        </h3>

        {isGate ? (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={selectedItem.lanes >= MAX_LANES_PER_GATE}
              onClick={() => onUpdateGate(selectedItem.id, { lanes: selectedItem.lanes + 1 })}
              className="flex items-center justify-between p-4 bg-slate-800 hover:bg-slate-700 rounded-xl border border-white/5 text-sm transition-all"
            >
              <div className="flex flex-col items-start">
                <span className="font-bold">Open Auxiliary Lane</span>
                <span className="text-[10px] text-slate-500">
                  Increase throughput (+{THROUGHPUT_PER_LANE} pax/min)
                </span>
              </div>
              <ArrowRightCircle size={18} className="text-emerald-500" />
            </button>
            <button
              type="button"
              disabled={selectedItem.lanes <= 0}
              onClick={() => onUpdateGate(selectedItem.id, { lanes: selectedItem.lanes - 1 })}
              className="flex items-center justify-between p-4 bg-slate-800 hover:bg-slate-700 rounded-xl border border-white/5 text-sm transition-all"
            >
              <div className="flex flex-col items-start">
                <span className="font-bold">Close Turnstile Lane</span>
                <span className="text-[10px] text-slate-500">
                  Reduce throughput (-{THROUGHPUT_PER_LANE} pax/min)
                </span>
              </div>
              <MinusCircle size={18} className="text-amber-500" />
            </button>
            <button
              type="button"
              onClick={() => onUpdateGate(selectedItem.id, { status: selectedItem.status === 'Open' ? 'Closed' : 'Open' })}
              className={`flex items-center justify-between p-4 ${selectedItem.status === 'Open' ? 'bg-red-500/10 hover:bg-red-500/20' : 'bg-emerald-500/10 hover:bg-emerald-500/20'} rounded-xl border border-white/5 text-sm transition-all`}
            >
              <div className="flex flex-col items-start">
                <span className="font-bold">{selectedItem.status === 'Open' ? 'Emergency Close' : 'Reopen Gate'}</span>
                <span className="text-[10px] text-slate-500">Immediate state override</span>
              </div>
              <ShieldOff size={18} className={selectedItem.status === 'Open' ? 'text-red-500' : 'text-emerald-500'} />
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <label htmlFor="divert-target" className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                Diversion Target Zone
              </label>
              <select
                id="divert-target"
                value={targetZoneId}
                onChange={(e) => setTargetZoneId(e.target.value)}
                className="bg-slate-800 text-slate-200 border border-white/10 rounded-lg p-2 text-xs outline-none cursor-pointer"
              >
                {adjacentZones.map(z => (
                  <option key={z.id} value={z.id}>{z.name}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={selectedItem.pax <= 0 || !targetZoneId}
                onClick={() => onDivertFlow?.(selectedItem.id, targetZoneId)}
                className="flex items-center justify-between p-4 bg-slate-800 hover:bg-slate-700 rounded-xl border border-white/5 text-sm transition-all"
              >
                <div className="flex flex-col items-start">
                  <span className="font-bold">Redirect Flow (25%)</span>
                  <span className="text-[10px] text-slate-500">Route spectators to selected zone</span>
                </div>
                <ArrowRightCircle size={18} className="text-indigo-500" />
              </button>
            </div>
            <button
              type="button"
              disabled={selectedItem.pax <= 0}
              onClick={() => onTriggerEgress?.(selectedItem.id)}
              className="flex items-center justify-between p-4 bg-red-500/10 hover:bg-red-500/20 rounded-xl border border-white/5 text-sm transition-all"
            >
              <div className="flex flex-col items-start">
                <span className="font-bold text-red-500">Trigger Local Egress</span>
                <span className="text-[10px] text-slate-500">Evacuate 50% via emergency exits</span>
              </div>
              <Users size={18} className="text-red-500" />
            </button>
          </div>
        )}
      </div>

      <div className="mt-auto pt-6 border-t border-white/5">
        <div className="text-[10px] text-slate-500 font-mono">
          OPERATOR ID: VF-9942 <br />
          SIM TICK: #{tickCount} <br />
          LAST ACTION: {lastActionAt || 'NONE'}
        </div>
      </div>
    </div>
  );
}
