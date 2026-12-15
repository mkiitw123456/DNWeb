import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
export const intervalMs = 24 * 3600000;
// Taiwan 09:00 is UTC 01:00. Anchor to the clock even after downtime or delayed retries.
const nextUpload = ms => (Math.floor((ms - 3600000) / intervalMs) + 1) * intervalMs + 3600000;
const dayOf = ms => new Date(ms - 3600000).toISOString().slice(0, 10);
export function activityBuffer(file, now = Date.now()) {
  const state = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) :
    { source: randomUUID(), sequence: 0, due: nextUpload(now), rows: {}, pending: [] };
  // Flush the previous rolling schedule once, then follow the fixed daily boundary.
  if (state.due % intervalMs !== 3600000) state.due = now;
  state.weekly ??= {};
  const save = () => {
    writeFileSync(file + ".tmp", JSON.stringify(state), {flush:true});
    renameSync(file + ".tmp", file);
  };
  if (!existsSync(file)) save();
  function row(day, id) {
    return state.rows[day + "/" + id] ??= {day, id, ms:0, messages:0};
  }
  return {
    message(id, at) { row(dayOf(at), id).messages++; save(); },
    voice(ids, start, end) {
      if (!ids.length || end <= start || end - start > 90000) return;
      while (start < end) {
        const day = dayOf(start);
        const date=new Date(start+8*3600000);
        date.setUTCDate(date.getUTCDate()-date.getUTCDay());
        date.setUTCHours(0,0,0,0);
        const week=date.toISOString().slice(0,10);
        const nextWeek=date.getTime()-8*3600000+7*86400000;
        const weekly=state.weekly[week] ??= {};
        const edge = Math.min(end,nextWeek, Date.parse(day+"T09:00:00+08:00") + 86400000);
        for (const id of ids) {
          row(day,id).ms += edge - start;
          weekly[id]=(weekly[id] || 0)+edge-start;
        }
        for (const key of Object.keys(state.weekly)) if (Date.parse(key)<start-60*86400000) delete state.weekly[key];
        start = edge;
      }
      save();
    },
    next(at) {
      if (!state.pending.length && at >= state.due) {
        const rows = Object.values(state.rows);
        for (let i=0;i<rows.length;i+=200)
          state.pending.push({source:state.source, sequence:++state.sequence, rows:rows.slice(i,i+200)});
        if (state.pending.length) state.pending.at(-1).weekly=structuredClone(state.weekly);
        state.rows = {};
        state.due = nextUpload(at);
        save();
      }
      return state.pending[0];
    },
    acknowledge(sequence) {
      if (state.pending[0]?.sequence !== sequence) throw Error("批次序號不符");
      state.pending.shift(); save();
    }
  };
}
