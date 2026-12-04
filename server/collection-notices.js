import { fishById,fishTiers } from "../shared/fish-catalog.js";
import { constellationById,tierById } from "../shared/constellation-catalog.js";
import { queueDelivery } from "./scheduling.js";

export function collectionDelivery(guild,user,notice) {
  const {kind, ids, complete, completed=[]} = notice;
  const isFish = kind === "catch" || kind === "evolve";
  const lookup = isFish ? fishById : constellationById;
  const entries = ids.map(id => lookup.get(id));
  const last = entries.at(-1);
  const tier = isFish ? fishTiers[last.tier] : tierById.get(last.tier);
  const name = user.nickname || user.username;
  let title, lines;
  if (kind === "evolve") {
    title = "魚類進化";
    lines = entries.flatMap((f,i) => i % 2 ? [] : [f.name+" → "+entries[i+1].name]);
  } else if (kind === "catch") {
    title = "今日漁獲";
    lines = [tier.name+" · "+last.name];
  } else {
    title = kind === "exchange" ? "星塵兌換" : ids.length === 10 ? "星卡十連抽" : "星卡單抽";
    lines = entries.map((c,i) => (ids.length>1 ? (i+1)+". " : "")+tierById.get(c.tier).name+" · "+c.name);
  }
  if (completed.length) lines.push("已集滿碎片："+completed.map(id=>constellationById.get(id).name).join("、"));
  if (complete) lines.push(isFish ? "魚類圖鑑全收藏！" : "星卡圖鑑全點亮！");
  return queueDelivery(guild,"collection",{
    allowed_mentions:{parse:[]},
    embeds:[{title,author:{name},description:lines.join("\n"),color:parseInt(tier.color.slice(1),16),
      image:{url:"attachment://result.png"}}],
  }, {actorId:user.id,collectionImage:{type:isFish ? "fish":"card",ids}});
}
