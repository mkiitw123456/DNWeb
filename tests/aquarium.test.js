import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { activityAction, activityView } from "../server/activities.js";
import { fishById, fishCatalog, drawFishSpecies, fishTiers } from "../shared/fish-catalog.js";

import { feedAquarium } from "../server/aquarium.js";
import { activityTransaction } from "../server/activity-store.js";

let folder;
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "dnweb-aquarium-"));
  process.env.LOCAL_DATA_DIR = folder;
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
});
after(() => rm(folder, { recursive: true, force: true }));

const users = Array.from({ length: 28 }, (_, i) => ({
  id: `fish-${i}`,
  username: `Fish ${i}`,
  active: true,
}));
const view = (user, now) => activityView(user, users, now);
const checkIn = (user, day, now) =>
  activityAction(user, users, "aquarium.checkIn", { day }, now);

test("same-day requests share one fish across tabs, preserving daily game counts in either order", async () => {
  const now = Date.parse("2026-10-15T12:00:00+08:00");
  const [a, b] = users;
  const initial = await view(a, now);
  const day = initial.aquarium.day;
  const fortune = initial.activities.find((x) => x.id === "fortune");
  const playFortune = (user) =>
    activityAction(
      user,
      users,
      "activity.submit",
      {
        submissionId: crypto.randomUUID(),
        activityId: "fortune",
        version: fortune.version,
        round: 0,
        day,
      },
      now,
    );

  assert.equal(initial.aquarium.fishCount, 0);
  assert.equal(initial.aquarium.checkedInToday, false);
  const results = await Promise.all(
    Array.from({ length: 6 }, () => checkIn(a, day, now)),
  );
  assert.ok(results.every((r) => r.totalCheckIns === 1 && r.checkedInToday));
  assert.equal(results.filter(r => r.reward === 60).length, 1);
  assert.ok(results.every(r => r.balance === initial.member.total + 60));
  const credited = await view(a, now);
  assert.equal(credited.member.total, initial.member.total + 60);
  assert.equal(credited.weekly, initial.weekly);
  assert.equal(credited.weeklyCount, initial.weeklyCount);
  const drawn = results[0].todayFish;
  assert.ok(fishById.has(drawn));
  for (const r of results) {
    assert.equal(r.todayFish, drawn);
    assert.deepEqual(r.species, [drawn]);
    assert.deepEqual(r.owners, [a.username]);
    assert.deepEqual(r.collection, { [drawn]:1 });
  }
  assert.deepEqual((await view(b, now)).aquarium.collection,{});
  assert.equal((await view(b, now)).aquarium.checkedInToday, false);
  await Promise.all([playFortune(a), playFortune(b)]);
  const retry = await checkIn(a, day, now);
  assert.equal(retry.totalCheckIns, 1);
  assert.equal(retry.reward, 0);
  assert.equal(retry.balance, (await view(a,now)).member.total);
  assert.deepEqual(retry.collection, results[0].collection);
  assert.equal((await checkIn(b, day, now)).totalCheckIns, 2);
  for (const user of [a, b]) {
    const updated = await view(user, now);
    assert.equal(updated.aquarium.totalCheckIns, 2);
    assert.equal(updated.aquarium.checkedInToday, true);
    assert.equal(updated.activities.find((x) => x.id === "fortune").used, 1);
    assert.equal(updated.member.count, 1);
  }
});

test("09:00 Taiwan resets daily eligibility and starts an empty tank on the first", async () => {
  const beforeReset = Date.parse("2027-01-01T08:59:59+08:00");
  const reset = beforeReset + 1000;
  const [user] = users;
  const december = await checkIn(user, "2026-12-31", beforeReset);
  assert.equal(december.month, "2026-12");
  assert.equal(december.totalCheckIns, 1);
  const january = (await view(user, reset)).aquarium;
  assert.equal(january.day, "2027-01-01");
  assert.equal(january.fishCount, 0);
  assert.deepEqual(january.owners, []);
  assert.equal(january.checkedInToday, false);
  assert.deepEqual(january.collection, december.collection);
  assert.equal(january.todayFish, null);
  await assert.rejects(checkIn(user, december.day, reset), { status: 409 });
  const renewed = await checkIn(user, january.day, reset);
  assert.equal(renewed.totalCheckIns, 1);
  assert.equal(renewed.reward, 60);
  assert.equal(renewed.balance, december.balance + 60);
  const tomorrow = (await view(user, reset + 86400000)).aquarium;
  assert.equal(tomorrow.totalCheckIns, 0);
  assert.equal(tomorrow.checkedInToday, false);
  assert.equal(
    (await checkIn(user, tomorrow.day, reset + 86400000)).totalCheckIns,
    1,
  );
});

test("a full aquarium continues recording participation, including simultaneous sign-ins", async () => {
  const now = Date.parse("2027-08-15T11:00:00+08:00");
  const { day, capacity } = (await view(users[0], now)).aquarium;
  await Promise.all(users.map((user) => checkIn(user, day, now)));
  const full = (await view(users[0], now)).aquarium;
  assert.equal(capacity, 24);
  assert.equal(full.fishCount, capacity);
  assert.equal(full.totalCheckIns, users.length);
  assert.equal(full.species.length,capacity);
  assert.equal(new Set(full.owners).size,capacity);
  assert.ok(full.species.every(s=>fishById.has(s)));
  const { reward, balance, at, ...retry } = await checkIn(users[0], day, now);
  const saved = (await view(users[0], now)).member;
  assert.deepEqual(retry, full);
  assert.equal(reward, 0);
  assert.equal(balance, saved.total);
  assert.equal(at, saved.lastRecordAt);
});

test("cached lobby summaries exclude private fields and roll over at Taipei 09:00", async () => {
  const before = Date.parse("2028-04-01T08:59:59+08:00");
  const [member] = users;
  const summary = now => activityAction(member, users, "activity.summary", {}, now);
  await checkIn(member, "2028-03-31", before);
  const previous = await summary(before);
  assert.deepEqual(Object.keys(previous).sort(), ["day", "feeds", "leaderboard", "owners", "period", "species", "totalCheckIns"]);
  assert.deepEqual(previous.owners,[member.username]);
  assert.ok(fishById.has(previous.species[0]));
  assert.equal(previous.totalCheckIns, 1);
  const next = await summary(before + 1000);
  assert.equal(next.day, "2028-04-01");
  assert.equal(next.totalCheckIns, 0);
});

test("a hundred rarity tickets have the advertised distribution", () => {
  const counts=fishTiers.map(()=>0);
  for(let i=0;i<100;i++){
    const id=drawFishSpecies(limit=>limit===100?i:0);
    counts[fishById.get(id).tier]++;
  }
  assert.deepEqual(counts, fishTiers.map(t=>t.rate));
});

test("existing guide numbers stay stable and every catalog entry can be drawn", () => {
  const originalIds = [
    "mint", "honey", "rice", "cherry", "tux", "tiger", "pennant", "cobalt",
    "orchid", "leopard", "maple", "plume", "aurora", "solstice", "lunar", "corona",
  ];
  assert.deepEqual(fishCatalog.slice(0, originalIds.length).map(fish => fish.id), originalIds);
  assert.equal(fishById.size, fishCatalog.length);

  let firstTicket = 0;
  for (const [tier, { rate }] of fishTiers.entries()) {
    const eligible = fishCatalog.filter(fish => fish.tier === tier);
    const drawn = new Set();
    for (let index = 0; index < eligible.length; index++) {
      const rolls = [firstTicket, index];
      drawn.add(drawFishSpecies(limit => {
        const value = rolls.shift();
        assert.ok(value >= 0 && value < limit);
        return value;
      }));
    }
    assert.deepEqual(drawn, new Set(eligible.map(fish => fish.id)));
    firstTicket += rate;
  }
});

test("feeding charges once and awards only the feeder's eligible evolved fish", async () => {
  const [a,b] = users, day="2030-01-02", now=Date.parse(day+"T12:00:00+08:00");
  await activityTransaction(async db=>{
    db.set("aquarium_current",{day,totalCheckIns:4,species:["mint","mint","mint","mint"],
      ownerIds:[a.id,b.id,null,a.id],owners:["A","B","A","A"]});
    db.set("member_"+a.id,{total:6,fishCollection:{mint:2}});
  });
  let rolls=0;
  const roll = limit => limit === 100 ? [5,4][rolls++] : 0;
  const result = await feedAquarium(a,day,"feed-once",now,roll);
  assert.equal(rolls,2);
  assert.deepEqual(result.species.slice(0,3),["mint","mint","mint"]);
  assert.ok(fishById.get(result.species[3]).tier>0);
  assert.deepEqual(result.collection,{mint:2,[result.species[3]]:1});
  assert.equal(result.balance,3);
  assert.deepEqual(await feedAquarium(a,day,"feed-once",now,roll),result);
  await feedAquarium(a,day,"again",now,()=>99);
  await assert.rejects(()=>feedAquarium(a,day,"broke",now),{status:409});
  await assert.rejects(()=>feedAquarium(a,"2030-01-03","empty",now),{status:409});
  const saved=await activityTransaction(db=>db.get("member_"+a.id));
  assert.equal(saved.total,0);
  assert.deepEqual(saved.fishCollection,result.collection);
});

test("the fifteenth feed banks a guaranteed evolution until an owned fish is eligible", async () => {
  const [a,b] = users, day="2030-02-02", now=Date.parse(day+"T12:00:00+08:00");
  await activityTransaction(async db=>{
    db.set("aquarium_current",{day,totalCheckIns:2,species:["mint","mint"],ownerIds:[b.id,b.id]});
    db.set("member_"+a.id,{total:9,feedProgress:13});
  });
  const feed = id => feedAquarium(a,day,id,now,limit=>limit-1);
  await feed("feed14");
  const bank = await feed("feed15");
  assert.deepEqual(bank.before,bank.species);
  await activityTransaction(async db=>{
    const tank=await db.get("aquarium_current");
    db.set("aquarium_current",{...tank,ownerIds:[b.id,a.id]});
  });
  const evo=await feed("feed16");
  assert.equal(evo.species[0],"mint");
  assert.notEqual(evo.species[1],"mint");
  assert.equal(evo.collection[evo.species[1]],1);
  assert.deepEqual(await feed("feed16"),evo);
  assert.equal((await activityTransaction(db=>db.get("member_"+a.id))).feedProgress,0);
});

test("watchers receive another member's fish and only a change flag when caught up", async () => {
  const now=Date.parse("2099-03-12T12:00:00+08:00"), day="2099-03-12";
  const watch=(known,time)=>activityAction(users[1],users,"activity.summary",{separateRank:true,known},time);
  const known={day,totalCheckIns:0,feeds:0};
  assert.equal((await watch(known,now)).unchanged,true);
  const own=await checkIn(users[0],day,now+1000);
  const next=await watch(known,now+6000);
  assert.deepEqual(next.species,own.species);
  assert.deepEqual(next.owners,[users[0].username]);
  assert.ok(!("leaderboard" in next));
  const same=await watch({...known,totalCheckIns:1},now+7000);
  assert.equal(same.unchanged,true);
  assert.ok(!("species" in same) && !("owners" in same));
});
