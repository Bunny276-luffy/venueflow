import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Minus,
  ShieldOff,
  ArrowRight,
  LogOut,
  Zap,
  Sliders,
  Lock,
  Info,
} from 'lucide-react';
import {
  MAX_LANES_PER_GATE,
  RELIEF_TURNSTILE_LANES,
  THROUGHPUT_PER_LANE,
  getGateThroughput,
  getGateWaitTime,
  getZoneDensity,
} from '../engine/simulation';
import { formatBottleneckCountdown, getCrowdDensityPlain, getCrowdPushRiskPlain } from '../utils/risk_labels';

export default function OperatorDrawer({
  selectedItem,
  zones = [],
  tickCount = 0,
  lastActionAt = null,
  onUpdateGate,
  onOpenReliefTurnstiles,
  onDivertFlow,
  onTriggerEgress,
  onClose,
}) {
  const isGate = Boolean(selectedItem?.id?.startsWith('gate'));
  const isZoneEx = selectedItem?.ring === 'zone_ex';
  const adjacentZones = zones.filter(z => z.id !== selectedItem?.id);
  const [targetZoneId, setTargetZoneId] = useState(adjacentZones[0]?.id || '');
  const [showFormula, setShowFormula] = useState(false);

  useEffect(() => {
    if (!isGate && !isZoneEx && selectedItem?.id) {
      const firstValid = zones.find(z => z.id !== selectedItem.id);
      if (firstValid && !zones.some(z => z.id === targetZoneId && z.id !== selectedItem.id)) {
        setTargetZoneId(firstValid.id);
      }
    }
  }, [isGate, isZoneEx, selectedItem?.id, zones, targetZoneId]);

  if (!selectedItem || !selectedItem.id) {
    return (
      <div className="panel">
        <div className="panel-header">
          <div className="panel-title-group">
            <Sliders size={14} color="var(--text-muted)" />
            <span className="panel-title">Zone / Gate Inspector</span>
          </div>
          <span className="panel-subtitle">No Selection</span>
        </div>
        <div className="panel-body">
          <div className="empty-state">
            Click any exterior approach, gate, or stadium section on the map or table to inspect crowd density and open relief lanes.
          </div>
        </div>
      </div>
    );
  }

  const maxLanes = selectedItem.maxLanes || MAX_LANES_PER_GATE;
  const throughput = isGate ? getGateThroughput(selectedItem) : 0;
  const waitTime = isGate ? getGateWaitTime(selectedItem) : 0;
  const waitLabel = !Number.isFinite(waitTime) ? 'BLOCKED' : `${Math.round(waitTime)} min`;
  const density = isGate ? 0 : getZoneDensity(selectedItem);
  const dPlain = isGate ? null : getCrowdDensityPlain(density);
  const pPlain = isGate ? null : getCrowdPushRiskPlain(selectedItem.helbingPressure || 0);
  const ttcInfo = isGate ? null : formatBottleneckCountdown(selectedItem.ttcMinutes);
  const occupancyPct = !isGate && selectedItem.capacity > 0
    ? Math.round((selectedItem.pax / selectedItem.capacity) * 100)
    : 0;

  return (
    <div className="panel">
      <div className="panel-header">
        <div className="panel-title-group">
          <Sliders size={14} color="var(--color-blue)" />
          <span className="panel-title">
            {isGate ? 'Gate Control' : isZoneEx ? 'Exterior Approach' : 'Stadium Zone'}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {isGate ? (
            <span className={`kpi-badge ${selectedItem.status === 'Open' && selectedItem.lanes > 0 && !selectedItem.spillbackBlocked ? 'safe' : 'critical'}`}>
              {selectedItem.spillbackBlocked ? 'Backed Up' : selectedItem.qrDegraded ? 'Scanner Fault' : selectedItem.status}
            </span>
          ) : (
            <span className={`kpi-badge ${dPlain.key}`}>{dPlain.label}</span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close operator drawer"
            className="icon-btn"
            style={{ width: 26, height: 26 }}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="panel-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text-primary)' }}>{selectedItem.name}</div>
          {!isGate && (
            <button
              type="button"
              className="ops-btn sm"
              onClick={() => setShowFormula(prev => !prev)}
              aria-expanded={showFormula}
            >
              <Info size={12} />
              {showFormula ? 'Hide Details' : 'Physics Details'}
            </button>
          )}
        </div>

        {isGate ? (
          <>
            <div className="inspector-grid">
              <div className="inspector-metric">
                <span className="inspector-metric-label">Waiting Outside</span>
                <span className="inspector-metric-value">{selectedItem.queue.toLocaleString()}</span>
                <span className="inspector-metric-sub">{`Arriving: ${selectedItem.arrivalRate || 0} people/min`}</span>
              </div>
              <div className="inspector-metric">
                <span className="inspector-metric-label">Estimated Wait</span>
                <span className="inspector-metric-value" style={{ color: !Number.isFinite(waitTime) || waitTime > 15 ? 'var(--color-red)' : 'var(--text-primary)' }}>
                  {waitLabel}
                </span>
                <span className="inspector-metric-sub">{`Processing: ${throughput} people/min`}</span>
              </div>
              <div className="inspector-metric">
                <span className="inspector-metric-label">Open Turnstiles</span>
                <span className="inspector-metric-value">{`${selectedItem.lanes} / ${maxLanes}`}</span>
                <span className="inspector-metric-sub">{`Cap: ${THROUGHPUT_PER_LANE}/min per lane`}</span>
              </div>
              <div className="inspector-metric">
                <span className="inspector-metric-label">Entered Last Step</span>
                <span className="inspector-metric-value">{selectedItem.servedLastTick || 0}</span>
                <span className="inspector-metric-sub">{`Tier: ${selectedItem.tierAccess || 'General'}`}</span>
              </div>
            </div>

            <div className="action-stack">
              <button
                type="button"
                disabled={selectedItem.lanes >= maxLanes && selectedItem.status === 'Open' && !selectedItem.qrDegraded}
                onClick={() => onOpenReliefTurnstiles?.(selectedItem.id, RELIEF_TURNSTILE_LANES)}
                className="ops-btn blue"
              >
                <Zap size={13} />
                {`Queue Relief Lanes (+${RELIEF_TURNSTILE_LANES}, 2.0 min lag)`}
              </button>
              <div className="action-row">
                <button
                  type="button"
                  disabled={selectedItem.lanes >= maxLanes}
                  onClick={() => onUpdateGate(selectedItem.id, { lanes: selectedItem.lanes + 1, status: 'Open' })}
                  className="ops-btn green"
                >
                  <Plus size={13} />
                  Open Lane
                </button>
                <button
                  type="button"
                  disabled={selectedItem.lanes <= 0}
                  onClick={() => onUpdateGate(selectedItem.id, { lanes: selectedItem.lanes - 1 })}
                  className="ops-btn amber"
                >
                  <Minus size={13} />
                  Close Lane
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateGate(selectedItem.id, {
                    status: selectedItem.status === 'Open' ? 'Closed' : 'Open',
                  })
                }
                className={`ops-btn ${selectedItem.status === 'Open' ? 'red' : 'green'}`}
              >
                <ShieldOff size={13} />
                {selectedItem.status === 'Open' ? 'Lock Gate' : 'Open Closed Gate'}
              </button>
            </div>

            <div className="formula-note" style={{ marginTop: 8 }}>
              {`Outer waiting buffer: ${selectedItem.bufferArea || 200} m² · Step #${tickCount}`}
            </div>
          </>
        ) : (
          <>
            <div className="inspector-grid">
              <div className="inspector-metric">
                <span className="inspector-metric-label">Crowding Level</span>
                <span className="inspector-metric-value" style={{ color: dPlain.color }}>
                  {`${density.toFixed(2)} /m²`}
                </span>
                <span className="inspector-metric-sub">{`${selectedItem.pax.toLocaleString()} people · ${occupancyPct}% full`}</span>
              </div>
              <div className="inspector-metric">
                <span className="inspector-metric-label">Walking Speed</span>
                <span className="inspector-metric-value" style={{ color: 'var(--color-blue)' }}>
                  {`${(selectedItem.vPred ?? 1.0).toFixed(2)} m/s`}
                </span>
                <span className="inspector-metric-sub">{`Free-flow ref: ${(selectedItem.vBaseline ?? 1.1).toFixed(2)} m/s`}</span>
              </div>
              <div className="inspector-metric">
                <span className="inspector-metric-label">Crowd Push Risk</span>
                <span className="inspector-metric-value" style={{ color: pPlain.color, fontSize: 14 }}>
                  {pPlain.label}
                </span>
                <span className="inspector-metric-sub">{pPlain.hint}</span>
              </div>
              <div className="inspector-metric">
                <span className="inspector-metric-label">Time Until Bottleneck</span>
                <span className="inspector-metric-value" style={{ color: ttcInfo.color, fontSize: 14 }}>
                  {ttcInfo.headline}
                </span>
                <span className="inspector-metric-sub">{ttcInfo.sub}</span>
              </div>
            </div>

            {showFormula && (
              <div className="physics-popover" role="region" aria-label="Physics formula details">
                <div><strong>Jostling Pressure (P):</strong> {`${density.toFixed(2)} × ${(selectedItem.varVPred ?? 0).toFixed(3)} = ${(selectedItem.helbingPressure ?? 0).toFixed(3)}`}</div>
                <div><strong>90% Conformal Var(v) Bound:</strong> {`≤ ${(selectedItem.varVUpper90 ?? 0).toFixed(3)} m²/s²`}</div>
                <div><strong>Bottleneck Efficiency:</strong> {`${((selectedItem.throughputEta ?? 1) * 100).toFixed(0)}% of free flow`}</div>
                <div><strong>Opposing Flow Index:</strong> {`${(selectedItem.counterFlowIdx ?? 0).toFixed(2)} (0 = one-way, 1 = opposing)`}</div>
                <div><strong>Surge Probability (+5s):</strong> {`${Math.round((selectedItem.crushSurgeProb ?? 0) * 100)}%`}</div>
              </div>
            )}

            {isZoneEx ? (
              <div className="formula-note" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Lock size={13} color="var(--color-blue)" />
                <span>Fixed exterior transit/road asset. Use Staff Tactics to hold or reroute incoming crowds.</span>
              </div>
            ) : (
              <div className="action-stack">
                <div>
                  <label htmlFor="divert-target" className="field-label">
                    Redirect 25% of Crowd To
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
                      Redirect (25%)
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
                  Emergency Clear Section (50%)
                </button>
              </div>
            )}

            {lastActionAt && (
              <div className="formula-note" style={{ marginTop: 8 }}>{`Step #${tickCount} · Last action ${lastActionAt}`}</div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
