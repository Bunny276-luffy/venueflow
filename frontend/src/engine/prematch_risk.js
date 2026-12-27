/**
 * Deterministic UK SGSA Green Guide & India NDMA Pre-Match Clearance & Risk Calculator.
 *
 * Parity fixes from audit:
 *   1. Accepts exact `openLanesTotal` (or `gateStates`) so Tab 1 direct turnstile sum,
 *      `assessPreMatchRisk()`, and Tab 2 `buildEventSimulationState()` ALWAYS report
 *      the exact same `openLanesTotal * 11` people/min throughput (zero 2.6× / 4.7× jump).
 *   2. NEVER silently clamps `gatesOpen = 0` -> `gatesTotal` or `lanes = 0` -> `1`.
 *      If all gates are closed (`openLanesTotal === 0`), reports `0 people/min`,
 *      `BLOCKED` queue wait, and Critical `100/100` risk.
 *   3. Weights severe SGSA 8-minute egress breaches accurately (e.g., > 16 min = 2× cap).
 */

import { REGULATORY_CAPS } from './regulatory_caps.js';

export const DEFAULT_TICKET_SPLIT = Object.freeze({
  general: 62,
  vipPavilion: 18,
  studentConcession: 14,
  accreditedStaff: 6,
});

export function normalizeTicketSplit(raw) {
  const g = Math.max(0, Number(raw?.general) || 0);
  const v = Math.max(0, Number(raw?.vipPavilion) || 0);
  const s = Math.max(0, Number(raw?.studentConcession) || 0);
  const a = Math.max(0, Number(raw?.accreditedStaff) || 0);
  const sum = g + v + s + a;
  if (sum <= 0) return { ...DEFAULT_TICKET_SPLIT };
  const rg = Math.round((g / sum) * 100);
  const rv = Math.round((v / sum) * 100);
  const rs = Math.round((s / sum) * 100);
  const ra = Math.max(0, 100 - rg - rv - rs);
  return { general: rg, vipPavilion: rv, studentConcession: rs, accreditedStaff: ra };
}

export function getTicketSplitSum(raw) {
  return (
    Math.max(0, Number(raw?.general) || 0) +
    Math.max(0, Number(raw?.vipPavilion) || 0) +
    Math.max(0, Number(raw?.studentConcession) || 0) +
    Math.max(0, Number(raw?.accreditedStaff) || 0)
  );
}

/**
 * Compute deterministic SGSA / NDMA Pre-Match Clearance & Risk Rubric.
 */
export function assessPreMatchRisk({
  stadium,
  ticketsSold,
  unticketedOuterEstimate = 0,
  ticketSplit,
  gatesOpen = null,
  gatesTotal = null,
  lanesPerGate = 6,
  openLanesTotal = null,
  gateStates = null,
}) {
  const seatCap = Math.max(500, Number(stadium?.seating_capacity) || 10000);
  const safeCap = Math.max(400, Number(stadium?.safe_operational_capacity) || Math.round(seatCap * 0.85));
  const ticketed = Math.max(0, Math.round(Number(ticketsSold) || 0));
  const unticketed = Math.max(0, Math.round(Number(unticketedOuterEstimate) || 0));
  const split = normalizeTicketSplit(ticketSplit);

  // Derive exact gate/lane totals — NEVER silently inflate 0 -> gatesTotal!
  let totG;
  let openG;
  let exactOpenLanes;
  if (Array.isArray(gateStates) && gateStates.length > 0) {
    totG = gateStates.length;
    openG = gateStates.filter(g => g.status === 'Open' && Math.max(0, Math.floor(Number(g.lanes) || 0)) > 0).length;
    exactOpenLanes = gateStates.reduce(
      (sum, g) => sum + (g.status === 'Open' ? Math.max(0, Math.floor(Number(g.lanes) || 0)) : 0),
      0
    );
  } else {
    totG = Math.max(1, Math.round(Number(gatesTotal) ?? stadium?.mapped_gates_total ?? 5));
    const rawOpen = gatesOpen === null || gatesOpen === undefined ? totG : Number(gatesOpen);
    openG = Math.max(0, Math.min(totG, Math.round(Number.isFinite(rawOpen) ? rawOpen : 0)));
    if (openLanesTotal !== null && openLanesTotal !== undefined) {
      exactOpenLanes = Math.max(0, Math.floor(Number(openLanesTotal) || 0));
    } else {
      const lpg = Math.max(0, Math.floor(Number(lanesPerGate) || 0));
      exactOpenLanes = openG * lpg;
    }
  }

  const allBlocked = openG === 0 || exactOpenLanes === 0;

  // 1. Ticketed seating cap compliance
  const seatedCapped = Math.min(ticketed, seatCap);
  const oversoldCount = Math.max(0, ticketed - seatCap);
  const seatUtilPct = Math.round((ticketed / seatCap) * 100);

  // 2. SGSA Turnstile Throughput vs. Peak 45-min Arrival Wave (52% of ticketed fans)
  const peakWave45 = Math.round(seatedCapped * 0.52);
  const totalTurnstileRatePerMin = exactOpenLanes * REGULATORY_CAPS.turnstilePaxPerMin; // exact 11/min/lane
  const cap45Min = totalTurnstileRatePerMin * 45;
  const peakOverflowQueue = Math.max(0, peakWave45 - cap45Min);
  const estPeakQueueWaitMin = allBlocked && peakWave45 > 0
    ? Infinity
    : totalTurnstileRatePerMin > 0
      ? Math.round(peakOverflowQueue / totalTurnstileRatePerMin)
      : 0;

  const avgLanesWhenOpen = openG > 0 ? exactOpenLanes / openG : Math.max(1, Number(lanesPerGate) || 6);
  const recommendedMinLanes = Math.ceil(peakWave45 / (REGULATORY_CAPS.turnstilePaxPerMin * 45));
  const recommendedMinGates = Math.min(
    totG,
    Math.max(1, Math.ceil(recommendedMinLanes / Math.max(1, avgLanesWhenOpen)))
  );

  // 3. SGSA 8-minute Vomitory Stair Egress Estimate
  const scale = seatCap / 40000;
  const totalStairWidthM = Math.max(4.0, 24.0 * Math.sqrt(scale));
  const maxStairEgressPerMin = totalStairWidthM * REGULATORY_CAPS.stairFlowPaxPerMPerMin;
  const estBowlEgressMin = Number((seatedCapped / Math.max(1, maxStairEgressPerMin)).toFixed(1));

  // 4. Outer Holding Area Check (linearly scaled outer buffer area!)
  const bufferM2PerFan = Number(stadium?.outer_buffer_m2_per_fan) || 0.12;
  const estOuterBufferM2 = Math.max(120, Math.round(seatCap * bufferM2PerFan));
  const totalOuterSurgePeople = Math.max(peakOverflowQueue, Math.round(peakWave45 * 0.25)) + unticketed;
  const rawOuterDensity = totalOuterSurgePeople / estOuterBufferM2;
  const unticketedRatio = unticketed / seatCap;

  // Transparent deterministic weighted risk points (0 - 100)
  let riskPoints = 0;
  if (allBlocked && seatedCapped > 0) {
    riskPoints = 100;
  } else {
    if (oversoldCount > 0) riskPoints += 35;
    else if (ticketed > safeCap) riskPoints += 18;
    else if (seatUtilPct >= 88) riskPoints += 8;

    if (!Number.isFinite(estPeakQueueWaitMin) || estPeakQueueWaitMin >= 25) riskPoints += 25;
    else if (estPeakQueueWaitMin >= 15) riskPoints += 16;
    else if (estPeakQueueWaitMin >= 8) riskPoints += 8;

    if (openG / totG < 0.6) riskPoints += 18;
    else if (openG / totG < 0.8) riskPoints += 9;

    if (unticketedRatio >= 0.5) riskPoints += 35;
    else if (unticketedRatio >= 0.15) riskPoints += 20;
    else if (unticketed > 0) riskPoints += 8;

    if (rawOuterDensity >= 4.7) riskPoints += 20;
    else if (rawOuterDensity >= 3.5) riskPoints += 12;
    else if (rawOuterDensity >= 2.0) riskPoints += 6;

    // Realistic SGSA 8-minute egress breach penalty
    if (estBowlEgressMin > REGULATORY_CAPS.normalBowlEgressMin * 2.0) riskPoints += 24;
    else if (estBowlEgressMin > REGULATORY_CAPS.normalBowlEgressMin * 1.4) riskPoints += 16;
    else if (estBowlEgressMin > REGULATORY_CAPS.normalBowlEgressMin) riskPoints += 10;
  }

  const riskScore = Math.min(100, Math.round(riskPoints));

  let riskTier = { key: 'safe', label: 'Low Risk — Green Guide Compliant', color: '#15803D' };
  if (allBlocked && seatedCapped > 0) {
    riskTier = { key: 'critical', label: 'BLOCKED — All Gates Closed', color: '#B91C1C' };
  } else if (riskScore >= 65 || oversoldCount > 0 || unticketedRatio >= 0.45) {
    riskTier = { key: 'critical', label: 'Critical Surge Risk', color: '#B91C1C' };
  } else if (riskScore >= 40 || !Number.isFinite(estPeakQueueWaitMin) || estPeakQueueWaitMin >= 15) {
    riskTier = { key: 'surge', label: 'High Queue Risk', color: '#C2410C' };
  } else if (riskScore >= 20) {
    riskTier = { key: 'elevated', label: 'Moderate Load — Watch Closely', color: '#B45309' };
  }

  const reasons = [];
  if (allBlocked && seatedCapped > 0) {
    reasons.push('All perimeter gates or turnstile lanes are CLOSED (0 people/min). Open gates before crowds arrive.');
  }
  if (oversoldCount > 0) {
    reasons.push(`Ticket manifest (${ticketed.toLocaleString()}) exceeds certified seating (${seatCap.toLocaleString()}) by ${oversoldCount.toLocaleString()} — turnstiles must hard-cap entry.`);
  } else if (ticketed > safeCap) {
    reasons.push(`Tickets sold (${ticketed.toLocaleString()}) exceed safe matchday target (${safeCap.toLocaleString()}).`);
  }
  if (unticketed > 0) {
    reasons.push(`${unticketed.toLocaleString()} estimated unticketed fans outside — filter tickets 150m back at zig-zag barricades (do NOT open bypass gates).`);
  }
  if (!allBlocked && openG < recommendedMinGates) {
    reasons.push(`Only ${openG} of ${totG} gate groups open; recommend at least ${recommendedMinGates} groups (${recommendedMinLanes} lanes) to clear peak 45-min arrivals at 660/hr/lane.`);
  }
  if (!allBlocked && estPeakQueueWaitMin >= 10) {
    reasons.push(`Peak arrival wave exceeds open turnstile rate (${totalTurnstileRatePerMin.toLocaleString()} people/min) → ~${estPeakQueueWaitMin} min outer queue.`);
  }
  if (estBowlEgressMin > REGULATORY_CAPS.normalBowlEgressMin) {
    reasons.push(`Estimated vomitory stair egress (${estBowlEgressMin} min) exceeds SGSA ${REGULATORY_CAPS.normalBowlEgressMin}-min benchmark.`);
  }
  if (rawOuterDensity >= 3.5) {
    reasons.push(`Outer buffer (${estOuterBufferM2.toLocaleString()} m²) overloaded if surges hit simultaneously — deploy police perimeter metering.`);
  }
  if (reasons.length === 0) {
    reasons.push('Ticketed manifest, open turnstiles, outer holding area, and stair egress all meet UK SGSA Green Guide limits.');
  }

  const tierLoad = {
    general: Math.round((seatedCapped * split.general) / 100),
    vipPavilion: Math.round((seatedCapped * split.vipPavilion) / 100),
    studentConcession: Math.round((seatedCapped * split.studentConcession) / 100),
    accreditedStaff: Math.round((seatedCapped * split.accreditedStaff) / 100),
  };

  return {
    method: 'SGSA Green Guide & India NDMA Deterministic Rubric',
    blocked: allBlocked && seatedCapped > 0,
    riskScore,
    riskTier,
    seatUtilPct,
    seatedCapped,
    oversoldCount,
    unticketedOuter: unticketed,
    gatesOpen: openG,
    gatesTotal: totG,
    openLanesTotal: exactOpenLanes,
    turnstileRatePerMin: totalTurnstileRatePerMin,
    estPeakQueueWaitMin,
    estBowlEgressMin,
    recommendedMinGates,
    recommendedMinLanes,
    estOuterBufferM2,
    rawOuterDensity: Number(Math.min(99, rawOuterDensity).toFixed(2)),
    tierLoad,
    ticketSplit: split,
    reasons,
  };
}
