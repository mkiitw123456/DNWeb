import {dailyBudget} from "../shared/traffic-budget.js";
import {useEffect, useState} from "react";
import "./traffic.css";

function size(n) {
  const unit = n>=1e9?3:n>=1e6?2:n>=1000?1:0;
  return (n/1000**unit).toLocaleString("zh-TW",{maximumFractionDigits:2})+" "+["B","KB","MB","GB"][unit];
}
const date = day => new Date(day*86400000).toISOString().slice(5,10).replace("-","/");
export default function Traffic({request}) {
  const [data,setData]=useState(null), [error,setError]=useState(""), [loading,setLoading]=useState(true);
  const [refresh,setRefresh]=useState(0), [days,setDays]=useState(1);
  useEffect(()=>{
    let live=true;
    setLoading(true);
    setError("");
    request("traffic.state").then(value=>{if(live)setData(value);})
      .catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});
    return ()=>{live=false;};
  },[request,refresh]);
  const byFeature=new Map(), daily=new Map();
  let total=0,count=0;
  for(const row of data?.rows??[]){
    if(row.day<=data.today-days) continue;
    const item=byFeature.get(row.feature)??{name:row.feature,bytes:0,count:0,transactions:0};
    item.bytes+=row.bytes;
    item.count+=row.requests;
    item.transactions+=row.transactions;
    byFeature.set(row.feature,item);
    daily.set(row.day,(daily.get(row.day)??0)+row.bytes);
    total+=row.bytes;
    count+=row.requests;
  }
  const rows=[...byFeature.values()].sort((a,b)=>b.bytes-a.bytes);
  const max=Math.max(1,...daily.values());
  return <section className="admin-panel usage-panel">
    <div className="section-title"><h2>流量分析</h2><button disabled={loading} onClick={()=>setRefresh(r=>r+1)}>{loading?"讀取中…":"更新數據"}</button></div>
    <div className="usage-options">{[1,7,30].map(n=><button key={n} aria-pressed={days===n} onClick={()=>setDays(n)}>{n===1?"今天":"近 "+n+" 天"}</button>)}
      {data&&<small>台灣時間 · {new Date(data.now).toLocaleString("zh-TW",{timeZone:"Asia/Taipei",hour12:false})}</small>}</div>
    {error&&<p role="alert">{error}</p>}
    {data&&<>
      <p>今日估算 {size(daily.get(data.today) || 0)} ／ {size(dailyBudget)} · 每月 5 GB 分 30 份 · 台灣時間 00:00 重新計算</p>
      <progress aria-label="今日預算用量" max={dailyBudget} value={daily.get(data.today)||0} />
      <div className="usage-stats">{[["資料庫回傳量",size(total)],["網站請求",count.toLocaleString()],["每次平均",size(total/(count||1))],["用量最高",rows[0]?.name??"—"]].map(([key,value])=><div key={key}><small>{key}</small><strong>{value}</strong></div>)}</div>
      {days>1&&daily.size>0&&<details open><summary>每日用量</summary><div className="usage-days">{[...daily].map(([day,value])=><div key={day}><span>{date(day)}</span><i style={{width:100*value/max+"%"}}/><span>{size(value)}</span></div>)}</div></details>}
      {rows.length?<div className="usage-list"><table><thead><tr>{["功能","回傳量","占比","請求次數","每次平均","資料庫交易次數"].map(v=><th key={v}>{v}</th>)}</tr></thead>
      <tbody>{rows.map(r=><tr key={r.name}><td>{r.name}</td><td>{size(r.bytes)}</td><td><progress value={r.bytes} max={total||1}/> {(100*r.bytes/(total||1)).toFixed(1)}%</td><td>{r.count.toLocaleString()}</td><td>{size(r.bytes/r.count)}</td><td>{r.transactions.toLocaleString()}</td></tr>)}</tbody></table></div>:<p>這段時間尚無紀錄，請稍後更新數據。</p>}
    </>}
    <p className="usage-note">從功能上線起計算，依台灣時間午夜分日，保留最近 30 天。僅估算網站 API 處理請求期間從 PostgreSQL 收到的資料，背景工作、連線建立、統計寫入與其他服務未完整計入。實際計費請以 Supabase 為準。</p>
  </section>;
}
