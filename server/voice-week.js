import { periods } from "../shared/scheduling.js";

const dayMs = 86400000;
export function voiceWeek(now, previous = false) {
  const { week, day } = periods(now);
  const start = week * 7 + 2 - (previous ? 7 : 0);
  return { week: new Date(start * dayMs).toISOString().slice(0, 10),
    days: previous ? 7 : day - start + 1, reset: (start + 7) * dayMs + 3600000 };
}

// The worker already splits daily records at 09:00 Taipei, including overnight calls.
export function voiceTotals(voice, week) {
  const totals = Object.create(null);
  for (let i = 0; i < 7; i++) {
    const key = new Date(Date.parse(week) + i * dayMs).toISOString().slice(0, 10);
    for (const [id, ms] of Object.entries(voice?.days?.[key] || {}))
      totals[id] = (totals[id] || 0) + ms;
  }
  return totals;
}

// $1 is the Saturday date. Aggregate inside PostgreSQL to keep daily rows on the server.
export const weekSql = `with voice_week as (
  select m.key, sum(m.value::bigint)::bigint as ms
  from documents v cross join lateral jsonb_each(v.body->'days') d
  cross join lateral jsonb_each_text(d.value) m
  where v.path='guild_activity/voice_tracking'
    and d.key >= $1::text and d.key < to_char($1::text::date + 7,'YYYY-MM-DD')
  group by m.key
)`;
