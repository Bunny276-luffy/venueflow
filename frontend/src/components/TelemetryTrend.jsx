import React from 'react';
import {
  DENSITY_CRITICAL_THRESHOLD,
  DENSITY_WARNING_THRESHOLD,
  MAX_JAM_DENSITY,
  REGULATORY_CAPS,
  getDensityBand,
  getPressureBand,
  getZoneDensity,
} from '../engine/simulation';

export default function TelemetryTrend({ history = [], zones = [], zoneEx = [], selectedId = null, theme = 'light', onSelectZone }) {
  const isDark = theme === 'dark';
  const points = Array.isArray(history) && history.length > 0
    ? history
    : [{ tick: 0, attendance: 0, peakDensity: 0, peakPressure: 0, minSpeed: 1.2, avgWait: 0, maxWait: 0 }];

  const width = 620;
  const height = 148;
  const padL = 40;
  const padR = 14;
  const padT = 12;
  const padB = 24;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxObserved = Math.max(5.5, ...points.map(p => Number(p.peakDensity) || 0));
  const yScale = (val) => padT + innerH - (Math.min(maxObserved, Math.max(0, val)) / maxObserved) * innerH;
  const xScale = (idx) => points.length <= 1 ? padL + innerW : padL + (idx / (points.length - 1)) * innerW;

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(p.peakDensity).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${xScale(points.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xScale(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;

  const pMax = Math.max(REGULATORY_CAPS.helbingPressureCritical * 1.2, ...points.map(p => Number(p.peakPressure) || 0));
  const yP = (val) => padT + innerH - (Math.min(pMax, Math.max(0, val)) / pMax) * innerH;
  const pLine = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yP(p.peakPressure || 0).toFixed(1)}`)
    .join(' ');

  const latestPeak = points[points.length - 1]?.peakDensity || 0;
  const latestPressure = points[points.length - 1]?.peakPressure || 0;
  const latestBand = getDensityBand(latestPeak);
  const pBand = getPressureBand(latestPressure);
  const firstTick = points[0]?.tick ?? 0;
  const lastTick = points[points.length - 1]?.tick ?? 0;

  const allDisplayZones = [...zones, ...zoneEx];

  return (
    <div className="telemetry-stack">
      {/* Deterministic Peak Density & Push Risk Trend */}
      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">Crowding &amp; Push-Risk Trend</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <span className={`kpi-badge ${latestBand.key}`}>
              {`${latestPeak.toFixed(2)} people/m²`}
            </span>
            <span className={`kpi-badge ${pBand.key}`}>
              {pBand.label}
            </span>
          </div>
        </div>
        <div className="panel-body">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            style={{ width: '100%', height: 'auto', display: 'block' }}
            role="img"
            aria-label="Peak crowd density and push risk trend over time"
          >
            <line
              x1={padL} y1={yScale(REGULATORY_CAPS.crushHardLimit)} x2={width - padR} y2={yScale(REGULATORY_CAPS.crushHardLimit)}
              stroke="#B91C1C" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.85"
            />
            <line
              x1={padL} y1={yScale(DENSITY_CRITICAL_THRESHOLD)} x2={width - padR} y2={yScale(DENSITY_CRITICAL_THRESHOLD)}
              stroke="#C2410C" strokeWidth="1.1" strokeDasharray="5 3" opacity="0.8"
            />
            <line
              x1={padL} y1={yScale(DENSITY_WARNING_THRESHOLD)} x2={width - padR} y2={yScale(DENSITY_WARNING_THRESHOLD)}
              stroke="#B45309" strokeWidth="1.0" strokeDasharray="4 4" opacity="0.7"
            />
            <line x1={padL} y1={padT + innerH} x2={width - padR} y2={padT + innerH} stroke={isDark ? '#475569' : '#94A3B8'} strokeWidth="1.2" />

            <g fontFamily="ui-monospace, monospace" fontSize="12" fill={isDark ? '#CBD5E1' : '#475569'} textAnchor="end" fontWeight="600">
              <text x={padL - 6} y={yScale(REGULATORY_CAPS.crushHardLimit) + 4} fill={isDark ? '#F87171' : '#B91C1C'}>4.7</text>
              <text x={padL - 6} y={yScale(DENSITY_CRITICAL_THRESHOLD) + 4} fill={isDark ? '#FB923C' : '#C2410C'}>3.5</text>
              <text x={padL - 6} y={yScale(DENSITY_WARNING_THRESHOLD) + 4} fill={isDark ? '#FBBF24' : '#B45309'}>2.0</text>
              <text x={padL - 6} y={padT + innerH + 4}>0.0</text>
            </g>

            <path d={areaPath} fill={latestBand.color} opacity={isDark ? '0.2' : '0.12'} />
            <path d={linePath} fill="none" stroke={latestBand.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            <path d={pLine} fill="none" stroke={isDark ? '#60A5FA' : '#1D4ED8'} strokeWidth="2" strokeDasharray="4 3" strokeLinejoin="round" />

            <circle cx={xScale(points.length - 1)} cy={yScale(latestPeak)} r="4" fill={latestBand.color} stroke={isDark ? '#0F172A' : '#FFFFFF'} strokeWidth="1.5" />
            <circle cx={xScale(points.length - 1)} cy={yP(latestPressure)} r="3.4" fill={isDark ? '#60A5FA' : '#1D4ED8'} stroke={isDark ? '#0F172A' : '#FFFFFF'} strokeWidth="1.2" />

            <g fontFamily="ui-monospace, monospace" fontSize="12" fill={isDark ? '#CBD5E1' : '#475569'} fontWeight="600">
              <text x={padL} y={height - 5}>{`Step #${firstTick}`}</text>
              <text x={width / 2} y={height - 5} textAnchor="middle" fill={isDark ? '#60A5FA' : '#1D4ED8'}>Dashed blue: crowd push risk</text>
              <text x={width - padR} y={height - 5} textAnchor="end">{`Step #${lastTick}`}</text>
            </g>
          </svg>
        </div>
      </div>

      {/* FULL UNCLIPPED Zone Speed & Density Table (zero hidden rows!) */}
      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">Zone Speed &amp; Density Table</span>
          <span className="panel-subtitle">{`All ${allDisplayZones.length} Zones Visible · Hard Limit ${MAX_JAM_DENSITY} people/m²`}</span>
        </div>
        <div className="zone-table-wrap">
          <table className="zone-table">
            <thead>
              <tr>
                <th>Zone</th>
                <th>Ring</th>
                <th>People</th>
                <th>Density</th>
                <th style={{ minWidth: 110 }}>Fill vs. 5.5 Cap</th>
                <th>Speed</th>
                <th>Push Risk</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {allDisplayZones.map(zone => {
                const density = getZoneDensity(zone);
                const band = getDensityBand(density);
                const pBandZone = getPressureBand(zone.helbingPressure || 0);
                const barPct = Math.min(100, Math.round((density / MAX_JAM_DENSITY) * 100));
                const isSelected = selectedId === zone.id;
                return (
                  <tr
                    key={zone.id}
                    className={`clickable-row ${isSelected ? 'selected-row' : ''}`}
                    onClick={() => onSelectZone?.(zone.id)}
                  >
                    <td style={{ fontWeight: 700 }}>{zone.name}</td>
                    <td style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {zone.ring === 'zone_ex' ? 'Exterior' : 'Inside'}
                    </td>
                    <td className="mono">{zone.pax.toLocaleString()}</td>
                    <td className="mono" style={{ fontWeight: 700, color: band.color }}>
                      {`${density.toFixed(2)} /m²`}
                    </td>
                    <td>
                      <div className="meter-track">
                        <div className="meter-fill" style={{ width: `${barPct}%`, backgroundColor: band.color }} />
                      </div>
                    </td>
                    <td className="mono">{`${(zone.vPred ?? 1.0).toFixed(2)} m/s`}</td>
                    <td>
                      <span className={`kpi-badge ${pBandZone.key}`}>{pBandZone.label.split(' ')[0]}</span>
                    </td>
                    <td>
                      <span className={`kpi-badge ${band.key}`}>{band.shortLabel}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
