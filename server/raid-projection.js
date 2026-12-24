import { fail } from "./domain.js";
import { normalizeSeasonSettings } from "../shared/season-themes.js";
import { raidView } from "./scheduling.js";

// A narrow refresh is safe only for existing teams, after a complete subscription
// snapshot. Unknown IDs, reconnects and changes to the roster use guildPanel.
export async function raidProjection(c, token, id, limited) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const {rows:[row]} = await c.query(`
    select a->'active' as active, a->'version' as version, a->'admin' as admin, r as raid,
      body->'season' as season,
      (select jsonb_agg(jsonb_build_object('id',ch->'id','ownerId',ch->'ownerId',
        'name',ch->'name','professionId',ch->'professionId','gear',ch->'gear',
        'note',case when a->'admin'='true' and not $3 then ch->'note' end))
        from jsonb_array_elements(body->'characters') ch where r->'slots' @>
            jsonb_build_array(jsonb_build_object('characterId',ch->'id'))) as characters,
      (select jsonb_agg(jsonb_build_object('id',u->'id','username',u->'username','active',u->'active'))
        from jsonb_array_elements(body->'users') u where r->'slots' @>
            jsonb_build_array(jsonb_build_object('ownerId',u->'id'))) as users
    from documents, lateral jsonb_array_elements(body->'users') a,
         lateral jsonb_array_elements(body->'raids') r
    where path='dnweb/state' and a->>'id'=$1 and r->>'id'=$2
  `, [token.id,id,limited]);
  if (!row) return null;
  if (!row.active || row.version !== token.version) fail("登入已過期，請重新登入",401);
  const admin = !limited && !!row.admin;
  return { memberId:token.id, admin, limited, season:normalizeSeasonSettings(row.season),
    raidPatch:raidView({users:row.users || [], characters:row.characters || []}, row.raid, admin) };
}
