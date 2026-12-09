import { pgTransaction, usePostgres } from "./postgres.js";
import { transact } from "./store.js";

const response = message => ({ok:true, message});
export async function recordRaidReply({customId, discordId, interactionId}, now = Date.now()) {
  const match = /^raid:(yes|no):([a-f0-9-]{36})$/.exec(customId || "");
  if (!match || !/^\d{17,20}$/.test(discordId) || !/^\d{17,20}$/.test(interactionId))
    return response("無法辨識這則預告。");
  const [,choice,key] = match;
  const apply = (raid, users) => applyRaidReply(raid,users,key,choice,interactionId,now);
  if (!usePostgres()) return transact(s => apply(
    s.raids.find(r => r.slots.some(slot=>slot?.rsvp?.key===key) || r.declines?.some(d=>d.key===key)),
    s.users.filter(u=>u.active && u.discordId===discordId)));
  return pgTransaction(async c => {
    const {rows:[row]} = await c.query(`select raid, pos-1 as idx,
      (select jsonb_agg(jsonb_build_object('id',u->'id')) from jsonb_array_elements(body->'users') u
       where u->>'discordId'=$2 and u->'active'='true'::jsonb) as users
      from documents cross join lateral jsonb_array_elements(body->'raids') with ordinality as r(raid,pos)
      where path='dnweb/state' and (raid->'slots' @> jsonb_build_array(jsonb_build_object('rsvp',jsonb_build_object('key',$1::text)))
      or raid->'declines' @> jsonb_build_array(jsonb_build_object('key',$1::text))) for update of documents`,[key,discordId]);
    const before = JSON.stringify(row?.raid);
    const result = apply(row?.raid,row?.users || []);
    if (row && before !== JSON.stringify(row.raid))
      await c.query("update documents set body=jsonb_set(body,array['raids',$1::text],$2::jsonb) where path='dnweb/state'",[String(row.idx),JSON.stringify(row.raid)]);
    return result;
  });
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
