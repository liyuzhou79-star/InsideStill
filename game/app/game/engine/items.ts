import * as THREE from "three";
import { Level } from "./level";
import { loadGLTF } from "./gltf";
import { mulberry32, shuffle } from "./rng";
import { AMMO_PER_BOX, WEAPONS, WeaponId } from "./weapons";
import { HideSpotState } from "./hiding";
import { hxToWorld, hzToWorld, LOCKED_ROOMS, ROOMS } from "./house";

/** v0.2 door locks: three locks, three tools (own design). */
export const DOOR_LOCKS = [
  { id: "padlock", name: "挂锁", tool: "brass-key", toolName: "黄铜钥匙" },
  { id: "chain", name: "铁锁", tool: "bolt-cutters", toolName: "铁钥匙" },
  { id: "bolt", name: "铜锁", tool: "crowbar", toolName: "铜钥匙" },
  { id: "electric", name: "电锁", tool: "screwdriver", toolName: "螺丝刀" },
] as const;
export const TOOL_NAMES: Record<string, string> = {
  "brass-key": "黄铜钥匙",
  "bolt-cutters": "铁钥匙",
  crowbar: "铜钥匙",
  screwdriver: "螺丝刀",
  gasoline: "汽油桶",
  "spark-plug": "火花塞",
  "car-key": "车钥匙",
  book: "旧书",
  map: "地窖地图",
};

export type Interactable =
  | { type: "pickup"; index: number; label: string }
  | { type: "hiding"; index: number; label: string }
  | { type: "door"; label: string };

/** A weapon or ammo crate floating/spinning in the world, waiting for [E]. */
export interface Pickup {
  spawnId: string;
  kind: "weapon" | "ammo" | "tool" | "battery";
  /** weapon id or "ammo-9mm" */
  item: string;
  label: string;
  group: THREE.Group;
  basePos: THREE.Vector3;
  phase: number;
  taken: boolean;
  /** cloned materials, emissive-pulsed so pickups read in the dark */
  mats: THREE.MeshStandardMaterial[];
}

/** item id -> GLTF slug for pickup models */
const PICKUP_SLUGS: Record<string, string> = {
  handgun: "handgun",
  axe: "axe",
  shovel: "shovel",
  "ammo-9mm": "ammo-box",
  "brass-key": "key",
};
/** pickup model size (longest axis, meters) when not a configured weapon */
const PICKUP_FALLBACK_SIZE = 0.38;

export class Items {
  pickups: Pickup[] = [];
  exitOpen = false;
  /** v0.2: all three door locks removed */
  exitUnlocked = false;
  /** v0.2: lock ids still on the front door */
  locksLeft: string[] = DOOR_LOCKS.filter((l) => l.id !== "electric").map((l) => l.id);
  /** v0.2: which of the five own presets this run uses (0-4) */
  readonly presetIndex: number;

  private doorSwing = 0;
  private beyondLight!: THREE.PointLight;
  private beyondGlow!: THREE.Mesh;
  private vTo = new THREE.Vector3(); // scratch — called every frame

  constructor(
    private level: Level,
    seed: number,
    scene: THREE.Scene,
    private hideSpots: HideSpotState[] = [],
    presetIndex = 0,
  ) {
    // v0.77 cellar: books/keys random rooms every run (seeded), map at entry
    this.presetIndex = presetIndex;
    const rng = mulberry32(seed ^ 0x9e3779b9);
    const cellarRooms = ROOMS.filter((r) => /^c\d+$/.test(r.id));
    const shuffled = shuffle(rng, [...cellarRooms]);
    const spot = (r: (typeof cellarRooms)[number]) => ({
      x: (r.rect.x0 + r.rect.x1) / 2 + (rng() * 6 - 3),
      y: 0.9,
      z: (r.rect.z0 + r.rect.z1) / 2 + (rng() * 4 - 2),
    });
    const preset = [
      ...shuffled.slice(0, 8).map((r) => ({ item: "book", room: r.id, pos: spot(r) })),
      ...shuffle(rng, cellarRooms.filter((r) => !LOCKED_ROOMS.includes(r.id))).slice(0, 3).map((r, i) => ({
        item: ["brass-key", "bolt-cutters", "crowbar"][i], room: r.id, pos: spot(r),
      })),
      { item: "map", room: "entry", pos: { x: 5, y: 0.9, z: 40 } },
    ];
    // preset items + the remaining fixed weapons so every run is armed-able
    const presetItems = new Set(preset.map((i) => i.item));
    const extraWeapons = this.level.itemSpawns.filter(
      (s) => s.type === "weapon" && !presetItems.has(s.item),
    );
    const spawns: { id: string; kind: Pickup["kind"]; item: string; pos: THREE.Vector3 }[] = [
      ...preset.map((i, n) => ({
        id: `cellar-${n}`,
        kind: (TOOL_NAMES[i.item] ? "tool" : i.item === "ammo-9mm" ? "ammo" : "weapon") as Pickup["kind"],
        item: i.item,
        pos: new THREE.Vector3(hxToWorld(i.pos.x), i.pos.y, hzToWorld(i.pos.z)),
      })),
      ...extraWeapons.map((s) => ({ id: s.id, kind: "weapon" as const, item: s.item, pos: s.pos })),
      // v0.3 flashlight batteries (fixed spots, own placement)
      ...[
        { x: 17, y: 1.0, z: 20 }, { x: 47, y: 0.9, z: 5 },
        { x: 7, y: 0.9, z: 21 }, { x: 57, y: 0.9, z: 30 },
      ].map((pos, n) => ({
        id: `battery-${n}`, kind: "battery" as const, item: "battery",
        pos: new THREE.Vector3(hxToWorld(pos.x), pos.y, hzToWorld(pos.z)),
      })),
    ];
    for (const s of spawns) {
      const label =
        s.kind === "battery"
          ? "拿电池（手电回满）"
          : s.kind === "tool"
          ? `拿起${TOOL_NAMES[s.item]}`
          : s.kind === "weapon"
            ? (WEAPONS[s.item as WeaponId]?.pickupName ?? `拿起 ${s.item}`)
            : `拿 9MM 子弹 (${AMMO_PER_BOX})`;
      const group = new THREE.Group();
      group.position.copy(s.pos);
      scene.add(group);
      const pickup: Pickup = {
        spawnId: s.id,
        kind: s.kind,
        item: s.item,
        label,
        group,
        basePos: s.pos.clone(),
        phase: rng() * 10,
        taken: false,
        mats: [],
      };
      this.pickups.push(pickup);
      if (PICKUP_SLUGS[s.item]) this.loadPickupModel(pickup);
      else this.buildToolMesh(pickup);
    }

    // The white unknown waiting behind the exit door.
    const facing = this.level.exit.facing;
    const behind = this.level.exit.doorPos.clone().addScaledVector(facing, -0.6);
    this.beyondGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 3),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.7, 1.55) }),
    );
    this.beyondGlow.position.set(behind.x, 1.4, behind.z);
    this.beyondGlow.lookAt(
      this.level.exit.doorPos.clone().addScaledVector(facing, 2),
    );
    this.beyondGlow.visible = false;
    scene.add(this.beyondGlow);

    this.beyondLight = new THREE.PointLight(0xfff8e8, 0, 9, 1.6);
    this.beyondLight.position.set(
      this.level.exit.doorPos.x + facing.x,
      1.6,
      this.level.exit.doorPos.z + facing.z,
    );
    scene.add(this.beyondLight);
  }

  /**
   * Async fire-and-forget GLTF load for a pickup (the engine prewarms the
   * cache, so this resolves fast). Normalized like the weapon viewmodels:
   * longest axis to size, centered, feet on the group's y=0 so the item
   * rests on whatever surface the spawn point marks.
   */
  private loadPickupModel(pickup: Pickup) {
    const slug = PICKUP_SLUGS[pickup.item];
    if (!slug) return;
    const size =
      pickup.kind === "weapon"
        ? (WEAPONS[pickup.item as WeaponId]?.pickupSize ?? PICKUP_FALLBACK_SIZE)
        : PICKUP_FALLBACK_SIZE;
    void loadGLTF(`./assets/models/${slug}/scene.glb`)
      .then((gltf) => {
        if (pickup.taken) return;
        const root = gltf.scene.clone(true);
        const box = new THREE.Box3().setFromObject(root);
        const dim = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const s = size / Math.max(dim.x, dim.y, dim.z, 1e-6);
        root.scale.setScalar(s);
        root.position.set(-center.x * s, -box.min.y * s, -center.z * s);
        root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = false;
          // Clone materials (the GLTF cache shares them) so the emissive
          // pulse doesn't leak into every instance of the model.
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const cloned = mats.map((m) => {
            const c = m.clone() as THREE.MeshStandardMaterial;
            if ("emissive" in c) {
              c.emissive = new THREE.Color(0xffe0a0);
              c.emissiveIntensity = 0.1;
              pickup.mats.push(c);
            }
            return c;
          });
          mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
        });
        pickup.group.add(root);
      })
      .catch((err) => console.error(`failed to load pickup ${slug}:`, err));
  }

  /** Procedural glowing tool (钳子/撬棍) — no external model needed. */
  private buildToolMesh(pickup: Pickup) {
    const color = pickup.item === "battery" ? 0xffcc33 : pickup.item === "bolt-cutters" ? 0xff5533 : pickup.item === "gasoline" ? 0xff8833 : pickup.item === "spark-plug" ? 0xffe066 : pickup.item === "car-key" ? 0xaaffaa : 0x66ccff;
    const mat = new THREE.MeshStandardMaterial({
      color: 0x888888, emissive: new THREE.Color(color), emissiveIntensity: 0.35,
      metalness: 0.7, roughness: 0.35,
    });
    pickup.mats.push(mat);
    const bar = new THREE.Mesh(pickup.item === "gasoline" ? new THREE.BoxGeometry(0.3, 0.42, 0.18) : new THREE.BoxGeometry(0.07, 0.07, 0.55), mat);
    bar.position.y = 0.12;
    bar.rotation.x = 0.5;
    pickup.group.add(bar);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.18), mat);
    head.position.set(0, 0.24, -0.22);
    pickup.group.add(head);
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 0.3, 8),
      new THREE.MeshStandardMaterial({ color: 0x332211, roughness: 0.9 }),
    );
    grip.rotation.x = Math.PI / 2 - 0.5;
    grip.position.set(0, 0.02, 0.22);
    pickup.group.add(grip);
  }

  /**
   * v0.2: try to remove one front-door lock with held tools.
   * Returns a Chinese message; sets exitUnlocked when the last lock goes.
   */
  tryUnlock(tools: Set<string>): string {
    for (const lock of DOOR_LOCKS) {
      if (!this.locksLeft.includes(lock.id)) continue;
      if (tools.has(lock.tool)) {
        this.locksLeft = this.locksLeft.filter((id) => id !== lock.id);
        if (this.locksLeft.length === 0) {
          this.exitUnlocked = true;
          return `${lock.name}开了——大门三道锁全开，快跑！`;
        }
        return `${lock.name}开了，还剩 ${this.locksLeft.length} 道锁`;
      }
      return `${lock.name}锁着——需要${lock.toolName}`;
    }
    return "大门已经开了";
  }

  /** Cheap cone test — what the player could grab right now. */
  findInteractable(camPos: THREE.Vector3, camDir: THREE.Vector3): Interactable | null {
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (p.taken) continue;
      const to = this.vTo.subVectors(p.group.position, camPos);
      const d = to.length();
      if (d < 2.4 && to.normalize().dot(camDir) > 0.72) {
        return { type: "pickup", index: i, label: p.label };
      }
    }
    for (let i = 0; i < this.hideSpots.length; i++) {
      const s = this.hideSpots[i];
      if (s.occupied) continue;
      const to = this.vTo.subVectors(s.anchor, camPos);
      const d = to.length();
      // generous cone — you face a big piece of furniture, not a page
      const need = s.def.kind === "wardrobe" ? 0.5 : 0.32;
      if (d < 2.5 && to.normalize().dot(camDir) > need) {
        return {
          type: "hiding",
          index: i,
          label: s.def.kind === "wardrobe" ? "躲进衣柜" : "钻到床底",
        };
      }
    }
    const toDoor = this.vTo.subVectors(this.level.exit.doorPos, camPos);
    const dd = toDoor.length();
    if (dd < 3 && toDoor.normalize().dot(camDir) > 0.7) {
      return this.exitUnlocked
        ? { type: "door", label: this.exitOpen ? "逃出去" : "推开大门" }
        : { type: "door", label: `大门还剩 ${this.locksLeft.length} 道锁` };
    }
    return null;
  }

  /** [E] on a weapon/ammo pickup — the engine feeds it to the inventory. */
  takePickup(index: number): Pickup {
    const p = this.pickups[index];
    p.taken = true;
    p.group.visible = false;
    return p;
  }

  openExit() {
    if (this.exitOpen) return;
    this.exitOpen = true;
    this.beyondGlow.visible = true;
    this.beyondLight.intensity = 9;
  }

  update(dt: number, time: number) {
    // Pickups hover and turn slowly, glowing faintly — "thing", not
    // "furniture", at the edge of the torch cone.
    for (const p of this.pickups) {
      if (p.taken) continue;
      p.group.rotation.y = time * 0.9 + p.phase;
      p.group.position.y = p.basePos.y + 0.07 + Math.sin(time * 2 + p.phase) * 0.03;
      const isKey = p.item.includes("key"); const glow = (p.item === "book" ? 0.22 : isKey ? 0.3 : 0.08) + (Math.sin(time * (isKey ? 3.4 : 2.1) + p.phase) + 1) * (p.item === "book" ? 0.12 : isKey ? 0.18 : 0.06); // v0.102 keys glint faster than books
      for (const m of p.mats) m.emissiveIntensity = glow;
    }

    // Door swings open once the player pushes it.
    if (this.exitOpen && this.doorSwing < 1) {
      this.doorSwing = Math.min(1, this.doorSwing + dt * 0.8);
      const ease = 1 - Math.pow(1 - this.doorSwing, 3);
      this.level.exit.door.rotation.y = -ease * 1.9;
      this.level.exit.door.position.x = -Math.sin(ease * 1.9) * 0.55;
      this.level.exit.door.position.z = -(1 - Math.cos(ease * 1.9)) * 0.55;
    }

    // Pulse the exit light once the kill chain has released the door.
    if (this.exitUnlocked && !this.exitOpen) {
      this.level.exit.light.intensity = 5 + Math.sin(time * 3.2) * 2.4;
    }
  }
}
