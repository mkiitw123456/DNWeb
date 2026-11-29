import { useState } from "react";
import { Clock } from "lucide-react";
import { Button, Modal } from "./ui.jsx";
import { weekdays, validatePlayTimes } from "../shared/play-times.js";

export default function PlayTimesEditor({days, mutate}) {
  const [draft, setDraft] = useState(null);
  const [day, setDay] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  function update(value) {
    setError("");
    setDraft(prev => prev.map((ranges, i) => day === i ? value : ranges));
  }
  const ranges = draft?.[day];
  const mode = ranges == null ? "unset" : ranges.length ? "hours" : "off";
  function close() { if (!saving) setDraft(null); }
  return <>
    <Button onClick={() => {
      setDraft(days ?? Array(7).fill(null)); setDay(0); setError("");
    }}><Clock size={16}/>每週可玩時間</Button>
    {draft && <Modal title="每週可玩時間" onClose={close}>
      <form className="play-times" onSubmit={async e => {
        e.preventDefault();
        const issue = validatePlayTimes(draft);
        if (issue) { setError(issue); return; }
        setSaving(true);
        try {
          if (await mutate("profile.playTimes", {days:draft}, "每週可玩時間已儲存")) setDraft(null);
        } finally { setSaving(false); }
      }}>
        <p className="hint">台灣時間 · 每週重複，適用於帳號內所有角色。未設定的日子不會提醒時間不符。</p>
        <fieldset disabled={saving}>
          <legend>選擇星期</legend>
          <div className="play-days">{weekdays.map((name,i) => <Button key={name} primary={day === i}
            type="button" aria-pressed={day === i} onClick={() => setDay(i)}>{name}</Button>)}</div>
          <label>{weekdays[day]}可玩時間
            <select value={mode} onChange={e => update(e.target.value === "unset" ? null : e.target.value === "off" ? [] : [["19:00","22:00"]])}>
              <option value="unset">未設定</option><option value="off">整天無法遊玩</option><option value="hours">指定可玩時段</option>
            </select>
          </label>
          {mode === "hours" && <>
            <p className="hint">午夜結束請填 00:00；跨午夜的時段請分兩天填寫。</p>
            {ranges.map((pair,i) => <div className="play-range" key={i}>
              {pair.map((v,j) => <label key={j}>{j ? "結束" : "開始"}
                <input aria-label={weekdays[day] + "時段" + (i+1) + (j ? "結束" : "開始")} type="time" value={v}
                  onChange={e => update(ranges.map((row,k) => k === i ? row.map((t,n) => n === j ? e.target.value : t) : row))}/>
              </label>)}
              <Button type="button" onClick={() => update(ranges.filter((_,k) => i !== k))}>移除</Button>
            </div>)}
            <Button type="button" disabled={ranges.length >= 24} onClick={() => update([...ranges,["",""]])}>新增時段</Button>
          </>}
        </fieldset>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="form-actions"><Button type="button" disabled={saving} onClick={close}>取消</Button>
          <Button primary type="submit" disabled={saving}>儲存每週時段</Button></div>
      </form>
    </Modal>}
  </>;
}
