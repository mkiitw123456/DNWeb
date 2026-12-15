import test from "node:test";
import assert from "node:assert/strict";
import {facets,fragmentOrder,guideArt} from "../src/card-fragments.js";
import {constellationView} from "../server/constellations.js";
import {collectionForm} from "../server/collection-image.js";
import {access} from "node:fs/promises";
import {constellations} from "../shared/constellation-catalog.js";

test("ancient cards progress separately; completed Giyu keeps the waterfall art",async()=>{
  const cards=constellations.filter(c=>c.tier==="ancient");
  assert.deepEqual(cards.map(c=>c.id),["she-yilang","giyu","cat-traveler"]);
  for(const card of cards){
    await access(new URL("../public"+guideArt(card),import.meta.url));
    for(const count of [4,5,6,9,10]){
      const view=constellationView("2026-12-11",{constellations:{[card.id]:count}});
      const entry=view.entries.find(e=>e.id===card.id);
      assert.equal(entry.need,5);
      assert.equal(entry.lit,count>=5);
      assert.equal(view.litCount,count>=5?1:0);
    }
  }
  for(const fragments of [0,1,4,5,6,9,10,11]){
    const view=constellationView("2026-12-11",{constellations:{"she-yilang":10,giyu:fragments}});
    const giyu=view.entries.find(c=>c.id==="giyu");
    assert.equal(giyu.name,"水柱R叡");
    assert.equal(giyu.need,5);
    assert.equal(giyu.fragments,Math.min(fragments,5));
    assert.equal(view.entries.find(c=>c.id==="she-yilang").lit,true);
    assert.equal(giyu.lit,fragments>=5);
    assert.equal(view.litCount,fragments>=5?2:1);
    assert.equal(giyu.awakenedArt,undefined);
    assert.equal(guideArt(giyu),"/constellations/giyu.webp");
    assert.equal(guideArt({...giyu,awakenedArt:"giyu-awakened"}),"/constellations/giyu.webp");
    await access(new URL("../public"+guideArt(giyu),import.meta.url));
  }
  for(const ids of [["giyu"],["cat-traveler"],Array.from({length:10},(_,i)=>cards[i%cards.length].id)]){
    const form=await collectionForm({},{type:"card",ids});
    assert.ok(form.get("files[0]").size>0);
  }
});

test("alternate guide illustration unlocks only on completion",()=>{
  const card={id:"base",need:10,awakenedArt:"alternate"};
  for(let i=0;i<10;i++){
    assert.equal(guideArt({...card,fragments:i,lit:false}),"/constellations/base.webp");
  }
  assert.equal(guideArt({...card,fragments:10,lit:true}),"/constellations/alternate.webp");
  assert.equal(guideArt({...card,fragments:10,lit:true,awakenedArt:null}),"/constellations/base.webp");
});

test("each tier tiles the entire 2:3 card without missing areas",()=>{
  for(const n of new Set(constellations.map(card=>card.need))){
    assert.equal(facets[n].length,n);
    let area=0;
    for(const facet of facets[n]){
      const pts=facet.points.split(" ").map(pair=>pair.split(",").map(Number));
      const a=pts.reduce((sum,[x,y],i)=>{
        const [u,v]=pts[(i+1)%pts.length];
        return sum+x*v-y*u;
      },0)/2;
      assert.ok(a>0);
      area+=a;
    }
    assert.ok(Math.abs(area-60000)<1);
  }
});
test("each copy adds one distinct stable fragment across sessions and devices",()=>{
  for(const {id,need} of constellations){
    const order=fragmentOrder("member1",id,need);
    assert.equal(new Set(order).size,need);
    for(let i=0;i<need;i++){
      assert.ok(order[i]>=0 && order[i]<need);
      assert.deepEqual(fragmentOrder("member1",id,need).slice(0,i+1),[...order.slice(0,i),order[i]]);
    }
  }
  assert.notDeepEqual(fragmentOrder("first","a",10),fragmentOrder("second","a",10));
});
