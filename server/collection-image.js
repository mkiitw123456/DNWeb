import {readFile} from "node:fs/promises";
import {PNG} from "pngjs";
import {fishById} from "../shared/fish-catalog.js";
import {constellationById} from "../shared/constellation-catalog.js";

export async function collectionForm(message,{type,ids}) {
  const fish = type === "fish", catalog = fish ? fishById : constellationById;
  if (!["fish","card"].includes(type) || !ids.length || ids.length > (fish ? 48 : 10) ||
      ids.some(id => !catalog.has(id))) throw Error("無效的圖鑑項目");
  const tiles = new Map(await Promise.all([...new Set(ids)].map(async id => [
    id,await readFile(process.env.VERCEL ? "server/collection-art/"+type+"-"+id+".png" : new URL("./collection-art/"+type+"-"+id+".png",import.meta.url))
  ])));
  let image = tiles.get(ids[0]);
  if (ids.length > 1) {
    const cols = fish ? (ids.length>2 ? 4 : 2) : 5, gap = 8;
    const decoded = new Map([...tiles].map(([id,data])=>[id,PNG.sync.read(data)]));
    const {width,height} = decoded.get(ids[0]);
    const sheet = new PNG({width:cols*(width+gap)+gap,height:Math.ceil(ids.length/cols)*(height+gap)+gap});
    sheet.data.fill(20);
    for (let i=3;i<sheet.data.length;i+=4) sheet.data[i]=255;
    ids.forEach((id,i)=>PNG.bitblt(decoded.get(id),sheet,0,0,width,height,gap+i%cols*(width+gap),gap+Math.floor(i/cols)*(height+gap)));
    image = PNG.sync.write(sheet,{colorType:2});
  }
  const form = new FormData();
  form.set("payload_json",JSON.stringify({...message,attachments:[{id:0,filename:"result.png"}]}));
  form.set("files[0]",new Blob([image],{type:"image/png"}),"result.png");
  return form;
}
