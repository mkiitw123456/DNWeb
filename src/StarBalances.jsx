import { useEffect, useRef, useState } from "react";
import { Button, Field } from "./ui.jsx";

function BalanceEditor({ memberId, request, onSaved }) {
  const [total,setTotal] = useState(null);
  const [value,setValue] = useState("");
  const [reason,setReason] = useState("");
  const [attempt,setAttempt] = useState(0);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const receipt = useRef(null);
  const lock = useRef(false);
  const edits = useRef(0);

  useEffect(() => {
    let live = true;
    request("activity.balance.state",{memberId}).then(({total}) => {
      if (live) {
        setTotal(total);
        setValue(previous => previous || String(total));
      }
    }).catch(e => { if (live) setMessage(e.message); });
    return () => { live = false; };
  },[memberId,request,attempt]);

  async function save(e) {
    e.preventDefault();
    if (lock.current || total === null) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    const submittedRevision = edits.current;
    const payload = {memberId,targetTotal:Number(value),expectedTotal:total,reason:reason.trim()};
    const key = JSON.stringify(payload);
    if (receipt.current?.key !== key) receipt.current = {key,id:crypto.randomUUID()};
    try {
      const result = await request("activity.adjust",{...payload,submissionId:receipt.current.id});
      setTotal(result.after);
      if (edits.current === submittedRevision) setReason("");
      setMessage(`已儲存：${result.before} → ${result.after} 顆星星`);
      receipt.current = null;
      onSaved(memberId);
    } catch (e) {
      setMessage(e.message);
      if (e.status === 409) {
        receipt.current = null;
        setTotal(null);
        setAttempt(n=>n+1);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return <form className="adjustment-form" onSubmit={save}>
    <p>目前累積星星：{total ?? "讀取中…"}</p>
    {total === null && message && <Button type="button" onClick={()=>setAttempt(n=>n+1)}>重新讀取</Button>}
    <Field label="新的星星總數" type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1" required value={value} onChange={e=>{edits.current++;setValue(e.target.value);}}/>
    <Field label="調整原因" required maxLength={300} value={reason} onChange={e=>{edits.current++;setReason(e.target.value);}}/>
    <p className="muted">這裡只調整可使用的星星餘額。每週排行榜依活動實得積分計算。</p>
    <Button primary disabled={busy || total === null || !value || !reason.trim() || Number(value) === total}>{busy ? "正在儲存…" : "儲存星星數量"}</Button>
    {message && <p role="status">{message}</p>}
  </form>;
}

export default function StarBalances({users,request,selfId,onSelfChange}) {
  const [memberId,setMemberId] = useState("");
  return <section className="admin-panel"><h2>星星管理</h2>
    <Field label="成員帳號"><select value={memberId} onChange={e=>setMemberId(e.target.value)}>
      <option value="">選擇成員</option>
      {users.map(u=><option key={u.id} value={u.id}>{u.nickname ? `${u.nickname}（${u.username}）` : u.username}</option>)}
    </select></Field>
    {users.some(u=>u.id===memberId) && <BalanceEditor key={memberId} memberId={memberId} request={request}
      onSaved={id=>{if(id===selfId) onSelfChange().catch(()=>{});}}/>}
  </section>;
}
