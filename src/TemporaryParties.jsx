import {useEffect,useRef,useState} from "react";
import {apiRequest} from "./api.js";
import {Button,Heading,Field} from "./ui.jsx";
import "./temporary-parties.css";
import {CharacterPicker} from "./Raids.jsx";

export default function TemporaryParties({data,ask}) {
  const storageKey="ddstar.temporaryPartyDraft."+data.me.id;
  const [teams,setTeams]=useState([]),[picker,setPicker]=useState(null);
  const [drafts,updateDrafts]=useState(()=>{
    try {
      const saved=JSON.parse(localStorage.getItem(storageKey));
      return (Array.isArray(saved)?saved:[saved]).filter(d=>d?.id && Array.isArray(d.slots) && d.slots.length===8);
    } catch {return [];}
  });
  const currentDrafts=useRef(drafts);
  function changeDrafts(change) {
    const next=change(currentDrafts.current);
    currentDrafts.current=next;
    updateDrafts(next);
    try {
      if(next.length) localStorage.setItem(storageKey,JSON.stringify(next));
      else localStorage.removeItem(storageKey);
    } catch {setError("瀏覽器無法保存草稿，關閉頁面前請先完成建立。");}
  }
  function setDraft(next) {
    changeDrafts(list=>list.map(d=>d.id===next.id?next:d));
  }
  function removeDraft(id) {
    changeDrafts(list=>list.filter(d=>d.id!==id));
  }
  const pending=useRef(new Set());
  const [busyIds,setBusyIds]=useState(new Set()),[error,setError]=useState(""),[guildOwners,setOwners]=useState(new Set());
  useEffect(()=>{
    let live=true;
    apiRequest("temporaryParty.state").then(r=>live && setTeams(r.teams)).catch(e=>live && setError(e.message));
    apiRequest("raid.guildMembers.state").then(r=>live && setOwners(new Set(r.owners))).catch(()=>{});
    return ()=>{live=false;};
  },[]);
  async function submit(type,p) {
    if (pending.current.has(p.id)) return;
    pending.current.add(p.id); setBusyIds(new Set(pending.current));setError("");
    try {
      const r=await apiRequest(type,p);
      const changed=r.teams.find(t=>t.id===p.id);
      setTeams(list=>changed ? [changed,...list.filter(t=>t.id!==p.id)] : list.filter(t=>t.id!==p.id));
      if(type==="temporaryParty.create" && changed) removeDraft(p.id);
    } catch(e){
      setError(e.message);
      if (e.status===409) {
        try {setTeams((await apiRequest("temporaryParty.state")).teams);} catch {}
      }
    }
    finally {pending.current.delete(p.id);setBusyIds(new Set(pending.current));}
  }
  const pickedDraft=drafts.find(d=>d.id===picker?.draftId);
  const roster=[...(data.roster || []),...(data.raidGuests || []).map(g=>({...g,guest:true,ownerId:g.id}))];
  const characters=new Map(roster.map(c=>[c.id,c]));
  const discordByOwner=new Map((data.users || []).map(u=>[u.id,u.discordId]));
  const reservations=new Map();
  function reserve(id,owner,discord,teamId,label) {
    const keys=["character:"+id];
    if (owner) keys.push("owner:"+owner);
    if (discord) keys.push("discord:"+discord);
    for (const key of keys) {
      if (!reservations.has(key)) reservations.set(key,new Map());
      reservations.get(key).set(teamId,label);
    }
  }
  for (const t of teams) t.characterIds?.forEach((id,i)=>
    reserve(id,t.ownerIds?.[i] || characters.get(id)?.ownerId,t.discordIds?.[i],t.id,t.roleName || t.title));
  drafts.forEach((d,n)=>d.slots.filter(Boolean).forEach(id=>{
    const owner=characters.get(id)?.ownerId;
    reserve(id,owner,discordByOwner.get(owner),d.id,(d.roleName || "").trim() || "小隊草稿 "+(n+1));
  }));
  function conflictReason(id,draftId) {
    const owner=characters.get(id)?.ownerId;
    for (const key of ["character:"+id,"owner:"+owner,"discord:"+discordByOwner.get(owner)]) {
      for (const [team,label] of reservations.get(key) || []) {
        if (team!==draftId) return "已排在「"+label+"」";
      }
    }
    return "";
  }
  function openEditor() {
    const id=crypto.randomUUID();
    setError("");
    changeDrafts(list=>[...list,{id,roleName:"",dungeonId:data.dungeons[0]?.id || "",slots:Array(8).fill(null)}]);
    requestAnimationFrame(()=>document.getElementById("party-draft-"+id)?.querySelector("input")?.focus());
  }
  function jobIcon(professionId) {
    const job=data.professions?.find(p=>p.id===professionId);
    return job?.icon ? <img className="raid-job-icon" width="24" height="24" style={{verticalAlign:"middle"}} src={job.icon} alt={job.name} title={job.name}/> : null;
  }
  return <div className="temporary-parties">
    <Heading onAdd={openEditor} addLabel="新增小隊草稿" title="臨時組隊" description="排好坦和隊員後，團員可到專屬 Discord 文字頻道約時間。" />
    {error && <p role="alert" className="error">{error}</p>}
    <div className="party-drafts">{drafts.map((draft,n)=>{
      const busy=busyIds.has(draft.id);
      const conflicts=draft.slots.map(id=>id && conflictReason(id,draft.id));
      return <section key={draft.id} id={"party-draft-"+draft.id} className="raid-card temporary-editor">
      <h2>{draft.roleName || "小隊草稿 "+(n+1)}</h2>
      <Field label="Discord 身分組名稱" maxLength={100} placeholder="例如：海龍拓荒一車" value={draft.roleName || ""} disabled={busy} onChange={e=>setDraft({...draft,roleName:e.target.value})}/>
      <Field label="副本"><select value={draft.dungeonId} disabled={busy} onChange={e=>setDraft({...draft,dungeonId:e.target.value})}>
        {data.dungeons.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
      </select></Field>
      <ol className="raid-slots">{draft.slots.map((id,i)=><li key={i}>
        <Button disabled={busy} onClick={()=>setPicker({draftId:draft.id,index:i})}>{i===0?"帶隊坦":"隊員 "+i} · {jobIcon(roster.find(c=>c.id===id)?.professionId)} {roster.find(c=>c.id===id)?.name || "選擇角色"}</Button>
        {conflicts[i] && <small role="status">{conflicts[i]}</small>}
        {id && <Button disabled={busy} onClick={()=>setDraft({...draft,slots:draft.slots.map((v,j)=>j===i?null:v)})}>移除</Button>}
      </li>)}</ol>
      <div className="form-actions"><Button disabled={busy} onClick={async()=>{if(await ask("確定捨棄這份組隊草稿？")) removeDraft(draft.id);}}>捨棄草稿</Button>
        <Button primary disabled={busy || conflicts.some(Boolean) || !draft.roleName?.trim() || !draft.dungeonId || !draft.slots[0] || !draft.slots.slice(1).some(Boolean)}
          onClick={()=>submit("temporaryParty.create",{id:draft.id,roleName:draft.roleName.trim(),dungeonId:draft.dungeonId,characters:draft.slots.filter(Boolean)})}>{busy?"建立中…":"建立小隊與頻道"}</Button></div>
    </section>;})}</div>
    <div className="raid-cards">{teams.map(t=><article className="raid-card" key={t.id}><h2>{t.title}</h2><p>身分組 · {t.roleName}</p>
      <ul>{t.members.map((name,i)=><li key={i}>{i===0?"帶隊坦":"隊員"} · {jobIcon(t.professions?.[i] || roster.find(c=>c.id===t.characterIds?.[i])?.professionId)} {name}{t.guests?.[i] && <small> · 臨時人員（無 Discord 身分組）</small>}</li>)}</ul>
      {t.url && <a href={t.url} target="_blank" rel="noreferrer">開啟 Discord 頻道</a>}
      {t.status==="deleting" && <p role="status">{t.error || "正在刪除小隊"}</p>}
      <Button disabled={busyIds.has(t.id)} onClick={async()=>{if(await ask("刪除「"+(t.roleName || t.title)+"」？小隊專屬的 Discord 身分組、頻道與頻道內訊息都會一併刪除。",{yes:"刪除",no:"取消"})) await submit("temporaryParty.delete",{id:t.id});}}>{t.status==="deleting"?"重試刪除":"刪除小隊"}</Button>
      {t.status!=="ready" && t.status!=="deleting" && <><p role="status">{t.error || "正在建立小隊"}</p><Button disabled={busyIds.has(t.id)} onClick={()=>submit("temporaryParty.retry",{id:t.id})}>重試建立</Button></>}
    </article>)}</div>
    {pickedDraft && picker && <CharacterPicker unscheduled data={{...data,roster}} guildOwners={guildOwners} available={roster}
      availability={c=>{const reservedBy=conflictReason(c.id,pickedDraft.id);return {remaining:reservedBy?0:1,reservedBy};}} slots={pickedDraft.slots} index={picker.index} onClose={()=>setPicker(null)}
      onPick={id=>{setDraft({...pickedDraft,slots:pickedDraft.slots.map((v,i)=>i===picker.index?id:v)});setPicker(null);}}/>}
  </div>;
}
