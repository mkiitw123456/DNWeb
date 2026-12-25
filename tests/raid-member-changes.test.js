import test from "node:test";
import assert from "node:assert/strict";
import { action, reset } from "../server/domain.js";
import { applyRaidReply } from "../server/raid-attendance.js";

const now = Date.parse("2026-12-24T19:00:00+08:00");
const hour = 3_600_000;
const nextWeek = Date.parse("2026-12-26T09:00:00+08:00");
const iso = time => new Date(time).toISOString();

function fixture(target = ["b"], targetTime = now + 2 * hour, dungeonId = "hard") {
  const admin = { id:"admin", admin:true, active:true };
  const jobs = {a:"paladin", b:"paladin", p:"priest", p2:"priest", p3:"priest",
    m:"mercenary", h:"hunter", i:"hunter", j:"hunter", k:"hunter", l:"hunter"};
  const chars = Object.entries(jobs).map(([id, professionId]) =>
    ({id, name:id, professionId, ownerId:"owner-"+id, raidOptIn:true}));
  const users = Object.fromEntries(chars.map(c => [c.id,
    {id:c.ownerId, username:c.name, active:true, admin:false}]));
  const s = {
    users:[admin, ...Object.values(users)], characters:chars,
    dungeons:[{id:"hard", name:"硬核", max:1}, {id:"other", name:"其他", max:1}],
  };
  reset(s, now);
  function save(ids, time, dungeonId) {
    action(s, admin, "raid.save", {startsAt:iso(time), dungeonId,
      slots:Array.from({length:8}, (_, i) => ids[i] ?? null)}, now);
    return s.raids.at(-1);
  }
  // An admin arranged A with a priest first and the actual leader in a later seat.
  const a = save(["p", null, "a"], now + hour, "hard");
  const b = save(target, targetTime, dungeonId);
  const change = {id:a.id, revision:a.revision, startsAt:iso(now + 3 * hour)};
  const move = {id:b.id, revision:b.revision, startsAt:b.startsAt, dungeonId:b.dungeonId,
    characterId:"p", fromId:a.id, fromRevision:a.revision};
  const run = (who, type, payload, at = now) => action(s, users[who], type, payload, at);
  const leave = (who, index) => run(who, "raid.seat", {id:a.id, revision:a.revision, index,
    characterId:null, startsAt:a.startsAt, dungeonId:a.dungeonId, selfService:true});
  const denied = operation => {
    const before = structuredClone(s.raids);
    assert.throws(operation, error => error.status >= 400 && error.status < 500);
    assert.deepEqual(s.raids, before);
  };
  return {s, admin, users, a, b, change, move, run, leave, denied};
}

test("only the seated paladin may change time, keeping the stored dungeon and roster", () => {
  const {a, change, run, denied} = fixture();
  const ids = a.slots.map(c => c?.characterId ?? null);
  for (const who of ["p","b"]) denied(() => run(who, "raid.reschedule", change));
  denied(() => run("a", "raid.save", {...change, dungeonId:"other", slots:ids.slice().reverse()}));
  denied(() => run("a", "raid.reschedule", {...change, revision:0}));
  denied(() => run("a", "raid.reschedule", {...change, startsAt:iso(now - hour)}));
  denied(() => run("a", "raid.reschedule", change, a.startsAt));
  run("a", "raid.reschedule", {...change, dungeonId:"other", slots:ids.slice().reverse()});
  assert.equal(a.startsAt, Date.parse(change.startsAt));
  assert.equal(a.revision, change.revision + 1);
  assert.equal(a.dungeonId, "hard");
  assert.deepEqual(a.slots.map(c => c?.characterId ?? null), ids);
});

test("after rescheduling a fresh preview replaces sent replies and legacy receipts", () => {
  const {s, admin, users, a, change, run} = fixture();
  users.p.discordId = "810000000000000001";
  users.a.discordId = "810000000000000002";
  const preview = () => {
    action(s, admin, "raid.notify", {id:a.id, revision:a.revision}, now);
    return s.deliveries.find(e => e.id === a.notificationEventId);
  };
  const first = preview();
  first.status = "sent";
  const oldKey = a.slots[0].rsvp.key;
  applyRaidReply(a, [users.p], oldKey, "yes", "1", now);
  // The other member received a legacy notice without interactive buttons.
  delete a.slots[2].rsvp;
  a.invitedOwners = [users.p.id];
  run("a", "raid.reschedule", change);
  assert.ok(!a.slots[0].rsvp);
  assert.equal(s.deliveries.length, 1);
  const updated = preview();
  assert.notEqual(updated.id, first.id);
  assert.match(updated.message.content, /22:00/);
  assert.deepEqual(updated.recipients.filter(r => !r.alreadySent).map(r => r.ownerId),
    [users.p.id, users.a.id]);
  const key = updated.recipients[0].rsvpKey;
  assert.ok(key && key !== oldKey);
  assert.equal(a.slots[0].rsvp.key, key);
  applyRaidReply(a, [users.p], oldKey, "no", "2", now);
  assert.equal(a.slots[0].rsvp.status, "pending");
  applyRaidReply(a, [users.p], key, "yes", "3", now);
  assert.equal(a.slots[0].rsvp.status, "yes");
});

test("moving a raid across Saturday 09:00 checks every member's reservations in the new week", () => {
  const {run, change, denied} = fixture(["b","p"], nextWeek + hour);
  denied(() => run("a", "raid.reschedule", {...change, startsAt:iso(nextWeek)}));
});

test("paladins can leave or switch to a team with another paladin", () => {
  const {a, b, run, move} = fixture();
  run("a","raid.transfer",{...move,characterId:"a"});
  assert.equal(a.slots[2],null);
  assert.equal(b.slots[1].characterId,"a");
  const other = fixture();
  other.leave("a",2);
  other.leave("p",0);
  assert.ok(other.a.slots.every(slot=>!slot));
});

test("transfer moves exactly one member, discarding their old RSVP without consuming a run", () => {
  const {s, a, b, run, move} = fixture();
  a.slots[0].rsvp = {key:"old", status:"yes", sent:true};
  a.slots[2].rsvp = {key:"stay", status:"yes", sent:true};
  const leaders = structuredClone([a.slots[2], b.slots[0]]);
  const before = structuredClone(s.characters);
  run("p", "raid.transfer", move);
  assert.equal(a.slots[0], null);
  assert.deepEqual([a.slots[2], b.slots[0]], leaders);
  assert.deepEqual(b.slots.filter(Boolean).map(x => x.characterId), ["b","p"]);
  assert.ok(!b.slots[1].rsvp);
  assert.deepEqual([a.revision,b.revision], [move.fromRevision + 1, move.revision + 1]);
  assert.deepEqual(s.characters, before);
});

test("wrong owner, stale snapshots and expired source never release the original seat", () => {
  const {a, run, move, denied} = fixture();
  denied(() => run("h", "raid.transfer", move));
  for (const overrides of [{fromRevision:0}, {revision:0}, {startsAt:now}, {characterId:"h"}])
    denied(() => run("p", "raid.transfer", {...move, ...overrides}));
  denied(() => run("p", "raid.transfer", move, a.startsAt));
});

test("incompatible week, dungeon or full team leave both rosters untouched", () => {
  for (const options of [
    [["b"], nextWeek],
    [["b"], now + 2 * hour, "other"],
    [["b","m","p2","h","i","j","k","l"]],
  ]) {
    const {run, move, denied} = fixture(...options);
    denied(() => run("p", "raid.transfer", move));
  }
});

test("the server checks current runs but allows four full L characters before moving the member", () => {
  const {s, run, move, denied} = fixture(["b","m","h"]);
  const priest = s.characters.find(c => c.id === "p");
  priest.runs.hard = 1;
  denied(() => run("p", "raid.transfer", move));
  priest.runs.hard = 0;
  for (const c of s.characters) {
    if (["p","b","m","h"].includes(c.id))
      c.gear = {equipment:"L", weapon:"L", accessory:"L"};
  }
  run("p", "raid.transfer", move);
});

test("the final vacancy protects the healer slot without losing a failed transfer's original seat", () => {
  const {run, move, denied, b} = fixture(["b","m","h","i","j","k","l"]);
  denied(() => run("a","raid.transfer",{...move,characterId:"a"}));
  run("p","raid.transfer",move);
  assert.equal(b.slots[7].professionId,"priest");
});
