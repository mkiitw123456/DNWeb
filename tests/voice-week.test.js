import test from "node:test";
import assert from "node:assert/strict";
import {voiceWeek,voiceTotals} from "../server/voice-week.js";
import {engagementRow} from "../server/engagement.js";

test("Saturday 09:00 Taipei starts a new voice week without erasing prior daily records",()=>{
  const reset=Date.parse("2026-12-19T09:00:00+08:00");
  const voice={days:{"2026-12-11":{a:100},"2026-12-12":{a:200},"2026-12-18":{a:300},"2026-12-19":{a:400}}};
  const old=voiceWeek(reset-1);
  assert.deepEqual(old,{week:"2026-12-12",days:7,reset});
  assert.equal(voiceTotals(voice,old.week).a,500);
  assert.deepEqual(voiceWeek(reset,true),old);
  assert.equal(voiceTotals(voice,voiceWeek(reset).week).a,400);
  const row=engagementRow({discordId:"a",createdAt:reset-50*86400000},{},
    {lastSeen:reset,totals:{a:14400000}},reset,90);
  assert.equal(row.voiceDays,1);
  assert.equal(row.score,90);
});
