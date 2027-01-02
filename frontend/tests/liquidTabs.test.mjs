import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIQUID_SPRING,
  stepSpring,
  magneticSnap,
  formatGroupedCode,
  normalizeFlexibleInput,
  createShakeDetector,
  navigationDirection,
} from '../src/microInteractions.mjs';

test('critically damped liquid spring settles cleanly to target with negligible overshoot', () => {
  assert.deepEqual(LIQUID_SPRING, { stiffness: 480, damping: 36, mass: 0.75 });
  let state = { position: 0, velocity: 0, settled: false };
  let maxPosition = 0;

  for (let frame = 0; frame < 60; frame += 1) {
    state = stepSpring(state, 200, 1 / 60);
    if (state.position > maxPosition) {
      maxPosition = state.position;
    }
    if (state.settled) {
      break;
    }
  }

  assert.equal(state.settled, true);
  assert.equal(state.position, 200);
  assert.ok(maxPosition <= 201.5, `expected zero/negligible overshoot, got ${maxPosition}`);
});

test('magneticSnap snaps within threshold and passes through outside threshold', () => {
  assert.equal(magneticSnap(48, [0, 50, 100], 4), 50);
  assert.equal(magneticSnap(53.5, [0, 50, 100], 4), 50);
  assert.equal(magneticSnap(3, [0, 50, 100], 4), 0);
  assert.equal(magneticSnap(97, [0, 50, 100], 4), 100);
  assert.equal(magneticSnap(32, [0, 50, 100], 4), 32);
});

test('formatGroupedCode splits long IDs and numbers into groups of four', () => {
  assert.equal(formatGroupedCode('e46d56a4fe7445e2'), 'e46d 56a4 fe74 45e2');
  assert.equal(formatGroupedCode('4111-2222-3333-4444'), '4111 2222 3333 4444');
  assert.equal(formatGroupedCode('e46d56a4'), 'e46d 56a4');
});

test('normalizeFlexibleInput cleans spaces, dashes, and underscores without rejecting input', () => {
  assert.equal(normalizeFlexibleInput('  LINE_A  -  001  '), 'LINE A-001');
  assert.equal(normalizeFlexibleInput('Morning   batch__2'), 'Morning batch 2');
});

test('createShakeDetector triggers on rapid horizontal reversals and ignores smooth pans', () => {
  const detect = createShakeDetector({ windowMs: 400, minReversals: 4, minDeltaPx: 14 });
  assert.equal(detect(100, 0), false);
  assert.equal(detect(130, 30), false);
  assert.equal(detect(160, 60), false);
  assert.equal(detect(190, 90), false);

  const shake = createShakeDetector({ windowMs: 400, minReversals: 4, minDeltaPx: 14 });
  const points = [
    [100, 0],
    [140, 40],
    [100, 80],
    [145, 120],
    [95, 160],
    [145, 200],
  ];
  let triggered = false;
  for (const [x, t] of points) {
    if (shake(x, t)) {
      triggered = true;
    }
  }
  assert.equal(triggered, true);
});

test('navigationDirection reports forward and back cleanly', () => {
  const order = ['overview', 'inspect', 'batch', 'history', 'alerts'];
  assert.equal(navigationDirection(order, 'overview', 'history'), 'forward');
  assert.equal(navigationDirection(order, 'history', 'inspect'), 'back');
});
