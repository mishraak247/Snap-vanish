import test from 'node:test';
import assert from 'node:assert/strict';
import { Detector } from '../snap-vanish/gesture.js';

// Normalized coordinates for the landmarks the detector measures.
function hand(released = false, drift = 0) {
  const points = Array.from({ length: 21 }, () => ({ x: 0.5 + drift, y: 0.8 }));
  points[9].y = 0.6;
  points[4].y = 0.52;
  points[12].y = released ? 0.68 : 0.52;
  points[8].y = 0.4;
  return [points];
}

const click = new Float32Array(2048);
click[220] = 0.6;
for (const sensitivity of [0, 0.55, 1]) {
  test('Ignore isolated inputs and slow movements at sensitivity ' + sensitivity, () => {
    const detector = new Detector();
    assert.equal(detector.sample(click, 50, sensitivity), false);
    assert.equal(detector.hands(hand(), 900, sensitivity, 1), false);
    assert.equal(detector.hands(hand(true), 960, sensitivity, 1), false);
    assert.equal(detector.sample(click, 1590, sensitivity), false);
    detector.hands(hand(), 2300, sensitivity, 1);
    assert.equal(detector.hands(hand(true), 2700, sensitivity, 1), false);
    assert.equal(detector.sample(click, 2750, sensitivity), false);
  });

  test('Reject whole-hand motion with repeated clicks at sensitivity ' + sensitivity, () => {
    const detector = new Detector();
    for (let i = 0; i < 100; i++) {
      const pose = hand(false, 0.03 * Math.cos(i));
      assert.equal(detector.hands(pose, i * 60, sensitivity, 1), false);
      assert.equal(detector.sample(click, i * 60 + 1, sensitivity), false);
    }
  });

  test('Accept either input order and suppress duplicate snaps at sensitivity ' + sensitivity, () => {
    const detector = new Detector();
    const pose = (time, released) => detector.hands(hand(released), time, sensitivity, 1);
    assert.equal(pose(80, false), false);
    assert.equal(detector.sample(click, 109, sensitivity), false);
    assert.equal(pose(150, true), true);
    assert.equal(pose(200, false), false);
    assert.equal(pose(270, true), false);
    assert.equal(detector.sample(click, 290, sensitivity), false);
    assert.equal(pose(2000, false), false);
    assert.equal(pose(2080, true), false);
    assert.equal(detector.sample(click, 2090, sensitivity), true);
  });
}
