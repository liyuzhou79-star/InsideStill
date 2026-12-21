/**
 * THE HOUSE — fixed, hand-designed single-floor level (replaces the
 * procedural backrooms maze). Pure data + tiny coordinate helpers; no
 * three.js imports so later phases (items, hiding, AI) can consume the
 * plan without pulling in the renderer.
 *
 * Coordinate conventions
 * ----------------------
 * The plan is authored in HOUSE-LOCAL units: 1 unit = 1 grid cell = 1 m.
 * Origin is the NW corner of the house footprint; x grows east, z grows
 * south. The house is 60 x 44 m and sits inside a 64 x 64 cell grid at
 * offset (HOUSE_OX, HOUSE_OZ), so the footprint exactly covers world
 * x [-30, 30], z [-22, 22]. Everything outside the footprint is SOLID.
 *
 * Room rects are inclusive cell ranges: { x0, z0, x1, z1 }.
 * Doorways name a wall EDGE in house-local cells and clear a 2 m (2 cell)
 * opening in it:
 *   kind "V": vertical wall between (x-1,z) and (x,z) — clears z and z+1
 *   kind "H": horizontal wall between (x,z-1) and (x,z) — clears x and x+1
 *
 * Layout (60 wide x 44 deep):
 *
 *   z=0  ┌──────────┬─────────┬────────┬──────────────────┐
 *        │  garage  │ kitchen │ study  │     bedroom1     │
 *        │          ├─────────┼────────┤                  │
 *   z=10 │          │ dining  │ bed2   ├──────────┬───────┤
 *   z=12 │          │         │        │ bathroom │storage│
 *   z=19 ├──────────┴─────────┴────────┴──────────┴───────┤
 *        │                   hallway                      │
 *   z=22 ├──────────────┬────────────────┬────────────────┤
 *        │    living    │     foyer      │    bedroom3    │
 *   z=44 └──────────────┴──────front door┴────────────────┘
 */

export const GRID = 190; // v0.4: floors are zones in one big grid, linked by stair portals
export const HOUSE_OX = 2; // footprint offset inside the grid (cells)
export const HOUSE_OZ = 10;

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
  /** v0.4 floor zone: ground/upper/attic/basement/secret/backyard */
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
  // v0.2 redesign: varied sizes/shapes/entrances, loop routes, own layout.
  { id: "workshop", name: "工坊", rect: { x0: 0, z0: 0, x1: 7, z1: 8 }, floor: "concrete", wall: "concrete", lamps: [{ x: 4, z: 4, state: "flicker" }] },
  { id: "garage", name: "车库", rect: { x0: 8, z0: 0, x1: 13, z1: 18 }, floor: "concrete", wall: "concrete", lamps: [{ x: 10.5, z: 9, state: "on" }] },
  { id: "garage-south", name: "车库南段", rect: { x0: 0, z0: 9, x1: 7, z1: 18 }, floor: "concrete", wall: "concrete", lamps: [{ x: 4, z: 14, state: "off" }] },
  { id: "kitchen", name: "厨房", rect: { x0: 14, z0: 0, x1: 26, z1: 7 }, floor: "tile", wall: "tile", lamps: [{ x: 20, z: 3.5, state: "on" }] },
  { id: "dining", name: "餐厅", rect: { x0: 14, z0: 8, x1: 26, z1: 18 }, floor: "wood", wall: "wp-sage", lamps: [{ x: 20, z: 13, state: "on" }] },
  { id: "study", name: "书房", rect: { x0: 27, z0: 0, x1: 38, z1: 11 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 32.5, z: 5, state: "on" }] },
  { id: "bedroom2", name: "次卧", rect: { x0: 27, z0: 12, x1: 38, z1: 18 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 32.5, z: 15, state: "off" }] },
  { id: "bedroom1", name: "主卧", rect: { x0: 39, z0: 0, x1: 50, z1: 11 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 44, z: 5.5, state: "on" }] },
  { id: "dressing", name: "更衣间", rect: { x0: 51, z0: 0, x1: 59, z1: 5 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 55, z: 2.5, state: "off" }] },
  { id: "sewing", name: "缝纫间", rect: { x0: 51, z0: 6, x1: 59, z1: 11 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 55, z: 8.5, state: "flicker" }] },
  { id: "bathroom", name: "浴室", rect: { x0: 39, z0: 12, x1: 48, z1: 18 }, floor: "tile", wall: "tile", lamps: [{ x: 43.5, z: 15, state: "on" }] },
  { id: "storage", name: "储藏室", rect: { x0: 49, z0: 12, x1: 59, z1: 18 }, floor: "concrete", wall: "plaster", lamps: [{ x: 54, z: 15, state: "off" }] },
  { id: "hallway", name: "门厅走廊", rect: { x0: 0, z0: 19, x1: 59, z1: 21 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 8, z: 20, state: "on" }, { x: 52, z: 20, state: "on" }] },
  { id: "living", name: "客厅", rect: { x0: 0, z0: 22, x1: 13, z1: 43 }, floor: "wood", wall: "wp-blue", lamps: [{ x: 6.5, z: 32, state: "on" }] },
  { id: "sunroom", name: "阳光房", rect: { x0: 14, z0: 22, x1: 19, z1: 31 }, floor: "tile", wall: "wp-cream", lamps: [{ x: 16.5, z: 26, state: "flicker" }] },
  { id: "library", name: "藏书角", rect: { x0: 14, z0: 32, x1: 19, z1: 43 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 16.5, z: 37, state: "off" }] },
  { id: "foyer", name: "门厅", rect: { x0: 20, z0: 22, x1: 33, z1: 43 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 26.5, z: 33, state: "on" }] },
  { id: "cloakroom", name: "楼梯下储物间", rect: { x0: 34, z0: 22, x1: 39, z1: 29 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 36.5, z: 25, state: "off" }] },
  { id: "foyer-south", name: "门厅南段", rect: { x0: 34, z0: 30, x1: 39, z1: 43 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 36.5, z: 37, state: "on" }] },
  { id: "bedroom3", name: "客房", rect: { x0: 40, z0: 22, x1: 49, z1: 43 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 44.5, z: 32, state: "on" }] },
  { id: "nursery", name: "婴儿房", rect: { x0: 50, z0: 22, x1: 59, z1: 32 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 54.5, z: 27, state: "off" }] },
  { id: "closet", name: "储藏阁", rect: { x0: 50, z0: 33, x1: 59, z1: 43 }, floor: "concrete", wall: "plaster", lamps: [{ x: 54.5, z: 38, state: "off" }] },
  // ---- v0.4 upper floor (zone offset x+70) ----
  { id: "start-bedroom", name: "起始卧室", zone: "upper", rect: { x0: 70, z0: 0, x1: 81, z1: 11 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 75, z: 5, state: "on" }] },
  { id: "upper-bathroom", name: "浴室", zone: "upper", rect: { x0: 82, z0: 0, x1: 89, z1: 11 }, floor: "tile", wall: "tile", lamps: [{ x: 85, z: 5, state: "flicker" }] },
  { id: "upper-bedroom-a", name: "卧室1", zone: "upper", rect: { x0: 90, z0: 0, x1: 99, z1: 11 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 94, z: 5, state: "off" }] },
  { id: "walkin-closet", name: "步入式衣柜", zone: "upper", rect: { x0: 100, z0: 0, x1: 109, z1: 7 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 104, z: 3, state: "off" }] },
  { id: "bookshelf-room", name: "书架房", zone: "upper", rect: { x0: 100, z0: 8, x1: 109, z1: 15 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 104, z: 11, state: "flicker" }] },
  { id: "upper-landing", name: "上层平台", zone: "upper", rect: { x0: 70, z0: 12, x1: 99, z1: 15 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 80, z: 13, state: "on" }, { x: 94, z: 13, state: "off" }] },
  { id: "upper-bedroom-b", name: "卧室2", zone: "upper", rect: { x0: 70, z0: 16, x1: 83, z1: 27 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 76, z: 21, state: "on" }] },
  { id: "upper-study", name: "上层书房", zone: "upper", rect: { x0: 84, z0: 16, x1: 95, z1: 27 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 89, z: 21, state: "off" }] },
  { id: "upper-storage", name: "上层储藏", zone: "upper", rect: { x0: 96, z0: 16, x1: 109, z1: 27 }, floor: "concrete", wall: "plaster", lamps: [{ x: 102, z: 21, state: "off" }] },
  // ---- v0.4 attic (x+120) ----
  { id: "attic-mannequin", name: "模特房", zone: "attic", rect: { x0: 120, z0: 0, x1: 135, z1: 11 }, floor: "wood", wall: "plaster", lamps: [{ x: 127, z: 5, state: "flicker" }] },
  { id: "attic-nursery", name: "婴儿房", zone: "attic", rect: { x0: 136, z0: 0, x1: 151, z1: 11 }, floor: "wood", wall: "plaster", lamps: [{ x: 143, z: 5, state: "off" }] },
  { id: "attic-jail", name: "牢房", zone: "attic", rect: { x0: 120, z0: 12, x1: 133, z1: 23 }, floor: "concrete", wall: "concrete", lamps: [{ x: 126, z: 17, state: "off" }] },
  { id: "attic-special", name: "特殊房", zone: "attic", rect: { x0: 134, z0: 12, x1: 143, z1: 23 }, floor: "wood", wall: "plaster", lamps: [{ x: 138, z: 17, state: "on" }] },
  { id: "attic-hall", name: "阁楼走廊", zone: "attic", rect: { x0: 144, z0: 12, x1: 151, z1: 23 }, floor: "wood", wall: "plaster", lamps: [{ x: 147, z: 17, state: "flicker" }] },
  // ---- v0.4 basement (x+70,z+36) ----
  { id: "basement-dirt", name: "土房", zone: "basement", rect: { x0: 70, z0: 36, x1: 81, z1: 47 }, floor: "concrete", wall: "concrete", lamps: [{ x: 75, z: 41, state: "flicker" }] },
  { id: "basement-garage", name: "车库", zone: "basement", rect: { x0: 82, z0: 36, x1: 95, z1: 51 }, floor: "concrete", wall: "concrete", lamps: [{ x: 88, z: 43, state: "on" }] },
  { id: "basement-sauna", name: "桑拿房", zone: "basement", rect: { x0: 96, z0: 36, x1: 109, z1: 47 }, floor: "tile", wall: "tile", lamps: [{ x: 102, z: 41, state: "off" }] },
  { id: "basement-hall", name: "地下室主体", zone: "basement", rect: { x0: 70, z0: 48, x1: 81, z1: 63 }, floor: "concrete", wall: "concrete", lamps: [{ x: 75, z: 55, state: "on" }] },
  { id: "basement-tunnel", name: "棚屋隧道", zone: "basement", rect: { x0: 82, z0: 52, x1: 95, z1: 63 }, floor: "concrete", wall: "concrete", lamps: [{ x: 88, z: 57, state: "off" }] },
  { id: "basement-cellar", name: "地窖", zone: "basement", rect: { x0: 96, z0: 48, x1: 109, z1: 63 }, floor: "concrete", wall: "concrete", lamps: [{ x: 102, z: 55, state: "flicker" }] },
  // ---- v0.4 secret area (x+120,z+36) ----
  { id: "secret-top", name: "秘密区顶层", zone: "secret", rect: { x0: 120, z0: 36, x1: 143, z1: 45 }, floor: "wood", wall: "wp-green", lamps: [{ x: 131, z: 40, state: "flicker" }] },
  { id: "secret-mid", name: "秘密区中层", zone: "secret", rect: { x0: 120, z0: 46, x1: 131, z1: 59 }, floor: "wood", wall: "wp-green", lamps: [{ x: 125, z: 52, state: "off" }] },
  { id: "secret-closet", name: "隐藏柜", zone: "secret", rect: { x0: 132, z0: 46, x1: 143, z1: 52 }, floor: "wood", wall: "wp-green", lamps: [{ x: 137, z: 49, state: "off" }] },
  { id: "secret-meat", name: "肉房", zone: "secret", rect: { x0: 132, z0: 53, x1: 143, z1: 59 }, floor: "tile", wall: "tile", lamps: [{ x: 137, z: 56, state: "flicker" }] },
  // ---- v0.4 backyard (z+52) ----
  { id: "backyard", name: "后院", zone: "backyard", rect: { x0: 0, z0: 52, x1: 19, z1: 71 }, floor: "concrete", wall: "plaster", lamps: [{ x: 10, z: 61, state: "on" }] },
  { id: "shed", name: "棚屋", zone: "backyard", rect: { x0: 20, z0: 52, x1: 29, z1: 63 }, floor: "wood", wall: "plaster", lamps: [{ x: 24, z: 57, state: "off" }] },
  { id: "shed-tunnel", name: "棚屋隧道口", zone: "backyard", rect: { x0: 20, z0: 64, x1: 29, z1: 71 }, floor: "concrete", wall: "concrete", lamps: [{ x: 24, z: 67, state: "off" }] },
  // ---- v0.13 sewer (x+120,z+64) own layout ----
  { id: "sewer-entry", name: "地窖入口", zone: "sewer", rect: { x0: 120, z0: 64, x1: 129, z1: 75 }, floor: "concrete", wall: "concrete", lamps: [{ x: 124, z: 69, state: "flicker" }] },
  { id: "sewer-pipe", name: "管道房", zone: "sewer", rect: { x0: 130, z0: 64, x1: 143, z1: 75 }, floor: "concrete", wall: "concrete", lamps: [{ x: 136, z: 69, state: "on" }] },
  { id: "sewer-cupboard-a", name: "柜子小房甲", zone: "sewer", rect: { x0: 144, z0: 64, x1: 151, z1: 73 }, floor: "tile", wall: "tile", lamps: [{ x: 147, z: 68, state: "off" }] },
  { id: "sewer-hall", name: "地窖环路走廊", zone: "sewer", rect: { x0: 120, z0: 76, x1: 143, z1: 79 }, floor: "concrete", wall: "concrete", lamps: [{ x: 131, z: 77, state: "flicker" }] },
  { id: "sewer-crank", name: "摇柄隧道", zone: "sewer", rect: { x0: 144, z0: 74, x1: 151, z1: 83 }, floor: "concrete", wall: "concrete", lamps: [{ x: 147, z: 78, state: "off" }] },
  { id: "sewer-chest", name: "宝箱房", zone: "sewer", rect: { x0: 120, z0: 80, x1: 131, z1: 91 }, floor: "concrete", wall: "concrete", lamps: [{ x: 125, z: 85, state: "on" }] },
  { id: "sewer-drain", name: "排水道", zone: "sewer", rect: { x0: 132, z0: 80, x1: 143, z1: 91 }, floor: "tile", wall: "tile", lamps: [{ x: 137, z: 85, state: "flicker" }] },
  { id: "sewer-cupboard-b", name: "柜子小房乙", zone: "sewer", rect: { x0: 144, z0: 84, x1: 151, z1: 91 }, floor: "tile", wall: "tile", lamps: [{ x: 147, z: 87, state: "off" }] },
];

/* ------------------------------ doorways ------------------------------ */
// Every room has at least one doorway; key rooms have two or more so
// chases can loop (garage 3, dining 3, master bedroom 3, living 3, foyer 4).

export const DOORWAYS: DoorwayDef[] = [
  // north wing — entrances at varied positions, loops everywhere
  { kind: "V", x: 8, z: 3, between: ["workshop", "garage"] },
  { kind: "H", x: 2, z: 9, between: ["workshop", "garage-south"] },
  { kind: "V", x: 8, z: 13, between: ["garage-south", "garage"] },
  { kind: "V", x: 14, z: 3, between: ["garage", "kitchen"] },
  { kind: "V", x: 14, z: 14, between: ["garage", "dining"] },
  { kind: "V", x: 27, z: 5, between: ["kitchen", "study"] },
  { kind: "V", x: 27, z: 14, between: ["dining", "bedroom2"] },
  { kind: "H", x: 17, z: 8, between: ["kitchen", "dining"] },
  { kind: "H", x: 33, z: 12, between: ["study", "bedroom2"] },
  { kind: "V", x: 39, z: 8, between: ["study", "bedroom1"] },
  { kind: "V", x: 51, z: 2, between: ["bedroom1", "dressing"] },
  { kind: "V", x: 51, z: 8, between: ["bedroom1", "sewing"] },
  { kind: "H", x: 54, z: 6, between: ["dressing", "sewing"] },
  { kind: "H", x: 42, z: 12, between: ["bedroom1", "bathroom"] },
  { kind: "H", x: 53, z: 12, between: ["sewing", "storage"] },
  { kind: "H", x: 4, z: 19, between: ["garage-south", "hallway"] },
  { kind: "H", x: 10, z: 19, between: ["garage", "hallway"] },
  { kind: "H", x: 21, z: 19, between: ["dining", "hallway"] },
  { kind: "H", x: 29, z: 19, between: ["bedroom2", "hallway"] },
  { kind: "H", x: 44, z: 19, between: ["bathroom", "hallway"] },
  { kind: "H", x: 55, z: 19, between: ["storage", "hallway"] },
  // south wing
  { kind: "H", x: 5, z: 22, between: ["hallway", "living"] },
  { kind: "H", x: 15, z: 22, between: ["hallway", "sunroom"] },
  { kind: "H", x: 23, z: 22, between: ["hallway", "foyer"] },
  { kind: "H", x: 36, z: 22, between: ["hallway", "cloakroom"] },
  { kind: "H", x: 44, z: 22, between: ["hallway", "bedroom3"] },
  { kind: "H", x: 53, z: 22, between: ["hallway", "nursery"] },
  { kind: "V", x: 14, z: 25, between: ["living", "sunroom"] },
  { kind: "V", x: 14, z: 37, between: ["living", "library"] },
  { kind: "H", x: 15, z: 32, between: ["sunroom", "library"] },
  { kind: "V", x: 20, z: 24, between: ["sunroom", "foyer"] },
  { kind: "V", x: 20, z: 39, between: ["library", "foyer"] },
  { kind: "V", x: 34, z: 24, between: ["foyer", "cloakroom"] },
  { kind: "H", x: 35, z: 30, between: ["cloakroom", "foyer-south"] },
  { kind: "V", x: 34, z: 37, between: ["foyer", "foyer-south"] },
  { kind: "V", x: 40, z: 25, between: ["cloakroom", "bedroom3"] },
  { kind: "V", x: 40, z: 38, between: ["foyer-south", "bedroom3"] },
  { kind: "V", x: 50, z: 26, between: ["bedroom3", "nursery"] },
  { kind: "V", x: 50, z: 37, between: ["bedroom3", "closet"] },
  { kind: "H", x: 53, z: 33, between: ["nursery", "closet"] },
  // v0.4 upper
  { kind: "H", x: 74, z: 12, between: ["start-bedroom", "upper-landing"] },
  { kind: "H", x: 84, z: 12, between: ["upper-bathroom", "upper-landing"] },
  { kind: "H", x: 93, z: 12, between: ["upper-bedroom-a", "upper-landing"] },
  { kind: "V", x: 100, z: 3, between: ["upper-bedroom-a", "walkin-closet"] },
  { kind: "H", x: 103, z: 8, between: ["walkin-closet", "bookshelf-room"] },
  { kind: "V", x: 100, z: 12, between: ["upper-landing", "bookshelf-room"] },
  { kind: "H", x: 75, z: 16, between: ["upper-landing", "upper-bedroom-b"] },
  { kind: "H", x: 88, z: 16, between: ["upper-landing", "upper-study"] },
  { kind: "H", x: 101, z: 16, between: ["bookshelf-room", "upper-storage"] },
  { kind: "V", x: 84, z: 20, between: ["upper-bedroom-b", "upper-study"] },
  { kind: "V", x: 96, z: 20, between: ["upper-study", "upper-storage"] },
  // v0.4 attic
  { kind: "V", x: 136, z: 4, between: ["attic-mannequin", "attic-nursery"] },
  { kind: "H", x: 124, z: 12, between: ["attic-mannequin", "attic-jail"] },
  { kind: "H", x: 137, z: 12, between: ["attic-nursery", "attic-special"] },
  { kind: "V", x: 134, z: 16, between: ["attic-jail", "attic-special"] },
  { kind: "V", x: 144, z: 16, between: ["attic-special", "attic-hall"] },
  { kind: "H", x: 146, z: 12, between: ["attic-nursery", "attic-hall"] },
  // v0.4 basement
  { kind: "V", x: 82, z: 40, between: ["basement-dirt", "basement-garage"] },
  { kind: "V", x: 96, z: 40, between: ["basement-garage", "basement-sauna"] },
  { kind: "H", x: 74, z: 48, between: ["basement-dirt", "basement-hall"] },
  { kind: "H", x: 87, z: 52, between: ["basement-garage", "basement-tunnel"] },
  { kind: "H", x: 101, z: 48, between: ["basement-sauna", "basement-cellar"] },
  { kind: "V", x: 82, z: 56, between: ["basement-hall", "basement-tunnel"] },
  { kind: "V", x: 96, z: 56, between: ["basement-tunnel", "basement-cellar"] },
  // v0.4 secret
  { kind: "H", x: 124, z: 46, between: ["secret-top", "secret-mid"] },
  { kind: "H", x: 136, z: 46, between: ["secret-top", "secret-closet"] },
  { kind: "V", x: 132, z: 48, between: ["secret-mid", "secret-closet"] },
  { kind: "H", x: 136, z: 53, between: ["secret-closet", "secret-meat"] },
  { kind: "V", x: 132, z: 55, between: ["secret-mid", "secret-meat"] },
  // v0.4 backyard
  { kind: "V", x: 20, z: 56, between: ["backyard", "shed"] },
  { kind: "H", x: 23, z: 64, between: ["shed", "shed-tunnel"] },

  { kind: "V", x: 130, z: 68, between: ["sewer-entry", "sewer-pipe"] },
  { kind: "V", x: 144, z: 67, between: ["sewer-pipe", "sewer-cupboard-a"] },
  { kind: "H", x: 124, z: 76, between: ["sewer-entry", "sewer-hall"] },
  { kind: "H", x: 136, z: 76, between: ["sewer-pipe", "sewer-hall"] },
  { kind: "H", x: 147, z: 74, between: ["sewer-cupboard-a", "sewer-crank"] },
  { kind: "H", x: 124, z: 80, between: ["sewer-hall", "sewer-chest"] },
  { kind: "H", x: 136, z: 80, between: ["sewer-hall", "sewer-drain"] },
  { kind: "V", x: 132, z: 84, between: ["sewer-chest", "sewer-drain"] },
  { kind: "V", x: 144, z: 87, between: ["sewer-drain", "sewer-cupboard-b"] },
  { kind: "H", x: 147, z: 84, between: ["sewer-crank", "sewer-cupboard-b"] },
];

/**
 * The front door: on the foyer's south wall, centered on cells x=29..30.
 * It stays a WALL (locked) — this only tells the Level where to build the
 * door mesh. `cell` is the foyer cell touching the door, `facing` points
 * outward (south).
 */
export const FRONT_DOOR = {
  cell: { x: 29, z: 43 },
  facing: { x: 0, z: 1 },
};

/** Player spawn: mid-foyer, facing the house interior. */
export const PLAYER_SPAWN = { x: 75, z: 5 }; // v0.4 wake up in upper starting bedroom
/** Entity spawn: deep in the garage, diagonally opposite the foyer. */
export const ENTITY_SPAWN = { x: 75, z: 42 }; // v0.4 she starts in the basement dirt room

/* ------------------------------ furniture ------------------------------ */
// Placeholder colliders + boxes; GLTF models replace these in a later
// phase via the stable `id` keys.

export const FURNITURE: FurnitureDef[] = [
  // garage
  { id: "workbench", name: "工作台", room: "workshop", x: 0.4, z: 0.4, w: 4.2, d: 1.2, h: 0.95, blocking: true },
  { id: "garage-shelf", name: "Metal Shelf", room: "garage", x: 12.6, z: 5, w: 1.2, d: 4, h: 1.8, blocking: true },
  { id: "tool-cabinet", name: "工具柜", room: "workshop", x: 0.3, z: 5, w: 0.9, d: 3, h: 1.6, blocking: true },
  { id: "car", name: "旧车", room: "garage-south", x: 1.5, z: 11.5, w: 4.6, d: 1.9, h: 1.35, blocking: true },
  { id: "tires", name: "Tire Stack", room: "garage", x: 12.5, z: 14.5, w: 1.1, d: 1.1, h: 0.8, blocking: true },
  { id: "garage-crates", name: "木箱", room: "garage-south", x: 0.4, z: 15, w: 1.4, d: 1.4, h: 0.9, blocking: true },
  // kitchen
  { id: "kitchen-counter", name: "Kitchen Counter", room: "kitchen", x: 14.3, z: 0.3, w: 12.4, d: 0.9, h: 0.95, blocking: true },
  { id: "fridge", name: "冰箱", room: "kitchen", x: 25.9, z: 5.5, w: 0.9, d: 0.9, h: 1.9, blocking: true },
  // dining
  { id: "dining-table", name: "Dining Table", room: "dining", x: 17.5, z: 12.5, w: 5, d: 1.8, h: 0.78, blocking: true },
  { id: "dining-chair-1", name: "Chair", room: "dining", x: 18.5, z: 11.95, w: 0.5, d: 0.5, h: 1, blocking: true },
  { id: "dining-chair-2", name: "Chair", room: "dining", x: 21, z: 11.95, w: 0.5, d: 0.5, h: 1, blocking: true },
  { id: "dining-chair-3", name: "Chair", room: "dining", x: 18.5, z: 14.15, w: 0.5, d: 0.5, h: 1, blocking: true },
  { id: "dining-chair-4", name: "Chair", room: "dining", x: 21, z: 14.15, w: 0.5, d: 0.5, h: 1, blocking: true },
  { id: "sideboard", name: "Sideboard", room: "dining", x: 14.3, z: 15.5, w: 0.7, d: 3, h: 1.1, blocking: true },
  // study
  { id: "study-desk", name: "Desk", room: "study", x: 31, z: 0.4, w: 2.6, d: 1.2, h: 0.78, blocking: true },
  { id: "study-bookshelf-a", name: "Bookshelf", room: "study", x: 27.3, z: 6.5, w: 0.6, d: 3, h: 2.1, blocking: true },
  { id: "study-bookshelf-b", name: "Bookshelf", room: "study", x: 37.4, z: 2, w: 0.6, d: 3, h: 2.1, blocking: true },
  { id: "study-armchair", name: "Armchair", room: "study", x: 27.4, z: 9.6, w: 1.1, d: 1.1, h: 0.9, blocking: true },
  // master bedroom
  { id: "bed1-bed", name: "Double Bed", room: "bedroom1", x: 47.6, z: 0.4, w: 2.2, d: 3.4, h: 0.6, blocking: true },
  { id: "bed1-nightstand", name: "Nightstand", room: "bedroom1", x: 46.4, z: 0.4, w: 0.9, d: 0.9, h: 0.6, blocking: true },
  { id: "bed1-wardrobe", name: "衣柜", room: "dressing", x: 57.6, z: 0.4, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "bed1-dresser", name: "梳妆台", room: "dressing", x: 52, z: 0.4, w: 2.4, d: 0.7, h: 0.95, blocking: true },
  // bathroom
  { id: "bathtub", name: "Bathtub", room: "bathroom", x: 39.3, z: 15.5, w: 1.1, d: 2.2, h: 0.6, blocking: true },
  { id: "bath-sink", name: "Sink Cabinet", room: "bathroom", x: 39.5, z: 12.3, w: 1.1, d: 0.6, h: 0.85, blocking: true },
  { id: "toilet", name: "Toilet", room: "bathroom", x: 45.5, z: 12.3, w: 0.55, d: 0.75, h: 0.75, blocking: true },
  // storage
  { id: "storage-shelf-a", name: "Shelf", room: "storage", x: 49.3, z: 12.4, w: 0.8, d: 4, h: 1.9, blocking: true },
  { id: "storage-crates", name: "Crates", room: "storage", x: 49.4, z: 17.2, w: 1.4, d: 1.4, h: 0.9, blocking: true },
  { id: "storage-wardrobe", name: "Wardrobe", room: "storage", x: 58.2, z: 15.5, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  // bedroom 2
  { id: "bed2-bed", name: "Bed", room: "bedroom2", x: 35.6, z: 12.4, w: 2.2, d: 3.2, h: 0.6, blocking: true },
  { id: "bed2-wardrobe", name: "Wardrobe", room: "bedroom2", x: 27.3, z: 15.8, w: 1.3, d: 2.2, h: 2.2, blocking: true },
  { id: "bed2-desk", name: "Desk", room: "bedroom2", x: 34.5, z: 17.3, w: 2.4, d: 0.8, h: 0.78, blocking: true },
  // bedroom 3
  { id: "bed3-bed", name: "Double Bed", room: "bedroom3", x: 46.6, z: 22.4, w: 2.4, d: 3.4, h: 0.6, blocking: true },
  { id: "bed3-wardrobe-a", name: "Wardrobe", room: "bedroom3", x: 40.3, z: 40.5, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "bed3-wardrobe-b", name: "衣柜", room: "closet", x: 57.6, z: 40.5, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "bed3-dresser", name: "梳妆台", room: "nursery", x: 52, z: 22.4, w: 2.4, d: 0.7, h: 0.95, blocking: true },
  { id: "bed3-armchair", name: "Armchair", room: "bedroom3", x: 40.4, z: 22.4, w: 1.1, d: 1.1, h: 0.9, blocking: true },
  // living room
  { id: "sofa", name: "沙发", room: "living", x: 0.4, z: 37, w: 1.6, d: 4.5, h: 0.85, blocking: true },
  { id: "tv-stand", name: "TV Stand", room: "living", x: 3, z: 22.4, w: 3, d: 0.6, h: 0.6, blocking: true },
  { id: "living-bookshelf", name: "书架", room: "library", x: 18.4, z: 36, w: 0.6, d: 4, h: 2, blocking: true },
  { id: "living-armchair", name: "扶手椅", room: "living", x: 12.5, z: 22.4, w: 1.1, d: 1.1, h: 0.9, blocking: true },
  { id: "fireplace", name: "Fireplace", room: "living", x: 0.2, z: 33, w: 0.8, d: 3, h: 1.3, blocking: true },
  // hallway
  // foyer
  { id: "foyer-bench", name: "Bench", room: "foyer", x: 20.4, z: 34, w: 0.8, d: 2.6, h: 0.5, blocking: true },
  { id: "foyer-console", name: "玄关桌", room: "foyer-south", x: 38.4, z: 37, w: 0.6, d: 2.4, h: 0.85, blocking: true },
  // v0.2 new spaces furniture
  { id: "sunroom-plants", name: "花架", room: "sunroom", x: 14.3, z: 22.4, w: 0.7, d: 3, h: 1.1, blocking: true },
  { id: "library-desk", name: "写字台", room: "library", x: 14.4, z: 41.5, w: 2.4, d: 0.9, h: 0.78, blocking: true },
  { id: "cloak-bench", name: "衣帽凳", room: "cloakroom", x: 34.4, z: 27.5, w: 2.6, d: 0.7, h: 0.55, blocking: true },
  { id: "cloak-rack", name: "衣帽架", room: "cloakroom", x: 38.3, z: 22.4, w: 0.7, d: 2.4, h: 1.8, blocking: true },
  { id: "nursery-crib", name: "婴儿床", room: "nursery", x: 55, z: 23, w: 2.2, d: 1.4, h: 0.9, blocking: true },
  { id: "closet-boxes", name: "纸箱堆", room: "closet", x: 50.5, z: 34, w: 2, d: 1.6, h: 1.2, blocking: true },
  { id: "sewing-table", name: "缝纫机台", room: "sewing", x: 55, z: 6.4, w: 2.2, d: 0.9, h: 0.8, blocking: true },
  { id: "dressing-mirror", name: "穿衣镜", room: "dressing", x: 51.3, z: 3.5, w: 0.5, d: 1.6, h: 1.9, blocking: true },
  { id: "workshop-shelf", name: "零件架", room: "workshop", x: 6.9, z: 3.5, w: 0.8, d: 3, h: 1.8, blocking: true },
  { id: "start-bed", name: "起始床", room: "start-bedroom", x: 71, z: 1, w: 2.2, d: 3.4, h: 0.6, blocking: true },
  { id: "start-wardrobe", name: "衣柜", room: "start-bedroom", x: 79.6, z: 0.4, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "upper-bath-tub", name: "浴缸", room: "upper-bathroom", x: 82.3, z: 8, w: 1.1, d: 2.2, h: 0.6, blocking: true },
  { id: "upper-a-bed", name: "床", room: "upper-bedroom-a", x: 97.6, z: 0.4, w: 2.2, d: 3.2, h: 0.6, blocking: true },
  { id: "walkin-rack", name: "衣架", room: "walkin-closet", x: 107.6, z: 0.4, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "bookshelf-big", name: "大书架", room: "bookshelf-room", x: 100.3, z: 9, w: 0.6, d: 4, h: 2.2, blocking: true },
  { id: "upper-b-bed", name: "床", room: "upper-bedroom-b", x: 71, z: 17, w: 2.2, d: 3.2, h: 0.6, blocking: true },
  { id: "upper-b-wardrobe", name: "衣柜", room: "upper-bedroom-b", x: 81.6, z: 17, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "attic-chest", name: "阁楼箱子", room: "attic-mannequin", x: 133, z: 0.4, w: 1.6, d: 1.1, h: 0.9, blocking: true },
  { id: "attic-crib", name: "婴儿床", room: "attic-nursery", x: 143, z: 1, w: 2.2, d: 1.4, h: 0.9, blocking: true },
  { id: "attic-mannequin-1", name: "模特", room: "attic-mannequin", x: 127.7, z: 5.2, w: 0.6, d: 0.6, h: 1.7, blocking: true },
  { id: "attic-mannequin-2", name: "模特", room: "attic-mannequin", x: 120.4, z: 0.4, w: 0.6, d: 0.6, h: 1.7, blocking: true },
  { id: "basement-crates", name: "木箱", room: "basement-dirt", x: 70.4, z: 36.4, w: 1.6, d: 1.6, h: 1, blocking: true },
  { id: "basement-wardrobe", name: "旧衣柜", room: "basement-hall", x: 70.3, z: 60, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "sauna-bench", name: "桑拿长椅", room: "basement-sauna", x: 97, z: 36.4, w: 4, d: 0.8, h: 0.6, blocking: true },
  { id: "secret-weapon-cabinet", name: "武器柜", room: "secret-top", x: 141.6, z: 36.4, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "secret-hidden-wardrobe", name: "隐藏衣柜", room: "secret-closet", x: 141.6, z: 46.4, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "shed-shelf", name: "棚屋架子", room: "shed", x: 27.6, z: 52.4, w: 1.2, d: 3, h: 1.8, blocking: true },
  { id: "backyard-crates", name: "院子木箱", room: "backyard", x: 0.4, z: 52.4, w: 1.6, d: 1.6, h: 1, blocking: true },

  // v0.62 reference furniture: kinds/proportions/wall placement per
  // HOUSE-3D-REFERENCE.md; clean CC-BY models swap in by id keyword.
  { id: "start-table", name: "小桌", room: "start-bedroom", x: 76.5, z: 0.4, w: 1.4, d: 0.8, h: 0.78, blocking: true },
  { id: "upper-bath-wardrobe", name: "浴室柜", room: "upper-bathroom", x: 88.4, z: 0.4, w: 1.2, d: 2, h: 2, blocking: true },
  { id: "upper-a-wardrobe", name: "衣柜", room: "upper-bedroom-a", x: 90.3, z: 8.5, w: 1.3, d: 2.2, h: 2.2, blocking: true },
  { id: "upper-a-table", name: "抽屉桌", room: "upper-bedroom-a", x: 93, z: 0.4, w: 1.8, d: 0.8, h: 0.8, blocking: true },
  { id: "upper-b-table", name: "书桌", room: "upper-bedroom-b", x: 76, z: 26.2, w: 2.2, d: 0.8, h: 0.78, blocking: true },
  { id: "upper-b-chair", name: "椅子", room: "upper-bedroom-b", x: 76.8, z: 25.4, w: 0.5, d: 0.5, h: 1, blocking: true },
  { id: "walkin-bookshelf", name: "架子", room: "walkin-closet", x: 100.3, z: 0.4, w: 0.6, d: 3.4, h: 2, blocking: true },
  { id: "foyer-wardrobe", name: "门厅柜", room: "foyer", x: 20.3, z: 40.5, w: 1.3, d: 2.2, h: 2.2, blocking: true },
  { id: "kitchen-table", name: "厨房小桌", room: "kitchen", x: 24.5, z: 0.4, w: 1.6, d: 0.8, h: 0.8, blocking: true },
  { id: "dining-wardrobe", name: "展示柜", room: "dining", x: 25.4, z: 15.5, w: 1.2, d: 2.4, h: 2.1, blocking: true },
  { id: "living-table", name: "茶几桌", room: "living", x: 0.4, z: 29, w: 1.6, d: 0.9, h: 0.6, blocking: true },
  { id: "study-table", name: "书房桌", room: "study", x: 35, z: 10.2, w: 2.2, d: 0.8, h: 0.78, blocking: true },
  { id: "study-chair", name: "椅子", room: "study", x: 35.8, z: 9.4, w: 0.5, d: 0.5, h: 1, blocking: true },
  { id: "attic-bookshelf", name: "牢房架子", room: "attic-jail", x: 120.3, z: 14, w: 0.6, d: 3.6, h: 2, blocking: true },
  { id: "attic-wardrobe", name: "特殊房柜", room: "attic-special", x: 141.6, z: 12.4, w: 1.3, d: 2.2, h: 2.2, blocking: true },
  { id: "attic-table", name: "特殊房桌", room: "attic-special", x: 135, z: 12.4, w: 1.8, d: 0.8, h: 0.8, blocking: true },
  { id: "basement-bookshelf", name: "车库架子", room: "basement-garage", x: 82.3, z: 44, w: 0.6, d: 4, h: 2, blocking: true },
  { id: "basement-wardrobe-b", name: "车库柜", room: "basement-garage", x: 93.6, z: 36.4, w: 1.3, d: 2.2, h: 2.2, blocking: true },
  { id: "secret-table", name: "秘密区桌", room: "secret-top", x: 121, z: 36.4, w: 2, d: 0.8, h: 0.8, blocking: true },
  { id: "secret-bookshelf", name: "武器架", room: "secret-mid", x: 120.3, z: 50, w: 0.6, d: 3.6, h: 2, blocking: true },
  { id: "meat-table", name: "肉房桌", room: "secret-meat", x: 133, z: 53.4, w: 1.8, d: 0.8, h: 0.8, blocking: true },
  { id: "shed-table", name: "棚屋桌", room: "shed", x: 21, z: 52.4, w: 2, d: 0.8, h: 0.8, blocking: true },
  { id: "sewer-wardrobe-a", name: "脏白柜", room: "sewer-cupboard-a", x: 149.6, z: 64.4, w: 1.3, d: 2.2, h: 2.2, blocking: true },
  { id: "sewer-wardrobe-b", name: "脏白柜", room: "sewer-cupboard-b", x: 149.6, z: 84.4, w: 1.3, d: 2.2, h: 2.2, blocking: true },
  { id: "sewer-bookshelf", name: "宝箱架", room: "sewer-chest", x: 120.3, z: 83, w: 0.6, d: 4, h: 2, blocking: true },

];


/* ------------------------- item spawn candidates ------------------------ */
// Typed points for a later items phase — each in a room that fits the
// fiction (axe in the garage, handgun in the study, …). `y` is the resting
// height of the surface they sit on.

export const ITEM_SPAWNS: ItemSpawnDef[] = [
  { id: "spawn-axe", type: "weapon", item: "axe", room: "garage", pos: { x: 6, y: 0.98, z: 1 } },
  { id: "spawn-handgun", type: "weapon", item: "handgun", room: "study", pos: { x: 32, y: 0.82, z: 1 } },
  { id: "spawn-ammo-study", type: "ammo", item: "ammo-9mm", room: "study", pos: { x: 37.7, y: 1.4, z: 3.5 } },
  { id: "spawn-ammo-bed1", type: "ammo", item: "ammo-9mm", room: "bedroom1", pos: { x: 52, y: 0.98, z: 0.75 } },
  { id: "spawn-ammo-garage", type: "ammo", item: "ammo-9mm", room: "garage", pos: { x: 13, y: 1.2, z: 7 } },
  { id: "spawn-shovel", type: "weapon", item: "shovel", room: "storage", pos: { x: 51, y: 0.9, z: 16.5 } },
  { id: "spawn-crossbow", type: "weapon", item: "crossbow", room: "secret-top", pos: { x: 141, y: 1.0, z: 36 } },
  { id: "spawn-shotgun", type: "weapon", item: "shotgun", room: "basement-garage", pos: { x: 92, y: 0.95, z: 46 } },
  { id: "spawn-key-kitchen", type: "key", item: "key-frontdoor", room: "kitchen", pos: { x: 20, y: 0.98, z: 0.75 } },
  { id: "spawn-key-storage", type: "key", item: "key-frontdoor", room: "storage", pos: { x: 56, y: 0.95, z: 14 } },
  { id: "spawn-key-bathroom", type: "key", item: "key-frontdoor", room: "bathroom", pos: { x: 40, y: 0.9, z: 12.6 } },
];

/* ------------------------------ hiding spots ---------------------------- */

export const HIDING_SPOTS: HidingSpotDef[] = [
  { id: "hide-bed1-wardrobe", kind: "wardrobe", room: "dressing", pos: { x: 58.3, y: 0, z: 1.5 }, yaw: -Math.PI / 2 },
  { id: "hide-bed1-underbed", kind: "under-bed", room: "bedroom1", pos: { x: 48.7, y: 0, z: 2.1 }, yaw: 0 },
  { id: "hide-bed2-wardrobe", kind: "wardrobe", room: "bedroom2", pos: { x: 27.95, y: 0, z: 16.9 }, yaw: Math.PI / 2 },
  { id: "hide-bed2-underbed", kind: "under-bed", room: "bedroom2", pos: { x: 36.7, y: 0, z: 14 }, yaw: 0 },
  { id: "hide-bed3-wardrobe-a", kind: "wardrobe", room: "bedroom3", pos: { x: 41, y: 0, z: 41.6 }, yaw: Math.PI / 2 },
  { id: "hide-bed3-wardrobe-b", kind: "wardrobe", room: "closet", pos: { x: 58.3, y: 0, z: 41.6 }, yaw: -Math.PI / 2 },
  { id: "hide-bed3-underbed", kind: "under-bed", room: "bedroom3", pos: { x: 47.8, y: 0, z: 24.1 }, yaw: 0 },
  { id: "hide-storage-wardrobe", kind: "wardrobe", room: "storage", pos: { x: 58.9, y: 0, z: 16.6 }, yaw: -Math.PI / 2 },
  { id: "hide-start-wardrobe", kind: "wardrobe", room: "start-bedroom", pos: { x: 80.3, y: 0, z: 1.5 }, yaw: -Math.PI / 2 },
  { id: "hide-start-underbed", kind: "under-bed", room: "start-bedroom", pos: { x: 72.1, y: 0, z: 2.7 }, yaw: 0 },
  { id: "hide-upper-b-wardrobe", kind: "wardrobe", room: "upper-bedroom-b", pos: { x: 82.3, y: 0, z: 18.1 }, yaw: -Math.PI / 2 },
  { id: "hide-walkin", kind: "wardrobe", room: "walkin-closet", pos: { x: 108.3, y: 0, z: 1.5 }, yaw: -Math.PI / 2 },
  { id: "hide-attic-chest", kind: "wardrobe", room: "attic-mannequin", pos: { x: 133.8, y: 0, z: 1 }, yaw: Math.PI },
  { id: "hide-basement-wardrobe", kind: "wardrobe", room: "basement-hall", pos: { x: 71, y: 0, z: 61.1 }, yaw: Math.PI / 2 },
  { id: "hide-secret-wardrobe", kind: "wardrobe", room: "secret-closet", pos: { x: 142.3, y: 0, z: 47.5 }, yaw: -Math.PI / 2 },

];

/* ---------------- v0.2: five own fixed item presets ---------------- */
// Original placements, rotating per run so routes can be memorised.
// Each preset: the three door-unlock tools + weapon/ammo flavour spots.
export interface PresetItem { item: string; room: string; pos: { x: number; y: number; z: number } }
export const ITEM_PRESETS: PresetItem[][] = [
  [ // 预设 1
    { item: "brass-key", room: "upper-bathroom", pos: { x: 85, y: 0.9, z: 2 } },
    { item: "bolt-cutters", room: "basement-garage", pos: { x: 88, y: 0.9, z: 40 } },
    { item: "crowbar", room: "attic-mannequin", pos: { x: 127, y: 0.6, z: 9 } },
    { item: "axe", room: "garage-south", pos: { x: 4, y: 0.6, z: 16.5 } },
    { item: "ammo-9mm", room: "study", pos: { x: 37.7, y: 1.4, z: 3.5 } },
    { item: "gasoline", room: "backyard", pos: { x: 16, y: 0.5, z: 68 } },
    { item: "spark-plug", room: "basement-garage", pos: { x: 94, y: 0.9, z: 50 } },
    { item: "car-key", room: "upper-study", pos: { x: 89, y: 0.9, z: 20 } },
  ],
  [ // 预设 2
    { item: "brass-key", room: "secret-closet", pos: { x: 137, y: 0.9, z: 49 } },
    { item: "bolt-cutters", room: "garage", pos: { x: 13, y: 1.2, z: 7 } },
    { item: "crowbar", room: "shed", pos: { x: 24, y: 0.9, z: 55 } },
    { item: "shovel", room: "storage", pos: { x: 51, y: 0.9, z: 16.5 } },
    { item: "ammo-9mm", room: "dressing", pos: { x: 53, y: 1.0, z: 0.75 } },
    { item: "gasoline", room: "garage-south", pos: { x: 6, y: 0.5, z: 17 } },
    { item: "spark-plug", room: "backyard", pos: { x: 3, y: 0.5, z: 68 } },
    { item: "car-key", room: "secret-mid", pos: { x: 125, y: 0.9, z: 52 } },
  ],
  [ // 预设 3
    { item: "brass-key", room: "attic-nursery", pos: { x: 144, y: 0.95, z: 1.7 } },
    { item: "bolt-cutters", room: "basement-dirt", pos: { x: 75, y: 0.9, z: 44 } },
    { item: "crowbar", room: "workshop", pos: { x: 1, y: 1.0, z: 6 } },
    { item: "handgun", room: "study", pos: { x: 32, y: 0.82, z: 1 } },
    { item: "ammo-9mm", room: "closet", pos: { x: 51.5, y: 1.25, z: 34.8 } },
    { item: "gasoline", room: "backyard", pos: { x: 17, y: 0.5, z: 54 } },
    { item: "spark-plug", room: "workshop", pos: { x: 4, y: 0.9, z: 6 } },
    { item: "car-key", room: "attic-special", pos: { x: 138, y: 0.9, z: 17 } },
  ],
  [ // 预设 4
    { item: "brass-key", room: "upper-bedroom-b", pos: { x: 76, y: 0.9, z: 20 } },
    { item: "bolt-cutters", room: "backyard", pos: { x: 10, y: 0.6, z: 65 } },
    { item: "crowbar", room: "dining", pos: { x: 20, y: 0.82, z: 13.4 } },
    { item: "axe", room: "workshop", pos: { x: 6, y: 1.0, z: 1 } },
    { item: "ammo-9mm", room: "cloakroom", pos: { x: 35.5, y: 0.6, z: 27.8 } },
    { item: "gasoline", room: "basement-dirt", pos: { x: 72, y: 0.5, z: 45 } },
    { item: "spark-plug", room: "shed", pos: { x: 27, y: 0.9, z: 60 } },
    { item: "car-key", room: "kitchen", pos: { x: 20, y: 0.9, z: 4 } },
  ],
  [ // 预设 5
    { item: "brass-key", room: "basement-sauna", pos: { x: 102, y: 0.7, z: 41 } },
    { item: "bolt-cutters", room: "nursery", pos: { x: 56, y: 0.95, z: 23.7 } },
    { item: "crowbar", room: "upper-storage", pos: { x: 102, y: 0.9, z: 21 } },
    { item: "handgun", room: "library", pos: { x: 15.5, y: 0.82, z: 41.9 } },
    { item: "ammo-9mm", room: "kitchen", pos: { x: 20, y: 1.0, z: 5.1 } },
    { item: "gasoline", room: "shed-tunnel", pos: { x: 24, y: 0.5, z: 69 } },
    { item: "spark-plug", room: "backyard", pos: { x: 8, y: 0.5, z: 69 } },
    { item: "car-key", room: "upper-bathroom", pos: { x: 87, y: 0.9, z: 3 } },
  ],
];

/* ---------------- v0.4 stair / vent / tunnel portals ---------------- */
export interface PortalDef {
  id: string;
  label: string;
  a: { x: number; z: number };
  b: { x: number; z: number };
  /** one-way (vent / broken floor handled separately) */
  oneWay?: boolean;
  /** she cannot use it (vent) */
  enemyUsable?: boolean;
  /** tool required for player (locked shortcut) */
  lockedTool?: string;
}
export const PORTALS: PortalDef[] = [
  { id: "stairs-ground-upper", label: "上楼", a: { x: 30, z: 20 }, b: { x: 90, z: 13 } },
  { id: "stairs-upper-attic", label: "上阁楼", a: { x: 107, z: 13 }, b: { x: 122, z: 5 } },
  { id: "stairs-ground-basement", label: "下地下室", a: { x: 4, z: 17 }, b: { x: 75, z: 55 } },
  { id: "secret-entrance", label: "推开书架进秘密区", a: { x: 104, z: 11 }, b: { x: 125, z: 40 }, lockedTool: "crowbar" },
  { id: "secret-basement", label: "秘密区下行梯", a: { x: 125, z: 55 }, b: { x: 75, z: 44 } },
  { id: "window-backyard", label: "翻窗去后院", a: { x: 20, z: 17 }, b: { x: 10, z: 55 } },
  { id: "shed-tunnel-portal", label: "隧道去地下", a: { x: 24, z: 67 }, b: { x: 88, z: 58 } },
  { id: "trapdoor-sewer", label: "开活板门下下水道", a: { x: 6, z: 32 }, b: { x: 124, z: 68 }, lockedTool: "brass-key", enemyUsable: false },
  { id: "vent-attic-bathroom", label: "钻通风管下去", a: { x: 130, z: 2 }, b: { x: 85, z: 5 }, oneWay: true, enemyUsable: false },
];
export const ZONE_NAMES: Record<string, string> = {
  ground: "地面层", upper: "上层", attic: "阁楼", basement: "地下室", secret: "秘密区", backyard: "后院", sewer: "下水道",
};
