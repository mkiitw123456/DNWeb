import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Modal, Field } from "./ui.jsx";
import { taipeiDay, taipeiTime } from "../shared/scheduling.js";
import { memberSchedules } from "./memberSchedule.js";

const weekday = new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",weekday:"short"});

export default function MemberSchedule({users, roster, raids, onClose, onVisit}) {
  const [query,setQuery] = useState("");
  const [selected,setSelected] = useState("");
  const [past,setPast] = useState(false);
  const now = Date.now();
  const matches = memberSchedules({users,roster,raids},query);
  const current = matches.length === 1 ? matches[0] : matches.find(p=>p.id===selected);
  const bookings = current?.bookings || [];
  const upcoming = bookings.filter(({raid})=>!raid.settledAt && raid.startsAt>=now);
  const earlier = bookings.filter(({raid})=>raid.settledAt || raid.startsAt<now).reverse();
  const visible = past ? earlier : upcoming;
  return <Modal title="查詢個人排班" className="member-schedule" onClose={onClose}>
    <Field label="搜尋成員" type="search" autoFocus placeholder="輸入暱稱、帳號或角色名稱"
      value={query} onChange={e=>{setQuery(e.target.value);setSelected("");setPast(false);}} />
    {!matches.length ? <p role="status">找不到符合的成員或臨時人員。</p> :
      matches.length > 1 && <div className="schedule-people" aria-label="成員清單">
        {matches.map(p=><button key={p.id} aria-pressed={p.id===selected}
          onClick={()=>{setSelected(p.id);setPast(false);}}>
          {p.name}{p.guest ? "（臨時）" : p.name!==p.username && <small>{p.username}</small>}
        </button>)}
      </div>}
    {current && <>
      <div className="schedule-name"><strong>{current.name}</strong>
        <small>{current.guest ? "臨時人員" : current.username} · 台灣時間</small>
      </div>
      <div className="tabs">
        <button className={!past?"active":""} aria-pressed={!past} onClick={()=>setPast(false)}>即將出團（{upcoming.length}）</button>
        <button className={past?"active":""} aria-pressed={past} onClick={()=>setPast(true)}>已開始（{earlier.length}）</button>
      </div>
      {past && <p className="hint">已結算的團保留三天。</p>}
      {!visible.length && <p role="status">{past?"沒有已開始的排班。":"目前沒有即將出發的排班。"}</p>}
      <div className="schedule-days">
        {visible.map(({raid,character},i)=>{
          const day = taipeiDay(raid.startsAt);
          return <div key={raid.id}>
            {(!i || day!==taipeiDay(visible[i-1].raid.startsAt)) &&
              <h3>{day.replaceAll("-","/")}（{weekday.format(raid.startsAt)}）{day===taipeiDay(now) && " · 今天"}</h3>}
            <button onClick={()=>onVisit(raid)}>
              <time dateTime={new Date(raid.startsAt).toISOString()}>{taipeiTime(raid.startsAt)}</time>
              <span><strong>{raid.dungeonName}</strong><small>{character}</small></span>
              <small>{raid.settledAt?"已結算":past?"未結算":"查看該團"}</small>
              <ChevronRight size={16}/>
            </button>
          </div>;
        })}
      </div>
    </>}
  </Modal>;
}
