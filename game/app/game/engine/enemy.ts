import * as THREE from "three";
import { Level, groundHeightWorld } from "./level";
import { GltfInstance, instantiate } from "./gltf";
import { mulberry32, Rand, randRange } from "./rng";
import { DOORWAYS, HOUSE_OX, HOUSE_OZ, LOCKED_ROOMS, PORTALS, ROOMS } from "./house";
import { CHECK_STANDOFF, HideSpotState } from "./hiding";

export type EnemyState = "dormant" | "roam" | "stalk" | "chase" | "search";

export interface EnemyContext {
  playerPos: THREE.Vector3;
  playerHead: THREE.Vector3;
  camDir: THREE.Vector3;
  playerSpeed: number;
  /** v0.7 chase prediction */
  playerVel?: THREE.Vector3;
  playerSprinting: boolean;
  playerSneaking: boolean;
  /** P5: player is inside a wardrobe / under a bed — invisible, silent */
  playerHidden: boolean;
  flashlightOn: boolean;
  time: number;
}

export interface EnemyConfig {
  slug: string;
  displayName: string;
  /** normalized world height in meters (bbox-scaled on load) */
  height: number;
  /** extra yaw (rad) so the model's face points along movement */
  yawOffset: number;
  speedMultipliers: { roam: number; stalk: number; chase: number; search: number };
  killRange: number;
  /** seconds from attack start to the killing blow */
  attackWindup: number;
  hp: number;
  clips: {
    idle: string;
    walk: string;
    run?: string; // falls back to time-scaled walk
    attack: string;
    hit?: string;
    death?: string; // no clip -> procedural collapse
    search?: string;
    /** P5: bending over a hiding spot to look inside (else attack clip) */
    check?: string;
    spawnIntro?: string;
  };
  /** timescale for the run clip (walk reused as run wants ~1.6) */
  runTimeScale: number;
  /** meters walked per footstep event */
  stepLength: number;
  /** seconds between screeches while chasing */
  screechInterval: number;
  /** scene-graph nodes to hide (variant props shipped inside the GLB) */
  hideNodes?: string[];
}

/** v0.3: one hunter — our own procedural old lady (no external model). */
export const ENEMIES: EnemyConfig[] = [
  {
    slug: "old-lady",
    displayName: "老太太",
    height: 1.62,
    yawOffset: 0,
    speedMultipliers: { roam: 0.85, stalk: 0.9, chase: 0.95, search: 0.85 },
    killRange: 1.3,
    attackWindup: 0.45,
    hp: 100,
    clips: { idle: "Idle", walk: "Walk", attack: "Attack" },
    runTimeScale: 1,
    stepLength: 0.55,
    screechInterval: 7,
  },
  {
    // v0.78 second hunter: small, quick patrol/search, slower chase
    slug: "small-one",
    displayName: "小个子",
    height: 1.22,
    yawOffset: 0,
    speedMultipliers: { roam: 1.15, stalk: 1.05, chase: 0.78, search: 1.1 },
    killRange: 1.15,
    attackWindup: 0.4,
    hp: 70,
    clips: { idle: "Idle", walk: "Walk", attack: "Attack" },
    runTimeScale: 1.25,
    stepLength: 0.4,
    screechInterval: 9,
  },
  {
    // v0.114 third hunter: tall, slow patrol, relentless chase, deep south spawn
    slug: "tall-one",
    displayName: "高个子",
    height: 1.88,
    yawOffset: 0,
    speedMultipliers: { roam: 0.72, stalk: 0.95, chase: 0.9, search: 0.95 },
    killRange: 1.45,
    attackWindup: 0.55,
    hp: 140,
    clips: { idle: "Idle", walk: "Walk", attack: "Attack" },
    runTimeScale: 0.9,
    stepLength: 0.75,
    screechInterval: 11,
  },
];

// Base speeds (m/s). Chase deliberately faster than player sprint 4.7:
// tier1 ≈6.7, tier2 ≈6.9, tier3 ≈7.1 — hide, don't outrun.
const ROAM_SPEED = 1.3;
const STALK_SPEED = 2.15;
const CHASE_SPEED = 4.6; // v0.123 fair: normal main ≈4.23 m/s < player sprint 4.7; easy ≈3.59, fast ≈4.83
const SEARCH_SPEED = 2.4;

/**
 * v0.130 corridor patrol graph (MAP 1 arms). Nodes are corridor junctions /
 * arm ends in house-local cells; edges are "walk to that node next" — the
 * actual route is A* on foot through doorways, never a teleport. At each
 * node she prefers the least-recently-visited neighbour and avoids an
 * immediate U-turn unless the arm is a dead end, so patrol reads as walking
 * the arms (NW / NE / spine / SW / far-west / SE / deep-south / EW link)
 * instead of ping-ponging a fixed loop. The three hunters start on
 * different arms with different visit memory, so they split up naturally.
 */
const PATROL_NODES: { id: string; x: number; z: number }[] = [
  { id: "hall", x: 35, z: 10 }, { id: "nw1", x: 24, z: 9 },
  { id: "nw2", x: 18, z: 16 }, { id: "nw3", x: 11, z: 20 },
  { id: "sw1", x: 4, z: 31 }, { id: "sw2", x: 16, z: 30 },
  { id: "midw", x: 24, z: 30 }, { id: "sw3", x: 20, z: 47 },
  { id: "sw4", x: 14, z: 55 }, { id: "spine1", x: 35, z: 18 },
  { id: "spine2", x: 30, z: 21 }, { id: "spine3", x: 34, z: 33 },
  { id: "spine4", x: 44, z: 41 }, { id: "spine5", x: 35, z: 47 },
  { id: "spine6", x: 25, z: 56 }, { id: "spine7", x: 38, z: 61 },
  { id: "deep", x: 38, z: 70 }, { id: "ewe", x: 48, z: 21 },
  { id: "ne1", x: 48, z: 9 }, { id: "ne2", x: 52, z: 18 },
  { id: "ne3", x: 60, z: 25 }, { id: "se1", x: 66, z: 34 },
  { id: "se2", x: 52, z: 41 }, { id: "se3", x: 57, z: 47 },
  { id: "se4", x: 66, z: 55 }, { id: "se5", x: 58, z: 61 },
];
const PATROL_EDGES: Record<string, string[]> = {
  hall: ["nw1", "ne1", "spine1"], nw1: ["hall", "nw2"],
  nw2: ["nw1", "nw3", "spine2"], nw3: ["nw2", "sw1"],
  sw1: ["nw3", "sw2"], sw2: ["sw1", "midw"],
  midw: ["sw2", "spine2", "spine3"], sw3: ["spine5", "sw4"],
  sw4: ["sw3", "spine6"], spine1: ["hall", "spine2"],
  spine2: ["spine1", "midw", "ewe", "nw2"], spine3: ["midw", "spine4"],
  spine4: ["spine3", "se2", "spine5"], spine5: ["spine4", "sw3", "spine6"],
  spine6: ["spine5", "sw4", "spine7"], spine7: ["spine6", "deep", "se5"],
  deep: ["spine7"], ewe: ["spine2", "ne2"],
  ne1: ["hall", "ne2"], ne2: ["ne1", "ewe", "ne3"],
  ne3: ["ne2", "se1"], se1: ["ne3", "se2"],
  se2: ["se1", "spine4", "se3"], se3: ["se2", "se4"],
  se4: ["se3", "se5"], se5: ["se4", "spine7"],
};
/** v0.130 room-peek fairness: per-room cooldown + per-enemy gap (seconds) */
const PEEK_ROOM_CD = 90;
const PEEK_GAP = 25;

const FADE = 0.25;

// --- P5 hiding: caught-entering + search paranoia ---
/** seen entering within this window = the enemy knows where you went */
export const CAUGHT_WINDOW = 1.5;
/** chance per search-waypoint pick to go look inside a nearby hiding spot */
const PARANOIA_CHANCE = 0.32; // v0.7 she checks hiding spots more
/** min seconds between two paranoia checks */
const PARANOIA_COOLDOWN = 8;
/** only spots within this of the last-seen position are worth a look */
const PARANOIA_RADIUS = 14;

/**
 * A hunter: the Wanderer's proven grid AI (A*, state machine, perception,
 * observed-freeze, horror director) driving a real animated GLTF character
 * instead of the old procedural body.
 */
export class Enemy {
  state: EnemyState = "dormant";
  pos = new THREE.Vector3();
  root = new THREE.Group();
  frozen = false;
  hp: number;
  /** dying or dead — AI halted, corpse stays in the world */
  dying = false;
  dead = false;

  onScreech: (() => void) | null = null;
  onKill: (() => void) | null = null;
  onStep: (() => void) | null = null;
  onDeath: (() => void) | null = null;
  /** v0.2 knockdown-not-kill: downed timer + hooks */
  downedT = 0;
  onDown: (() => void) | null = null;
  onRise: (() => void) | null = null;
  get downed(): boolean { return this.downedT > 0; }
  /** P5: starts walking over to look inside a hiding spot (audio hook) */
  onCheckSpot: (() => void) | null = null;
  /** P6: horror-director teleport — old spot vanishes, new spot appears (VFX) */
  onTeleport: ((from: THREE.Vector3, to: THREE.Vector3) => void) | null = null;
  /** P5: wired by the engine — live occupancy of every hiding spot */
  hidingSpots: HideSpotState[] = [];
  /** v0.3 difficulty params (set by engine): chase speed / hearing / notice / downed secs */
  chaseMult = 0.95;
  hearMult = 1;
  noticeMult = 1;
  downedSeconds = 40;
  /** v0.3 cheat menu */
  cheatSpeedMult = 1;
  deaf = false;
  blind = false;
  /** v0.14 pepper-spray stun */
  stunT = 0;
  stun(seconds: number) { if (!this.downed) { this.stunT = Math.max(this.stunT, seconds); this.attackT = 0; } }
  /** v0.3 procedural old-lady body parts for animation */
  private lady = new THREE.Group();
  private ladyArmL!: THREE.Group;
  private ladyArmR!: THREE.Group;
  private ladyHead!: THREE.Group;
  private ladySkirt!: THREE.Mesh;
  private ladyPhase = 0;
  /** v0.6 selectable appearance: witch (default) / cane / procedural */
  private lookGlb: THREE.Group | null = null;
  private lookPhase = 0;
  /** v0.3 ESP: outline/fill shells synced to body meshes */
  private espPairs: { src: THREE.Mesh; outline: THREE.Mesh; fill: THREE.Mesh }[] = [];
  espOutline = false;
  espFill = false;

  private rng: Rand;
  private heading = 0;
  private modelGroup = new THREE.Group();
  private mixer: THREE.AnimationMixer;
  private actions: Map<string, THREE.AnimationAction>;
  private durations: Map<string, number>;
  private current: THREE.AnimationAction | null = null;

  // scratch vectors — keep the per-frame path allocation-free
  private vToPlayer = new THREE.Vector3();
  private vHead = new THREE.Vector3();
  private path: { x: number; z: number }[] = [];
  /** v0.61 path cursor (no shift() churn) + repath cache */
  private pathIdx = 0;
  private lastPathTarget: { x: number; z: number } | null = null;
  private visitedRooms = new Map<string, number>();
  private visitClock = 0;
  private repathTimer = 0;
  /** v0.4 cross-floor: portal cell she is heading to + partner to emerge at */
  private portalHop: { at: { x: number; z: number }; to: { x: number; z: number } } | null = null;
  /** v0.6 on foyer mezzanine/stair ramp (vs walking under it) */
  private elevated = false;
  /** v0.6 anti-stuck + patrol loop + stair transit (no visible teleport) */
  private stuckPos = new THREE.Vector3();
  private stuckT = 0;
  private patrolIdx = 0;
  /** v0.130 corridor patrol graph state */
  private patrolNode = -1;
  private patrolPrev = -1;
  private nodeVisit = new Map<string, number>();
  private nodeClock = 0;
  /** v0.130 dead-end room peek (roam) + fair search queue */
  private peekRoomCd = new Map<string, number>();
  private peekGapT = 12; // first peek not in the opening seconds
  private clockT = 0; // v0.130 own clock for peek cooldowns (seconds)
  private peekDwellT = 0;
  private waypointKind: "patrol" | "peek" | "searchRoom" | "other" = "other";
  private searchQueue: { x: number; z: number; room: boolean }[] = [];
  private searchOrigin: { x: number; z: number } | null = null;
  private searchMemory: { x: number; z: number }[] = [];
  private transit: { to: { x: number; z: number }; t: number; phase: number; fx: number; fz: number; hx: number; hz: number } | null = null;
  /** v0.6 vision cone: 100deg total core, 50-70deg peripheral, head scan */
  private scanPhase = 0;
  private scanOffset = 0;
  /** v0.64 alert snap pulse + spot-check cooldowns (hiding fairness) */
  private alertT = 0;
  private spotCheckCd = new Map<string, number>();
  private peripheralT = 0; private gazeBreakT = 0; private chaseT = 0; private chaseStamina = 1; private tiredT = 0; // v0.123 ramp+stamina
  private prevPos = new THREE.Vector3();
  onStairs: (() => void) | null = null;
  /** v0.7 AI evolution */
  anger = 0; // 0 calm .. 3 furious
  onLearnHide: (() => void) | null = null;
  onFakeLeave: ((phase: string) => void) | null = null;
  onSabotageLight: ((pos: THREE.Vector3) => void) | null = null;
  onBarricade: ((pos: THREE.Vector3) => void) | null = null;
  onAnger: ((stage: number) => void) | null = null;
  private hideMemory = new Map<string, number>();
  private fakeLeave: { phase: number; t: number; back: THREE.Vector3 } | null = null;
  private fakeLeaveCd = 20;
  private lightCd = 25;
  private barricadeCd = 30;
  private noiseMemory: { x: number; z: number; n: number }[] = [];
  private wasHidden = false;
  get mood(): string {
    if (this.state === "chase") return "追逐中";
    return ["哼唱巡逻", "警觉", "愤怒", "暴怒"][Math.min(3, this.anger)];
  }
  private spotKey(spot: HideSpotState) {
    return `${spot.def.room}:${spot.def.pos.x.toFixed(1)},${spot.def.pos.z.toFixed(1)}`;
  }
  learnHideSpot(spot: HideSpotState, strong = false) {
    const k = this.spotKey(spot);
    const n = (this.hideMemory.get(k) ?? 0) + (strong ? 2 : 1);
    this.hideMemory.set(k, n);
    try {
      const raw = JSON.parse(localStorage.getItem("laowu-hide-memory") ?? "{}");
      raw[k] = Math.min(9, (raw[k] ?? 0) + (strong ? 2 : 1));
      localStorage.setItem("laowu-hide-memory", JSON.stringify(raw));
    } catch { /* private mode */ }
    if (n >= 2) this.onLearnHide?.();
  }
  private loadHideMemory() {
    try {
      const raw = JSON.parse(localStorage.getItem("laowu-hide-memory") ?? "{}");
      for (const [k, v] of Object.entries(raw)) if (typeof v === "number") this.hideMemory.set(k, v);
    } catch { /* ignore */ }
  }
  raiseAnger(by = 1) {
    const before = this.anger;
    this.anger = Math.min(3, this.anger + by);
    if (this.anger !== before) this.onAnger?.(this.anger);
  }
  private waypoint: { x: number; z: number } | null = null;
  private lastKnownPlayer = new THREE.Vector3();
  /** seconds since the player was last visible — starts "never" */
  private losLostTime = 999;
  private observedTime = 0;
  private searchTimer = 0;
  private farFromPlayerTime = 0;
  private screechTimer = 0;
  private stepAcc = 0;
  private vTeleportFrom = new THREE.Vector3(); // scratch for the P6 teleport event

  // P5: walking over to look inside a hiding spot
  private checkSpot: { spot: HideSpotState; stand: THREE.Vector3 } | null = null;
  private checkT = 0; // >0: look-in anim playing, resolves at 0
  private paranoiaCd = 0;

  // one-shot modes
  private spawnT = 0; // >0: playing the materialize intro
  private attackT = 0; // >0: attack anim running, blow lands at 0
  private hitT = 0; // >0: flinching from damage
  private deathT = 0;
  private deathDur = 1.4;
  private collapse = false; // no death clip -> procedural fall

  constructor(
    private level: Level,
    seed: number,
    readonly cfg: EnemyConfig,
    inst?: GltfInstance,
  ) {
    this.rng = mulberry32(seed ^ 0xbeef);
    // v0.130 split the arms: each hunter starts patrolling a different arm
    const startId = cfg.slug === "small-one" ? "nw2" : cfg.slug === "tall-one" ? "se3" : "spine3";
    this.patrolNode = PATROL_NODES.findIndex((n) => n.id === startId);
    PATROL_NODES.forEach((n, i) => this.nodeVisit.set(n.id, (i * 7 + this.patrolNode * 3) % 11));
    this.loadHideMemory();
    this.hp = cfg.hp;
    if (!inst) {
      // v0.3: procedural body — empty mixer/actions, animate() drives her.
      this.mixer = new THREE.AnimationMixer(this.root);
      this.actions = new Map();
      this.durations = new Map();
      this.buildOldLady();
      this.root.add(this.lady);
      this.root.visible = false;
      // v0.6 appearance picker (settings): default Witch (CC0 static GLB,
      // procedurally animated), cane old lady (CC0), or procedural lady.
      let look = "witch";
      try { look = localStorage.getItem("laowu-enemy-look") ?? "witch"; } catch { /* default */ }
      if (["witch", "cane", "ghost", "witch-red", "ghost-pale"].includes(look)) {
        const slug = look.startsWith("witch") ? "witch" : look.startsWith("ghost") ? "ghost-woman" : "cane-lady";
        const tint = look === "witch-red" ? 0.62 : look === "ghost-pale" ? 1.25 : 0.55;
        void instantiate(slug).then((inst) => {
          const bbox = new THREE.Box3().setFromObject(inst.root);
          const h = Math.max(0.01, bbox.max.y - bbox.min.y);
          const sc = 1.72 / h;
          const g = new THREE.Group();
          g.scale.setScalar(sc);
          g.position.set(-((bbox.min.x + bbox.max.x) / 2) * sc, -bbox.min.y * sc,
            -((bbox.min.z + bbox.max.z) / 2) * sc);
          inst.root.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.castShadow = true;
              const m = mesh.material as THREE.MeshStandardMaterial;
              if (m && "color" in m) { m.color.multiplyScalar(tint); if (look === "witch-red") m.color.r = Math.min(1, m.color.r * 1.9); if (look === "ghost-pale") { m.color.g *= 1.05; m.color.b *= 1.2; } m.roughness = 0.95; }
            }
          });
          g.add(inst.root);
          this.lookGlb = g;
          this.root.add(g);
          this.lady.visible = false;
          // ESP shells for the GLB body too
          const outlineMat = new THREE.MeshBasicMaterial({
            color: 0xff2a2a, side: THREE.BackSide, depthTest: false, transparent: true, opacity: 0.95 });
          const fillMat = new THREE.MeshBasicMaterial({
            color: 0xff2a2a, depthTest: false, transparent: true, opacity: 0.55 });
          const srcs: THREE.Mesh[] = [];
          g.traverse((o) => { if ((o as THREE.Mesh).isMesh) srcs.push(o as THREE.Mesh); });
          for (const src of srcs) {
            const outline = new THREE.Mesh(src.geometry, outlineMat);
            outline.renderOrder = 998; outline.visible = this.espOutline; outline.matrixAutoUpdate = false;
            const fill = new THREE.Mesh(src.geometry, fillMat);
            fill.renderOrder = 997; fill.visible = this.espFill; fill.matrixAutoUpdate = false;
            this.root.add(outline, fill);
            this.espPairs.push({ src, outline, fill });
          }
        }).catch((err) => {
          // keep procedural lady, but record why (settings/diagnosis)
          try { localStorage.setItem("laowu-model-error", `${slug}: ${String(err).slice(0, 120)}`); } catch { /* ignore */ }
        });
      }
      return;
    }
    this.mixer = inst.mixer;
    this.actions = inst.actions;
    this.durations = inst.durations;

    // Hide variant props BEFORE measuring — they skew the bounds.
    for (const name of cfg.hideNodes ?? []) {
      const node = inst.root.getObjectByName(name);
      if (node) node.visible = false;
    }
    // Normalize: exact height, feet on the floor, face along +Z.
    // Bind-pose Box3.setFromObject lies for skinned meshes (raw geometry
    // bounds ignore the skeleton, and this rig's rest pose is collapsed),
    // so strike the idle pose first, then union pose-aware bounds per mesh.
    const idleAction = this.actions.get(cfg.clips.idle);
    if (idleAction) {
      idleAction.play();
      this.current = idleAction;
      this.mixer.update(0.05);
    }
    inst.root.updateMatrixWorld(true);
    const bbox = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    inst.root.traverse((o) => {
      const sm = o as THREE.SkinnedMesh;
      if (sm.isSkinnedMesh) {
        sm.skeleton.update();
        sm.computeBoundingBox();
        if (sm.boundingBox) bbox.union(tmpBox.copy(sm.boundingBox).applyMatrix4(sm.matrixWorld));
      } else if ((o as THREE.Mesh).isMesh) {
        const mesh = o as THREE.Mesh;
        mesh.geometry.computeBoundingBox();
        if (mesh.geometry.boundingBox) {
          bbox.union(tmpBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld));
        }
      }
    });
    const h = Math.max(0.01, bbox.max.y - bbox.min.y);
    const s = cfg.height / h;
    this.modelGroup.scale.setScalar(s);
    // Feet on the floor AND centered — some rigs stand meters off-origin,
    // and the offset scales up with the model.
    this.modelGroup.position.set(
      -((bbox.min.x + bbox.max.x) / 2) * s,
      -bbox.min.y * s,
      -((bbox.min.z + bbox.max.z) / 2) * s,
    );
    this.modelGroup.rotation.y = cfg.yawOffset;
    this.modelGroup.add(inst.root);
    this.modelGroup.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = false;
      }
    });
    this.root.add(this.modelGroup);
    this.root.visible = false;
  }

  addTo(scene: THREE.Scene) {
    scene.add(this.root);
  }

  /** Approximate head — the death cinematic wrenches the camera here. */
  get headWorldPos(): THREE.Vector3 {
    return this.vHead.set(this.pos.x, this.cfg.height * 0.88, this.pos.z);
  }

  /* ----------------------------- lifecycle ----------------------------- */

  activate(cell?: { x: number; z: number }) {
    if (this.state !== "dormant") return;
    const c = cell ?? this.level.entitySpawnCell;
    this.teleportToCell(c.x, c.z);
    const intro = this.cfg.clips.spawnIntro;
    if (intro && this.actions.has(intro)) {
      // Materializes in front of you: play the intro, AI suspended.
      this.spawnT = this.durations.get(intro) ?? 1.5;
      this.playClip(intro, { once: true });
      this.state = "roam"; // state is roam; spawnT gates the AI below
    } else {
      this.setState("roam");
      this.playLocomotion(0);
    }
  }

  takeDamage(amount: number, hitPoint?: THREE.Vector3) {
    void hitPoint; // a later phase will aim flinches at the hit location
    if (this.dying || this.downedT > 0 || this.state === "dormant") return;
    this.hp -= amount;
    if (this.hp <= 0) {
      this.knockDown();
      return;
    }
    // Flinch: brief hit reaction, locomotion resumes right after.
    this.hitT = 0.55;
    this.attackT = 0;
    const hit = this.cfg.clips.hit;
    if (hit && this.actions.has(hit)) this.playClip(hit, { once: true });
  }

  /**
   * Loud noises (gunfire, melee swings) pull the hunt toward the sound.
   * A stalker/chaser already knows where you are — this wakes roamers and
   * re-aims a searcher at the shot.
   */
  hearNoise(pos: THREE.Vector3, radius: number, kind = "") {
    if (this.deaf) return;
    if (this.dying || this.dead || this.downedT > 0 || this.state === "dormant") return;
    // v0.4: cross-floor noise is muffled — only loud sounds carry between floors
    const sameZone = this.level.zoneOfWorld(this.pos.x, this.pos.z) === this.level.zoneOfWorld(pos.x, pos.z);
    // v0.72 cross-zone: only loud sounds carry between floors
    if (!sameZone && radius < 18) return;
    let effDist = sameZone ? this.pos.distanceTo(pos) : 14;
    const noLos = sameZone && kind !== "decoy" && !this.hasLOS(pos);
    // v0.71 walls muffle: same-zone noise without line of sight carries less
    if (noLos) effDist *= 1.35;
    if (effDist > radius * this.hearMult) return;
    this.lastKnownPlayer.copy(pos);
    // v0.72 no precise guidance without sight: she heads to the rough
    // direction, offset grows with distance (decoys stay exact lures)
    if (noLos) {
      const off = Math.min(3, effDist * 0.18);
      this.lastKnownPlayer.x += (Math.random() * 2 - 1) * off;
      this.lastKnownPlayer.z += (Math.random() * 2 - 1) * off;
    }
    // v0.7: repeated decoy (alarm/radio) at same spot -> she learns, searches shorter
    let decoyFactor = 1;
    if (kind === "decoy") {
      const hit = this.noiseMemory.find((m) => Math.hypot(m.x - pos.x, m.z - pos.z) < 4);
      if (hit) { hit.n++; decoyFactor = Math.max(0.35, 1 - hit.n * 0.22); }
      else this.noiseMemory.push({ x: pos.x, z: pos.z, n: 1 });
      if (this.noiseMemory.length > 6) this.noiseMemory.shift();
    }
    if (this.state === "roam" || this.state === "search") {
      this.waypoint = null; // repath straight at the noise
      this.setState("search");
      this.searchTimer *= decoyFactor * (1 + this.anger * 0.25) * (sameZone ? 1 : 0.55); // v0.72 cross-floor: vaguer, shorter search
    }
  }

  /** seconds since the player was last visible (999 = never seen) */
  get seenAgo(): number {
    return this.losLostTime;
  }

  /**
   * P5: walk to a hiding spot and look inside. If the player is still in
   * there when the look finishes, it's a drag-out kill; an empty spot just
   * sends the enemy back to searching. Fires when the player was SEEN
   * climbing in (caught-entering) and from search paranoia.
   */
  inspectHidingSpot(spot: HideSpotState) {
    if (this.dying || this.dead || this.downedT > 0 || this.state === "dormant") return;
    if ((this.spotCheckCd.get(this.spotKey(spot)) ?? 0) > 0 && !spot.occupied) return; // v0.64 no chain-checking same spot
    const standoff = CHECK_STANDOFF[spot.def.kind];
    const stand = new THREE.Vector3(
      spot.def.pos.x + Math.sin(spot.def.yaw) * standoff,
      0,
      spot.def.pos.z + Math.cos(spot.def.yaw) * standoff,
    );
    this.learnHideSpot(spot, spot.occupied);
    this.checkSpot = { spot, stand };
    this.checkT = 0;
    this.attackT = 0;
    this.path = []; this.pathIdx = 0; this.lastPathTarget = null;
    this.repathTimer = 0;
    this.waypoint = null;
    this.setState("search"); // the hunt narrows to this one piece of furniture
    this.onCheckSpot?.();
  }

  /** v0.2: weapons only knock her down — she gets back up. */
  knockDown(seconds = this.downedSeconds) {
    if (this.downedT > 0) return;
    this.downedT = seconds;
    this.attackT = 0;
    this.hitT = 0;
    this.spawnT = 0;
    this.checkSpot = null;
    this.checkT = 0;
    this.collapse = true;
    this.deathT = 0;
    this.deathDur = 1.4;
    this.onDown?.();
  }

  /** v0.2 five-day reset: back to far spawn, dormant until re-activated. */
  resetForDay(cell: { x: number; z: number }) {
    this.hp = this.cfg.hp;
    this.dying = false;
    this.dead = false;
    this.downedT = 0;
    this.collapse = false;
    this.modelGroup.rotation.x = 0;
    this.lady.rotation.x = 0;
        if (this.lookGlb) this.lookGlb.rotation.x = 0;
    this.attackT = 0;
    this.hitT = 0;
    this.checkSpot = null;
    this.checkT = 0;
    this.losLostTime = 999;
    this.anger = Math.min(1, this.anger);
    this.fakeLeave = null;
    this.state = "dormant";
    this.root.visible = false;
    this.teleportToCell(cell.x, cell.z);
    this.root.visible = false;
  }

  private die() {
    this.dying = true;
    this.deathT = 0;
    this.attackT = 0;
    this.hitT = 0;
    this.spawnT = 0;
    this.checkSpot = null;
    this.checkT = 0;
    const death = this.cfg.clips.death;
    if (death && this.actions.has(death)) {
      this.deathDur = this.durations.get(death) ?? 1.4;
      this.playClip(death, { once: true });
    } else {
      // No death clip — keel over procedurally.
      this.collapse = true;
      this.deathDur = 1.4;
    }
    this.onDeath?.();
  }

  /* ----------------------------- AI ----------------------------- */

  private teleportToCell(cx: number, cz: number) {
    this.pos.set(this.level.worldX(cx), 0, this.level.worldZ(cz));
    this.path = []; this.pathIdx = 0; this.lastPathTarget = null;
    this.waypoint = null;
    this.root.visible = true;
  }

  private setState(s: EnemyState) {
    if (s === this.state) return;
    const prev = this.state;
    this.state = s;
    this.path = []; this.pathIdx = 0; this.lastPathTarget = null;
    this.repathTimer = 0;
    if (s === "chase" || s === "stalk") this.peekDwellT = 0; // v0.130
    if (s === "chase" && prev !== "chase") {
      this.alertT = 0.65; this.chaseT = 0; // v0.123 reaction delay + accel ramp
      this.onScreech?.();
      this.screechTimer = this.cfg.screechInterval;
    }
    if (s === "search") { this.searchTimer = 7 + this.anger * 2.5; this.searchQueue = []; this.searchOrigin = null; } // v0.130 fresh fair queue
  }

  /** Straight-line visibility between enemy and player (grid based). */
  private hasLOS(target: THREE.Vector3): boolean {
    const a = this.level.cellOf(this.pos.x, this.pos.z);
    const b = this.level.cellOf(target.x, target.z);
    if (this.level.zoneOfCell(a.x, a.z) !== this.level.zoneOfCell(b.x, b.z)) return false;
    return this.level.lineOfSight(a.x, a.z, b.x, b.z);
  }

  update(dt: number, ctx: EnemyContext): void {
    // v0.2 downed: collapsed on the floor, timer counts to getting up.
    if (this.downedT > 0) {
      this.downedT -= dt;
      this.deathT += dt;
      const k = Math.min(1, this.deathT / 1.2);
      const ease = 1 - Math.pow(1 - k, 3);
      // rise back up in the last 1.5s
      const rise = this.downedT < 1.5 ? Math.max(0, this.downedT / 1.5) : 1;
      this.modelGroup.rotation.x = -ease * rise * Math.PI / 2;
      this.lady.rotation.x = -ease * rise * Math.PI / 2;
      if (this.lookGlb) this.lookGlb.rotation.x = -ease * rise * Math.PI / 2;
      this.root.position.copy(this.pos);
      this.root.rotation.y = this.heading;
      this.mixer.update(dt);
      if (this.downedT <= 0) {
        this.hp = this.cfg.hp;
        this.collapse = false;
        this.modelGroup.rotation.x = 0;
        this.lady.rotation.x = 0;
        if (this.lookGlb) this.lookGlb.rotation.x = 0;
        this.losLostTime = 999;
        this.raiseAnger(1); // v0.7 getting up angry
        this.setState("search");
        this.onRise?.();
      }
      return;
    }
    // Death plays out regardless of game state (mixer only).
    if (this.dying) {
      this.deathT += dt;
      if (this.collapse) {
        // Keel over backward and sink a touch — sells the fall without a rig.
        const k = Math.min(1, this.deathT / 1.2);
        const ease = 1 - Math.pow(1 - k, 3);
        // Pivot is at the feet — the body tips backward and lies flat.
        this.modelGroup.rotation.x = -ease * Math.PI / 2;
        if (this.deathT >= this.deathDur) this.dead = true;
      } else if (this.deathT >= this.deathDur + 0.1) {
        this.dead = true; // clip clamped on its last frame
      }
      this.root.position.copy(this.pos);
      this.root.rotation.y = this.heading;
      this.mixer.update(dt);
      return;
    }
    if (this.state === "dormant") return;
    if (this.dead) return;
    if (this.stunT > 0) { // v0.14 pepper spray: blind, rooted, loses you
      this.stunT -= dt; this.losLostTime = 999;
      this.root.position.copy(this.pos); this.root.rotation.y = this.heading + Math.sin(this.stunT * 9) * 0.12;
      this.mixer.update(dt);
      if (this.stunT <= 0) this.setState("search");
      return;
    }

    this.clockT += dt; // v0.130
    const toPlayer = this.vToPlayer.subVectors(ctx.playerPos, this.pos);
    const dist = toPlayer.length();
    // v0.6 vision cone: core 100deg total (50deg each side of facing,
    // facing includes head-scan sway), distance by difficulty
    // (noticeMult) and player stance; 50-70deg peripheral only notices
    // movement/sprint after a delay; behind her you are invisible
    // unless you make noise (hearing) or touch her.
    this.scanPhase += dt * (this.state === "search" ? 0.8 : 1);
    this.alertT = Math.max(0, this.alertT - dt);
    for (const [k, v] of this.spotCheckCd) { const nv = v - dt; if (nv <= 0) this.spotCheckCd.delete(k); else this.spotCheckCd.set(k, nv); }
    // v0.64 scan dwells at each end (shaped sine) instead of metronome sway;
    // searching scans wider. Vision follows the head, so dwell = readable gap.
    const rawScan = Math.sin(this.scanPhase * 0.65);
    const dwell = Math.sign(rawScan) * Math.pow(Math.abs(rawScan), 0.55);
    this.scanOffset = this.state === "chase" ? 0 : dwell * (this.state === "search" ? 0.62 : 0.45);
    const facing = this.heading + this.scanOffset;
    let angDiff = Math.atan2(toPlayer.x, toPlayer.z) - facing;
    while (angDiff > Math.PI) angDiff -= Math.PI * 2;
    while (angDiff < -Math.PI) angDiff += Math.PI * 2;
    const angDeg = Math.abs(angDiff) * 180 / Math.PI;
    const viewDist = (ctx.playerSneaking ? 11 : 22) * this.noticeMult * (ctx.flashlightOn ? 1 : 0.68); // v0.101 dark stealth: torch off shrinks sight
    // v0.130 FPS: sight range caps ~25m, so past 30m skip the LOS grid march
    const gridLos = dist <= 30 && this.hasLOS(ctx.playerPos) && !ctx.playerHidden && !this.blind;
    let los = false;
    if (gridLos && dist < 1.3) los = true; // touch
    else if (gridLos && angDeg <= 50 && dist <= viewDist) los = true;
    else if (gridLos && angDeg <= 70 && dist <= viewDist * 0.8
      && (ctx.playerSprinting || !ctx.playerSneaking)) {
      this.peripheralT += dt;
      if (this.peripheralT > (ctx.playerSprinting ? 0.45 : 0.9)) los = true;
    }
    if (!(gridLos && angDeg > 50 && angDeg <= 70)) this.peripheralT = 0;
    this.paranoiaCd -= dt;
    this.peekGapT -= dt; // v0.130
    if (this.peekDwellT > 0) this.peekDwellT -= dt;
    this.fakeLeaveCd -= dt; this.lightCd -= dt; this.barricadeCd -= dt;
    // v0.7: if you hide while she recently saw you / is searching nearby, she learns the spot
    if (ctx.playerHidden && !this.wasHidden && (this.losLostTime < 4 || (this.state === "search" && dist < 16))) {
      const near = this.hidingSpots
        .filter((sp) => sp.occupied)
        .sort((a, b) => a.def.pos.distanceTo(ctx.playerPos) - b.def.pos.distanceTo(ctx.playerPos))[0];
      if (near) this.learnHideSpot(near, this.losLostTime < 0.8); // v0.64 only truly seen entering counts strong
    }
    this.wasHidden = ctx.playerHidden;
    // v0.7 light sabotage: passing a lit room, she kills a light (engine applies)
    if (this.lightCd <= 0 && (this.state === "roam" || this.state === "search") && !this.frozen) {
      this.lightCd = 55 + this.rng() * 40 - this.anger * 8;
      this.onSabotageLight?.(this.pos.clone());
    }
    // v0.7 barricade: angry she shoves a crate into a doorway near the hunt
    if (this.barricadeCd <= 0 && this.anger >= 1 && this.state === "search") {
      this.barricadeCd = 90;
      this.onBarricade?.(this.lastKnownPlayer.clone());
    }

    // Spawn intro: visible, menacing, but not yet hunting.
    if (this.spawnT > 0) {
      this.spawnT -= dt;
      this.root.position.copy(this.pos);
      this.root.rotation.y = this.heading;
      this.mixer.update(dt);
      return;
    }

    // Is the player looking at me? (LOS + within view cone + lit)
    const facingDot = dist > 1e-6
      ? -(ctx.camDir.x * toPlayer.x + ctx.camDir.y * toPlayer.y + ctx.camDir.z * toPlayer.z) / dist
      : 1;
    const observed =
      los && dist < 24 && facingDot > 0.82 && (ctx.flashlightOn || dist < 7);

    if (los) {
      this.lastKnownPlayer.copy(ctx.playerPos);
      this.losLostTime = 0;
    } else {
      this.losLostTime += dt;
    }

    // ---------- hiding-spot check owns the AI while it runs ----------
    if (this.checkSpot) {
      this.updateSpotCheck(dt);
      return;
    }

    // ---------- state transitions ----------
    switch (this.state) {
      case "roam": {
        this.frozen = false;
        // Sneaking players are much harder to notice.
        const noticeRange = (ctx.playerSneaking ? 11 : 22) * this.noticeMult * (ctx.flashlightOn ? 1 : 0.68); // v0.101
        if (dist < noticeRange && (los || ctx.playerSprinting)) this.setState("stalk");
        // Horror director: if the player has been "safe" too long, close in.
        this.farFromPlayerTime = dist > 38 ? this.farFromPlayerTime + dt : 0;
        if (this.farFromPlayerTime > 24 && !los) {
          // v0.6: NO teleport relocation — she walks toward your area
          // through doors/stairs (catch-up pace while far and unseen).
          this.farFromPlayerTime = 0;
          const pc = this.level.cellOf(ctx.playerPos.x, ctx.playerPos.z);
          this.waypoint = pc;
          this.repathTimer = 0;
        }
        break;
      }
      case "stalk": {
        if (ctx.playerHidden) {
          // vanished into furniture — go poke around the last-seen spot
          this.setState("search");
          break;
        }
        this.frozen = observed && dist > 4.5;
        if (this.frozen) {
          this.observedTime += dt;
          if (this.observedTime > 3) {
            this.frozen = false;
            this.observedTime = 0;
            this.setState("chase"); // it knows that you know
          }
        } else {
          this.observedTime = Math.max(0, this.observedTime - dt * 0.5);
        }
        // v0.103 cellar rule: turn your back and walk calmly, she loses interest
        if (facingDot < 0.15 && dist > 7 && !ctx.playerSprinting) { this.gazeBreakT += dt; if (this.gazeBreakT > 1.4) { this.gazeBreakT = 0; this.setState("search"); break; } } else this.gazeBreakT = 0;
        if (dist < (ctx.playerSneaking ? 5.5 : 8) * this.noticeMult && los && !this.frozen) this.setState("chase");
        if (dist > 36) this.setState("roam");
        break;
      }
      case "chase": {
        // v0.104 cellar rule: the small one freezes in a direct torch beam
        this.frozen = this.cfg.slug === "small-one" && observed && ctx.flashlightOn && dist > 3;
        if (this.frozen) { this.observedTime += dt; if (this.observedTime > 2.2) { this.frozen = false; this.observedTime = 0; } } else this.observedTime = Math.max(0, this.observedTime - dt);
        // Climbing into furniture mid-chase snaps the thread instantly —
        // unless it saw you climb in (the engine fires a spot check then).
        if (ctx.playerHidden) {
          this.setState("search");
          break;
        }
        // Breaking line of sight is rewarded sooner — duck around a corner
        // and hold your nerve and it loses the thread.
        this.chaseT += dt; this.chaseStamina = Math.max(0, this.chaseStamina - dt / 9);
        if (this.chaseStamina <= 0) { this.tiredT += dt; if (this.tiredT > 3) { this.tiredT = 0; this.chaseStamina = 0.45; this.setState("search"); break; } }
        if (this.losLostTime > 3.5 && dist > 11) this.setState("search");
        // An active chase keeps screaming — you should never feel safe.
        this.screechTimer -= dt;
        if (this.screechTimer <= 0) {
          this.screechTimer = this.cfg.screechInterval;
          this.onScreech?.();
        }
        break;
      }
      case "search": {
        this.frozen = false;
        this.searchTimer -= dt;
        if (los && dist < 20) { this.fakeLeave = null; this.setState("chase"); }
        else if (this.fakeLeave) {
          const fl = this.fakeLeave;
          fl.t -= dt;
          if (fl.phase === 0 && fl.t <= 0) { // walked away, now listen outside
            fl.phase = 1; fl.t = 3.5;
            this.waypoint = this.level.cellOf(this.pos.x, this.pos.z);
            this.path = []; this.pathIdx = 0; this.lastPathTarget = null;
            this.onFakeLeave?.("listen");
          } else if (fl.phase === 1 && fl.t <= 0) { // come back and check again
            fl.phase = 2;
            this.lastKnownPlayer.copy(fl.back);
            this.waypoint = null; this.path = []; this.pathIdx = 0; this.lastPathTarget = null; this.repathTimer = 0;
            this.searchTimer = 6 + this.anger * 2;
            this.onFakeLeave?.("return");
          } else if (fl.phase === 2 && this.searchTimer <= 0) {
            this.fakeLeave = null; this.setState("roam");
          }
        }
        else if (this.searchTimer <= 0) {
          // v0.7 fake leave: sometimes footsteps fade, then she returns
          if (this.fakeLeaveCd <= 0 && this.rng() < 0.55) {
            this.fakeLeaveCd = 45;
            // v0.63 fake-leave stays in her zone (was: any open cell house-wide,
            // so she could "leave" through a stair portal and never come back)
            const here = this.level.cellOf(this.pos.x, this.pos.z);
            const zoneHere = this.level.zoneOfCell(here.x, here.z);
            let away: { x: number; z: number } | null = null;
            for (let i = 0; i < 24 && !away; i++) {
              const ang = this.rng() * Math.PI * 2;
              const cand = this.level.nearestOpenCell(
                here.x + Math.round(Math.cos(ang) * 8), here.z + Math.round(Math.sin(ang) * 8), 3);
              if (cand && this.level.zoneOfCell(cand.x, cand.z) === zoneHere && this.aStar(here, cand)) away = cand;
            }
            if (!away) away = here;
            this.fakeLeave = { phase: 0, t: 6, back: this.lastKnownPlayer.clone() };
            this.waypoint = away; this.path = []; this.pathIdx = 0; this.lastPathTarget = null; this.repathTimer = 0;
            this.searchTimer = 999;
            this.onFakeLeave?.("leave");
          } else this.setState("roam");
        }
        break;
      }
    }

    // ---------- attack ----------
    // In range: commit to a swing; the blow lands when the windup ends.
    if (this.hitT > 0) {
      this.hitT -= dt; // flinching — no attack, no movement
    } else if (this.attackT > 0) {
      // Face the player through the swing.
      this.heading = Math.atan2(toPlayer.x, toPlayer.z);
      this.attackT -= dt;
      if (this.attackT <= 0 && dist < this.cfg.killRange + 0.8) {
        this.onKill?.();
      }
    } else if (dist < this.cfg.killRange && los) {
      this.attackT = this.cfg.attackWindup;
      this.playClip(this.cfg.clips.attack, { once: true });
    }

    // ---------- pathing ----------
    const m = this.cfg.speedMultipliers;
    if (this.state !== "chase") this.chaseStamina = Math.min(1, this.chaseStamina + dt / 6);
    const ramp = this.state === "chase" ? Math.min(1, this.chaseT / 1.8) * (this.chaseStamina <= 0 ? 0.45 : 1) : 1; // v0.123
    const speed = ramp * (this.frozen || this.attackT > 0 || this.hitT > 0 || this.peekDwellT > 0 || this.fakeLeave?.phase === 1
      ? 0
      : this.state === "chase"
        ? CHASE_SPEED * m.chase * this.chaseMult / 0.95
        : this.state === "stalk"
          ? STALK_SPEED * m.stalk
          : this.state === "search"
            ? SEARCH_SPEED * m.search
            : ROAM_SPEED * m.roam * (dist > 30 && !los ? 1.25 : 1))
        * (1 + this.anger * (this.state === "chase" ? 0.045 : 0.09)) * this.cheatSpeedMult;

    // v0.6 stair transit: she visibly climbs (y rises), crosses, descends
    // on the other floor — no instant pop to a room centre.
    if (this.transit) {
      // v0.63 walked stairs: climb forward+up the flight, cross zones at
      // the top (ends are in different floor areas, never both in view),
      // then walk down the far flight into the cell. No mid-air pop.
      const tr = this.transit;
      tr.t += dt;
      const DUR = 1.4;
      if (tr.phase === 0) {
        const k = Math.min(1, tr.t / DUR);
        this.pos.x = tr.fx + tr.hx * 2.2 * k;
        this.pos.z = tr.fz + tr.hz * 2.2 * k;
        this.pos.y = 2.4 * k;
        if (k >= 1) {
          tr.phase = 1; tr.t = 0;
          const tx = this.level.worldX(tr.to.x), tz = this.level.worldZ(tr.to.z);
          this.teleportToCell(tr.to.x, tr.to.z);
          this.pos.x = tx - tr.hx * 2.2; this.pos.z = tz - tr.hz * 2.2;
          this.pos.y = 2.4;
          tr.fx = this.pos.x; tr.fz = this.pos.z;
          this.onStairs?.();
        }
      } else {
        const k = Math.min(1, tr.t / DUR);
        this.pos.x = tr.fx + tr.hx * 2.2 * k;
        this.pos.z = tr.fz + tr.hz * 2.2 * k;
        this.pos.y = 2.4 * (1 - k);
        if (k >= 1) { this.transit = null; this.pos.y = 0; this.repathTimer = 0; }
      }
      this.animate(dt, 1.2);
      return;
    }
    if (this.portalHop) {
      const wx = this.level.worldX(this.portalHop.at.x);
      const wz = this.level.worldZ(this.portalHop.at.z);
      if (Math.hypot(wx - this.pos.x, wz - this.pos.z) < 0.9) {
        this.transit = { to: this.portalHop.to, t: 0, phase: 0,
          fx: this.pos.x, fz: this.pos.z, hx: Math.sin(this.heading), hz: Math.cos(this.heading) };
        this.portalHop = null;
      }
    }
    this.repathTimer -= dt;
    if (this.repathTimer <= 0 && !this.frozen && this.attackT <= 0 && this.hitT <= 0) {
      this.repathTimer = this.state === "chase" ? 0.35 : 0.8;
      this.computePath(ctx);
    }

    // Close-range chase with clear LOS: steer straight at them, no grid wobble.
    const directSteer = !this.frozen && this.attackT <= 0 && this.hitT <= 0 &&
      this.state === "chase" && los && dist < 7;

    // v0.61 substep movement: at low fps / fast chase one step could tunnel
    // through a wall corner; split so each step <=0.22m and collide each time
    const steps = Math.max(1, Math.min(4, Math.ceil((speed * dt) / 0.22)));
    const sdt = dt / steps;
    for (let i = 0; i < steps; i++) {
      if (directSteer) {
        const dir = toPlayer.normalize();
        this.heading = Math.atan2(dir.x, dir.z);
        this.pos.x += dir.x * speed * sdt;
        this.pos.z += dir.z * speed * sdt;
        this.level.collide(this.pos, 0.38);
      } else if (!this.frozen && this.attackT <= 0 && this.hitT <= 0 && this.pathIdx < this.path.length) {
        this.stepAlongPath(sdt, speed, this.state === "chase" ? 9 : 5);
      } else break;
    }

    // v0.6 anti-stuck: intended to move but barely moved -> sidestep+repath
    this.stuckT += dt;
    if (this.stuckT > 1.1) {
      const moved = Math.hypot(this.pos.x - this.stuckPos.x, this.pos.z - this.stuckPos.z);
      if (speed > 0.4 && moved < 0.14 && !this.frozen) {
        // v0.123 no sidestep teleport: only repath, continuous movement
        this.waypoint = null;
        this.path = []; this.pathIdx = 0; this.lastPathTarget = null;
        this.repathTimer = 0;
      }
      this.stuckPos.copy(this.pos);
      this.stuckT = 0;
    }
    this.animate(dt, speed);
  }

  /** Walk the A* path, turning smoothly toward each waypoint. */
  private stepAlongPath(dt: number, speed: number, turnRate: number) {
    const wp = this.path[this.pathIdx];
    if (!wp) return;
    const wx = this.level.worldX(wp.x);
    const wz = this.level.worldZ(wp.z);
    const dx = wx - this.pos.x;
    const dz = wz - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < (this.state === "chase" ? 0.35 : 0.5)) { // v0.61 tighter cornering, less wall scrape
      this.pathIdx++;
    } else {
      const targetHeading = Math.atan2(dx, dz);
      let diff = targetHeading - this.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.heading += diff * Math.min(1, dt * turnRate);

      this.pos.x += Math.sin(this.heading) * speed * dt;
      this.pos.z += Math.cos(this.heading) * speed * dt;
      this.level.collide(this.pos, 0.38);
    }
  }

  /**
   * P5: the hiding-spot check. Walk to the stand point in front of the
   * opening, play the look-in anim, then resolve: occupied = drag-out kill,
   * empty = back to searching. Normal perception/attack is suspended — the
   * enemy is committed to this one piece of furniture.
   */
  private updateSpotCheck(dt: number) {
    const chk = this.checkSpot;
    if (!chk) return;

    if (this.hitT > 0) {
      this.hitT -= dt; // flinching — the appointment waits
      this.animate(dt, 0);
      return;
    }

    // The look-in is playing out; the grab lands as it ends.
    if (this.checkT > 0) {
      this.checkT -= dt;
      if (this.checkT <= 0) {
        // v0.64 grab lands only at the very end: slipping out during the
        // look-in (occupied already false) escapes — fair window, no narration.
        const occupied = chk.spot.occupied;
        this.spotCheckCd.set(this.spotKey(chk.spot), 25);
        this.checkSpot = null;
        this.waypoint = null;
        if (occupied) {
          this.onKill?.();
        } else {
          this.playLocomotion(0);
        }
      }
      this.animate(dt, 0);
      return;
    }

    const dStand = Math.hypot(chk.stand.x - this.pos.x, chk.stand.z - this.pos.z);
    if (dStand < 0.7) {
      // In place — bend down / yank the door and LOOK.
      this.heading = Math.atan2(
        chk.spot.def.pos.x - this.pos.x,
        chk.spot.def.pos.z - this.pos.z,
      );
      const want = this.cfg.clips.check ?? this.cfg.clips.attack;
      const clip = this.actions.has(want) ? want : this.cfg.clips.idle;
      this.checkT = Math.min(3.2, Math.max(1.2, this.durations.get(clip) ?? 1.4));
      this.playClip(clip, { once: true });
      this.animate(dt, 0);
      return;
    }

    const speed = SEARCH_SPEED * this.cfg.speedMultipliers.search;
    this.repathTimer -= dt;
    if (this.repathTimer <= 0) {
      this.repathTimer = 0.6;
      const from = this.level.cellOf(this.pos.x, this.pos.z);
      const to = this.level.cellOf(chk.stand.x, chk.stand.z);
      const path = this.aStar(from, to);
      if (!path) {
        // Stand point unreachable — give up on the spot rather than freeze.
        this.checkSpot = null;
        this.animate(dt, 0);
        return;
      }
      this.path = path; this.pathIdx = 0;
    }
    this.stepAlongPath(dt, speed, 5);
    this.animate(dt, speed);
  }


  /** v0.130 waypoint arrival by distance (path following stops ~0.5m short) */
  private arrivedAtWaypoint(from: { x: number; z: number }): boolean {
    if (!this.waypoint) return false;
    if (from.x === this.waypoint.x && from.z === this.waypoint.z) return true;
    const dx = this.level.worldX(this.waypoint.x) - this.pos.x;
    const dz = this.level.worldZ(this.waypoint.z) - this.pos.z;
    return dx * dx + dz * dz < 0.81 && this.pathIdx >= this.path.length;
  }

  private roomCentreCell(roomId: string): { x: number; z: number } | null {
    const r = ROOMS.find((q) => q.id === roomId);
    if (!r) return null;
    const c = {
      x: Math.floor((r.rect.x0 + r.rect.x1) / 2) + HOUSE_OX,
      z: Math.floor((r.rect.z0 + r.rect.z1) / 2) + HOUSE_OZ,
    };
    return this.level.nearestOpenCell(c.x, c.z, 4) ?? c;
  }

  /**
   * v0.130 fair search queue around the last-seen cell: nearest unlocked
   * dead-end rooms first (max 3, ordered by distance from last-seen only),
   * then the two nearest corridor nodes. Locked rooms excluded — she has
   * no key and never forces one.
   */
  private buildSearchQueue(lk: { x: number; z: number }): { x: number; z: number; room: boolean }[] {
    const rooms = ROOMS
      .filter((r) => r.id.startsWith("c") && !LOCKED_ROOMS.includes(r.id))
      .map((r) => ({ id: r.id, c: this.roomCentreCell(r.id) }))
      .filter((r): r is { id: string; c: { x: number; z: number } } => r.c !== null)
      .map((r) => ({ ...r, d: Math.hypot(r.c.x - lk.x, r.c.z - lk.z) }))
      .filter((r) => r.d <= 20)
      .sort((a, b) => a.d - b.d)
      .slice(0, 3)
      .map((r) => ({ x: r.c.x, z: r.c.z, room: true }));
    const nodes = PATROL_NODES
      .map((n) => ({ x: n.x + HOUSE_OX, z: n.z + HOUSE_OZ, room: false,
        d: Math.hypot(n.x + HOUSE_OX - lk.x, n.z + HOUSE_OZ - lk.z) }))
      .filter((n) => n.d <= 16)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2)
      .map(({ x, z, room }) => ({ x, z, room }));
    // interleave: room, node, room, room, node — she sweeps, not camps
    const out: { x: number; z: number; room: boolean }[] = [];
    if (rooms[0]) out.push(rooms[0]);
    if (nodes[0]) out.push(nodes[0]);
    if (rooms[1]) out.push(rooms[1]);
    if (rooms[2]) out.push(rooms[2]);
    if (nodes[1]) out.push(nodes[1]);
    return out;
  }

  /**
   * v0.130 roam waypoint: occasionally peek into a nearby unlocked dead-end
   * room (per-room 90s cooldown, per-enemy 25s gap, dwell-scan inside, then
   * back out the same door); otherwise walk the corridor-arm graph to the
   * least-recently-visited neighbouring node, no U-turn unless dead end.
   * Learned hiding rooms still bias the peek choice. Always on foot.
   */
  private pickPatrolWaypoint(from: { x: number; z: number }): { x: number; z: number } {
    const now = this.clockT; // v0.130 seconds, matches PEEK_ROOM_CD
    if (this.peekGapT <= 0 && this.rng() < 0.6) {
      const learnedRooms = new Set([...this.hideMemory.entries()]
        .filter(([, n]) => n >= 2).map(([k]) => k.split(":")[0]));
      const cands: { id: string; c: { x: number; z: number }; d: number }[] = [];
      for (const d of DOORWAYS) {
        const roomId = d.between[0];
        if (LOCKED_ROOMS.includes(roomId)) continue; // never force a locked room
        if ((this.peekRoomCd.get(roomId) ?? -1e9) > now - PEEK_ROOM_CD) continue;
        const doorCell = { x: d.x + HOUSE_OX, z: d.z + HOUSE_OZ };
        const dist = Math.hypot(doorCell.x - from.x, doorCell.z - from.z);
        if (dist > 8) continue;
        const c = this.roomCentreCell(roomId);
        if (c) cands.push({ id: roomId, c, d: dist - (learnedRooms.has(roomId) ? 4 : 0) });
      }
      cands.sort((a, b) => a.d - b.d);
      const pick = cands[0];
      if (pick && this.aStar(from, pick.c)) {
        this.peekRoomCd.set(pick.id, now);
        this.peekGapT = PEEK_GAP;
        this.waypointKind = "peek";
        this.visitedRooms.set(pick.id, ++this.visitClock);
        return pick.c;
      }
    }
    // corridor-arm graph walk
    if (this.patrolNode < 0) this.patrolNode = 0;
    const cur = PATROL_NODES[this.patrolNode];
    const neighbours = (PATROL_EDGES[cur.id] ?? [])
      .map((id) => PATROL_NODES.findIndex((n) => n.id === id))
      .filter((i) => i >= 0);
    const forward = neighbours.filter((i) => i !== this.patrolPrev);
    const pool = forward.length > 0 ? forward : neighbours; // dead-end arm: turn back
    pool.sort((a, b) =>
      ((this.nodeVisit.get(PATROL_NODES[a].id) ?? 0) + this.rng() * 2) -
      ((this.nodeVisit.get(PATROL_NODES[b].id) ?? 0) + this.rng() * 2));
    for (const idx of pool) {
      const n = PATROL_NODES[idx];
      const cell = { x: n.x + HOUSE_OX, z: n.z + HOUSE_OZ };
      const open = this.level.nearestOpenCell(cell.x, cell.z, 3) ?? cell;
      if (open.x === from.x && open.z === from.z) continue;
      if (!this.aStar(from, open)) continue;
      this.patrolPrev = this.patrolNode;
      this.patrolNode = idx;
      this.nodeVisit.set(n.id, ++this.nodeClock + 11);
      this.waypointKind = "patrol";
      return open;
    }
    // graph target unreachable (barricade etc.): nearest open cell, repath soon
    this.waypointKind = "other";
    return this.level.nearestOpenCell(from.x + 6, from.z, 6) ?? from;
  }

  private computePath(ctx: EnemyContext) {
    const from = this.level.cellOf(this.pos.x, this.pos.z);
    let target: { x: number; z: number };

    if (this.state === "chase" || this.state === "stalk") {
      // v0.7 prediction: aim ahead of player velocity to cut the loop
      const vel = ctx.playerVel;
      const lead = this.state === "chase" && vel ? Math.min(2.2, vel.length() * 0.45) : 0;
      const px = ctx.playerPos.x + (vel ? vel.x * lead * 0.45 : 0);
      const pz = ctx.playerPos.z + (vel ? vel.z * lead * 0.45 : 0);
      target = this.level.cellOf(px, pz);
      if (this.level.isBlocked(target.x, target.z)) target = this.level.cellOf(ctx.playerPos.x, ctx.playerPos.z);
    } else if (this.state === "search") {
      const lk = this.level.cellOf(this.lastKnownPlayer.x, this.lastKnownPlayer.z);
      if (this.arrivedAtWaypoint(from)) {
        // v0.130 arrived inside a checked room: dwell and scan, then move on
        if (this.waypointKind === "searchRoom") this.peekDwellT = Math.max(this.peekDwellT, 1.0);
        this.waypoint = null; this.waypointKind = "other";
      }
      if (!this.waypoint) {
        // Search paranoia: sometimes it goes and LOOKS inside a nearby
        // hiding spot instead of just wandering past. hunter rules.
        if (this.paranoiaCd <= 0 && this.rng() < PARANOIA_CHANCE) {
          const spot = this.pickParanoiaSpot();
          if (spot) {
            this.paranoiaCd = PARANOIA_COOLDOWN;
            this.inspectHidingSpot(spot);
            return;
          }
        }
        // v0.130 fair dead-end search: check the nearest unlocked rooms to
        // the LAST-SEEN point in order (never the player's real position),
        // then nearby corridor nodes. Locked rooms are never entered.
        if (!this.searchOrigin || Math.hypot(lk.x - this.searchOrigin.x, lk.z - this.searchOrigin.z) > 8) {
          this.searchOrigin = { x: lk.x, z: lk.z };
          this.searchQueue = this.buildSearchQueue(lk);
          // enough time to actually walk the queue, capped so it ends
          this.searchTimer = Math.max(this.searchTimer, Math.min(26, 9 + this.searchQueue.length * 4));
        }
        let next = this.searchQueue.shift();
        while (next && this.searchMemory.some(
          (m) => Math.abs(m.x - next!.x) + Math.abs(m.z - next!.z) < 2)) next = this.searchQueue.shift();
        if (next) {
          this.waypoint = { x: next.x, z: next.z };
          this.waypointKind = next.room ? "searchRoom" : "other";
        } else {
          // queue exhausted: one last look around the last-seen cell
          this.waypoint = this.level.nearestOpenCell(
            lk.x + Math.round(randRange(this.rng, -3, 3)),
            lk.z + Math.round(randRange(this.rng, -3, 3))) ?? lk;
          this.waypointKind = "other";
        }
        this.searchMemory.push({ x: this.waypoint.x, z: this.waypoint.z });
        if (this.searchMemory.length > 12) this.searchMemory.shift();
      }
      target = this.waypoint;
    } else {
      if (this.arrivedAtWaypoint(from)) {
        // v0.130 peek dwell: stand in the room and scan before leaving
        if (this.waypointKind === "peek") this.peekDwellT = Math.max(this.peekDwellT, 1.2);
        this.waypoint = null; this.waypointKind = "other";
      }
      if (!this.waypoint) {
        this.waypoint = this.pickPatrolWaypoint(from);
      }
      target = this.waypoint;
    }

    // v0.4 cross-floor: head for the stair portal that leads toward target zone
    const fromZone = this.level.zoneOfCell(from.x, from.z);
    const toZone = this.level.zoneOfCell(target.x, target.z);
    this.portalHop = null;
    if (fromZone !== toZone) {
      const hop = this.nextPortalHop(from, fromZone, toZone);
      if (hop) {
        this.portalHop = hop;
        target = hop.at;
      }
    }
    // v0.61 repath cache: same target cell + path remains -> keep walking it,
    // skip a redundant A* (chase still repaths when player cell changes)
    if (this.lastPathTarget && this.lastPathTarget.x === target.x && this.lastPathTarget.z === target.z
      && this.pathIdx < this.path.length) return;
    const path = this.aStar(from, target);
    if (path) { this.path = path; this.pathIdx = 0; this.lastPathTarget = { x: target.x, z: target.z }; }
    else {
      // unreachable target: drop it and repath next tick (never freeze)
      this.waypoint = null;
      this.path = []; this.pathIdx = 0; this.lastPathTarget = null;
      this.repathTimer = Math.min(this.repathTimer, 0.15);
    }
  }

  /** BFS over floor zones via enemy-usable portals; return first portal to take. */
  private nextPortalHop(from: { x: number; z: number }, fromZone: string, toZone: string) {
    type Edge = { at: { x: number; z: number }; to: { x: number; z: number }; toZone: string };
    const edges: Edge[] = [];
    for (const p of PORTALS) {
      if (p.enemyUsable === false) continue;
      const a = { x: p.a.x + HOUSE_OX, z: p.a.z + HOUSE_OZ };
      const b = { x: p.b.x + HOUSE_OX, z: p.b.z + HOUSE_OZ };
      edges.push({ at: a, to: b, toZone: this.level.zoneOfCell(b.x, b.z) });
      if (!p.oneWay) edges.push({ at: b, to: a, toZone: this.level.zoneOfCell(a.x, a.z) });
    }
    // BFS zone graph, remember first edge from fromZone on the route
    const prev = new Map<string, { via: Edge; from: string }>();
    const seen = new Set([fromZone]);
    const queue = [fromZone];
    while (queue.length) {
      const z = queue.shift()!;
      if (z === toZone) break;
      for (const e of edges) {
        if (this.level.zoneOfCell(e.at.x, e.at.z) !== z) continue;
        if (seen.has(e.toZone)) continue;
        seen.add(e.toZone);
        prev.set(e.toZone, { via: e, from: z });
        queue.push(e.toZone);
      }
    }
    if (!prev.has(toZone)) return null;
    let cur = toZone;
    let first = prev.get(cur)!;
    while (first.from !== fromZone) {
      cur = first.from;
      first = prev.get(cur)!;
    }
    // among portals from fromZone to that next zone, pick nearest to her
    const nextZone = first.via.toZone;
    const cands = edges.filter(
      (e) => this.level.zoneOfCell(e.at.x, e.at.z) === fromZone && e.toZone === nextZone,
    );
    cands.sort((a, b) =>
      Math.hypot(a.at.x - from.x, a.at.z - from.z) - Math.hypot(b.at.x - from.x, b.at.z - from.z));
    const pick = cands[0] ?? first.via;
    return { at: pick.at, to: pick.to };
  }

  private aStar(
    from: { x: number; z: number },
    to: { x: number; z: number },
  ): { x: number; z: number }[] | null {
    if (this.level.isBlocked(to.x, to.z)) return null;
    const S = this.level.size;
    const key = (x: number, z: number) => z * S + x;
    // v0.63 binary-heap A*: the old linear scan over the open map with a
    // 2500-iteration cap reported "no path" on long cross-house routes.
    const g = new Map<number, number>();
    const came = new Map<number, number>();
    const startK = key(from.x, from.z);
    const goalK = key(to.x, to.z);
    g.set(startK, 0);
    const heapK: number[] = [startK];
    const heapF: number[] = [Math.abs(to.x - from.x) + Math.abs(to.z - from.z)];
    const heapPush = (k: number, f: number) => {
      heapK.push(k); heapF.push(f);
      let i = heapK.length - 1;
      while (i > 0) {
        const par = (i - 1) >> 1;
        if (heapF[par] <= heapF[i]) break;
        [heapK[par], heapK[i]] = [heapK[i], heapK[par]];
        [heapF[par], heapF[i]] = [heapF[i], heapF[par]];
        i = par;
      }
    };
    const heapPop = (): number => {
      const top = heapK[0];
      const lk2 = heapK.pop()!, lf = heapF.pop()!;
      if (heapK.length > 0) {
        heapK[0] = lk2; heapF[0] = lf;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1;
          let m = i;
          if (l < heapK.length && heapF[l] < heapF[m]) m = l;
          if (r < heapK.length && heapF[r] < heapF[m]) m = r;
          if (m === i) break;
          [heapK[m], heapK[i]] = [heapK[i], heapK[m]];
          [heapF[m], heapF[i]] = [heapF[i], heapF[m]];
          i = m;
        }
      }
      return top;
    };
    const closed = new Set<number>();

    let iterations = 0;
    while (heapK.length > 0 && iterations++ < 20000) {
      const curK = heapPop();
      if (closed.has(curK)) continue;
      closed.add(curK);
      if (curK === goalK) {
        const cells: { x: number; z: number }[] = [];
        let k = curK;
        while (k !== startK) {
          cells.push({ x: k % S, z: Math.floor(k / S) });
          k = came.get(k)!;
        }
        cells.reverse();
        return this.smoothPath(cells);
      }
      const cx = curK % S, cz = Math.floor(curK / S);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!this.level.canMove(cx, cz, dx, dz, true)) continue; // v0.130 pushable doors are routes, locked are not
        const nx = cx + dx, nz = cz + dz;
        const nk = key(nx, nz);
        const ng = g.get(curK)! + 1;
        if (ng < (g.get(nk) ?? Infinity)) {
          g.set(nk, ng);
          came.set(nk, curK);
          heapPush(nk, ng + Math.abs(to.x - nx) + Math.abs(to.z - nz));
        }
      }
    }
    return null;
  }

  /** A hiding spot in the room where the player was last seen, or null. */
  private pickParanoiaSpot(): HideSpotState | null {
    if (this.hidingSpots.length === 0) return null;
    const c = this.level.cellOf(this.lastKnownPlayer.x, this.lastKnownPlayer.z);
    const ri = this.level.roomOf[c.z * this.level.size + c.x];
    if (ri < 0) return null;
    const roomId = ROOMS[ri].id;
    const cands = this.hidingSpots.filter(
      (s) =>
        (s.def.room === roomId || (this.hideMemory.get(this.spotKey(s)) ?? 0) >= 2) &&
        Math.hypot(
          s.def.pos.x - this.lastKnownPlayer.x,
          s.def.pos.z - this.lastKnownPlayer.z,
        ) < PARANOIA_RADIUS + ((this.hideMemory.get(this.spotKey(s)) ?? 0) >= 2 ? 8 : 0),
    );
    if (cands.length === 0) return null;
    // weighted: spots she remembers you using get checked first
    cands.sort((a, b) => (this.hideMemory.get(this.spotKey(b)) ?? 0) - (this.hideMemory.get(this.spotKey(a)) ?? 0));
    return this.rng() < 0.7 ? cands[0] : cands[Math.floor(this.rng() * cands.length)];
  }

  /** Skip intermediate waypoints that have direct grid LOS — fewer zigzags. */
  private smoothPath(cells: { x: number; z: number }[]): { x: number; z: number }[] {
    if (cells.length <= 2) return cells;
    const out: { x: number; z: number }[] = [];
    let anchor = this.level.cellOf(this.pos.x, this.pos.z);
    let i = 0;
    while (i < cells.length) {
      let j = Math.min(i + 6, cells.length - 1);
      while (j > i && !this.level.lineOfSight(anchor.x, anchor.z, cells[j].x, cells[j].z)) {
        j--;
      }
      out.push(cells[j]);
      anchor = cells[j];
      i = j + 1;
    }
    return out;
  }

  /* ----------------------------- animation ----------------------------- */

  private playClip(
    name: string,
    opts: { once?: boolean; fade?: number; timeScale?: number } = {},
  ): THREE.AnimationAction | null {
    const action = this.actions.get(name);
    if (!action) return null;
    if (this.current === action && !opts.once) {
      action.timeScale = opts.timeScale ?? 1;
      return action;
    }
    action.reset();
    action.timeScale = opts.timeScale ?? 1;
    if (opts.once) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
    }
    const fade = opts.fade ?? FADE;
    if (this.current && this.current !== action) {
      action.crossFadeFrom(this.current, fade, false);
    }
    action.play();
    this.current = action;
    return action;
  }

  /** Pick the locomotion clip from AI state + actual speed. */
  private playLocomotion(speed: number) {
    const c = this.cfg.clips;
    if (this.state === "search" && c.search && this.actions.has(c.search)) {
      this.playClip(c.search, { timeScale: Math.max(0.7, speed / SEARCH_SPEED) });
      return;
    }
    if (speed > 3) {
      const run = c.run && this.actions.has(c.run) ? c.run : c.walk;
      this.playClip(run, { timeScale: c.run === c.walk ? this.cfg.runTimeScale : 1 });
    } else if (speed > 0.05) {
      // Match stride to speed a little so feet don't skate.
      this.playClip(c.walk, { timeScale: Math.min(1.5, Math.max(0.7, speed / 1.5)) });
    } else {
      this.playClip(c.idle);
    }
  }

  private animate(dt: number, speed: number) {
    // v0.6 mezzanine heightfield (same rules as player)
    const hHere = groundHeightWorld(this.pos.x, this.pos.z);
    const hPrev = groundHeightWorld(this.prevPos.x, this.prevPos.z);
    if (!this.elevated && hHere > 0.12 && hHere < 1.2 && hPrev <= 0.12) this.elevated = true;
    if (this.elevated) {
      const target = hHere;
      this.pos.y += (target - this.pos.y) * Math.min(1, dt * 10);
      if (target <= 0.02 && this.pos.y < 0.05) { this.pos.y = 0; this.elevated = false; }
    } else this.pos.y = 0;
    this.prevPos.copy(this.pos);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.heading;

    // Footstep events — the audio phase hangs sounds off these.
    if (speed > 0.05) {
      this.stepAcc += speed * dt;
      if (this.stepAcc >= this.cfg.stepLength) {
        this.stepAcc = 0;
        this.onStep?.();
      }
    } else {
      this.stepAcc = 0;
    }

    // One-shots (attack/hit/spot-check) own the rig while they run.
    if (this.attackT <= 0 && this.hitT <= 0 && this.checkT <= 0) this.playLocomotion(speed);
    this.animateLady(dt, speed);
    this.mixer.update(dt);
  }

  /** v0.3: our own old lady from primitives — grey bun, hunched back,
   *  long dark skirt, pale apron, long arms. Original design, no model file. */
  private buildOldLady() {
    const skin = new THREE.MeshStandardMaterial({ color: 0xd8c4ae, roughness: 0.85 });
    const dress = new THREE.MeshStandardMaterial({ color: 0x3a3348, roughness: 0.95 });
    const apronMat = new THREE.MeshStandardMaterial({ color: 0xb8b0a0, roughness: 0.95 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x9a9a98, roughness: 0.9 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.7 });

    // long skirt (cone) — legs hidden, gliding shuffle
    this.ladySkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.42, 0.95, 14), dress);
    this.ladySkirt.position.y = 0.48;
    // hunched torso leaning forward
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.34, 6, 12), dress);
    torso.position.set(0, 1.12, 0.07);
    torso.rotation.x = 0.38;
    // apron front
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.62, 0.03), apronMat);
    apron.position.set(0, 0.82, 0.26);
    apron.rotation.x = 0.18;
    const apronTop = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.03), apronMat);
    apronTop.position.set(0, 1.18, 0.24);
    apronTop.rotation.x = 0.38;
    // head group: pale face, grey hair cap + bun, dark eye sockets
    this.ladyHead = new THREE.Group();
    this.ladyHead.position.set(0, 1.47, 0.17);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 13), skin);
    head.scale.set(0.92, 1.08, 0.98);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.142, 16, 13), hairMat);
    hair.scale.set(0.98, 1.02, 1.0);
    hair.position.set(0, 0.035, -0.035);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), hairMat);
    bun.position.set(0, 0.13, -0.11);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0a0806 });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), eyeMat);
      eye.position.set(0.05 * sx, 0.01, 0.122);
      this.ladyHead.add(eye);
    }
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.012, 0.01), eyeMat);
    mouth.position.set(0, -0.07, 0.125);
    this.ladyHead.add(head, hair, bun, mouth);
    this.ladyHead.rotation.x = 0.22;
    // long arms with claw hands, pivot at shoulder
    const makeArm = (side: 1 | -1) => {
      const arm = new THREE.Group();
      arm.position.set(0.23 * side, 1.3, 0.1);
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.3, 5, 10), dress);
      upper.position.y = -0.19;
      const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.28, 5, 10), skin);
      fore.position.set(0, -0.52, 0.05);
      fore.rotation.x = -0.25;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), skin);
      hand.scale.set(0.8, 1.25, 0.9);
      hand.position.set(0, -0.72, 0.1);
      arm.add(upper, fore, hand);
      arm.rotation.z = 0.14 * side;
      return arm;
    };
    this.ladyArmL = makeArm(-1);
    this.ladyArmR = makeArm(1);
    // shoes peeking under skirt
    for (const sx of [-1, 1]) {
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.22), shoeMat);
      shoe.position.set(0.11 * sx, 0.03, 0.3);
      this.lady.add(shoe);
    }
    this.lady.add(this.ladySkirt, torso, apron, apronTop, this.ladyHead, this.ladyArmL, this.ladyArmR);
    this.lady.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true;
    });
    // ESP shells (cheat menu): red outline (back-side, inflated) + solid
    // through-wall fill. Color config reserved: her=red, future grandpa=blue.
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0xff2a2a, side: THREE.BackSide, depthTest: false, transparent: true, opacity: 0.95,
    });
    const fillMat = new THREE.MeshBasicMaterial({
      color: 0xff2a2a, depthTest: false, transparent: true, opacity: 0.55,
    });
    const srcMeshes: THREE.Mesh[] = [];
    this.lady.traverse((o) => { if ((o as THREE.Mesh).isMesh) srcMeshes.push(o as THREE.Mesh); });
    for (const src of srcMeshes) {
      const outline = new THREE.Mesh(src.geometry, outlineMat);
      outline.renderOrder = 998;
      outline.visible = false;
      outline.matrixAutoUpdate = false;
      const fill = new THREE.Mesh(src.geometry, fillMat);
      fill.renderOrder = 997;
      fill.visible = false;
      fill.matrixAutoUpdate = false;
      this.root.add(outline, fill);
      this.espPairs.push({ src, outline, fill });
    }
  }

  setEsp(outline: boolean, fill: boolean) {
    this.espOutline = outline;
    this.espFill = fill;
    for (const p of this.espPairs) {
      p.outline.visible = outline;
      p.fill.visible = fill;
    }
  }

  private syncEsp() {
    if (!this.espOutline && !this.espFill) return;
    this.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    const m = new THREE.Matrix4();
    const scaleM = new THREE.Matrix4().makeScale(1.07, 1.04, 1.07);
    for (const p of this.espPairs) {
      m.multiplyMatrices(inv, p.src.matrixWorld);
      p.fill.matrix.copy(m);
      p.outline.matrix.multiplyMatrices(m, scaleM);
    }
  }

  private animateLady(dt: number, speed: number) {
    const alert = this.alertT > 0 ? Math.sin((0.45 - this.alertT) / 0.45 * Math.PI) : 0;
    if (this.lookGlb) {
      // static model: asymmetric shuffle, foot-plant dip, head-scan lag, alert snap
      this.lookPhase += dt * (2.4 + speed * 1.9);
      const amp = Math.min(1, speed / 3);
      const warp = this.lookPhase + Math.sin(this.lookPhase) * 0.35; // one side drags
      const plant = Math.pow(Math.abs(Math.cos(warp)), 3) * 0.03 * amp;
      this.lookGlb.position.y = Math.abs(Math.sin(warp)) * 0.055 * amp - plant;
      this.lookGlb.rotation.z = Math.sin(warp) * 0.055 * (0.4 + amp) + alert * 0.06;
      this.lookGlb.rotation.y = this.scanOffset * 0.55;
      this.lookGlb.rotation.x = 0.06 + amp * 0.16 + alert * 0.22 + (this.state === "chase" ? 0.18 + Math.sin(this.lookPhase * 3.1) * 0.05 : 0) + (this.attackT > 0 ? 0.25 : 0);
      this.syncEsp();
      return;
    }
    if (!this.ladyArmL) return;
    this.ladyPhase += dt * (2.2 + speed * 1.7);
    const swing = Math.min(1, speed / 3) * 0.55;
    const warp = this.ladyPhase + Math.sin(this.ladyPhase) * 0.35;
    const s = Math.sin(warp);
    if (this.attackT > 0) {
      this.ladyArmL.rotation.x += (-2.4 - this.ladyArmL.rotation.x) * Math.min(1, dt * 14);
      this.ladyArmR.rotation.x += (-2.4 - this.ladyArmR.rotation.x) * Math.min(1, dt * 14);
    } else if (this.checkT > 0) {
      this.ladyArmL.rotation.x = -0.9;
      this.ladyArmR.rotation.x = -0.9;
    } else {
      // v0.85 chase: both arms reach forward clawing, patrol asymmetric swing
      if (this.state === "chase") {
        this.ladyArmL.rotation.x = -1.55 + Math.sin(warp * 2) * 0.28;
        this.ladyArmR.rotation.x = -1.55 - Math.sin(warp * 2) * 0.28;
      } else {
        this.ladyArmL.rotation.x = Math.sin(warp - 0.45) * swing * 1.2 - 0.15 - alert * 0.5;
        this.ladyArmR.rotation.x = -s * swing * 0.8 - 0.15 - alert * 0.5;
      }
    }
    const plant = Math.pow(Math.abs(Math.cos(warp)), 3) * 0.025 * Math.min(1, speed / 2);
    this.lady.position.y = Math.abs(Math.sin(warp)) * 0.035 * Math.min(1, speed / 2) - plant;
    this.lady.rotation.z = Math.sin(warp) * 0.035 * Math.min(1, speed / 2);
    this.lady.rotation.x = alert * 0.18;
    this.ladySkirt.rotation.z = Math.sin(warp) * 0.06 * Math.min(1, speed / 2);
    // head follows scan with lag; search tilts wrong-angle, chase locks forward
    this.ladyHead.rotation.z = this.state === "search" ? Math.sin(this.ladyPhase * 0.35) * 0.28 : Math.sin(this.ladyPhase * 0.5) * 0.06;
    this.ladyHead.rotation.y = this.scanOffset * 0.85;
    this.ladyHead.rotation.x = 0.22 + alert * 0.25 + (this.state === "chase" ? Math.sin(this.ladyPhase * 3.1) * 0.07 : 0); // v0.85 chase head twitch
    this.syncEsp();
  }

}
