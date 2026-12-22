import test from "node:test";
import assert from "node:assert/strict";
import { normalizePrefs, frameGate, setPrefs } from "../src/frameRate.js";
test("default is high and malformed preferences reset safely", () => {
  for (const value of [null, {}, { limit: 0, show: "false" }])
    assert.deepEqual(normalizePrefs(value), {
      limit: 144,
      show: false,
      christmas: true,
    });
});
test("rate changes preserve fractional deadlines and missed frames do not cause bursts", () => {
  const draw = frameGate();
  for (const hz of [60, 90, 120, 144, 165, 240]) {
    for (const limit of [30, 60, 144]) {
      setPrefs({ limit });
      let count = 0;
      for (let i = 0; i < hz * 5; i++)
        if (draw((i * 1000) / hz, i === 0)) count++;
      assert(
        Math.abs(count - 5 * Math.min(hz, limit)) <= 1,
        [hz, limit, count].join("/"),
      );
    }
  }
  assert(draw(25000));
  assert(!draw(25001));
});
