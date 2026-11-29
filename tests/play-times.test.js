import test from "node:test";
import assert from "node:assert/strict";
import {playTimeAt, validatePlayTimes} from "../shared/play-times.js";

test("weekly play times use Taipei calendar days, multiple intervals and exclusive ends", () => {
  const days = Array(7).fill(null);
  days[0] = [["08:00","10:00"],["20:00","00:00"]];
  days[1] = [];
  const at = iso => playTimeAt(days,Date.parse(iso));
  assert.equal(validatePlayTimes(days),"");
  assert.equal(at("2026-11-30T00:00Z").matches,true);
  assert.equal(at("2026-11-30T02:00Z").matches,false);
  assert.equal(at("2026-11-30T15:59Z").matches,true);
  assert.match(at("2026-11-30T16:00Z").hint,/週二整天/);
  assert.equal(at("2026-12-01T16:00Z"),null);
  days[0].push(["09:00","10:30"]);
  assert.match(validatePlayTimes(days),/重疊/);
  days[0] = [["23:00","03:00"]];
  assert.match(validatePlayTimes(days),/跨日/);
});
