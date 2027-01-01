// Stable wire identifiers. Omitted entries are unknown, never negative assertions.
export const amenityCatalog = {
  WATER_CONNECTION: { en: "Water connection", fr: "Raccordement à l’eau", land: true },
  ELECTRICITY_CONNECTION: { en: "Electricity connection", fr: "Raccordement électrique", land: true },
  FENCED: { en: "Fencing", fr: "Clôture", land: true },
  PARKING: { en: "Parking", fr: "Stationnement", land: false },
  BACKUP_POWER: { en: "Backup power", fr: "Alimentation de secours", land: false },
  AIR_CONDITIONING: { en: "Air conditioning", fr: "Climatisation", land: false },
} as const;
export type AmenityId = keyof typeof amenityCatalog;
export type AmenityDeclaration = { id: AmenityId; state: "PRESENT" | "ABSENT" };
export function amenityIds(type: string): AmenityId[] {
  return (Object.keys(amenityCatalog) as AmenityId[]).filter(
    id => type !== "LAND" || amenityCatalog[id].land,
  );
}
export function isAmenityList(value: unknown, type: string): value is AmenityDeclaration[] {
  const ids = new Set<string>(amenityIds(type));
  return Array.isArray(value) && value.length <= ids.size && value.every(
    item => item !== null && typeof item === "object" && Object.keys(item).length === 2 &&
      Object.hasOwn(item, "state") && Object.hasOwn(item, "id") &&
      (item.state === "PRESENT" || item.state === "ABSENT") && ids.delete(item.id),
  );
}
