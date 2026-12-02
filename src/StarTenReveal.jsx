import { useEffect, useRef, useState } from "react";
import { StarCardBack } from "./StarCard.jsx";
import { playSound } from "./sounds.js";
import { constellationsByTier, constellationById, tierFromRate } from "../shared/constellation-catalog.js";
import "./ten-reels.css";

function decoy() {
  const pool = constellationsByTier.get(tierFromRate(Math.random()).id);
  return pool[Math.floor(Math.random() * pool.length)];
}

function Reel({ index, deck, card, instant, onOpen }) {
  const [open, setOpen] = useState(false);
  const upgraded = Boolean(card?.baseTier);
  const entry = card && constellationById.get(card.constellationId);
  const revealed = Boolean(card) && (open || instant);
  useEffect(() => {
    if (!card || instant) return;
    const timer = setTimeout(() => {
      setOpen(true);
      playSound(["legend","ancient"].includes(card.tier) ? "jackpot" : card.tier === "rare" ? "coin" : "cardPass");
      onOpen();
    }, index * 200 + (upgraded ? 5510 : 4770));
    return () => clearTimeout(timer);
  }, [card, instant, index, upgraded, onOpen]);
  return <section className={'sky-reel' + (card ? ' rolling' : ' waiting') + (revealed ? ' opened' : '')}
    style={{'--delay':index * .2+'s','--flip-at':(index*.2+(upgraded?4.74:4))+'s'}}>
    <div className="reel-window" aria-hidden="true"><div className="reel-strip">
      {deck.map((item,i)=><div className="reel-step" key={i}><StarCardBack entry={item}/></div>)}
      <div className="reel-step"><div className={'reel-winner'+(upgraded?' upgrades':'')}>
        {entry && <><StarCardBack entry={card.baseTier ? {...entry,tier:card.baseTier} : entry}/>
          {upgraded && <span className="upgraded-back"><StarCardBack entry={entry}/></span>}
          <img src={'/constellations/'+entry.id+'.webp'} alt=""/></>}
      </div></div>
    </div></div>
    <div className="reel-label"><b>{revealed ? card.constellationName : '✧'}</b>{revealed && <small>{card.tierName}</small>}</div>
  </section>;
}
export default function StarTenReveal({result,onDone}) {
  const dialog=useRef(null);
  const [decks]=useState(()=>Array.from({length:10},()=>Array.from({length:12},decoy)));
  const [skip,setSkip]=useState(false);
  const [opened,setOpened]=useState(0);
  const [onOpen]=useState(()=>()=>setOpened(n=>n+1));
  const [reduced]=useState(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
  const instant=skip||reduced;
  const cards=result?.cards;
  const count=instant && cards ? cards.length : opened;
  const done=Boolean(cards && count===cards.length);
  useEffect(()=>{const el=dialog.current;el.showModal();return ()=>el.close()},[]);
  return <dialog ref={dialog} className={'sky-ten'+(instant?' instant':'')} aria-label="星卡十連抽"
    onCancel={e=>{e.preventDefault();if(done)onDone();else setSkip(true)}}>
    <header><div><small>DDStar ／ 觀星台</small><h2>星卡十連抽</h2></div><output>{count} / 10</output></header>
    <div className="sky-reels">{decks.map((deck,i)=><Reel key={i} index={i} deck={deck} card={cards?.[i]} instant={instant} onOpen={onOpen}/>)}</div>
    <footer><span role="status">{done ? result.summary : ''}</span><button type="button" className="star-draw-action" disabled={skip && !cards} onClick={()=>done?onDone():setSkip(true)}>{done?'收下星光':skip?'抽取中…':'略過動畫'}</button></footer>
  </dialog>;
}
