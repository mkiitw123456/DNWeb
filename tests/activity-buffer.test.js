import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {activityBuffer,intervalMs} from "../bot/activity-buffer.js";
import {applyActivityBatch} from "../server/voice-tracking.js";

test("daily local batch survives restart and lost upload receipt without duplicating counts",t=>{
  const dir=mkdtempSync(join(tmpdir(),"ddstar-voice-"));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"statistics.json"),id="123456789012345678";
  const at=Date.parse("2026-12-01T08:59:50+08:00"), due=at+10000;
  let buf=activityBuffer(file,at);
  buf.message(id,at);buf.voice([id],at,at+20000);
  buf.voice([id],at+20000,at+180000);
  assert.equal(buf.next(due-1),undefined);
  const batch=buf.next(due);
  const first=applyActivityBatch(null,batch,due);
  assert.equal(first.days["2026-11-30"][id],10000);
  assert.equal(first.days["2026-12-01"][id],10000);
  assert.equal(first.textTotals[id],1);
  buf=activityBuffer(file,due+1);
  buf.message(id,due+1);
  assert.deepEqual(buf.next(due+1),batch);
  assert.deepEqual(applyActivityBatch(first,batch,due+1),first);
  buf.acknowledge(batch.sequence);
  assert.equal(buf.next(due+2),undefined);
  const next=applyActivityBatch(first,buf.next(due+intervalMs),due+intervalMs);
  assert.equal(next.textTotals[id],2);assert.equal(next.totals[id],20000);
});

test("weekly totals split at Taiwan Sunday midnight independently of the daily upload",t=>{
  const dir=mkdtempSync(join(tmpdir(),"ddstar-week-"));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"statistics.json"),start=Date.parse("2026-12-12T23:59:50+08:00");
  const buf=activityBuffer(file,start);
  buf.voice(["a"],start,start+30000);
  buf.next(start+intervalMs);
  const weeks=JSON.parse(readFileSync(file,"utf8")).weekly;
  assert.equal(weeks["2026-12-06"].a,10000);
  assert.equal(weeks["2026-12-13"].a,20000);
});

test("legacy timer flushes once and late starts keep Taipei 09:00 without drift",t=>{
  const dir=mkdtempSync(join(tmpdir(),"ddstar-clock-"));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"statistics.json");
  const now=Date.parse("2026-12-15T09:58:00+08:00");
  const due=Date.parse("2026-12-16T09:00:00+08:00");
  activityBuffer(file,now).message("a",now);
  const old=JSON.parse(readFileSync(file,"utf8"));
  old.due=now+1234000;
  writeFileSync(file,JSON.stringify(old));
  let buf=activityBuffer(file,now);
  const first=buf.next(now);
  assert.equal(first.rows[0].messages,1);
  buf.acknowledge(first.sequence);
  buf.message("a",now+1);
  assert.equal(buf.next(due-1),undefined);
  buf=activityBuffer(file,due+45000);
  const late=buf.next(due+45000);
  assert.equal(late.sequence,2);
  buf.acknowledge(late.sequence);
  buf.message("a",due+46000);
  assert.equal(buf.next(due+intervalMs-1),undefined);
  assert.equal(buf.next(due+intervalMs).sequence,3);
});
