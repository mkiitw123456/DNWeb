import { notifyRaids } from "./raid-events.js";
import { pgTransaction, usePostgres } from "./postgres.js";
import { transact } from "./store.js";

import { adminNotice, queueDelivery } from "./scheduling.js";
import { claimDeliveries, sendClaimedDeliveries } from "./deliveries.js";

function queueDecline(state,raid,now) {
  const name=raid.declines.at(-1).name;
  const time=new Date(raid.startsAt).toLocaleString("zh-TW",{timeZone:"Asia/Taipei",hourCycle:"h23",dateStyle:"short",timeStyle:"short"});
  const plain=value=>String(value).replace(/[@<>*_~`|\\]/g,"");
  const notice=adminNotice(state,`出團請假｜${plain(raid.dungeonName)} · ${time}（台灣時間）\n角色「${plain(name)}」無法出席，座位已釋出，請安排補位。`);
  const eventId=queueDelivery(state,"important",notice,{},now);
  return claimDeliveries(state,[eventId]);
}

const response = message => ({ok:true, message});
export async function recordRaidReply({customId, discordId, interactionId}, now = Date.now()) {
  const match = /^raid:(yes|no):([a-f0-9-]{36})$/.exec(customId || "");
  if (!match || !/^\d{17,20}$/.test(discordId) || !/^\d{17,20}$/.test(interactionId))
    return response("無法辨識這則預告。");
  const [,choice,key] = match;
  const apply = (raid, users) => applyRaidReply(raid,users,key,choice,interactionId,now);
  const {reply,jobs}=!usePostgres() ? await transact(s=>{
    const raid=s.raids.find(r=>r.slots.some(slot=>slot?.rsvp?.key===key) || r.declines?.some(d=>d.key===key));
    const count=raid?.declines?.length || 0;
    const reply=apply(raid,s.users.filter(u=>u.active && u.discordId===discordId));
    return {reply,jobs:raid?.declines?.length>count ? queueDecline(s,raid,now) : []};
  }) : await pgTransaction(async c => {
    const {rows:[row]} = await c.query(`select raid, pos-1 as idx,
      (select jsonb_agg(jsonb_build_object('id',u->'id')) from jsonb_array_elements(body->'users') u
       where u->>'discordId'=$2 and u->'active'='true'::jsonb) as users
      from documents cross join lateral jsonb_array_elements(body->'raids') with ordinality as r(raid,pos)
      where path='dnweb/state' and (raid->'slots' @> jsonb_build_array(jsonb_build_object('rsvp',jsonb_build_object('key',$1::text)))
      or raid->'declines' @> jsonb_build_array(jsonb_build_object('key',$1::text))) for update of documents`,[key,discordId]);
    const before = JSON.stringify(row?.raid);
    const result = apply(row?.raid,row?.users || []);
    if (row && before !== JSON.stringify(row.raid)) {
      await c.query("update documents set body=jsonb_set(body,array['raids',$1::text],$2::jsonb) where path='dnweb/state'",[String(row.idx),JSON.stringify(row.raid)]);
      await notifyRaids(c,row.raid.id);
    }
    const jobs=[];
    if (choice==="no" && row && before!==JSON.stringify(row.raid)) {
      const {rows:[state]}=await c.query(`select
        (select jsonb_agg(jsonb_build_object('admin',true,'active',true,'discordId',u->'discordId'))
          from jsonb_array_elements(body->'users') u where u->'active'='true' and u->'admin'='true') as users,
        jsonb_build_object('important',body->'discordWebhooks'->'important') as "discordWebhooks"
        from documents where path='dnweb/state'`);
      state.users ||= [];
      state.deliveries=[];
      jobs.push(...queueDecline(state,row.raid,now));
      await c.query(`update documents set body=jsonb_set(body,'{deliveries}',(
        select jsonb_agg(e order by i) from (select e,i,count(*) over () n from
        jsonb_array_elements(coalesce(body->'deliveries','[]'::jsonb)||$1::jsonb) with ordinality a(e,i)) events
        where i>n-30 or (e->>'status' in ('pending','sending') and (e->>'createdAt')::bigint>$2)
      )) where path='dnweb/state'`,[JSON.stringify(state.deliveries),now-86400000]);
    }
    return {reply:result,jobs};
  });
  await sendClaimedDeliveries(jobs);
  return reply;
}

export function applyRaidReply(raid,users,key,choice,interactionId,now) {
  if (!raid || raid.settledAt || raid.startsAt <= now) return response("這則預告已失效，請查看最新排班。");
  const index = raid.slots.findIndex(slot=>slot?.rsvp?.key===key);
  if (index < 0) return response("這個座位已釋出或更換，請聯絡排班管理員。");
  const seat = raid.slots[index];
  if (users.length !== 1 || users[0].id !== seat.ownerId) return response("這則預告與你綁定的角色不符。");
  if (seat.rsvp.lastInteraction && BigInt(interactionId) < BigInt(seat.rsvp.lastInteraction))
    return response("已保留你較新的回覆。");
  if (choice === "yes") {
    seat.rsvp.status = "yes";
    seat.rsvp.sent = true;
    seat.rsvp.lastInteraction = interactionId;
    return response("已確認「"+seat.name+"」出席。若臨時有事，可點原私訊的「這場不能來」。");
  }
  raid.declines ||= [];
  raid.declines.push({key,ownerId:seat.ownerId,name:seat.name,at:now});
  raid.slots[index] = null;
  raid.revision++;
  raid.updatedAt = now;
  raid.notification = "unsent";
  return response("已為「"+seat.name+"」登記請假並釋出座位。");
}
