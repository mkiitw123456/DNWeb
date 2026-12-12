import {useCallback,useEffect,useRef,useState} from "react";
import {apiRequest} from "./api.js";
import {Button,Field,Heading} from "./ui.jsx";

const clock = new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",month:"numeric",day:"numeric",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const inputTime = ms => ms ? new Date(ms+8*3600000).toISOString().slice(0,16) : "";

export default function TeamSchedule() {
  const [teams,setTeams]=useState(null),[draft,edit]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const revision=useRef(0);
  const refresh=useCallback(async()=>{
    if(document.hidden) return;
    const seq=++revision.current;
    try {const r=await apiRequest("temporaryParty.schedule.state");if(seq===revision.current)setTeams(r.teams);}
    catch(e){if(seq===revision.current)setError(e.message);}
  },[]);
  useEffect(()=>{
    refresh();
    const timer=setInterval(refresh,60000);
    window.addEventListener("focus",refresh);
    return ()=>{revision.current++;clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[refresh]);
  async function save(clear=false){
    setBusy(true);setError("");
    try {
      const r=await apiRequest("temporaryParty.schedule",{id:draft.id,previousStart:draft.previousStart,previousMinutes:draft.previousMinutes,
        start:clear?0:Date.parse(draft.time+":00+08:00"),minutes:draft.minutes});
      revision.current++;setTeams(r.teams);edit(null);
    } catch(e){setError(e.message);if(e.status===409){edit(null);await refresh();}}
    finally{setBusy(false);}
  }
  return <section><Heading title="出團排班" description="選自己的小隊安排時間。系統會檢查同帳號其他角色的出團時段。"/>
    {error && <p role="alert" className="error">{error}</p>}
    {teams===null?<p>讀取小隊中…</p>:!teams.length?<p>目前尚無已建立的小隊。</p>:
      <div className="raid-cards">{[...teams].sort((a,b)=>Number(b.mine)-Number(a.mine)||(a.start||Infinity)-(b.start||Infinity)||a.roleName.localeCompare(b.roleName,"zh-TW",{numeric:true})).map(t=>
      <article className="raid-card" key={t.id}><h2>{t.title} · {t.roleName || "小隊"}</h2>
        <p>{t.start?clock.format(t.start)+" 至 "+clock.format(t.start+t.minutes*60000)+"（台灣時間）":"尚未約時間"}</p>
        <p>{t.names.map(m=>m.name+(m.mine?"（我）":"")).join("、")}</p>
        {draft?.id===t.id?<form onSubmit={e=>{e.preventDefault();save();}}>
          <Field required label="開始時間（台灣時間）" type="datetime-local" value={draft.time} onChange={e=>edit({...draft,time:e.target.value})}/>
          <Field label="預計時長"><select value={draft.minutes} onChange={e=>edit({...draft,minutes:Number(e.target.value)})}>{[30,60,90,120,180].map(m=><option key={m} value={m}>{m} 分鐘</option>)}</select></Field>
          <div className="form-actions"><Button type="button" disabled={busy} onClick={()=>edit(null)}>返回</Button>
          {t.start>0 && <Button type="button" disabled={busy} onClick={()=>save(true)}>取消時段</Button>}
          <Button type="submit" primary disabled={busy || !draft.time}>儲存時間</Button></div>
        </form>:t.editable && <Button disabled={busy} onClick={()=>{setError("");edit({id:t.id,time:inputTime(t.start),minutes:t.minutes,previousStart:t.start,previousMinutes:t.minutes});}}>{t.start?"調整時間":"安排時間"}</Button>}
      </article>)}</div>}
  </section>;
}
