import { AsyncLocalStorage } from "node:async_hooks";

const requests = new AsyncLocalStorage();
const features = {
  state:"網站狀態", login:"登入", register:"註冊", "activity.summary":"魚缸動態",
  "activity.state":"個人活動", "activity.leaderboard.state":"每日排行",
  "aquarium.checkIn":"簽到", "aquarium.feed":"餵魚", "star.draw":"抽卡",
  "star.exchange":"星塵兌換", "activity.submit":"冒險與抽籤", "traffic.state":"流量分析",
  engagement:"活躍度", character:"角色資訊", raid:"排班", temporaryParty:"臨時隊伍",
  competition:"比賽", accountReviews:"帳號審核", voice:"Discord 統計", activity:"活動管理",
  discord:"Discord", profile:"個人設定", user:"會員管理", raffle:"抽獎專區"
};
export function category(type, payload, bootstrap) {
  if (type === "state" && bootstrap) return "開站載入";
  if (type === "guildPanel.state") return payload?.page === "raids" ? "排班" : "角色資訊";
  if (type === "raffle.state" && typeof payload?.revision === "string") {
    if (payload.revision.startsWith("won:")) return "抽獎開獎後";
    if (payload.revision.startsWith("closed:")) return "抽獎已結束";
    return "抽獎等待";
  }
  for (const key of [type,String(type).split(".")[0]])
    if (Object.hasOwn(features,key)) return features[key];
  return "其他操作";
}
export function dayNumber(now=Date.now()) {
  return Math.floor((now+28800000)/86400000);
}
export const withMeter = (meter,fn) => requests.run(meter,fn);
export function recordRead(bytes) {
  const meter=requests.getStore();
  if (!meter || !Number.isSafeInteger(bytes) || bytes<0) return;
  meter.bytes+=bytes;
  meter.transactions++;
}

// Coalesce simultaneous requests on this instance. Each slot is reused after 30 days.
// No SQL text, request parameters, member IDs or response bodies are retained.
let batch;
export function enqueue(meter,flush) {
  if (!batch) {
    const items=new Map();
    const promise=new Promise(resolve=>setTimeout(resolve,250)).then(()=>{
      batch=null;
      return withMeter(null,()=>flush([...items.values()]));
    });
    batch={items,promise};
  }
  const day=dayNumber(), key=day+":"+meter.feature;
  const row=batch.items.get(key) || {day,feature:meter.feature,bytes:0,requests:0,transactions:0};
  row.bytes+=meter.bytes;
  row.transactions+=meter.transactions;
  row.requests++;
  batch.items.set(key,row);
  return batch.promise;
}

export async function saveTraffic(c,rows,schema="") {
  if (schema && !/^ddstar(?:_qa_[a-z0-9]+)?$/.test(schema)) throw Error("Invalid schema");
  const prefix=schema?schema+".":"";
  await c.query(`
    insert into ${prefix}documents as d(path,body)
    select 'traffic/' || ((v->>'day')::int % 30)::text || '-' || (v->>'feature'),v
    from jsonb_array_elements($1::jsonb) v
    ${schema?"where exists(select 1 from "+prefix+"cutover where id=true and active)":""}
    order by 1
    on conflict(path) do update set body=case
      when d.body->>'day' = excluded.body->>'day' then excluded.body || jsonb_build_object(
        'bytes',(d.body->>'bytes')::bigint+(excluded.body->>'bytes')::bigint,
        'requests',(d.body->>'requests')::bigint+(excluded.body->>'requests')::bigint,
        'transactions',(d.body->>'transactions')::bigint+(excluded.body->>'transactions')::bigint)
      else excluded.body end
    where (d.body->>'day')::int <= (excluded.body->>'day')::int`,[JSON.stringify(rows)]);
}
export async function readTraffic(c,now=Date.now()) {
  const today=dayNumber(now);
  const {rows}=await c.query(`
    select body->>'feature' as feature,(body->>'day')::int as day,
      (body->>'bytes')::bigint as bytes,(body->>'requests')::int as requests,
      (body->>'transactions')::int as transactions
    from documents where parent='traffic' and
      (case when parent='traffic' then (body->>'day')::int end) between $1 and $2
    order by day desc,bytes desc`,[today-29,today]);
  return {today,now,rows:rows.map(r=>({...r,bytes:Number(r.bytes)}))};
}
