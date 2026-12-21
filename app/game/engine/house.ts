/** Original single-floor cellar maze. Own geometry/materials/names. Find 8 books + 3 keys, open exit. */

export const GRID = 84; // v0.74 clean cellar: single floor, no stacked zones
export const HOUSE_OX = 4; // footprint offset inside the grid (cells)
export const HOUSE_OZ = 4;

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

export const ROOMS: RoomDef[] = [
  { id: "entry", name: "入口石室", rect: { x0: 0, z0: 36, x1: 11, z1: 47 }, floor: "concrete", wall: "concrete", lamps: [{ x: 5, z: 41, state: "flicker" }] },
  { id: "exit-hall", name: "出口石室", rect: { x0: 60, z0: 36, x1: 71, z1: 47 }, floor: "concrete", wall: "concrete", lamps: [{ x: 65, z: 41, state: "flicker" }] },
  { id: "c1", name: "北西藏书室", rect: { x0: 0, z0: 0, x1: 15, z1: 11 }, floor: "concrete", wall: "plaster", lamps: [{ x: 7, z: 5, state: "flicker" }] },
  { id: "c2", name: "北中藏书室", rect: { x0: 20, z0: 0, x1: 35, z1: 11 }, floor: "concrete", wall: "plaster", lamps: [{ x: 27, z: 5, state: "flicker" }] },
  { id: "c3", name: "北东藏书室", rect: { x0: 40, z0: 0, x1: 55, z1: 11 }, floor: "concrete", wall: "plaster", lamps: [{ x: 47, z: 5, state: "flicker" }] },
  { id: "c4", name: "东北角室", rect: { x0: 60, z0: 0, x1: 71, z1: 11 }, floor: "concrete", wall: "plaster", lamps: [{ x: 65, z: 5, state: "flicker" }] },
  { id: "c5", name: "中西酒窖", rect: { x0: 0, z0: 16, x1: 15, z1: 27 }, floor: "concrete", wall: "plaster", lamps: [{ x: 7, z: 21, state: "flicker" }] },
  { id: "c6", name: "中央藏书室", rect: { x0: 20, z0: 16, x1: 35, z1: 27 }, floor: "concrete", wall: "plaster", lamps: [{ x: 27, z: 21, state: "flicker" }] },
  { id: "c7", name: "中东储藏室", rect: { x0: 40, z0: 16, x1: 55, z1: 27 }, floor: "concrete", wall: "plaster", lamps: [{ x: 47, z: 21, state: "flicker" }] },
  { id: "c8", name: "东侧石室", rect: { x0: 60, z0: 16, x1: 71, z1: 27 }, floor: "concrete", wall: "plaster", lamps: [{ x: 65, z: 21, state: "flicker" }] },
  { id: "c9", name: "南西藏书室", rect: { x0: 16, z0: 36, x1: 31, z1: 47 }, floor: "concrete", wall: "plaster", lamps: [{ x: 23, z: 41, state: "flicker" }] },
  { id: "c10", name: "南中大厅", rect: { x0: 36, z0: 36, x1: 55, z1: 47 }, floor: "concrete", wall: "plaster", lamps: [{ x: 45, z: 41, state: "flicker" }] },
  { id: "v-west", name: "西纵廊", rect: { x0: 16, z0: 0, x1: 19, z1: 31 }, floor: "concrete", wall: "concrete", lamps: [{ x: 17, z: 15, state: "flicker" }] },
  { id: "v-mid", name: "中纵廊", rect: { x0: 36, z0: 0, x1: 39, z1: 31 }, floor: "concrete", wall: "concrete", lamps: [{ x: 37, z: 15, state: "flicker" }] },
  { id: "v-east", name: "东纵廊", rect: { x0: 56, z0: 0, x1: 59, z1: 47 }, floor: "concrete", wall: "concrete", lamps: [{ x: 57, z: 23, state: "flicker" }] },
  { id: "hn1", name: "北横廊西", rect: { x0: 0, z0: 12, x1: 15, z1: 15 }, floor: "concrete", wall: "concrete", lamps: [{ x: 7, z: 13, state: "flicker" }] },
  { id: "hn2", name: "北横廊中", rect: { x0: 20, z0: 12, x1: 35, z1: 15 }, floor: "concrete", wall: "concrete", lamps: [{ x: 27, z: 13, state: "flicker" }] },
  { id: "hn3", name: "北横廊东", rect: { x0: 40, z0: 12, x1: 55, z1: 15 }, floor: "concrete", wall: "concrete", lamps: [{ x: 47, z: 13, state: "flicker" }] },
  { id: "hn4", name: "北横廊角", rect: { x0: 60, z0: 12, x1: 71, z1: 15 }, floor: "concrete", wall: "concrete", lamps: [{ x: 65, z: 13, state: "flicker" }] },
  { id: "hm1", name: "中横廊西", rect: { x0: 0, z0: 28, x1: 15, z1: 31 }, floor: "concrete", wall: "concrete", lamps: [{ x: 7, z: 29, state: "flicker" }] },
  { id: "hm2", name: "中横廊中", rect: { x0: 20, z0: 28, x1: 35, z1: 31 }, floor: "concrete", wall: "concrete", lamps: [{ x: 27, z: 29, state: "flicker" }] },
  { id: "hm3", name: "中横廊东", rect: { x0: 40, z0: 28, x1: 55, z1: 31 }, floor: "concrete", wall: "concrete", lamps: [{ x: 47, z: 29, state: "flicker" }] },
  { id: "hs1", name: "南横廊", rect: { x0: 12, z0: 32, x1: 35, z1: 35 }, floor: "concrete", wall: "concrete", lamps: [{ x: 23, z: 33, state: "flicker" }] },
  { id: "hs2", name: "南横廊东", rect: { x0: 40, z0: 32, x1: 55, z1: 35 }, floor: "concrete", wall: "concrete", lamps: [{ x: 47, z: 33, state: "flicker" }] },
  { id: "entry-link", name: "入口短廊", rect: { x0: 12, z0: 36, x1: 15, z1: 47 }, floor: "concrete", wall: "concrete", lamps: [{ x: 13, z: 41, state: "flicker" }] },
];
export const LOCKED_ROOMS = ["c3", "c7", "c10"];
export const DOORWAYS: DoorwayDef[] = [
  { kind: "H", x: 6, z: 12, between: ["c1", "hn1"] },
  { kind: "V", x: 16, z: 5, between: ["c1", "v-west"] },
  { kind: "H", x: 26, z: 12, between: ["c2", "hn2"] },
  { kind: "V", x: 36, z: 5, between: ["c2", "v-mid"] },
  { kind: "H", x: 46, z: 12, between: ["c3", "hn3"] },
  { kind: "V", x: 56, z: 5, between: ["c3", "v-east"] },
  { kind: "H", x: 64, z: 12, between: ["c4", "hn4"] },
  { kind: "H", x: 6, z: 16, between: ["hn1", "c5"] },
  { kind: "H", x: 6, z: 28, between: ["c5", "hm1"] },
  { kind: "V", x: 16, z: 20, between: ["c5", "v-west"] },
  { kind: "H", x: 26, z: 16, between: ["hn2", "c6"] },
  { kind: "H", x: 26, z: 28, between: ["c6", "hm2"] },
  { kind: "V", x: 36, z: 20, between: ["c6", "v-mid"] },
  { kind: "H", x: 46, z: 16, between: ["hn3", "c7"] },
  { kind: "H", x: 46, z: 28, between: ["c7", "hm3"] },
  { kind: "V", x: 56, z: 20, between: ["c7", "v-east"] },
  { kind: "H", x: 64, z: 16, between: ["hn4", "c8"] },
  { kind: "V", x: 60, z: 20, between: ["v-east", "c8"] },
  { kind: "V", x: 16, z: 13, between: ["hn1", "v-west"] },
  { kind: "V", x: 20, z: 13, between: ["v-west", "hn2"] },
  { kind: "V", x: 36, z: 13, between: ["hn2", "v-mid"] },
  { kind: "V", x: 40, z: 13, between: ["v-mid", "hn3"] },
  { kind: "V", x: 56, z: 13, between: ["hn3", "v-east"] },
  { kind: "V", x: 60, z: 13, between: ["v-east", "hn4"] },
  { kind: "V", x: 16, z: 29, between: ["hm1", "v-west"] },
  { kind: "V", x: 20, z: 29, between: ["v-west", "hm2"] },
  { kind: "V", x: 36, z: 29, between: ["hm2", "v-mid"] },
  { kind: "V", x: 40, z: 29, between: ["v-mid", "hm3"] },
  { kind: "V", x: 56, z: 29, between: ["hm3", "v-east"] },
  { kind: "V", x: 12, z: 40, between: ["entry", "entry-link"] },
  { kind: "V", x: 16, z: 40, between: ["entry-link", "c9"] },
  { kind: "H", x: 13, z: 36, between: ["hs1", "entry-link"] },
  { kind: "H", x: 22, z: 36, between: ["hs1", "c9"] },
  { kind: "H", x: 46, z: 36, between: ["hs2", "c10"] },
  { kind: "V", x: 36, z: 40, between: ["c9", "c10"] },
  { kind: "V", x: 56, z: 40, between: ["c10", "v-east"] },
  { kind: "V", x: 60, z: 40, between: ["v-east", "exit-hall"] },
  { kind: "V", x: 56, z: 33, between: ["hs2", "v-east"] },
  { kind: "H", x: 26, z: 32, between: ["hm2", "hs1"] },
  { kind: "H", x: 46, z: 32, between: ["hm3", "hs2"] },
];
export const FRONT_DOOR = { cell: { x: 65, z: 47 }, facing: { x: 0, z: 1 } };
export const PLAYER_SPAWN = { x: 5, z: 44 };
export const ENTITY_SPAWN = { x: 47, z: 21 };
export const FURNITURE: FurnitureDef[] = [
  { id: "shelf-entry", name: "Bookshelf", room: "entry", x: 0.3, z: 37, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-entry", name: "Barrel", room: "entry", x: 9.8, z: 45.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-entry", name: "Table", room: "entry", x: 5, z: 36.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-exit-hall", name: "Bookshelf", room: "exit-hall", x: 60.3, z: 37, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-exit-hall", name: "Barrel", room: "exit-hall", x: 69.8, z: 45.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-exit-hall", name: "Table", room: "exit-hall", x: 65, z: 36.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c1", name: "Bookshelf", room: "c1", x: 0.3, z: 1, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c1", name: "Barrel", room: "c1", x: 13.8, z: 9.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c1", name: "Table", room: "c1", x: 7, z: 0.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c2", name: "Bookshelf", room: "c2", x: 20.3, z: 1, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c2", name: "Barrel", room: "c2", x: 33.8, z: 9.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c2", name: "Table", room: "c2", x: 27, z: 0.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c3", name: "Bookshelf", room: "c3", x: 40.3, z: 1, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c3", name: "Barrel", room: "c3", x: 53.8, z: 9.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c3", name: "Table", room: "c3", x: 47, z: 0.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c4", name: "Bookshelf", room: "c4", x: 60.3, z: 1, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c4", name: "Barrel", room: "c4", x: 69.8, z: 9.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c4", name: "Table", room: "c4", x: 65, z: 0.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c5", name: "Bookshelf", room: "c5", x: 0.3, z: 17, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c5", name: "Barrel", room: "c5", x: 13.8, z: 25.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c5", name: "Table", room: "c5", x: 7, z: 16.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c6", name: "Bookshelf", room: "c6", x: 20.3, z: 17, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c6", name: "Barrel", room: "c6", x: 33.8, z: 25.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c6", name: "Table", room: "c6", x: 27, z: 16.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c7", name: "Bookshelf", room: "c7", x: 40.3, z: 17, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c7", name: "Barrel", room: "c7", x: 53.8, z: 25.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c7", name: "Table", room: "c7", x: 47, z: 16.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c8", name: "Bookshelf", room: "c8", x: 60.3, z: 17, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c8", name: "Barrel", room: "c8", x: 69.8, z: 25.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c8", name: "Table", room: "c8", x: 65, z: 16.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c9", name: "Bookshelf", room: "c9", x: 16.3, z: 37, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c9", name: "Barrel", room: "c9", x: 29.8, z: 45.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c9", name: "Table", room: "c9", x: 23, z: 36.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
  { id: "shelf-c10", name: "Bookshelf", room: "c10", x: 36.3, z: 37, w: 0.6, d: 3.6, h: 2.1, blocking: true },
  { id: "barrel-c10", name: "Barrel", room: "c10", x: 53.8, z: 45.8, w: 0.9, d: 0.9, h: 1.1, blocking: true },
  { id: "table-c10", name: "Table", room: "c10", x: 45, z: 36.4, w: 2.2, d: 0.8, h: 0.8, blocking: true },
];
export const ITEM_SPAWNS: ItemSpawnDef[] = [
  { id: "spawn-axe", type: "weapon", item: "axe", room: "c5", pos: { x: 7, y: 0.9, z: 21 } },
  { id: "spawn-handgun", type: "weapon", item: "handgun", room: "c7", pos: { x: 47, y: 0.9, z: 21 } },
  { id: "spawn-ammo", type: "ammo", item: "ammo-9mm", room: "c10", pos: { x: 45, y: 0.9, z: 41 } },
];
export const HIDING_SPOTS: HidingSpotDef[] = [
  { id: "hide-c2", kind: "wardrobe", room: "c2", pos: { x: 20.9, y: 0, z: 3 }, yaw: Math.PI / 2 },
  { id: "hide-c6", kind: "wardrobe", room: "c6", pos: { x: 20.9, y: 0, z: 20 }, yaw: Math.PI / 2 },
  { id: "hide-c10", kind: "wardrobe", room: "c10", pos: { x: 36.9, y: 0, z: 40 }, yaw: Math.PI / 2 },
];
export interface PresetItem { item: string; room: string; pos: { x: number; y: number; z: number } }
export const ITEM_PRESETS: PresetItem[][] = [
  [
    { item: "book", room: "c1", pos: { x: 6, y: 0.9, z: 5 } },
    { item: "book", room: "c2", pos: { x: 26, y: 0.9, z: 6 } },
    { item: "book", room: "c3", pos: { x: 46, y: 0.9, z: 5 } },
    { item: "book", room: "c4", pos: { x: 64, y: 0.9, z: 6 } },
    { item: "book", room: "c5", pos: { x: 6, y: 0.9, z: 21 } },
    { item: "book", room: "c6", pos: { x: 26, y: 0.9, z: 22 } },
    { item: "book", room: "c7", pos: { x: 46, y: 0.9, z: 21 } },
    { item: "book", room: "c8", pos: { x: 64, y: 0.9, z: 22 } },
    { item: "brass-key", room: "c9", pos: { x: 21, y: 0.9, z: 43 } },
    { item: "bolt-cutters", room: "c10", pos: { x: 43, y: 0.9, z: 43 } },
    { item: "crowbar", room: "c6", pos: { x: 25, y: 0.9, z: 23 } },
    { item: "map", room: "entry", pos: { x: 5, y: 0.9, z: 40 } },
  ],
  [
    { item: "book", room: "c1", pos: { x: 7, y: 0.9, z: 5 } },
    { item: "book", room: "c2", pos: { x: 27, y: 0.9, z: 6 } },
    { item: "book", room: "c3", pos: { x: 47, y: 0.9, z: 5 } },
    { item: "book", room: "c4", pos: { x: 65, y: 0.9, z: 6 } },
    { item: "book", room: "c5", pos: { x: 7, y: 0.9, z: 21 } },
    { item: "book", room: "c6", pos: { x: 27, y: 0.9, z: 22 } },
    { item: "book", room: "c7", pos: { x: 47, y: 0.9, z: 21 } },
    { item: "book", room: "c8", pos: { x: 65, y: 0.9, z: 22 } },
    { item: "brass-key", room: "c9", pos: { x: 22, y: 0.9, z: 43 } },
    { item: "bolt-cutters", room: "c10", pos: { x: 44, y: 0.9, z: 43 } },
    { item: "crowbar", room: "c6", pos: { x: 26, y: 0.9, z: 23 } },
    { item: "map", room: "entry", pos: { x: 5, y: 0.9, z: 40 } },
  ],
  [
    { item: "book", room: "c1", pos: { x: 8, y: 0.9, z: 5 } },
    { item: "book", room: "c2", pos: { x: 28, y: 0.9, z: 6 } },
    { item: "book", room: "c3", pos: { x: 48, y: 0.9, z: 5 } },
    { item: "book", room: "c4", pos: { x: 66, y: 0.9, z: 6 } },
    { item: "book", room: "c5", pos: { x: 8, y: 0.9, z: 21 } },
    { item: "book", room: "c6", pos: { x: 28, y: 0.9, z: 22 } },
    { item: "book", room: "c7", pos: { x: 48, y: 0.9, z: 21 } },
    { item: "book", room: "c8", pos: { x: 66, y: 0.9, z: 22 } },
    { item: "brass-key", room: "c9", pos: { x: 23, y: 0.9, z: 43 } },
    { item: "bolt-cutters", room: "c10", pos: { x: 45, y: 0.9, z: 43 } },
    { item: "crowbar", room: "c6", pos: { x: 27, y: 0.9, z: 23 } },
    { item: "map", room: "entry", pos: { x: 5, y: 0.9, z: 40 } },
  ],
  [
    { item: "book", room: "c1", pos: { x: 6, y: 0.9, z: 5 } },
    { item: "book", room: "c2", pos: { x: 26, y: 0.9, z: 6 } },
    { item: "book", room: "c3", pos: { x: 46, y: 0.9, z: 5 } },
    { item: "book", room: "c4", pos: { x: 64, y: 0.9, z: 6 } },
    { item: "book", room: "c5", pos: { x: 6, y: 0.9, z: 21 } },
    { item: "book", room: "c6", pos: { x: 26, y: 0.9, z: 22 } },
    { item: "book", room: "c7", pos: { x: 46, y: 0.9, z: 21 } },
    { item: "book", room: "c8", pos: { x: 64, y: 0.9, z: 22 } },
    { item: "brass-key", room: "c9", pos: { x: 24, y: 0.9, z: 43 } },
    { item: "bolt-cutters", room: "c10", pos: { x: 46, y: 0.9, z: 43 } },
    { item: "crowbar", room: "c6", pos: { x: 28, y: 0.9, z: 23 } },
    { item: "map", room: "entry", pos: { x: 5, y: 0.9, z: 40 } },
  ],
  [
    { item: "book", room: "c1", pos: { x: 7, y: 0.9, z: 5 } },
    { item: "book", room: "c2", pos: { x: 27, y: 0.9, z: 6 } },
    { item: "book", room: "c3", pos: { x: 47, y: 0.9, z: 5 } },
    { item: "book", room: "c4", pos: { x: 65, y: 0.9, z: 6 } },
    { item: "book", room: "c5", pos: { x: 7, y: 0.9, z: 21 } },
    { item: "book", room: "c6", pos: { x: 27, y: 0.9, z: 22 } },
    { item: "book", room: "c7", pos: { x: 47, y: 0.9, z: 21 } },
    { item: "book", room: "c8", pos: { x: 65, y: 0.9, z: 22 } },
    { item: "brass-key", room: "c9", pos: { x: 25, y: 0.9, z: 43 } },
    { item: "bolt-cutters", room: "c10", pos: { x: 47, y: 0.9, z: 43 } },
    { item: "crowbar", room: "c6", pos: { x: 29, y: 0.9, z: 23 } },
    { item: "map", room: "entry", pos: { x: 5, y: 0.9, z: 40 } },
  ],
];
export interface PortalDef { id: string; label: string; a: { x: number; z: number }; b: { x: number; z: number }; oneWay?: boolean; enemyUsable?: boolean; lockedTool?: string }
export const PORTALS: PortalDef[] = [];
export const ZONE_NAMES: Record<string, string> = { ground: "地窖" };
