/**
 * Pure interaction helpers & physics primitives for DefectRAG's tactile UI:
 * - Critically damped spring integrator (stiffness 480, damping 36, mass 0.75)
 * - Magnetic snap for scrubbers & comparison sliders
 * - Grouped 4-character ID/number formatting (e.g. "e46d 56a4 fe74 45e2")
 * - Forgiving format normalization (strips stray spaces, dashes, underscores)
 * - Shake-to-find-cursor direction-reversal detector
 */

export const LIQUID_SPRING = Object.freeze({
  stiffness: 480,
  damping: 36,
  mass: 0.75,
});

/**
 * Advance a 1D damped harmonic oscillator by dt seconds (semi-implicit Euler).
 * Sub-steps to keep stability even on slow frames.
 */
export function stepSpring(state, target, dtSeconds, config = LIQUID_SPRING) {
  const { stiffness, damping, mass } = config;
  const clampedDt = Math.min(Math.max(dtSeconds, 0), 0.05);
  const subSteps = 2;
  const stepDt = clampedDt / subSteps;

  let position = state.position;
  let velocity = state.velocity;

  for (let i = 0; i < subSteps; i += 1) {
    const displacement = position - target;
    const force = -stiffness * displacement - damping * velocity;
    const acceleration = force / mass;
    velocity += acceleration * stepDt;
    position += velocity * stepDt;
  }

  const settled = Math.abs(target - position) < 0.08 && Math.abs(velocity) < 0.4;
  if (settled) {
    return { position: target, velocity: 0, settled: true };
  }
  return { position, velocity, settled: false };
}

/**
 * Snap a numeric value to the nearest landmark when within `threshold`.
 */
export function magneticSnap(value, landmarks = [0, 50, 100], threshold = 4) {
  for (const landmark of landmarks) {
    if (Math.abs(value - landmark) <= threshold) {
      return landmark;
    }
  }
  return value;
}

/**
 * Split long IDs or numbers into readable groups of four characters.
 * Example: "e46d56a4fe7445e2" -> "e46d 56a4 fe74 45e2"
 */
export function formatGroupedCode(value, maxChars = 16) {
  const cleaned = String(value || '')
    .replace(/[\s\-_]+/g, '')
    .slice(0, maxChars);
  if (!cleaned) {
    return '';
  }
  const groups = [];
  for (let i = 0; i < cleaned.length; i += 4) {
    groups.push(cleaned.slice(i, i + 4));
  }
  return groups.join(' ');
}

/**
 * Accept any human-typed format (extra spaces, dashes, underscores) and normalize cleanly.
 */
export function normalizeFlexibleInput(raw) {
  return String(raw || '')
    .trim()
    .replace(/[\s_]+/g, ' ')
    .replace(/\s*-\s*/g, '-');
}

/**
 * Track rapid horizontal pointer reversals to trigger the "shake to find cursor" ring.
 */
export function createShakeDetector({ windowMs = 420, minReversals = 4, minDeltaPx = 14 } = {}) {
  let lastX = null;
  let lastDir = 0;
  let reversals = [];

  return function onMove(x, nowMs) {
    if (lastX === null) {
      lastX = x;
      return false;
    }
    const delta = x - lastX;
    if (Math.abs(delta) < minDeltaPx) {
      return false;
    }
    const dir = delta > 0 ? 1 : -1;
    lastX = x;

    if (lastDir !== 0 && dir !== lastDir) {
      reversals.push(nowMs);
    }
    lastDir = dir;

    const cutoff = nowMs - windowMs;
    reversals = reversals.filter((stamp) => stamp >= cutoff);

    if (reversals.length >= minReversals) {
      reversals = [];
      return true;
    }
    return false;
  };
}

/**
 * Determine slide direction ("forward" | "back") between two ordered navigation keys.
 */
export function navigationDirection(order, fromId, toId) {
  const fromIdx = order.indexOf(fromId);
  const toIdx = order.indexOf(toId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) {
    return 'forward';
  }
  return toIdx > fromIdx ? 'forward' : 'back';
}
