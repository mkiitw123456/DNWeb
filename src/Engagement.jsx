import { useEffect, useMemo, useState } from "react";
import { defaultVoiceWeight, engagementScore } from "../shared/engagement-score.js";
import { Button } from "./ui.jsx";
import "./engagement.css";

const columns = [
  ["name","成員"], ["createdAt","建立日期"], ["days","帳齡（天）"], ["score","日均活躍度"],
  ["voiceMs","DC 本週語音時間"], ["checkIns","網頁簽到"], ["feedCount","餵魚"],
  ["drawCount","抽卡"], ["fortunes","每日抽籤"], ["adventures","隨機冒險"],
];
const date = new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei"});
const number = new Intl.NumberFormat("zh-TW",{maximumFractionDigits:2});
const collator = new Intl.Collator("zh-TW",{numeric:true});
function cell(row,key,baselineAt) {
  const value = row[key];
  if (key === "name") return <><strong>{row.name}</strong>{row.name !== row.username && <small>{row.username}</small>}</>;
  if (value == null) return "—";
  if (key === "createdAt") return date.format(value);
  if (key === "voiceMs") return Math.floor(value/3600000)+" 小時 "+Math.floor(value/60000)%60+" 分";
  const partial = (!row.createdAt || row.createdAt < baselineAt) && ["checkIns","feedCount","drawCount","fortunes","adventures"].includes(key);
  return (partial ? "≥ " : "") + number.format(value);
}

export default function Engagement({request,onUnauthorized}) {
  const [data,setData] = useState(null), [error,setError] = useState(""), [busy,setBusy] = useState(true);
  const [weight,setWeight] = useState(defaultVoiceWeight);
  const [report,setReport]=useState(null),[loadingReport,setLoadingReport]=useState(false);
  async function showWeekly(){
    setLoadingReport(true);setError("");
    try{setReport(await request("engagement.weeklyVoice.state",{}));}
    catch(e){setError(e.message);}
    finally{setLoadingReport(false);}
  }
  const [saved,setSaved] = useState(false);
  async function saveWeight() {
    setBusy(true);
    setError("");
    try {
      const result=await request("engagement.weight",{voiceWeight:weight});
      setData(prev=>({...prev,voiceWeight:result.voiceWeight}));
      setSaved(true);
    } catch(e) {
      setError(e.message);
      if(e.status===401) onUnauthorized();
    } finally {setBusy(false);}
  }
  const [revision,setRevision] = useState(0), [sort,setSort] = useState({key:"score",direction:-1});
  useEffect(() => {
    let live = true;
    setBusy(true);
    setError("");
    request("engagement.state").then(result => { if (live) {setData(result);setWeight(result.voiceWeight ?? defaultVoiceWeight);setSaved(false);} })
      .catch(e => { if (live) { setError(e.message); if(e.status===401) onUnauthorized(); } })
      .finally(() => { if(live) setBusy(false); });
    return () => { live=false; };
  },[request,onUnauthorized,revision]);
  useEffect(() => {
    const reset = data?.voiceWeek?.reset;
    if (!reset || reset <= Date.now()) return;
    const timer = setTimeout(() => {
      setReport(null);
      setData(null);
      setRevision(n=>n+1);
    }, reset - Date.now() + 250);
    return () => clearTimeout(timer);
  }, [data?.voiceWeek?.reset]);
  const rows = useMemo(() => (data?.rows || []).map(row=>({...row,score:engagementScore(row,weight)})).sort((a,b) => {
    const x=a[sort.key], y=b[sort.key];
    if ((x==null)!==(y==null)) return x==null ? 1 : -1;
    const diff = sort.key==="name" ? collator.compare(x,y) : (x??0)-(y??0);
    return diff*sort.direction || collator.compare(a.username,b.username);
  }),[data,sort,weight]);
  return <section className="admin-panel engagement-panel">
    <div className="section-title"><h2>成員活躍度</h2>
      <Button disabled={busy} onClick={() => setRevision(n=>n+1)}>重新整理</Button></div>
    <div className="engagement-weight"><Button disabled={loadingReport} onClick={showWeekly}>{loadingReport?"查詢中…":"列出語音超過 20 小時的成員"}</Button></div>
    <p className="muted">本週語音自 {data?.voiceWeek?.week} 起算，每週六 09:00（台灣時間）歸零。</p>
    {report && <section aria-live="polite"><strong>{report.week} 起的一週（台灣時間）</strong>
      <p>{report.synced?"最後同步 "+new Date(report.synced).toLocaleString("zh-TW",{timeZone:"Asia/Taipei"}):"等待 Bot 首次每日同步"}</p>
      {report.members.length?<ol>{report.members.map((m,i)=><li key={i}>{m.name} · {cell({voiceMs:m.ms},"voiceMs")}</li>)}</ol>:report.synced && <p>截至最近同步，無人超過 20 小時。</p>}</section>}
    {data && <div className="engagement-weight">
      <label>語音 {weight}% ／ 網頁 {100-weight}%
        <input type="range" aria-label="語音占比" min="0" max="100" value={weight} disabled={busy}
          onChange={e=>{setWeight(Number(e.target.value));setSaved(false);}} />
      </label>
      <Button primary disabled={busy || weight===data.voiceWeight} onClick={saveWeight}>儲存比例</Button>
      <small role="status">{weight!==data.voiceWeight ? "預覽中，儲存後套用至所有管理員" : saved ? "比例已儲存" : ""}</small>
    </div>}
    <p>日均活躍度滿分 100 分。語音依本週經過天數計算，日均語音 4 小時拿滿語音分。簽到、餵魚、抽卡、抽籤、冒險各占網頁分數的五分之一，日均抽卡 10 張、其餘各 1 次即達該項上限。</p>
    <p className="muted">「≥」代表舊帳號可確認的最低次數，已清除的紀錄無法回補，日均也可能偏低。缺少建立日期的帳號仍可依各項次數排序。語音尚未綁定或同步時顯示「—」，日均只計網頁活動。</p>
    {data && <p className="muted">Discord 語音最近同步：{data.lastSeen ? new Date(data.lastSeen).toLocaleString("zh-TW",{timeZone:"Asia/Taipei",hour12:false}) : "等待 Bot 同步"}</p>}
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">讀取統計中…</p>}
    {data && <div className="engagement-scroll" tabIndex={0} aria-label="可橫向捲動的成員活躍度">
      <table><thead><tr>{columns.map(([key,label]) => <th key={key} scope="col"
        aria-sort={key===sort.key ? sort.direction<0 ? "descending":"ascending" : "none"}>
        <button onClick={() => setSort(s=>({key,direction:s.key===key ? -s.direction : key==="name" ? 1 : -1}))}>
          {label} <span aria-hidden="true">{key===sort.key ? sort.direction<0 ? "↓":"↑" : "↕"}</span></button></th>)}</tr></thead>
        <tbody>{rows.map(row=><tr key={row.id}>{columns.map(([key])=><td key={key}>{cell(row,key,data.baselineAt)}</td>)}</tr>)}</tbody></table>
      {!rows.length && <p>目前沒有成員。</p>}</div>}
  </section>;
}
