import { periods } from "../shared/scheduling.js";
import { publicState } from "./domain.js";

// Resolve this alongside the session. Keep the original path for migrations,
// weekly rollover, expiring rooms, notices and the hourly maintenance pass.
export const lobbyProjection = ` || jsonb_build_object(
  'tourCompleted',u->'tourCompleted','discordPendingId',u->'discordPendingId',
  'lobbyReady',coalesce(
    (body->>'professionIconsMigrated')::boolean and (body->>'iconlessProfessionsRemoved')::boolean
    and (body->>'kaliProfessionsAdded')::boolean
    and jsonb_array_length(coalesce(body->'pendingUserDeletions','[]'))=0
    and jsonb_array_length(coalesce(body->'casinoRooms','[]'))=0
    and jsonb_array_length(coalesce(body->'duels','[]'))=0
    and not exists(select from jsonb_array_elements(body->'deliveries') e
      where e->>'channel'='casino' and e->>'status'='pending')
    and not exists(select from jsonb_array_elements(body->'characters') ch
      where ch->>'week' is distinct from $2::text or ch ?| array['fatigue','day']),false),
  'maintenanceAt',body->'activityMaintenanceAt',
  'season',body->'season',
  'directory',case when u->'admin'='true'::jsonb then
    (select jsonb_agg(jsonb_build_object('id',m->'id','active',m->'active','username',m->'username',
      'nickname',m->'nickname','discordId',m->'discordId')) from jsonb_array_elements(body->'users') m)
    else '[]'::jsonb end)`;

export function lobbyArgs(id) {
  return [id, String(periods().week)];
}

export function lobbyState(viewer) {
  const {directory,lobbyReady,maintenanceAt,season,...profile} = viewer;
  const state = publicState({
    season,users:[profile],characters:[],bounties:[],dungeons:[],listings:[],settlements:[]
  },profile);
  if (viewer.admin) state.users = directory || [];
  state.compact = true;
  return state;
}
