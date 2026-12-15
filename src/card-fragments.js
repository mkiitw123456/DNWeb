// Only the guide can reveal alternate artwork. Draw results keep the base art.
export function guideArt(entry) {
  // Old sessions may still carry the retired alternate in their guide data.
  if (entry.id === "giyu") return "/constellations/giyu.webp";
  const awakened = entry.lit && entry.fragments >= entry.need && entry.awakenedArt;
  return `/constellations/${awakened || entry.id}.webp`;
}

// Each pane has its own camera. Anchors are in the 200 x 300 card's coordinates.
const layouts = {
  2: [[89,88,"0,0 200,0 200,99 0,192"],[112,218,"0,192 200,99 200,300 0,300"]],
  3: [[83,62,"0,0 200,0 200,49 0,136"],[123,141,"0,136 200,49 200,209 72,187"],[87,239,"0,136 72,187 200,209 200,300 0,300"]],
  5: [
    [76,53,"0,0 200,0 200,31 63,99 0,70"],
    [38,139,"0,70 63,99 87,172 0,223"],
    [142,106,"63,99 200,31 200,124 87,172"],
    [144,199,"87,172 200,124 200,268 114,242"],
    [75,255,"0,223 87,172 114,242 200,268 200,300 0,300"],
  ],
};
export const facets=Object.fromEntries(Object.entries(layouts).map(([count,parts])=>[
  count,parts.map(([x,y,points])=>({x,y,points}))
]));

const portraits={
  giyu:[[80,56,2.35],[36,161,2.1],[128,147,2.15],[133,115,2.55],[32,207,2.2]],
  "she-yilang":[[90,111,1.9],[141,62,2.3],[125,144,2],[94,191,2.1],[76,232,1.9]],
};
export function shardCamera(entry,index) {
  const {x,y}=facets[entry.need][index];
  const [cx,cy,scale]=portraits[entry.id]?.[index] ?? [100+(x-100)*.68,142+(y-150)*.73,1.42];
  const offset=(center,focus,size)=>Math.max(size*(1-scale),Math.min(0,center-scale*focus));
  return `translate(${offset(x,cx,200)} ${offset(y,cy,300)}) scale(${scale})`;
}

// A fixed shuffle per member and card makes every additional copy reveal one
// previously hidden piece, including copies earned before this feature existed.
export function fragmentOrder(memberId,cardId,count) {
  let seed=2166136261;
  for(const c of JSON.stringify([memberId,cardId])) seed=Math.imul(seed^c.codePointAt(0),16777619);
  const order=Array.from({length:count},(_,i)=>i);
  for(let i=count-1;i>0;i--){
    seed=(seed+0x6d2b79f5)|0;
    let z=Math.imul(seed^(seed>>>15),1|seed);
    z^=z+Math.imul(z^(z>>>7),61|z);
    const j=Math.floor(((z^(z>>>14))>>>0)/4294967296*(i+1));
    [order[i],order[j]]=[order[j],order[i]];
  }
  return order;
}
