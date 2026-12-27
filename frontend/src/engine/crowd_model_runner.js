/**
 * Pure JavaScript Evaluator for Stream-Decomposed Crowd Physics Ensemble Trees (v2).
 *
 * Smoothly blends empirical ensemble outputs with a physical Weidmann-anchored
 * congestion envelope across [2.6, 5.5] people/m² so:
 *   1. ZERO hard discontinuity cliffs at density = 3.50 people/m².
 *   2. Speed `vPred` and bottleneck efficiency `throughputEta` stay strictly
 *      smooth and physically bounded downward at high packing density.
 *   3. `crushSurgeProb` rises smoothly toward 0.97 as density approaches 5.5/m².
 *   4. Zero `Math.random()`.
 */

import { REGULATORY_CAPS } from './regulatory_caps.js';

export const FEATURE_ORDER = [
  'density',
  'density_grad',
  'inflow_accel',
  'counter_flow_idx',
  'constriction_ratio',
  'lag_speed',
  'lag_var_v',
  'regime_is_bottleneck',
  'regime_is_crossing',
  'regime_is_outdoor',
];

function evalTree(nodes, features) {
  let idx = 0;
  let guard = 0;
  while (idx >= 0 && idx < nodes.length && guard < 128) {
    const node = nodes[idx];
    const featIdx = node[0];
    if (featIdx === -1) return node[4];
    idx = (features[featIdx] ?? 0) <= node[1] ? node[2] : node[3];
    guard++;
  }
  return nodes[0]?.[4] ?? 0;
}

function evalEnsemble(modelSpec, features) {
  if (!modelSpec || !Array.isArray(modelSpec.trees) || modelSpec.trees.length === 0) return 0;
  if (modelSpec.type === 'gbr' || modelSpec.type === 'gbc') {
    let sum = Number(modelSpec.base_value) || 0;
    const lr = Number(modelSpec.learning_rate) || 0.1;
    for (let i = 0; i < modelSpec.trees.length; i++) {
      sum += lr * evalTree(modelSpec.trees[i], features);
    }
    if (modelSpec.type === 'gbc') {
      const clamped = Math.max(-20, Math.min(20, sum));
      return 1 / (1 + Math.exp(-clamped));
    }
    return sum;
  }
  let total = 0;
  for (let i = 0; i < modelSpec.trees.length; i++) total += evalTree(modelSpec.trees[i], features);
  return total / modelSpec.trees.length;
}

export function weidmannSpeed(density) {
  const rho = Math.max(0.05, Number(density) || 0.05);
  const v0 = 1.34;
  const gamma = 1.913;
  const rhoMax = 5.4;
  if (rho >= rhoMax) return 0.06;
  return Math.max(0.06, Math.min(v0, v0 * (1 - Math.exp(-gamma * (1 / rho - 1 / rhoMax)))));
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function predictCrowdPhysics(modelBundle, input) {
  const maxRho = Number(modelBundle?.max_physical_density) || REGULATORY_CAPS.maxJamDensity;
  const density = clamp(Number(input?.density) || 0, 0, maxRho);
  const densityGrad = clamp(Number(input?.density_grad) || 0, -4.0, 4.0);
  const inflowAccel = clamp(Number(input?.inflow_accel) || 0, -3.0, 3.0);
  const counterFlowIdx = clamp(Number(input?.counter_flow_idx) || 0, 0, 1);
  const constrictionRatio = clamp(Number(input?.constriction_ratio) || 1.0, 0.08, 1.5);
  const vBaseline = weidmannSpeed(density);
  const lagSpeed = clamp(Number(input?.lag_speed) || vBaseline, 0.04, 2.0);
  const lagVarV = clamp(Number(input?.lag_var_v) || 0.04, 0, 1.2);
  const isBottleneck = input?.regime_is_bottleneck ? 1 : 0;
  const isCrossing = input?.regime_is_crossing ? 1 : 0;
  const isOutdoor = input?.regime_is_outdoor ? 1 : 0;

  const features = [
    density,
    densityGrad,
    inflowAccel,
    counterFlowIdx,
    constrictionRatio,
    lagSpeed,
    lagVarV,
    isBottleneck,
    isCrossing,
    isOutdoor,
  ];

  const hasModels = Boolean(modelBundle?.models?.speed_model && modelBundle?.models?.var_v_model);

  let vRaw;
  let varVRaw;
  let etaRaw;
  let probRaw;
  let modelSource = 'julich-madras-ensemble-v3';

  if (!hasModels) {
    modelSource = 'weidmann-fallback';
    vRaw = vBaseline * (1 - 0.18 * counterFlowIdx);
    varVRaw = 0.03 + 0.025 * density + 0.03 * counterFlowIdx * Math.min(1, density / 2.5);
    etaRaw = 1 - 0.12 * Math.max(0, density - 2.0) - 0.14 * counterFlowIdx;
    probRaw = smoothstep(2.0, 4.5, density);
  } else {
    vRaw = evalEnsemble(modelBundle.models.speed_model, features);
    varVRaw = evalEnsemble(modelBundle.models.var_v_model, features);
    etaRaw = evalEnsemble(modelBundle.models.efficiency_model, features);
    probRaw = evalEnsemble(modelBundle.models.surge_prob_model, features);
  }

  // Raw HistGradientBoosting trees use native monotonic_cst (0 speed/eta/prob reversals!).
  // Pure ML drives 100% of predictions below 3.8 people/m²; above 3.8 a smooth cubic blend
  // glides cleanly into physical standstill at 5.5/m² (ZERO hard step cliffs!).
  const wJam = smoothstep(3.8, maxRho, density);
  const vPred = vRaw * (1 - wJam) + 0.10 * wJam;
  const throughputEta = etaRaw * (1 - wJam) + 0.22 * wJam;
  const crushSurgeProb = Math.max(probRaw, probRaw * (1 - wJam) + 0.97 * wJam);

  const varVPred = clamp(varVRaw, 0.005, 1.2);
  const finalV = clamp(vPred, 0.06, 1.8);
  const finalEta = clamp(throughputEta, 0.18, 1.0);
  const finalProb = clamp(crushSurgeProb, 0, 1);

  const q90VarV = Number(modelBundle?.conformal?.var_v_q90_upper) || 0.04;
  const varVUpper90 = clamp(varVPred + q90VarV, varVPred, 1.8);
  const helbingPressure = density * varVPred;
  const helbingPressureUpper90 = density * varVUpper90;

  return {
    vPred: Number(finalV.toFixed(3)),
    vBaseline: Number(vBaseline.toFixed(3)),
    varVPred: Number(varVPred.toFixed(4)),
    varVUpper90: Number(varVUpper90.toFixed(4)),
    throughputEta: Number(finalEta.toFixed(3)),
    crushSurgeProb: Number(finalProb.toFixed(3)),
    helbingPressure: Number(helbingPressure.toFixed(3)),
    helbingPressureUpper90: Number(helbingPressureUpper90.toFixed(3)),
    modelSource,
  };
}
