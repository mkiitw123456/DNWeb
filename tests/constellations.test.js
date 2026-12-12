import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { activityAction, activityView } from "../server/activities.js";
import { activityTransaction } from "../server/activity-store.js";
import { constellations, tierFromRate } from "../shared/constellation-catalog.js";
import {
  STAR_DRAW_COST,
} from "../server/constellations.js";

let folder;
const admin = { id: "star-admin", username: "Star Admin", active: true, admin: true };
const users = [admin, ...Array.from({ length: 6 }, (_, i) => ({
  id: `star-${i}`, username: `Star ${i}`, active: true,
}))];
const now = Date.parse("2026-11-30T12:00:00+08:00");
const dayOf = async (user) => (await activityView(user, users, now)).aquarium.day;
const viewOf = (user) => activityView(user, users, now);
const draw = (user, day, payload = {}) => activityAction(user, users, "star.draw", {
  day, submissionId: crypto.randomUUID(), ...payload,
}, now);
const checkIn = async (user) => {
  const day = await dayOf(user);
  await activityAction(user, users, "aquarium.checkIn", { day }, now);
  return day;
};
const grant = (user, delta) => activityAction(admin, users, "activity.adjust", {
  submissionId: crypto.randomUUID(), memberId: user.id, delta, reason: "test stars",
}, now);
const patchMember = (id, patch) => activityTransaction(async (db) => {
  const member = (await db.get(`member_${id}`)) || { memberId: id, total: 0, count: 0 };
  db.set(`member_${id}`, { ...member, ...patch });
});

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "dnweb-constellations-"));
  process.env.LOCAL_DATA_DIR = folder;
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
});
after(() => rm(folder, { recursive: true, force: true }));

test("view exposes the full card catalog and free draw unlocks after check-in", async () => {
  const user = users[1];
  const before = await viewOf(user);
  assert.equal(before.constellation.total, constellations.length);
  const traveler = before.constellation.entries.find(c=>c.id==="cat-traveler");
  assert.equal(traveler.name,"貓貓頭");
  assert.equal(traveler.tier,"ancient");
  assert.equal(before.constellation.entries.length, constellations.length);
  assert.equal(before.constellation.freeAvailable, false);
  await assert.rejects(draw(user, before.aquarium.day), { status: 409 });
  const day = await checkIn(user);
  const after = await viewOf(user);
  assert.equal(after.constellation.day, day);
  assert.equal(after.constellation.freeAvailable, true);
  const result = await draw(user, day);
  assert.equal(result.free, true);
  assert.equal(result.delta, result.bonusStars);
  assert.equal(result.duplicate, false);
  assert.ok(result.fragments >= 1 && result.fragments <= result.need);
  const updated = await viewOf(user);
  assert.equal(updated.constellation.freeAvailable, false);
  assert.equal(updated.constellation.drawsToday, 1);
});

test("paid draws cost stars beyond the former daily limit, and never alter the weekly board", async () => {
  const user = users[2];
  await checkIn(user);
  await grant(user, 200);
  const baseline = await viewOf(user);
  const starting = baseline.member.total;
  const results = [];
  for (let i = 0; i < 12; i++) {
    const result = await draw(users[2], await dayOf(user), { paid: true });
    assert.equal(result.free, false);
    assert.equal(result.delta, -STAR_DRAW_COST + result.bonusStars);
    results.push(result);
  }
  const view = await viewOf(user);
  assert.equal(view.member.total, starting + results.reduce((n, r) => n + r.delta, 0));
  assert.equal(view.constellation.paidUsed, 12);
  assert.equal(view.weekly, baseline.weekly);
  assert.equal(view.weeklyCount, baseline.weeklyCount);
  assert.equal(view.constellation.freeAvailable, true);
});

test("full collection turns new fragments into dust, which buys one fragment at the displayed tier price", async () => {
  const user = users[3];
  const all = Object.fromEntries(constellations.map((c) => [c.id, c.need]));
  await patchMember(user.id, { constellations: all, starDust: 0, total: 100 });
  const duplicate = await draw(user, await dayOf(user), { paid: true });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.dustDelta, 2);
  assert.equal(duplicate.bonusStars, 0);
  assert.equal((await viewOf(user)).constellation.dust, 2);

  await patchMember(user.id, { constellations: {}, starDust: 350 });
  const day = await dayOf(user);
  const exchange = (id, mode = "fragment") => activityAction(user, users, "star.exchange", {
    day, submissionId: crypto.randomUUID(), mode, constellationId: id,
  }, now);
  assert.deepEqual((await viewOf(user)).constellation.tiers.map(t => t.fragmentDust), [50, 100, 200, null]);
  await assert.rejects(exchange("orion", "light"), {status:409});
  await assert.rejects(exchange("she-yilang"), {status:409});
  await assert.rejects(exchange("giyu"), {status:409});
  await assert.rejects(exchange("cat-traveler"), {status:409});
  for (const [id, price, balance] of [["aries",50,300],["orion",100,200],["draco",200,0]]) {
    const result = await exchange(id);
    assert.equal(result.dustDelta, -price);
    assert.equal(result.dust, balance);
    assert.equal(result.fragments, 1);
  }
  await assert.rejects(exchange("aries"), {status:409});
});

test("unit rolls select tiers across all 100 percentile buckets", () => {
  const counts = { common: 0, rare: 0, legend: 0, ancient: 0 };
  for (let i = 0; i < 100; i++) counts[tierFromRate((i + 0.5) / 100).id]++;
  assert.deepEqual(counts, { common: 58, rare: 30, legend: 10, ancient: 2 });
  assert.equal(tierFromRate(0.6).id, "rare");
  assert.equal(tierFromRate(0.9).id, "legend");
});

test("the twentieth pull guarantees a legendary constellation and restarts the cycle", async () => {
  const user = users[4];
  await patchMember(user.id, { total: 100, starPity: 19, constellations: {} });
  const result = await draw(user, await dayOf(user), { paid: true });
  assert.equal(result.forced, true);
  assert.equal(result.baseTier ?? result.tier, "legend");
  assert.equal(result.pity, 0);
  assert.equal((await viewOf(user)).constellation.pity, 0);
});

test("replaying the same submission returns the original draw without spending twice", async () => {
  const user = users[5];
  await patchMember(user.id, { total: 100, constellations: {} });
  const day = await dayOf(user);
  const payload = { day, submissionId: "retry-star-draw-0001", paid: true };
  const first = await activityAction(user, users, "star.draw", payload, now);
  const second = await activityAction(user, users, "star.draw", { ...payload }, now);
  assert.deepEqual(second, first);
  assert.equal((await viewOf(user)).member.total, 100 + first.delta);
  assert.equal((await viewOf(user)).constellation.drawsToday, 1);
  await assert.rejects(activityAction(user, users, "star.draw", {
    ...payload, paid: false,
  }, now), { status: 409 });
});

test("invalid day, short balance and malformed submission are rejected", async () => {
  const user = users[4];
  await patchMember(user.id, { total: 0 });
  const day = await dayOf(user);
  await assert.rejects(draw(user, "2020-01-01"), { status: 409 });
  await assert.rejects(draw(user, day, { paid: true }), { status: 409 });
  await assert.rejects(activityAction(user, users, "star.draw", {
    day, submissionId: "short",
  }, now), { status: 400 });
});

test("ten draws guarantee two actual gold cards across every possible starting position", async () => {
  const user = users[5], day = await dayOf(user);
  for (let start = 0; start < 20; start++) {
    await patchMember(user.id, {total:30, starPity:start});
    const payload = {paid:true,count:10,submissionId:crypto.randomUUID()};
    const result = await draw(user,day,payload);
    assert.equal(result.cards.length,10);
    assert.ok(result.cards.filter(c=>c.tier==="rare").length>=2);
    for (const [i,card] of result.cards.entries()) {
      const turn = (start+i)%20+1;
      if (turn===20) assert.equal(card.baseTier ?? card.tier,"legend");
      if (turn%5===0) assert.notEqual(card.tier,"common");
    }
    assert.equal(result.after,result.bonusStars);
    assert.equal(result.pity,(start+10)%20);
    assert.deepEqual(await draw(user,day,payload),result);
    assert.equal((await viewOf(user)).member.total,result.after);
  }
  await patchMember(user.id,{total:29});
  await assert.rejects(draw(user,day,{paid:true,count:10}),{status:409});
  assert.equal((await viewOf(user)).member.total,29);
});

