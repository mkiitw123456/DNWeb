import { facets, fragmentOrder, guideArt } from "./card-fragments.js";
import { useId, useEffect, useRef, useState } from "react";
import { Modal } from "./ui.jsx";

export function StarCardBack({ entry }) {
  const points = entry.starMap.map(([x, y]) => [x * 100, y * 100]);
  return <span className={`star-card-back back-${entry.tier}`} aria-hidden="true">
    <svg viewBox="0 0 100 100" fill="currentColor">
      <polyline points={points.map(p => p.join(",")).join(" ")} fill="none" stroke="currentColor" strokeWidth="1.3" />
      {points.map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r="2.8" />)}
    </svg>
  </span>;
}

export function StarCardFront({entry, memberId, thumbnail=false}) {
  const id=useId().replace(/:/g,"");
  const src=guideArt(entry);
  if(entry.lit) return <img className="constellation-art" draggable="false" src={src} alt="" loading={thumbnail?"lazy":"eager"}/>;
  const pieces=facets[entry.need] || [];
  const open=new Set(fragmentOrder(memberId,entry.id,entry.need).slice(0,entry.fragments));
  return <svg className="constellation-art star-fragments" viewBox="0 0 200 300" aria-hidden="true"
    style={{"--star-ink":entry.color}}>
    <defs>
      <clipPath id={id}>
        {pieces.map((p,i)=>open.has(i) && <polygon key={i} points={p.points}/>)}
      </clipPath>
    </defs>
    {open.size>0 && <image href={src} width="200" height="300" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id})`}/>}
    {pieces.map(({points,x,y},i)=>!open.has(i) && <g key={i}>
      <polygon points={points} fill="currentColor" fillOpacity={.025+(i%3)*.035} stroke="currentColor" strokeOpacity=".44" strokeWidth="1.3"/>
      <path transform={`translate(${x} ${y})`} fill="currentColor" opacity=".65" d="M0 -8 Q1 -1 6 0 Q1 1 0 8 Q-1 1 -6 0 Q-1 -1 0 -8Z"/>
    </g>)}
    <rect x="3" y="3" width="194" height="294" rx="9" fill="none" stroke="currentColor" strokeOpacity=".65" strokeWidth="1.4"/>
  </svg>;
}

export function StarCardViewer({ entry, memberId, onClose }) {
  const [angle, setAngle] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const start = useRef(null);
  const moved = useRef(false);
  const stage = useRef(null);
  const [zoom, setZoom] = useState(1);
  const adjustZoom = delta => setZoom(value => Math.min(2, Math.max(.65, value + delta)));
  useEffect(() => {
    const element = stage.current;
    const wheel = event => {
      event.preventDefault();
      adjustZoom(-Math.sign(event.deltaY) * .1);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, []);
  function release() {
    start.current = null;
    setDragging(false);
  }
  function flip() {
    setAngle(a => ({ x: 0, y: (Math.round(a.y / 180) + 1) * 180 }));
  }
  return <Modal title={entry.name} className="star-viewer" onClose={onClose}>
    <div className="star-viewer-stage" ref={stage}>
      <button type="button" disabled={!entry.lit} style={{ transform: `scale(${zoom})` }} className="star-viewer-grip" aria-label={`查看${entry.name}星卡`}
        onPointerDown={e => {
          if (!entry.lit || !e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = { left: e.clientX, top: e.clientY, ...angle };
          moved.current = false;
        }}
        onPointerMove={e => {
          if (!start.current || !e.isPrimary) return;
          const dx = e.clientX - start.current.left, dy = e.clientY - start.current.top;
          if (!moved.current && Math.hypot(dx, dy) < 5) return;
          moved.current = true;
          setDragging(true);
          setAngle({ y: start.current.y + dx * .95, x: Math.max(-55, Math.min(55, start.current.x - dy * .5)) });
        }}
        onLostPointerCapture={release}
        onClick={e => { if (e.detail === 0 || !moved.current) flip(); }}
      >
        <span className={`star-viewer-card${dragging ? " dragging" : ""}`}
          style={{transform:`rotateX(${angle.x}deg) rotateY(${angle.y}deg)`}}>
          <StarCardFront entry={entry} memberId={memberId} />
          {entry.lit && <StarCardBack entry={entry} />}
        </span>
      </button>
    </div>
    <div className="star-zoom"><button type="button" aria-label="縮小" disabled={zoom <= .65} onClick={() => adjustZoom(-.15)}>−</button>
      <output>{Math.round(zoom * 100)}%</output>
      <button type="button" aria-label="放大" disabled={zoom >= 2} onClick={() => adjustZoom(.15)}>＋</button></div>
    <p>{entry.lit ? "拖曳旋轉，點一下翻面" : `碎片 ${entry.fragments} / ${entry.need}，集滿這張星卡即可旋轉`} · 滾輪縮放</p>
  </Modal>;
}
