import React from 'react';
import {
  DENSITY_CRITICAL_THRESHOLD,
  DENSITY_WARNING_THRESHOLD,
  getDensityBand,
  getZoneDensity
} from '../engine/simulation';

export default function TelemetryTrend({ history = [], zones = [], selectedId = null, onSelectZone }) {
  const points = Array.isArray(history) && history.length > 0
    ? history
    : [{ tick: 0, attendance: 0, peakDensity: 0, avgWait: 0, maxWait: 0 }];

  const width = 340;
  const height = 112;
  const padL = 30;
  const padR = 10;
  const padT = 10;
  const padB = 20;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxObserved = Math.max(4.5, ...points.map(p => Number(p.peakDensity) || 0));
  const yScale = (val) => padT + innerH - (Math.min(maxObserved, Math.max(0, val)) / maxObserved) * innerH;
  const xScale = (idx) => points.length <= 1 ? padL + innerW : padL + (idx / (points.length - 1)) * innerW;

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(p.peakDensity).toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${xScale(points.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xScale(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;

  const latestPeak = points[points.length - 1]?.peakDensity || 0;
  const latestBand = getDensityBand(latestPeak);
  const firstTick = points[0]?.tick ?? 0;
  const lastTick = points[points.length - 1]?.tick ?? 0;

  return (
    <div className="telemetry-subgrid">
      {/* Deterministic Peak Density Sparkline */}
      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">Peak Density Trend</span>
          <span className={`kpi-badge ${latestBand.key}`}>
            {`${latestPeak.toFixed(2)} pax/m²`}
          </span>
        </div>
        <div className="panel-body">
          <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Peak crowd density trend over simulation ticks">
            {/* Threshold guide lines */}
            <line
              x1={padL}
              y1={yScale(DENSITY_CRITICAL_THRESHOLD)}
              x2={width - padR}
              y2={yScale(DENSITY_CRITICAL_THRESHOLD)}
              stroke="#DC2626"
              strokeWidth="1"
              strokeDasharray="4 3"
              opacity="0.8"
            />
            <line
              x1={padL}
              y1={yScale(DENSITY_WARNING_THRESHOLD)}
              x2={width - padR}
              y2={yScale(DENSITY_WARNING_THRESHOLD)}
              stroke="#D97706"
              strokeWidth="1"
              strokeDasharray="4 3"
              opacity="0.65"
            />
            <line
              x1={padL}
              y1={padT + innerH}
              x2={width - padR}
              y2={padT + innerH}
              stroke="#334155"
              strokeWidth="1"
            />

            {/* Y-axis labels */}
            <g fontFamily="JetBrains Mono, monospace" fontSize="8.5" fill="#94A3B8" textAnchor="end">
              <text x={padL - 4} y={yScale(DENSITY_CRITICAL_THRESHOLD) + 3} fill="#FCA5A5">3.5</text>
              <text x={padL - 4} y={yScale(DENSITY_WARNING_THRESHOLD) + 3} fill="#FCD34D">2.0</text>
              <text x={padL - 4} y={padT + innerH + 3}>0.0</text>
            </g>

            {/* Area & Line */}
            <path d={areaPath} fill={latestBand.color} opacity="0.14" />
            <path d={linePath} fill="none" stroke={latestBand.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />

            {/* Latest point marker */}
            <circle
              cx={xScale(points.length - 1)}
              cy={yScale(latestPeak)}
              r="3.2"
              fill={latestBand.color}
              stroke="#090D16"
              strokeWidth="1.2"
            />

            {/* X-axis tick range */}
            <g fontFamily="JetBrains Mono, monospace" fontSize="8.5" fill="#64748B">
              <text x={padL} y={height - 4}>{`T#${firstTick}`}</text>
              <text x={width - padR} y={height - 4} textAnchor="end">{`T#${lastTick}`}</text>
            </g>
          </svg>
        </div>
      </div>

      {/* Zone Density Matrix (Clickable quick jump) */}
      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">Sector Density Matrix</span>
          <span className="panel-subtitle">pax/m² · net flow</span>
        </div>
        <div className="panel-body">
          <div className="zone-matrix">
            {zones.map(zone => {
              const density = getZoneDensity(zone);
              const band = getDensityBand(density);
              const barPct = Math.min(100, Math.round((density / 4.2) * 100));
              const isSelected = selectedId === zone.id;
              const net = Number(zone.netFlow) || 0;
              return (
                <button
                  type="button"
                  key={zone.id}
                  onClick={() => onSelectZone?.(zone.id)}
                  className={`zone-row ${isSelected ? 'selected' : ''}`}
                >
                  <span className="zone-row-name">{zone.name}</span>
                  <div className="meter-track">
                    <div className="meter-fill" style={{ width: `${barPct}%`, backgroundColor: band.color }} />
                  </div>
                  <span className="zone-row-val" style={{ color: density > DENSITY_CRITICAL_THRESHOLD ? '#FCA5A5' : '#F8FAFC' }}>
                    {density.toFixed(2)}
                  </span>
                  <span className="zone-row-flow">
                    {net > 0 ? `+${net}` : net}/m
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
