import {useState} from "react";
import {Button, Field} from "./ui.jsx";

function Review({user, request, mutate, ask}) {
  const [query,setQuery] = useState(user.discordName || user.nickname || user.username);
  const [matches,setMatches] = useState(null);
  const [selected,setSelected] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function search(e) {
    e.preventDefault(); setBusy(true); setError(""); setSelected(""); setMatches(null);
    try { setMatches((await request("discord.members",{query})).members); }
    catch(e) { setError(e.message); } finally { setBusy(false); }
  }
  async function review(decision) {
    const member = matches?.find(m=>m.id===selected);
    const prompt = decision === "reject" ? "拒絕這筆申請" : member ? "核准並綁定 @"+member.username : user.discordId ? "核准並沿用現有 Discord 綁定" : "核准為可管理自己的角色並查看排班的帳號";
    if (!await ask(`${user.username}：${prompt}？`)) return;
    setBusy(true);
    try { await mutate("account.review",{id:user.id,decision,discordId:selected},"審核結果已儲存"); }
    finally { setBusy(false); }
  }
  return <article className="admin-panel">
    <h3>{user.username}</h3><p>申請填寫的 Discord 名稱：{user.discordName || "舊帳號未填寫"}</p>
    {user.discordId && <p>原綁定 Discord ID：{user.discordId}</p>}
    <form onSubmit={search}><Field label="查找要綁定的 Discord 成員" value={query} disabled={busy}
      onChange={e=>{setQuery(e.target.value);setMatches(null);setSelected("");}} maxLength={80} required/>
      <Button disabled={busy}>搜尋 Discord</Button></form>
    {error && <p role="alert">{error}</p>}
    {matches && <label>選擇已確認身分的成員<select value={selected} disabled={busy} onChange={e=>setSelected(e.target.value)}>
      <option value="">{matches.length ? (user.discordId ? "沿用原綁定" : "暫不綁定") : "找不到相符成員"}</option>
      {matches.map(m=><option key={m.id} value={m.id}>{m.displayName}（@{m.username}）</option>)}
    </select></label>}
    <div className="form-actions"><Button disabled={busy} onClick={()=>review("reject")}>拒絕</Button>
      <Button primary disabled={busy} onClick={()=>review("approve")}>{selected ? "核准並綁定" : user.discordId ? "核准（沿用綁定）" : "核准（角色資訊與排班）"}</Button></div>
  </article>;
}
export default function AccountReviews({pending,error,...props}) {
  const ordered = [...pending].sort((a,b)=>(a.requestedAt || 0)-(b.requestedAt || 0));
  return <section><h2>待審核帳號</h2>{error && <p role="status">待審核清單更新失敗，將自動重試。{error}</p>}{ordered.length ? ordered.map(user=><Review key={user.id} user={user} {...props}/>) : <p>目前沒有待審核申請。</p>}</section>;
}
