import React from 'react';
import { Lock, AlertOctagon, ShieldCheck, Clock, Users } from 'lucide-react';
import { ANOMALIES, TACTICAL_LEVERS, TICK_DURATION_SEC, roundTo50 } from '../engine/simulation';

function formatLagSec(ticks) {
  const sec = Math.max(0, Math.round((Number(ticks) || 0) * TICK_DURATION_SEC));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export default function TacticalOpsPanel({
  stadiumMeta = null,
  anomalies = {},
  tactics = {},
  inTransitCount = 0,
  onToggleAnomaly,
  onToggleTactic,
  compactMode = false,
}) {
  const isExact = Boolean(stadiumMeta?.isExactOsmTopology);

  if (compactMode) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title-group">
              <ShieldCheck size={14} color="var(--color-green)" />
              <span className="panel-title">Staff Tactics</span>
            </div>
            {inTransitCount > 0 && (
              <span className="kpi-badge elevated" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Users size={12} /> {`~${roundTo50(inTransitCount).toLocaleString()} walking`}
              </span>
            )}
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '10px 12px' }}>
            {TACTICAL_LEVERS.map(lever => {
              const st = tactics?.[lever.id] || { status: 'idle', remainingLagTicks: 0 };
              const isDeploying = st.status === 'deploying';
              const isActive = st.status === 'active';
              return (
                <button
                  type="button" key={lever.id} onClick={() => onToggleTactic?.(lever.id)}
                  aria-pressed={isDeploying || isActive}
                  className={`tactic-btn ${isActive ? 'active' : isDeploying ? 'deploying' : ''}`}
                  title={`${lever.description} (Setup lag: ${((lever.deployLagTicks * TICK_DURATION_SEC) / 60).toFixed(1)} min)`}
                >
                  <div style={{ textAlign: 'left', minWidth: 0 }}>
                    <div className="tactic-btn-title">{lever.shortLabel}</div>
                    <div className="tactic-btn-sub">{lever.impactSummary}</div>
                  </div>
                  {isActive && <span className="kpi-badge safe">Active</span>}
                  {isDeploying && (
                    <span className="kpi-badge elevated" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <Clock size={12} /> {formatLagSec(st.remainingLagTicks)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div className="panel-title-group">
              <AlertOctagon size={14} color="var(--color-amber)" />
              <span className="panel-title">Disruptions</span>
            </div>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '10px 12px' }}>
            {ANOMALIES.map(anom => {
              const active = Boolean(anomalies?.[anom.id]?.active);
              return (
                <button
                  type="button" key={anom.id} onClick={() => onToggleAnomaly?.(anom.id, !active)}
                  aria-pressed={active} className={`anomaly-btn ${active ? 'active' : ''}`} title={anom.description}
                >
                  <span className="anomaly-btn-main">{anom.shortLabel || anom.label}</span>
                  <span className={`kpi-badge ${active ? 'critical' : 'neutral'}`}>{active ? 'Active' : 'Trigger'}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <div className="panel-title-group">
          <Lock size={14} color="var(--color-blue)" />
          <span className="panel-title">Fixed Venue Geography</span>
        </div>
        <span className={`kpi-badge ${isExact ? 'safe' : 'elevated'}`}>
          {isExact ? 'Exact OSM' : 'Capacity-Scaled'}
        </span>
      </div>
      <div className="panel-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
        <div className="geo-spec-row">
          <span className="geo-spec-label">Venue</span>
          <span className="geo-spec-value" title={stadiumMeta?.name}>{stadiumMeta?.name || 'Selected'}</span>
        </div>
        <div className="geo-spec-row">
          <span className="geo-spec-label">Seating / Safe</span>
          <span className="geo-spec-value">{`${Number(stadiumMeta?.seating_capacity || 0).toLocaleString()} / ${Number(stadiumMeta?.safe_operational_capacity || 0).toLocaleString()}`}</span>
        </div>
        <div className="geo-spec-row">
          <span className="geo-spec-label">Footprint</span>
          <span className="geo-spec-value">{stadiumMeta?.polygon_area_m2 ? `${Math.round(stadiumMeta.polygon_area_m2).toLocaleString()} m²` : 'Unmapped'}</span>
        </div>
        <div className="geo-spec-row">
          <span className="geo-spec-label">OSM / Gates</span>
          <span className="geo-spec-value">{`${stadiumMeta?.osm_id || 'Unmapped'} · ${stadiumMeta?.mapped_gates_total ?? 'N/A'}`}</span>
        </div>
      </div>
    </div>
  );
}
