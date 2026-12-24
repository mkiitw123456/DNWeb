// Public art direction and a small, allowlisted settings format shared by client and server.
// Each profile stores only deviations from the theme's defaults.
export const seasonThemes = [
  ["spring", "春日", "櫻花微雨", "#ffa7ca", "#c0f8bc", "#331b3e", "petal"],
  ["summer", "盛夏", "晴空海岸", "#44e0f0", "#ffda76", "#042e50", "bubble"],
  ["autumn", "秋日", "紅楓小徑", "#ff9756", "#ffd686", "#3b1823", "leaf"],
  ["winter", "冬日", "極夜冰晶", "#9fe2ff", "#ccbdff", "#112849", "snow"],
  ["newyear", "跨年", "流金煙火", "#ffcf69", "#c7acff", "#191736", "spark"],
  ["lunar", "農曆新年", "春到福來", "#ff6553", "#ffdf7b", "#470e19", "ember"],
  ["lantern", "元宵節", "花燈夜遊", "#ff9973", "#ffdb70", "#41163f", "lantern"],
  ["valentine", "情人節", "莓果戀曲", "#ff80a5", "#ffd7bb", "#451635", "heart"],
  ["children", "兒童節", "彩虹樂園", "#6ae1f2", "#ffacda", "#232358", "bubble"],
  ["qingming", "清明", "柳色新雨", "#8edac0", "#dbf3cc", "#123739", "rain"],
  ["mothers", "母親節", "康乃馨花束", "#ff9bb0", "#ffdea5", "#461d35", "petal"],
  ["dragonboat", "端午節", "碧波競渡", "#5de0aa", "#ffe398", "#073839", "bubble"],
  ["fathers", "父親節", "蔚藍時光", "#88beff", "#f4ba75", "#112b54", "spark"],
  ["qixi", "七夕", "星河鵲橋", "#c2a1ff", "#88eaff", "#251849", "star"],
  ["ghost", "中元節", "河燈祈願", "#ffaa67", "#8edcdc", "#0c2940", "lantern"],
  ["midautumn", "中秋節", "月下桂香", "#ffda88", "#95cfff", "#142346", "star"],
  ["national", "國慶日", "雙十花火", "#ff747d", "#94bdff", "#1b2249", "spark"],
  ["halloween", "萬聖節", "南瓜魔夜", "#ff962e", "#c793ff", "#281342", "ember"],
  ["thanksgiving", "感恩節", "豐收之宴", "#ffb74d", "#f39a7d", "#371c20", "leaf"],
  ["solstice", "冬至", "暖冬湯圓", "#ffb0be", "#b6e8ff", "#2a2243", "snow"],
  ["christmas", "聖誕節", "雪夜聖誕", "#73e1bc", "#ffa096", "#092f34", "snow"],
  ["none", "關閉佈景", "經典原色", "#ada6fc", "#f2ce88", "#161629", "auto"],
].map(([id, label, title, primary, secondary, deep, weather], index) => ({
  id,
  label,
  title,
  primary,
  secondary,
  deep,
  weather,
  group: index < 4 ? "四季" : id === "none" ? "一般" : "節慶",
}));

export const themeIndex = new Map(seasonThemes.map((t) => [t.id, t]));
export const seasonOptions = {
  motion: { full: "完整", soft: "柔和", off: "靜態" },
  hub: { auto: "跟隨主題", star: "星星", fu: "福字", heart: "愛心", moon: "月亮" },
  centerMotion: { auto: "跟隨主題", pulse: "呼吸", spin: "旋轉", float: "漂浮" },
  ambient: {
    auto: "跟隨主題",
    petal: "花瓣",
    bubble: "氣泡",
    leaf: "落葉",
    snow: "飄雪",
    spark: "星火",
    ember: "餘燼",
    lantern: "天燈",
    heart: "愛心",
    rain: "微雨",
    star: "星光",
  },
};
export const seasonDefaults = {
  motion: "full",
  hub: "auto",
  centerMotion: "auto",
  ambient: "auto",
  particles: true,
  animateCenter: true,
};
const record = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function validOption(key, value) {
  return Object.hasOwn(seasonOptions, key)
    ? typeof value === "string" && Object.hasOwn(seasonOptions[key], value)
    : (key === "particles" || key === "animateCenter") && typeof value === "boolean";
}
export function validSeasonSettings(input) {
  return (
    record(input) &&
    themeIndex.has(input.active) &&
    record(input.profiles) &&
    Object.keys(input).every((k) => k === "active" || k === "profiles") &&
    Object.entries(input.profiles).every(
      ([id, profile]) =>
        themeIndex.has(id) &&
        record(profile) &&
        Object.entries(profile).every(([k, v]) => validOption(k, v)),
    )
  );
}
export function normalizeSeasonSettings(input) {
  const profiles = {};
  for (const { id } of seasonThemes) {
    const p = input?.profiles?.[id];
    if (!record(p)) continue;
    const filtered = Object.entries(seasonDefaults).filter(
      ([k, v]) => p[k] !== v && validOption(k, p[k]),
    );
    if (filtered.length) profiles[id] = Object.fromEntries(filtered.map(([k]) => [k, p[k]]));
  }
  return { active: themeIndex.has(input?.active) ? input.active : "christmas", profiles };
}
export function resolveSeason(input, enabled = true) {
  const { active, profiles } = normalizeSeasonSettings(input);
  const id = enabled ? active : "none";
  const theme = { ...themeIndex.get(id), ...seasonDefaults, ...profiles[id] };
  if (id === "none") theme.motion = "off";
  if (theme.motion === "off") theme.particles = theme.animateCenter = false;
  if (theme.ambient === "auto") theme.ambient = theme.weather;
  return theme;
}
