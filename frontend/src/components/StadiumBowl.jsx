import React from 'react';
import {
  SCENARIOS,
  MAX_LANES_PER_GATE,
  getDensityBand,
  getGateThroughput,
  getGateWaitTime,
  getZoneDensity,
  roundTo50,
} from '../engine/simulation';

// Tightened snug wide viewBox (0 0 760 518) so the stadium field fills its card generously!
const GATE_LAYOUT = {
  'gate-a': { x: 228, y: 80, arrowStart: [228, 102], arrowEnd: [228, 120] },
  'gate-b': { x: 532, y: 80, arrowStart: [532, 102], arrowEnd: [532, 120] },
  'gate-c': { x: 682, y: 266, arrowStart: [614, 266], arrowEnd: [598, 266] },
  'gate-d': { x: 380, y: 446, arrowStart: [380, 424], arrowEnd: [380, 406] },
  'gate-e': { x: 78, y: 266, arrowStart: [146, 266], arrowEnd: [162, 266] },
};

const ZONE_EX_LAYOUT = {
  'zone-ex-metro': { x: 228, y: 24, w: 256, h: 40, link: [228, 44, 228, 58] },
  'zone-ex-bus': { x: 532, y: 24, w: 256, h: 40, link: [532, 44, 532, 58] },
  'zone-ex-parking': { x: 380, y: 496, w: 290, h: 38, link: [380, 477, 380, 468] },
};

function getZoneFill(density, isDark) {
  const band = getDensityBand(density);
  if (isDark) {
    if (band.key === 'critical') return '#5C1919';
    if (band.key === 'surge') return '#5A2811';
    if (band.key === 'elevated') return '#4F350C';
    return '#123A24';
  }
  if (band.key === 'critical') return '#FEE2E2';
  if (band.key === 'surge') return '#FFEDD5';
  if (band.key === 'elevated') return '#FEF3C7';
  return '#DCFCE7';
}

function getZoneStroke(density, isSelected, spillbackFlag, isDark) {
  if (isSelected) return isDark ? '#60A5FA' : '#1D4ED8';
  if (spillbackFlag) return isDark ? '#F87171' : '#B91C1C';
  return getDensityBand(density).color;
}

function flowStrokeWidth(flowPerMin) {
  const f = Math.max(0, Number(flowPerMin) || 0);
  if (f <= 5) return 2.2;
  return Math.min(6.4, 2.2 + Math.log10(f) * 1.45);
}

export default function StadiumBowl({
  zones = [],
  zoneEx = [],
  gates = [],
  scenario = SCENARIOS.NORMAL_INGRESS,
  selectedId = null,
  inTransitCount = 0,
  stadiumMeta = null,
  theme = 'light',
  onZoneClick,
}) {
  const isDark = theme === 'dark';
  const isEvac = scenario === SCENARIOS.EMERGENCY_EVACUATION;
  const isPostMatch = scenario === SCENARIOS.POST_MATCH_EGRESS;
  const isOutward = isEvac || isPostMatch;
  const isHalftime = scenario === SCENARIOS.HALFTIME_RUSH;

  const getZone = (id) =>
    zones.find(z => z.id === id) || { id, name: id, pax: 0, area: 1, capacity: 0, vPred: 1.0, inflow: 0, outflow: 0, spillbackFlag: false };

  const handleSelect = (id) => onZoneClick?.(id);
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
      fill: getZoneFill(density, isDark),
      stroke: getZoneStroke(density, isSelected, zone.spillbackFlag, isDark),
      strokeWidth: isSelected ? 3.5 : zone.spillbackFlag ? 2.8 : 2.0,
      className: 'stadium-zone',
      role: 'button',
      tabIndex: 0,
      'aria-label': `${zone.name}: ${zone.pax} people, ${density.toFixed(2)} people per square meter`,
      onClick: () => handleSelect(id),
      onKeyDown: (e) => handleKeyDown(e, id),
    };
  };

  const north = getZone('north-concourse');
  const south = getZone('south-concourse');
  const west = getZone('west-concourse');
  const east = getZone('east-concourse');
  const upper = getZone('upper-deck');
  const lower = getZone('lower-bowl');

  const flowColor = isOutward ? (isDark ? '#F87171' : '#B91C1C') : isHalftime ? (isDark ? '#FBBF24' : '#B45309') : (isDark ? '#60A5FA' : '#1D4ED8');
  const spillColor = isDark ? '#F87171' : '#B91C1C';
  const txtMain = isDark ? '#F8FAFC' : '#0F172A';
  const txtSub = isDark ? '#CBD5E1' : '#334155';
  const cardBg = isDark ? '#111827' : '#FFFFFF';
  const canvasBg = isDark ? '#0B1120' : '#F8FAFC';
  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const ringBg = isDark ? '#0F172A' : '#FFFFFF';
  const ringBorder = isDark ? '#475569' : '#94A3B8';

  const flowLabel = isEvac
    ? 'Outward Evacuation'
    : isPostMatch
      ? 'Post-Match Egress'
      : isHalftime
        ? 'Halftime Two-Way Flow'
        : '3-Ring Ingress Flow';

  return (
    <div className="panel">
      <div className="panel-header">
        <div className="panel-title-group">
          <span className="panel-title">3-Ring Flow &amp; Spillback Map</span>
          <span className={`kpi-badge ${stadiumMeta?.isExactOsmTopology ? 'safe' : 'elevated'}`}>
            {stadiumMeta?.isExactOsmTopology ? 'Exact OSM Layout' : 'Capacity-Scaled Layout'}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {inTransitCount > 0 && (
            <span className="kpi-badge elevated">{`${roundTo50(inTransitCount).toLocaleString()} Walking (±50)`}</span>
          )}
          <span className={`kpi-badge ${isOutward ? 'critical' : isHalftime ? 'elevated' : 'locked'}`}>
            {flowLabel}
          </span>
        </div>
      </div>

      <div className="stadium-wrapper">
        <svg viewBox="0 0 760 520" className="stadium-svg" role="img" aria-label="Enlarged 3-ring stadium animated flow map">
          <defs>
            <pattern id={`ops-grid-${theme}`} width="28" height="28" patternUnits="userSpaceOnUse">
              <path d="M 28 0 L 0 0 0 28" fill="none" stroke={gridStroke} strokeWidth="0.9" />
            </pattern>
            <marker id="flow-arrow-head" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 0 1 L 8 5 L 0 9 z" fill={flowColor} />
            </marker>
            <marker id="flow-arrow-spill" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 0 1 L 8 5 L 0 9 z" fill={spillColor} />
            </marker>
          </defs>

          <rect x="0" y="0" width="760" height="520" fill={canvasBg} rx="8" />
          <rect x="0" y="0" width="760" height="520" fill={`url(#ops-grid-${theme})`} rx="8" />
          <rect x="148" y="114" width="464" height="304" rx="34" fill={ringBg} stroke={ringBorder} strokeWidth="1.5" strokeDasharray="6 4" />

          {/* Ring 1: Exterior Transit & Road Approaches */}
          {zoneEx.map(zx => {
            const lay = ZONE_EX_LAYOUT[zx.id];
            if (!lay) return null;
            const d = getZoneDensity(zx);
            const isSel = selectedId === zx.id;
            const linkFlow = isOutward ? zx.inflow : zx.outflow;
            const sw = flowStrokeWidth(linkFlow);
            return (
              <g key={zx.id}>
                <line
                  x1={lay.link[0]} y1={isOutward ? lay.link[3] : lay.link[1]}
                  x2={lay.link[2]} y2={isOutward ? lay.link[1] : lay.link[3]}
                  stroke={zx.spillbackFlag ? spillColor : flowColor}
                  strokeWidth={sw}
                  strokeDasharray="6 4"
                  className="flow-arrow-anim"
                  markerEnd={zx.spillbackFlag ? 'url(#flow-arrow-spill)' : 'url(#flow-arrow-head)'}
                />
                <g
                  className="stadium-gate"
                  role="button"
                  tabIndex={0}
                  aria-label={`${zx.name}: ${zx.pax} people, ${d.toFixed(2)} people per square meter`}
                  onClick={() => handleSelect(zx.id)}
                  onKeyDown={(e) => handleKeyDown(e, zx.id)}
                >
                  <rect
                    x={lay.x - lay.w / 2} y={lay.y - lay.h / 2} width={lay.w} height={lay.h} rx="6"
                    fill={getZoneFill(d, isDark)} stroke={getZoneStroke(d, isSel, zx.spillbackFlag, isDark)} strokeWidth={isSel ? 3 : zx.spillbackFlag ? 2.5 : 1.8}
                  />
                  <text x={lay.x} y={lay.y - 3} textAnchor="middle" fill={txtMain} fontFamily="ui-monospace, monospace" fontSize="12" fontWeight="700">
                    {(zx.shortLabel || zx.name.split(' (')[0]).toUpperCase().slice(0, 22)}
                  </text>
                  <text x={lay.x} y={lay.y + 13} textAnchor="middle" fill={txtSub} fontFamily="ui-monospace, monospace" fontSize="12">
                    {`${d.toFixed(2)}/m² · ~${roundTo50(zx.pax).toLocaleString()}${zx.spillbackFlag ? ' FULL' : ''}`}
                  </text>
                </g>
              </g>
            );
          })}

          {/* Ring 3: Generous Enlarged Inner Concourses & Seating Bowls */}
          <path id="north-concourse" d="M 192 120 L 568 120 L 534 166 L 226 166 Z" {...zoneProps('north-concourse')} />
          <path id="south-concourse" d="M 226 366 L 534 366 L 568 412 L 192 412 Z" {...zoneProps('south-concourse')} />
          <path id="west-concourse" d="M 156 168 L 204 202 L 204 330 L 156 364 Z" {...zoneProps('west-concourse')} />
          <path id="east-concourse" d="M 556 202 L 604 168 L 604 364 L 556 330 Z" {...zoneProps('east-concourse')} />
          <path id="upper-deck" d="M 226 171 L 534 171 L 558 202 L 558 330 L 534 361 L 226 361 L 202 330 L 202 202 Z" {...zoneProps('upper-deck')} />
          <path id="lower-bowl" d="M 258 201 L 502 201 L 524 228 L 524 304 L 502 331 L 258 331 L 236 304 L 236 228 Z" {...zoneProps('lower-bowl')} />

          {/* Enlarged Crisp Pitch / Field */}
          <g pointerEvents="none">
            <rect x="282" y="232" width="196" height="68" rx="6" fill={isDark ? '#166534' : '#15803D'} stroke={isDark ? '#4ADE80' : '#14532D'} strokeWidth="1.6" />
            <rect x="292" y="240" width="176" height="52" fill="none" stroke="#DCFCE7" strokeWidth="1.2" opacity="0.8" />
            <line x1="380" y1="240" x2="380" y2="292" stroke="#DCFCE7" strokeWidth="1.2" opacity="0.8" />
            <circle cx="380" cy="266" r="14" fill="none" stroke="#DCFCE7" strokeWidth="1.2" opacity="0.8" />
            <text x="380" y="271" textAnchor="middle" fill="#FFFFFF" fontFamily="ui-monospace, monospace" fontSize="13" fontWeight="800" letterSpacing="3">PITCH</text>
          </g>

          {/* Animated Flow Arrows */}
          <g pointerEvents="none">
            {gates.map(gate => {
              const lay = GATE_LAYOUT[gate.id];
              if (!lay) return null;
              const rate = isOutward ? 180 : getGateThroughput(gate);
              const sw = flowStrokeWidth(rate);
              const [x1, y1] = isOutward ? lay.arrowEnd : lay.arrowStart;
              const [x2, y2] = isOutward ? lay.arrowStart : lay.arrowEnd;
              const blocked = gate.spillbackBlocked || gate.status !== 'Open' || gate.lanes <= 0;
              return (
                <line
                  key={`arrow-${gate.id}`}
                  x1={x1} y1={y1} x2={x2} y2={y2}
                  stroke={blocked ? spillColor : flowColor}
                  strokeWidth={blocked ? 2.5 : sw}
                  strokeDasharray="6 4"
                  className={blocked ? '' : 'flow-arrow-anim'}
                  markerEnd={blocked ? 'url(#flow-arrow-spill)' : 'url(#flow-arrow-head)'}
                />
              );
            })}
            {[
              [248, 166, 248, 184, north.outflow],
              [512, 166, 512, 184, north.outflow],
              [248, 366, 248, 348, south.outflow],
              [512, 366, 512, 348, south.outflow],
            ].map(([x1, y1, x2, y2, rate], idx) => (
              <line
                key={`bowl-arr-${idx}`}
                x1={isOutward || isHalftime ? x2 : x1} y1={isOutward || isHalftime ? y2 : y1}
                x2={isOutward || isHalftime ? x1 : x2} y2={isOutward || isHalftime ? y1 : y2}
                stroke={flowColor} strokeWidth={flowStrokeWidth(rate)} strokeDasharray="5 3" className="flow-arrow-anim"
                markerEnd="url(#flow-arrow-head)"
              />
            ))}
          </g>

          {/* Legible High-Contrast Map Labels (>= 12px) */}
          <g pointerEvents="none" textAnchor="middle" fontFamily="ui-monospace, monospace">
            <text x="380" y="139" fill={txtMain} fontSize="12" fontWeight="800">
              {`NORTH CONCOURSE${north.obstructionFactor < 0.9 ? ' · BLOCKED' : ''}${north.spillbackFlag ? ' · FULL' : ''}`}
            </text>
            <text x="380" y="156" fill={txtSub} fontSize="12" fontWeight="600">
              {`${getZoneDensity(north).toFixed(2)} ppl/m² · ${(north.vPred ?? 1).toFixed(2)} m/s`}
            </text>

            <text x="380" y="387" fill={txtMain} fontSize="12" fontWeight="800">SOUTH CONCOURSE</text>
            <text x="380" y="404" fill={txtSub} fontSize="12" fontWeight="600">
              {`${getZoneDensity(south).toFixed(2)} ppl/m² · ${(south.vPred ?? 1).toFixed(2)} m/s`}
            </text>

            <text x="380" y="191" fill={txtMain} fontSize="12" fontWeight="700">
              {`UPPER DECK · ${getZoneDensity(upper).toFixed(2)}/m² · ${upper.pax.toLocaleString()}`}
            </text>
            <text x="380" y="220" fill={txtMain} fontSize="12" fontWeight="700">
              {`LOWER BOWL · ${getZoneDensity(lower).toFixed(2)}/m² · ${lower.pax.toLocaleString()}`}
            </text>

            <g transform="translate(180, 266) rotate(-90)">
              <text x="0" y="-4" fill={txtMain} fontSize="12" fontWeight="800">WEST</text>
              <text x="0" y="12" fill={txtSub} fontSize="12" fontWeight="600">{`${getZoneDensity(west).toFixed(2)}/m²`}</text>
            </g>
            <g transform="translate(580, 266) rotate(90)">
              <text x="0" y="-4" fill={txtMain} fontSize="12" fontWeight="800">EAST</text>
              <text x="0" y="12" fill={txtSub} fontSize="12" fontWeight="600">{`${getZoneDensity(east).toFixed(2)}/m²`}</text>
            </g>
          </g>

          {/* Ring 2: Perimeter Gate Stations */}
          {gates.map(gate => {
            const lay = GATE_LAYOUT[gate.id];
            if (!lay) return null;
            const isSel = selectedId === gate.id;
            const tp = getGateThroughput(gate);
            const wait = getGateWaitTime(gate);
            const maxL = gate.maxLanes || MAX_LANES_PER_GATE;
            const isClosed = gate.status !== 'Open' || gate.lanes <= 0;
            const bad = isClosed || !Number.isFinite(wait) || wait > 15 || gate.qrDegraded || gate.spillbackBlocked;
            const badge = gate.spillbackBlocked ? 'FULL' : gate.qrDegraded ? 'QR!' : isClosed ? 'LOCK' : Number.isFinite(wait) ? `${Math.round(wait)}m` : 'BLK';
            return (
              <g
                key={gate.id} transform={`translate(${lay.x}, ${lay.y})`} className="stadium-gate" role="button" tabIndex={0}
                aria-label={`${gate.name}: ${gate.status}, ${gate.lanes} lanes, queue ${gate.queue}`}
                onClick={() => handleSelect(gate.id)} onKeyDown={(e) => handleKeyDown(e, gate.id)}
              >
                <rect x="-66" y="-22" width="132" height="44" rx="6" fill={isSel ? (isDark ? '#1E3A8A' : '#EFF6FF') : cardBg} stroke={isSel ? (isDark ? '#60A5FA' : '#1D4ED8') : bad ? spillColor : wait >= 8 ? (isDark ? '#FBBF24' : '#B45309') : (isDark ? '#4ADE80' : '#15803D')} strokeWidth={isSel ? 2.8 : 2} />
                <text x="-58" y="-5" fill={txtMain} fontFamily="ui-monospace, monospace" fontSize="12" fontWeight="800">{gate.name.split(' (')[0].toUpperCase()}</text>
                <text x="58" y="-5" textAnchor="end" fill={bad ? spillColor : txtSub} fontFamily="ui-monospace, monospace" fontSize="12" fontWeight="700">{badge}</text>
                <text x="-58" y="11" fill={txtSub} fontFamily="ui-monospace, monospace" fontSize="12" fontWeight="600">{`Q:${gate.queue} ${tp}/m`}</text>
                <rect x="-58" y="15" width="116" height="4" rx="2" fill={isDark ? '#334155' : '#E2E8F0'} />
                <rect x="-58" y="15" width={Math.round(116 * Math.min(1, gate.lanes / maxL))} height="4" rx="2" fill={isClosed ? spillColor : (isDark ? '#3B82F6' : '#1D4ED8')} />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="gate-strip">
        {gates.map(gate => {
          const isSel = selectedId === gate.id;
          const wait = getGateWaitTime(gate);
          const isClosed = gate.status !== 'Open' || gate.lanes <= 0;
          const badge = gate.spillbackBlocked ? 'FULL' : isClosed ? 'Closed' : Number.isFinite(wait) ? `${Math.round(wait)}m` : 'Blocked';
          return (
            <button type="button" key={`chip-${gate.id}`} onClick={() => handleSelect(gate.id)} className={`gate-chip ${isSel ? 'selected' : ''} ${isClosed || gate.spillbackBlocked ? 'blocked' : ''}`}>
              <div className="gate-chip-top">
                <span className="gate-chip-name">{gate.name.split(' (')[0]}</span>
                <span className={`kpi-badge ${isClosed || gate.spillbackBlocked || gate.qrDegraded || wait > 15 ? 'critical' : wait >= 8 ? 'elevated' : 'safe'}`}>{badge}</span>
              </div>
              <span className="gate-chip-stats">{`Queue: ${gate.queue} · Flow: ${getGateThroughput(gate)}/min`}</span>
            </button>
          );
        })}
      </div>

      <div className="map-legend">
        <div className="legend-items">
          <span className="legend-item"><span className="legend-swatch" style={{ background: getZoneFill(0.5, isDark), borderColor: isDark ? '#4ADE80' : '#15803D' }} /><span>&lt; 2.0 Safe</span></span>
          <span className="legend-item"><span className="legend-swatch" style={{ background: getZoneFill(2.5, isDark), borderColor: isDark ? '#FBBF24' : '#B45309' }} /><span>2.0–3.0 Crowded</span></span>
          <span className="legend-item"><span className="legend-swatch" style={{ background: getZoneFill(3.2, isDark), borderColor: isDark ? '#FB923C' : '#C2410C' }} /><span>3.0–3.5 Surge</span></span>
          <span className="legend-item"><span className="legend-swatch" style={{ background: getZoneFill(4.2, isDark), borderColor: spillColor }} /><span>&gt; 3.5 Danger (5.5 max)</span></span>
        </div>
        <span>Arrow thickness = flow rate (people/min)</span>
      </div>
    </div>
  );
}
