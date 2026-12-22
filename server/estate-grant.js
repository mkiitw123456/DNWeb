// Batch the harvest in the same serializable transaction as the plot update.
// Keep member collections and other large documents inside Postgres.
export function farmQueries(client) {
  return {
    estateBalance: async (id) =>
      (
        await client.query(
          "select body->'total' as total,body->'lastRecordAt' as \"lastRecordAt\" from documents where path=$1",
          ["guild_activity/member_" + id],
        )
      ).rows[0],
    estateMembers: async () =>
      (
        await client.query(`select u->>'id' as id from documents
    cross join jsonb_array_elements(body->'users') u where path='dnweb/state'
    and u->>'active'='true' and coalesce(u->>'review',case when u->>'admin'='true' then 'approved' end)='approved'`)
      ).rows.map((r) => r.id),
    estateGrant: async (ids, reward, title, nonce, operator, now, period) => {
      const { rows } = await client.query(
        `with credited as (
     insert into documents as d(path,body)
       select 'guild_activity/member_'||id,jsonb_build_object('memberId',id,'nickname','','count',0,'total',$2::int,'lastRecordAt',$3::bigint)
       from unnest($1::text[]) id order by id
     on conflict(path) do update set body=d.body||jsonb_build_object('total',coalesce((d.body->>'total')::bigint,0)+$2,
      'lastRecordAt',greatest($3,coalesce((d.body->>'lastRecordAt')::bigint,0)+1))
     returning body
    ), ledger as (
      insert into documents(path,body)
        select 'guild_activity/records/ledger/'||$4::text||(body->>'memberId'),
         $5::jsonb||jsonb_build_object('id',$4||(body->>'memberId'),'memberId',body->'memberId','before',(body->>'total')::bigint-$2,
          'after',body->'total','createdAt',body->'lastRecordAt') from credited
    ) select body->'total' as total,body->'lastRecordAt' as "lastRecordAt" from credited where body->>'memberId'=$6`,
        [
          ids,
          reward,
          now,
          "estate_" + nonce + "_",
          JSON.stringify({
            title,
            summary: title,
            operatorId: operator,
            delta: reward,
            kind: "estate",
            activityId: "estate",
            affectsRanking: false,
            ...period,
            expiresAt: now + 35 * 86400000,
          }),
          operator,
        ],
      );
      if (!rows.length) throw Error("Missing harvest recipient");
      return rows[0];
    },
  };
}
