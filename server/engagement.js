import {voiceWeek,voiceTotals,weekSql} from "./voice-week.js";
import { defaultVoiceWeight, engagementScore } from '../shared/engagement-score.js';
import { pgTransaction, usePostgres, getDoc, putDoc } from "./postgres.js";
import { activityTransaction } from "./activity-store.js";
import { readState, transact } from "./store.js";
import { fail } from "./domain.js";

const metrics = ["checkIns", "feedCount", "drawCount", "fortunes", "adventures"];
const marker = "engagement_baseline_v1";

const settingsPath = "dnweb/engagement-settings";
export async function saveEngagementWeight(viewer, voiceWeight) {
  if (!viewer.admin) fail("僅管理員可調整活躍度",403);
  if (!Number.isInteger(voiceWeight) || voiceWeight < 0 || voiceWeight > 100) fail("語音比例須為 0 至 100 的整數");
  if (usePostgres()) await pgTransaction(c=>putDoc(c,settingsPath,{voiceWeight}));
  else await transact(s=>{s.engagementVoiceWeight=voiceWeight;});
  return {voiceWeight};
}

export function engagementRow(user, member, voice, now, voiceWeight = defaultVoiceWeight) {
  const createdAt = user.createdAt || user.requestedAt || null;
  const taipeiDay = time => Math.floor((time + 8 * 3600000) / 86400000);
  const days = createdAt ? Math.max(1, taipeiDay(now) - taipeiDay(createdAt) + 1) : null;
  const voiceMs = user.discordId && voice?.lastSeen ? Math.max(0,(voice.totals?.[user.discordId] || 0)) : null;
  const counts = Object.fromEntries(metrics.map(key =>
    [key, Number(member?.[key] || 0) + Number(member?.legacyUsage?.[key] || 0)]));
  const row = {id:user.id, username:user.username, name:user.nickname || user.username,
    createdAt, days, voiceDays: Math.min(days || 7, voiceWeek(now).days), voiceMs, ...counts};
  return {...row, score:engagementScore(row,voiceWeight)};
}

// Capture surviving legacy evidence once, before the existing retention jobs remove it.
// New writes have the counter and marker in the same transaction, including retries.
export async function postgresReport(c, now) {
    const inserted = await c.query("insert into documents(path,body) select $1::text,$2::jsonb where not exists(select 1 from documents where path=$1) on conflict do nothing returning path",
      ["guild_activity/"+marker, JSON.stringify({at:now})]);
    if (inserted.rowCount) await c.query(`
      with legacy as (
        select body->>'memberId' as id,
          count(*) filter(where body->'aquariumCheckedIn'='true') as "checkIns",
          count(*) filter(where starts_with(path,'guild_activity/receipt_feed_')) as "feedCount",
          sum(case when body->>'kind'='starDraw' then case when body->>'title'='星卡十連抽' then 10 else 1 end else 0 end) as "drawCount",
          count(*) filter(where body->>'kind'='participation' and body->>'activityId'='fortune') as fortunes,
          count(*) filter(where body->>'kind'='participation' and body->>'activityId'='event') as adventures
        from documents where (parent='guild_activity/records/ledger' or
          (parent='guild_activity' and (starts_with(path,'guild_activity/day_') or starts_with(path,'guild_activity/receipt_feed_'))))
          and not body ? 'engagementCounted' group by body->>'memberId'
      ) update documents m set body=jsonb_set(m.body,'{legacyUsage}',to_jsonb(l)-'id')
        from legacy l where m.path='guild_activity/member_'||l.id`);
    const {rows} = await c.query(`${weekSql} select u->>'id' as id,u->>'username' as username,u->>'nickname' as nickname,
      coalesce(u->'createdAt',u->'requestedAt') as "createdAt", u->>'discordId' as "discordId",
      v.body->'lastSeen' as "lastSeen", w.ms::float8 as ms,
      m.body->'legacyUsage' as "legacyUsage",m.body->'checkIns' as "checkIns",m.body->'feedCount' as "feedCount",
      m.body->'drawCount' as "drawCount",m.body->'fortunes' as fortunes,m.body->'adventures' as adventures
      from documents g cross join lateral jsonb_array_elements(g.body->'users') u
      left join documents m on m.path='guild_activity/member_'||(u->>'id')
      left join voice_week w on w.key=u->>'discordId'
      left join documents v on v.path='guild_activity/voice_tracking' where g.path='dnweb/state'`,[voiceWeek(now).week]);
    const baseline = await c.query("select body from documents where path=$1",["guild_activity/"+marker]);
    const voiceWeight=(await getDoc(c,settingsPath))?.voiceWeight ?? defaultVoiceWeight;
    return {voiceWeek:voiceWeek(now),voiceWeight,baselineAt:baseline.rows[0].body.at,lastSeen:rows[0]?.lastSeen || null,rows:rows.map(row =>
      engagementRow(row,row,{lastSeen:row.lastSeen,totals:{[row.discordId]:row.ms}},now,voiceWeight))};
}

export async function engagementReport(viewer, now = Date.now()) {
  if (!viewer.admin) fail("僅管理員可查看活躍度",403);
  if (usePostgres()) return pgTransaction(c => postgresReport(c,now));
  const {users,voiceWeight} = await readState(s => ({users:s.users,voiceWeight:s.engagementVoiceWeight ?? defaultVoiceWeight}));
  return activityTransaction(async db => {
    const voice = await db.get("voice_tracking");
    const totals = voiceTotals(voice, voiceWeek(now).week);
    const baselines = new Map();
    const previousBaseline = await db.get(marker);
    if (db.entries && !previousBaseline) {
      for (const [key,row] of await db.entries()) {
        if (row.engagementCounted || !row.memberId) continue;
        let field, count = 1;
        if (key.startsWith("day_") && row.aquariumCheckedIn) field = "checkIns";
        else if (key.startsWith("receipt_feed_")) field = "feedCount";
        else if (key.startsWith("records/ledger/")) {
          if (row.kind === "starDraw") { field="drawCount"; count=row.title==="星卡十連抽" ? 10 : 1; }
          if (row.kind === "participation" && row.activityId==="fortune") field="fortunes";
          if (row.kind === "participation" && row.activityId==="event") field="adventures";
        }
        if (!field) continue;
        const totals = baselines.get(row.memberId) || {};
        totals[field] = (totals[field] || 0) + count;
        baselines.set(row.memberId,totals);
      }
      db.set(marker,{at:now});
    }
    const rows = await Promise.all(users.map(async user => {
      const key = "member_"+user.id, member = await db.get(key);
      if (member && baselines.has(user.id)) {
        member.legacyUsage = baselines.get(user.id);
        db.set(key,member);
      }
      return engagementRow(user,member,voice && {lastSeen:voice.lastSeen,totals},now,voiceWeight);
    }));
    return {voiceWeek:voiceWeek(now),voiceWeight,baselineAt:previousBaseline?.at || now,lastSeen:voice?.lastSeen || null,rows};
  },{authenticatedUser:viewer});
}
