import * as THREE from "three";
import { mulberry32, Rand } from "./rng";
import {
  DOORWAYS, LOCKED_ROOMS,
  ENTITY_SPAWN,
  FRONT_DOOR,
  FURNITURE,
  FurnitureDef,
  GRID,
  HIDING_SPOTS,
  HOUSE_OX,
  HOUSE_OZ,
  hxToWorld,
  hzToWorld,
  ITEM_SPAWNS,
  PLAYER_SPAWN,
  PORTALS,
  ROOMS,
} from "./house";
import {
  loadHorrorTexture,
  makeConcreteMaps,
  makeDoorTexture,
  makeExitSignTexture,
  makeLightPanelTexture,
  makePlasterMaps,
  makeTileMaps,
  makeWallpaperMaps,
  makeWoodFloorMaps,
} from "./textures";

export const CELL = 1; // meters per grid cell — the house is hand-planned at 1m
export const WALL_H = 2.9; // ceiling height
export const WALL_HALF = 0.12; // partition walls are 24cm thick

/** v0.6 true verticality: foyer mezzanine heightfield (house-local coords).
 * Platform along foyer east wall (hx 31.3..34, hz 24..34) at 2.62m,
 * stair ramp descending south (hz 34..40.5). Everywhere else 0.
 * Actors carry an elevated state so walking UNDER the platform stays 0. */
export const MEZZ_H = 2.62;
export function groundHeightHouse(_hx: number, _hz: number): number { return 0; } // v0.74 single floor
export function groundHeightWorld(wx: number, wz: number): number {
  return groundHeightHouse(wx - HOUSE_OX + GRID / 2, wz - HOUSE_OZ + GRID / 2);
}

export const OPEN = 0;
export const SOLID = 1; // out-of-bounds / outside the house footprint
export const PILLAR = 2;

export interface Fixture {
  index: number;
  pos: THREE.Vector3;
  state: "on" | "flicker" | "off";
  /** 0..1 — how strongly the entity's presence is suppressing this light */
  aura: number;
  phase: number;
  /** HDR lamp color — warm tungsten (#ffd9a0-ish), dimmer than fluorescents */
  base: [number, number, number];
}

interface ExitInfo {
  cell: { x: number; z: number };
  doorPos: THREE.Vector3;
  facing: THREE.Vector3;
  door: THREE.Mesh;
  sign: THREE.Mesh;
  light: THREE.PointLight;
}

/** World-space item spawn candidate (later items phase picks from these). */
export interface ItemSpawn {
  id: string;
  type: "weapon" | "ammo" | "key";
  item: string;
  room: string;
  pos: THREE.Vector3;
}

/** World-space hiding spot (later AI/hiding phase consumes these). */
export interface HidingSpot {
  id: string;
  kind: "wardrobe" | "under-bed";
  room: string;
  pos: THREE.Vector3;
  yaw: number;
}

/** A furniture placeholder: plan def + its stand-in mesh (swap via `def.id`). */
/** v0.3: a hinged interior door on a doorway opening. */
export interface DoorState {
  index: number;
  kind: "V" | "H";
  /** grid cells of the two opening edges */
  cells: { x: number; z: number }[];
  pos: THREE.Vector3;
  open: boolean;
  /** seconds she still needs to push it open (0 = not pushing) */
  pushT: number; jamT: number;
  pivot: THREE.Group;
  baseAngle: number;
  angle: number;
  /** v0.64 spring swing velocity (overshoot/settle, push rattle) */
  swingV: number;
  locked: boolean;
}

export interface FurnitureInstance {
  def: FurnitureDef;
  mesh: THREE.Mesh;
}

/* Minimal indexed quad-mesh builder. */
class GeoBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];

  quad(
    a: number[], b: number[], c: number[], d: number[],
    n: number[],
    uvs: [number, number][],
  ) {
    const base = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c, ...d);
    for (let i = 0; i < 4; i++) this.nor.push(...n);
    for (const [u, v] of uvs) this.uv.push(u, v);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

/**
 * The house: a fixed, hand-designed single-floor plan (see house.ts)
 * rasterized onto the same grid + wall-edge representation the engine has
 * always used, so every consumer (player, entity, items, Engine) keeps
 * working unchanged. The seed is still accepted for deterministic texture
 * generation, but the layout never changes.
 */
export class Level {
  readonly size = GRID;
  grid: Uint8Array; // OPEN inside the house / SOLID outside
  /** wallV[x*size+z]: wall on the WEST edge of cell (x,z); x in 0..size */
  wallV: Uint8Array;
  /** wallH[x + z*size... see idx]: wall on the NORTH edge of cell (x,z); z in 0..size */
  wallH: Uint8Array;

  fixtures: Fixture[] = [];
  spawn = new THREE.Vector3();
  spawnCell = { x: 0, z: 0 };
  entitySpawnCell = { x: 0, z: 0 };
  exit!: ExitInfo;
  group = new THREE.Group();

  /** room index per cell, -1 outside the house footprint */
  readonly roomOf: Int16Array;
  /** world-space placement data for later phases (from house.ts) */
  readonly itemSpawns: ItemSpawn[] = [];
  readonly hidingSpots: HidingSpot[] = [];
  readonly furniture: FurnitureInstance[] = [];
  /** v0.3 interior doors (built in build()) */
  readonly doors: DoorState[] = [];
  private closedDoorEdges = new Set<string>();
  /** v0.130 locked-door edges only: enemy pathing may route through closed
   *  unlocked doors (she pushes them open) but never through locked ones */
  private lockedDoorEdges = new Set<string>();
  /** v0.7 crate barricade cells she shoves into a doorway (temporary) */
  readonly barricadeCells = new Set<string>();
  setBarricade(x: number, z: number, on: boolean) {
    if (on) this.barricadeCells.add(`${x},${z}`); else this.barricadeCells.delete(`${x},${z}`);
  }
  /** furniture id -> placeholder mesh, for the GLTF swap-in phase */
  readonly furnitureById = new Map<string, THREE.Mesh>();

  /** wall-material owner (room index) per wall edge, for per-room wallpaper */
  private wallOwnerV: Int16Array;
  private wallOwnerH: Int16Array;
  /** blocking furniture AABBs (world space) — collision only */
  private furnitureBoxes: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [];

  private rng: Rand;
  private panelMesh!: THREE.InstancedMesh;
  private distFromSpawn!: Int32Array;

  constructor(public seed: number) {
    this.rng = mulberry32(seed);
    this.grid = new Uint8Array(this.size * this.size).fill(SOLID);
    this.wallV = new Uint8Array((this.size + 1) * this.size);
    this.wallH = new Uint8Array(this.size * (this.size + 1));
    this.roomOf = new Int16Array(this.size * this.size).fill(-1);
    this.wallOwnerV = new Int16Array((this.size + 1) * this.size).fill(-1);
    this.wallOwnerH = new Int16Array(this.size * (this.size + 1)).fill(-1);
    this.generate();
  }

  /* ------------------------- grid helpers ------------------------- */

  cell(x: number, z: number): number {
    if (x < 0 || z < 0 || x >= this.size || z >= this.size) return SOLID;
    return this.grid[z * this.size + x];
  }

  isBlocked(x: number, z: number): boolean {
    return this.cell(x, z) !== OPEN;
  }

  private vIdx(x: number, z: number) {
    return x * this.size + z;
  }
  private hIdx(x: number, z: number) {
    return z * this.size + x;
  }

  hasWallV(x: number, z: number): boolean {
    if (x < 0 || x > this.size || z < 0 || z >= this.size) return true;
    return this.wallV[this.vIdx(x, z)] === 1;
  }
  hasWallH(x: number, z: number): boolean {
    if (z < 0 || z > this.size || x < 0 || x >= this.size) return true;
    return this.wallH[this.hIdx(x, z)] === 1;
  }

  /** Can an agent step from cell (x,z) one cell in direction (dx,dz)? */
  canMove(x: number, z: number, dx: number, dz: number, throughUnlockedDoors = false): boolean {
    const nx = x + dx, nz = z + dz;
    if (this.isBlocked(nx, nz)) return false;
    if (this.barricadeCells.has(`${nx},${nz}`)) return false; // v0.7 crate blocks pathing
    // v0.130: enemy pathing treats a closed unlocked door as a pushable
    // route (door-push opens it on arrival); locked doors stay impassable.
    const doorEdges = throughUnlockedDoors ? this.lockedDoorEdges : this.closedDoorEdges;
    if (doorEdges.size > 0) {
      // v0.3: a closed door blocks its two opening edges
      if (dx === 1 && doorEdges.has(`V:${x + 1},${z}`)) return false;
      if (dx === -1 && doorEdges.has(`V:${x},${z}`)) return false;
      if (dz === 1 && doorEdges.has(`H:${x},${z + 1}`)) return false;
      if (dz === -1 && doorEdges.has(`H:${x},${z}`)) return false;
    }
    // v0.6: mezzanine edge is railed — height jumps >0.65m are not walkable
    // (pathfinding must route via the stair ramp; under-platform stays free
    // because cell height is sampled at cell centres of the platform strip)
    const hA = groundHeightHouse(x - HOUSE_OX + 0.5, z - HOUSE_OZ + 0.5);
    const hB = groundHeightHouse(nx - HOUSE_OX + 0.5, nz - HOUSE_OZ + 0.5);
    if (Math.abs(hB - hA) > 0.65) return false;
    if (dx === 1) return !this.hasWallV(x + 1, z);
    if (dx === -1) return !this.hasWallV(x, z);
    if (dz === 1) return !this.hasWallH(x, z + 1);
    if (dz === -1) return !this.hasWallH(x, z);
    return true;
  }

  /** v0.4 floor zone of a grid cell ("ground" default) */
  zoneOfCell(x: number, z: number): string {
    if (x < 0 || z < 0 || x >= this.size || z >= this.size) return "ground";
    const ri = this.roomOf[z * this.size + x];
    return ri >= 0 ? (ROOMS[ri].zone ?? "ground") : "ground";
  }
  roomNameAtWorld(px: number, pz: number): string {
    const c = this.cellOf(px, pz);
    if (c.x < 0 || c.z < 0 || c.x >= this.size || c.z >= this.size) return "";
    const ri = this.roomOf[c.z * this.size + c.x];
    return ri >= 0 ? ROOMS[ri].name : "";
  }
  zoneOfWorld(px: number, pz: number): string {
    const c = this.cellOf(px, pz);
    return this.zoneOfCell(c.x, c.z);
  }
  /** portal partner cell if (x,z) is a portal cell usable by enemy */
  portalPartner(x: number, z: number, enemy: boolean): { x: number; z: number } | null {
    for (const p of PORTALS) {
      if (enemy && p.enemyUsable === false) continue;
      const ax = p.a.x + HOUSE_OX, az = p.a.z + HOUSE_OZ;
      const bx = p.b.x + HOUSE_OX, bz = p.b.z + HOUSE_OZ;
      if (x === ax && z === az) return { x: bx, z: bz };
      if (!p.oneWay && x === bx && z === bz) return { x: ax, z: az };
    }
    return null;
  }

  worldX(cx: number): number {
    return (cx - this.size / 2) * CELL + CELL / 2;
  }
  worldZ(cz: number): number {
    return (cz - this.size / 2) * CELL + CELL / 2;
  }
  cellOf(x: number, z: number): { x: number; z: number } {
    return {
      x: Math.floor(x / CELL + this.size / 2),
      z: Math.floor(z / CELL + this.size / 2),
    };
  }

  /**
   * Cell-to-cell visibility: march the segment between cell centers and
   * test every wall crossing along the way. Furniture is deliberately NOT
   * considered — placeholders are low (sofas, beds) and the entity should
   * see over them; blocking volumes only affect movement.
   */
  lineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    if (this.isBlocked(bx, bz) && !(ax === bx && az === bz)) {
      // target outside the house — treat its center as opaque
      return false;
    }
    const x0 = this.worldX(ax), z0 = this.worldZ(az);
    const x1 = this.worldX(bx), z1 = this.worldZ(bz);
    const dist = Math.hypot(x1 - x0, z1 - z0);
    if (dist < 0.01) return true;
    const steps = Math.ceil(dist / 0.5);
    let cx = ax, cz = az;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;
      const c = this.cellOf(px, pz);
      while (cx !== c.x) {
        const sx = Math.sign(c.x - cx);
        if (sx > 0 ? this.hasWallV(cx + 1, cz) : this.hasWallV(cx, cz)) return false;
        if (this.closedDoorEdges.has(`V:${sx > 0 ? cx + 1 : cx},${cz}`)) return false;
        cx += sx;
        if (this.cell(cx, cz) === PILLAR) return false;
      }
      while (cz !== c.z) {
        const sz = Math.sign(c.z - cz);
        if (sz > 0 ? this.hasWallH(cx, cz + 1) : this.hasWallH(cx, cz)) return false;
        if (this.closedDoorEdges.has(`H:${cx},${sz > 0 ? cz + 1 : cz}`)) return false;
        cz += sz;
        if (this.cell(cx, cz) === PILLAR) return false;
      }
    }
    return true;
  }

  /* --------------------------- generation --------------------------- */

  private generate() {
    const S = this.size;

    // 1) Rasterize room rects onto the grid.
    ROOMS.forEach((room, ri) => {
      const { x0, z0, x1, z1 } = room.rect;
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const gi = (z + HOUSE_OZ) * S + (x + HOUSE_OX);
          if (this.roomOf[gi] !== -1) {
            // v0.127 corridor union: corridor/hall rects may overlap
            const prev = ROOMS[this.roomOf[gi]].id;
            const open = (id: string) => id.startsWith("corr") || id === "hall";
            if (open(prev) && open(room.id)) continue;
            throw new Error(
              `House plan error: rooms "${prev}" and "${room.id}" overlap at (${x},${z})`,
            );
          }
          this.roomOf[gi] = ri;
          this.grid[gi] = OPEN;
        }
      }
    });

    // 2) Walls wherever two adjacent cells belong to different rooms
    //    (or one is outside the house). Owner = room whose wallpaper shows;
    //    for interior walls the lower-indexed room owns both faces.
    const owner = (a: number, b: number) =>
      a === -1 ? b : b === -1 ? a : Math.min(a, b);
    for (let z = 0; z < S; z++) {
      for (let x = 0; x < S; x++) {
        const a = this.roomOf[z * S + x];
        const b = x + 1 < S ? this.roomOf[z * S + x + 1] : -1;
        const openPair = (i: number, j: number) => i >= 0 && j >= 0 && (ROOMS[i].id.startsWith("corr") || ROOMS[i].id === "hall") && (ROOMS[j].id.startsWith("corr") || ROOMS[j].id === "hall");
        if (a !== b && !openPair(a, b)) {
          this.wallV[this.vIdx(x + 1, z)] = 1;
          this.wallOwnerV[this.vIdx(x + 1, z)] = owner(a, b);
        }
        const c = z + 1 < S ? this.roomOf[(z + 1) * S + x] : -1;
        if (a !== c && !openPair(a, c)) {
          this.wallH[this.hIdx(x, z + 1)] = 1;
          this.wallOwnerH[this.hIdx(x, z + 1)] = owner(a, c);
        }
      }
    }

    // 3) Doorways: clear a 2m opening in the named wall edge.
    for (const d of DOORWAYS) {
      const gx = d.x + HOUSE_OX, gz = d.z + HOUSE_OZ;
      if (d.kind === "V") {
        if (!this.hasWallV(gx, gz) || !this.hasWallV(gx, gz + 1)) {
          throw new Error(`House plan error: doorway at V(${d.x},${d.z}) has no wall to open`);
        }
        this.wallV[this.vIdx(gx, gz)] = 0;
        this.wallV[this.vIdx(gx, gz + 1)] = 0;
      } else {
        if (!this.hasWallH(gx, gz) || !this.hasWallH(gx + 1, gz)) {
          throw new Error(`House plan error: doorway at H(${d.x},${d.z}) has no wall to open`);
        }
        this.wallH[this.hIdx(gx, gz)] = 0;
        this.wallH[this.hIdx(gx + 1, gz)] = 0;
      }
    }

    // 4) Sealed grid border (outside is SOLID anyway; belt and braces).
    for (let z = 0; z < S; z++) {
      this.wallV[this.vIdx(0, z)] = 1;
      this.wallV[this.vIdx(S, z)] = 1;
    }
    for (let x = 0; x < S; x++) {
      this.wallH[this.hIdx(x, 0)] = 1;
      this.wallH[this.hIdx(x, S)] = 1;
    }

    // 5) Fixed spawns (foyer / garage).
    // v0.129 PLAY hotfix: PLAYER_SPAWN is fractional (35.5,12.5) — the BFS
    // queue index must be an integer cell or it never expands and the
    // reachability check throws, killing engine construction (dead PLAY).
    this.spawnCell = { x: Math.floor(PLAYER_SPAWN.x) + HOUSE_OX, z: Math.floor(PLAYER_SPAWN.z) + HOUSE_OZ };
    this.spawn.set(this.worldX(this.spawnCell.x), 0, this.worldZ(this.spawnCell.z));
    this.entitySpawnCell = { x: Math.floor(ENTITY_SPAWN.x) + HOUSE_OX, z: Math.floor(ENTITY_SPAWN.z) + HOUSE_OZ };

    // 6) BFS distance field from spawn (wall-aware) — later phases use it
    //    for placement/difficulty, and it proves the plan is connected.
    this.distFromSpawn = new Int32Array(S * S).fill(-1);
    const queue: number[] = [this.spawnCell.z * S + this.spawnCell.x];
    this.distFromSpawn[queue[0]] = 0;
    let qi = 0;
    while (qi < queue.length) {
      const cur = queue[qi++];
      const cx = cur % S, cz = Math.floor(cur / S);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!this.canMove(cx, cz, dx, dz)) continue;
        const ni = (cz + dz) * S + (cx + dx);
        if (this.distFromSpawn[ni] === -1) {
          this.distFromSpawn[ni] = this.distFromSpawn[cur] + 1;
          queue.push(ni);
        }
      }
      const pp = this.portalPartner(cx, cz, false);
      if (pp) {
        const ni = pp.z * S + pp.x;
        if (this.distFromSpawn[ni] === -1) {
          this.distFromSpawn[ni] = this.distFromSpawn[cur] + 6;
          queue.push(ni);
        }
      }
    }
    // Every room must be reachable — a broken doorway edit should fail loudly.
    for (let z = 0; z < S; z++) {
      for (let x = 0; x < S; x++) {
        const ri = this.roomOf[z * S + x];
        if (ri >= 0 && this.distFromSpawn[z * S + x] === -1) {
          throw new Error(
            `House plan error: room "${ROOMS[ri].id}" is unreachable from the foyer (cell ${x - HOUSE_OX},${z - HOUSE_OZ})`,
          );
        }
      }
    }

    // 7) Ceiling lamps from the plan. Warm tungsten, several burnt out.
    let fi = 0;
    for (const room of ROOMS) {
      for (const lamp of room.lamps) {
        this.fixtures.push({
          index: fi++,
          pos: new THREE.Vector3(hxToWorld(lamp.x), WALL_H - 0.02, hzToWorld(lamp.z)),
          state: lamp.state ?? "on",
          aura: 0,
          phase: this.rng() * 100,
          base: [1.75, 1.32, 0.78],
        });
      }
    }
    // The lamp nearest the spawn is always lit — never a black first room.
    let nearest: Fixture | null = null;
    let best = Infinity;
    for (const f of this.fixtures) {
      const d = f.pos.distanceToSquared(this.spawn);
      if (d < best) { best = d; nearest = f; }
    }
    if (nearest) nearest.state = "on";

    // 8) The front door (exit) on the foyer's south wall.
    this.computeExit();

    // 9) World-space placement data for later phases.
    for (const s of ITEM_SPAWNS) {
      this.itemSpawns.push({
        id: s.id,
        type: s.type,
        item: s.item,
        room: s.room,
        pos: new THREE.Vector3(hxToWorld(s.pos.x), s.pos.y, hzToWorld(s.pos.z)),
      });
    }
    for (const h of HIDING_SPOTS) {
      this.hidingSpots.push({
        id: h.id,
        kind: h.kind,
        room: h.room,
        pos: new THREE.Vector3(hxToWorld(h.pos.x), h.pos.y, hzToWorld(h.pos.z)),
        yaw: h.yaw,
      });
    }

    // 10) Blocking furniture AABBs (world space) for collide/solidAtWorld.
    for (const f of FURNITURE) {
      if (!f.blocking) continue;
      const rot = f.rotY ?? 0;
      // placeholder boxes are axis-aligned; a 90° yaw swaps the footprint
      const [w, d] = Math.abs(Math.sin(rot)) > 0.5 ? [f.d, f.w] : [f.w, f.d];
      const cx = hxToWorld(f.x + f.w / 2);
      const cz = hzToWorld(f.z + f.d / 2);
      this.furnitureBoxes.push({
        minX: cx - w / 2, maxX: cx + w / 2,
        minZ: cz - d / 2, maxZ: cz + d / 2,
      });
    }
  }

  private computeExit() {
    const cell = { x: FRONT_DOOR.cell.x + HOUSE_OX, z: FRONT_DOOR.cell.z + HOUSE_OZ };
    const facing = FRONT_DOOR.facing; // outward (south)
    const inset = CELL / 2 - WALL_HALF - 0.05;
    const wallX = this.worldX(cell.x) + facing.x * inset;
    const wallZ = this.worldZ(cell.z) + facing.z * inset;
    this.exit = {
      cell,
      doorPos: new THREE.Vector3(wallX, 1.1, wallZ),
      facing: new THREE.Vector3(-facing.x, 0, -facing.z),
    } as ExitInfo;
  }

  /* ----------------------------- meshes ----------------------------- */

  /** v0.6: foyer walls rise two stories so the mezzanine overlook is real */
  private wallHeightAt(ax: number, az: number, bx: number, bz: number): number {
    let yard = false;
    for (const [cx, cz] of [[ax, az], [bx, bz]] as const) {
      if (cx < 0 || cz < 0 || cx >= this.size || cz >= this.size) continue;
      const ri = this.roomOf[cz * this.size + cx];
      if (ri < 0) continue;
      if (ROOMS[ri].id === "foyer") return WALL_H * 2;
      // v0.12: shed/tunnel keep full walls; open yard gets fence height
      if (ROOMS[ri].id === "shed" || ROOMS[ri].id === "shed-tunnel") return WALL_H;
      if (ROOMS[ri].id === "backyard") yard = true;
    }
    return yard ? 1.7 : WALL_H;
  }

  build(scene: THREE.Scene) {
    const seed = this.seed;

    // Material sets per id (cached — several rooms share ids).
    const wallSets = new Map<string, THREE.MeshStandardMaterial>();
    const wallMat = (id: string): THREE.MeshStandardMaterial => {
      let m = wallSets.get(id);
      if (m) return m;
      let maps;
      switch (id) {
        case "wp-cream": maps = makeWallpaperMaps(seed, [205, 188, 148]); break;
        case "wp-sage": maps = makeWallpaperMaps(seed + 1, [170, 182, 150]); break;
        case "wp-blue": maps = makeWallpaperMaps(seed + 2, [152, 165, 186]); break;
        case "wp-rose": maps = makeWallpaperMaps(seed + 3, [190, 160, 148]); break;
        case "wp-green": maps = makeWallpaperMaps(seed + 4, [146, 160, 130]); break;
        case "tile": maps = makeTileMaps(seed + 5, [170, 186, 192]); break;
        case "concrete": maps = makeConcreteMaps(seed + 6); break;
        default: maps = makePlasterMaps(seed + 7, [180, 174, 160]); break; // "plaster"
      }
      m = new THREE.MeshStandardMaterial({
        // v0.76 CC0 horror textures: brick corridors, grime room walls
        map: id === "concrete" ? loadHorrorTexture("horror-brick.jpg")
          : id === "plaster" ? loadHorrorTexture("horror-wall.jpg") : maps.map,
        normalMap: maps.normalMap,
        roughnessMap: maps.roughnessMap,
        normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.96, color: id === "concrete" ? 0xa7b2ae : 0xbaa58a, // v0.129 corridors cool brick, rooms warm grime — arms read apart
      });
      wallSets.set(id, m);
      return m;
    };

    const wood = makeWoodFloorMaps(seed);
    const kitchenTile = makeTileMaps(seed + 8, [176, 182, 178]);
    const garageConcrete = makeConcreteMaps(seed + 9);
    const plasterCeil = makePlasterMaps(seed + 10, [196, 190, 176]);

    const floorMats: Record<string, THREE.MeshStandardMaterial> = {
      wood: new THREE.MeshStandardMaterial({
        map: wood.map, normalMap: wood.normalMap, roughnessMap: wood.roughnessMap,
        normalScale: new THREE.Vector2(0.6, 0.6),
      }),
      tile: new THREE.MeshStandardMaterial({
        map: kitchenTile.map, normalMap: kitchenTile.normalMap, roughnessMap: kitchenTile.roughnessMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
      }),
      concrete: new THREE.MeshStandardMaterial({
        map: loadHorrorTexture("horror-floor.jpg"), normalMap: garageConcrete.normalMap, roughnessMap: garageConcrete.roughnessMap,
        normalScale: new THREE.Vector2(0.7, 0.7), roughness: 1, color: 0x9a8f80,
      }),
    };
    const ceilMat = new THREE.MeshStandardMaterial({
      map: loadHorrorTexture("horror-stone.jpg"),
      normalMap: plasterCeil.normalMap,
      roughnessMap: plasterCeil.roughnessMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
    });

    // Floor: one quad per room, grouped by that room's floor material.
    const floorBuilders = new Map<string, GeoBuilder>();
    for (const room of ROOMS) {
      const fk = `${room.zone ?? "ground"}|${room.floor}`;
      let b = floorBuilders.get(fk);
      if (!b) { b = new GeoBuilder(); floorBuilders.set(fk, b); }
      const { x0, z0, x1, z1 } = room.rect;
      const wx0 = hxToWorld(x0), wx1 = hxToWorld(x1 + 1);
      const wz0 = hzToWorld(z0), wz1 = hzToWorld(z1 + 1);
      b.quad(
        [wx0, 0, wz0], [wx0, 0, wz1], [wx1, 0, wz1], [wx1, 0, wz0],
        [0, 1, 0],
        [[wx0 / 2, wz0 / 2], [wx0 / 2, wz1 / 2], [wx1 / 2, wz1 / 2], [wx1 / 2, wz0 / 2]],
      );
    }
    for (const [key, b] of floorBuilders) {
      const [zone, id] = key.split("|");
      const mesh = new THREE.Mesh(b.build(), floorMats[id]);
      mesh.userData.zone = zone; mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    // Ceiling: one plaster quad per room (v0.4 floors are separate zones).
    const ceilBuilders = new Map<string, GeoBuilder>();
    for (const room of ROOMS) {
      const zk = room.zone ?? "ground";
      let ceils = ceilBuilders.get(zk);
      if (!ceils) { ceils = new GeoBuilder(); ceilBuilders.set(zk, ceils); }
      if (room.id === "backyard") continue; // v0.12 open sky over the yard
      const cx0 = hxToWorld(room.rect.x0), cx1 = hxToWorld(room.rect.x1 + 1);
      const cz0 = hzToWorld(room.rect.z0), cz1 = hzToWorld(room.rect.z1 + 1);
      const ceilH = WALL_H;
      ceils.quad(
        [cx0, ceilH, cz0], [cx1, ceilH, cz0], [cx1, ceilH, cz1], [cx0, ceilH, cz1],
        [0, -1, 0],
        [[cx0 / 2.4, cz0 / 2.4], [cx1 / 2.4, cz0 / 2.4], [cx1 / 2.4, cz1 / 2.4], [cx0 / 2.4, cz1 / 2.4]],
      );
    }
    for (const [zone, b] of ceilBuilders) {
      const ceilMesh = new THREE.Mesh(b.build(), ceilMat);
      ceilMesh.userData.zone = zone; ceilMesh.frustumCulled = false;
      ceilMesh.receiveShadow = true;
      this.group.add(ceilMesh);
    }

    // Walls from wall edges, grouped into one builder per wallpaper/material
    // id (the edge owner's material). Wallpaper texture spans 4m horizontally.
    const wallBuilders = new Map<string, GeoBuilder>();
    const wallBuilder = (roomIdx: number): GeoBuilder => {
      const id = roomIdx >= 0 ? ROOMS[roomIdx].wall : "plaster";
      const zone = roomIdx >= 0 ? (ROOMS[roomIdx].zone ?? "ground") : "ground";
      const key = `${zone}|${id}`;
      let b = wallBuilders.get(key);
      if (!b) { b = new GeoBuilder(); wallBuilders.set(key, b); }
      return b;
    };
    const T = WALL_HALF;

    // Vertical (north-south running) walls on cell west/east edges.
    for (let x = 0; x <= this.size; x++) {
      for (let z = 0; z < this.size; z++) {
        if (!this.hasWallV(x, z)) continue;
        const walls = wallBuilder(this.wallOwnerV[this.vIdx(x, z)]);
        const wh = this.wallHeightAt(x - 1, z, x, z);
        const wx = this.worldX(x) - CELL / 2; // edge plane
        const z0 = this.worldZ(z) - CELL / 2 - T;
        const z1 = this.worldZ(z) + CELL / 2 + T;
        const x0 = wx - T, x1 = wx + T;
        // west face (-X), east face (+X)
        walls.quad(
          [x0, 0, z0], [x0, 0, z1], [x0, wh, z1], [x0, wh, z0],
          [-1, 0, 0],
          [[z0 / 4, 0], [z1 / 4, 0], [z1 / 4, 1], [z0 / 4, 1]],
        );
        walls.quad(
          [x1, 0, z1], [x1, 0, z0], [x1, wh, z0], [x1, wh, z1],
          [1, 0, 0],
          [[z1 / 4, 0], [z0 / 4, 0], [z0 / 4, 1], [z1 / 4, 1]],
        );
        // end caps (only where no collinear continuation — doorway jambs)
        if (!this.hasWallV(x, z - 1)) {
          walls.quad(
            [x1, 0, z0], [x0, 0, z0], [x0, wh, z0], [x1, wh, z0],
            [0, 0, -1],
            [[x1 / 4, 0], [x0 / 4, 0], [x0 / 4, 1], [x1 / 4, 1]],
          );
        }
        if (!this.hasWallV(x, z + 1)) {
          walls.quad(
            [x0, 0, z1], [x1, 0, z1], [x1, wh, z1], [x0, wh, z1],
            [0, 0, 1],
            [[x0 / 4, 0], [x1 / 4, 0], [x1 / 4, 1], [x0 / 4, 1]],
          );
        }
      }
    }
    // Horizontal (east-west running) walls on cell north/south edges.
    for (let z = 0; z <= this.size; z++) {
      for (let x = 0; x < this.size; x++) {
        if (!this.hasWallH(x, z)) continue;
        const walls = wallBuilder(this.wallOwnerH[this.hIdx(x, z)]);
        const wh = this.wallHeightAt(x, z - 1, x, z);
        const wz = this.worldZ(z) - CELL / 2;
        const x0 = this.worldX(x) - CELL / 2 - T;
        const x1 = this.worldX(x) + CELL / 2 + T;
        const z0 = wz - T, z1 = wz + T;
        walls.quad(
          [x1, 0, z0], [x0, 0, z0], [x0, wh, z0], [x1, wh, z0],
          [0, 0, -1],
          [[x1 / 4, 0], [x0 / 4, 0], [x0 / 4, 1], [x1 / 4, 1]],
        );
        walls.quad(
          [x0, 0, z1], [x1, 0, z1], [x1, wh, z1], [x0, wh, z1],
          [0, 0, 1],
          [[x0 / 4, 0], [x1 / 4, 0], [x1 / 4, 1], [x0 / 4, 1]],
        );
        if (!this.hasWallH(x - 1, z)) {
          walls.quad(
            [x0, 0, z0], [x0, 0, z1], [x0, wh, z1], [x0, wh, z0],
            [-1, 0, 0],
            [[z0 / 4, 0], [z1 / 4, 0], [z1 / 4, 1], [z0 / 4, 1]],
          );
        }
        if (!this.hasWallH(x + 1, z)) {
          walls.quad(
            [x1, 0, z1], [x1, 0, z0], [x1, wh, z0], [x1, wh, z1],
            [1, 0, 0],
            [[z1 / 4, 0], [z0 / 4, 0], [z0 / 4, 1], [z1 / 4, 1]],
          );
        }
      }
    }

    for (const [key, b] of wallBuilders) {
      const [zone, id] = key.split("|");
      const mesh = new THREE.Mesh(b.build(), wallMat(id));
      mesh.userData.zone = zone; mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    this.buildFixtures();
    this.buildFurniture();
    this.buildDoors();
    this.buildStains();
    this.buildLandmarks();
    this.buildExit();

    scene.add(this.group);
  }

  /** v0.74 clean map: only current floor cluster renders (no stacked zones) */
  setVisibleZone(zone: string) {
    const show = new Set(zone === "ground" || zone === "backyard" ? ["ground", "backyard"] : [zone]);
    for (const child of this.group.children) {
      const z = child.userData.zone as string | undefined;
      if (z) child.visible = show.has(z);
    }
  }

  private buildFixtures() {
    const n = this.fixtures.length;

    // Small dome-ish ceiling lamps (placeholders, like the furniture).
    const panelGeo = new THREE.PlaneGeometry(0.42, 0.42);
    panelGeo.rotateX(Math.PI / 2); // face down
    const panelMat = new THREE.MeshBasicMaterial({ map: makeLightPanelTexture() });
    this.panelMesh = new THREE.InstancedMesh(panelGeo, panelMat, n);

    const frameGeo = new THREE.CylinderGeometry(0.3, 0.34, 0.1, 12);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2620, roughness: 0.85 });
    const frameMesh = new THREE.InstancedMesh(frameGeo, frameMat, n);

    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    for (const f of this.fixtures) {
      m.makeTranslation(f.pos.x, f.pos.y, f.pos.z);
      this.panelMesh.setMatrixAt(f.index, m);
      m.makeTranslation(f.pos.x, f.pos.y + 0.05, f.pos.z);
      frameMesh.setMatrixAt(f.index, m);
      if (f.state === "off") col.setRGB(0.012, 0.012, 0.01);
      else col.setRGB(f.base[0], f.base[1], f.base[2]); // HDR — feeds bloom
      this.panelMesh.setColorAt(f.index, col);
    }
    this.panelMesh.instanceMatrix.needsUpdate = true;
    if (this.panelMesh.instanceColor) this.panelMesh.instanceColor.needsUpdate = true;
    this.group.add(this.panelMesh, frameMesh);
  }

  setFixtureColor(index: number, r: number, g: number, b: number) {
    const col = new THREE.Color(r, g, b);
    this.panelMesh.setColorAt(index, col);
    if (this.panelMesh.instanceColor) this.panelMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Placeholder boxes for every furniture entry in the plan. Untextured
   * wood-ish (metal for appliances) — GLTF models replace them in a later
   * phase, keyed by `furnitureById` / `FurnitureInstance.def.id`.
   */
  private buildFurniture() {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f5232, roughness: 0.85 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.9 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x60646a, roughness: 0.55, metalness: 0.5 });
    const metalIds = new Set(["car", "fridge", "tool-cabinet", "garage-shelf", "tires"]);
    const darkIds = new Set(["fireplace", "tv-stand"]);

    for (const def of FURNITURE) {
      const rot = def.rotY ?? 0;
      const mat = metalIds.has(def.id) ? metalMat : darkIds.has(def.id) ? darkWoodMat : woodMat;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(def.w, def.h, def.d), mat);
      mesh.position.set(
        hxToWorld(def.x + def.w / 2),
        def.h / 2,
        hzToWorld(def.z + def.d / 2),
      );
      mesh.rotation.y = rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.zone = ROOMS.find((r) => r.id === def.room)?.zone ?? "ground";
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.group.add(mesh);
      this.furniture.push({ def, mesh });
      this.furnitureById.set(def.id, mesh);
    }
  }

  private buildExit() {
    const facing = this.exit.facing;
    const angle = Math.atan2(facing.x, facing.z);

    const doorGroup = new THREE.Group();
    doorGroup.position.copy(this.exit.doorPos);
    doorGroup.rotation.y = angle;

    const doorMat = new THREE.MeshStandardMaterial({
      map: makeDoorTexture(this.seed),
      roughness: 0.55,
      metalness: 0.35,
    });
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.2, 0.09), doorMat);
    door.castShadow = true;
    doorGroup.add(door);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2c2e2a, roughness: 0.7, metalness: 0.4 });
    const sideGeo = new THREE.BoxGeometry(0.09, 2.32, 0.14);
    const left = new THREE.Mesh(sideGeo, frameMat);
    left.position.set(-0.64, 0.05, 0);
    const right = new THREE.Mesh(sideGeo, frameMat);
    right.position.set(0.64, 0.05, 0);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.1, 0.14), frameMat);
    top.position.set(0, 1.18, 0);
    doorGroup.add(left, right, top);

    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x8a8d86, roughness: 0.35, metalness: 0.8 }),
    );
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, -0.08, 0.09);
    doorGroup.add(bar);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, 0.2),
      new THREE.MeshBasicMaterial({
        map: makeExitSignTexture(),
        color: new THREE.Color(1.6, 1.6, 1.6),
      }),
    );
    sign.position.set(0, 1.45, 0.12);
    doorGroup.add(sign);

    const light = new THREE.PointLight(0x39ff63, 2.2, 7, 2);
    light.position.set(0, 1.35, 0.45);
    doorGroup.add(light);

    doorGroup.userData.zone = "ground";
    this.exit.door = door;
    this.exit.sign = sign;
    this.exit.light = light;
    this.group.add(doorGroup);
  }

  /* --------------------------- v0.3 doors --------------------------- */

  /** v0.80 CC0 stain decals on room walls (Screaming Brain) */
  private buildStains() {
    const mat = new THREE.MeshStandardMaterial({
      map: loadHorrorTexture("horror-stain.jpg"), transparent: true, opacity: 0.85,
      roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    });
    const rng = mulberry32(this.seed ^ 0x57a1);
    for (const r of ROOMS) {
      if (r.id.startsWith("h") || r.id.startsWith("v-")) continue;
      for (let i = 0; i < 2; i++) {
        const w = 1.6 + rng() * 1.8;
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.8), mat);
        const north = rng() > 0.5;
        const hx = r.rect.x0 + 2 + rng() * Math.max(1, r.rect.x1 - r.rect.x0 - 4);
        plane.position.set(hxToWorld(hx), 1.15, hzToWorld(north ? r.rect.z0 + 0.07 : r.rect.z1 - 0.07));
        if (!north) plane.rotation.y = Math.PI;
        plane.userData.zone = "ground";
        this.group.add(plane);
      }
    }
  }

  /**
   * v0.129 corridor landmarks: each arm gets a distinct wall treatment from
   * the existing Screaming Brain CC0 textures so the player can orient by
   * looking, no text/arrows. NW=big stain, NE=metal plate, spine=dark stone,
   * SW=grime wall, SE=dark red brick, deep south=stain+metal, EW link=floor
   * stain strips, hall=metal panels flanking the gate. Panels sit 0.07m off
   * the wall face; floor strips 0.02m up. No geometry/door changes.
   */
  private buildLandmarks() {
    type Panel = [tex: string, hx: number, hz: number, rotY: number, w: number, tint: number];
    const panels: Panel[] = [
      // NW arm — stain
      ["horror-stain.jpg", 26.5, 9.07, 0, 3.4, 0xc9a37e],
      ["horror-stain.jpg", 18.07, 16, Math.PI / 2, 3.4, 0xc9a37e],
      ["horror-stain.jpg", 12, 20.07, 0, 3.0, 0xc9a37e],
      // NE arm — metal plate
      ["horror-metal.jpg", 44, 9.07, 0, 3.0, 0x9fb4c4],
      ["horror-metal.jpg", 53.93, 18, -Math.PI / 2, 3.4, 0x9fb4c4],
      ["horror-metal.jpg", 57, 25.07, 0, 3.0, 0x9fb4c4],
      // central spine — dark stone
      ["horror-stone.jpg", 36.93, 15, -Math.PI / 2, 3.0, 0x8f9a8a],
      ["horror-stone.jpg", 39, 33.07, 0, 3.4, 0x8f9a8a],
      ["horror-stone.jpg", 43, 62.93, Math.PI, 2.6, 0x8f9a8a],
      // SW arm — grime wall
      ["horror-wall.jpg", 4.07, 31, Math.PI / 2, 3.4, 0xd8c49a],
      ["horror-wall.jpg", 21, 31.93, Math.PI, 3.4, 0xd8c49a],
      ["horror-wall.jpg", 18, 55.07, 0, 3.4, 0xd8c49a],
      // SE arm — dark red brick
      ["horror-brick.jpg", 67.93, 35, -Math.PI / 2, 3.4, 0xa86048],
      ["horror-brick.jpg", 47, 41.07, 0, 3.0, 0xa86048],
      ["horror-brick.jpg", 67.93, 56, -Math.PI / 2, 3.4, 0xa86048],
      ["horror-brick.jpg", 58, 62.93, Math.PI, 3.4, 0xa86048],
      // deep south — stain west, metal east
      ["horror-stain.jpg", 38.07, 69, Math.PI / 2, 3.0, 0xc9a37e],
      ["horror-metal.jpg", 39.93, 67.5, -Math.PI / 2, 2.6, 0x9fb4c4],
      // hall — metal panels flanking the sole gate (north wall)
      ["horror-metal.jpg", 32.4, 6.07, 0, 2.2, 0xb8c8d4],
      ["horror-metal.jpg", 38.6, 6.07, 0, 2.2, 0xb8c8d4],
    ];
    const mats = new Map<string, THREE.MeshStandardMaterial>();
    const matFor = (tex: string, tint: number) => {
      const key = `${tex}|${tint}`;
      let m = mats.get(key);
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          map: loadHorrorTexture(tex), color: tint, roughness: 0.95,
          transparent: tex.includes("stain"), opacity: tex.includes("stain") ? 0.9 : 1,
          depthWrite: !tex.includes("stain"), polygonOffset: true, polygonOffsetFactor: -1,
        });
        mats.set(key, m);
      }
      return m;
    };
    for (const [tex, hx, hz, rotY, w, tint] of panels) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.3), matFor(tex, tint));
      plane.position.set(hxToWorld(hx), 1.35, hzToWorld(hz));
      plane.rotation.y = rotY;
      plane.receiveShadow = true;
      plane.userData.zone = "ground";
      this.group.add(plane);
    }
    // EW link corridor + spine floor stain strips (existing CC0 stain tex)
    const floorMat = new THREE.MeshStandardMaterial({
      map: loadHorrorTexture("horror-stain.jpg"), color: 0x9a7a5a, roughness: 1,
      transparent: true, opacity: 0.55, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1,
    });
    const strips: [hx: number, hz: number, alongZ: boolean][] = [
      [26, 22, false], [46, 22, false], // EW link
      [35.5, 18, true], [34, 47.5, false], [38.5, 69, true], // spine/deep
      [24, 9.5, false], [48, 9.5, false], // hall approaches W/E
    ];
    for (const [hx, hz, alongZ] of strips) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.5), floorMat);
      plane.rotation.set(-Math.PI / 2, 0, alongZ ? Math.PI / 2 : 0);
      plane.position.set(hxToWorld(hx), 0.02, hzToWorld(hz));
      plane.receiveShadow = true;
      plane.userData.zone = "ground";
      this.group.add(plane);
    }
  }

  private buildDoors() {
    const doorMat = new THREE.MeshStandardMaterial({
      map: makeDoorTexture(this.seed + 31), roughness: 0.8,
    });
    const lockedDoorMat = new THREE.MeshStandardMaterial({
      map: loadHorrorTexture("horror-metal.jpg"), roughness: 0.55, metalness: 0.45,
    });
    const knobMat = new THREE.MeshStandardMaterial({ color: 0x8a7a4a, roughness: 0.4, metalness: 0.7 });
    DOORWAYS.forEach((d, index) => {
      const gx = d.x + HOUSE_OX, gz = d.z + HOUSE_OZ;
      const pivot = new THREE.Group();
      let pos: THREE.Vector3;
      let baseAngle: number;
      if (d.kind === "V") {
        pivot.position.set(hxToWorld(d.x), 0, hzToWorld(d.z));
        pos = new THREE.Vector3(hxToWorld(d.x), 1.1, hzToWorld(d.z + 1));
        baseAngle = -Math.PI / 2; // panel extends +z when closed
      } else {
        pivot.position.set(hxToWorld(d.x), 0, hzToWorld(d.z));
        pos = new THREE.Vector3(hxToWorld(d.x + 1), 1.1, hzToWorld(d.z));
        baseAngle = 0; // panel extends +x when closed
      }
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.16, 0.07), d.between.some((r) => LOCKED_ROOMS.includes(r)) ? lockedDoorMat : doorMat);
      panel.position.set(0.95, 1.08, 0);
      panel.castShadow = true;
      panel.receiveShadow = true;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), knobMat);
      knob.position.set(1.78, 1.02, 0.08);
      pivot.add(panel, knob);
      const locked = d.between.some((r) => LOCKED_ROOMS.includes(r));
      const openAngle = locked ? baseAngle : baseAngle + 1.85;
      pivot.rotation.y = openAngle; // locked rooms start shut
      pivot.userData.zone = ROOMS.find((r) => r.id === d.between[0])?.zone ?? "ground";
      this.group.add(pivot);
      this.doors.push({
        index, kind: d.kind,
        cells: [{ x: gx, z: gz }, d.kind === "V" ? { x: gx, z: gz + 1 } : { x: gx + 1, z: gz }],
        pos, open: !locked, pushT: 0, jamT: 0, pivot, baseAngle, angle: openAngle, swingV: 0, locked,
      });
      if (locked) {
        const st = this.doors[this.doors.length - 1];
        for (const c of st.cells) {
          this.closedDoorEdges.add(`${st.kind}:${c.x},${c.z}`);
          this.lockedDoorEdges.add(`${st.kind}:${c.x},${c.z}`); // v0.130
        }
      }
    });
  }

  /** Flip a door open/closed; updates blocking edges immediately. */
  setDoorOpen(d: DoorState, open: boolean, impulse = 2.2) {
    d.open = open;
    d.pushT = 0;
    d.swingV += (open ? 1 : -1) * impulse; // v0.64 thrown swing, spring settles
    for (const c of d.cells) {
      const key = `${d.kind}:${c.x},${c.z}`;
      if (open) { this.closedDoorEdges.delete(key); this.lockedDoorEdges.delete(key); }
      else {
        this.closedDoorEdges.add(key);
        if (d.locked) this.lockedDoorEdges.add(key); else this.lockedDoorEdges.delete(key); // v0.130
      }
    }
  }

  updateDoors(dt: number) {
    for (const d of this.doors) {
      const target = d.open ? d.baseAngle + 1.85 : d.baseAngle;
      if (d.pushT <= 0 && Math.abs(target - d.angle) < 0.001 && Math.abs(d.swingV) < 0.01) continue; // v0.86 settled doors cost nothing
      // v0.64 spring: overshoot + settle; while she pushes, panel rattles
      const stiff = 26, damp = 6.5;
      d.swingV += ((target - d.angle) * stiff - d.swingV * damp) * dt;
      d.angle += d.swingV * dt;
      const rattle = d.pushT > 0 ? Math.sin(performance.now() * 0.045) * (d.jamT > 0 ? 0.07 : 0.035) : 0; // v0.90 jammed door shakes harder
      d.pivot.rotation.y = d.angle + rattle;
    }
  }

  /** Nearest door the player is looking at within reach, or null. */
  doorInReach(camPos: THREE.Vector3, camDir: THREE.Vector3): DoorState | null {
    let best: DoorState | null = null;
    let bestD = 2.3;
    for (const d of this.doors) {
      const dx = d.pos.x - camPos.x, dz = d.pos.z - camPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > bestD) continue;
      const dot = dist > 0.01 ? (dx * camDir.x + dz * camDir.z) / dist : 1;
      if (dot > 0.4) { best = d; bestD = dist; }
    }
    return best;
  }

  /* --------------------------- collision --------------------------- */

  /**
   * Push a circle (player/entity footprint) out of walls and blocking
   * furniture. Mutates and returns `p`.
   */
  collide(p: THREE.Vector3, radius: number): THREE.Vector3 {
    const c = this.cellOf(p.x, p.z);
    const T = WALL_HALF;

    const resolveBox = (minX: number, maxX: number, minZ: number, maxZ: number) => {
      const nx = Math.max(minX, Math.min(p.x, maxX));
      const nz = Math.max(minZ, Math.min(p.z, maxZ));
      const ddx = p.x - nx;
      const ddz = p.z - nz;
      const distSq = ddx * ddx + ddz * ddz;
      if (distSq < radius * radius) {
        if (distSq > 1e-9) {
          const dist = Math.sqrt(distSq);
          p.x = nx + (ddx / dist) * radius;
          p.z = nz + (ddz / dist) * radius;
        } else {
          const pushL = p.x - minX, pushR = maxX - p.x;
          const pushB = p.z - minZ, pushF = maxZ - p.z;
          const m = Math.min(pushL, pushR, pushB, pushF);
          if (m === pushL) p.x = minX - radius;
          else if (m === pushR) p.x = maxX + radius;
          else if (m === pushB) p.z = minZ - radius;
          else p.z = maxZ + radius;
        }
      }
    };

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = c.x + dx, cz = c.z + dz;

        if (cx < 0 || cz < 0 || cx >= this.size || cz >= this.size) continue;

        // west edge wall of (cx,cz)
        if (this.hasWallV(cx, cz)) {
          const wx = this.worldX(cx) - CELL / 2;
          resolveBox(
            wx - T, wx + T,
            this.worldZ(cz) - CELL / 2 - T, this.worldZ(cz) + CELL / 2 + T,
          );
        }
        // east edge wall (west wall of cx+1)
        if (this.hasWallV(cx + 1, cz)) {
          const wx = this.worldX(cx) + CELL / 2;
          resolveBox(
            wx - T, wx + T,
            this.worldZ(cz) - CELL / 2 - T, this.worldZ(cz) + CELL / 2 + T,
          );
        }
        // north edge wall of (cx,cz)
        if (this.hasWallH(cx, cz)) {
          const wz = this.worldZ(cz) - CELL / 2;
          resolveBox(
            this.worldX(cx) - CELL / 2 - T, this.worldX(cx) + CELL / 2 + T,
            wz - T, wz + T,
          );
        }
        // south edge wall (north wall of cz+1)
        if (this.hasWallH(cx, cz + 1)) {
          const wz = this.worldZ(cz) + CELL / 2;
          resolveBox(
            this.worldX(cx) - CELL / 2 - T, this.worldX(cx) + CELL / 2 + T,
            wz - T, wz + T,
          );
        }
      }
    }

    // v0.3: closed doors are thin boxes across their opening.
    for (const d of this.doors) {
      if (d.open) continue;
      if (Math.abs(d.pos.x - p.x) > 2 || Math.abs(d.pos.z - p.z) > 2) continue;
      if (d.kind === "V") resolveBox(d.pos.x - 0.07, d.pos.x + 0.07, d.pos.z - 1, d.pos.z + 1);
      else resolveBox(d.pos.x - 1, d.pos.x + 1, d.pos.z - 0.07, d.pos.z + 0.07);
    }
    // v0.7 barricade crate: solid box in its cell
    for (const key of this.barricadeCells) {
      const [bx, bz] = key.split(",").map(Number);
      const wx = this.worldX(bx), wz = this.worldZ(bz);
      if (Math.abs(wx - p.x) < 2 && Math.abs(wz - p.z) < 2)
        resolveBox(wx - 0.42, wx + 0.42, wz - 0.42, wz + 0.42);
    }
    // Blocking furniture placeholders (~50 boxes — cheap enough unindexed).
    for (const b of this.furnitureBoxes) {
      resolveBox(b.minX, b.maxX, b.minZ, b.maxZ);
    }
    return p;
  }

  /** Is this world-space point inside a wall or blocking furniture? (XZ) */
  solidAtWorld(px: number, pz: number): boolean {
    const c = this.cellOf(px, pz);
    if (this.cell(c.x, c.z) === SOLID) return true;
    const T = WALL_HALF;
    if (this.hasWallV(c.x, c.z) && px - (this.worldX(c.x) - CELL / 2) <= T) return true;
    if (this.hasWallV(c.x + 1, c.z) && (this.worldX(c.x) + CELL / 2) - px <= T) return true;
    if (this.hasWallH(c.x, c.z) && pz - (this.worldZ(c.z) - CELL / 2) <= T) return true;
    if (this.hasWallH(c.x, c.z + 1) && (this.worldZ(c.z) + CELL / 2) - pz <= T) return true;
    for (const b of this.furnitureBoxes) {
      if (px >= b.minX && px <= b.maxX && pz >= b.minZ && pz <= b.maxZ) return true;
    }
    return false;
  }

  /** v0.63 nearest open cell (spiral) — patrol/search targets that land
      inside furniture resolve to a walkable neighbour instead of failing. */
  nearestOpenCell(x: number, z: number, maxR = 6): { x: number; z: number } | null {
    if (!this.isBlocked(x, z)) return { x, z };
    for (let r = 1; r <= maxR; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          if (!this.isBlocked(x + dx, z + dz)) return { x: x + dx, z: z + dz };
        }
      }
    }
    return null;
  }

  /** Random reachable open cell at least `minDistFromSpawn` walking cells out. */
  randomOpenCell(rng: Rand, minDistFromSpawn = 0): { x: number; z: number } {
    const S = this.size;
    for (let i = 0; i < 400; i++) {
      const x = 1 + Math.floor(rng() * (S - 2));
      const z = 1 + Math.floor(rng() * (S - 2));
      const d = this.distFromSpawn[z * S + x];
      if (this.cell(x, z) === OPEN && d >= minDistFromSpawn) return { x, z };
    }
    return this.spawnCell;
  }

  /**
   * A random open cell at least `minDist` WALKING cells (wall-aware BFS)
   * from (cx, cz) — later kill-chain tiers walk in from far away. Falls
   * back to the farthest reachable cell if nothing is that far out.
   */
  distantCellFrom(
    from: { x: number; z: number },
    minDist: number,
    rng: Rand,
  ): { x: number; z: number } {
    const S = this.size;
    const dist = new Int32Array(S * S).fill(-1);
    const queue: number[] = [from.z * S + from.x];
    dist[queue[0]] = 0;
    let qi = 0;
    let best = queue[0];
    while (qi < queue.length) {
      const cur = queue[qi++];
      if (dist[cur] > dist[best]) best = cur;
      const cx = cur % S, cz = Math.floor(cur / S);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!this.canMove(cx, cz, dx, dz)) continue;
        const ni = (cz + dz) * S + (cx + dx);
        if (dist[ni] === -1) {
          dist[ni] = dist[cur] + 1;
          queue.push(ni);
        }
      }
      const pp = this.portalPartner(cx, cz, true);
      if (pp) {
        const ni = pp.z * S + pp.x;
        if (dist[ni] === -1) { dist[ni] = dist[cur] + 6; queue.push(ni); }
      }
    }
    const far = queue.filter((i) => dist[i] >= minDist);
    const pick = far.length > 0
      ? far[Math.floor(rng() * far.length)]
      : best;
    return { x: pick % S, z: Math.floor(pick / S) };
  }
}
