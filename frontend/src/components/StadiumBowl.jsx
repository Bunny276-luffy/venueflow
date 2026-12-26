import React from 'react';
import {
  SCENARIOS,
  MAX_LANES_PER_GATE,
  getDensityBand,
  getGateThroughput,
  getGateWaitTime,
  getZoneDensity
} from '../engine/simulation';

const GATE_LAYOUT = {
  'gate-a': { x: 270, y: 40, arrowStart: [270, 62], arrowEnd: [270, 92] },
  'gate-b': { x: 610, y: 40, arrowStart: [610, 62], arrowEnd: [610, 92] },
  'gate-c': { x: 798, y: 280, arrowStart: [744, 280], arrowEnd: [722, 280] },
  'gate-d': { x: 440, y: 520, arrowStart: [440, 498], arrowEnd: [440, 468] },
  'gate-e': { x: 82, y: 280, arrowStart: [136, 280], arrowEnd: [158, 280] }
};

function formatNetFlow(net) {
  const n = Number(net) || 0;
  if (n > 0) return `+${n}/m`;
  if (n < 0) return `${n}/m`;
  return '0/m';
}

function getZoneFill(density) {
  const band = getDensityBand(density);
  // Rich low-luminance semantic fills so white telemetry readouts stay WCAG AA+ legible
  if (band.key === 'critical') return '#7F1D1D';
  if (band.key === 'surge') return '#7C2D12';
  if (band.key === 'elevated') return '#78350F';
  return '#14532D';
}

function getZoneStroke(density, isSelected) {
  if (isSelected) return '#60A5FA';
  return getDensityBand(density).color;
}

export default function StadiumBowl({
  zones = [],
  gates = [],
  scenario = SCENARIOS.NORMAL_INGRESS,
  selectedId = null,
  onZoneClick
}) {
  const isEvac = scenario === SCENARIOS.EMERGENCY_EVACUATION;
  const isHalftime = scenario === SCENARIOS.HALFTIME_RUSH;

  const getZone = (id) =>
    zones.find(z => z.id === id) || {
      id,
      name: id,
      pax: 0,
      area: 1,
      capacity: 0,
      inflow: 0,
      outflow: 0,
      netFlow: 0
    };

  const handleSelect = (id) => {
    if (typeof onZoneClick === 'function') {
      onZoneClick(id);
    }
  };

  const handleKeyDown = (e, id) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleSelect(id);
    }
  };

  const zoneProps = (id) => {
    const zone = getZone(id);
    const density = getZoneDensity(zone);
    const isSelected = selectedId === id;
    return {
      fill: getZoneFill(density),
      stroke: getZoneStroke(density, isSelected),
      strokeWidth: isSelected ? 3.5 : 1.75,
      className: 'stadium-zone',
      role: 'button',
      tabIndex: 0,
      'aria-label': `${zone.name}: ${zone.pax} spectators, ${density.toFixed(2)} pax per square meter`,
      onClick: () => handleSelect(id),
      onKeyDown: (e) => handleKeyDown(e, id)
    };
  };

  const north = getZone('north-concourse');
  const south = getZone('south-concourse');
  const west = getZone('west-concourse');
  const east = getZone('east-concourse');
  const upper = getZone('upper-deck');
  const lower = getZone('lower-bowl');

  const flowColor = isEvac ? '#EF4444' : isHalftime ? '#F59E0B' : '#3B82F6';
  const flowLabel = isEvac
    ? 'OUTWARD EVACUATION (INVERTED FLOW)'
    : isHalftime
      ? 'BIDIRECTIONAL HALFTIME CONCOURSE SURGE'
      : 'INWARD INGRESS FLOW';

  return (
    <div className="panel">
      <div className="panel-header">
        <div className="panel-title-group">
          <span className="panel-title">Interactive Stadium Bowl &amp; Gate Telemetry</span>
          <span className="panel-subtitle">Click any sector or perimeter gate to inspect &amp; mitigate</span>
        </div>
        <span
          className={`kpi-badge ${isEvac ? 'critical' : isHalftime ? 'elevated' : 'safe'}`}
        >
          {flowLabel}
        </span>
      </div>

      <div className="stadium-wrapper">
        <svg
          viewBox="0 0 880 560"
          className="stadium-svg"
          role="img"
          aria-label="Stadium crowd density map"
        >
          <defs>
            <pattern id="ops-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1E293B" strokeWidth="0.6" />
            </pattern>
            <marker
              id="flow-arrow-in"
              viewBox="0 0 10 10"
              refX="7"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 8 5 L 0 9 z" fill={flowColor} />
            </marker>
          </defs>

          {/* Tactical Blueprint Background */}
          <rect x="0" y="0" width="880" height="560" fill="#0B111E" rx="6" />
          <rect x="0" y="0" width="880" height="560" fill="url(#ops-grid)" opacity="0.65" rx="6" />

          {/* Structural Perimeter Ring */}
          <rect
            x="148"
            y="84"
            width="584"
            height="392"
            rx="44"
            fill="none"
            stroke="#334155"
            strokeWidth="1.2"
            strokeDasharray="6 4"
          />

          {/* Compass Annotations */}
          <g fill="#475569" fontFamily="JetBrains Mono, monospace" fontSize="10" fontWeight="700" textAnchor="middle">
            <text x="440" y="18">N</text>
            <text x="440" y="553">S</text>
            <text x="12" y="284">W</text>
            <text x="868" y="284">E</text>
          </g>

          {/* Outer Concourses */}
          <path
            id="north-concourse"
            d="M 210 92 L 670 92 L 626 142 L 254 142 Z"
            {...zoneProps('north-concourse')}
          >
            <title>{`North Concourse: ${north.pax.toLocaleString()} pax (${getZoneDensity(north).toFixed(2)} pax/m²)`}</title>
          </path>

          <path
            id="south-concourse"
            d="M 254 418 L 626 418 L 670 468 L 210 468 Z"
            {...zoneProps('south-concourse')}
          >
            <title>{`South Concourse: ${south.pax.toLocaleString()} pax (${getZoneDensity(south).toFixed(2)} pax/m²)`}</title>
          </path>

          <path
            id="west-concourse"
            d="M 158 148 L 214 190 L 214 370 L 158 412 Z"
            {...zoneProps('west-concourse')}
          >
            <title>{`West Concourse: ${west.pax.toLocaleString()} pax (${getZoneDensity(west).toFixed(2)} pax/m²)`}</title>
          </path>

          <path
            id="east-concourse"
            d="M 666 190 L 722 148 L 722 412 L 666 370 Z"
            {...zoneProps('east-concourse')}
          >
            <title>{`East Concourse: ${east.pax.toLocaleString()} pax (${getZoneDensity(east).toFixed(2)} pax/m²)`}</title>
          </path>

          {/* Upper Deck Tier */}
          <path
            id="upper-deck"
            d="M 254 148 L 626 148 L 660 192 L 660 368 L 626 412 L 254 412 L 220 368 L 220 192 Z"
            {...zoneProps('upper-deck')}
          >
            <title>{`Upper Deck: ${upper.pax.toLocaleString()} pax (${getZoneDensity(upper).toFixed(2)} pax/m²)`}</title>
          </path>

          {/* Lower Bowl Tier */}
          <path
            id="lower-bowl"
            d="M 294 188 L 586 188 L 614 222 L 614 338 L 586 372 L 294 372 L 266 338 L 266 222 Z"
            {...zoneProps('lower-bowl')}
          >
            <title>{`Lower Bowl: ${lower.pax.toLocaleString()} pax (${getZoneDensity(lower).toFixed(2)} pax/m²)`}</title>
          </path>

          {/* Tactical Pitch */}
          <g pointerEvents="none">
            <rect x="330" y="226" width="220" height="108" rx="4" fill="#0B3B24" stroke="#16A34A" strokeWidth="1.2" opacity="0.95" />
            <rect x="339" y="234" width="202" height="92" fill="none" stroke="#4ADE80" strokeWidth="1" opacity="0.45" />
            <line x1="440" y1="234" x2="440" y2="326" stroke="#4ADE80" strokeWidth="1" opacity="0.45" />
            <circle cx="440" cy="280" r="18" fill="none" stroke="#4ADE80" strokeWidth="1" opacity="0.45" />
            <circle cx="440" cy="280" r="2.2" fill="#4ADE80" opacity="0.7" />
            <rect x="339" y="256" width="28" height="48" fill="none" stroke="#4ADE80" strokeWidth="1" opacity="0.45" />
            <rect x="513" y="256" width="28" height="48" fill="none" stroke="#4ADE80" strokeWidth="1" opacity="0.45" />
            <text x="440" y="284" textAnchor="middle" fill="#BBF7D0" fontFamily="JetBrains Mono, monospace" fontSize="10" fontWeight="700" letterSpacing="3">
              PITCH
            </text>
          </g>

          {/* Directional Flow Arrows (Gate <-> Concourse) */}
          <g pointerEvents="none" opacity="0.9">
            {gates.map(gate => {
              const layout = GATE_LAYOUT[gate.id];
              if (!layout) return null;
              const [x1, y1] = isEvac ? layout.arrowEnd : layout.arrowStart;
              const [x2, y2] = isEvac ? layout.arrowStart : layout.arrowEnd;
              return (
                <line
                  key={`arrow-${gate.id}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={flowColor}
                  strokeWidth="2.2"
                  strokeDasharray={isEvac ? '4 2' : undefined}
                  markerEnd="url(#flow-arrow-in)"
                />
              );
            })}
            {/* Bowl <-> Concourse internal flow ticks (flanking labels so text stays clear) */}
            <line
              x1="286"
              y1={isEvac || isHalftime ? 186 : 144}
              x2="286"
              y2={isEvac || isHalftime ? 144 : 186}
              stroke={flowColor}
              strokeWidth="2"
              strokeOpacity="0.85"
              markerEnd="url(#flow-arrow-in)"
            />
            <line
              x1="594"
              y1={isEvac || isHalftime ? 186 : 144}
              x2="594"
              y2={isEvac || isHalftime ? 144 : 186}
              stroke={flowColor}
              strokeWidth="2"
              strokeOpacity="0.85"
              markerEnd="url(#flow-arrow-in)"
            />
            <line
              x1="286"
              y1={isEvac || isHalftime ? 374 : 416}
              x2="286"
              y2={isEvac || isHalftime ? 416 : 374}
              stroke={flowColor}
              strokeWidth="2"
              strokeOpacity="0.85"
              markerEnd="url(#flow-arrow-in)"
            />
            <line
              x1="594"
              y1={isEvac || isHalftime ? 374 : 416}
              x2="594"
              y2={isEvac || isHalftime ? 416 : 374}
              stroke={flowColor}
              strokeWidth="2"
              strokeOpacity="0.85"
              markerEnd="url(#flow-arrow-in)"
            />
          </g>

          {/* Crisp Non-Overlapping Sector Labels & Live Telemetry Pills */}
          <g pointerEvents="none" textAnchor="middle" fontFamily="JetBrains Mono, monospace">
            {/* North Concourse */}
            <text x="440" y="114" fill="#F8FAFC" fontSize="10.5" fontWeight="700" letterSpacing="0.6">
              NORTH CONCOURSE
            </text>
            <text x="440" y="130" fill="#E2E8F0" fontSize="10" fontWeight="600">
              {`${getZoneDensity(north).toFixed(2)} pax/m²  |  ${north.pax.toLocaleString()} pax  |  ${formatNetFlow(north.netFlow)}`}
            </text>

            {/* South Concourse */}
            <text x="440" y="440" fill="#F8FAFC" fontSize="10.5" fontWeight="700" letterSpacing="0.6">
              SOUTH CONCOURSE
            </text>
            <text x="440" y="456" fill="#E2E8F0" fontSize="10" fontWeight="600">
              {`${getZoneDensity(south).toFixed(2)} pax/m²  |  ${south.pax.toLocaleString()} pax  |  ${formatNetFlow(south.netFlow)}`}
            </text>

            {/* Upper Deck */}
            <text x="440" y="172" fill="#F8FAFC" fontSize="10" fontWeight="700" letterSpacing="0.5">
              {`UPPER DECK  ·  ${getZoneDensity(upper).toFixed(2)} pax/m²  ·  ${upper.pax.toLocaleString()} pax`}
            </text>

            {/* Lower Bowl */}
            <text x="440" y="211" fill="#F8FAFC" fontSize="10" fontWeight="700" letterSpacing="0.5">
              {`LOWER BOWL  ·  ${getZoneDensity(lower).toFixed(2)} pax/m²  ·  ${lower.pax.toLocaleString()} pax`}
            </text>

            {/* West Concourse */}
            <g transform="translate(186, 280) rotate(-90)">
              <text x="0" y="-4" fill="#F8FAFC" fontSize="10" fontWeight="700" letterSpacing="0.5">
                WEST CONCOURSE
              </text>
              <text x="0" y="10" fill="#E2E8F0" fontSize="9.5" fontWeight="600">
                {`${getZoneDensity(west).toFixed(2)} pax/m² · ${formatNetFlow(west.netFlow)}`}
              </text>
            </g>

            {/* East Concourse */}
            <g transform="translate(694, 280) rotate(90)">
              <text x="0" y="-4" fill="#F8FAFC" fontSize="10" fontWeight="700" letterSpacing="0.5">
                EAST CONCOURSE
              </text>
              <text x="0" y="10" fill="#E2E8F0" fontSize="9.5" fontWeight="600">
                {`${getZoneDensity(east).toFixed(2)} pax/m² · ${formatNetFlow(east.netFlow)}`}
              </text>
            </g>
          </g>

          {/* Perimeter Gate Telemetry Stations */}
          {gates.map(gate => {
            const layout = GATE_LAYOUT[gate.id];
            if (!layout) return null;
            const isSelected = selectedId === gate.id;
            const throughput = getGateThroughput(gate);
            const wait = getGateWaitTime(gate);
            const isClosed = gate.status !== 'Open' || gate.lanes <= 0;
            const isLongQueue = !Number.isFinite(wait) || wait > 15;
            const strokeColor = isSelected
              ? '#60A5FA'
              : isClosed || isLongQueue
                ? '#DC2626'
                : wait >= 8
                  ? '#D97706'
                  : '#16A34A';
            const fillColor = isSelected ? '#1E3A8A' : '#111827';
            const waitText = isClosed && gate.queue > 0
              ? 'BLK'
              : Number.isFinite(wait)
                ? `${Math.round(wait)}m`
                : 'BLK';
            const laneRatio = Math.min(1, gate.lanes / MAX_LANES_PER_GATE);

            return (
              <g
                key={gate.id}
                transform={`translate(${layout.x}, ${layout.y})`}
                className="stadium-gate"
                role="button"
                tabIndex={0}
                aria-label={`${gate.name}: ${gate.status}, ${gate.lanes} lanes, queue ${gate.queue}`}
                onClick={() => handleSelect(gate.id)}
                onKeyDown={(e) => handleKeyDown(e, gate.id)}
              >
                <title>{`${gate.name} (${gate.status}) • Lanes: ${gate.lanes}/${MAX_LANES_PER_GATE} • Queue: ${gate.queue} • Throughput: ${throughput} pax/min`}</title>
                <rect
                  className="gate-body"
                  x="-54"
                  y="-20"
                  width="108"
                  height="40"
                  rx="5"
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 2.5 : 1.5}
                />
                <circle
                  cx="-42"
                  cy="-7"
                  r="3.5"
                  fill={isClosed ? '#DC2626' : isLongQueue ? '#EA580C' : '#16A34A'}
                />
                <text
                  x="-32"
                  y="-3"
                  fill="#F8FAFC"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="10"
                  fontWeight="700"
                >
                  {gate.name.toUpperCase()}
                </text>
                <text
                  x="46"
                  y="-3"
                  textAnchor="end"
                  fill={isClosed || isLongQueue ? '#FCA5A5' : '#94A3B8'}
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="9.5"
                  fontWeight="700"
                >
                  {waitText}
                </text>
                <text
                  x="-45"
                  y="9"
                  fill="#CBD5E1"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="8.8"
                  fontWeight="500"
                >
                  {`Q:${gate.queue}  ${throughput}/m`}
                </text>
                {/* Mini lane capacity bar */}
                <rect x="-45" y="13" width="90" height="3" rx="1.5" fill="#1E293B" />
                <rect
                  x="-45"
                  y="13"
                  width={Math.round(90 * laneRatio)}
                  height="3"
                  rx="1.5"
                  fill={isClosed ? '#DC2626' : '#2563EB'}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Compact Perimeter Gate Quick Strip */}
      <div className="gate-strip">
        {gates.map(gate => {
          const isSelected = selectedId === gate.id;
          const wait = getGateWaitTime(gate);
          const isBlocked = (Number(gate.queue) || 0) > 0 && getGateThroughput(gate) === 0;
          const isClosed = gate.status !== 'Open' || gate.lanes <= 0;
          const waitText = isBlocked ? 'BLOCKED' : Number.isFinite(wait) ? `${Math.round(wait)}m` : 'BLOCKED';
          return (
            <button
              type="button"
              key={`chip-${gate.id}`}
              onClick={() => handleSelect(gate.id)}
              className={`gate-chip ${isSelected ? 'selected' : ''} ${isBlocked ? 'blocked' : ''}`}
            >
              <div className="gate-chip-top">
                <span className="gate-chip-name">{gate.name}</span>
                <span className={`kpi-badge ${isClosed || isBlocked || wait > 15 ? 'critical' : wait >= 8 ? 'elevated' : 'safe'}`}>
                  {isClosed ? 'CLOSED' : waitText}
                </span>
              </div>
              <span className="gate-chip-stats">
                {`Q ${gate.queue} · ${gate.lanes}/${MAX_LANES_PER_GATE}L · ${getGateThroughput(gate)}/m`}
              </span>
            </button>
          );
        })}
      </div>

      <div className="map-legend">
        <div className="legend-items">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#14532D', borderColor: '#16A34A' }} />
            <span>&lt; 2.0 Safe (LoS A-C)</span>
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#78350F', borderColor: '#D97706' }} />
            <span>2.0–3.0 Elevated (LoS D)</span>
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#7C2D12', borderColor: '#EA580C' }} />
            <span>3.0–3.5 Surge (LoS E)</span>
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#7F1D1D', borderColor: '#DC2626' }} />
            <span>&gt; 3.5 Critical Crush (LoS F)</span>
          </span>
        </div>
        <span>FRUIN / GREEN GUIDE THRESHOLDS</span>
      </div>
    </div>
  );
}
