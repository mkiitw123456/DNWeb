import { dailyCheckInStars } from "./check-in.js";

export const rooms = { court: "庭院", hall: "房內", garden: "後院" };
export const kinds = {
  furniture: "家具",
  outdoor: "花園",
  outfit: "上衣",
  pants: "褲子",
  boots: "鞋子",
  gloves: "手套",
  accessory: "裝飾",
  hat: "頭飾",
  hair: "髮色",
};
// Catalog prices are expressed in days of check-in income.
export const catalog = [
  ["clock", "橡木座鐘", 6],
  ["loom", "織布機", 6],
  ["aquila", "羽筆書桌", 6],
  ["baker", "磚砌烤爐", 7],
  ["harp", "月桂豎琴", 8],
  ["portrait", "遠山油畫架", 6],
  ["teaCart", "午後茶車", 6],
  ["rocker", "海棠搖椅", 5],
  ["swing", "藤蔓鞦韆", 8, "outdoor"],
  ["hive", "蜂蜜小屋", 6, "outdoor"],
  ["mill", "荷蘭風車", 9, "outdoor"],
  ["fountain", "白石噴泉", 9, "outdoor"],
  ["tent", "星野帳篷", 7, "outdoor"],
  ["cart", "雛菊花車", 7, "outdoor"],
  ["mail", "紅頂信箱", 4, "outdoor"],
  ["sign", "林間路標", 4, "outdoor"],
  ["cactus", "沙漠仙人掌", 4, "outdoor"],
  ["lantern", "石燈籠", 5, "outdoor"],
  ["bow", "緞帶蝴蝶結", 5, "hat"],
  ["beret", "畫家貝雷帽", 6, "hat"],
  ["straw", "農夫草帽", 4, "hat"],
  ["frog", "池塘蛙帽", 5, "hat"],
  ["hood", "小熊連帽衫", 6, "outfit", "#db8848"],
  ["stripe", "海風條紋衫", 5, "outfit", "#5682b9"],
  ["blazer", "學院外套", 6, "outfit", "#3f465e"],
  ["apron", "烘焙圍裙", 5, "outfit", "#e994aa"],
  ["wings", "晨曦羽翼", 9, "accessory", "#ecfaff"],
  ["bat", "夜幕蝠翼", 9, "accessory", "#9258b6"],
  ["fairy", "琉璃蝶翼", 10, "accessory", "#77e8df"],
  ["solar", "日冕光輪", 8, "accessory", "#ffb24a"],
  ["orbit", "星軌星塵", 9, "accessory", "#96edff"],
  ...Object.entries({
    pants: [
      "水洗牛仔褲",
      "月白短褲",
      "紅格百褶裙",
      "森林吊帶褲",
      "紫夜長裙",
      "探險工裝褲",
    ],
    boots: [
      "藍潮球鞋",
      "雪絨短靴",
      "赤焰皮鞋",
      "翠葉長靴",
      "薰衣草舞鞋",
      "琥珀鎧靴",
    ],
    gloves: [
      "海軍護腕",
      "兔毛手套",
      "拳擊手套",
      "獵人皮手套",
      "法術護手",
      "皇家臂甲",
    ],
  }).flatMap(([kind, names]) =>
    names.map((name, i) => [
      kind + i,
      name,
      3 + i,
      kind,
      ["#4678ba", "#fff3df", "#e94a58", "#499971", "#ad72d9", "#dd923c"][i],
    ]),
  ),
  ["sofa", "莓果絨沙發", 6],
  ["table", "胡桃木茶几", 4],
  ["chair", "蜂蜜木椅", 3],
  ["shelf", "魔法藏書櫃", 7],
  ["lamp", "暖光立燈", 4],
  ["bed", "星夜單人床", 8],
  ["piano", "午夜鋼琴", 10],
  ["chest", "黃銅寶箱", 5],
  ["cake", "草莓蛋糕桌", 5],
  ["globe", "星辰水晶球", 7],
  ["fish", "玻璃小魚缸", 7],
  ["rug", "星芒地毯", 4],
  ["plot", "蔬菜田", 8, "outdoor"],
  ["roses", "薔薇花箱", 4, "outdoor"],
  ["tree", "櫻花樹", 8, "outdoor"],
  ["pot", "龜背芋", 3, "outdoor"],
  ["bench", "公園長椅", 4, "outdoor"],
  ["bunny", "白兔雕像", 6, "outdoor"],
  ["fire", "石圈營火", 5, "outdoor"],
  ["well", "許願井", 7, "outdoor"],
  ["arch", "紫藤花架", 9, "outdoor"],
  ["pond", "睡蓮水池", 7, "outdoor"],
  ["mushroom", "蘑菇燈", 4, "outdoor"],
  ["knight", "蒼銀騎士", 7, "outfit", "#477bc8"],
  ["rose", "玫瑰禮服", 8, "outfit", "#d44775"],
  ["mage", "紫夜法袍", 8, "outfit", "#8953c2"],
  ["ranger", "森之獵人", 6, "outfit", "#32875b"],
  ["sailor", "水手制服", 6, "outfit", "#f6f0d7"],
  ["king", "日輪披風", 10, "outfit", "#e19536"],
  ["cat", "黑貓耳", 5, "hat"],
  ["crown", "琥珀王冠", 8, "hat"],
  ["wizard", "星術師帽", 7, "hat"],
  ["rabbit", "雪兔耳", 6, "hat"],
  ["flower", "櫻花髮夾", 4, "hat"],
  ["halo", "月光環", 8, "accessory"],
  ["milk", "奶茶金", 4, "hair", "#ffcf80"],
  ["ice", "霜雪銀", 5, "hair", "#e4edff"],
  ["pink", "蜜桃粉", 5, "hair", "#fca2bb"],
  ["mint", "薄荷青", 5, "hair", "#6bdaba"],
  ["violet", "暮光紫", 5, "hair", "#b394fb"],
].map(([id, name, days, kind = "furniture", color]) => ({
  id,
  name,
  price: Math.max(3, days) * dailyCheckInStars,
  kind,
  color,
}));
export const itemFor = (id) => catalog.find((i) => i.id === id);
export const wearable = (i) =>
  ["outfit", "hair", "hat", "pants", "boots", "gloves", "accessory"].includes(
    i?.kind,
  );
export const expansion = Array.from(
  { length: 9 },
  (_, i) => (6 + 3 * i) * dailyCheckInStars,
);
export const size = (l) => ({ w: 288 + 64 * l, h: 96 + 48 * l });
export const emptyHouse = () => ({
  levels: { court: 0, hall: 0, garden: 0 },
  items: [
    { id: "tea", sku: "table", room: "hall", x: 144, y: 158, owner: null },
    { id: "glow", sku: "lamp", room: "hall", x: 112, y: 134, owner: null },
    { id: "reading", sku: "chair", room: "hall", x: 336, y: 158, owner: null },
    { id: "fern", sku: "pot", room: "hall", x: 368, y: 206, owner: null },
    { id: "piano", sku: "piano", room: "hall", x: 368, y: 134, owner: null },
    {
      id: "garden-pond",
      sku: "pond",
      room: "garden",
      x: 336,
      y: 182,
      owner: null,
    },
    {
      id: "garden-bunny",
      sku: "bunny",
      room: "garden",
      x: 304,
      y: 182,
      owner: null,
    },
    { id: "blossom", sku: "tree", room: "garden", x: 336, y: 134, owner: null },
    {
      id: "garden-seat",
      sku: "bench",
      room: "garden",
      x: 112,
      y: 206,
      owner: null,
    },
    { id: "well", sku: "well", room: "court", x: 336, y: 158, owner: null },
    {
      id: "court-bench",
      sku: "bench",
      room: "court",
      x: 144,
      y: 158,
      owner: null,
    },
    {
      id: "court-tree",
      sku: "tree",
      room: "court",
      x: 112,
      y: 134,
      owner: null,
    },
    {
      id: "court-arch",
      sku: "arch",
      room: "court",
      x: 304,
      y: 134,
      owner: null,
    },
    {
      id: "court-roses",
      sku: "roses",
      room: "court",
      x: 368,
      y: 134,
      owner: null,
    },
    {
      id: "first-field",
      sku: "plot",
      x: 144,
      y: 158,
      room: "garden",
      owner: null,
    },
    { id: "welcome", sku: "sofa", room: "hall", x: 144, y: 134, owner: null },
    { id: "books", sku: "shelf", room: "hall", x: 336, y: 134, owner: null },
    { id: "flowers", sku: "roses", room: "court", x: 144, y: 134, owner: null },
  ],
  funds: {},
  version: 0,
});
export function inRoom(x, y, l) {
  const { w, h } = size(l);
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    Math.abs(x - 240) < w / 2 &&
    Math.abs(y - 170) < h / 2
  );
}
export function spot(x, y, l) {
  const { h } = size(l);
  return [
    240 + 32 * Math.round((x - 240) / 32),
    170 - h / 2 + 12 + 24 * Math.floor((y - 170 + h / 2) / 24),
  ];
}
export function validSpot(house, room, id, x, y) {
  const level = house.levels[room];
  const [a, b] = spot(x, y, level);
  return (
    inRoom(x, y, level) &&
    a === x &&
    b === y &&
    !(x === 240 && y >= 153) &&
    !house.items.some(
      (p) =>
        p.id !== id &&
        p.room === room &&
        Math.abs(p.x - x) < 32 &&
        Math.abs(p.y - y) < 24,
    )
  );
}
export function canWalk(house, room, x, y) {
  return (
    inRoom(x, y, house.levels[room]) &&
    !house.items.some(
      (p) =>
        p.room === room &&
        p.sku !== "rug" &&
        Math.abs(p.x - x) < 14 &&
        Math.abs(p.y - y) < 9,
    )
  );
}

export const crops = [
  { id: "carrot", name: "奶油胡蘿蔔", hours: 4, reward: 1, color: "#ff9042" },
  { id: "berry", name: "紅寶石草莓", hours: 8, reward: 3, color: "#ed4163" },
  { id: "pumpkin", name: "月光南瓜", hours: 16, reward: 7, color: "#ffb52f" },
  { id: "star", name: "星辰花", hours: 24, reward: 12, color: "#c58aff" },
];
export const fieldCap = (house) => 2 + house.levels.garden;
export const editable = (p, me) => !p.owner || p.owner === me.id || me.admin;
export const expandItem = (house, room) => ({
  id: "expand-" + room,
  name: rooms[room] + "擴建",
  kind: "expand",
  price: expansion[house.levels[room]],
});
export const product = (house, room, sku) =>
  sku === "expand-" + room ? expandItem(house, room) : itemFor(sku);
