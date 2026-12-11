import {useEffect,useState} from "react";
import {Trophy} from "lucide-react";
import {Button} from "./ui.jsx";

// Reopening the lobby in this tab shares the same request until the activity day changes.
let cached;
function load(request,memberId,day) {
  const key=memberId+"/"+day;
  if (cached?.key===key) return cached.promise;
  const promise=request("activity.leaderboard.state");
  cached={key,promise};
  promise.catch(()=>{ if (cached?.promise===promise) cached=null; });
  return promise;
}

export default function WeeklyRanking({request,me,day}) {
  const [state,setState]=useState(null), [retry,setRetry]=useState(0);
  const key=me.id+"/"+day;
  useEffect(()=>{
    let live=true;
    load(request,me.id,day).then(result=>{if(live)setState({key,result});})
      .catch(error=>{if(live)setState({key,error:error.message});});
    return ()=>{live=false;};
  },[request,me.id,day,key,retry]);
  const current=state?.key===key ? state : null;
  return <aside className="weekly-board" data-tour="leaderboard">
    <div className="lobby-section-title"><h2><Trophy size={18}/>本週星星</h2></div>
    <p className="board-subtitle">{current?.result ? current.result.week+" 起 · 統計至 "+current.result.day+" 09:00" : "每天台灣時間 09:00 更新"}</p>
    {current?.error ? <p role="alert">{current.error} <Button onClick={()=>setRetry(n=>n+1)}>重試</Button></p>
      : !current ? <p className="muted">讀取排行中…</p>
      : current.result.leaderboard.length ? <ol>{current.result.leaderboard.map(row=>
        <li key={row.memberId} className={row.memberId===me.id?"is-me":""}>
          <span className="rank">{row.rank}</span>
          <div><strong>{row.name}{row.memberId===me.id?"（你）":""}</strong><small>{row.count} 次參與</small></div>
          <b>{row.points}<small> 顆星星</small></b>
        </li>)}</ol> : <p className="muted">截至本次更新，本週尚無參與紀錄。</p>}
    <p className="board-note">每天 09:00 更新排行，個人星星即時入帳。</p>
  </aside>;
}
