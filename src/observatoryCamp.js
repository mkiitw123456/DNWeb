import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const circle = 2 * Math.PI;
const clamp = T.MathUtils.clamp;
function skyPoint(angle, elevation, radius = 90) {
  return new T.Vector3(radius * Math.sin(angle) * Math.cos(elevation),
    radius * Math.sin(elevation), -radius * Math.cos(angle) * Math.cos(elevation));
}

export function createCamp(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, alpha:true, antialias:true, powerPreference:"low-power" });
  renderer.setClearColor(0x10172e,0);
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0x424966,.022);
  const camera = new T.PerspectiveCamera(59,1,.08,150);
  camera.position.set(0,1.7,6.7);
  camera.rotation.order="YXZ";
  let yaw=0, pitch=.015;
  const materials=new Map();
  function material(color,lit=true) {
    const key=color+":"+lit;
    if(!materials.has(key)) materials.set(key,lit
      ?new T.MeshStandardMaterial({color,flatShading:true,roughness:1})
      :new T.MeshBasicMaterial({color,fog:false}));
    return materials.get(key);
  }
  function mesh(shape,color,x,y,z,parent=scene,lit=true) {
    const object=new T.Mesh(shape,material(color,lit));
    object.position.set(x,y,z);parent.add(object);return object;
  }
  function box(w,h,d,color,x,y,z,parent,lit=true){
    return mesh(new T.BoxGeometry(w,h,d),color,x,y,z,parent,lit);
  }
  function beam(a,b,r,color,parent=scene){
    const from=new T.Vector3(...a),to=new T.Vector3(...b),v=to.clone().sub(from);
    const obj=mesh(new T.CylinderGeometry(r,r,v.length(),7),color,0,0,0,parent);
    obj.position.copy(from).lerp(to,.5);
    obj.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());
    return obj;
  }
  scene.add(new T.HemisphereLight(0xe3e7ff,0x82756a,1.6));
  const moonlight=new T.DirectionalLight(0xffdfbe,1.7);
  moonlight.position.set(-6,9,4);scene.add(moonlight);
  // Closed, opaque terrain; the depth buffer resolves walls, feet and slopes.
  mesh(new T.CylinderGeometry(13,15,3,32),0x646557,0,-1.5,0);
  for(let i=0;i<42;i++){
    const a=i*2.39996,r=32+i%6*2, h=5+(i*17%13);
    const mt=mesh(new T.ConeGeometry(8+i%5,h,5),["#626784","#737995","#444e68"][i%3],r*Math.cos(a),h/2-2,r*Math.sin(a));
    mt.rotation.y=i*.74;
  }
  for(let i=0;i<36;i++){
    const a=i*2.39996, r=8+(i*17%9)*.53, x=Math.cos(a)*r,z=Math.sin(a)*r,h=1.4+i%7*.25;
    mesh(new T.CylinderGeometry(.08,.12,.65,6),"#574340",x,.32,z);
    for(let j=0;j<2;j++)mesh(new T.ConeGeometry(h*(.29-j*.065),h*(.8-j*.16),6),
      j?"#365b59":"#29494b",x,.5+h*(.29+j*.35),z);
  }
  const cabin=new T.Group(); cabin.position.set(-2.1,0,-1.9);cabin.rotation.y=.24;scene.add(cabin);
  box(3.4,.24,2.95,"#59535b",0,.12,0,cabin);
  box(3.12,1.82,2.65,"#674637",0,1.12,0,cabin);
  for(let i=0;i<8;i++){
    const y=.35+i*.22,wood=["#986341","#855638","#a06b48"][i%3];
    for(const z of [-1.33,1.33])beam([-1.68,y,z],[1.68,y,z],.145,wood,cabin);
    for(const x of [-1.54,1.54])beam([x,y,-1.48],[x,y,1.48],.14,wood,cabin);
  }
  // Gable ends close the space below the pitched roof.
  const gable=new T.Shape();gable.moveTo(-1.6,0);gable.lineTo(1.6,0);gable.lineTo(0,1.14);gable.closePath();
  mesh(new T.ExtrudeGeometry(gable,{depth:2.67,bevelEnabled:false}),"#885a3f",0,1.95,-1.34,cabin);
  for(const sign of [-1,1]){
    const roof=box(2.24,.13,3.42,"#343e51",sign*.89,2.47,0,cabin);
    roof.rotation.z=-sign*.62;
    for(let i=0;i<6;i++) {
      const x=.16+i*.32;
      const plank=box(.4,.095,3.46,i%2?"#4b5566":"#566171",sign*x,3.15-.71*x,0,cabin);
      plank.rotation.z=-sign*.62;
    }
  }
  box(.48,1.22,.53,"#574e53",-.9,2.93,-.65,cabin);
  box(.62,.17,.66,"#766b6b",-.9,3.56,-.65,cabin);
  box(.72,1.52,.15,"#4a3932",-.55,.99,1.49,cabin);
  for(let i=0;i<4;i++)box(.13,1.38,.05,"#715038",-.78+i*.15,.97,1.58,cabin);
  box(.08,.09,.09,"#e6b86a",-.35,.96,1.63,cabin);
  box(1.02,.15,.46,"#8c8177",-.55,.075,1.66,cabin);
  for(const [x,y,z,side] of [[.74,1.25,1.49,false],[1.55,1.25,.12,true]]){
    const windowFrame=new T.Group();windowFrame.position.set(x,y,z);if(side)windowFrame.rotation.y=Math.PI/2;cabin.add(windowFrame);
    box(.98,.91,.13,"#47392e",0,0,0,windowFrame);
    box(.79,.69,.07,"#ffd18a",0,0,.09,windowFrame,false);
    box(.075,.74,.06,"#785238",0,0,.15,windowFrame);box(.84,.07,.06,"#785238",0,0,.15,windowFrame);
    box(1.06,.09,.25,"#a07852",0,-.46,.03,windowFrame);
  }
  // Telescope overlooks the fire, with the brass rim and lens facing the sky.
  const scope=new T.Group();scope.position.set(2.65,0,-.8);scene.add(scope);
  for(let i=0;i<3;i++){const a=i*circle/3;beam([0,1.15,0],[.55*Math.cos(a),.04,.55*Math.sin(a)],.065,"#a77a50",scope);}
  beam([-.48,.96,.18],[.65,1.75,-.24],.17,"#c19a66",scope);
  beam([.54,1.67,-.2],[.68,1.78,-.25],.22,"#637a88",scope);
  beam([.68,1.78,-.25],[.69,1.79,-.26],.17,"#8ad5ee",scope);
  const fire=new T.Group();fire.position.set(.55,0,1.55);scene.add(fire);
  for(let i=0;i<10;i++){const a=i*circle/10;
    const rock=mesh(new T.DodecahedronGeometry(.16+i%2*.035),"#77777e",.59*Math.cos(a),.09,.52*Math.sin(a),fire);
    rock.scale.set(1.2,.72,.88);rock.rotation.y=a;
  }
  for(const sign of [-1,1])beam([-.43,.14,sign*.26],[.43,.17,-sign*.26],.105,"#553a2c",fire);
  // Trees, logs and rocks are stationary. Batch them by material before adding the animated flames.
  scene.updateMatrixWorld(true);
  const batches=new Map(), parts=[];
  scene.traverse(part=>{if(part.isMesh)parts.push(part);});
  for(const part of parts){
    const geometry=part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    geometry.applyMatrix4(part.matrixWorld);
    if(!batches.has(part.material))batches.set(part.material,[]);
    batches.get(part.material).push(geometry);
    part.removeFromParent();part.geometry.dispose();
  }
  for(const [surface,geometries] of batches){
    scene.add(new T.Mesh(mergeGeometries(geometries),surface));
    geometries.forEach(g=>g.dispose());
  }
  const flames=Array.from({length:5},(_,i)=>{
    const a=i*2.4;return mesh(new T.ConeGeometry(i ? .14 : .25,i ? .47 : .78,5),["#ff9d41","#ffce6b","#ff7636"][i%3],
      i ? .21*Math.cos(a) : 0,i ? .39 : .54,i ? .14*Math.sin(a) : 0,fire,false);
  });
  const firelight=new T.PointLight(0xff9c43,13,6);firelight.position.set(.55,.72,1.55);scene.add(firelight);
  const sparks=Array.from({length:6},()=>mesh(new T.OctahedronGeometry(.022),"#ffd691",0,0,0,fire,false));
  const stars=[];
  for(let i=0;i<440;i++)stars.push(...skyPoint(i*2.39996,.09+((i*53)%113)/88).toArray());
  function points(vertices,color,size){
    const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
    return new T.Points(g,new T.PointsMaterial({color,size,sizeAttenuation:false,fog:false}));
  }
  const starfield=points(stars,"#d5dfef",1.5);scene.add(starfield);
  const moon=mesh(new T.IcosahedronGeometry(2.3,1),"#ffe9b8",0,0,0,scene,false);moon.position.copy(skyPoint(.58,.36,92));
  const skyGroup=new T.Group();scene.add(skyGroup);
  const meteor=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3(2,1,0)]),
    new T.LineBasicMaterial({color:0xffedca,fog:false}));scene.add(meteor);
  let entries=null,count=-1,newStar=null,arrival=-2;
  const releaseGeometry=obj=>{obj.geometry?.dispose();if(obj.material && !obj.isMesh)obj.material.dispose();};
  function updateSky(data,time){
    if(entries===data.constellations && count===data.count)return;
    const added=count>=0 && count<data.count && data.playing;
    entries=data.constellations;count=data.count;
    skyGroup.traverse(releaseGeometry);skyGroup.clear();newStar=null;
    (entries||[]).slice(0,24).forEach((e,i)=>{
      if(!e.starMap?.length)return;
      const coords=e.starMap.map(([x,y])=>skyPoint(i%12*circle/12-.16+x*.25,.14+Math.floor(i/12)*.23+y*.14));
      const color=e.lit?e.color:"#65738e";
      skyGroup.add(new T.Line(new T.BufferGeometry().setFromPoints(coords),new T.LineBasicMaterial({color,fog:false})));
      skyGroup.add(points(coords.flatMap(v=>v.toArray()),color,e.lit?3:1.5));
    });
    for(let i=0;i<Math.min(count,24);i++){
      const point=points([0,0,0],"#ffe6a4",3.4);
      point.position.copy(skyPoint(-.54+(i*7%24)*.049,.14+(i*5%11)*.026));skyGroup.add(point);
      if(i===Math.min(count,24)-1){newStar=point;point.userData.top=point.position.y;}
    }
    arrival=added?time:-2;
  }
  function paint(time,data){
    updateSky(data,time);
    if(newStar)newStar.position.y=newStar.userData.top-18*(1-clamp((time-arrival)/1.2,0,1))**2;
    starfield.material.size=1.45+.18*Math.sin(time*1.4);
    flames.forEach((f,i)=>{f.scale.y=.96+.15*Math.sin(time*8+i);f.rotation.z=.09*Math.sin(time*5+i);});
    sparks.forEach((spark,i)=>{const t=(time*.75+i/6)%1;spark.position.set(.14*Math.sin(i*9+t*4),.33+t*.94,.13*Math.cos(i*5+t*3));spark.scale.setScalar(Math.sin(t*Math.PI));});
    firelight.intensity=13+1.2*Math.sin(time*7);
    const t=time%16;meteor.visible=t<.85;if(meteor.visible)meteor.position.copy(skyPoint(.48-t*.42,.45-t*.22,86));
    camera.rotation.set(pitch,yaw,0,"YXZ");renderer.render(scene,camera);
  }
  return {paint,turn(dx,dy){yaw+=dx;pitch=clamp(pitch+dy,-.6,1.1);},
    resize(w,h){renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5,1200/w));renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();},
    dispose(){scene.traverse(releaseGeometry);materials.forEach(m=>m.dispose());renderer.dispose();}
  };
}
