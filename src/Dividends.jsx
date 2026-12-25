import { useEffect, useState } from "react";
import { Coins, RefreshCw } from "lucide-react";
import { Button, Empty, Field, Heading, Modal, money } from "./ui.jsx";
import { taipeiDay, taipeiTime } from "../shared/scheduling.js";
import { splitGold } from "../shared/dividends.js";
import "./dividends.css";

function Breakdown({ sale, count }) {
  return <dl className="gold-split">
    <div><dt>實收金額</dt><dd>{money(sale.amount)}</dd></div>
    <div><dt>公會捐款 5%</dt><dd>{money(sale.donation)}</dd></div>
    <div><dt>每人可領</dt><dd>{money(sale.share)}</dd></div>
    <div><dt>零頭</dt><dd>{money(sale.remainder)}</dd></div>
    {count < 8 && <div><dt>空位保留（{8-count} 份）</dt><dd>{money((8-count)*sale.share)}</dd></div>}
  </dl>;
}

const states = {sent:"已送出 Discord 通知", sending:"通知傳送中", pending:"等待通知",
  failed:"通知失敗", unconfigured:"尚未設定出團 Webhook"};

export default function Dividends({data, request, mutate, ask, onUnauthorized}) {
  const [groups, setGroups] = useState(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [sold, setSold] = useState(false);
  const reload = () => setRefresh(n => n+1);
  useEffect(() => {
    let live = true;
    setError("");
    request("dividend.state", {}).then(result => {
      if (live) setGroups(result.groups);
    }).catch(e => {
      if (!live) return;
      if (e.status === 401) onUnauthorized();
      else setError(e.message);
    });
    return () => { live = false; };
  }, [refresh, request, onUnauthorized, data.me.id]);
  const split = splitGold(Number(draft?.amount));
  async function save(group, item, amount) {
    if (saving) return;
    setSaving(true);
    try {
      const ok = await mutate(amount ? "dividend.sell" : "dividend.retry",
        {id:group.id, itemId:item.id, amount}, amount ? "已登記售出" : "已重新嘗試通知");
      if (ok && amount) {
        setDraft(null);
        setSold(true);
      }
    } finally {
      setSaving(false);
      reload();
    }
  }
  async function receive(group, item, index) {
    const previous = item.received?.[index] || null;
    const name = group.members[index];
    const question = previous ? "將「"+name+"」改回未領取？" : "確認「"+name+"」已領取 "+money(item.sale.share)+" 金幣？";
    if (saving || !await ask(group.dungeonName+" · "+item.name+"／"+question+" 這筆紀錄會通知 TIP。")) return;
    setSaving(true);
    try {
      await mutate("dividend.receive", {id:group.id, itemId:item.id, index, received:!previous, previous},
        previous ? "已更正為未領取" : "已登記領取");
    } finally {
      setSaving(false);
      reload();
    }
  }
  const visible = groups?.map(g => ({...g, items:g.items.filter(i => !!i.sale === sold)}))
    .filter(g => g.items.length);
  return <section className="dividends">
    <Heading title="分紅區" description="實收金額先捐 5% 給公會，餘款固定分成 8 份，每人向下取到十位。"/>
    <div className="dividend-bar">
      <div className="tabs">
        {[false,true].map(value => <button key={String(value)} className={sold===value ? "active" : ""}
          onClick={() => setSold(value)}>{value ? "已售出" : "待售"}</button>)}
      </div>
      <Button onClick={reload} disabled={saving}><RefreshCw size={15}/> 更新</Button>
    </div>
    {error ? <p role="alert" className="error">{error}</p> : !groups ? <p>讀取中…</p>
      : !visible.length ? <Empty title={sold ? "尚無售出紀錄" : "目前沒有待售物品"}/>
      : visible.map(group => <article key={group.id} className="dividend-group">
        <header><h2>{group.dungeonName}</h2><span>{taipeiDay(group.startsAt)} · {taipeiTime(group.startsAt)}</span></header>
        {!sold && <div className="dividend-members">{group.members.map((name,i) => <span key={i}>{name}</span>)}</div>}
        {group.items.map(item => <div className="dividend-item" key={item.id}>
          <div className="dividend-bar">
            <strong><Coins size={18}/> {item.name}</strong>
            {!item.sale && data.me.admin && <Button primary disabled={saving}
              onClick={() => setDraft({group,item,amount:""})}>售出</Button>}
            {item.sale && <small>{taipeiDay(item.sale.soldAt)} {taipeiTime(item.sale.soldAt)} 售出</small>}
          </div>
          {item.sale && <>
            <Breakdown sale={item.sale} count={group.members.length}/>
            <strong>領取進度 · {item.received?.filter(Boolean).length || 0} / {group.members.length} 人</strong>
            <ul className="receipt-list">
              {group.members.map((name,i) => {
                const at = item.received?.[i];
                return <li key={i} className={at ? "received" : ""}>
                  <div><b>{name}</b><small>{at ? "✓ 已領取 · "+taipeiDay(at).slice(5)+" "+taipeiTime(at) : item.legacy ? "尚未登記" : "未領取"}</small></div>
                  {data.me.admin && <Button disabled={saving} aria-label={name+(at ? " 更正" : " 確認領取")}
                    onClick={() => receive(group,item,i)}>{at ? "更正" : "確認領取"}</Button>}
                </li>;
              })}
            </ul>
            <div className="dividend-bar">
              <small className={item.status === "sent" ? "sent" : ["failed","unconfigured"].includes(item.status) ? "error" : "muted"}>售出通知 · {states[item.status]}</small>
              {item.retry && <Button disabled={saving} onClick={() => save(group,item)}>重送通知</Button>}
            </div>
          </>}
        </div>)}
      </article>)}
    {draft && <Modal title={"售出 · " + draft.item.name} onClose={() => !saving && setDraft(null)}>
      <form onSubmit={e => {
        e.preventDefault();
        if (split) save(draft.group,draft.item,split.amount);
      }}>
        <Field label="實收金額（金幣）" type="number" min={1} max={1e12} step={1} required
          disabled={saving} value={draft.amount} onChange={e => setDraft({...draft,amount:e.target.value})}/>
        {split && <Breakdown sale={split} count={draft.group.members.length}/>}
        <p className="hint">{draft.group.dungeonName} · {draft.group.members.join("、")}</p>
        <p className="hint">確認後金額將鎖定，並在 Discord 出團頻道通知管理員與團員領款。</p>
        <div className="form-actions">
          <Button type="button" disabled={saving} onClick={() => setDraft(null)}>取消</Button>
          <Button primary disabled={saving || !split}>{saving ? "處理中…" : "確認售出並通知"}</Button>
        </div>
      </form>
    </Modal>}
  </section>;
}
