/**
 * Hard-Encoded UK SGSA Green Guide (6th Ed.) & India NDMA Stadium Crowd Safety Caps.
 *
 * Physical limits are READ-ONLY constants enforced as hard invariants in simulation.js
 * (never delegated to ML extrapolation).
 */

export const REGULATORY_CAPS = Object.freeze({
  // Hard physical max body-packing jam density (people/m²) — NEVER exceeded in any ring
  maxJamDensity: 5.5,

  // UK SGSA Green Guide turnstile throughput cap
  turnstilePaxPerHour: 660,
  turnstilePaxPerMin: 11, // 660 / 60

  // UK SGSA Green Guide flow rates (people per meter of effective width per minute)
  levelFlowPaxPerMPerMin: 82,
  stairFlowPaxPerMPerMin: 66,

  // Egress time targets (minutes)
  normalBowlEgressMin: 8.0,
  emergencyEgressMinRange: [2.5, 8.0],

  // Standing density limits (people/m²)
  standingLimitMin: 4.7,
  standingLimitMax: 5.0,

  // Fruin / Green Guide operational density bands (people/m²)
  safeThreshold: 2.0,       // < 2.0 -> LoS A-C (Free flow)
  elevatedThreshold: 3.0,   // 2.0 - 3.0 -> LoS D (Elevated load)
  surgeThreshold: 3.5,      // 3.0 - 3.5 -> LoS E (Surge warning)
  criticalThreshold: 3.5,   // > 3.5 -> LoS F (Critical crush risk)
  crushHardLimit: 4.7,      // Standing limit breach

  // Calibrated jostling crowd pressure thresholds (empirical stream-decomposed P_jostle = rho * jostling_var)
  // Empirical range on Jülich + MADRAS: ~0.02 (free flow) -> ~0.15 (train P75 surge) -> ~0.26 (5.5/m² jam)
  helbingPressureWatch: 0.10,
  helbingPressureWarn: 0.15,
  helbingPressureCritical: 0.21,

  // Queue wait alert threshold (minutes)
  waitTimeCriticalMin: 15,
});

export function getMaxPhysicalPax(areaM2) {
  const a = Number(areaM2);
  if (!Number.isFinite(a) || a <= 0) return 0;
  return Math.max(10, Math.floor(a * REGULATORY_CAPS.maxJamDensity));
}

export function computeTimeToCrush(currentDensity, densityRatePerMin, currentPressure = 0, pressureRatePerMin = 0) {
  const rho = Math.max(0, Number(currentDensity) || 0);
  const dRho = Number(densityRatePerMin) || 0;
  const p = Math.max(0, Number(currentPressure) || 0);
  const dP = Number(pressureRatePerMin) || 0;

  if (rho >= REGULATORY_CAPS.crushHardLimit || p >= REGULATORY_CAPS.helbingPressureCritical) {
    return { ttcMinutes: 0, level: 'breach', targetThreshold: REGULATORY_CAPS.crushHardLimit, basis: rho >= REGULATORY_CAPS.crushHardLimit ? 'density' : 'pressure' };
  }

  let ttcDensity = Infinity;
  if (dRho > 0.005) ttcDensity = Math.max(0, REGULATORY_CAPS.crushHardLimit - rho) / dRho;

  let ttcPressure = Infinity;
  if (dP > 0.002) ttcPressure = Math.max(0, REGULATORY_CAPS.helbingPressureCritical - p) / dP;

  let ttcCriticalBand = Infinity;
  if (rho < REGULATORY_CAPS.criticalThreshold && dRho > 0.005) {
    ttcCriticalBand = (REGULATORY_CAPS.criticalThreshold - rho) / dRho;
  }

  const best = Math.min(ttcDensity, ttcPressure, ttcCriticalBand);
  // Unified 20-minute actionable TTC horizon across KPI strip & Zone Control!
  if (!Number.isFinite(best) || best > 20) {
    return { ttcMinutes: null, level: 'stable', targetThreshold: REGULATORY_CAPS.crushHardLimit, basis: 'stable' };
  }
  const basis = best === ttcPressure ? 'pressure' : best === ttcDensity ? 'density-4.7' : 'density-3.5';
  const level = best <= 5 ? 'imminent' : best <= 15 ? 'warning' : 'watch';
  return { ttcMinutes: Number(best.toFixed(1)), level, targetThreshold: REGULATORY_CAPS.crushHardLimit, basis };
}

export function getCorridorCapacityPerMin(widthMeters, isStair = false, efficiencyEta = 1.0) {
  const w = Math.max(0.5, Number(widthMeters) || 1);
  const eta = Math.max(0.18, Math.min(1.0, Number(efficiencyEta) || 1.0));
  const rate = isStair ? REGULATORY_CAPS.stairFlowPaxPerMPerMin : REGULATORY_CAPS.levelFlowPaxPerMPerMin;
  return w * rate * eta;
}
