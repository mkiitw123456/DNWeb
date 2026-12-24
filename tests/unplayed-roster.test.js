import {test} from "node:test";
import assert from "node:assert/strict";
import {calendarRaidWeek,defaultRaidTime,unplayedRoster,weekLabel} from "../src/unplayedRoster.js";
import {periods,raidWeekStart} from "../shared/scheduling.js";

const now=Date.parse("2026-12-24T14:45+08:00");
const currentWeek=periods(now).week;
const dungeon={id:"hard",name:"硬核",max:1};
const main={id:"c1",ownerId:"a",name:"牧師",week:periods(now).week,runs:{hard:0}};
const other={...main,id:"c2",runs:{hard:1}};
const raid=(id,when,change={})=>({id,startsAt:Date.parse(when+"+08:00"),
  dungeonId:"hard",dungeonName:"硬核",slots:[null,{characterId:main.id}],...change});

test("reset usage and next Wednesday's booking stay separate and the free-only filter follows the selected week",()=>{
  const raids=[raid("settled","2026-12-23T21:00",{settledAt:now-100}),
    raid("next","2026-12-30T20:30")];
  const query=(next,free)=>unplayedRoster([main,other,{...main,guest:true}],dungeon,raids,now,next ? currentWeek+1 : currentWeek,free);
  const current=query(false,true);
  assert.deepEqual(current.available,[main]);
  assert.deepEqual(current.availability(main),{remaining:1,bookings:[
    {id:"next",relevant:false,label:"下週",date:"12/30（三）20:30",dungeon:"硬核"}
  ]});
  const next=query(true,false);
  assert.equal(next.availability(main).remaining,0);
  assert.equal(next.availability(main).bookings[0].relevant,true);
  assert.deepEqual(next.availability(other),{remaining:1,bookings:[]});
  assert.deepEqual(query(true,true).available,[other]);
});
test("other nests are shown without using quota; partial and same-name bookings match by character ID",()=>{
  const raids=[raid("old","2026-12-18T20:00"),raid("different","2026-12-24T21:00",{dungeonId:"sky",dungeonName:"天啟"}),
    raid("one","2026-12-25T19:00"),raid("other","2026-12-25T21:00",{slots:[{characterId:other.id}]})];
  const view=unplayedRoster([main],{...dungeon,max:2},raids,now,currentWeek,false);
  assert.equal(view.availability(main).remaining,1);
  assert.deepEqual(view.availability(main).bookings.map(b=>[b.id,b.relevant]),[["different",false],["one",true]]);
  assert.deepEqual(unplayedRoster([main],dungeon,raids.slice(0,2),now,currentWeek,true).available,[main]);
});
test("Saturday 09:00 in Taiwan separates weeks even for two raids on the same date",()=>{
  const raids=[raid("early","2026-12-26T08:59"),raid("late","2026-12-26T09:00")];
  const before=unplayedRoster([main],dungeon,raids,now,currentWeek,false);
  assert.deepEqual(before.availability(main).bookings.map(b=>b.label),["本週","下週"]);
  const after=unplayedRoster([main],dungeon,raids,raids[1].startsAt,currentWeek+1,false);
  assert.deepEqual(after.availability(main).bookings.map(b=>b.id),["late"]);
  assert.equal(after.availability(main).remaining,0);
});
test("choosing Saturday on the calendar previews the evening's new week, including over New Year",()=>{
  assert.equal(defaultRaidTime("2026-12-26",now),"2026-12-26T20:00");
  assert.equal(calendarRaidWeek("",now),currentWeek);
  assert.equal(calendarRaidWeek("2026-12-25",now),currentWeek);
  assert.equal(calendarRaidWeek("2026-12-26",now),currentWeek+1);
  assert.equal(calendarRaidWeek("2027-01-01",now),currentWeek+1);
  assert.equal(weekLabel(calendarRaidWeek("2027-01-02",now),currentWeek),"下下週");
  assert.equal(raidWeekStart(currentWeek+1),Date.parse("2026-12-26T09:00+08:00"));
});
