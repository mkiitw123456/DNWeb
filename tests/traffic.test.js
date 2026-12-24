import {test} from "node:test";
import assert from "node:assert/strict";
import {category,dayNumber,enqueue,recordRead,withMeter} from "../server/traffic.js";

test("traffic uses Taiwan midnight and a fixed set of anonymous categories",()=>{
  const midnight=Date.parse("2026-12-11T00:00:00+08:00");
  assert.equal(dayNumber(midnight)-dayNumber(midnight-1),1);
  assert.equal(category("state",{},true),"開站載入");
  assert.equal(category("activity.summary"),"魚缸動態");
  assert.equal(category("guildPanel.state",{page:"raids"}),"排班");
  assert.equal(category("raffle.spin"),"抽獎專區");
  assert.equal(category("raffle.state",{revision:"abc"}),"抽獎等待");
  assert.equal(category("raffle.state",{revision:"won:abc"}),"抽獎開獎後");
  assert.equal(category("raffle.state",{revision:"closed:abc"}),"抽獎已結束");
  assert.equal(category("private member name"),"其他操作");
  assert.equal(category("__proto__"),"其他操作");
});
test("parallel requests meter independently and combine counters without raw data",async()=>{
  const meters=[100,200,300].map(()=>({feature:"測試",bytes:0,transactions:0}));
  await Promise.all(meters.map((m,i)=>withMeter(m,async()=>{
    recordRead(50);await Promise.resolve();recordRead(100*i+50);
  })));
  assert.deepEqual(meters.map(m=>m.bytes),[100,200,300]);
  const saved=[];
  await Promise.all(meters.map(m=>enqueue(m,rows=>saved.push(...rows))));
  assert.deepEqual(saved,[{day:dayNumber(),feature:"測試",requests:3,transactions:6,bytes:600}]);
});
