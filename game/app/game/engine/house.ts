/** Original single-floor cellar maze. Own geometry/materials/names. Find 8 books to open the central gate; keys only open locked rooms. */

export const GRID = 80; // v0.127 MAP 1 (72x78 layout)
export const HOUSE_OX = 4;
export const HOUSE_OZ = 1;

/** House-local continuous meters -> world meters (matches Level.worldX/Z). */
export function hxToWorld(hx: number): number {
  return hx + HOUSE_OX - GRID / 2;
}
export function hzToWorld(hz: number): number {
  return hz + HOUSE_OZ - GRID / 2;
}

export type FloorMatId = "wood" | "tile" | "concrete";
export type WallMatId =
  | "wp-cream"
  | "wp-sage"
  | "wp-blue"
  | "wp-rose"
  | "wp-green"
  | "plaster"
  | "tile"
  | "concrete";

export interface Lamp {
  /** house-local, meters (fractional ok) */
  x: number;
  z: number;
  /** default "on"; "off" = burnt out, "flicker" = dying */
  state?: "on" | "off" | "flicker";
}

export interface RoomDef {
  id: string;
  name: string;
  /** inclusive cell rect, house-local */
  rect: { x0: number; z0: number; x1: number; z1: number };
  floor: FloorMatId;
  wall: WallMatId;
  /** zone (single floor) */
  zone?: string;
  lamps: Lamp[];
}

export interface DoorwayDef {
  kind: "V" | "H";
  x: number;
  z: number;
  /** rooms it connects (documentation / validation only) */
  between: [string, string];
}

export interface FurnitureDef {
  id: string;
  name: string;
  room: string;
  /** house-local AABB: min corner + size, meters */
  x: number;
  z: number;
  w: number;
  d: number;
  /** box height, meters */
  h: number;
  /** yaw for the eventual GLTF swap-in; placeholder boxes are axis-aligned */
  rotY?: number;
  /** blocks movement (collision AABB). LOS ignores furniture — documented in level.ts */
  blocking: boolean;
}

export interface ItemSpawnDef {
  id: string;
  type: "weapon" | "ammo" | "key";
  /** item key, e.g. "axe", "handgun", "ammo-9mm", "key-frontdoor" */
  item: string;
  room: string;
  /** house-local; y is a resting height (table top, shelf, floor) */
  pos: { x: number; y: number; z: number };
}

export interface HidingSpotDef {
  id: string;
  kind: "wardrobe" | "under-bed";
  room: string;
  /** house-local floor position */
  pos: { x: number; y: number; z: number };
  /** facing of the spot's opening: (sin(yaw), 0, cos(yaw)) */
  yaw: number;
}

/* ------------------------------- rooms ------------------------------- */

// v0.127 MAP 1 template (user-approved draft v3): winding corridor skeleton,
// 24 single-door dead-end rooms, central-north hall 3 exits, sole exit gate
// on hall north wall, 6 locked, 6 hiding, +1 west-east link corridor.
export const ROOMS: RoomDef[] = [
  { id: "hall", name: "中央大厅", rect: { x0: 30, z0: 6, x1: 41, z1: 13 }, floor: "concrete", wall: "concrete", lamps: [{ x: 35, z: 9, state: "on" }] },
  { id: "corr1", name: "走廊", rect: { x0: 18, z0: 9, x1: 29, z1: 10 }, floor: "concrete", wall: "concrete", lamps: [{ x: 24, z: 10, state: "flicker" }] },
  { id: "corr2", name: "走廊", rect: { x0: 42, z0: 9, x1: 53, z1: 10 }, floor: "concrete", wall: "concrete", lamps: [{ x: 48, z: 10, state: "flicker" }] },
  { id: "corr3", name: "走廊", rect: { x0: 18, z0: 11, x1: 19, z1: 22 }, floor: "concrete", wall: "concrete", lamps: [{ x: 19, z: 17, state: "flicker" }] },
  { id: "corr4", name: "走廊", rect: { x0: 52, z0: 11, x1: 53, z1: 26 }, floor: "concrete", wall: "concrete", lamps: [{ x: 53, z: 19, state: "flicker" }] },
  { id: "corr5", name: "走廊", rect: { x0: 35, z0: 14, x1: 36, z1: 22 }, floor: "concrete", wall: "concrete", lamps: [{ x: 36, z: 18, state: "flicker" }] },
  { id: "corr6", name: "走廊", rect: { x0: 24, z0: 21, x1: 36, z1: 22 }, floor: "concrete", wall: "concrete", lamps: [{ x: 30, z: 22, state: "flicker" }] },
  { id: "corr7", name: "走廊", rect: { x0: 24, z0: 23, x1: 25, z1: 34 }, floor: "concrete", wall: "concrete", lamps: [{ x: 25, z: 29, state: "flicker" }] },
  { id: "corr8", name: "走廊", rect: { x0: 24, z0: 33, x1: 44, z1: 34 }, floor: "concrete", wall: "concrete", lamps: [{ x: 34, z: 34, state: "flicker" }] },
  { id: "corr9", name: "走廊", rect: { x0: 43, z0: 35, x1: 44, z1: 48 }, floor: "concrete", wall: "concrete", lamps: [{ x: 44, z: 42, state: "flicker" }] },
  { id: "corr10", name: "走廊", rect: { x0: 25, z0: 47, x1: 44, z1: 48 }, floor: "concrete", wall: "concrete", lamps: [{ x: 35, z: 48, state: "flicker" }] },
  { id: "corr11", name: "走廊", rect: { x0: 25, z0: 49, x1: 26, z1: 62 }, floor: "concrete", wall: "concrete", lamps: [{ x: 26, z: 56, state: "flicker" }] },
  { id: "corr12", name: "深处走廊", rect: { x0: 25, z0: 61, x1: 50, z1: 62 }, floor: "concrete", wall: "concrete", lamps: [{ x: 38, z: 62, state: "flicker" }] },
  { id: "corr13", name: "走廊", rect: { x0: 4, z0: 20, x1: 19, z1: 21 }, floor: "concrete", wall: "concrete", lamps: [{ x: 12, z: 21, state: "flicker" }] },
  { id: "corr14", name: "走廊", rect: { x0: 4, z0: 22, x1: 5, z1: 39 }, floor: "concrete", wall: "concrete", lamps: [{ x: 5, z: 31, state: "flicker" }] },
  { id: "corr15", name: "走廊", rect: { x0: 52, z0: 25, x1: 67, z1: 26 }, floor: "concrete", wall: "concrete", lamps: [{ x: 60, z: 26, state: "flicker" }] },
  { id: "corr16", name: "走廊", rect: { x0: 66, z0: 27, x1: 67, z1: 42 }, floor: "concrete", wall: "concrete", lamps: [{ x: 67, z: 35, state: "flicker" }] },
  { id: "corr17", name: "走廊", rect: { x0: 8, z0: 30, x1: 25, z1: 31 }, floor: "concrete", wall: "concrete", lamps: [{ x: 17, z: 31, state: "flicker" }] },
  { id: "corr18", name: "走廊", rect: { x0: 36, z0: 25, x1: 37, z1: 34 }, floor: "concrete", wall: "concrete", lamps: [{ x: 37, z: 30, state: "flicker" }] },
  { id: "corr19", name: "走廊", rect: { x0: 45, z0: 41, x1: 58, z1: 42 }, floor: "concrete", wall: "concrete", lamps: [{ x: 52, z: 42, state: "flicker" }] },
  { id: "corr20", name: "走廊", rect: { x0: 57, z0: 43, x1: 58, z1: 52 }, floor: "concrete", wall: "concrete", lamps: [{ x: 58, z: 48, state: "flicker" }] },
  { id: "corr21", name: "走廊", rect: { x0: 14, z0: 47, x1: 26, z1: 48 }, floor: "concrete", wall: "concrete", lamps: [{ x: 20, z: 48, state: "flicker" }] },
  { id: "corr22", name: "远西走廊", rect: { x0: 2, z0: 55, x1: 26, z1: 56 }, floor: "concrete", wall: "concrete", lamps: [{ x: 14, z: 56, state: "flicker" }] },
  { id: "corr23", name: "走廊", rect: { x0: 49, z0: 61, x1: 67, z1: 62 }, floor: "concrete", wall: "concrete", lamps: [{ x: 58, z: 62, state: "flicker" }] },
  { id: "corr24", name: "走廊", rect: { x0: 66, z0: 49, x1: 67, z1: 62 }, floor: "concrete", wall: "concrete", lamps: [{ x: 67, z: 56, state: "flicker" }] },
  { id: "corr25", name: "走廊", rect: { x0: 38, z0: 63, x1: 39, z1: 74 }, floor: "concrete", wall: "concrete", lamps: [{ x: 39, z: 69, state: "flicker" }] },
  { id: "corr26", name: "东西贯通走廊", rect: { x0: 20, z0: 21, x1: 51, z1: 22 }, floor: "concrete", wall: "concrete", lamps: [{ x: 36, z: 22, state: "flicker" }] },
  { id: "c1", name: "储藏室", rect: { x0: 20, z0: 4, x1: 25, z1: 8 }, floor: "concrete", wall: "plaster", lamps: [{ x: 23, z: 6, state: "flicker" }] },
  { id: "c2", name: "藏书室", rect: { x0: 45, z0: 4, x1: 51, z1: 8 }, floor: "concrete", wall: "plaster", lamps: [{ x: 48, z: 6, state: "flicker" }] },
  { id: "c3", name: "酒窖", rect: { x0: 11, z0: 12, x1: 17, z1: 17 }, floor: "concrete", wall: "plaster", lamps: [{ x: 14, z: 15, state: "flicker" }] },
  { id: "c4", name: "杂物间", rect: { x0: 7, z0: 14, x1: 10, z1: 19 }, floor: "concrete", wall: "plaster", lamps: [{ x: 9, z: 17, state: "flicker" }] },
  { id: "c5", name: "工具间", rect: { x0: 8, z0: 22, x1: 12, z1: 26 }, floor: "concrete", wall: "plaster", lamps: [{ x: 10, z: 24, state: "flicker" }] },
  { id: "c6", name: "旧仓库", rect: { x0: 6, z0: 38, x1: 11, z1: 43 }, floor: "concrete", wall: "plaster", lamps: [{ x: 9, z: 41, state: "flicker" }] },
  { id: "c7", name: "档案室", rect: { x0: 37, z0: 15, x1: 42, z1: 19 }, floor: "concrete", wall: "plaster", lamps: [{ x: 40, z: 17, state: "flicker" }] },
  { id: "c8", name: "地窖房", rect: { x0: 27, z0: 15, x1: 32, z1: 20 }, floor: "concrete", wall: "plaster", lamps: [{ x: 30, z: 18, state: "flicker" }] },
  { id: "c9", name: "储藏室", rect: { x0: 26, z0: 24, x1: 30, z1: 29 }, floor: "concrete", wall: "plaster", lamps: [{ x: 28, z: 27, state: "flicker" }] },
  { id: "c10", name: "藏书室", rect: { x0: 14, z0: 24, x1: 20, z1: 29 }, floor: "concrete", wall: "plaster", lamps: [{ x: 17, z: 27, state: "flicker" }] },
  { id: "c11", name: "酒窖", rect: { x0: 12, z0: 32, x1: 18, z1: 37 }, floor: "concrete", wall: "plaster", lamps: [{ x: 15, z: 35, state: "flicker" }] },
  { id: "c12", name: "杂物间", rect: { x0: 32, z0: 27, x1: 35, z1: 32 }, floor: "concrete", wall: "plaster", lamps: [{ x: 34, z: 30, state: "flicker" }] },
  { id: "c13", name: "档案室", rect: { x0: 38, z0: 26, x1: 44, z1: 31 }, floor: "concrete", wall: "plaster", lamps: [{ x: 41, z: 29, state: "flicker" }] },
  { id: "c14", name: "工具间", rect: { x0: 36, z0: 42, x1: 42, z1: 46 }, floor: "concrete", wall: "plaster", lamps: [{ x: 39, z: 44, state: "flicker" }] },
  { id: "c15", name: "储藏室", rect: { x0: 48, z0: 35, x1: 54, z1: 40 }, floor: "concrete", wall: "plaster", lamps: [{ x: 51, z: 38, state: "flicker" }] },
  { id: "c16", name: "旧仓库", rect: { x0: 59, z0: 44, x1: 64, z1: 50 }, floor: "concrete", wall: "plaster", lamps: [{ x: 62, z: 47, state: "flicker" }] },
  { id: "c17", name: "地窖房", rect: { x0: 15, z0: 41, x1: 21, z1: 46 }, floor: "concrete", wall: "plaster", lamps: [{ x: 18, z: 44, state: "flicker" }] },
  { id: "c18", name: "酒窖", rect: { x0: 30, z0: 49, x1: 36, z1: 54 }, floor: "concrete", wall: "plaster", lamps: [{ x: 33, z: 52, state: "flicker" }] },
  { id: "c19", name: "藏书室", rect: { x0: 5, z0: 49, x1: 11, z1: 54 }, floor: "concrete", wall: "plaster", lamps: [{ x: 8, z: 52, state: "flicker" }] },
  { id: "c20", name: "储藏室", rect: { x0: 58, z0: 53, x1: 65, z1: 58 }, floor: "concrete", wall: "plaster", lamps: [{ x: 62, z: 56, state: "flicker" }] },
  { id: "c21", name: "杂物间", rect: { x0: 42, z0: 63, x1: 48, z1: 68 }, floor: "concrete", wall: "plaster", lamps: [{ x: 45, z: 66, state: "flicker" }] },
  { id: "c22", name: "档案室", rect: { x0: 40, z0: 69, x1: 46, z1: 74 }, floor: "concrete", wall: "plaster", lamps: [{ x: 43, z: 72, state: "flicker" }] },
  { id: "c23", name: "地窖房", rect: { x0: 58, z0: 18, x1: 64, z1: 24 }, floor: "concrete", wall: "plaster", lamps: [{ x: 61, z: 21, state: "flicker" }] },
  { id: "c24", name: "藏书室", rect: { x0: 59, z0: 31, x1: 65, z1: 36 }, floor: "concrete", wall: "plaster", lamps: [{ x: 62, z: 34, state: "flicker" }] },
];
export const LOCKED_ROOMS = ["c2", "c10", "c13", "c19", "c22", "c24"];
export const DOORWAYS: DoorwayDef[] = [
  { kind: "H", x: 22, z: 9, between: ["c1", "corr"] },
  { kind: "H", x: 48, z: 9, between: ["c2", "corr"] },
  { kind: "V", x: 18, z: 14, between: ["c3", "corr"] },
  { kind: "H", x: 8, z: 20, between: ["c4", "corr"] },
  { kind: "H", x: 10, z: 22, between: ["c5", "corr"] },
  { kind: "V", x: 6, z: 38, between: ["c6", "corr"] },
  { kind: "V", x: 37, z: 17, between: ["c7", "corr"] },
  { kind: "H", x: 29, z: 21, between: ["c8", "corr"] },
  { kind: "V", x: 26, z: 26, between: ["c9", "corr"] },
  { kind: "H", x: 17, z: 30, between: ["c10", "corr"] },
  { kind: "H", x: 15, z: 32, between: ["c11", "corr"] },
  { kind: "H", x: 33, z: 33, between: ["c12", "corr"] },
  { kind: "V", x: 38, z: 28, between: ["c13", "corr"] },
  { kind: "V", x: 43, z: 44, between: ["c14", "corr"] },
  { kind: "H", x: 51, z: 41, between: ["c15", "corr"] },
  { kind: "V", x: 59, z: 47, between: ["c16", "corr"] },
  { kind: "H", x: 18, z: 47, between: ["c17", "corr"] },
  { kind: "H", x: 33, z: 49, between: ["c18", "corr"] },
  { kind: "H", x: 8, z: 55, between: ["c19", "corr"] },
  { kind: "V", x: 66, z: 55, between: ["c20", "corr"] },
  { kind: "H", x: 45, z: 63, between: ["c21", "corr"] },
  { kind: "V", x: 40, z: 71, between: ["c22", "corr"] },
  { kind: "H", x: 61, z: 25, between: ["c23", "corr"] },
  { kind: "V", x: 66, z: 33, between: ["c24", "corr"] },
];
export const FRONT_DOOR = { cell: { x: 35, z: 6 }, facing: { x: 0, z: -1 } }; // sole exit, hall north wall
export const PLAYER_SPAWN = { x: 35.5, z: 12.5 }; // hall south, map table in view
export const ENTITY_SPAWN = { x: 35, z: 30 }; // spine corridor
// v0.129: per-room-type wall-hugging furniture (centre clear, door fronts
// clear) + corridor landmark props per arm + hall symmetry. All pieces use
// existing license-clean models (see furniture.ts / ATTRIBUTION.md).
export const FURNITURE: FurnitureDef[] = [
  { id: "wardrobe-c1", name: "Wardrobe", room: "c1", x: 20.15, z: 5.40, w: 0.65, d: 2.20, h: 2.10, blocking: true },
  { id: "ammo-c1", name: "AmmoBox", room: "c1", x: 25.00, z: 6.08, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "chair-c1", name: "Chair", room: "c1", x: 25.15, z: 8.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "shelf-c2", name: "Bookshelf", room: "c2", x: 51.25, z: 5.00, w: 0.60, d: 3.00, h: 2.10, blocking: true },
  { id: "shelf-c2-2", name: "Bookshelf", room: "c2", x: 45.15, z: 5.00, w: 0.60, d: 3.00, h: 2.10, blocking: true },
  { id: "chair-c2", name: "Chair", room: "c2", x: 51.15, z: 8.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "counter-c3", name: "KitchenCounter", room: "c3", x: 13.10, z: 17.20, w: 2.80, d: 0.65, h: 1.00, blocking: true },
  { id: "chair-c3", name: "Chair", room: "c3", x: 17.15, z: 17.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "armchair-c4", name: "Sofa", room: "c4", x: 7.15, z: 16.00, w: 0.80, d: 2.00, h: 1.00, blocking: true },
  { id: "table-c4", name: "Table", room: "c4", x: 10.10, z: 15.80, w: 0.75, d: 2.40, h: 0.80, blocking: true },
  { id: "ammo-c4", name: "AmmoBox", room: "c4", x: 9.95, z: 14.20, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "counter-c5", name: "KitchenCounter", room: "c5", x: 12.20, z: 23.10, w: 0.65, d: 2.80, h: 1.00, blocking: true },
  { id: "chair-c5", name: "Chair", room: "c5", x: 10.18, z: 26.20, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "ammo-c5", name: "AmmoBox", room: "c5", x: 9.32, z: 26.00, w: 0.61, d: 0.85, h: 0.70, blocking: true },
  { id: "table-c5", name: "Table", room: "c5", x: 12.05, z: 26.05, w: 0.75, d: 0.75, h: 0.80, blocking: true },
  { id: "ammo-c6", name: "AmmoBox", room: "c6", x: 8.57, z: 43.00, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "wardrobe-c6", name: "Wardrobe", room: "c6", x: 6.15, z: 40.66, w: 0.65, d: 2.20, h: 2.10, blocking: true },
  { id: "counter-c6", name: "KitchenCounter", room: "c6", x: 11.20, z: 39.60, w: 0.65, d: 2.80, h: 1.00, blocking: true },
  { id: "chair-c6", name: "Chair", room: "c6", x: 11.15, z: 43.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "shelf-c7", name: "Bookshelf", room: "c7", x: 42.25, z: 16.00, w: 0.60, d: 3.00, h: 2.10, blocking: true },
  { id: "table-c7", name: "Table", room: "c7", x: 38.80, z: 19.10, w: 2.40, d: 0.75, h: 0.80, blocking: true },
  { id: "bed-c8", name: "Bed", room: "c8", x: 31.75, z: 16.70, w: 1.10, d: 2.60, h: 0.70, blocking: true },
  { id: "chair-c8", name: "Chair", room: "c8", x: 27.15, z: 17.68, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "ammo-c8", name: "AmmoBox", room: "c8", x: 31.95, z: 19.95, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "wardrobe-c9", name: "Wardrobe", room: "c9", x: 27.40, z: 29.20, w: 2.20, d: 0.65, h: 2.10, blocking: true },
  { id: "ammo-c9", name: "AmmoBox", room: "c9", x: 30.00, z: 26.57, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "chair-c9", name: "Chair", room: "c9", x: 30.15, z: 29.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "shelf-c10", name: "Bookshelf", room: "c10", x: 14.15, z: 25.50, w: 0.60, d: 3.00, h: 2.10, blocking: true },
  { id: "shelf-c10-2", name: "Bookshelf", room: "c10", x: 20.25, z: 25.50, w: 0.60, d: 3.00, h: 2.10, blocking: true },
  { id: "chair-c10", name: "Chair", room: "c10", x: 20.15, z: 29.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "counter-c11", name: "KitchenCounter", room: "c11", x: 18.20, z: 33.60, w: 0.65, d: 2.80, h: 1.00, blocking: true },
  { id: "table-c11", name: "Table", room: "c11", x: 14.30, z: 37.10, w: 2.40, d: 0.75, h: 0.80, blocking: true },
  { id: "ammo-c11", name: "AmmoBox", room: "c11", x: 12.15, z: 34.58, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "chair-c11", name: "Chair", room: "c11", x: 18.15, z: 37.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "armchair-c12", name: "Sofa", room: "c12", x: 35.05, z: 29.00, w: 0.80, d: 2.00, h: 1.00, blocking: true },
  { id: "ammo-c12", name: "AmmoBox", room: "c12", x: 34.95, z: 27.20, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "shelf-c13", name: "Bookshelf", room: "c13", x: 44.25, z: 27.50, w: 0.60, d: 3.00, h: 2.10, blocking: true },
  { id: "table-c13", name: "Table", room: "c13", x: 40.30, z: 31.10, w: 2.40, d: 0.75, h: 0.80, blocking: true },
  { id: "ammo-c13", name: "AmmoBox", room: "c13", x: 43.95, z: 30.95, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "counter-c14", name: "KitchenCounter", room: "c14", x: 36.15, z: 43.10, w: 0.65, d: 2.80, h: 1.00, blocking: true },
  { id: "chair-c14", name: "Chair", room: "c14", x: 39.17, z: 46.20, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "ammo-c14", name: "AmmoBox", room: "c14", x: 37.84, z: 46.00, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "table-c14", name: "Table", room: "c14", x: 36.20, z: 46.05, w: 0.75, d: 0.75, h: 0.80, blocking: true },
  { id: "wardrobe-c15", name: "Wardrobe", room: "c15", x: 48.15, z: 36.90, w: 0.65, d: 2.20, h: 2.10, blocking: true },
  { id: "ammo-c15", name: "AmmoBox", room: "c15", x: 54.00, z: 37.58, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "chair-c15", name: "Chair", room: "c15", x: 54.15, z: 40.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "ammo-c16", name: "AmmoBox", room: "c16", x: 59.15, z: 45.92, w: 0.85, d: 0.61, h: 0.70, blocking: true },
  { id: "wardrobe-c16", name: "Wardrobe", room: "c16", x: 64.20, z: 46.40, w: 0.65, d: 2.20, h: 2.10, blocking: true },
  { id: "counter-c16", name: "KitchenCounter", room: "c16", x: 60.60, z: 50.20, w: 2.80, d: 0.65, h: 1.00, blocking: true },
  { id: "chair-c16", name: "Chair", room: "c16", x: 64.15, z: 50.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "bed-c17", name: "Bed", room: "c17", x: 20.75, z: 42.70, w: 1.10, d: 2.60, h: 0.70, blocking: true },
  { id: "chair-c17", name: "Chair", room: "c17", x: 16.91, z: 46.20, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "ammo-c17", name: "AmmoBox", room: "c17", x: 20.95, z: 45.95, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "counter-c18", name: "KitchenCounter", room: "c18", x: 32.10, z: 54.20, w: 2.80, d: 0.65, h: 1.00, blocking: true },
  { id: "table-c18", name: "Table", room: "c18", x: 30.15, z: 50.80, w: 0.75, d: 2.40, h: 0.80, blocking: true },
  { id: "ammo-c18", name: "AmmoBox", room: "c18", x: 36.00, z: 51.58, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "chair-c18", name: "Chair", room: "c18", x: 36.15, z: 54.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "shelf-c19", name: "Bookshelf", room: "c19", x: 5.15, z: 50.50, w: 0.60, d: 3.00, h: 2.10, blocking: true },
  { id: "shelf-c19-2", name: "Bookshelf", room: "c19", x: 11.25, z: 50.50, w: 0.60, d: 3.00, h: 2.10, blocking: true },
  { id: "chair-c19", name: "Chair", room: "c19", x: 11.15, z: 54.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "shelf-c20", name: "Bookshelf", room: "c20", x: 60.50, z: 58.25, w: 3.00, d: 0.60, h: 2.10, blocking: true },
  { id: "chair-c20", name: "Chair", room: "c20", x: 65.15, z: 58.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "armchair-c21", name: "Sofa", room: "c21", x: 44.50, z: 68.05, w: 2.00, d: 0.80, h: 1.00, blocking: true },
  { id: "table-c21", name: "Table", room: "c21", x: 42.15, z: 64.80, w: 0.75, d: 2.40, h: 0.80, blocking: true },
  { id: "chair-c21", name: "Chair", room: "c21", x: 48.20, z: 65.67, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "ammo-c21", name: "AmmoBox", room: "c21", x: 47.95, z: 67.95, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "shelf-c22", name: "Bookshelf", room: "c22", x: 46.25, z: 70.50, w: 0.60, d: 3.00, h: 2.10, blocking: true },
  { id: "table-c22", name: "Table", room: "c22", x: 42.30, z: 74.10, w: 2.40, d: 0.75, h: 0.80, blocking: true },
  { id: "ammo-c22", name: "AmmoBox", room: "c22", x: 45.95, z: 73.95, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "bed-c23", name: "Bed", room: "c23", x: 63.75, z: 20.20, w: 1.10, d: 2.60, h: 0.70, blocking: true },
  { id: "chair-c23", name: "Chair", room: "c23", x: 59.91, z: 24.20, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "table-c23", name: "Table", room: "c23", x: 58.15, z: 20.30, w: 0.75, d: 2.40, h: 0.80, blocking: true },
  { id: "ammo-c23", name: "AmmoBox", room: "c23", x: 63.95, z: 23.95, w: 0.85, d: 0.85, h: 0.70, blocking: true },
  { id: "shelf-c24", name: "Bookshelf", room: "c24", x: 61.00, z: 36.25, w: 3.00, d: 0.60, h: 2.10, blocking: true },
  { id: "shelf-c24-2", name: "Bookshelf", room: "c24", x: 59.15, z: 32.50, w: 0.60, d: 3.00, h: 2.10, blocking: true },
  { id: "chair-c24", name: "Chair", room: "c24", x: 65.15, z: 36.15, w: 0.65, d: 0.65, h: 0.95, blocking: true },
  { id: "shelf-hall-w", name: "Bookshelf", room: "hall", x: 30.15, z: 6.40, w: 0.60, d: 2.20, h: 2.10, blocking: true },
  { id: "shelf-hall-e", name: "Bookshelf", room: "hall", x: 41.25, z: 6.40, w: 0.60, d: 2.20, h: 2.10, blocking: true },
  { id: "table-hall-w", name: "Table", room: "hall", x: 30.40, z: 13.15, w: 2.40, d: 0.70, h: 0.80, blocking: true },
  { id: "table-hall-e", name: "Table", room: "hall", x: 38.20, z: 13.15, w: 2.40, d: 0.70, h: 0.80, blocking: true },
  { id: "chair-corr1", name: "Chair", room: "corr1", x: 26.00, z: 9.05, w: 0.65, d: 0.55, h: 0.95, blocking: true },
  { id: "chair-corr13", name: "Chair", room: "corr13", x: 7.00, z: 21.40, w: 0.65, d: 0.55, h: 0.95, blocking: true },
  { id: "fridge-corr2", name: "Fridge", room: "corr2", x: 50.00, z: 10.40, w: 0.90, d: 0.55, h: 1.90, blocking: true },
  { id: "fridge-corr4", name: "Fridge", room: "corr4", x: 53.40, z: 20.00, w: 0.55, d: 0.90, h: 1.90, blocking: true },
  { id: "shelf-corr8", name: "Bookshelf", room: "corr8", x: 30.00, z: 34.40, w: 1.80, d: 0.55, h: 2.10, blocking: true },
  { id: "shelf-corr12", name: "Bookshelf", room: "corr12", x: 30.00, z: 61.05, w: 1.80, d: 0.55, h: 2.10, blocking: true },
  { id: "armchair-corr17", name: "Sofa", room: "corr17", x: 12.00, z: 30.05, w: 1.80, d: 0.60, h: 1.00, blocking: true },
  { id: "armchair-corr22", name: "Sofa", room: "corr22", x: 10.00, z: 56.35, w: 1.80, d: 0.60, h: 1.00, blocking: true },
  { id: "counter-corr19", name: "KitchenCounter", room: "corr19", x: 52.00, z: 42.40, w: 2.00, d: 0.55, h: 1.00, blocking: true },
  { id: "counter-corr23", name: "KitchenCounter", room: "corr23", x: 55.00, z: 61.05, w: 2.00, d: 0.55, h: 1.00, blocking: true },
  { id: "wardrobe-corr25", name: "Wardrobe", room: "corr25", x: 38.05, z: 65.00, w: 0.55, d: 1.60, h: 2.10, blocking: true },
  { id: "table-corr26-w", name: "Table", room: "corr26", x: 22.00, z: 21.05, w: 1.80, d: 0.55, h: 0.80, blocking: true },
  { id: "table-corr26-e", name: "Table", room: "corr26", x: 48.00, z: 22.40, w: 1.80, d: 0.55, h: 0.80, blocking: true },
];
export const ITEM_SPAWNS: ItemSpawnDef[] = [
  { id: "spawn-axe", type: "weapon", item: "axe", room: "c1", pos: { x: 23, y: 0.9, z: 6 } },
  { id: "spawn-handgun", type: "weapon", item: "handgun", room: "c9", pos: { x: 28, y: 0.9, z: 27 } },
  { id: "spawn-ammo-9mm", type: "ammo", item: "ammo-9mm", room: "c15", pos: { x: 51, y: 0.9, z: 38 } },
  { id: "spawn-crossbow", type: "weapon", item: "crossbow", room: "c21", pos: { x: 45, y: 0.9, z: 66 } },
  { id: "spawn-shotgun", type: "weapon", item: "shotgun", room: "c17", pos: { x: 18, y: 0.9, z: 44 } },
];
export const HIDING_SPOTS: HidingSpotDef[] = [
  { id: "hide-c3", kind: "wardrobe", room: "c3", pos: { x: 11.9, y: 0, z: 15 }, yaw: Math.PI / 2 },
  { id: "hide-c5", kind: "wardrobe", room: "c5", pos: { x: 8.9, y: 0, z: 24 }, yaw: Math.PI / 2 },
  { id: "hide-c7", kind: "wardrobe", room: "c7", pos: { x: 37.9, y: 0, z: 17 }, yaw: Math.PI / 2 },
  { id: "hide-c12", kind: "wardrobe", room: "c12", pos: { x: 32.9, y: 0, z: 30 }, yaw: Math.PI / 2 },
  { id: "hide-c17", kind: "wardrobe", room: "c17", pos: { x: 15.9, y: 0, z: 44 }, yaw: Math.PI / 2 },
  { id: "hide-c20", kind: "wardrobe", room: "c20", pos: { x: 58.9, y: 0, z: 56 }, yaw: Math.PI / 2 },
];
export interface PortalDef { id: string; label: string; a: { x: number; z: number }; b: { x: number; z: number }; oneWay?: boolean; enemyUsable?: boolean; lockedTool?: string }
export const PORTALS: PortalDef[] = [];
export const ZONE_NAMES: Record<string, string> = { ground: "地窖" };
