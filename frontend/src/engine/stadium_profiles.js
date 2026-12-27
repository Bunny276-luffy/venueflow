/**
 * Immutable Physical Stadium Profiles, 3-Ring Topology, Anomalies & Lagged Tactical Levers.
 *
 * Physical geometry (Metro distances, road/stair widths, polygon areas, gate capacities)
 * is extracted from OpenStreetMap southern-zone-latest.osm.pbf and LOCKED READ-ONLY.
 * Operators CANNOT move Metro stations, bus stops, parking lots, road widths, or gates;
 * they can ONLY deploy temporary matchday police/steward tactics with realistic lag.
 */

import geoData from './stadium_geography.json';
import transitData from './transit_profiles.json';

const bmrcl = transitData?.bmrcl_mdb_3634?.station_summaries || {};
const hmrl = transitData?.hmrl_uppal || {};

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    Object.values(obj).forEach(deepFreeze);
  }
  return obj;
}

const uppalPoly = geoData?.stadiums?.uppal?.stadium_polygons?.[0];
const chinnPoly = geoData?.stadiums?.chinnaswamy?.stadium_polygons?.[0];

export const STADIUM_PROFILE_IDS = Object.freeze({
  UPPAL: 'uppal',
  CHINNASWAMY: 'chinnaswamy',
});

export const ANOMALIES = Object.freeze([
  {
    id: 'qr_breakdown',
    label: 'QR Scanner Breakdown',
    shortLabel: 'QR Outage',
    target: 'gate-a',
    description: 'Cuts Gate A turnstile scanner speed by 65% and stalls queues.',
  },
  {
    id: 'fallen_spectator',
    label: 'Fallen Spectator / Pinch Obstruction',
    shortLabel: 'Fallen Spectator',
    target: 'north-concourse',
    description: 'Blocks 45% of North Concourse corridor width and triggers velocity turbulence.',
  },
  {
    id: 'counter_flow_push',
    label: 'Opposing Counter-Flow Push',
    shortLabel: 'Counter-Flow',
    target: 'north-concourse',
    description: 'Spikes opposing crowd index C_t toward 0.78 inside concourse & vomitory stairs.',
  },
  {
    id: 'double_train_pulse',
    label: 'Sudden Metro Double-Train Pulse',
    shortLabel: 'Double Train',
    target: 'zone-ex-metro',
    description: 'Drops two back-to-back peak Metro loads (~1,900 people) into Zone Ex in 90 seconds.',
  },
  {
    id: 'metro_backpressure',
    label: 'Post-Match Metro Platform Back-Pressure',
    shortLabel: 'Metro Back-Pressure',
    target: 'zone-ex-metro',
    description: 'Caps Metro stair discharge rate, forcing backward queue spillback into Gates A & B.',
  },
]);

export const TACTICAL_LEVERS = Object.freeze([
  {
    id: 'zigzag_metering',
    label: 'Deploy Police Zig-Zag Metering Hold (150m in Zone Ex)',
    shortLabel: 'Zig-Zag Hold (150m)',
    deployLagTicks: 8, // 2.0 min @ 15s/tick
    travelDelayTicks: 4,
    description: 'Smooths burst Metro pulses into steady gate arrivals using 150m serpentine barricades.',
    impactSummary: 'Caps Gate A/B arrival spike after 2.0 min setup lag',
  },
  {
    id: 'perimeter_cordon_reroute',
    label: 'Outer Perimeter Walk Cordon + PA Reroute',
    shortLabel: 'PA Reroute Walk',
    deployLagTicks: 6, // 1.5 min setup lag
    travelDelayTicks: 14, // 3.5 min REAL exterior walk to quieter gates (zero teleportation!)
    description: 'Diverts 35% of arriving people around the outer perimeter to quiet gates (3.5 min walk delay).',
    impactSummary: '1.5 min setup + 3.5 min exterior walk to Gate D/E',
  },
  {
    id: 'one_way_loop',
    label: 'Lock One-Way Concourse Loop',
    shortLabel: 'One-Way Loop',
    deployLagTicks: 6, // 1.5 min deployment lag
    travelDelayTicks: 0,
    description: 'Separates ingress/egress concourse lanes to eliminate opposing counter-flow (C_t → 0).',
    impactSummary: 'Eliminates counter-flow friction after 1.5 min lag',
  },
  {
    id: 'vip_manual_qr_bypass',
    label: 'Convert Idle VIP Lanes / Manual QR Bypass',
    shortLabel: 'VIP / Manual QR',
    deployLagTicks: 8, // 2.0 min
    travelDelayTicks: 0,
    description: 'Reclaims idle lanes from VIP gates (keeping 2 min/gate) onto Gate A/B and bypasses stalled QR readers.',
    impactSummary: 'Transfers idle VIP lanes to A/B & clears QR stall',
  },
  {
    id: 'phased_upper_hold',
    label: 'Phased Upper-Deck Exit Hold',
    shortLabel: 'Phased Deck Hold',
    deployLagTicks: 6, // 1.5 min
    travelDelayTicks: 0,
    description: 'Meters Upper Deck exit down vomitory stairs so concourses & Metro stairs never spill back.',
    impactSummary: 'Throttles Upper Deck stair outflow by 55% after 1.5 min',
  },
  {
    id: 'invacuation_lockdown',
    label: 'Invacuation Sector Lockdown',
    shortLabel: 'Invacuation Lock',
    deployLagTicks: 10, // 2.5 min
    travelDelayTicks: 0,
    description: 'Seals compromised perimeter gates and holds spectators safely inside protected bowl sectors.',
    impactSummary: 'Stops perimeter inflow & locks holding sectors (2.5 min)',
  },
  {
    id: 'ramt_preposition',
    label: 'Pre-Position RAMT Medical & Police Team',
    shortLabel: 'RAMT Team',
    deployLagTicks: 12, // 3.0 min
    travelDelayTicks: 0,
    description: 'Clears fallen-spectator pinch obstructions faster and stabilizes velocity turbulence spikes.',
    impactSummary: 'Clears pinch blockage & cuts Var(v) spike after 3.0 min',
  },
]);

export const STADIUM_PROFILES = deepFreeze({
  uppal: {
    id: STADIUM_PROFILE_IDS.UPPAL,
    name: 'Rajiv Gandhi International Cricket Stadium, Uppal',
    shortName: 'Uppal (Hyderabad)',
    city: 'Hyderabad, Telangana',
    immutable: true,
    osmWayId: uppalPoly?.osm_id || 'way/839364278',
    polygonAreaM2: uppalPoly?.area_m2 || 92254.7,
    designCapacity: 55000,
    safeMatchdayCapacity: 39200,
    outerHoldingPenNote: 'Asymmetric NE cluster: Stadium Metro (411 m E), NH-163 TSRTC bus drops, and parking converge between Gates A & B.',
    transitSource: {
      agency: 'HMRL / L&T Metro Rail (Hyderabad)',
      mode: hmrl.gtfs_loaded ? 'GTFS loaded (data/gtfs/hmrl/hmrl.zip)' : 'Published ridership bounds + GTFS loader slot (data/gtfs/hmrl/)',
      ridershipBand: `${(hmrl.published_ridership_crore_per_month || [1.24, 1.46]).join('–')} crore/month`,
      peakHeadwayMin: hmrl.normal_peak_headway_min || 5.0,
      matchdayBurstHeadwayMin: hmrl.matchday_burst_headway_min || 3.5,
      paxPerTrainPulse: hmrl.estimated_pax_per_train_pulse || 950,
      primaryStation: 'Stadium Metro Station',
      primaryDistanceM: 410.6,
      secondaryStation: 'NGRI Metro Station',
      secondaryDistanceM: 1025.9,
      busStopsCount900m: geoData?.stadiums?.uppal?.bus_stop_count_900m ?? 0,
      parkingCount900m: geoData?.stadiums?.uppal?.parking_count_900m ?? 8,
    },
    immutableFeatures: [
      { label: 'Stadium Footprint', value: `${Math.round(uppalPoly?.area_m2 || 92255).toLocaleString()} m²`, source: uppalPoly?.osm_id || 'way/839364278' },
      { label: 'Stadium Metro (E)', value: '411 m walk', source: 'OSM node (356–500 m cluster)' },
      { label: 'NH-163 Approach Width', value: '12.0 m effective', source: 'Locked road geometry' },
      { label: 'Vomitory Stair Width', value: '4.5 m / sector', source: '66 people/m/min cap' },
      { label: 'Outer Holding Pen', value: 'Yes (150 m NE buffer)', source: 'Fixed perimeter' },
    ],
    // Ring 1 (Zone Ex) fixed external reservoirs
    zoneEx: [
      { id: 'zone-ex-metro', name: 'Stadium Metro Platform & Stairs (E)', shortLabel: 'Metro Station & Stairs (E)', area: 680, capacity: 3200, widthM: 4.8, isStair: true, baseArrival: 160, distanceM: 411 },
      { id: 'zone-ex-bus', name: 'NH-163 TSRTC Bus Drop Plaza (NE)', shortLabel: 'NH-163 Bus Drop Plaza (NE)', area: 950, capacity: 4500, widthM: 9.0, isStair: false, baseArrival: 75, distanceM: 480 },
      { id: 'zone-ex-parking', name: 'East / South Parking Walkways', shortLabel: 'East/South Parking Walkways', area: 1400, capacity: 6000, widthM: 10.5, isStair: false, baseArrival: 55, distanceM: 620 },
    ],
    // Ring 2 (Boundary) gates — fixed turnstile limits (660 people/turnstile/hour = 11/min)
    gates: [
      { id: 'gate-a', name: 'Gate A (NE Metro)', targetZone: 'north-concourse', lanes: 8, maxLanes: 14, bufferArea: 520, walkFromMetroMin: 5, arrivalShare: 0.34, widthM: 6.4 },
      { id: 'gate-b', name: 'Gate B (NE Highway)', targetZone: 'north-concourse', lanes: 8, maxLanes: 14, bufferArea: 520, walkFromMetroMin: 6, arrivalShare: 0.28, widthM: 6.4 },
      { id: 'gate-c', name: 'Gate C (East)', targetZone: 'east-concourse', lanes: 6, maxLanes: 12, bufferArea: 600, walkFromMetroMin: 8, arrivalShare: 0.16, widthM: 5.4 },
      { id: 'gate-d', name: 'Gate D (South)', targetZone: 'south-concourse', lanes: 6, maxLanes: 12, bufferArea: 650, walkFromMetroMin: 10, arrivalShare: 0.12, widthM: 5.8 },
      { id: 'gate-e', name: 'Gate E (West)', targetZone: 'west-concourse', lanes: 5, maxLanes: 10, bufferArea: 580, walkFromMetroMin: 11, arrivalShare: 0.10, widthM: 5.2 },
    ],
    // Ring 3 (Inner) concourses & bowls
    zones: [
      { id: 'north-concourse', name: 'North Concourse', capacity: 5200, area: 1450, corridorWidthM: 6.8, stairWidthM: 4.5, isStair: false, ring: 'inner' },
      { id: 'south-concourse', name: 'South Concourse', capacity: 5000, area: 1500, corridorWidthM: 7.0, stairWidthM: 4.5, isStair: false, ring: 'inner' },
      { id: 'east-concourse', name: 'East Concourse', capacity: 4200, area: 1250, corridorWidthM: 6.0, stairWidthM: 4.2, isStair: false, ring: 'inner' },
      { id: 'west-concourse', name: 'West Concourse', capacity: 4000, area: 1200, corridorWidthM: 5.8, stairWidthM: 4.0, isStair: false, ring: 'inner' },
      { id: 'lower-bowl', name: 'Lower Bowl', capacity: 21500, area: 7200, corridorWidthM: 12.0, stairWidthM: 8.5, isStair: true, ring: 'inner' },
      { id: 'upper-deck', name: 'Upper Deck', capacity: 17700, area: 6100, corridorWidthM: 9.5, stairWidthM: 7.0, isStair: true, ring: 'inner' },
    ],
    backTestId: 'uppal_ipl_ne_surge',
    backTestLabel: 'Uppal Peak IPL NE Metro/Highway Surge',
    backTestDisclaimer: 'Modeled Engineering Replay (not raw CCTV): demonstrates 10–15 min early warning lead time on Helbing Pressure P = ρ·Var(v) when Stadium Metro + NH-163 bus drops converge on Gates A & B.',
  },

  chinnaswamy: {
    id: STADIUM_PROFILE_IDS.CHINNASWAMY,
    name: 'M. Chinnaswamy Stadium',
    shortName: 'Chinnaswamy (Bengaluru)',
    city: 'Bengaluru, Karnataka',
    immutable: true,
    osmWayId: chinnPoly?.osm_id || 'way/28126916',
    polygonAreaM2: chinnPoly?.area_m2 || 36912.7,
    designCapacity: 40000,
    safeMatchdayCapacity: 32500,
    outerHoldingPenNote: 'ZERO outer holding pens: narrow urban footpaths (Cubbon Rd / Kasturba Cross) open directly into perimeter gates.',
    transitSource: {
      agency: 'BMRCL Namma Metro (GTFS mdb-3634)',
      mode: 'Real GTFS schedules parsed (bmrcl.zip)',
      ridershipBand: `${bmrcl['Cubbon Park']?.daily_departures_one_dir || 190} daily departures/dir`,
      peakHeadwayMin: bmrcl['Cubbon Park']?.peak_evening_headway_min || 4.55,
      matchdayBurstHeadwayMin: bmrcl['Cubbon Park']?.peak_evening_min_gap_min || 1.07,
      paxPerTrainPulse: 1050,
      primaryStation: 'Cubbon Park Metro (Ent. B 241 m)',
      primaryDistanceM: 325.1,
      secondaryStation: 'MG Road Metro Station',
      secondaryDistanceM: 859.9,
      busStopsCount900m: geoData?.stadiums?.chinnaswamy?.bus_stop_count_900m ?? 61,
      parkingCount900m: geoData?.stadiums?.chinnaswamy?.parking_count_900m ?? 50,
    },
    immutableFeatures: [
      { label: 'Stadium Footprint', value: `${Math.round(chinnPoly?.area_m2 || 36913).toLocaleString()} m²`, source: chinnPoly?.osm_id || 'way/28126916' },
      { label: 'Cubbon Park Metro', value: '325 m (Ent B: 241 m)', source: 'BMRCL GTFS mdb-3634' },
      { label: 'MG Road Metro', value: '860 m walk (SE)', source: 'OSM + BMRCL GTFS' },
      { label: 'Footpath Width', value: '3.2–4.0 m urban curb', source: '412 OSM footways' },
      { label: 'Outer Holding Pen', value: 'NONE (0 m² buffer)', source: 'Locked urban curb' },
    ],
    // Ring 1 (Zone Ex) — zero outer holding pen, tight urban footpaths!
    zoneEx: [
      { id: 'zone-ex-metro', name: 'Cubbon Park Metro & Footpath (NW)', shortLabel: 'Cubbon Park Metro (NW)', area: 420, capacity: 1950, widthM: 3.4, isStair: true, baseArrival: 195, distanceM: 325 },
      { id: 'zone-ex-bus', name: 'MG Road / Queen’s Rd Footpath (SE)', shortLabel: 'MG Rd Footpath (SE)', area: 480, capacity: 2200, widthM: 3.8, isStair: false, baseArrival: 90, distanceM: 860 },
      { id: 'zone-ex-parking', name: 'Kasturba Rd Curbside & Park Edge', shortLabel: 'Kasturba Rd Curbside', area: 540, capacity: 2400, widthM: 4.0, isStair: false, baseArrival: 60, distanceM: 450 },
    ],
    // Ring 2 (Boundary) — narrow footpath frontage gates
    gates: [
      { id: 'gate-a', name: 'Gate 4/5 (N Footpath)', targetZone: 'north-concourse', lanes: 6, maxLanes: 10, bufferArea: 190, walkFromMetroMin: 3, arrivalShare: 0.36, widthM: 3.8 },
      { id: 'gate-b', name: 'Gate 7/8 (E Narrow)', targetZone: 'east-concourse', lanes: 5, maxLanes: 9, bufferArea: 170, walkFromMetroMin: 5, arrivalShare: 0.24, widthM: 3.4 },
      { id: 'gate-c', name: 'Gate 9/10 (SE MG Rd)', targetZone: 'south-concourse', lanes: 5, maxLanes: 9, bufferArea: 185, walkFromMetroMin: 7, arrivalShare: 0.16, widthM: 3.5 },
      { id: 'gate-d', name: 'Gate 14/15 (SW Curb)', targetZone: 'south-concourse', lanes: 5, maxLanes: 9, bufferArea: 180, walkFromMetroMin: 8, arrivalShare: 0.13, widthM: 3.6 },
      { id: 'gate-e', name: 'Gate 16/17 (W Park)', targetZone: 'west-concourse', lanes: 5, maxLanes: 9, bufferArea: 210, walkFromMetroMin: 6, arrivalShare: 0.11, widthM: 3.8 },
    ],
    // Ring 3 (Inner)
    zones: [
      { id: 'north-concourse', name: 'North Concourse', capacity: 3800, area: 980, corridorWidthM: 4.8, stairWidthM: 3.4, isStair: false, ring: 'inner' },
      { id: 'south-concourse', name: 'South Concourse', capacity: 3800, area: 1020, corridorWidthM: 5.0, stairWidthM: 3.5, isStair: false, ring: 'inner' },
      { id: 'east-concourse', name: 'East Concourse', capacity: 3100, area: 840, corridorWidthM: 4.2, stairWidthM: 3.1, isStair: false, ring: 'inner' },
      { id: 'west-concourse', name: 'West Concourse', capacity: 3100, area: 860, corridorWidthM: 4.4, stairWidthM: 3.2, isStair: false, ring: 'inner' },
      { id: 'lower-bowl', name: 'Lower Bowl', capacity: 16500, area: 5400, corridorWidthM: 8.5, stairWidthM: 6.2, isStair: true, ring: 'inner' },
      { id: 'upper-deck', name: 'Upper Deck', capacity: 14000, area: 4700, corridorWidthM: 7.4, stairWidthM: 5.2, isStair: true, ring: 'inner' },
    ],
    backTestId: 'chinnaswamy_2025_06_04',
    backTestLabel: 'June 4, 2025 M. Chinnaswamy Gate Failure Chain',
    backTestDisclaimer: 'Modeled Engineering Replay (not raw CCTV): illustrates how zero outer holding pens + rapid BMRCL pulses + stalled gates drive a cascading Helbing Pressure P = ρ·Var(v) breach with 10–15 min early warning lead time.',
  },
});

export function getStadiumProfile(profileId) {
  return STADIUM_PROFILES[profileId] || STADIUM_PROFILES.uppal;
}
