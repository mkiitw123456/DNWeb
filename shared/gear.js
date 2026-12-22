export const gearSlots = [
  { id: "equipment", label: "裝備" },
  { id: "weapon", label: "武器" },
  { id: "accessory", label: "飾品" },
];
export const gearGrades = ["A", "S", "L"];

export const fullLegend = character => gearSlots.every(slot => character?.gear?.[slot.id] === "L");
