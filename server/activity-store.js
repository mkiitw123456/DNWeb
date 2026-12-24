import {farmQueries} from "./estate-grant.js";
import {weekSql} from "./voice-week.js";
import { usePostgres, pgTransaction, getDoc, putDoc, getVersionedDoc, raffleUnchangedSql } from "./postgres.js";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { assertSourceWritable, firestore, transact } from "./store.js";
let queue = Promise.resolve();
function aggregateAfter(records,week,cutoff) {
  const totals = new Map();
  for (const r of records) {
    if (r.week !== week || r.createdAt < cutoff || !["participation","bonus"].includes(r.kind)) continue;
    const row = totals.get(r.memberId) || {id:r.memberId,points:0,count:0};
    row.points += r.delta;
    if (r.kind === "participation") row.count++;
    totals.set(r.memberId,row);
  }
  return [...totals.values()];
}
function documentPath(key) {
  // Mirror Firestore path validation in the local adapter too.
  if (
    typeof key !== "string" ||
    key.split("/").some((part) => !part) ||
    key.split("/").length % 2 !== 1
  )
    throw new Error("Invalid activity document path");
  return `guild_activity/${key}`;
}
function checkActivitySession(guild, user) {
  const current = guild?.users?.find((u) => u.id === user.id);
  if (!current?.active || current.version !== user.version)
    throw Object.assign(new Error("請重新登入"), { status: 401 });
  if (!!current.admin !== !!user.admin)
    throw Object.assign(new Error("帳號權限已更新，請重新載入"), {
      status: 403,
    });
}

// Keep the directory order, including people without an activity document. Never
// download their draw history, collections or adventure state for a summary.
async function memberSummaries(c, ids, quiz) {
  const fields = quiz ? `body->'quizStats' as "quizStats"` : `
    coalesce(body->'total','0'::jsonb) as total, coalesce(body->'count','0'::jsonb) as count,
    body->'lastAt' as "lastAt"`;
  return (await c.query(`
    select id as "memberId", coalesce(body->>'nickname','') as nickname, ${fields}
    from unnest($1::text[]) with ordinality as roster(id,seq)
    left join documents on path='guild_activity/member_' || id order by seq
  `,[ids])).rows;
}

// Only previously untracked members need this query. Rebuild the same counters
// as ensureQuizStats, and merge just that field into existing member documents.
async function recoverQuizStats(c, defaults, now) {
  const {rows} = await c.query(`
    with missing as (
      select value as member, value->>'memberId' as id from jsonb_array_elements($1::jsonb)
    ), history as (
      select body->>'memberId' as id, sum((body->>'delta')::int) as points, count(*) as attempts,
        count(*) filter (where body->'quizCorrect'='true'::jsonb or body->>'summary'='答對了！') as correct
      from documents where parent='guild_activity/records/ledger'
        and body->>'activityId'='quiz' and body->>'kind'='participation'
        and body->>'memberId' in (select id from missing)
      group by body->>'memberId'
    )
    insert into documents(path,body)
      select 'guild_activity/member_' || id, member || jsonb_build_object('quizStats',jsonb_build_object(
        'points',coalesce(points,0),'count',coalesce(attempts,0),'correct',coalesce(correct,0),
        'trackingSince',$2::bigint,'recoveredHistory',attempts is not null))
      from missing left join history using(id) order by id
    on conflict(path) do update set body=jsonb_set(documents.body,'{quizStats}',excluded.body->'quizStats')
    returning body->>'memberId' as id,body->'quizStats' as stats
  `,[JSON.stringify(defaults),now]);
  return new Map(rows.map(r=>[r.id,r.stats]));
}

// Independent documents keep growing activity history out of dnweb/state.
export async function activityTransaction(
  fn,
  { authenticatedUser, queueAudit, auditTargetId, queueChannel, hasNotice } = {},
) {
  if (usePostgres()) return pgTransaction(async c => {
    if (authenticatedUser) {
      const {rows} = await c.query(`select u->>'id' as id, u->'active' as active,
        u->'version' as version, u->'admin' as admin from documents
        cross join lateral jsonb_array_elements(body->'users') u where path='dnweb/state' and u->>'id'=$1`, [authenticatedUser.id]);
      checkActivitySession({users:rows}, authenticatedUser);
    }
    const writes = new Map();
    const result = await fn({
      ...farmQueries(c),
      memberSummaries: (ids,quiz) => memberSummaries(c,ids,quiz),
      recoverQuizStats: (defaults,now) => recoverQuizStats(c,defaults,now),
      raffleSnapshot: async (revision,now) => (await c.query(`
        select case when ${raffleUnchangedSql("$1","$2")} then null else f.body end as snapshot
        from documents f where path='guild_activity/raffle'`,[revision,now])).rows[0],
      raffleWeek: async week => (await c.query(`
        ${weekSql} select v.body->'lastSeen' as synced,
          (select jsonb_agg(jsonb_build_object('id',u->>'id','nickname',u->>'nickname',
            'username',u->>'username','discordId',e.key,'ms',e.ms,
            'review',u->>'review','active',u->'active','admin',u->'admin'))
           from voice_week e
           join jsonb_array_elements(g.body->'users') u on u->>'discordId'=e.key
           where e.ms>72000000) as members
        from documents v cross join documents g
        where v.path='guild_activity/voice_tracking' and g.path='dnweb/state'`,[week])).rows[0],
      get: key => (key === "config" || key === "aquarium_current") ? getVersionedDoc(c, documentPath(key)) : getDoc(c, documentPath(key)),
      set: (key,value) => writes.set(documentPath(key), value),
      delete: key => writes.set(documentPath(key), null),
      entries: async () => (await c.query("select substring(path from 16) as key,body from documents where starts_with(path,'guild_activity/')")).rows.map(r=>[r.key,r.body]),
      ownWeek: async (week, id) => (await c.query(
        "select body->'activityPointsOnly' as migrated,body->'members'->$2::text as entry from documents where path=$1",
        ["guild_activity/week_"+week,id])).rows[0],
      sinceCutoff: async (week,cutoff) => (await c.query(
        `select body->>'memberId' as id,sum((body->>'delta')::int)::int as points,
          count(*) filter(where body->>'kind'='participation')::int as count from documents
          where parent='guild_activity/records/ledger' and (body->>'createdAt')::numeric >= $1
          and body->>'week'=$2 and body->>'kind' in ('participation','bonus') group by body->>'memberId'`,
        [cutoff,week])).rows,
      weekAdjustments: async week => (await c.query(
        "select body->>'memberId' as \"memberId\", body->'delta' as delta from documents where parent='guild_activity/records/ledger' and body->>'week'=$1 and body->>'kind'='adjustment' and body->>'affectsRanking' is distinct from 'false'", [week]
      )).rows,
      quizRecords: async memberId => (await c.query("select body from documents where parent='guild_activity/records/ledger' and body->>'memberId'=$1 and body->>'activityId'='quiz' and body->>'kind'='participation'",[memberId])).rows.map(r=>r.body)
    });
    for (const [path,value] of writes) {
      if (value === null) await c.query("delete from documents where path=$1",[path]);
      else await putDoc(c,path,value);
    }
    if (!queueAudit) return result;
    if (!writes.size || (hasNotice && !hasNotice())) return {result,jobs:[]};
    const {rows:[guild]} = await c.query(`select body->'discordWebhooks' as "discordWebhooks",
      array(select jsonb_build_object('id',v->'id','name',v->'name') from jsonb_array_elements(body->'characters') v where v->>'id'=$1) as characters,
      array(select jsonb_build_object('id',v->'id','username',v->'username') from jsonb_array_elements(body->'users') v where v->>'id'=$1) as users,
      array(select jsonb_build_object('id',v->'id','dungeonName',v->'dungeonName') from jsonb_array_elements(body->'raids') v where v->>'id'=$1) as raids
      from documents where path='dnweb/state' and ($2::text is null or coalesce(body->'discordWebhooks'->>$2,'') <> '') for update`, [auditTargetId ?? null,queueChannel ?? null]);
    if (!guild) return {result,jobs:[]};
    // Claim only new events. Keep older receipts and active deliveries in the
    // database, under the same row lock and transaction as the activity itself.
    guild.deliveries = [];
    const jobs = queueAudit(guild);
    if (guild.deliveries.length) await c.query(`
      update documents set body=jsonb_set(body,'{deliveries}',(
        select jsonb_agg(e order by i) from (
          select e,i,count(*) over () as n
          from jsonb_array_elements(coalesce(body->'deliveries','[]'::jsonb) || $1::jsonb)
            with ordinality as entries(e,i)
        ) history where i > n - 30 or
          (e->>'status' in ('pending','sending') and (e->>'createdAt')::bigint > $2)
      )) where path='dnweb/state'
    `,[JSON.stringify(guild.deliveries),Date.now()-86400000]);
    return {result,jobs};
  });
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const db = await firestore();
    return db.runTransaction(async (tx) => {
      const writes = [];
      let guild;
      if (authenticatedUser) {
        const main = await tx.get(db.doc("dnweb/state"));
        guild = main.data();
        assertSourceWritable(guild);
        checkActivitySession(guild, authenticatedUser);
      }
      const result = await fn({
        sinceCutoff: async (week,cutoff) => aggregateAfter((await tx.get(
          db.collection("guild_activity/records/ledger").where("createdAt",">=",cutoff)
        )).docs.map(doc=>doc.data()),week,cutoff),
        weekAdjustments: async week => (await tx.get(
          db.collection("guild_activity/records/ledger").where("week", "==", week)
        )).docs.map(doc => doc.data()).filter(row => row.kind === "adjustment" && row.affectsRanking !== false),
        quizRecords: async (memberId) =>
          (
            await tx.get(
              db
                .collection("guild_activity/records/ledger")
                .where("memberId", "==", memberId),
            )
          ).docs
            .map((d) => d.data())
            .filter(
              (r) => r.activityId === "quiz" && r.kind === "participation",
            ),
        get: async (key) =>
          (await tx.get(db.doc(documentPath(key)))).data() ?? null,
        set: (key, value) => writes.push([key, value]),
      });
      if (writes.length && !authenticatedUser) assertSourceWritable((await tx.get(db.doc("dnweb/state"))).data());
      for (const [key, value] of writes)
        tx.set(db.doc(documentPath(key)), value);
      if (queueAudit) {
        // This document has already been read for authorization. Commit the
        // outbox with the activity, including on Firestore transaction retries.
        const jobs = writes.length ? queueAudit(guild) : [];
        if (writes.length)
          tx.update(db.doc("dnweb/state"), { deliveries: guild.deliveries });
        return { result, jobs };
      }
      return result;
    });
  }
  if (process.env.VERCEL)
    throw Object.assign(new Error("尚未設定 Firebase 服務帳戶"), {
      status: 503,
    });
  async function runLocal(guild) {
    const folder = process.env.LOCAL_DATA_DIR || ".local";
    await mkdir(folder, { recursive: true });
    let state = {};
    try {
      state = JSON.parse(await readFile(`${folder}/activities.json`, "utf8"));
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    let dirty = false;
    const result = await fn({
      entries: () => Object.entries(structuredClone(state)),
      sinceCutoff: async (week,cutoff) => aggregateAfter(Object.entries(state)
        .filter(([key])=>key.startsWith("records/ledger/")).map(([,r])=>r),week,cutoff),
      weekAdjustments: async week => Object.entries(state)
        .filter(([key, row]) => key.startsWith("records/ledger/") && row.week === week && row.kind === "adjustment" && row.affectsRanking !== false)
        .map(([, row]) => row),
      quizRecords: async (memberId) =>
        Object.entries(state)
          .filter(
            ([k, r]) =>
              k.startsWith("records/ledger/") &&
              r.memberId === memberId &&
              r.activityId === "quiz" &&
              r.kind === "participation",
          )
          .map(([, r]) => structuredClone(r)),
      delete: (key) => {
        documentPath(key);
        delete state[key];
        dirty = true;
      },
      get: async (key) => {
        documentPath(key);
        return structuredClone(state[key] ?? null);
      },
      set: (key, value) => {
        documentPath(key);
        state[key] = value;
        dirty = true;
      },
    });
    const jobs = queueAudit && dirty ? queueAudit(guild) : [];
    if (dirty) {
      await writeFile(`${folder}/activities.tmp`, JSON.stringify(state));
      await rename(`${folder}/activities.tmp`, `${folder}/activities.json`);
    }
    if (queueAudit) return { result, jobs };
    return result;
  }
  const operation = queue.then(() =>
    queueAudit
      ? transact((guild) => {
          checkActivitySession(guild, authenticatedUser);
          return runLocal(guild);
        })
      : runLocal(),
  );
  queue = operation.catch(() => {});
  return operation;
}
export async function activityQuery(
  kind,
  { memberId, before = Number.MAX_SAFE_INTEGER, from = 0, limit = 51 } = {},
) {
  if (usePostgres()) return pgTransaction(async c => {
    const parent = memberId ? "guild_activity/member_" + memberId + "/history" : "guild_activity/records/" + kind;
    return (await c.query("select body from documents where parent=$1 and (body->>'createdAt')::numeric >= $2 and (body->>'createdAt')::numeric < $3 order by (body->>'createdAt')::numeric desc limit $4",[parent,from,before,limit])).rows.map(r=>r.body);
  });
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const db = await firestore();
    // Per-member history and period reports use a single indexed timestamp field.
    const collection = memberId
      ? `guild_activity/member_${memberId}/history`
      : `guild_activity/records/${kind}`;
    const snap = await db
      .collection(collection)
      .where("createdAt", ">=", from)
      .where("createdAt", "<", before)
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data());
  }
  await queue;
  let state;
  try {
    state = JSON.parse(
      await readFile(
        `${process.env.LOCAL_DATA_DIR || ".local"}/activities.json`,
        "utf8",
      ),
    );
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
  const prefix = memberId ? `member_${memberId}/history/` : `records/${kind}/`;
  return Object.entries(state)
    .filter(
      ([key, x]) =>
        key.startsWith(prefix) && x.createdAt >= from && x.createdAt < before,
    )
    .map(([, x]) => x)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit);
}

// A retried transaction must discard any notification from its earlier attempt.
export function collectionTransaction(user, queue, work) {
  let notice;
  return activityTransaction(db => {
    notice = null;
    return work(db, value => { notice = value; });
  }, {
    authenticatedUser:user, queueChannel:"collection", hasNotice:() => !!notice,
    queueAudit:queue && (guild => notice && guild.discordWebhooks?.collection ? queue(guild,notice) : []),
  });
}
