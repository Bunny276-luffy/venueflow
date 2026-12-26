import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Minus,
  ShieldOff,
  ArrowRight,
  LogOut,
  Zap,
  Sliders
} from 'lucide-react';
import {
  MAX_LANES_PER_GATE,
  RELIEF_TURNSTILE_LANES,
  THROUGHPUT_PER_LANE,
  getDensityBand,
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
  onOpenReliefTurnstiles,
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

  if (!selectedItem || !selectedItem.id) {
    return (
      <div className="panel">
        <div className="panel-header">
          <div className="panel-title-group">
            <Sliders size={13} color="#94A3B8" />
            <span className="panel-title">Zone / Gate Drill-Down</span>
          </div>
          <span className="panel-subtitle">No Selection</span>
        </div>
        <div className="panel-body">
          <div className="empty-state" style={{ padding: '18px 8px' }}>
            <span style={{ fontSize: 11, color: '#94A3B8' }}>
              Select any stadium bowl sector or perimeter gate on the map to inspect real-time metrics and deploy mitigation controls.
            </span>
          </div>
        </div>
      </div>
    );
  }

  const throughput = isGate ? getGateThroughput(selectedItem) : 0;
  const waitTime = isGate ? getGateWaitTime(selectedItem) : 0;
  const waitLabel = !Number.isFinite(waitTime) ? 'BLOCKED' : `${Math.round(waitTime)} min`;
  const density = isGate ? 0 : getZoneDensity(selectedItem);
  const band = isGate ? null : getDensityBand(density);
  const occupancyPct = !isGate && selectedItem.capacity > 0
    ? Math.round((selectedItem.pax / selectedItem.capacity) * 100)
    : 0;
  const netFlow = !isGate ? (Number(selectedItem.netFlow) || 0) : 0;

  return (
    <div className="panel">
      <div className="panel-header">
        <div className="panel-title-group">
          <Sliders size={13} color="#60A5FA" />
          <span className="panel-title">{isGate ? 'Gate Control' : 'Zone Control'}</span>
          <span className="panel-subtitle" style={{ color: '#F8FAFC', fontWeight: 600 }}>
            {selectedItem.name}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {isGate ? (
            <span className={`kpi-badge ${selectedItem.status === 'Open' && selectedItem.lanes > 0 ? 'safe' : 'critical'}`}>
              {selectedItem.status}
            </span>
          ) : (
            <span className={`kpi-badge ${band.key}`}>{`${band.shortLabel} · ${band.fruin}`}</span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close operator drawer"
            className="icon-btn"
            style={{ width: 24, height: 24 }}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="panel-body">
        {isGate ? (
          <>
            <div className="inspector-grid">
              <div className="inspector-metric">
                <span className="inspector-metric-label">Queue Length (L)</span>
                <span className="inspector-metric-value">{selectedItem.queue.toLocaleString()}</span>
                <span className="inspector-metric-sub">{`Arrival: ${selectedItem.arrivalRate || 0} pax/min`}</span>
              </div>
              <div className="inspector-metric">
                <span className="inspector-metric-label">Est. Wait (W)</span>
                <span className="inspector-metric-value" style={{ color: !Number.isFinite(waitTime) || waitTime > 15 ? '#FCA5A5' : '#F8FAFC' }}>
                  {waitLabel}
                </span>
                <span className="inspector-metric-sub">{`Throughput: ${throughput} pax/min`}</span>
              </div>
              <div className="inspector-metric">
                <span className="inspector-metric-label">Active Lanes</span>
                <span className="inspector-metric-value">{`${selectedItem.lanes} / ${MAX_LANES_PER_GATE}`}</span>
                <span className="inspector-metric-sub">{`${THROUGHPUT_PER_LANE} pax/min per lane`}</span>
              </div>
              <div className="inspector-metric">
                <span className="inspector-metric-label">Last Tick Served</span>
                <span className="inspector-metric-value">{selectedItem.servedLastTick || 0}</span>
                <span className="inspector-metric-sub">{`Relief added: +${selectedItem.reliefLanesAdded || 0}L`}</span>
              </div>
            </div>

            <div className="action-stack">
              <button
                type="button"
                disabled={selectedItem.lanes >= MAX_LANES_PER_GATE && selectedItem.status === 'Open'}
                onClick={() => onOpenReliefTurnstiles?.(selectedItem.id, RELIEF_TURNSTILE_LANES)}
                className="ops-btn blue"
              >
                <Zap size={13} />
                {`Open Relief Turnstiles (+${RELIEF_TURNSTILE_LANES} Lanes)`}
              </button>
              <div className="action-row">
                <button
                  type="button"
                  disabled={selectedItem.lanes >= MAX_LANES_PER_GATE}
                  onClick={() => onUpdateGate(selectedItem.id, { lanes: selectedItem.lanes + 1 })}
                  className="ops-btn green"
                >
                  <Plus size={13} />
                  Open Auxiliary Lane
                </button>
                <button
                  type="button"
                  disabled={selectedItem.lanes <= 0}
                  onClick={() => onUpdateGate(selectedItem.id, { lanes: selectedItem.lanes - 1 })}
                  className="ops-btn amber"
                >
                  <Minus size={13} />
                  Close Turnstile Lane
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateGate(selectedItem.id, {
                    status: selectedItem.status === 'Open' ? 'Closed' : 'Open'
                  })
                }
                className={`ops-btn ${selectedItem.status === 'Open' ? 'red' : 'green'}`}
              >
                <ShieldOff size={13} />
                {selectedItem.status === 'Open' ? 'Emergency Close' : 'Reopen Gate'}
              </button>
            </div>

            <div className="formula-note">
              {`Little's Law: W = ${selectedItem.queue} / ${throughput || 0} = ${Number.isFinite(waitTime) ? waitTime.toFixed(1) + ' min' : 'BLOCKED'}  ·  Tick #${tickCount}`}
            </div>
          </>
        ) : (
          <>
            <div className="inspector-grid">
              <div className="inspector-metric">
                <span className="inspector-metric-label">Density</span>
                <span className="inspector-metric-value" style={{ color: density > 3.5 ? '#FCA5A5' : '#F8FAFC' }}>
                  {`${density.toFixed(2)}`}
                </span>
                <span className="inspector-metric-sub">{`pax/m² · ${selectedItem.area.toLocaleString()} m²`}</span>
              </div>
              <div className="inspector-metric">
                <span className="inspector-metric-label">Occupancy</span>
                <span className="inspector-metric-value">{`${occupancyPct}%`}</span>
                <span className="inspector-metric-sub">{`${selectedItem.pax.toLocaleString()} / ${selectedItem.capacity.toLocaleString()}`}</span>
              </div>
              <div className="inspector-metric">
                <span className="inspector-metric-label">Inflow / Outflow</span>
                <span className="inspector-metric-value" style={{ fontSize: 13 }}>
                  {`+${selectedItem.inflow || 0} / -${selectedItem.outflow || 0}`}
                </span>
                <span className="inspector-metric-sub">pax/min</span>
              </div>
              <div className="inspector-metric">
                <span className="inspector-metric-label">Net Flow</span>
                <span
                  className="inspector-metric-value"
                  style={{ color: netFlow > 0 ? '#FCD34D' : netFlow < 0 ? '#86EFAC' : '#94A3B8' }}
                >
                  {`${netFlow > 0 ? '+' : ''}${netFlow}`}
                </span>
                <span className="inspector-metric-sub">pax/min delta</span>
              </div>
            </div>

            <div className="action-stack">
              <div>
                <label htmlFor="divert-target" className="field-label">
                  Diversion Target Zone
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <select
                    id="divert-target"
                    value={targetZoneId}
                    onChange={(e) => setTargetZoneId(e.target.value)}
                    className="ops-select"
                  >
                    {adjacentZones.map(z => (
                      <option key={z.id} value={z.id}>{z.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={selectedItem.pax <= 0 || !targetZoneId}
                    onClick={() => onDivertFlow?.(selectedItem.id, targetZoneId)}
                    className="ops-btn blue"
                    style={{ flexShrink: 0 }}
                  >
                    <ArrowRight size={13} />
                    Redirect Flow (25%)
                  </button>
                </div>
              </div>
              <button
                type="button"
                disabled={selectedItem.pax <= 0}
                onClick={() => onTriggerEgress?.(selectedItem.id)}
                className="ops-btn red"
              >
                <LogOut size={13} />
                Trigger Local Egress (50%)
              </button>
            </div>

            <div className="formula-note">
              {`D = ${selectedItem.pax} / ${selectedItem.area} m² = ${density.toFixed(2)} pax/m²  ·  Tick #${tickCount}${lastActionAt ? `  ·  Action ${lastActionAt}` : ''}`}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
