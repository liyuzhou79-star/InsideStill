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
export const FURNITURE: FurnitureDef[] = [
  { id: "shelf-c1", name: "Bookshelf", room: "c1", x: 20.3, z: 5, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c1", name: "Barrel", room: "c1", x: 24.8, z: 7.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c1", name: "Table", room: "c1", x: 22, z: 4.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c2", name: "Bookshelf", room: "c2", x: 45.3, z: 5, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c2", name: "Barrel", room: "c2", x: 50.8, z: 7.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c2", name: "Table", room: "c2", x: 47, z: 4.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c3", name: "Bookshelf", room: "c3", x: 11.3, z: 13, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c3", name: "Barrel", room: "c3", x: 16.8, z: 16.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c3", name: "Table", room: "c3", x: 13, z: 12.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c4", name: "Bookshelf", room: "c4", x: 7.3, z: 15, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c4", name: "Barrel", room: "c4", x: 9.8, z: 18.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c4", name: "Table", room: "c4", x: 8, z: 14.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c5", name: "Bookshelf", room: "c5", x: 8.3, z: 23, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c5", name: "Barrel", room: "c5", x: 11.8, z: 25.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c5", name: "Table", room: "c5", x: 9, z: 22.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c6", name: "Bookshelf", room: "c6", x: 6.3, z: 39, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c6", name: "Barrel", room: "c6", x: 10.8, z: 42.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c6", name: "Table", room: "c6", x: 8, z: 38.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c7", name: "Bookshelf", room: "c7", x: 37.3, z: 16, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c7", name: "Barrel", room: "c7", x: 41.8, z: 18.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c7", name: "Table", room: "c7", x: 39, z: 15.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c8", name: "Bookshelf", room: "c8", x: 27.3, z: 16, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c8", name: "Barrel", room: "c8", x: 31.8, z: 19.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c8", name: "Table", room: "c8", x: 29, z: 15.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c9", name: "Bookshelf", room: "c9", x: 26.3, z: 25, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c9", name: "Barrel", room: "c9", x: 29.8, z: 28.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c9", name: "Table", room: "c9", x: 27, z: 24.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c10", name: "Bookshelf", room: "c10", x: 14.3, z: 25, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c10", name: "Barrel", room: "c10", x: 19.8, z: 28.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c10", name: "Table", room: "c10", x: 16, z: 24.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c11", name: "Bookshelf", room: "c11", x: 12.3, z: 33, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c11", name: "Barrel", room: "c11", x: 17.8, z: 36.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c11", name: "Table", room: "c11", x: 14, z: 32.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c12", name: "Bookshelf", room: "c12", x: 32.3, z: 28, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c12", name: "Barrel", room: "c12", x: 34.8, z: 31.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c12", name: "Table", room: "c12", x: 33, z: 27.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c13", name: "Bookshelf", room: "c13", x: 38.3, z: 27, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c13", name: "Barrel", room: "c13", x: 43.8, z: 30.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c13", name: "Table", room: "c13", x: 40, z: 26.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c14", name: "Bookshelf", room: "c14", x: 36.3, z: 43, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c14", name: "Barrel", room: "c14", x: 41.8, z: 45.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c14", name: "Table", room: "c14", x: 38, z: 42.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c15", name: "Bookshelf", room: "c15", x: 48.3, z: 36, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c15", name: "Barrel", room: "c15", x: 53.8, z: 39.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c15", name: "Table", room: "c15", x: 50, z: 35.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c16", name: "Bookshelf", room: "c16", x: 59.3, z: 45, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c16", name: "Barrel", room: "c16", x: 63.8, z: 49.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c16", name: "Table", room: "c16", x: 61, z: 44.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c17", name: "Bookshelf", room: "c17", x: 15.3, z: 42, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c17", name: "Barrel", room: "c17", x: 20.8, z: 45.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c17", name: "Table", room: "c17", x: 17, z: 41.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c18", name: "Bookshelf", room: "c18", x: 30.3, z: 50, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c18", name: "Barrel", room: "c18", x: 35.8, z: 53.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c18", name: "Table", room: "c18", x: 32, z: 49.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c19", name: "Bookshelf", room: "c19", x: 5.3, z: 50, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c19", name: "Barrel", room: "c19", x: 10.8, z: 53.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c19", name: "Table", room: "c19", x: 7, z: 49.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c20", name: "Bookshelf", room: "c20", x: 58.3, z: 54, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c20", name: "Barrel", room: "c20", x: 64.8, z: 57.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c20", name: "Table", room: "c20", x: 61, z: 53.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c21", name: "Bookshelf", room: "c21", x: 42.3, z: 64, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c21", name: "Barrel", room: "c21", x: 47.8, z: 67.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c21", name: "Table", room: "c21", x: 44, z: 63.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c22", name: "Bookshelf", room: "c22", x: 40.3, z: 70, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c22", name: "Barrel", room: "c22", x: 45.8, z: 73.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c22", name: "Table", room: "c22", x: 42, z: 69.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c23", name: "Bookshelf", room: "c23", x: 58.3, z: 19, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c23", name: "Barrel", room: "c23", x: 63.8, z: 23.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c23", name: "Table", room: "c23", x: 60, z: 18.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c24", name: "Bookshelf", room: "c24", x: 59.3, z: 32, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c24", name: "Barrel", room: "c24", x: 64.8, z: 35.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c24", name: "Table", room: "c24", x: 61, z: 31.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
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
