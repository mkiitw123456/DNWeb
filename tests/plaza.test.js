import test from "node:test";
import assert from "node:assert/strict";
import { route, walkable } from "../shared/plaza.js";
import { dailyBudget, warnForDay } from "../shared/traffic-budget.js";
test("plaza path skirts fountain, bounds and an occupied destination", () => {
  const path = route(144, 178, 336, 178);
  assert.deepEqual(path.at(-1), [336, 178]);
  assert(path.every((p) => walkable(...p)));
  assert(!walkable(240, 178));
  assert(!walkable(-1, 90));
  const occupied = new Set([178 * 480 + 336]);
  assert.notDeepEqual(route(144, 178, 336, 178, occupied).at(-1), [336, 178]);
});
test("one owner DM per over-budget Taipei day, retry after failure", async () => {
  const sent = new Set(),
    calls = [];
  const send = async (m, msg, id) => {
    calls.push(id);
    return "";
  };
  const check = (day, bytes, fn = send) =>
    warnForDay(day, bytes, "100000000000000000", sent, fn);
  await check(100, dailyBudget);
  assert.equal(calls.length, 0);
  await assert.rejects(check(100, dailyBudget + 1, async () => "offline"));
  await check(100, dailyBudget + 1);
  await check(100, dailyBudget * 2);
  await check(101, dailyBudget * 2);
  assert.deepEqual(calls, ["ddstar-traffic-100", "ddstar-traffic-101"]);
});
