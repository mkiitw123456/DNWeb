import { useEffect, useMemo, useState } from "react";
import { Button } from "./ui.jsx";
import "./engagement.css";

const columns = [
  ["name","成員"], ["createdAt","建立日期"], ["days","帳齡（天）"], ["score","日均活躍度"],
  ["voiceMs","DC 語音時間"], ["checkIns","網頁簽到"], ["feedCount","餵魚"],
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
  const [revision,setRevision] = useState(0), [sort,setSort] = useState({key:"score",direction:-1});
  useEffect(() => {
    let live = true;
    setBusy(true);
    setError("");
    request("engagement.state").then(result => { if (live) setData(result); })
      .catch(e => { if (live) { setError(e.message); if(e.status===401) onUnauthorized(); } })
      .finally(() => { if(live) setBusy(false); });
    return () => { live=false; };
  },[request,onUnauthorized,revision]);
  const rows = useMemo(() => [...(data?.rows || [])].sort((a,b) => {
    const x=a[sort.key], y=b[sort.key];
    if ((x==null)!==(y==null)) return x==null ? 1 : -1;
    const diff = sort.key==="name" ? collator.compare(x,y) : (x??0)-(y??0);
    return diff*sort.direction || collator.compare(a.username,b.username);
  }),[data,sort]);
  return <section className="admin-panel engagement-panel">
    <div className="section-title"><h2>成員活躍度</h2>
      <Button disabled={busy} onClick={() => setRevision(n=>n+1)}>重新整理</Button></div>
    <p>日均活躍度 ＝（語音小時數 ＋ 五項網頁活動次數）÷ 帳齡天數。註冊當天算一天，十連抽算十次。</p>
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
