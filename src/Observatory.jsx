import { frameGate, rendered } from "./frameRate.js";
import { useEffect, useRef, useState } from "react";
import NightSky from "./NightSky.jsx";

export default function Observatory(props) {
  const [flat,setFlat]=useState(()=>navigator.hardwareConcurrency>0 && navigator.hardwareConcurrency<=2);
  const canvas=useRef(null), data=useRef(props), redraw=useRef(null);
  useEffect(()=>{
    data.current=props;
    redraw.current?.();
  },[props.count,props.playing,props.constellations]);
  useEffect(()=>{
    if(flat)return;
    const node=canvas.current;
    let camp,closed=false,visible=false,frame=0,last=0,time=0,drag=null;
    const due=frameGate();
    function render(){if(camp){camp.paint(time,data.current);rendered("觀星台");}}
    function loop(now){
      if(due(now)){
        time+=Math.min(.12,(now-last)/1000);
        last=now;
        render();
      }
      frame=requestAnimationFrame(loop);
    }
    function sync(){
      cancelAnimationFrame(frame);
      if(!camp||!visible||document.hidden)return;
      render();
      last=performance.now();due(last,true);
      if(data.current.playing)frame=requestAnimationFrame(loop);
    }
    function resize(){
      if(!node.clientWidth||!node.clientHeight)return;
      camp?.resize(node.clientWidth,node.clientHeight);
      sync();
    }
    redraw.current=sync;
    import("./observatoryCamp.js").then(({createCamp})=>{
      if(closed)return;
      camp=createCamp(node,props.winter);resize();
    }).catch(()=>{if(!closed)setFlat(true);});
    const sizeObserver=new ResizeObserver(resize);sizeObserver.observe(node);
    const observer=new IntersectionObserver(([e])=>{visible=e.isIntersecting;sync();});observer.observe(node);
    function down(e){
      if(!e.isPrimary||e.button!==0)return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY};node.setPointerCapture(e.pointerId);
    }
    function motion(e){
      if(!drag||drag.id!==e.pointerId)return;
      camp?.turn((e.clientX-drag.x)*.005,(e.clientY-drag.y)*.004);
      drag.x=e.clientX;drag.y=e.clientY;if(!data.current.playing)render();
    }
    function keys(e){
      const dirs={ArrowLeft:[.1,0],ArrowRight:[-.1,0],ArrowDown:[0,-.06],ArrowUp:[0,.06]};
      if(dirs[e.key]){e.preventDefault();camp?.turn(...dirs[e.key]);render();}
    }
    const events={pointerdown:down,pointermove:motion,lostpointercapture:()=>{drag=null;},keydown:keys,webglcontextlost:()=>setFlat(true)};
    for(const [key,fn] of Object.entries(events))node.addEventListener(key,fn);
    document.addEventListener("visibilitychange",sync);
    return ()=>{
      closed=true;cancelAnimationFrame(frame);redraw.current=null;sizeObserver.disconnect();observer.disconnect();
      for(const [key,fn] of Object.entries(events))node.removeEventListener(key,fn);
      document.removeEventListener("visibilitychange",sync);camp?.dispose();
    };
  },[flat,props.winter]);
  return <>{flat?<NightSky {...props}/>:<canvas ref={canvas} className="summit-view" role="img" tabIndex={0} aria-label="山頂營地，拖曳或用方向鍵轉動星空"/>}
    <button type="button" className="summit-switch" onClick={()=>setFlat(v=>!v)}>{flat?"切換立體":"切換平面"}</button></>;
}
