import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
export const intervalMs = 48 * 3600000;
const dayOf = ms => new Date(ms - 3600000).toISOString().slice(0, 10);
export function activityBuffer(file, now = Date.now()) {
  const state = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) :
    { source: randomUUID(), sequence: 0, due: now + intervalMs, rows: {}, pending: [] };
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
        const edge = Math.min(end, Date.parse(day+"T09:00:00+08:00") + 86400000);
        for (const id of ids) row(day,id).ms += edge - start;
        start = edge;
      }
      save();
    },
    next(at) {
      if (!state.pending.length && at >= state.due) {
        const rows = Object.values(state.rows);
        for (let i=0;i<rows.length;i+=200)
          state.pending.push({source:state.source, sequence:++state.sequence, rows:rows.slice(i,i+200)});
        state.rows = {};
        state.due = at + intervalMs;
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
