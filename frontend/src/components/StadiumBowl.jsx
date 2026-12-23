import React from 'react';
import {
  DENSITY_CRITICAL_THRESHOLD,
  DENSITY_WARNING_THRESHOLD,
  getZoneDensity
} from '../engine/simulation';

const GATE_POSITIONS = {
  'gate-a': { x: 280, y: 52 },
  'gate-b': { x: 520, y: 52 },
  'gate-c': { x: 742, y: 300 },
  'gate-d': { x: 400, y: 548 },
  'gate-e': { x: 58, y: 300 }
};

export default function StadiumBowl({ zones = [], gates = [], selectedId = null, onZoneClick }) {
  const getDensityColor = (zone) => {
    const density = getZoneDensity(zone);
    if (density > DENSITY_CRITICAL_THRESHOLD) return '#EF4444'; // Red (Critical)
    if (density > DENSITY_WARNING_THRESHOLD) return '#F59E0B'; // Amber (Crowded)
    if (density > 0.5) return '#10B981'; // Green (Safe)
    return '#1F2937'; // Slate (Low)
  };

  const getZone = (id) =>
    zones.find(z => z.id === id) || { id, name: id, pax: 0, area: 1, capacity: 0 };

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
    const isSelected = selectedId === id;
    return {
      fill: getDensityColor(zone),
      stroke: isSelected ? '#818CF8' : 'rgba(255,255,255,0.2)',
      strokeWidth: isSelected ? 4 : 1.5,
      className: 'cursor-pointer transition-colors duration-500 hover:brightness-125',
      role: 'button',
      tabIndex: 0,
      'aria-label': `${zone.name}: ${zone.pax} spectators, ${getZoneDensity(zone).toFixed(2)} pax per square meter`,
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

  return (
    <div className="relative w-full aspect-[4/3] bg-slate-900/50 rounded-xl border border-white/5 overflow-hidden p-4">
      <svg viewBox="0 0 800 600" className="w-full h-full drop-shadow-2xl">
        {/* Outer Concourses (Back layer around stadium perimeter) */}
        <path
          id="north-concourse"
          d="M 190 88 L 610 88 L 570 132 L 230 132 Z"
          {...zoneProps('north-concourse')}
        >
          <title>{`North Concourse: ${north.pax.toLocaleString()} pax (${getZoneDensity(north).toFixed(2)} pax/m²)`}</title>
        </path>

        <path
          id="south-concourse"
          d="M 230 468 L 570 468 L 610 512 L 190 512 Z"
          {...zoneProps('south-concourse')}
        >
          <title>{`South Concourse: ${south.pax.toLocaleString()} pax (${getZoneDensity(south).toFixed(2)} pax/m²)`}</title>
        </path>

        <path
          id="west-concourse"
          d="M 96 175 L 142 205 L 142 395 L 96 425 Z"
          {...zoneProps('west-concourse')}
        >
          <title>{`West Concourse: ${west.pax.toLocaleString()} pax (${getZoneDensity(west).toFixed(2)} pax/m²)`}</title>
        </path>

        <path
          id="east-concourse"
          d="M 658 205 L 704 175 L 704 425 L 658 395 Z"
          {...zoneProps('east-concourse')}
        >
          <title>{`East Concourse: ${east.pax.toLocaleString()} pax (${getZoneDensity(east).toFixed(2)} pax/m²)`}</title>
        </path>

        {/* Upper Deck Ring (drawn before Lower Bowl so Lower Bowl stays clickable) */}
        <path
          id="upper-deck"
          d="M 225 138 L 575 138 L 650 210 L 650 390 L 575 462 L 225 462 L 150 390 L 150 210 Z"
          {...zoneProps('upper-deck')}
        >
          <title>{`Upper Deck: ${upper.pax.toLocaleString()} pax (${getZoneDensity(upper).toFixed(2)} pax/m²)`}</title>
        </path>

        {/* Lower Bowl Ring (drawn after Upper Deck) */}
        <path
          id="lower-bowl"
          d="M 265 180 L 535 180 L 585 225 L 585 375 L 535 420 L 265 420 L 215 375 L 215 225 Z"
          {...zoneProps('lower-bowl')}
        >
          <title>{`Lower Bowl: ${lower.pax.toLocaleString()} pax (${getZoneDensity(lower).toFixed(2)} pax/m²)`}</title>
        </path>

        {/* Pitch (Top visual layer inside Lower Bowl) */}
        <g pointerEvents="none">
          <rect x="300" y="232" width="200" height="136" fill="#065F46" rx="4" />
          <rect x="310" y="242" width="180" height="116" fill="none" stroke="#10B981" strokeWidth="1.5" opacity="0.55" />
          <line x1="400" y1="242" x2="400" y2="358" stroke="#10B981" strokeWidth="1.5" opacity="0.55" />
          <circle cx="400" cy="300" r="22" fill="none" stroke="#10B981" strokeWidth="1.5" opacity="0.55" />
        </g>

        {/* Zone Readout Labels */}
        <g pointerEvents="none" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontWeight="700">
          <text x="400" y="114">{`NORTH CONCOURSE • ${getZoneDensity(north).toFixed(2)} pax/m²`}</text>
          <text x="400" y="494">{`SOUTH CONCOURSE • ${getZoneDensity(south).toFixed(2)} pax/m²`}</text>
          <text x="400" y="164" fill="#CBD5E1">{`UPPER DECK • ${getZoneDensity(upper).toFixed(2)}`}</text>
          <text x="400" y="212" fill="#F8FAFC">{`LOWER BOWL • ${getZoneDensity(lower).toFixed(2)}`}</text>
          <text x="119" y="300" fontSize="10" transform="rotate(-90 119 300)">{`WEST • ${getZoneDensity(west).toFixed(2)}`}</text>
          <text x="681" y="300" fontSize="10" transform="rotate(90 681 300)">{`EAST • ${getZoneDensity(east).toFixed(2)}`}</text>
          <text x="400" y="304" fill="#A7F3D0" fontSize="12" letterSpacing="2">PITCH</text>
        </g>

        {/* Interactive Gate Markers */}
        {gates.map((gate) => {
          const pos = GATE_POSITIONS[gate.id];
          if (!pos) return null;
          const isSelected = selectedId === gate.id;
          const isOpen = gate.status === 'Open' && gate.lanes > 0;
          return (
            <g
              key={gate.id}
              transform={`translate(${pos.x}, ${pos.y})`}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={`${gate.name}: ${gate.status}, ${gate.lanes} lanes, queue ${gate.queue}`}
              onClick={() => handleSelect(gate.id)}
              onKeyDown={(e) => handleKeyDown(e, gate.id)}
            >
              <title>{`${gate.name} (${gate.status}) • Lanes: ${gate.lanes} • Queue: ${gate.queue}`}</title>
              <rect
                x="-46"
                y="-16"
                width="92"
                height="32"
                rx="8"
                fill={isSelected ? '#312E81' : '#0F172A'}
                stroke={isSelected ? '#818CF8' : isOpen ? '#10B981' : '#EF4444'}
                strokeWidth={isSelected ? 2.5 : 1.5}
              />
              <circle cx="-30" cy="0" r="4" fill={isOpen ? '#10B981' : '#EF4444'} />
              <text x="4" y="-1" textAnchor="middle" fill="#F8FAFC" fontSize="10" fontWeight="800">
                {gate.name.toUpperCase()}
              </text>
              <text x="4" y="10" textAnchor="middle" fill="#94A3B8" fontSize="9" fontWeight="600">
                {`Q:${gate.queue} • L:${gate.lanes}`}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="absolute bottom-4 left-4 bg-black/60 backdrop-blur-md p-2 rounded-lg border border-white/10 flex gap-4 text-[10px] font-bold uppercase tracking-wider">
        <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-[#1F2937] border border-white/10"></div> Low</div>
        <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-[#10B981]"></div> Safe</div>
        <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-[#F59E0B]"></div> Crowded (&gt;2.5)</div>
        <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-[#EF4444]"></div> Critical (&gt;3.5)</div>
      </div>
    </div>
  );
}
