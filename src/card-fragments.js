// Only the guide can reveal alternate artwork. Draw results keep the base art.
export function guideArt(entry) {
  const awakened = entry.lit && entry.fragments >= entry.need && entry.awakenedArt;
  return `/constellations/${awakened || entry.id}.webp`;
}

// Shared edges are the perpendicular bisectors between neighboring stars.
// Coordinates use the same 200 × 300 artboard for thumbnails and enlarged cards.
const sites = {
  2: [[75,95],[125,205]],
  3: [[79,48],[129,146],[70,250]],
  5: [[48,61],[152,44],[99,150],[42,246],[156,238]],
  10: [[41,38],[142,27],[93,91],[176,110],[20,126],
       [70,181],[142,164],[172,237],[41,261],[108,271]],
};

function facet([x,y], stars) {
  let points=[[0,0],[200,0],[200,300],[0,300]];
  for(const [u,v] of stars) {
    if(x===u && y===v) continue;
    const distance=([a,b])=>(a-(u+x)/2)*(u-x)+(b-(v+y)/2)*(v-y);
    const next=[];
    points.forEach((p,i)=>{
      const q=points[(i+1)%points.length];
      const a=distance(p), b=distance(q);
      if(a<=0) next.push(p);
      if((a<=0)!==(b<=0)) next.push(p.map((n,k)=>n+(q[k]-n)*a/(a-b)));
    });
    points=next;
  }
  return points.map(p=>p.map(n=>+n.toFixed(3)).join(",")).join(" ");
}

export const facets=Object.fromEntries(Object.entries(sites).map(([count,stars])=>[
  count,stars.map(([x,y])=>({x,y,points:facet([x,y],stars)}))
]));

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
