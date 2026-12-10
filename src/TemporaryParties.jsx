import {useEffect,useState} from "react";
import {apiRequest} from "./api.js";
import {Button,Heading,Field} from "./ui.jsx";
import {CharacterPicker} from "./Raids.jsx";

export default function TemporaryParties({data}) {
  const [teams,setTeams]=useState([]),[draft,setDraft]=useState(null),[picker,setPicker]=useState(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[guildOwners,setOwners]=useState(new Set());
  useEffect(()=>{
    let live=true;
    apiRequest("temporaryParty.state").then(r=>live && setTeams(r.teams)).catch(e=>live && setError(e.message));
    apiRequest("raid.guildMembers.state").then(r=>live && setOwners(new Set(r.owners))).catch(()=>{});
    return ()=>{live=false;};
  },[]);
  async function submit(type,p) {
    setBusy(true);setError("");
    try {
      const r=await apiRequest(type,p);
      setTeams(r.teams);
      if(type==="temporaryParty.create") setDraft(null);
    } catch(e){setError(e.message);}
    finally {setBusy(false);}
  }
  const roster=data.roster || [];
  return <>
    <Heading title="臨時組隊" description="排好坦和隊員後，團員可到專屬 Discord 文字頻道約時間。" />
    {error && <p role="alert" className="error">{error}</p>}
    {draft ? <section className="raid-card">
      <Field label="副本"><select value={draft.dungeonId} disabled={busy} onChange={e=>setDraft({...draft,dungeonId:e.target.value})}>
        {data.dungeons.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
      </select></Field>
      <ol className="raid-slots">{draft.slots.map((id,i)=><li key={i}>
        <Button disabled={busy} onClick={()=>setPicker(i)}>{i===0?"帶隊坦":"隊員 "+i} · {roster.find(c=>c.id===id)?.name || "選擇角色"}</Button>
        {id && <Button disabled={busy} onClick={()=>setDraft({...draft,slots:draft.slots.map((v,j)=>j===i?null:v)})}>移除</Button>}
      </li>)}</ol>
      <div className="form-actions"><Button disabled={busy} onClick={()=>setDraft(null)}>取消</Button>
        <Button primary disabled={busy || !draft.dungeonId || !draft.slots[0] || !draft.slots.slice(1).some(Boolean)}
          onClick={()=>submit("temporaryParty.create",{id:draft.id,dungeonId:draft.dungeonId,characters:draft.slots.filter(Boolean)})}>{busy?"建立中…":"建立小隊與頻道"}</Button></div>
    </section> : <Button primary disabled={!data.dungeons.length} onClick={()=>{setError("");setDraft({id:crypto.randomUUID(),dungeonId:data.dungeons[0].id,slots:Array(8).fill(null)});}}>建立小隊</Button>}
    <div className="raid-cards">{teams.map(t=><article className="raid-card" key={t.id}><h2>{t.title}</h2>
      <p>帶隊坦 · {t.members[0]}</p><p>隊員 · {t.members.slice(1).join("、")}</p>
      {t.url && <a href={t.url} target="_blank" rel="noreferrer">開啟 Discord 頻道</a>}
      {t.status!=="ready" && <><p role="status">{t.error || "正在建立小隊"}</p><Button disabled={busy} onClick={()=>submit("temporaryParty.retry",{id:t.id})}>重試建立</Button></>}
    </article>)}</div>
    {draft && picker!==null && <CharacterPicker unscheduled data={data} guildOwners={guildOwners} available={roster}
      availability={()=>({remaining:1})} slots={draft.slots} index={picker} onClose={()=>setPicker(null)}
      onPick={id=>{setDraft({...draft,slots:draft.slots.map((v,i)=>i===picker?id:v)});setPicker(null);}}/>}
  </>;
}
