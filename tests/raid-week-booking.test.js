import test from "node:test";
import assert from "node:assert/strict";
import { action, reset } from "../server/domain.js";
import { raidAvailability } from "../shared/scheduling.js";

const thursday = Date.parse("2026-12-24T19:00:00+08:00");
const resetAt = Date.parse("2026-12-26T09:00:00+08:00");
const saturdayNight = Date.parse("2026-12-26T20:00:00+08:00");
const wednesday = Date.parse("2026-12-30T20:30:00+08:00");

function fixture() {
  const admin = { id:"admin", admin:true, active:true };
  const tank = { id:"a", username:"tank", active:true };
  const healer = { id:"b", username:"healer", active:true };
  const dungeon = { id:"hard", name:"硬核", max:1 };
  const s = {
    users:[admin, tank, healer], dungeons:[dungeon],
    characters:[
      {id:"pal", ownerId:tank.id, professionId:"paladin", name:"坦", raidOptIn:true},
      {id:"heal", ownerId:healer.id, professionId:"priest", name:"補", raidOptIn:true},
    ],
  };
  reset(s, thursday);
  for (const c of s.characters) c.runs.hard = 1;
  function save(user, startsAt, ids, now=thursday) {
    action(s, user, "raid.save", {
      startsAt:new Date(startsAt).toISOString(), dungeonId:dungeon.id,
      slots:[...ids, ...Array(8-ids.length).fill(null)],
    }, now);
    return s.raids.at(-1);
  }
  function seat(user, raid, now) {
    action(s, user, "raid.seat", {
      id:raid.id, revision:raid.revision, index:1, characterId:"heal",
      selfService:!user.admin, startsAt:raid.startsAt, dungeonId:dungeon.id,
    }, now);
  }
  return {s, admin, tank, healer, dungeon, save, seat};
}

test("admin prebooking uses the raid's Taipei Saturday 09:00 boundary, not the submission week",()=>{
  const {s, admin, save} = fixture();
  assert.throws(()=>save(admin, resetAt-1, ["pal","heal"]), /場次已用完/);
  const booked = save(admin, resetAt, ["pal","heal"]);
  assert.deepEqual(booked.slots.slice(0,2).map(x=>x.usedAtBooking),[0,0]);
  assert.deepEqual(s.characters.map(c=>c.runs.hard),[1,1]);
  assert.throws(()=>save(admin, saturdayNight, ["heal"]), /已排/);
  assert.equal(s.raids.length,1);
});

test("a member can open and another can join Saturday night early; the reservation survives reset until settlement",()=>{
  const {s, admin, tank, healer, dungeon, save, seat} = fixture();
  const booked = save(tank, saturdayNight, ["pal"]);
  const other = save(admin, wednesday, []);
  seat(healer, booked, resetAt-1);
  assert.equal(booked.slots[1].usedAtBooking,0);
  assert.equal(s.characters[1].runs.hard,1);
  assert.throws(()=>seat(admin, other, resetAt-1), /已排/);
  reset(s, resetAt);
  assert.equal(s.characters[1].runs.hard ?? 0,0);
  assert.equal(raidAvailability(s.characters[1],dungeon,wednesday,s.raids).remaining,0);
  assert.throws(()=>seat(healer, other, resetAt), /已排/);
  assert.equal(other.slots.filter(Boolean).length,0);
  action(s, admin, "raid.settle", {id:booked.id,revision:booked.revision}, saturdayNight);
  assert.deepEqual(s.characters.map(c=>c.runs.hard),[1,1]);
  assert.throws(()=>seat(healer, other, saturdayNight), /角色無法出團/);
});

test("settling a pre-reset run leaves an admin's Saturday night seat intact",()=>{
  const {s, admin, save, seat} = fixture();
  s.characters[1].runs.hard = 0;
  const early = save(admin, resetAt-60000, ["heal"]);
  const late = save(admin, saturdayNight, ["pal"]);
  seat(admin, late, thursday);
  action(s, admin, "raid.settle", {id:early.id,revision:early.revision}, resetAt-1);
  assert.equal(s.characters[1].runs.hard,1);
  assert.equal(late.slots[1].usedAtBooking,0);
  action(s, admin, "raid.settle", {id:late.id,revision:late.revision}, saturdayNight);
  assert.equal(s.characters[1].runs.hard,1);
  assert.equal(late.settledAt,saturdayNight);
});
