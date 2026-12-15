import { facets, fragmentOrder, guideArt, shardCamera } from "./card-fragments.js";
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
      <linearGradient id={id+"glass"} x2=".65" y2="1">
        <stop stopColor="currentColor" stopOpacity=".36"/>
        <stop offset=".43" stopColor="#151c38" stopOpacity=".12"/>
        <stop offset="1" stopColor="#030719" stopOpacity=".79"/>
      </linearGradient>
      <linearGradient id={id+"edge"} x2="1" y2=".55">
        <stop stopColor="currentColor" stopOpacity=".55"/>
        <stop offset=".46" stopColor="#fff"/>
        <stop offset="1" stopColor="currentColor" stopOpacity=".68"/>
      </linearGradient>
      {open.size>0 && <image id={id+"art"} href={src} width="200" height="300" preserveAspectRatio="xMidYMid slice"/>}
      {pieces.map((p,i)=>open.has(i) && <clipPath key={i} id={id+"piece"+i}><polygon points={p.points}/></clipPath>)}
      <pattern id={id+"stars"} width="83" height="103" patternUnits="userSpaceOnUse">
        <path d="M7 18h1 M31 50h1 M55 6h1 M76 31h1 M12 95h1 M63 77h1" stroke="#daf5ff" strokeWidth="1.2" opacity=".65"/>
        <path d="M46 70l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="currentColor" opacity=".65"/>
      </pattern>
    </defs>
    <rect width="200" height="300" fill={`url(#${id}stars)`}/>
    <g fill="none" stroke="currentColor" strokeWidth=".55" opacity=".4">
      <circle cx="100" cy="150" r="94" strokeDasharray="1 4"/>
      <ellipse cx="100" cy="150" rx="80" ry="157" transform="rotate(28 100 150)"/>
      <ellipse cx="100" cy="150" rx="65" ry="128" transform="rotate(-38 100 150)"/>
    </g>
    {pieces.map(({points,x,y},i)=>{
      const lit=open.has(i);
      return <g key={i} transform={`translate(${x*.045} ${y*.045}) scale(.955)`}>
        {lit ? <g clipPath={`url(#${id}piece${i})`}>
          <use href={`#${id}art`} transform={shardCamera(entry,i)}/>
        </g> : <>
          <polygon points={points} fill={`url(#${id}glass)`}/>
          <g transform={`translate(${x} ${y})`} fill="none" stroke="currentColor">
            <path d="M0 -17 11 0 0 17 -11 0Z" opacity=".48" strokeWidth=".7"/>
            <path d="M0 -10 Q1 -1 7 0 Q1 1 0 10 Q-1 1 -7 0 Q-1 -1 0 -10Z" fill="currentColor" stroke="none"/>
          </g>
        </>}
        <polygon points={points} fill="none" stroke={`url(#${id}edge)`} strokeWidth={lit?1.6:.9} opacity={lit?1:.46}/>
      </g>;
    })}
    {entry.need===5 && <path d="M87 160 Q88 171 97 172 Q88 173 87 184 Q86 173 77 172 Q86 171 87 160" fill="#ebffff"/>}
  </svg>;
}

function VioletButterfly({zoom}) {
  const gradient = useId();
  return <span className="violet-orbit" aria-hidden="true"
    style={{width:`min(${72*zoom}vw, ${36*zoom}dvh, ${300*zoom}px, 100% - 58px)`,
      height:`min(${108*zoom}vw, ${54*zoom}dvh, ${450*zoom}px, 100% - 58px)`}}>
    <span className="violet-flight">
      <svg viewBox="-24 -22 48 44" fill={`url(#${gradient})`}>
        <defs><linearGradient id={gradient} x1="0" y1="0" x2="1" y2=".6">
          <stop stopColor="#fffaff"/><stop offset=".48" stopColor="#d99aff"/><stop offset="1" stopColor="#7c36dc"/>
        </linearGradient></defs>
        {[1,-1].map(side=><g key={side} transform={`scale(${side} 1)`}>
          <g className="violet-wing" stroke="#fbeaff" strokeWidth=".8" strokeLinejoin="round">
            <path d="M0 2Q3-13 20-17Q23-5 12 1C21 4 12 11 14 17Q4 14 0 2Z"/>
            <path d="M1 2L12 1M1 2Q8-7 17-13M1 2L11 12" fill="none" opacity=".75"/>
            <circle cx="17" cy="-8" r="1.2" fill="white"/>
            <circle cx="10" cy="6" r="1.5" fill="#4a158c"/>
          </g>
        </g>)}
        <path d="M0 7V-4M-5-10Q0-8 0-3Q0-8 5-10" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round"/>
      </svg>
    </span>
  </span>;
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
      {entry.id === "giyu" && entry.lit && entry.fragments >= entry.need && <VioletButterfly zoom={zoom} />}
    </div>
    <div className="star-zoom"><button type="button" aria-label="縮小" disabled={zoom <= .65} onClick={() => adjustZoom(-.15)}>−</button>
      <output>{Math.round(zoom * 100)}%</output>
      <button type="button" aria-label="放大" disabled={zoom >= 2} onClick={() => adjustZoom(.15)}>＋</button></div>
    <p>{entry.lit ? "拖曳旋轉，點一下翻面" : `碎片 ${entry.fragments} / ${entry.need}，集滿這張星卡即可旋轉`} · 滾輪縮放</p>
  </Modal>;
}
