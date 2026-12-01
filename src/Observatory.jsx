import { useEffect, useRef, useState } from "react";
import NightSky from "./NightSky.jsx";

const tau = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ring = (x,y,z,r,n) => Array.from({length:n},(_,i)=>[x+r*Math.cos(i*tau/n),y,z+r*Math.sin(i*tau/n)]);

function buildSummit() {
  const faces = [];
  function band(a,b,colors) {
    a.forEach((p,i)=>{
      const j=(i+1)%a.length;
      faces.push({points:[p,a[j],b[j],b[i]],color:colors[i%colors.length]});
    });
  }
  const ground=ring(0,0,0,4.5,12);
  ground.forEach((p,i)=>{p[0]*=1+.08*Math.sin(i*6.1);p[2]*=.75;});
  band(ground,ground.map(([x,,z],i)=>[x*.65,-1.5-.7*Math.sin(i*8),z*.65]),["#283249","#303749","#3c4153"]);
  faces.push({points:ground,color:"#525766"});
  const base=ring(-.7,0,0,1.25,12),roof=ring(-.7,1.25,0,1.25,12);
  band(base,roof,["#626879","#5c6475","#74798a","#52596f"]);
  base.forEach((a,i)=>{
    const b=base[(i+1)%base.length];
    const at=(t,y)=>[(a[0]*(1-t)+b[0]*t+.7)*1.012-.7,y,(a[2]*(1-t)+b[2]*t)*1.012];
    if(i%3!==0)faces.push({points:[at(.22,.48),at(.78,.48),at(.78,.92),at(.22,.92)],color:"#ffd593"});
  });
  let prev=roof;
  for(let n=1;n<=4;n++){
    const angle=n*Math.PI/8;
    const next=ring(-.7,1.25+1.12*Math.sin(angle),0,1.25*Math.cos(angle),12);
    band(prev,next,["#66879a","#7893a3","#415f76","#526f87","#879aa8","#4b687d"]);
    prev=next;
  }
  // A tilted telescope tube, circular lens and three splayed tripod legs.
  const tube=(d,r)=>Array.from({length:8},(_,i)=>{
    const a=i*tau/8;
    return [1.8+.83*d-.55*r*Math.cos(a),1.08+.55*d+.83*r*Math.cos(a),.55+r*Math.sin(a)];
  });
  band(tube(-.55,.16),tube(.68,.21),["#e7c18e","#b79b76","#847563"]);
  faces.push({points:tube(.69,.21),color:"#80cded"});
  for(let i=0;i<3;i++){
    const a=i*tau/3;
    band(ring(1.8,1.05,.55,.06,4),ring(1.8+.48*Math.cos(a),.01,.55+.48*Math.sin(a),.08,4),["#9d826a","#746659"]);
  }
  for(let i=0;i<11;i++){
    const x=3.3*Math.cos(i*.52),z=2.5*Math.sin(i*.52);
    if(x>1 && z>0) continue;
    const h=.55+(i%3)*.15;
    band(ring(x,0,z,.28,5),ring(x,h,z,0,5),["#263e49","#345353","#446364"]);
  }
  return faces;
}
const summit=buildSummit();
export default function Observatory(props) {
  const [flat,setFlat]=useState(()=>navigator.hardwareConcurrency>0 && navigator.hardwareConcurrency<=2);
  const canvas=useRef(null), orbit=useRef({yaw:.4,pitch:.26});
  const data=useRef(props), arrival=useRef(null), redraw=useRef(null);
  useEffect(()=>{
    if(props.count>data.current.count && props.playing) arrival.current=performance.now();
    data.current=props; redraw.current?.();
  },[props.count,props.playing,props.constellations]);
  useEffect(()=>{
    if(flat)return;
    const node=canvas.current,ctx=node.getContext("2d");
    if(!ctx){setFlat(true);return;}
    let visible=false,frame=0,last=0,time=0,drag=null;
    const paint=()=>{
      const w=node.width,h=node.height;
      if(!w||!h)return;
      const {yaw,pitch}=orbit.current,c=Math.cos(yaw),s=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
      const sky=ctx.createLinearGradient(0,0,0,h);
      sky.addColorStop(0,"#0b142e");sky.addColorStop(.53,"#303754");sky.addColorStop(1,"#be8774");
      ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
      const screenX=a=>w*(.5+Math.atan2(Math.sin(a-yaw),Math.cos(a-yaw))/2.1);
      const dot=(x,y,r,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();};
      for(let i=0;i<190;i++)dot(screenX(i*2.39996),h*(.025+((i*43)%97)/174+(pitch-.26)*.24),.7*h/220+.3,"rgba(225,230,255,"+(.55+.27*Math.sin(time+i))+")");
      const groups=data.current.constellations||[];
      groups.forEach((entry,i)=>{
        const x=screenX((i%12)*tau/12),y=h*(.07+Math.floor(i/12)*.19+(pitch-.26)*.24);
        if(x<-.1*w||x>w || !entry.starMap?.length)return;
        const pts=entry.starMap.map(([a,b])=>[x+a*w*.1,y+b*h*.14]);
        ctx.globalAlpha=entry.lit ? .85 : .23;ctx.strokeStyle=entry.lit?entry.color:"#9cabd7";
        ctx.beginPath();pts.forEach(([px,py],j)=>j?ctx.lineTo(px,py):ctx.moveTo(px,py));ctx.stroke();
        pts.forEach(([px,py])=>dot(px,py,entry.lit?2:1,entry.lit?"#fff2ce":"#bdc9e0"));ctx.globalAlpha=1;
      });
      const since=arrival.current===null?1:clamp((performance.now()-arrival.current)/1200,0,1);
      for(let i=0;i<Math.min(24,data.current.count);i++){
        const x=screenX(-.45+((i*7)%24)*.073),y=h*(.12+(i*7%11)/43+(i===data.current.count-1?(1-since)**2*.58:0));
        dot(x,y,2.3,"#ffe3a5");
      }
      const meteor=time%16;
      if(meteor<.9){const x=w*(.8-meteor*.48),y=h*(.04+meteor*.25);ctx.strokeStyle="rgba(227,240,255,"+Math.sin(meteor/.9*Math.PI)+")";ctx.beginPath();ctx.moveTo(x+w*.06,y-h*.03);ctx.lineTo(x,y);ctx.stroke();}
      for(let layer=0;layer<3;layer++){
        ctx.fillStyle=["#43445e","#34394f","#262f43"][layer];ctx.beginPath();ctx.moveTo(0,h);
        const step=w/28,shift=yaw*(9+layer*3);
        for(let i=-1;i<31;i++){
          const k=i+Math.floor(shift);
          ctx.lineTo((i-shift%1)*step,h*(.46+.09*layer+.07*Math.sin(k*.7+layer)+.035*Math.cos(k*1.9)));
        }
        ctx.lineTo(w,h);ctx.fill();
      }
      const scale=Math.min(w/9.6,h/4.5);
      const visibleFaces=summit.map(face=>{
        let depth=0;
        const pts=face.points.map(([x,y,z])=>{
          const forward=x*s+z*c, d=forward*cp+y*sp;
          depth+=d;
          const k=scale*12/(12-d);
          return [w*.5+(x*c-z*s)*k,h*.71+(forward*sp-y*cp)*k];
        });
        return {pts,color:face.color,depth:depth/pts.length};
      }).sort((a,b)=>a.depth-b.depth);
      visibleFaces.forEach(({pts,color})=>{
        ctx.fillStyle=color;ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();
      });
    };
    const loop=now=>{
      if(now-last>=1000/24){time+=Math.min(.1,(now-last)/1000);last=now;paint();}
      frame=requestAnimationFrame(loop);
    };
    const sync=()=>{
      cancelAnimationFrame(frame);
      if(!visible||document.hidden)return;
      paint(); last=performance.now();
      if(data.current.playing)frame=requestAnimationFrame(loop);
    };
    redraw.current=sync;
    const resize=new ResizeObserver(()=>{
      const ratio=Math.min(1.5,window.devicePixelRatio||1,960/Math.max(node.clientWidth,1));
      node.width=Math.max(1,Math.round(node.clientWidth*ratio));node.height=Math.max(1,Math.round(node.clientHeight*ratio));sync();
    });resize.observe(node);
    const observer=new IntersectionObserver(([e])=>{visible=e.isIntersecting;sync();});observer.observe(node);
    const move=(dx,dy)=>{orbit.current.yaw+=dx;orbit.current.pitch=clamp(orbit.current.pitch+dy,.08,.59);paint();};
    const down=e=>{if(!e.isPrimary||e.button!==0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};node.setPointerCapture(e.pointerId);};
    const motion=e=>{if(!drag||drag.id!==e.pointerId)return;move((drag.x-e.clientX)*.009,(e.clientY-drag.y)*.004);drag.x=e.clientX;drag.y=e.clientY;};
    const up=()=>{drag=null;};
    const keys=e=>{const dirs={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowDown:[0,.05],ArrowUp:[0,-.05]};if(dirs[e.key]){e.preventDefault();move(...dirs[e.key]);}};
    const events={pointerdown:down,pointermove:motion,lostpointercapture:up,keydown:keys};
    for(const [key,fn] of Object.entries(events))node.addEventListener(key,fn);
    document.addEventListener("visibilitychange",sync);
    return ()=>{cancelAnimationFrame(frame);redraw.current=null;resize.disconnect();observer.disconnect();document.removeEventListener("visibilitychange",sync);for(const [key,fn] of Object.entries(events))node.removeEventListener(key,fn);};
  },[flat]);
  return <>{flat?<NightSky {...props}/>:<canvas ref={canvas} className="summit-view" role="img" tabIndex={0} aria-label="立體山頂觀星台，拖曳或使用方向鍵環視"/>}
    <button type="button" className="summit-switch" onClick={()=>setFlat(v=>!v)}>{flat?"切換立體":"切換平面"}</button></>;
}
