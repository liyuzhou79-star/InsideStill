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
  { id: "kitchen", name: "厨房", rect: { x0: 14, z0: 0, x1: 26, z1: 7 }, floor: "tile", wall: "tile", lamps: [{ x: 20, z: 3.5, state: "on" }] },
  { id: "dining", name: "餐厅", rect: { x0: 14, z0: 8, x1: 26, z1: 18 }, floor: "wood", wall: "wp-sage", lamps: [{ x: 20, z: 13, state: "on" }] },
  { id: "study", name: "书房", rect: { x0: 27, z0: 0, x1: 38, z1: 18 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 32.5, z: 5, state: "on" }] },
  { id: "hallway", name: "门厅走廊", rect: { x0: 14, z0: 19, x1: 39, z1: 21 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 20, z: 20, state: "on" }, { x: 52, z: 20, state: "on" }] },
  { id: "living", name: "客厅", rect: { x0: 0, z0: 8, x1: 13, z1: 43 }, floor: "wood", wall: "wp-blue", lamps: [{ x: 6.5, z: 32, state: "on" }] },
  { id: "foyer", name: "门厅", rect: { x0: 20, z0: 22, x1: 33, z1: 43 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 26.5, z: 33, state: "on" }] },
  { id: "cloakroom", name: "楼梯下储物间", rect: { x0: 34, z0: 22, x1: 39, z1: 29 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 36.5, z: 25, state: "off" }] },
  { id: "foyer-south", name: "门厅", rect: { x0: 34, z0: 30, x1: 39, z1: 43 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 36.5, z: 37, state: "on" }] },
  // ---- v0.4 upper floor (zone offset x+70) ----
  { id: "start-bedroom", name: "起始卧室", zone: "upper", rect: { x0: 70, z0: 0, x1: 81, z1: 11 }, floor: "wood", wall: "wp-rose", lamps: [{ x: 75, z: 5, state: "on" }] },
  { id: "upper-bathroom", name: "浴室", zone: "upper", rect: { x0: 82, z0: 0, x1: 89, z1: 11 }, floor: "tile", wall: "tile", lamps: [{ x: 85, z: 5, state: "flicker" }] },
  { id: "upper-bedroom-a", name: "卧室1", zone: "upper", rect: { x0: 90, z0: 0, x1: 99, z1: 11 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 94, z: 5, state: "off" }] },
  { id: "walkin-closet", name: "步入式衣柜", zone: "upper", rect: { x0: 100, z0: 0, x1: 106, z1: 11 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 104, z: 3, state: "off" }] },
  { id: "bookshelf-room", name: "L形走廊转弯段", zone: "upper", rect: { x0: 100, z0: 16, x1: 106, z1: 23 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 103, z: 19, state: "flicker" }] },
  { id: "bookshelf-east", name: "书架房", zone: "upper", rect: { x0: 107, z0: 0, x1: 112, z1: 7 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 109, z: 3, state: "off" }] },
  { id: "upper-landing", name: "上层L形走廊", zone: "upper", rect: { x0: 70, z0: 12, x1: 106, z1: 15 }, floor: "wood", wall: "wp-cream", lamps: [{ x: 80, z: 13, state: "on" }, { x: 94, z: 13, state: "off" }] },
  { id: "upper-bedroom-b", name: "卧室2", zone: "upper", rect: { x0: 84, z0: 16, x1: 99, z1: 27 }, floor: "wood", wall: "wp-green", lamps: [{ x: 91, z: 21, state: "on" }] },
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
  { kind: "V", x: 14, z: 12, between: ["living", "dining"] }, // v0.68 dining-living wide opening; kitchen/study opposite across foyer, no direct door
  { kind: "V", x: 27, z: 14, between: ["dining", "study"] },
  { kind: "H", x: 17, z: 8, between: ["kitchen", "dining"] },
  { kind: "H", x: 21, z: 19, between: ["dining", "hallway"] },
  { kind: "H", x: 29, z: 19, between: ["study", "hallway"] },
  // south wing
  { kind: "V", x: 14, z: 20, between: ["living", "hallway"] },
  { kind: "H", x: 23, z: 22, between: ["hallway", "foyer"] },
  { kind: "H", x: 36, z: 22, between: ["hallway", "cloakroom"] },
  { kind: "V", x: 34, z: 24, between: ["foyer", "cloakroom"] },
  { kind: "H", x: 35, z: 30, between: ["cloakroom", "foyer-south"] },
  { kind: "V", x: 34, z: 37, between: ["foyer", "foyer-south"] },
  // v0.4 upper
  { kind: "H", x: 79, z: 12, between: ["start-bedroom", "upper-landing"] }, // v0.67 fig1 door far-right end
  { kind: "H", x: 82, z: 12, between: ["upper-bathroom", "upper-landing"] }, // v0.67 fig3 bathroom immediately right
  { kind: "H", x: 93, z: 12, between: ["upper-bedroom-a", "upper-landing"] },
  { kind: "V", x: 100, z: 3, between: ["upper-bedroom-a", "walkin-closet"] },
  { kind: "H", x: 103, z: 12, between: ["walkin-closet", "upper-landing"] },
  { kind: "V", x: 107, z: 3, between: ["walkin-closet", "bookshelf-east"] },
  { kind: "H", x: 103, z: 16, between: ["upper-landing", "bookshelf-room"] },
  { kind: "H", x: 93, z: 16, between: ["upper-landing", "upper-bedroom-b"] },
  { kind: "V", x: 100, z: 18, between: ["upper-bedroom-b", "bookshelf-room"] }, // fig6 far doorway to short corridor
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
  // bathroom
  // storage
  // bedroom 2
  { id: "bed2-bed", name: "Bed", room: "study", x: 35.6, z: 12.4, w: 2.2, d: 3.2, h: 0.6, blocking: true },
  { id: "bed2-wardrobe", name: "Wardrobe", room: "study", x: 27.3, z: 15.8, w: 1.3, d: 2.2, h: 2.2, blocking: true },
  { id: "bed2-desk", name: "Desk", room: "study", x: 34.5, z: 17.3, w: 2.4, d: 0.8, h: 0.78, blocking: true },
  // bedroom 3
  // living room
  { id: "sofa", name: "沙发", room: "living", x: 0.4, z: 37, w: 1.6, d: 4.5, h: 0.85, blocking: true },
  { id: "tv-stand", name: "TV Stand", room: "living", x: 3, z: 22.4, w: 3, d: 0.6, h: 0.6, blocking: true },
  { id: "living-armchair", name: "扶手椅", room: "living", x: 12.5, z: 22.4, w: 1.1, d: 1.1, h: 0.9, blocking: true },
  { id: "fireplace", name: "Fireplace", room: "living", x: 0.2, z: 33, w: 0.8, d: 3, h: 1.3, blocking: true },
  { id: "living-bookshelf-n", name: "Bookshelf", room: "living", x: 0.3, z: 9, w: 0.6, d: 3, h: 2.1, blocking: true }, // v0.68
  { id: "living-armchair-n", name: "Armchair", room: "living", x: 12.5, z: 9, w: 1.1, d: 1.1, h: 0.9, blocking: true },
  // hallway
  // foyer
  { id: "foyer-bench", name: "Bench", room: "foyer", x: 20.4, z: 34, w: 0.8, d: 2.6, h: 0.5, blocking: true },
  { id: "foyer-console", name: "玄关桌", room: "foyer-south", x: 38.4, z: 37, w: 0.6, d: 2.4, h: 0.85, blocking: true },
  // v0.2 new spaces furniture
  { id: "cloak-bench", name: "衣帽凳", room: "cloakroom", x: 34.4, z: 27.5, w: 2.6, d: 0.7, h: 0.55, blocking: true },
  { id: "cloak-rack", name: "衣帽架", room: "cloakroom", x: 38.3, z: 22.4, w: 0.7, d: 2.4, h: 1.8, blocking: true },
  { id: "start-bed", name: "起始床", room: "start-bedroom", x: 78.4, z: 7.2, w: 2.2, d: 3.4, h: 0.6, blocking: true },
  { id: "start-wardrobe", name: "抽屉柜", room: "start-bedroom", x: 70.3, z: 4.5, w: 1.2, d: 2.6, h: 1.5, blocking: true },
  { id: "upper-bath-tub", name: "浴缸", room: "upper-bathroom", x: 83.8, z: 0.3, w: 2.6, d: 1.2, h: 0.6, blocking: true },
  { id: "upper-bath-toilet", name: "马桶", room: "upper-bathroom", x: 82.3, z: 3.2, w: 0.7, d: 0.9, h: 0.75, blocking: true },
  { id: "upper-bath-sink", name: "洗手台", room: "upper-bathroom", x: 82.3, z: 6.8, w: 0.8, d: 1.1, h: 0.9, blocking: true },
  { id: "upper-a-bed", name: "床", room: "upper-bedroom-a", x: 90.3, z: 0.4, w: 2.2, d: 3.2, h: 0.6, blocking: true },
  { id: "walkin-rack", name: "衣架", room: "walkin-closet", x: 105.2, z: 0.4, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "bookshelf-big", name: "大书架", room: "bookshelf-east", x: 111.1, z: 0.4, w: 0.6, d: 4, h: 2.2, blocking: true },
  { id: "upper-b-bed", name: "床", room: "upper-bedroom-b", x: 90, z: 23, w: 2.2, d: 3.2, h: 0.6, blocking: true },
  { id: "upper-b-wardrobe", name: "衣柜", room: "upper-bedroom-b", x: 84.4, z: 17, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "attic-chest", name: "阁楼箱子", room: "attic-mannequin", x: 133, z: 0.4, w: 1.6, d: 1.1, h: 0.9, blocking: true },
  { id: "attic-crib", name: "婴儿床", room: "attic-nursery", x: 143, z: 1, w: 2.2, d: 1.4, h: 0.9, blocking: true },
  { id: "attic-mannequin-1", name: "模特", room: "attic-mannequin", x: 127.7, z: 5.2, w: 0.6, d: 0.6, h: 1.7, blocking: true },
  { id: "attic-mannequin-2", name: "模特", room: "attic-mannequin", x: 120.4, z: 0.4, w: 0.6, d: 0.6, h: 1.7, blocking: true },
  { id: "basement-crates", name: "木箱", room: "basement-dirt", x: 70.4, z: 36.4, w: 1.6, d: 1.6, h: 1, blocking: true },
  { id: "basement-wardrobe", name: "旧衣柜", room: "basement-hall", x: 70.3, z: 60, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "sauna-bench", name: "桑拿长椅", room: "basement-sauna", x: 97, z: 36.4, w: 4, d: 0.8, h: 0.6, blocking: true },
  { id: "secret-weapon-cabinet", name: "武器柜", room: "secret-mid", x: 129.3, z: 46.4, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "secret-hidden-wardrobe", name: "隐藏衣柜", room: "secret-closet", x: 141.6, z: 46.4, w: 1.4, d: 2.2, h: 2.2, blocking: true },
  { id: "shed-shelf", name: "棚屋架子", room: "shed", x: 27.6, z: 52.4, w: 1.2, d: 3, h: 1.8, blocking: true },
  { id: "backyard-crates", name: "院子木箱", room: "backyard", x: 0.4, z: 52.4, w: 1.6, d: 1.6, h: 1, blocking: true },

  // v0.62 reference furniture: kinds/proportions/wall placement per
  // HOUSE-3D-REFERENCE.md; clean CC-BY models swap in by id keyword.
  { id: "start-table", name: "小圆桌", room: "start-bedroom", x: 74.6, z: 2.2, w: 1.0, d: 1.0, h: 0.78, blocking: true },
  { id: "start-long-table", name: "长桌", room: "start-bedroom", x: 80.0, z: 1.2, w: 0.8, d: 3.6, h: 0.78, blocking: true },
  { id: "upper-bath-wardrobe", name: "高柜", room: "upper-bathroom", x: 88.4, z: 4.5, w: 1.2, d: 2, h: 2, blocking: true },
  { id: "upper-a-wardrobe", name: "衣柜", room: "upper-bedroom-a", x: 97.4, z: 8.5, w: 1.3, d: 2.2, h: 2.2, blocking: true },
  { id: "upper-a-table", name: "抽屉桌", room: "upper-bedroom-a", x: 93, z: 0.4, w: 1.8, d: 0.8, h: 0.8, blocking: true },
  { id: "upper-b-table", name: "书桌", room: "upper-bedroom-b", x: 84.4, z: 23, w: 0.9, d: 2.6, h: 0.78, blocking: true },
  { id: "upper-b-chair", name: "椅子", room: "upper-bedroom-b", x: 85.6, z: 24, w: 0.5, d: 0.5, h: 1, blocking: true },
  { id: "upper-b-bookshelf", name: "书架", room: "upper-bedroom-b", x: 96.5, z: 16.4, w: 2.2, d: 0.7, h: 1.6, blocking: true },
  { id: "landing-wall-shelf", name: "墙架", room: "upper-landing", x: 70.3, z: 12.3, w: 2.4, d: 0.6, h: 1.4, blocking: true },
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
  // v0.69 wall furniture for sparse reference rooms (clean model swap by keyword)
  { id: "attic-jail-bench", name: "长椅", room: "attic-jail", x: 128, z: 22.4, w: 3, d: 0.7, h: 0.55, blocking: true },
  { id: "attic-nursery-wardrobe", name: "衣柜", room: "attic-nursery", x: 149.6, z: 0.4, w: 1.3, d: 2.2, h: 2.2, blocking: true },
  { id: "basement-dirt-table", name: "桌子", room: "basement-dirt", x: 78, z: 36.4, w: 2, d: 0.8, h: 0.78, blocking: true },
  { id: "sauna-wardrobe", name: "柜子", room: "basement-sauna", x: 107.6, z: 36.4, w: 1.3, d: 2.2, h: 2.2, blocking: true },
  { id: "secret-meat-bookshelf", name: "架子", room: "secret-meat", x: 132.3, z: 55, w: 0.6, d: 3, h: 2, blocking: true },
  // v0.72 wall furniture for remaining sparse rooms
  { id: "sewer-pipe-bookshelf", name: "架子", room: "sewer-pipe", x: 130.3, z: 66, w: 0.6, d: 3.6, h: 2, blocking: true },
  { id: "attic-hall-bench", name: "长椅", room: "attic-hall", x: 145, z: 22.2, w: 3, d: 0.7, h: 0.55, blocking: true },
  { id: "secret-closet-bookshelf", name: "架子", room: "secret-closet", x: 132.3, z: 47, w: 0.6, d: 3, h: 2, blocking: true },

];


/* ------------------------- item spawn candidates ------------------------ */
// Typed points for a later items phase — each in a room that fits the
// fiction (axe in the garage, handgun in the study, …). `y` is the resting
// height of the surface they sit on.

export const ITEM_SPAWNS: ItemSpawnDef[] = [
  { id: "spawn-axe", type: "weapon", item: "axe", room: "basement-garage", pos: { x: 84, y: 0.98, z: 38 } },
  { id: "spawn-handgun", type: "weapon", item: "handgun", room: "study", pos: { x: 32, y: 0.82, z: 1 } },
  { id: "spawn-ammo-study", type: "ammo", item: "ammo-9mm", room: "study", pos: { x: 37.7, y: 1.4, z: 3.5 } },
  { id: "spawn-ammo-bed1", type: "ammo", item: "ammo-9mm", room: "study", pos: { x: 37.7, y: 1.4, z: 6 } },
  { id: "spawn-ammo-garage", type: "ammo", item: "ammo-9mm", room: "basement-garage", pos: { x: 93, y: 1.2, z: 38 } },
  { id: "spawn-shovel", type: "weapon", item: "shovel", room: "shed", pos: { x: 24, y: 0.9, z: 58 } },
  { id: "spawn-crossbow", type: "weapon", item: "crossbow", room: "secret-mid", pos: { x: 130, y: 1.0, z: 47 } },
  { id: "spawn-shotgun", type: "weapon", item: "shotgun", room: "basement-garage", pos: { x: 92, y: 0.95, z: 46 } },
  { id: "spawn-key-kitchen", type: "key", item: "key-frontdoor", room: "kitchen", pos: { x: 20, y: 0.98, z: 0.75 } },
  { id: "spawn-key-storage", type: "key", item: "key-frontdoor", room: "cloakroom", pos: { x: 36, y: 0.95, z: 24 } },
  { id: "spawn-key-bathroom", type: "key", item: "key-frontdoor", room: "upper-bathroom", pos: { x: 85, y: 0.9, z: 3 } },
];

/* ------------------------------ hiding spots ---------------------------- */

export const HIDING_SPOTS: HidingSpotDef[] = [
  { id: "hide-bed2-wardrobe", kind: "wardrobe", room: "study", pos: { x: 27.95, y: 0, z: 16.9 }, yaw: Math.PI / 2 },
  { id: "hide-bed2-underbed", kind: "under-bed", room: "study", pos: { x: 36.7, y: 0, z: 14 }, yaw: 0 },
  { id: "hide-start-wardrobe", kind: "wardrobe", room: "start-bedroom", pos: { x: 70.9, y: 0, z: 5.8 }, yaw: Math.PI / 2 },
  { id: "hide-start-underbed", kind: "under-bed", room: "start-bedroom", pos: { x: 79.5, y: 0, z: 8.9 }, yaw: 0 },
  { id: "hide-upper-b-wardrobe", kind: "wardrobe", room: "upper-bedroom-b", pos: { x: 85.7, y: 0, z: 18.1 }, yaw: -Math.PI / 2 },
  { id: "hide-walkin", kind: "wardrobe", room: "walkin-closet", pos: { x: 105.9, y: 0, z: 1.5 }, yaw: -Math.PI / 2 },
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
    { item: "axe", room: "basement-garage", pos: { x: 84, y: 0.6, z: 50 } },
    { item: "ammo-9mm", room: "study", pos: { x: 37.7, y: 1.4, z: 3.5 } },
    { item: "gasoline", room: "backyard", pos: { x: 16, y: 0.5, z: 68 } },
    { item: "spark-plug", room: "basement-garage", pos: { x: 94, y: 0.9, z: 50 } },
    { item: "car-key", room: "upper-bedroom-b", pos: { x: 89, y: 0.9, z: 20 } },
  ],
  [ // 预设 2
    { item: "brass-key", room: "secret-closet", pos: { x: 137, y: 0.9, z: 49 } },
    { item: "bolt-cutters", room: "basement-garage", pos: { x: 93, y: 1.2, z: 38 } },
    { item: "crowbar", room: "shed", pos: { x: 24, y: 0.9, z: 55 } },
    { item: "shovel", room: "shed", pos: { x: 24, y: 0.9, z: 58 } },
    { item: "ammo-9mm", room: "upper-bedroom-a", pos: { x: 94, y: 1.0, z: 1 } },
    { item: "gasoline", room: "backyard", pos: { x: 6, y: 0.5, z: 68 } },
    { item: "spark-plug", room: "backyard", pos: { x: 3, y: 0.5, z: 68 } },
    { item: "car-key", room: "secret-mid", pos: { x: 125, y: 0.9, z: 52 } },
  ],
  [ // 预设 3
    { item: "brass-key", room: "attic-nursery", pos: { x: 144, y: 0.95, z: 1.7 } },
    { item: "bolt-cutters", room: "basement-dirt", pos: { x: 75, y: 0.9, z: 44 } },
    { item: "crowbar", room: "basement-dirt", pos: { x: 72, y: 1.0, z: 38 } },
    { item: "handgun", room: "study", pos: { x: 32, y: 0.82, z: 1 } },
    { item: "ammo-9mm", room: "cloakroom", pos: { x: 35.5, y: 1.25, z: 24 } },
    { item: "gasoline", room: "backyard", pos: { x: 17, y: 0.5, z: 54 } },
    { item: "spark-plug", room: "basement-garage", pos: { x: 90, y: 0.9, z: 50 } },
    { item: "car-key", room: "attic-special", pos: { x: 138, y: 0.9, z: 17 } },
  ],
  [ // 预设 4
    { item: "brass-key", room: "upper-bedroom-b", pos: { x: 88, y: 0.9, z: 20 } },
    { item: "bolt-cutters", room: "backyard", pos: { x: 10, y: 0.6, z: 65 } },
    { item: "crowbar", room: "dining", pos: { x: 20, y: 0.82, z: 13.4 } },
    { item: "axe", room: "basement-garage", pos: { x: 85, y: 1.0, z: 44 } },
    { item: "ammo-9mm", room: "cloakroom", pos: { x: 35.5, y: 0.6, z: 27.8 } },
    { item: "gasoline", room: "basement-dirt", pos: { x: 72, y: 0.5, z: 45 } },
    { item: "spark-plug", room: "shed", pos: { x: 27, y: 0.9, z: 60 } },
    { item: "car-key", room: "kitchen", pos: { x: 20, y: 0.9, z: 4 } },
  ],
  [ // 预设 5
    { item: "brass-key", room: "basement-sauna", pos: { x: 102, y: 0.7, z: 41 } },
    { item: "bolt-cutters", room: "shed", pos: { x: 26, y: 0.95, z: 60 } },
    { item: "crowbar", room: "bookshelf-east", pos: { x: 109, y: 0.9, z: 3 } },
    { item: "handgun", room: "study", pos: { x: 35.5, y: 0.82, z: 10.2 } },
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
  { id: "stairs-ground-upper", label: "上楼", a: { x: 30, z: 20 }, b: { x: 86, z: 13 } },
  { id: "stairs-upper-attic", label: "上阁楼", a: { x: 103, z: 21 }, b: { x: 122, z: 5 } },
  { id: "stairs-ground-basement", label: "下地下室", a: { x: 21, z: 24 }, b: { x: 75, z: 55 } },
  { id: "secret-entrance", label: "推开书架进秘密区", a: { x: 103, z: 5 }, b: { x: 125, z: 40 }, lockedTool: "crowbar" },
  { id: "secret-basement", label: "秘密区下行梯", a: { x: 125, z: 55 }, b: { x: 75, z: 44 } },
  { id: "window-backyard", label: "翻窗去后院", a: { x: 20, z: 17 }, b: { x: 10, z: 55 } },
  { id: "shed-tunnel-portal", label: "隧道去地下", a: { x: 24, z: 67 }, b: { x: 88, z: 58 } },
  { id: "trapdoor-sewer", label: "开活板门下下水道", a: { x: 6, z: 32 }, b: { x: 124, z: 68 }, lockedTool: "brass-key", enemyUsable: false },
  { id: "vent-attic-bathroom", label: "钻通风管下去", a: { x: 130, z: 2 }, b: { x: 85, z: 5 }, oneWay: true, enemyUsable: false },
];
export const ZONE_NAMES: Record<string, string> = {
  ground: "地面层", upper: "上层", attic: "阁楼", basement: "地下室", secret: "秘密区", backyard: "后院", sewer: "下水道",
};
