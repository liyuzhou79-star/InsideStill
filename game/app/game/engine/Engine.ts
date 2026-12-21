import * as THREE from "three";
import { Level, WALL_H } from "./level";
import { Player, EYE_HEIGHT } from "./player";
import { Enemy, ENEMIES, CAUGHT_WINDOW } from "./enemy";
import { preloadModel } from "./gltf";
import { GameAudio } from "./audio";
import { GameFX } from "./fx";
import { VFX } from "./vfx";
import { Items, TOOL_NAMES, DOOR_LOCKS } from "./items";
import { Weapons, WEAPONS, WEAPON_SLOTS, AMMO_PER_BOX, WeaponId } from "./weapons";
import { Hiding, HIDE_EXIT_TIME } from "./hiding";
import { FURNITURE_SLUGS, loadFurnitureModels } from "./furniture";
import { randRange } from "./rng";
import { DOORWAYS, hxToWorld, hzToWorld, PORTALS, ROOMS, LOCKED_ROOMS, ZONE_NAMES } from "./house";

export type GameState = "idle" | "playing" | "paused" | "dying" | "dead" | "won";

export interface HudState {
  /** v0.2: times knocked down this run */
  kills: number;
  /** v0.2 five-day system */
  day: number;
  /** v0.2 preset 1-5 */
  preset: number;
  /** v0.2 door locks remaining + held tools line */
  locks: string;
  /** v0.2 seconds until she gets up, 0 = she is up */
  downedLeft: number;
  stamina: number;
  prompt: string | null;
  objective: string;
  flashlight: boolean;
  sneaking: boolean;
  /** compact list of active cheats, e.g. "GOD · NOCLIP" — null when none */
  cheats: string | null;
  /** name of the thing currently hunting you — null in the quiet gaps */
  enemy: string | null;
  /** equipped weapon + ammo (null ammo = melee) — null when empty-handed */
  weapon: { name: string; ammo: number | null } | null;
  /** owned slot hints, e.g. "[1] HANDGUN  [2] FIRE AXE" — null when none */
  slots: string | null;
  /** brief true pulse when an attack connects — crosshair hit marker */
  hitFlash: boolean;
  /** P5: the kind of spot the player is hidden in — null when out in the open */
  hidden: "wardrobe" | "under-bed" | null;
  /** v0.3 flashlight battery 0..1 */
  battery: number;
  /** v0.3 difficulty label */
  difficulty: string;
  /** v0.3 story notes found / total */
  notes: string;
  /** v0.3 trapped seconds left */
  trappedLeft: number;
  /** v0.3 ESP antenna line target (percent coords) */
  esp: { x: number; y: number } | null;
  /** v0.15 spider blue ESP antenna */
  esp2: { x: number; y: number } | null;
  /** v0.4 current floor name */
  floor: string;
  /** v0.5 sound subtitle line (null = none) */
  subtitle: string | null;
  /** v0.5 breath 0..1 while hidden (1 = full) */
  breath: number;
  /** v0.5 holding breath right now */
  breathHold: boolean;
  /** v0.6 backpack line: clocks/bandages/collections/injury/durability */
  pack: string;
  /** v0.6 run timer mm:ss */
  timer: string;
  /** v0.6 safe keypad open (entered digits) or null */
  safePad: string | null;
  /** v0.7 her mood/anger stage label */
  mood: string;
  /** v0.9 mode label */
  mode: string;
  /** v0.10 fps + quality tier label */
  fps: number;
  quality: string;
  /** v0.75 cellar map item held (touch map button lights up) */
  hasMap: boolean;
}

/** v0.10 quality tiers — promise: tier means exactly these costs, auto adapts resolution only */
export const QUALITIES = [
  { id: "auto", name: "自动", pr: 1.5, shadow: 1024, lights: 9, far: 46, aniso: 4 },
  { id: "smooth", name: "流畅", pr: 1, shadow: 512, lights: 6, far: 34, aniso: 2 },
  { id: "balanced", name: "均衡", pr: 1.5, shadow: 1024, lights: 9, far: 46, aniso: 4 },
  { id: "pretty", name: "精美", pr: 2, shadow: 2048, lights: 12, far: 70, aniso: 8 },
] as const;

/** v0.9 modes (benchmark: practice she absent, nightmare darker, extra locks) */
export const MODES = [
  { id: "normal", name: "普通" },
  { id: "practice", name: "练习" },
  { id: "nightmare", name: "噩梦" },
  { id: "timed", name: "计时" },
  { id: "daily", name: "每日挑战" },
  { id: "extra", name: "额外锁" },
] as const;

/** v0.3 difficulty tiers — hardest keeps the user's fly-fast chase ratio. */
export const DIFFICULTIES = [
  { id: "easy", name: "简单", chaseMult: 0.78, hearMult: 0.75, noticeMult: 0.8, downedSeconds: 60 },
  { id: "normal", name: "正常", chaseMult: 0.92, hearMult: 1, noticeMult: 1, downedSeconds: 50 },
  { id: "fast", name: "飞快", chaseMult: 1.05, hearMult: 1.18, noticeMult: 1.15, downedSeconds: 30 },
] as const;

export interface EngineCallbacks {
  onState: (state: GameState) => void;
  onHud: (hud: HudState) => void;
  /** run-over stats — kills = enemies put down, enemy = slug of the killer (death) or null (escaped) */
  onStats: (stats: { seconds: number; kills: number; enemy: string | null }) => void;
  onToast: (msg: string) => void;
}

const POOL_SIZE = 12;
const UP = new THREE.Vector3(0, 1, 0);
/** keys the browser must not act on while playing (Ctrl+S, space scroll…) */
const GAME_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight",
  "KeyE", "KeyF", "KeyC", "Space",
]);
/** movement keys — pressing one while hidden starts the climb out */
const MOVE_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
]);

export class Engine {
  state: GameState = "idle";

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private level: Level;
  private player: Player;
  /** every enemy spawned this run — corpses included (mixers keep ticking) */
  private enemies: Enemy[] = [];
  /** the enemy currently hunting, null during calm gaps / before first spawn */
  private activeEnemy: Enemy | null = null;
  /** the one that landed the killing blow — the death cam stares at it */
  private killer: Enemy | null = null;
  /** v0.2: one hunter only; knockdowns counted, she always gets up */
  private knockdowns = 0;
  private get kills(): number { return this.knockdowns; }
  private spawning = false;
  /** v0.2: all door locks removed */
  exitUnlocked = false;
  books = 0; hasMap = false; private visitedRooms = new Set<string>(); private trail: {x:number;z:number}[] = []; private mapEl: HTMLDivElement | null = null;
  /** v0.2 five-day system */
  private day = 1;
  /** seconds until she (re)activates after wake-up */
  private wakeDelayT = Engine.FIRST_SPAWN_DELAY;
  private secondSpawnT = -1; // v0.87 stagger second hunter
  private thirdSpawnT = -1; // v0.114 tall one from deep south
  private dripT = 4; private promptT = 0; // v0.92 prompt scan throttle // v0.88 ambient drips
  /** v0.2 held door tools */
  private tools = new Set<string>();
  private items: Items;
  /** v0.3 difficulty (menu choice in localStorage) */
  private difficulty = DIFFICULTIES[1] as (typeof DIFFICULTIES)[number];
  /** v0.9 mode + run bookkeeping */
  private mode: (typeof MODES)[number] = MODES[0];
  private catches = 0;
  private runRecorded = false;
  private timedWarned = false;
  private static readonly TIMED_SECONDS = 720;
  /** v0.3 bear traps */
  private traps: { pos: THREE.Vector3; armed: boolean; group: THREE.Group }[] = [];
  /** v0.3 creaky floor spots */
  private creaks: { pos: THREE.Vector3; cd: number }[] = [];
  private creakHintShown = false;
  /** v0.3 story notes */
  private notes: { pos: THREE.Vector3; text: string; read: boolean; mesh: THREE.Mesh }[] = [];
  private notesFound = 0;
  /** v0.4 searchable drawers/cabinets */
  private drawers: { pos: THREE.Vector3; loot: string; searched: boolean; mesh: THREE.Mesh; idx?: number }[] = [];
  /** v0.6 item depth */
  private pickups06: { kind: string; name: string; pos: THREE.Vector3; mesh: THREE.Object3D; taken: boolean }[] = [];
  private collectionsFound = new Set<string>();
  private safeCode = "000";
  private safeOpened = false;
  private safePadOpen = false;
  private safeEntry = "";
  private clueRead = false;
  private durability: Record<string, number> = { crowbar: 3, "bolt-cutters": 3 };
  private brokenFloorCd = 0;
  /** v0.12 car escape: installed parts + cranking + grass hiding */
  private carInstalled = new Set<string>();
  private carCrankT = 0;
  private inGrass = false;
  /** v0.13 sewer second enemy prototype */
  private sewerHintShown = false;
  private grassHintShown = false;
  /** v0.15 mechanisms */
  private saunaCd = 0; private bellCd = 0;
  private vases: { pos: THREE.Vector3; mesh: THREE.Group; fallen: boolean }[] = [];
  private pickups15: { kind: string; name: string; pos: THREE.Vector3; mesh: THREE.Object3D; taken: boolean }[] = [];
  private mapFrags = 0; private signalBattery = false;
  private signalT = -1; private foodBoostT = 0; private steam: THREE.Mesh | null = null;
  /** v0.16 staging crates at 3 exits + dropped-tool decoy + repeat-hide suspicion */
  private stageCrates: { label: string; pos: THREE.Vector3; stored: string[]; marker: THREE.Mesh }[] = [];
  private droppedTools: { tool: string; pos: THREE.Vector3; mesh: THREE.Group }[] = [];
  private hideUseCount = new Map<number, number>();
  /** v0.17 benchmark mechanisms: boards/scissors/melon/phone/painting/doll/fuse */
  private hasHammer = false; private boards = 0; private hasScissors = false;
  private hasMelon = false; private atticKey = false; private chestOpened = false;
  private hasFuse = false; private powerOn = false;
  private phoneCd = 0; private phoneRingT = -1;
  private paintingOpened = false; private wireCut = false;
  private pickups17: { kind: string; name: string; pos: THREE.Vector3; mesh: THREE.Object3D; taken: boolean }[] = [];
  private sealSpots: { label: string; pos: THREE.Vector3; sealed: boolean; mesh: THREE.Group; breakT: number }[] = [];
  /** v0.18 mechanisms: well winch / gramophone / lamp / skeleton key / adrenaline / valve / gas */
  private hasRope=false; private hasCrank=false; private wellReady=false; private wellT=-1;
  private gramT=0; private gramCd=0; private gramBroken=false; private gramDisc: THREE.Mesh|null=null; private gramPulse=0;
  private skeletonKeys=0;
  private valveT=0; private valveLoot=false; private gasT=0; private gasUsed=false;
  private pickups18: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  private knockdownsToday = 0;
  private dropCd = 0;
  private searchChannel: { drawer: { pos: THREE.Vector3; loot: string; searched: boolean; mesh: THREE.Mesh; idx?: number }; t: number; total: number } | null = null;
  static readonly CAR_PARTS = ["gasoline", "spark-plug", "car-key"] as const;
  static readonly GRASS_PATCHES: [number, number, number][] = [[2.5, 64, 2.3], [17, 58, 2.1], [12, 69, 2.2]];
  /** v0.7 light sabotage + barricade */
  private sabotagedLights = new Map<number, number>();
  private barricade: { cell: { x: number; z: number }; mesh: THREE.Group; t: number } | null = null;
  /** P5: wardrobe / under-bed hiding spots + the climb-out lerp */
  private hiding: Hiding;
  /** inventory + first-person viewmodels + hit resolution (P4) */
  readonly weapons: Weapons;
  private audio = new GameAudio();
  private fx: GameFX;
  /** P6: pooled world-space particles — muzzle flash, impacts, blood, smoke */
  readonly vfx: VFX;

  private clock = new THREE.Clock();
  private elapsed = 0;
  private raf = 0;

  private fear = 0;
  private fearSpike = 0;
  private glitch = 0;
  private beatPhase = 0;
  private deathT = 0;
  private startedAt = 0;

  private lightPool: THREE.PointLight[] = [];
  private fixtureMult: Float32Array;
  private fixtureBurst = new Map<number, number>();
  /** dead fixtures temporarily sputtering alive — index -> seconds left */
  private fixtureFlare = new Map<number, number>();
  private nextAmbientEvent = 18;
  /** v0.5 atmosphere: blackout seconds left, radio event timer, lightning */
  private blackoutT = 0;
  private apparition: THREE.Group | null = null; private apparitionT = 0; private nextApparition = 40; // v0.116 corridor apparition
  private nextRadioEvent = 55;
  private packAlertCd = 0; private exitGuardCd = 0; // v0.118 pack coordination
  private bellRopeCd = [0,0,0]; private genFuelT = 0; private fuelCans = 0; private fuelCanMeshes: THREE.Mesh[] = []; // v0.122/123
  private alarmLight: THREE.PointLight | null = null; private genCranks = 0; private genOn = false; private floodMesh: THREE.Mesh | null = null; private genLight: THREE.PointLight | null = null; // v0.121 generator+pump
  private lightningT = 0;
  private lightningLight: THREE.AmbientLight | null = null;
  /** v0.5 subtitles + breath-hold */
  private subtitleText: string | null = null;
  private subtitleT = 0;
  private breath = 1;
  private gaspCd = 0;
  /** v0.5 settings from shell (persisted there) */
  private settings = { subtitles: true, vibration: true };
  private hudTimer = 0;
  /** v0.10 quality + fps + dynamic resolution */
  private quality: (typeof QUALITIES)[number] = QUALITIES[0];
  private dynPr = 1.5;
  private fpsEma = 60;
  private fpsShown = 60;
  private dynTimer = 0;
  /** v0.61 auto deep-degrade level 0/1/2 (shadow+lights+fx), HUD-labelled */
  private autoLevel = 0;
  private shadowCullT = 0;
  private lightAssignT = 0; // v0.72
  private shadowCasters = new Set<THREE.Mesh>();
  private shadowScanN = 0;
  private dust: THREE.Points | null = null;
  private beam: THREE.Mesh | null = null;
  private lastPrompt: string | null = null;
  /** crosshair hit-marker seconds left (P4) */
  private hitFlashT = 0;

  /** dev cheats — unlocked by typing "redrum" while playing */
  readonly cheats = { unlocked: false, god: false, noclip: false, fullbright: false, freeze: false };
  private cheatBuffer = "";
  /** one-time "sneak is C, not Ctrl" toast for muscle-memory players */
  private ctrlHintShown = false;
  private brightLight: THREE.AmbientLight | null = null;

  // pointer-lock bookkeeping (Chromium enforces a ~1.25s relock cooldown)
  private unlockAt = -10000;
  private pendingLock: ReturnType<typeof setTimeout> | null = null;
  /** true once a pointer lock has ever engaged — arms the in-game watchdog */
  private hasLockedOnce = false;
  private lockLossT = 0;
  /** ignore mousemove until this time — lock engagement fires garbage deltas */
  private lockGraceUntil = 0;
  /** primary input is touch (phone/tablet) — no pointer lock on these */
  readonly touchPrimary =
    typeof window !== "undefined" &&
    window.matchMedia?.("(pointer: coarse)").matches === true;

  // scratch vectors — the hot loop must not allocate (GC pauses = stutter)
  private vCamDir = new THREE.Vector3();
  private vA = new THREE.Vector3();
  private vB = new THREE.Vector3();
  private nearestLitSq = Infinity;

  private disposed = false;
  private detachInput: (() => void) | null = null;

  constructor(
    private container: HTMLElement,
    private canvas: HTMLCanvasElement,
    private callbacks: EngineCallbacks,
    private seed = (Date.now() ^ (Math.random() * 0xffffff)) >>> 0,
  ) {
    const width = container.clientWidth;
    const height = container.clientHeight;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    try {
      const q = localStorage.getItem("laowu-quality");
      this.quality = QUALITIES.find((x) => x.id === q) ?? QUALITIES[0];
    } catch { /* auto */ }
    this.dynPr = this.quality.pr;
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.dynPr));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;

    const fogColor = new THREE.Color(0x0e0b06);
    this.scene.background = fogColor;
    this.scene.fog = new THREE.FogExp2(fogColor, 0.036);

    // A dim, warm house at night: faint bounce light only — the tungsten
    // ceiling lamps (fixtures) and the flashlight do the real work.
    this.scene.add(new THREE.AmbientLight(0x352c1c, 0.55));
    this.scene.add(new THREE.HemisphereLight(0xffe2b0, 0x2e2820, 0.35));
    // v0.5 lightning flash light (intensity driven in loop)
    this.lightningLight = new THREE.AmbientLight(0xcfe0ff, 0);
    this.scene.add(this.lightningLight);
    // v0.10 cold moonlight wash (no shadow cost) — windows feel like night outside
    const moon = new THREE.DirectionalLight(0x8fb4e8, 0.35);
    moon.position.set(18, 30, -12);
    this.scene.add(moon);
    { const g = new THREE.Group(); const dark = new THREE.MeshBasicMaterial({ color: 0x050505 }); const pale = new THREE.MeshBasicMaterial({ color: 0xd8d2c4 });
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.7, 10), dark); body.position.y = 0.85; g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), pale); head.position.y = 1.78; head.scale.y = 1.35; g.add(head);
      for (const dx of [-0.08, 0.08]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), dark); eye.position.set(dx, 1.84, 0.18); g.add(eye); }
      g.visible = false; this.scene.add(g); this.apparition = g; }
    this.audio.onEvent = (text) => { if (this.settings.subtitles) this.showSubtitle(text); };
    this.audio.onLightning = () => { this.lightningT = 0.55; this.vibrate(35); };

    this.level = new Level(seed);
    this.level.build(this.scene);
    { // v0.119 vault hatch: iron ring hatch in locked vault east hall, second escape
      const iron = new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.55, metalness: 0.8 });
      const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.09, 24), iron);
      hatch.position.set(hxToWorld(68), 0.05, hzToWorld(88)); this.scene.add(hatch);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 8, 20), iron);
      ring.rotation.x = Math.PI / 2; ring.position.set(hxToWorld(68), 0.14, hzToWorld(88)); this.scene.add(ring);
      const glow = new THREE.PointLight(0xffd977, 0.7, 6); glow.position.set(hxToWorld(68), 0.8, hzToWorld(88)); this.scene.add(glow);
    }
    { // v0.121 flooded east wing + generator in deep east cellar (own geometry)
      const water = new THREE.Mesh(new THREE.PlaneGeometry(20, 92), new THREE.MeshStandardMaterial({ color: 0x1a3a3a, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.72 }));
      water.rotation.x = -Math.PI / 2; water.position.set(hxToWorld(82), 0.16, hzToWorld(46)); this.scene.add(water); this.floodMesh = water;
      const iron = new THREE.MeshStandardMaterial({ color: 0x3a3f35, roughness: 0.6, metalness: 0.6 });
      const gen = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 1.2), iron); gen.position.set(hxToWorld(88), 0.65, hzToWorld(88)); gen.castShadow = true; this.scene.add(gen);
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 20), new THREE.MeshStandardMaterial({ color: 0x8a2a1a, roughness: 0.5, metalness: 0.5 }));
      wheel.position.set(hxToWorld(88), 1.0, hzToWorld(87.2)); this.scene.add(wheel);
      this.genLight = new THREE.PointLight(0xffc266, 0, 14); this.genLight.position.set(hxToWorld(88), 2.2, hzToWorld(88)); this.scene.add(this.genLight);
    }
    for (const [bx,bz] of [[27,5],[45,41],[83,7]] as const) { // v0.122 bell ropes (own geometry)
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.03,2.4,6), new THREE.MeshStandardMaterial({ color: 0x9a7b4f, roughness: 0.9 }));
      rope.position.set(hxToWorld(bx), 1.8, hzToWorld(bz)); this.scene.add(rope);
      const bell = new THREE.Mesh(new THREE.ConeGeometry(0.34,0.5,12), new THREE.MeshStandardMaterial({ color: 0xb08a3e, roughness: 0.35, metalness: 0.85 }));
      bell.position.set(hxToWorld(bx), 2.9, hzToWorld(bz)); this.scene.add(bell);
    }
    for (const [fx,fz] of [[82,20],[45,70],[20,88]] as const) { // v0.123 fuel cans (own geometry)
      const can = new THREE.Mesh(new THREE.BoxGeometry(0.42,0.55,0.28), new THREE.MeshStandardMaterial({ color: 0x8a2a1a, roughness: 0.45, metalness: 0.55 }));
      can.position.set(hxToWorld(fx), 0.3, hzToWorld(fz)); can.castShadow = true; this.scene.add(can); this.fuelCanMeshes.push(can);
    }
    this.alarmLight = new THREE.PointLight(0xff2222, 0, 30); this.alarmLight.position.set(hxToWorld(45), 3, hzToWorld(45)); this.scene.add(this.alarmLight); // v0.124 final alarm
    this.fixtureMult = new Float32Array(this.level.fixtures.length).fill(-1);

    try {
      const d = localStorage.getItem("laowu-difficulty");
      this.difficulty = DIFFICULTIES.find((x) => x.id === d) ?? DIFFICULTIES[1];
      const m = localStorage.getItem("laowu-mode");
      this.mode = MODES[0]; void m; // v0.77 modes removed, always normal
    } catch { /* default normal */ }
    if (this.mode.id === "nightmare") {
      // darker: thicker fog, lower exposure (own values)
      this.scene.fog = new THREE.FogExp2(0x070503, 0.052);
      this.renderer.toneMappingExposure = 0.92;
    }

    this.player = new Player(this.level, width / height);
    this.player.addTo(this.scene);
    this.player.onStep = (sprinting) => {
      this.audio.playerStep(sprinting);
      // v0.3 footstep noise: sprinting carries, walking is local, sneak silent
      if (!this.hiding.active) {
        this.enemies.forEach((en) => en.hearNoise(this.player.pos, sprinting ? 15 : (this.player.flashlightOn ? 6 : 4))); // v0.111 dark walking quieter
      }
    };

    // Warm the GLTF cache now — the ~20s grace before hunter wakes is
    // plenty of cover for the downloads, so no spawn ever hitches.
    // v0.3: she is procedural now — no enemy model to preload.
    for (const slug of ["handgun", "axe", "shovel", "ammo-box"]) preloadModel(slug);
    for (const slug of FURNITURE_SLUGS) preloadModel(slug);

    this.hiding = new Hiding(this.level);
    // v0.2: five own presets rotate in order across runs (local counter)
    let presetIndex = 0;
    try {
      if (this.mode.id === "daily") {
        const now = new Date();
        const dayNum = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
        presetIndex = ((dayNum % 5) + 5) % 5;
      } else {
        presetIndex = Number(localStorage.getItem("laowu-preset") ?? 0) || 0;
        localStorage.setItem("laowu-preset", String((presetIndex + 1) % 5));
      }
    } catch { /* private mode — preset 1 */ }
    this.items = new Items(this.level, seed, this.scene, this.hiding.spots, presetIndex);
    if (this.mode.id === "extra" || this.mode.id === "nightmare") {
      this.items.locksLeft = [...this.items.locksLeft, "electric"];
    }
    loadFurnitureModels(this.level);
    this.buildTrapsCreaksNotes();
    this.buildPortalsDrawers();

    this.weapons = new Weapons(this.level, this.player);
    this.weapons.addTo(this.scene);
    // Loud actions wake the hunter; hits flash the crosshair; dry fire clicks.
    this.weapons.onNoise = (radius) =>
      this.enemies.forEach((en) => en.hearNoise(this.player.pos, radius));
    this.weapons.onHitEnemy = () => {
      this.hitFlashT = 0.18;
      this.audio.meleeImpact();
    };
    this.weapons.onDryFire = () => this.audio.click();
    this.weapons.onWeaponKnock = () => {};
    this.weapons.onSwing = () => this.audio.meleeSwing();

    // P6: hang world-space effects off the weapon events.
    this.vfx = new VFX(this.scene);
    this.weapons.onFire = (pos) => {
      this.player.camera.getWorldDirection(this.vCamDir);
      this.vfx.gunshot(pos, this.vCamDir);
      this.audio.gunshot();
    };
    this.weapons.onImpact = (point, hitEnemy) => {
      if (hitEnemy) {
        const melee =
          this.weapons.current !== null &&
          WEAPONS[this.weapons.current].kind === "melee";
        this.vfx.blood(point, melee ? 0.65 : 1);
        // not every hit paints the room — decals are the occasional souvenir
        if (Math.random() < (melee ? 0.3 : 0.55)) this.bloodDecalNear(point);
      } else {
        this.vfx.impact(point, this.surfaceNormalAt(point, this.vA));
      }
    };

    for (let i = 0; i < POOL_SIZE; i++) {
      const l = new THREE.PointLight(0xffd9a0, 0, 13, 1.8);
      this.lightPool.push(l);
      this.scene.add(l);
    }

    this.fx = new GameFX(this.renderer, this.scene, this.player.camera, width, height);
    this.buildDustAndBeam();
    this.applyQuality(this.quality.id, true);
    try { const d = JSON.parse(localStorage.getItem("laowu-display") ?? "{}");
      this.applyDisplaySettings({ fov: d.fov ?? 72, bob: d.bob ?? 1, brightness: d.brightness ?? 1, grain: d.grain ?? 1 }); } catch { /* defaults */ }

    this.attachInput();
    this.loop();
  }

  /* ----------------------------- lifecycle ----------------------------- */

  /** v0.10 dust motes in flashlight + fake volumetric beam cone */
  private buildDustAndBeam() {
    const N = 420;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 16;
      pos[i * 3 + 1] = Math.random() * 3;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 16;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffe9c4, size: 0.035, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
    const cone = new THREE.ConeGeometry(1.55, 7, 24, 1, true);
    cone.translate(0, -3.5, 0);
    cone.rotateX(-Math.PI / 2);
    this.beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({
      color: 0xffedb8, transparent: true, opacity: 0.055,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    }));
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 9;
    this.scene.add(this.beam);
  }

  /** v0.10 quality tier — live, no restart. Auto = balanced costs + dynamic resolution. */
  applyQuality(id: string, silent = false) {
    const q = QUALITIES.find((x) => x.id === id) ?? QUALITIES[0];
    this.quality = q;
    this.autoLevel = 0;
    this.dynPr = q.pr;
    try { localStorage.setItem("laowu-quality", q.id); } catch { /* ignore */ }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.dynPr));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = q.id === "smooth" ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    const fl = this.player.flashlight;
    if (fl.shadow.mapSize.x !== q.shadow) {
      fl.shadow.mapSize.set(q.shadow, q.shadow);
      if (fl.shadow.map) { fl.shadow.map.dispose(); fl.shadow.map = null; }
    }
    this.player.camera.far = q.far;
    this.player.camera.updateProjectionMatrix();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const aniso = Math.min(q.aniso, maxAniso);
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of mats) {
        const mm = m as THREE.MeshStandardMaterial;
        for (const t of [mm.map, mm.normalMap, mm.roughnessMap]) {
          if (t && t.anisotropy !== aniso) { t.anisotropy = aniso; t.needsUpdate = true; }
        }
      }
    });
    this.fx?.setQuality(q.id);
    if (this.dust) this.dust.visible = q.id !== "smooth";
    if (this.beam) this.beam.visible = q.id === "pretty" || q.id === "balanced" || q.id === "auto";
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h, false);
    this.fx?.setSize(w, h, this.renderer.getPixelRatio());
    if (!silent) this.toast(`画质：${q.name}${q.id === "auto" ? "（按帧率自动调分辨率）" : ""}`);
    this.pushHud(true);
  }

  /** v0.61 auto deep-degrade: resolution floor reached but still slow ->
      step shadow/lights/fx down; recover step by step when fps returns.
      HUD quality label shows 省电/极省 — never a silent downgrade. */
  private applyAutoLevel() {
    const q = this.quality;
    const shadow = this.autoLevel >= 1 ? 512 : q.shadow;
    const fl = this.player.flashlight;
    if (fl.shadow.mapSize.x !== shadow) {
      fl.shadow.mapSize.set(shadow, shadow);
      if (fl.shadow.map) { fl.shadow.map.dispose(); fl.shadow.map = null; }
    }
    this.renderer.shadowMap.type = this.autoLevel >= 1 ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    this.fx?.setQuality(this.autoLevel >= 2 ? "smooth" : q.id);
    if (this.dust) this.dust.visible = q.id !== "smooth" && this.autoLevel < 2;
    if (this.beam) this.beam.visible = this.autoLevel < 1;
    this.pushHud(true);
  }
  private effLights() {
    return Math.max(4, this.quality.lights - this.autoLevel * 3);
  }
  /** v0.61 far shadow casters off (flashlight shadow far is 20m anyway);
      hysteresis 20/17m so nothing flickers at the boundary */
  private cullFarShadows(dt: number) {
    this.shadowCullT -= dt;
    if (this.shadowCullT > 0) return;
    this.shadowCullT = 0.8; // v0.88 less cull scan
    this.level.setVisibleZone(this.level.zoneOfWorld(this.player.pos.x, this.player.pos.z)); // v0.74 only current floor renders
    // v0.63 full-scene traverse only every ~4s (new casters are rare after
    // build); the distance check itself runs on the cached set.
    this.shadowScanN++;
    if (this.shadowScanN % 8 === 1 || this.shadowCasters.size === 0) {
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && (m.castShadow || m.userData.laowuShadowCulled || m.userData.laowuFarHidden)) this.shadowCasters.add(m);
      });
    }
    for (const m of this.shadowCasters) {
      // v0.74 URGENT fix: merged wall/floor meshes and InstancedMeshes sit at
      // origin with instances/geometry spread over all zones. Distance from
      // origin is meaningless — far-hiding them deleted every wall when the
      // player was in upper/attic zones (layers visible stacked). Exempt
      // large-bounds and instanced meshes, and restore any already hidden.
      if (m.userData.laowuExempt === undefined) { const geo = m.geometry as THREE.BufferGeometry; if (!geo.boundingSphere) geo.computeBoundingSphere(); m.userData.laowuExempt = (m as THREE.InstancedMesh).isInstancedMesh || (geo.boundingSphere?.radius ?? 0) > 8; } // v0.97 cache exempt check
      if (m.userData.laowuExempt) {
        if (m.userData.laowuFarHidden) { m.visible = true; m.userData.laowuFarHidden = false; }
        if (m.userData.laowuShadowCulled) { m.castShadow = true; m.userData.laowuShadowCulled = false; }
        continue;
      }
      m.getWorldPosition(this.vA);
      const d = Math.hypot(this.vA.x - this.player.pos.x, this.vA.z - this.player.pos.z);
      if (d > 14 && m.castShadow) { m.castShadow = false; m.userData.laowuShadowCulled = true; } // v0.69 tighter shadow cull
      else if (d < 11 && m.userData.laowuShadowCulled) { m.castShadow = true; m.userData.laowuShadowCulled = false; }
      // v0.71 far-mesh hide beyond quality far plane (hysteresis, no pop in view)
      if (d > this.quality.far + 5 && m.visible) { m.visible = false; m.userData.laowuFarHidden = true; }
      else if (d < this.quality.far && m.userData.laowuFarHidden) { m.visible = true; m.userData.laowuFarHidden = false; }
    }
  }
  /** v0.61 facing compass for HUD (north=-z, east=+x) */
  private facingLabel(): string {
    const fx = -Math.sin(this.player.yaw), fz = -Math.cos(this.player.yaw);
    return Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? "东" : "西") : (fz > 0 ? "南" : "北");
  }

  /** v0.60 display feel from shell: FOV / head-bob / brightness / film grain.
      Brightness multiplies the mode base exposure (nightmare stays darker). */
  applyDisplaySettings(s: { fov: number; bob: number; brightness: number; grain: number }) {
    this.player.baseFov = Math.min(90, Math.max(60, s.fov));
    this.player.bobScale = Math.min(1, Math.max(0, s.bob));
    const base = this.mode.id === "nightmare" ? 0.92 : 1.2;
    this.renderer.toneMappingExposure = base * Math.min(1.4, Math.max(0.7, s.brightness));
    this.fx?.setGrainScale(s.grain);
  }

  /** v0.5 sound settings from shell; safe any time */
  applyAudioSettings(s: {
    master: number; music: number; sfx: number;
    subtitles: boolean; vibration: boolean;
  }) {
    this.settings.subtitles = s.subtitles;
    this.settings.vibration = s.vibration;
    this.audio.setVolumes(s.master, s.music, s.sfx);
  }

  private showSubtitle(_text: string) { /* v0.61: no narration */ }

  private vibrate(pattern: number | number[]) {
    if (!this.settings.vibration) return;
    try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
  }

  /** Menu BGM: browsers need a gesture before audio can start. */
  unlockAudio() {
    this.audio.init();
    void this.audio.resume();
  }
  start() {
    if (this.state !== "idle") return;
    this.audio.init();
    void this.audio.resume();
    this.setState("playing");
    this.startedAt = this.elapsed;
    this.recordRunStart();
    this.toast(this.mode.id === "practice"
      ? `练习模式——她不在家，熟悉预设 ${this.items.presetIndex + 1}/5 的路线（陷阱还在）`
      : this.mode.id === "timed"
        ? `计时模式——12 分钟内逃出去，预设 ${this.items.presetIndex + 1}/5`
        : this.mode.id === "daily"
          ? `每日挑战——今天固定预设 ${this.items.presetIndex + 1}/5`
          : `第 1 天——${this.mode.name}模式，预设 ${this.items.presetIndex + 1}/5，找工具开大门锁`);
    if (this.touchPrimary) this.enterTouchFullscreen();
    else this.lockPointer();
    this.pushHud(true);
  }

  resume() {
    if (this.state !== "paused") return;
    if (this.touchPrimary) {
      // No pointer lock on touch devices — resume directly (and re-grab
      // fullscreen, the back gesture / Esc may have dropped it).
      this.enterTouchFullscreen();
      void this.audio.resume();
      this.setState("playing");
      return;
    }
    // The state flips to "playing" once the pointer lock actually engages
    // (see onLockChange) — flipping early would fight the relock cooldown.
    this.lockPointer();
  }

  /**
   * Phones only: browser chrome eats ~25% of a small landscape screen, so
   * go fullscreen on the start/resume tap (a user gesture, as required).
   * Desktop deliberately stays in-tab. iPhone Safari has no Fullscreen API
   * at all — there the manifest's display:fullscreen (add to home screen)
   * is the only route, so a rejection here is silently ignored.
   */
  private enterTouchFullscreen() {
    if (document.fullscreenElement) return;
    try {
      const p = document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
      void p
        ?.then(() => {
          // Pin landscape while fullscreen (Android; needs fullscreen first).
          const o = screen.orientation as ScreenOrientation & {
            lock?: (o: string) => Promise<void>;
          };
          return o.lock?.("landscape");
        })
        .catch(() => {});
    } catch {
      // older WebKit throws synchronously — nothing to do
    }
  }

  /** External pause (pause button on touch UI / rotate-to-portrait). */
  pause() {
    if (this.state !== "playing") return;
    this.player.clearKeys();
    this.player.touchMove.x = 0;
    this.player.touchMove.z = 0;
    void this.audio.suspend();
    this.setState("paused");
  }

  private setState(s: GameState) {
    if (this.state === s) return;
    this.state = s;
    this.callbacks.onState(s);
  }

  /**
   * Cooldown-aware pointer lock. Chromium rejects requestPointerLock for
   * ~1.25s after an unlock; firing into that window silently fails and the
   * game feels like "the mouse stopped working". Queue the request instead.
   */
  private lockPointer() {
    if (this.pendingLock !== null) {
      clearTimeout(this.pendingLock);
      this.pendingLock = null;
    }
    const wait = 1350 - (performance.now() - this.unlockAt);
    if (wait > 0) {
      this.pendingLock = setTimeout(() => {
        this.pendingLock = null;
        if (!this.disposed && document.pointerLockElement !== this.canvas) {
          this.doLock();
        }
      }, wait);
    } else {
      this.doLock();
    }
  }

  private doLock() {
    const el = this.canvas as HTMLCanvasElement & {
      requestPointerLock(options?: { unadjustedMovement?: boolean }): Promise<void> | void;
    };
    try {
      const res = el.requestPointerLock({ unadjustedMovement: true });
      if (res && typeof (res as Promise<void>).catch === "function") {
        (res as Promise<void>).catch(() => el.requestPointerLock());
      }
    } catch {
      el.requestPointerLock();
    }
  }

  private attachInput() {
    const onMouseMove = (e: MouseEvent) => {
      if (this.state === "playing" && document.pointerLockElement === this.canvas) {
        // Chromium fires bogus movement deltas right as the lock engages
        // (cursor recenter leaks in) — would snap the view across the room.
        if (performance.now() < this.lockGraceUntil) return;
        this.player.onMouseDelta(e.movementX, e.movementY);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (this.state !== "playing") return;
      // Keep game keys away from the browser (Ctrl+S dialog, space scroll…).
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      // OS key repeat fires keydown over and over while a key is held —
      // without this, every toggle (sneak, torch) strobes on/off. Movement
      // is held-key-set based, so repeats carry no information at all.
      if (e.repeat) return;
      // Old habit guard: Ctrl is NOT sneak. A held Ctrl makes W close the
      // tab (Ctrl+W is browser-reserved, unblockable outside fullscreen).
      if (e.code === "ControlLeft" || e.code === "ControlRight") {
        if (!this.ctrlHintShown) {
          this.ctrlHintShown = true;
          this.toast("SNEAK IS ON [C] — DON'T HOLD CTRL, CTRL+W CLOSES THE TAB");
        }
        return;
      }
      // Hidden: E or any movement key starts the climb out; everything else
      // (torch, sneak, weapon slots, fire) is dead until you're out.
      if (this.hiding.active) {
        if (e.code === "KeyE") this.tryInteract();
        else if (MOVE_KEYS.has(e.code)) this.beginExitHiding();
        this.handleCheatKeys(e);
        return;
      }
      this.player.keyDown(e.code);
      if (this.safePadOpen) {
        if (/^Digit[0-9]$/.test(e.code)) this.safeDigit(e.code.slice(-1));
        if (e.code === "Escape" || e.code === "KeyE") { this.safePadOpen = false; this.pushHud(true); }
        return;
      }
      if (e.code === "KeyE") this.tryInteract();
      if (e.code === "KeyX") this.dropHeldTool();
      if (e.code === "KeyM") this.toggleMap();
      if (e.code === "KeyF") this.audio.click();
      if (e.code === "Digit1" || e.code === "Digit2" || e.code === "Digit3" || e.code === "Digit4" || e.code === "Digit5") {
        if (this.weapons.selectSlot(Number(e.code.slice(-1)) - 1)) this.pushHud(true);
      }
      this.handleCheatKeys(e);
    };
    const onMouseDown = (e: MouseEvent) => {
      // Attack only while the pointer is captured — an unlocked click is the
      // player's "give me back the mouse" gesture (see onCanvasClick), not a
      // shot, so the two never fight. No firing from inside a wardrobe.
      if (e.button === 0 && this.state === "playing" && !this.hiding.active &&
          document.pointerLockElement === this.canvas) {
        this.weapons.tryAttack(this.enemies);
      }
    };
    const onCanvasClick = () => {
      // Safety net: relock if the browser dropped the lock without pausing us.
      if (this.state === "playing" && !this.touchPrimary &&
          document.pointerLockElement !== this.canvas) {
        this.lockPointer();
      }
    };
    const onBlur = () => {
      // Focus stolen (alt-tab, OS popup, click outside a windowed game) —
      // pause so keys don't stick and the run isn't lost blind.
      if (this.state === "playing" && !this.touchPrimary) this.pause();
    };
    const onKeyUp = (e: KeyboardEvent) => this.player.keyUp(e.code);
    const onLockChange = () => {
      if (document.pointerLockElement === this.canvas) {
        this.hasLockedOnce = true;
        this.lockGraceUntil = performance.now() + 200;
        // Lock (re)acquired — if we were waiting in the pause menu, resume.
        if (this.state === "paused") {
          void this.audio.resume();
          this.setState("playing");
        }
      } else {
        this.unlockAt = performance.now();
        if (this.state === "playing") {
          this.player.clearKeys();
          void this.audio.suspend();
          this.setState("paused");
        }
      }
    };
    const onResize = () => {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      this.player.camera.aspect = w / h;
      this.player.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      this.fx.setSize(w, h, this.renderer.getPixelRatio());
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("pointerlockchange", onLockChange);
    window.addEventListener("resize", onResize);
    window.addEventListener("blur", onBlur);
    this.canvas.addEventListener("click", onCanvasClick);

    this.detachInput = () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("pointerlockchange", onLockChange);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("blur", onBlur);
      this.canvas.removeEventListener("click", onCanvasClick);
    };
  }

  /* --------------------------- touch controls --------------------------- */
  // Driven by the React touch overlay (joystick / look pad / buttons).

  setTouchMove(x: number, z: number) {
    // pushing the stick while hidden = climb out
    if (this.hiding.active && Math.hypot(x, z) > 0.5) {
      this.beginExitHiding();
      return;
    }
    this.player.touchMove.x = x;
    this.player.touchMove.z = z;
  }

  touchLook(dx: number, dy: number) {
    if (this.state === "playing") this.player.onMouseDelta(dx, dy);
  }

  touchInteract() {
    if (this.state === "playing") this.tryInteract();
  }

  touchTorch() {
    if (this.state !== "playing" || this.hiding.active) return;
    this.player.toggleFlashlight();
    this.audio.click();
  }

  setSneak(on: boolean) {
    this.player.sneaking = on;
  }

  touchAttack() {
    if (this.state === "playing" && !this.hiding.active) this.weapons.tryAttack(this.enemies);
  }


  touchDrop() { if (this.state === "playing" && !this.hiding.active) this.dropHeldTool(); }
  safeDigit(d: string) {
    if (!this.safePadOpen) return;
    this.safeEntry = (this.safeEntry + d).slice(0, 3);
    this.audio.click();
    if (this.safeEntry.length === 3) {
      if (this.safeEntry === this.safeCode) {
        this.safeOpened = true; this.safePadOpen = false;
        this.player.battery = 1; this.weapons.addAmmo(6);
        this.collectItem("safe-gem", "保险箱里的绿宝石");
        this.toast("保险箱开了！绿宝石+电池+子弹");
        this.audio.pickup();
      } else {
        this.safeEntry = "";
        this.toast("密码不对——按键声引她注意了");
        this.audio.buzz();
        this.enemies.forEach((en) => en.hearNoise(this.player.pos.clone(), 16));
      }
    }
    this.pushHud(true);
  }
  safeClose() { this.safePadOpen = false; this.pushHud(true); }
  touchCycleWeapon() {
    if (this.state === "playing" && this.weapons.cycle()) this.pushHud(true);
  }

  /* ---------------------------- progression ---------------------------- */
  // One hunter at a time: hunter -> hunter2 -> devil. A kill buys a few
  // seconds of quiet, then something worse walks in. Killing the devil
  // breaks the house's hold on the front door.

  /** How long after wake-up she starts moving. */
  private static readonly FIRST_SPAWN_DELAY = 8;

  private spawnTier(tier: number) {
    if (this.spawning || tier >= ENEMIES.length) return;
    const cfg = ENEMIES[tier];
    const e = new Enemy(this.level, this.seed + tier * 7919, cfg);
    this.applyDayEscalation(e); // v0.16: difficulty/mode base + capped per-day escalation
    e.cheatSpeedMult = this.cheatCfg.enemySpeed;
    e.deaf = this.cheatCfg.deaf;
    e.blind = this.cheatCfg.blind;
    e.setEsp(this.cheatCfg.espOutline, this.cheatCfg.espFill);
    e.addTo(this.scene);
    e.hidingSpots = this.hiding.spots;
    e.onScreech = () => this.onScreech();
    e.onStep = () => this.onEnemyStep(e);
    e.onKill = () => this.beginDeath(e);
    e.onDeath = () => this.onEnemyDeath(e);
    e.onDown = () => {
      this.knockdowns++;
      // v0.16 knockdown diminishing returns within a day (weapons are temporary)
      const kdFactor = Math.max(0.45, 1 - 0.18 * this.knockdownsToday);
      if (this.knockdownsToday > 0) e.downedT = Math.max(12, e.downedT * kdFactor);
      const kdNote = this.knockdownsToday > 0 ? `（今天倒过 ${this.knockdownsToday} 次，她爬起更快）` : "";
      this.knockdownsToday++;
      this.onScreech();
      this.toast(`她倒下了——约 ${Math.round(e.downedT)} 秒后爬起来，趁现在搜！${kdNote}`);
      this.pushHud(true);
    };
    e.onRise = () => {
      this.toast("她爬起来了……");
      this.audio.stinger(0.5);
      this.pushHud(true);
    };
    e.onCheckSpot = () => this.onEnemyCheckSpot(e);
    e.onLearnHide = () => { this.toast("她记住了这个藏身处——换个地方躲"); if (this.settings.subtitles) this.showSubtitle("她记住了这个藏身处"); };
    e.onFakeLeave = (phase) => {
      if (phase === "leave") { this.toast("脚步声远去了……真的走了吗？"); if (this.settings.subtitles) this.showSubtitle("脚步声渐渐远去"); }
      if (phase === "return") { this.toast("脚步声又回来了——她在诈你！"); this.audio.stinger(0.45); if (this.settings.subtitles) this.showSubtitle("脚步声折返——她没走远"); }
    };
    e.onAnger = (stage) => { this.toast(["", "她警觉起来了", "她生气了——更快更执着", "她暴怒了——别被她看见"][stage] ?? ""); this.pushHud(true); };
    e.onSabotageLight = (pos) => this.sabotageLight(pos);
    e.onBarricade = (pos) => this.placeBarricade(pos);
    e.onStairs = () => { this.toast("楼梯有脚步声——她换层了"); if (this.settings.subtitles) this.showSubtitle("楼梯有脚步声——她换层了"); this.audio.creak("wardrobe"); };
    e.onTeleport = () => { /* v0.63 no puff: stairs are walked, not teleported */ };
    // v0.78: she starts centre-east, small one starts north-west corner
    e.activate(tier === 0 ? this.level.entitySpawnCell : tier === 1 ? { x: 11, z: 9 } : { x: 19, z: 75 }); if (tier === 2) { e.hearMult *= 1.35; e.noticeMult *= 0.85; }
    this.enemies.push(e);
    if (tier === 0) this.activeEnemy = e;
    this.audio.stinger(0.55);
    this.toast("屋里有动静了——她醒了");
    this.pushHud(true);
  }

  /** v0.7: she kills the nearest lit fixture for ~45s */
  private sabotageLight(pos: THREE.Vector3) {
    let best: (typeof this.level.fixtures)[number] | null = null; let bd = 64;
    for (const f of this.level.fixtures) {
      if (f.state === "off" || this.sabotagedLights.has(f.index)) continue;
      const d = f.pos.distanceToSquared(pos);
      if (d < bd) { bd = d; best = f; }
    }
    if (!best) return;
    this.sabotagedLights.set(best.index, 45);
    this.audio.zap();
    if (best.pos.distanceTo(this.player.pos) < 18) {
      this.toast("咔哒——她把灯关了");
      if (this.settings.subtitles) this.showSubtitle("咔哒——附近的灯被关了");
    }
  }
  /** v0.7: crate shoved into a doorway cell near the hunt (one cell, timed) */
  private placeBarricade(near: THREE.Vector3) {
    if (this.barricade) return;
    const c = this.level.cellOf(near.x, near.z);
    // find a doorway-ish cell: open cell with walls on two opposite sides, near hunt, not on player/enemy
    for (let r = 2; r < 9; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const x = c.x + dx, z = c.z + dz;
        if (this.level.isBlocked(x, z)) continue;
        const pc = this.level.cellOf(this.player.pos.x, this.player.pos.z);
        if (Math.abs(x - pc.x) + Math.abs(z - pc.z) < 3) continue;
        const v = this.level.hasWallV(x, z) && this.level.hasWallV(x + 1, z);
        const h = this.level.hasWallH(x, z) && this.level.hasWallH(x, z + 1);
        if (!v && !h) continue;
        // must still leave a route: neighbours reachable around it (open cells exist both sides)
        this.level.setBarricade(x, z, true);
        const g = new THREE.Group();
        const wood = new THREE.MeshStandardMaterial({ color: 0x7a5c38, roughness: 0.9 });
        const dark = new THREE.MeshStandardMaterial({ color: 0x543e24, roughness: 0.95 });
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.84, 0.84), wood);
        box.position.y = 0.42; box.castShadow = true; g.add(box);
        for (const ry of [0.15, 0.7]) {
          const band = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.1, 0.88), dark);
          band.position.y = ry; g.add(band);
        }
        g.position.set(this.level.worldX(x), 0, this.level.worldZ(z));
        g.rotation.y = 0.3;
        this.scene.add(g);
        this.barricade = { cell: { x, z }, mesh: g, t: 75 };
        this.audio.creak("wardrobe");
        this.toast("她把木箱推过来堵路了——绕过去");
        if (this.settings.subtitles) this.showSubtitle("木箱拖动声——有路被堵了");
        return;
      }
    }
  }
  private updateBarricadeLights(dt: number) {
    for (const [idx, t] of [...this.sabotagedLights]) {
      if (t - dt <= 0) this.sabotagedLights.delete(idx);
      else this.sabotagedLights.set(idx, t - dt);
    }
    if (this.barricade) {
      this.barricade.t -= dt;
      if (this.barricade.t <= 0) {
        this.level.setBarricade(this.barricade.cell.x, this.barricade.cell.z, false);
        this.scene.remove(this.barricade.mesh);
        this.barricade = null;
        this.toast("堵路的木箱被挪开了");
      }
    }
  }

  private onEnemyDeath(e: Enemy) {
    // v0.2: she cannot die — knockdown handles it; kept for safety.
    void e;
    this.pushHud(true);
  }

  private maxLives() { return this.difficulty.id === "easy" ? 4 : this.difficulty.id === "fast" ? 2 : 3; }
  /** v0.2: caught before day 5 = wake up next day, progress kept. */
  private nextDay() {
    this.catches++;
    this.day++;
    this.clearHiding();
    this.player.pos.copy(this.level.spawn);
    this.player.vel.set(0, 0, 0);
    this.player.yaw = -Math.PI / 2;
    this.player.clearKeys();
    this.weapons.setVisible(true);
    this.killer = null;
    this.deathT = 0;
    this.knockdownsToday = 0;
    this.searchChannel = null;
    this.enemies.forEach((en, i) => {
      en.resetForDay(i === 0 ? this.level.entitySpawnCell : { x: 11, z: 9 });
      this.applyDayEscalation(en);
    });
    if (this.activeEnemy) {
    }
    this.wakeDelayT = this.difficulty.id === "easy" ? 12 : this.difficulty.id === "fast" ? 5 : 8; this.secondSpawnT = -1; this.thirdSpawnT = -1;
    for (const v of this.vases) { v.fallen = false; v.mesh.rotation.z = 0; v.mesh.position.y = 0; }
    this.signalT = -1;
    this.gramBroken=false; this.gramT=0; this.gasUsed=false; this.gasT=0; this.wellT=-1;
    this.player.trappedT = 0;
    this.player.battery = Math.max(this.player.battery, 0.5);
    this.setState("playing");
    this.toast(`她抓到你了——还剩 ${this.maxLives() - this.day + 1} 命`); // v0.91 lives by difficulty
    this.pushHud(true);
  }


  /* ---------------- v0.3 traps / creaks / notes / stone ---------------- */

  private buildTrapsCreaksNotes() {
    const creakSpots: [number, number][] = [[17,20],[37,20],[57,20],[26,13],[46,29],[26,33],[57,40],[7,41]];
    const plankMat = new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.95 });
    // v0.74 FPS: all creak patches in one instanced draw
    const patches = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.02, 1.1), plankMat, creakSpots.length);
    const m4 = new THREE.Matrix4();
    creakSpots.forEach(([hx, hz], i) => {
      const pos = new THREE.Vector3(hxToWorld(hx), 0, hzToWorld(hz));
      m4.makeTranslation(pos.x, 0.012, pos.z);
      patches.setMatrixAt(i, m4);
      this.creaks.push({ pos, cd: 0 });
    });
    patches.receiveShadow = true;
    patches.instanceMatrix.needsUpdate = true;
    this.scene.add(patches);

  }


  private updateTrapsCreaksStone(dt: number) {
    // stone flight + landing noise
    const pp = this.player.pos;
    // creaky floors
    for (const c of this.creaks) {
      c.cd = Math.max(0, c.cd - dt);
      if (c.cd <= 0 && !this.hiding.active && !this.player.sneaking &&
          this.player.speed > 0.6 &&
          Math.hypot(pp.x - c.pos.x, pp.z - c.pos.z) < 0.6) {
        c.cd = 4;
        this.audio.creak("wardrobe");
        this.enemies.forEach((en) => en.hearNoise(pp.clone(), 17));
        if (!this.creakHintShown) {
          this.creakHintShown = true;
          this.toast("地板吱呀响——她听见了，潜行能避开");
        }
      }
    }
  }

  /** She pushes closed doors open (takes ~1.2s, audible) instead of routing around forever. */
  private doorPan(pos: { x: number; z: number }) {
    const dx = pos.x - this.player.pos.x, dz = pos.z - this.player.pos.z;
    const dist = Math.hypot(dx, dz);
    const rx = Math.cos(this.player.yaw), rz = -Math.sin(this.player.yaw);
    return { dist, pan: dist > 0.01 ? Math.max(-1, Math.min(1, (dx * rx + dz * rz) / dist)) : 0 };
  }
  private updateEnemyDoors(dt: number) {
    // v0.86 both enemies push doors (was active only, second stuck), positional sound
    for (const d of this.level.doors) {
      if (d.jamT > 0) d.jamT -= dt;
      if (d.open || d.locked) continue;
      let pushing = false;
      for (const e of this.enemies) {
        if (e.downed || e.state === "dormant" || e.state === "roam") continue;
        if (Math.hypot(e.pos.x - d.pos.x, e.pos.z - d.pos.z) < 1.35) { pushing = true; break; }
      }
      if (pushing) {
        if (d.pushT <= 0) {
          d.pushT = d.jamT > 0 ? 2.6 : 1.2; // v0.90 jammed door buys time
          d.swingV += 0.9;
          const a = this.doorPan(d.pos); this.audio.doorAt(a.dist, a.pan, "locked");
        }
        d.pushT -= dt;
        if (d.pushT <= 0) {
          this.level.setDoorOpen(d, true, 3.4);
          const a = this.doorPan(d.pos); this.audio.doorAt(a.dist, a.pan, "forced");
        }
      } else if (d.pushT > 0) d.pushT = 0;
    }
  }


  /* ---------------- v0.3 cheat menu (own game, hidden entry) ---------------- */
  readonly cheatCfg = {
    playerSpeed: 1, enemySpeed: 1, invincible: false,
    deaf: false, blind: false, frozen: false, noclip: false, fly: false,
    espOutline: false, espFill: false, espLine: false,
  };
  cheatApply() {
    const c = this.cheatCfg;
    this.player.speedMult = c.playerSpeed;
    this.player.noclip = c.noclip;
    this.player.fly = c.fly;
    this.cheats.god = c.invincible;
    this.cheats.freeze = c.frozen;
    for (const en of this.enemies) {
      en.cheatSpeedMult = c.enemySpeed;
      en.deaf = c.deaf;
      en.blind = c.blind;
      en.setEsp(c.espOutline, c.espFill);
    }
    this.pushHud(true);
  }
  cheatUnlockAll() {
    this.items.locksLeft = [];
    this.items.exitUnlocked = true;
    this.exitUnlocked = true;
    this.toast("作弊：大门三道锁全开");
    this.pushHud(true);
  }
  cheatGiveAll() {
    for (const t of ["brass-key", "bolt-cutters", "crowbar", ...Engine.CAR_PARTS]) this.tools.add(t);
    for (const id of WEAPON_SLOTS) this.weapons.give(id);
    this.weapons.addAmmo(99); this.weapons.addPool("darts", 9); this.weapons.addPool("shells", 9); this.hasRope=true; this.hasCrank=true; this.skeletonKeys+=1; this.signalBattery = true;
    this.player.battery = 1;
    this.toast("作弊：全部工具+武器+子弹到手");
    this.pushHud(true);
  }
  cheatSkipDay() {
    if (this.day >= this.maxLives()) { this.toast("只剩最后一命了"); return; }
    this.nextDay();
  }
  cheatKnockDown() {
    if (this.activeEnemy && !this.activeEnemy.downed) this.activeEnemy.knockDown(60);
    else this.toast("她还没出动");
  }
  /** v0.63 antenna projection: always returns a point when cheat is on.
      Behind camera / offscreen clamps to the screen edge in her direction
      (old code returned null when v.z>1, so the line broke on every turn). */
  private antennaPos(world: THREE.Vector3): { x: number; y: number } {
    const cam = this.player.camera;
    const v = this.vA.copy(world).project(cam);
    const to = this.vB.copy(world).sub(cam.position);
    const fwd = cam.getWorldDirection(this.vCamDir);
    const behind = to.dot(fwd) <= 0;
    if (!behind && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1) {
      return { x: (v.x * 0.5 + 0.5) * 100, y: (-v.y * 0.5 + 0.5) * 100 };
    }
    // direction in camera space -> edge point
    const local = cam.worldToLocal(this.vB.copy(world));
    let dx = local.x, dy = -local.y;
    if (local.z > 0) { dx = dx === 0 ? (local.x >= 0 ? 1 : -1) : dx * 4; dy = Math.abs(dy) * 0.3 - 0.2; }
    const m = Math.max(Math.abs(dx), Math.abs(dy), 0.001);
    return {
      x: Math.max(1, Math.min(99, 50 + (dx / m) * 49)),
      y: Math.max(1, Math.min(99, 50 + (dy / m) * 49)),
    };
  }
  private esp2ScreenPos(): { x: number; y: number } | null {
    const second = this.enemies[1];
    if (!this.cheatCfg.espLine || !second) return null;
    return this.antennaPos(second.headWorldPos.clone());
  }
  private espScreenPos(): { x: number; y: number } | null {
    if (!this.cheatCfg.espLine || this.mode.id === "practice") return null;
    // v0.63 show her even before wake / dormant: cheat means cheat
    const head = this.activeEnemy
      ? this.activeEnemy.headWorldPos.clone()
      : new THREE.Vector3(this.level.worldX(this.level.entitySpawnCell.x), 1.5, this.level.worldZ(this.level.entitySpawnCell.z));
    return this.antennaPos(head);
  }
  cheatFullBattery() {
    this.player.battery = 1;
    this.toast("作弊：手电回满");
    this.pushHud(true);
  }

  /* ------------------------------ cheats ------------------------------ */

  /**
   * Developer cheats. Type "redrum" during a run to unlock, then:
   * G god · N noclip · B fullbright · X freeze enemy · K damage enemy · T to exit
   */
  private handleCheatKeys(e: KeyboardEvent) {
    if (/^[a-z]$/i.test(e.key)) {
      this.cheatBuffer = (this.cheatBuffer + e.key.toLowerCase()).slice(-10);
      if (!this.cheats.unlocked && this.cheatBuffer.endsWith("redrum")) {
        this.cheats.unlocked = true;
        this.toast("CHEATS UNLOCKED — [G]OD [N]OCLIP [B]RIGHT [X]FREEZE [K]DAMAGE [T]ELEPORT");
        return;
      }
    }
    if (!this.cheats.unlocked) return;

    switch (e.code) {
      case "KeyG":
        this.cheats.god = !this.cheats.god;
        this.toast(`GOD MODE ${this.cheats.god ? "ON" : "OFF"}`);
        break;
      case "KeyN":
        this.cheats.noclip = !this.cheats.noclip;
        this.player.noclip = this.cheats.noclip;
        this.toast(`NOCLIP ${this.cheats.noclip ? "ON — through the walls" : "OFF"}`);
        break;
      case "KeyB":
        this.cheats.fullbright = !this.cheats.fullbright;
        if (this.cheats.fullbright && !this.brightLight) {
          this.brightLight = new THREE.AmbientLight(0xfff4d8, 2.4);
          this.scene.add(this.brightLight);
        } else if (!this.cheats.fullbright && this.brightLight) {
          this.scene.remove(this.brightLight);
          this.brightLight = null;
        }
        this.toast(`FULLBRIGHT ${this.cheats.fullbright ? "ON" : "OFF"}`);
        break;
      case "KeyX":
        this.cheats.freeze = !this.cheats.freeze;
        this.toast(`ENEMY ${this.cheats.freeze ? "FROZEN" : "RELEASED"}`);
        break;
      case "KeyK": {
        // Hand-drive the kill chain: 50 damage to whatever is hunting.
        const target = this.activeEnemy;
        if (target && !target.dying) {
          target.takeDamage(50);
          this.toast(`DEALT 50 — ${target.cfg.displayName.toUpperCase()} HP ${Math.max(0, target.hp)}`);
        } else {
          this.toast("NOTHING TO HIT");
        }
        break;
      }
      case "KeyT": {
        const exit = this.level.exit;
        this.player.pos.set(
          exit.doorPos.x + exit.facing.x * 1.6,
          0,
          exit.doorPos.z + exit.facing.z * 1.6,
        );
        this.player.vel.set(0, 0, 0);
        this.player.yaw = Math.atan2(-exit.facing.x, -exit.facing.z) + Math.PI;
        this.toast("TELEPORTED TO THE EXIT DOOR");
        break;
      }
    }
  }

  private toast(_msg: string) { /* v0.61: no narration */ }

  /* ------------------------------ VFX (P6) ------------------------------ */

  /**
   * Best-guess surface normal at a bullet hit: probe the grid 18cm out on
   * each axis (walls), then floor/ceiling by height, else face the shooter.
   */
  private surfaceNormalAt(point: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const P = 0.18;
    if (this.level.solidAtWorld(point.x + P, point.z)) return out.set(-1, 0, 0);
    if (this.level.solidAtWorld(point.x - P, point.z)) return out.set(1, 0, 0);
    if (this.level.solidAtWorld(point.x, point.z + P)) return out.set(0, 0, -1);
    if (this.level.solidAtWorld(point.x, point.z - P)) return out.set(0, 0, 1);
    if (point.y < 0.35) return out.set(0, 1, 0);
    if (point.y > WALL_H - 0.35) return out.set(0, -1, 0);
    return out.subVectors(this.player.camera.position, point).normalize();
  }

  /** Splatter near an enemy hit: wall behind it if one's close, else the floor. */
  private bloodDecalNear(point: THREE.Vector3) {
    const n = this.surfaceNormalAt(point, this.vB);
    const p = this.vA.copy(point).addScaledVector(n, 0.03);
    if (n.y > 0.5) p.y = 0.02 + Math.random() * 0.012; // sit just above the boards
    this.vfx.bloodDecal(p, n, randRange(Math.random, 0.9, 1.5));
  }

  /* ----------------------------- gameplay ----------------------------- */


  /* ---------------- v0.4 portals / drawers / escapes ---------------- */
  private buildPortalsDrawers() {
    // v0.5 visible staircases at every portal end (own geometry): flight
    // of steps + stringers + railing balusters + handrail + newel post +
    // top landing + warm lamp, so floors read as a real multi-story house
    // instead of teleport pads. Visual only; interaction stays at the base.
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x6b5136, roughness: 0.85 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x7a5c3a, roughness: 0.8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x3d2f20, roughness: 0.95 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffc873 });
    // v0.63 instanced: 18 portal ends x 44 small meshes (~792 draw calls)
    // collapse to 8 InstancedMesh draws, same geometry/positions.
    const STEPS = 9;
    const railLen = Math.hypot(STEPS * 0.32, STEPS * 0.27);
    const parts: { geo: THREE.BufferGeometry; mat: THREE.Material; mats: THREE.Matrix4[]; shadow: boolean }[] = [
      { geo: new THREE.BoxGeometry(1.5, 0.09, 0.34), mat: stepMat, mats: [], shadow: true },
      { geo: new THREE.BoxGeometry(1.5, 0.27, 0.05), mat: darkMat, mats: [], shadow: false },
      { geo: new THREE.BoxGeometry(1.7, 0.12, 1.1), mat: stepMat, mats: [], shadow: true },
      { geo: new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6), mat: railMat, mats: [], shadow: false },
      { geo: new THREE.BoxGeometry(0.07, 0.06, railLen), mat: railMat, mats: [], shadow: true },
      { geo: new THREE.BoxGeometry(0.13, 1.15, 0.13), mat: darkMat, mats: [], shadow: false },
      { geo: new THREE.SphereGeometry(0.09, 10, 8), mat: railMat, mats: [], shadow: false },
      { geo: new THREE.SphereGeometry(0.07, 10, 8), mat: glowMat, mats: [], shadow: false },
    ];
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3();
    for (const p of PORTALS) {
      for (const end of [p.a, p.b]) {
        const gx = hxToWorld(end.x + 0.5), gz = hzToWorld(end.z + 0.5);
        const ry = ((end.x * 7 + end.z * 13) % 4) * (Math.PI / 2);
        const put = (part: number, x: number, y: number, z: number, rx = 0) => {
          e.set(rx, ry, 0, "YXZ"); q.setFromEuler(e);
          pv.set(x, y, z).applyAxisAngle(UP, ry); pv.x += gx; pv.z += gz;
          parts[part].mats.push(new THREE.Matrix4().compose(pv.clone(), q.clone(), one));
        };
        for (let i = 0; i < STEPS; i++) {
          put(0, 0, 0.12 + i * 0.27, 0.9 - i * 0.32);
          put(1, 0, i * 0.27, 1.05 - i * 0.32);
        }
        put(2, 0, 0.12 + STEPS * 0.27, 0.9 - STEPS * 0.32 - 0.4);
        for (const side of [-0.82, 0.82]) {
          for (let i = 0; i < STEPS; i++) put(3, side, 0.55 + i * 0.27, 0.9 - i * 0.32);
          put(4, side, 1.0 + (STEPS * 0.27) / 2, 0.9 - (STEPS * 0.32) / 2, Math.atan2(STEPS * 0.27, STEPS * 0.32));
          put(5, side, 0.57, 1.15);
          put(6, side, 1.2, 1.15);
        }
        put(7, 0.95, 2.1, -0.6);
      }
    }
    for (const part of parts) {
      const im = new THREE.InstancedMesh(part.geo, part.mat, part.mats.length);
      part.mats.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = part.shadow; im.receiveShadow = true;
      this.scene.add(im);
    }
    // v0.8 searchable drawers: 2-4 per main room, all wall-hugging
    // (axis-aligned, centre walkway clear), loot cycles battery/ammo/note.
    const drawerDefs: [number, number][] = ROOMS.filter((r) => /^c\d+$/.test(r.id)).flatMap((r) => [[r.rect.x0 + 2, r.rect.z0 + 0.55], [r.rect.x1 - 2, r.rect.z0 + 0.55]] as [number, number][]); // v0.115 drawers in every cellar room incl south wing
    const wood = new THREE.MeshStandardMaterial({ color: 0x6f5232, roughness: 0.85 });
    const lootCycle = ["battery", "ammo", "note", "ammo"];
    // v0.65: drawers instanced (54 meshes -> 1 draw); searched state
    // sinks its instance via matrix update in lootDrawer.
    const drawerMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.9, 0.55), wood, drawerDefs.length);
    drawerMesh.receiveShadow = true;
    const dm = new THREE.Matrix4();
    drawerDefs.forEach(([hx, hz], i) => {
      const pos = new THREE.Vector3(hxToWorld(hx), 0.45, hzToWorld(hz));
      dm.makeTranslation(pos.x, pos.y, pos.z);
      drawerMesh.setMatrixAt(i, dm);
      this.drawers.push({ pos, loot: lootCycle[i % lootCycle.length], searched: false, mesh: drawerMesh as unknown as THREE.Mesh, idx: i });
    });
    drawerMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(drawerMesh);
    // Broken attic floor visual (dark hole patch in jail).
    const hole = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.03, 1.3),
      new THREE.MeshStandardMaterial({ color: 0x0a0806, roughness: 1 }),
    );
    hole.position.set(hxToWorld(47), 0.02, hzToWorld(21));
    this.scene.add(hole);
  }

  /**
   * v0.5 house-look pass (own geometry/materials): foyer two-story feel
   * (mezzanine balcony + railing + paintings + candlesticks + bell alarm
   * + high shelf with tin + stair-closet door), upper landing railing,
   * per-zone clutter, cobwebs, floating dust, basement car body.
   */


  /** v0.12 yard & periphery: grass, fence, dog house, well, night sky.
      Own low-poly geometry; landmarks hug the edges, centre stays clear. */

  /* ---------------- v0.6 item depth ---------------- */
  private toolUsable(t: string) {
    return this.tools.has(t) && (this.durability[t] === undefined || this.durability[t] > 0);
  }
  private wearTool(t: string) {
    if (this.durability[t] === undefined) return;
    this.durability[t] = Math.max(0, this.durability[t] - 1);
    if (this.durability[t] === 1) this.toast(`${TOOL_NAMES[t]}快坏了——地下车库工作台能修`);
    if (this.durability[t] === 0) this.toast(`${TOOL_NAMES[t]}用钝了！去工作台维修（不丢）`);
  }
  private collectItem(id: string, name: string) {
    if (!this.collectionsFound.has(id)) {
      this.collectionsFound.add(id);
      try {
        const raw = JSON.parse(localStorage.getItem("laowu-collections") ?? "[]") as string[];
        if (!raw.includes(id)) { raw.push(id); localStorage.setItem("laowu-collections", JSON.stringify(raw)); }
      } catch { /* private mode */ }
    }
    this.toast(`收藏品：${name}（${this.collectionsFound.size}/8）`);
  }

  /** v0.12 grass hiding: sneaking inside a tall-grass patch hides you */


  /** v0.13 sewer: procedural spider second enemy (own geometry, animated legs) */



  /* ---------------- v0.15 mechanisms & signal rescue ---------------- */

  /* ---------------- v0.16 staging / decoy / escalation / quiet search ---------------- */
  /** v0.16 day escalation: capped, announced, recomputed from base (never compounds) */
  private applyDayEscalation(e: Enemy) {
    const nm = this.mode.id === "nightmare";
    const d = Math.min(4, Math.max(0, this.day - 1));
    e.chaseMult = this.difficulty.chaseMult * (nm ? 1.08 : 1) * (1 + Math.min(0.08, 0.02 * d));
    e.hearMult = this.difficulty.hearMult * (nm ? 1.3 : 1) * (1 + Math.min(0.2, 0.05 * d));
    e.noticeMult = this.difficulty.noticeMult * (nm ? 1.15 : 1) * (1 + Math.min(0.12, 0.03 * d));
    e.downedSeconds = Math.max(15, this.difficulty.downedSeconds - (nm ? 15 : 0) - 2 * d);
  }
  private lastHeldTool(): string | null {
    const arr = [...this.tools];
    return arr.length ? arr[arr.length - 1] : null;
  }
  /** v0.16 drop held tool as a controlled-noise decoy (sneak = gentle, quiet) */
  /** v0.61 one item at a time: picking a tool drops the held one here */
  private holdTool(t: string) {
    for (const old of [...this.tools]) if (old !== t) { this.tools.delete(old); this.spawnDroppedTool(old); }
    this.tools.add(t);
  }
  private spawnDroppedTool(tool: string) {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xb9c0c6, roughness: 0.35, metalness: 0.8 }));
    m.castShadow = true; g.add(m);
    g.position.set(this.player.pos.x, 0.12, this.player.pos.z);
    this.scene.add(g);
    this.droppedTools.push({ tool, pos: g.position.clone(), mesh: g });
  }
  private dropHeldTool() {
    if (this.dropCd > 0 || this.hiding.active) return;
    const tool = this.lastHeldTool();
    if (!tool) { this.toast("手里没有工具可丢——丢工具落地声能引她来查"); return; }
    this.dropCd = 1;
    this.tools.delete(tool);
    const dir = this.player.camera.getWorldDirection(this.vCamDir);
    const pos = new THREE.Vector3(
      this.player.pos.x + dir.x * 0.8, 0, this.player.pos.z + dir.z * 0.8);
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffcc66, emissive: 0xaa7711, emissiveIntensity: 0.55, roughness: 0.4, metalness: 0.5 });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.55), mat);
    bar.position.y = 0.06; bar.rotation.y = Math.random() * Math.PI; g.add(bar);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.16), mat);
    head.position.set(0.1, 0.07, 0.24); g.add(head);
    g.position.copy(pos); this.scene.add(g);
    this.droppedTools.push({ tool, pos, mesh: g });
    const quiet = this.player.sneaking;
    this.audio.click(); if (!quiet) this.audio.stinger(0.35);
    this.enemies.forEach((en) => en.hearNoise(pos.clone(), quiet ? 5 : 18, "decoy"));
    this.toast(quiet ? `轻轻放下${TOOL_NAMES[tool]}——几乎没声，走近按 E 捡回`
      : `${TOOL_NAMES[tool]}咣当落地——她会来查这里，快躲开，之后按 E 捡回`);
    if (!quiet && this.settings.subtitles) this.showSubtitle("工具落地的咣当声");
    this.pushHud(true);
  }
  private haveTool(t: string): boolean {
    return this.tools.has(t) || this.stageCrates.some((c) => c.stored.includes(t));
  }
  private lootDrawer(drawer: { pos: THREE.Vector3; loot: string; searched: boolean; mesh: THREE.Mesh; idx?: number }, quiet: boolean) {
    drawer.searched = true;
    if (drawer.idx !== undefined) {
      const im = drawer.mesh as unknown as THREE.InstancedMesh;
      im.setMatrixAt(drawer.idx, new THREE.Matrix4().makeTranslation(drawer.pos.x, 0.3, drawer.pos.z));
      im.instanceMatrix.needsUpdate = true;
    } else drawer.mesh.position.y = 0.3;
    this.audio.creak("wardrobe");
    if (!quiet) this.enemies.forEach((en) => en.hearNoise(this.player.pos, 7));
    const pre = quiet ? "安静搜到：" : "";
    if (drawer.loot === "battery") { this.player.battery = 1; this.toast(`${pre}抽屉里有电池——手电回满`); }
    else if (drawer.loot === "ammo") { const r = Math.random(); if (r < 0.55) { this.weapons.addAmmo(AMMO_PER_BOX); this.toast(`${pre}抽屉里有子弹`); } else if (r < 0.8) { this.weapons.addPool("darts", 1); this.toast(`${pre}抽屉里有麻醉镖`); } else { this.weapons.addPool("shells", 1); this.toast(`${pre}抽屉里有霰弹`); } }
    else { this.player.battery = 1; this.toast(`${pre}抽屉里有电池`); }
    this.pushHud(true);
  }

  /* ---------------- v0.17 benchmark mechanisms (own geometry/names) ---------------- */

  /* ---------------- v0.18 mechanisms (own geometry/names) ---------------- */

  private drawerInReach() {
    for (const d of this.drawers) {
      if (!d.searched && Math.hypot(d.pos.x - this.player.pos.x, d.pos.z - this.player.pos.z) < 1.7) return d;
    }
    return null;
  }

  /** v0.4 second escapes: cellar pipe (crowbar+brass key), shed side door (cutters) */
  private escapeInReach(): { label: string; ok: boolean; need: string } | null {
    const spots: { x: number; z: number; label: string; tools: string[]; need: string }[] = [
      { x: 67, z: 87, label: "金库暗道", tools: [], need: `金库暗道封着——旧书 ${this.books}/8，集齐才能撬开` }, // v0.119
    ];
    for (const sp of spots) {
      const wx = hxToWorld(sp.x + 0.5), wz = hzToWorld(sp.z + 0.5);
      if (Math.hypot(wx - this.player.pos.x, wz - this.player.pos.z) < 1.9) {
        return { label: sp.label, ok: this.books >= 8 && sp.tools.every((t) => this.haveTool(t)), need: sp.need };
      }
    }
    return null;
  }

  private winEscape(how: string) {
    const secs = Math.floor(this.elapsed - this.startedAt);
    const route = how.includes("金库") ? "vault" : how.includes("井口") ? "well" : how.includes("信号") ? "signal" : how.includes("下水道") ? "sewer" : how.includes("修车") ? "car" : how.includes("管道") ? "pipe" : how.includes("棚屋") ? "shed" : "front";
    how += route === "vault" ? "。你掀开金库暗道盖钻下去，身后铁盖重重合上，地窖的尖叫被隔在上面。" : route === "well" ? "。绞盘吱呀着把你降进井底暗道，头顶的月光缩成一个小圆。" : route === "car" ? "。车灯撕开雨幕，老屋在后视镜里越来越小。"
      : route === "sewer" ? "。你钻进管道，污水声在身后远去，蜘蛛的腿敲在石壁上。" : route === "pipe" ? "。你从管道爬进夜里，身后老屋的灯一盏盏熄了。"
      : route === "signal" ? "。信号灯在阁楼窗外一闪一闪，远处传来车声——有人看见了。"
      : route === "shed" ? "。棚屋侧门在身后合上，院子里的风把雨吹斜了。"
      : "。大门在身后关上，门厅的吊灯晃了很久。";
    this.recordRunEnd(true, route);
    try {
      const key = `laowu-best-${this.items.presetIndex + 1}`;
      const prev = Number(localStorage.getItem(key) ?? 0);
      if (!prev || secs < prev) {
        localStorage.setItem(key, String(secs));
        how += `——预设${this.items.presetIndex + 1}新纪录 ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
      }
    } catch { /* private mode */ }
    this.setState("won");
    this.audio.win();
    this.toast(how);
    this.callbacks.onStats({
      seconds: Math.floor(this.elapsed - this.startedAt),
      kills: this.kills,
      enemy: null,
    });
    document.exitPointerLock();
  }

  private bellInReach() { const pts=[[27,5],[45,41],[83,7]] as const; for(let i=0;i<3;i++) if(Math.hypot(hxToWorld(pts[i][0])-this.player.pos.x,hzToWorld(pts[i][1])-this.player.pos.z)<2.2) return i; return -1; } // v0.122
  private fuelCanInReach() { const pts=[[82,20],[45,70],[20,88]] as const; for(let i=0;i<3;i++) if(this.fuelCanMeshes[i]?.visible && Math.hypot(hxToWorld(pts[i][0])-this.player.pos.x,hzToWorld(pts[i][1])-this.player.pos.z)<2) return i; return -1; } // v0.123
  private genInReach() { return Math.hypot(hxToWorld(88) - this.player.pos.x, hzToWorld(88) - this.player.pos.z) < 2.4; } // v0.121
  private tryInteract() {
    // Hidden: E is always "get out".
    if (this.hiding.active) {
      this.beginExitHiding();
      return;
    }
    const camDir = this.player.camera.getWorldDirection(this.vCamDir);
    const fuelI = this.fuelCanInReach();
    if (fuelI >= 0) { this.fuelCanMeshes[fuelI].visible = false; this.fuelCans++; this.audio.pickup(); this.toast(`拿到燃油罐（${this.fuelCans}）——去发电机加油`); this.pushHud(true); return; } // v0.123
    if (this.genOn && this.genInReach() && this.fuelCans > 0) { this.fuelCans--; this.genFuelT += 120; this.audio.click(); this.enemies.forEach((en)=>en.hearNoise(this.player.pos.clone(),18)); this.toast(`加油了——发电机还能转约 ${Math.ceil(this.genFuelT)} 秒`); this.pushHud(true); return; } // v0.123 refuel
    const bellI = this.bellInReach();
    if (bellI >= 0 && this.bellRopeCd[bellI] <= 0) { this.bellRopeCd[bellI]=45; this.audio.stinger(0.8); const pts=[[27,5],[45,41],[83,7]] as const; const bp=this.player.pos.clone(); bp.x=hxToWorld(pts[bellI][0]); bp.z=hzToWorld(pts[bellI][1]); this.enemies.forEach((en)=>en.hearNoise(bp.clone(),80,"bell")); this.toast("钟声荡遍地窖——它们都朝这边来了，快走"); this.pushHud(true); return; }
    if (!this.genOn && this.genInReach()) { // v0.121 crank generator 3x, loud, drains flood + lights east wing
      this.genCranks++; this.audio.click(); this.enemies.forEach((en) => en.hearNoise(this.player.pos.clone(), 26));
      if (this.genCranks >= 3) { this.genOn = true; this.genFuelT = 180; if (this.genLight) this.genLight.intensity = 2.2; this.toast("发电机响了——东翼积水退了，灯亮了"); }
      else this.toast(`摇发电机 ${this.genCranks}/3——声音很大`);
      this.pushHud(true); return;
    }
    // v0.3 story note first (small target), then doors, then items/hiding.
    const esc = this.escapeInReach();
    if (esc) {
      if (esc.ok) { for (const t of ["crowbar", "bolt-cutters"]) if (this.tools.has(t)) this.wearTool(t); this.winEscape("你逃出去了——" + esc.label); }
      else { this.toast(esc.need); this.audio.click(); }
      this.pushHud(true);
      return;
    }
    const drawer = this.drawerInReach();
    if (drawer) {
      // v0.16 quiet search: sneaking = slow silent channel; standing = instant but loud
      if (this.player.sneaking) {
        if (!this.searchChannel) {
          this.searchChannel = { drawer, t: 2.2, total: 2.2 };
          this.toast("安静搜寻中——保持潜行别走远，2 秒无声搜完");
          this.pushHud(true);
        }
      } else {
        this.lootDrawer(drawer, false);
      }
      return;
    }
    const hit = this.items.findInteractable(this.player.camera.position, camDir);
    const door = this.level.doorInReach(this.player.camera.position, camDir);
    if (door && (!hit || hit.type !== "door")) {
      if (door.locked) {
        const hasKey = ["brass-key", "bolt-cutters", "crowbar"].some((k) => this.tools.has(k));
        if (!hasKey) { this.toast("锁着——需要钥匙"); const a = this.doorPan(door.pos); this.audio.doorAt(a.dist, a.pan, "locked"); return; }
        door.locked = false;
        this.audio.pickup();
        this.toast("钥匙开锁了");
      }
      // v0.64 door noise by stance: sneak = near-silent, walk = soft creak
      // she may hear nearby, sprint-close = slam that pulls her. No narration.
      const slam = !door.open && this.player.sprinting;
      const wasOpen = door.open;
      this.level.setDoorOpen(door, !door.open, this.player.sneaking ? 0.7 : slam ? 4.2 : 2.2);
      if (wasOpen && this.player.sprinting) door.jamT = 6; // v0.90 sprint-slammed door jams: she needs longer to force it
      { const a = this.doorPan(door.pos); this.audio.doorAt(a.dist, a.pan, door.open ? "open" : "close"); }
      if (!this.player.sneaking) {
        this.enemies.forEach((en) => en.hearNoise(door.pos.clone(), slam ? 20 : 8));
      }
      this.pushHud(true);
      return;
    }
    if (!hit) return;

    if (hit.type === "hiding") {
      this.enterHiding(hit.index);
    } else if (hit.type === "pickup") {
      const p = this.items.takePickup(hit.index);
      this.audio.pickup();
      if (p.kind === "battery") {
        this.player.battery = 1;
        this.toast("电池换上——手电回满");
      } else if (p.kind === "tool" && p.item === "book") {
        this.books++; this.toast(`旧书 ${this.books}/8`); this.enemies.forEach((en) => en.hearNoise(this.player.pos, this.player.sneaking ? 3 : 9)); // v0.98 sneak pickup quieter
        if (this.books >= 8) this.enemies.forEach((en) => { en.raiseAnger(1); en.hearNoise(this.player.pos, this.player.sneaking ? 18 : 30); }); // v0.95 last book: both converge
      } else if (p.kind === "tool" && p.item === "map") {
        this.hasMap = true; this.toast("拿到地窖地图"); this.toggleMap(true);
      } else if (p.kind === "tool") {
        this.holdTool(p.item);
        this.toast(TOOL_NAMES[p.item]); this.enemies.forEach((en) => en.hearNoise(this.player.pos, this.player.sneaking ? 4 : 12)); // v0.98 sneak key quieter
      } else if (p.kind === "weapon") {
        const id = p.item as WeaponId;
        this.weapons.give(id);
        const slot = WEAPON_SLOTS.indexOf(id) + 1;
        this.toast(`${WEAPONS[id].name} — [${slot}] TO EQUIP, CLICK TO USE`);
      } else {
        this.weapons.addAmmo(AMMO_PER_BOX);
        this.toast(`+${AMMO_PER_BOX} 9MM ROUNDS`);
      }
      this.pushHud(true);
    } else if (hit.type === "door") {
      if (this.books < 8) { this.toast(`出口封着——旧书 ${this.books}/8`); return; }
      if (!this.items.exitUnlocked) {
        const before = this.items.locksLeft.length;
        const msg = this.items.tryUnlock(this.tools);
        if (this.items.locksLeft.length < before) {
          this.activeEnemy?.raiseAnger(1); // v0.7 she hears a lock come off
          // chain=bolt-cutters, bolt=crowbar wear on use
          if (before === 2) this.wearTool("bolt-cutters");
          if (before === 1) this.wearTool("crowbar");
        }
        this.toast(this.mode.id === "timed"
          ? `${msg}（分段 ${Math.floor((this.elapsed - this.startedAt) / 60)}:${String(Math.floor(this.elapsed - this.startedAt) % 60).padStart(2, "0")}）`
          : msg);
        this.audio.click();
        if (this.items.exitUnlocked) {
          this.exitUnlocked = true;
          this.audio.doorOpen();
        }
      } else if (!this.items.exitOpen) {
        this.items.openExit();
        this.audio.doorOpen();
        this.fearSpike = Math.min(1, this.fearSpike + 0.15);
      }
      this.pushHud(true);
    }
  }

  /* ------------------------------ hiding (P5) ------------------------------ */

  private enterHiding(index: number) {
    const spot = this.hiding.spots[index];
    if (!spot || spot.occupied || this.hiding.active) return;

    // Caught entering: anything with fresh eyes on the player KNOWS where
    // they went — it walks over, looks inside, and drags them out.
    for (const e of this.enemies) {
      if (e.dying || e.dead || e.state === "dormant") continue;
      if (e.seenAgo < CAUGHT_WINDOW) e.inspectHidingSpot(spot);
    }

    spot.occupied = true;
    this.hiding.active = spot;
    this.hiding.torchWasOn = this.player.flashlightOn;
    this.player.flashlightOn = false; // hiding in the dark is the point
    this.player.pos.set(spot.def.pos.x, 0, spot.def.pos.z);
    this.player.vel.set(0, 0, 0);
    this.player.sneaking = false;
    this.player.hidden = true;
    this.player.eyeOverride = spot.eyeY;
    this.weapons.setVisible(false);
    this.audio.creak(spot.def.kind);
    // v0.16 repeat-hiding suspicion: reusing the same spot invites a check
    const uses = (this.hideUseCount.get(index) ?? 0) + 1;
    this.hideUseCount.set(index, uses);
    if (uses >= 2) {
      const chance = Math.min(0.75, 0.25 + 0.15 * (uses - 2));
      const e = this.activeEnemy;
      if (e && !e.downed && e.state !== "dormant" && e.state !== "chase" &&
          e.seenAgo >= CAUGHT_WINDOW && e.pos.distanceTo(this.player.pos) < 26 &&
          Math.random() < chance) {
        e.inspectHidingSpot(spot);
        this.toast(`这个藏身处你用过 ${uses} 次了——她想起来了，脚步朝这边来，快换地方！`);
        if (this.settings.subtitles) this.showSubtitle("她朝这个藏身处走来");
      } else {
        this.toast(`这个藏身处你用过 ${uses} 次——她越来越容易想起，换着躲`);
      }
    }
    this.pushHud(true);
  }

  private beginExitHiding() {
    if (!this.hiding.active || this.hiding.exiting) return;
    this.hiding.beginExit(this.player.pos);
    if (this.hiding.exiting) this.audio.creak(this.hiding.active.def.kind);
  }

  /** drive the climb-out lerp; called every frame while playing */
  private updateHidingExit(dt: number) {
    const spot = this.hiding.active;
    if (!spot || !this.hiding.exiting) return;
    this.hiding.exitT -= dt;
    const k = 1 - Math.max(0, this.hiding.exitT) / HIDE_EXIT_TIME;
    const e = k * k * (3 - 2 * k);
    this.player.pos.lerpVectors(this.hiding.exitFrom, this.hiding.exitTo, e);
    this.player.eyeOverride = spot.eyeY + (EYE_HEIGHT - spot.eyeY) * e;
    if (this.hiding.exitT > 0) return;

    // Out: release the spot, pop clear of its collider, face the room.
    spot.occupied = false;
    this.hiding.active = null;
    const f = spot.facing(this.vA);
    this.level.collide(this.player.pos, 0.32);
    this.player.yaw = Math.atan2(-f.x, -f.z);
    this.player.hidden = false;
    this.player.eyeOverride = null;
    if (this.hiding.torchWasOn) this.player.flashlightOn = true;
    this.weapons.setVisible(true);
    this.pushHud(true);
  }

  /** hidden state teardown without moving the player (death) */
  private clearHiding() {
    this.hiding.clear();
    this.player.hidden = false;
    this.player.eyeOverride = null;
  }

  private onEnemyCheckSpot(e: Enemy) {
    const toEntity = this.vA.subVectors(e.pos, this.player.pos);
    const dist = toEntity.length();
    toEntity.normalize();
    const camDir = this.player.camera.getWorldDirection(this.vCamDir);
    const right = this.vB.crossVectors(camDir, UP).normalize();
    this.audio.spotCheck(dist, toEntity.dot(right), this.hiding.active?.def.kind);
    this.fearSpike = Math.min(1, this.fearSpike + 0.35);
    if (this.hiding.active) { this.toast("她在查这里——屏住呼吸！"); this.vibrate([40,30,40]); }
  }

  private onScreech() {
    this.vibrate([70, 40, 70]);
    this.audio.screech(this.activeEnemy?.cfg.slug ?? "old-lady");
    this.fearSpike = 1;
    this.glitch = Math.min(1, this.glitch + 0.8);
    this.player.shake = 1;
  }

  private onEnemyStep(e: Enemy) {
    const toEntity = this.vA.subVectors(e.pos, this.player.pos);
    const dist = toEntity.length();
    toEntity.normalize();
    const camDir = this.player.camera.getWorldDirection(this.vCamDir);
    const right = this.vB.crossVectors(camDir, UP).normalize();
    const sameZone =
      this.level.zoneOfWorld(e.pos.x, e.pos.z) ===
      this.level.zoneOfWorld(this.player.pos.x, this.player.pos.z);
    this.audio.entityStep(dist, toEntity.dot(right), e.cfg.slug, !sameZone);
  }

  private beginDeath(killer: Enemy) {
    if (this.state !== "playing") return;
    if (this.cheats.god) return; // it reaches for you and passes through
    this.killer = killer;
    this.vibrate([220, 80, 220]);
    this.setState("dying");
    this.deathT = 0;
    this.audio.death(killer.cfg.slug);
    this.glitch = 1;
    this.clearHiding(); // dragged out of wherever you were stuffed
    this.player.clearKeys();
    this.weapons.setVisible(false); // death cam shouldn't wear the viewmodel
  }

  /* ------------------------------- loop ------------------------------- */

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);

    const rawDt = this.clock.getDelta();
    const dt = Math.min(0.05, rawDt);
    this.elapsed += dt;
    const t = this.elapsed;
    // v0.10 fps meter + auto dynamic resolution (step, never jump)
    if (rawDt > 0.001 && rawDt < 0.5) {
      this.fpsEma += (1 / rawDt - this.fpsEma) * 0.05;
      this.fpsShown = Math.round(this.fpsEma);
    }
    if (this.quality.id === "auto" && this.state === "playing") {
      this.dynTimer += dt;
      if (this.dynTimer > 0.8) { // v0.70 faster adaptive resolution reaction
        this.dynTimer = 0;
        let next = this.dynPr;
        if (this.fpsEma < 30 && next > 0.75) next = Math.max(0.75, next - 0.25); // v0.70 emergency pixel-ratio drop first
        else if (this.fpsEma < 42 && next > 0.85) next = Math.max(0.85, next - 0.15);
        else if (this.fpsEma < 34 && this.autoLevel < 2) { this.autoLevel++; this.applyAutoLevel(); }
        else if (this.fpsEma > 57 && this.autoLevel > 0) { this.autoLevel--; this.applyAutoLevel(); }
        else if (this.fpsEma > 57 && next < 1.5) next = Math.min(1.5, next + 0.1);
        if (next !== this.dynPr) {
          this.dynPr = next;
          this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, next));
          const w = this.container.clientWidth, h = this.container.clientHeight;
          this.renderer.setSize(w, h, false);
          this.fx.setSize(w, h, this.renderer.getPixelRatio());
        }
      }
    }
    if (this.state === "playing") {
      this.dripT -= dt;
      if (this.dripT <= 0) { this.dripT = 3 + Math.random() * 7; this.audio.drip(Math.random() * 2 - 1, 0.015 + Math.random() * 0.03); }
    }
    if (this.dust && this.dust.visible) {
      this.dust.position.set(this.player.pos.x, 0.2 + Math.sin(t * 0.13) * 0.15, this.player.pos.z);
      this.dust.rotation.y = t * 0.008;
    }
    if (this.state === "playing") this.cullFarShadows(dt);
    if (this.beam) {
      const on = this.player.flashlightOn && !this.hiding.active;
      this.beam.visible = on && this.quality.id !== "smooth" && this.autoLevel < 1;
      if (on) {
        this.beam.position.copy(this.player.camera.position);
        this.player.camera.getWorldDirection(this.vCamDir);
        this.vA.copy(this.player.camera.position).add(this.vCamDir);
        this.beam.lookAt(this.vA);
        (this.beam.material as THREE.MeshBasicMaterial).opacity =
          this.quality.id === "pretty" ? 0.07 : 0.045;
      }
    }

    if (this.state === "playing") {
      // Watchdog: the pointer lock died without an event (browser quirk) —
      // the cursor would drift free over the close button while the game
      // runs. Pause within half a second so it's obvious and recoverable.
      if (!this.touchPrimary && this.hasLockedOnce &&
          document.pointerLockElement !== this.canvas) {
        this.lockLossT += dt;
        if (this.lockLossT > 0.5) {
          this.lockLossT = 0;
          this.pause();
        }
      } else {
        this.lockLossT = 0;
      }

      { const gx0=this.player.pos.x-hxToWorld(0); this.player.speedMult = (!this.genOn && gx0 > 72) ? 0.55 : 1; } // v0.121 wading slows you
      this.player.update(dt, t);
      if (this.genOn && this.floodMesh && this.floodMesh.position.y > -0.4) this.floodMesh.position.y -= dt * 0.08; // v0.121 pump drains
      for (let i=0;i<3;i++) this.bellRopeCd[i]=Math.max(0,this.bellRopeCd[i]-dt); // v0.122
      if (this.alarmLight) { this.alarmLight.position.set(this.player.pos.x, 3, this.player.pos.z); this.alarmLight.intensity = this.books >= 8 ? 1.6 + Math.sin(this.elapsed * 6) * 1.2 : this.books >= 6 ? 0.5 + Math.sin(this.elapsed * 3) * 0.4 : 0; } // v0.124 red alarm pulse final phase
      if (this.genOn) { this.genFuelT-=dt; if (this.genFuelT<=0) { this.genOn=false; this.genCranks=0; if(this.genLight)this.genLight.intensity=0; if(this.floodMesh)this.floodMesh.position.y=0.16; this.toast("发电机没油熄火了——东翼又淹了"); } } // v0.122 fuel
      { const gx=this.player.pos.x-hxToWorld(0), gz=this.player.pos.z-hzToWorld(0); for(const r of ROOMS) if(gx>=r.rect.x0&&gx<=r.rect.x1+1&&gz>=r.rect.z0&&gz<=r.rect.z1+1) this.visitedRooms.add(r.id); const last=this.trail[this.trail.length-1]; if(!last||Math.hypot(gx-last.x,gz-last.z)>2){this.trail.push({x:gx,z:gz}); if(this.trail.length>400)this.trail.shift();} } // v0.99/v0.105
      this.updateHidingExit(dt);

      // v0.2: she activates after the wake-up delay (also each new day).
      if (this.mode.id === "timed" && !this.timedWarned && this.elapsed - this.startedAt > Engine.TIMED_SECONDS - 60) {
        this.timedWarned = true;
        this.toast("只剩 1 分钟——快跑！");
        if (this.settings.subtitles) this.showSubtitle("计时只剩 1 分钟");
        this.vibrate([120, 60, 120]);
      }
      if (this.mode.id === "timed" && this.elapsed - this.startedAt >= Engine.TIMED_SECONDS) {
        this.recordRunEnd(false, "timeout");
        this.setState("dead");
        this.toast("时间到——老屋把你留下了");
        this.callbacks.onStats({ seconds: Engine.TIMED_SECONDS, kills: this.kills, enemy: "timeout" });
        document.exitPointerLock();
      }
      if (this.mode.id !== "practice" && this.wakeDelayT > 0) {
        this.wakeDelayT -= dt;
        if (this.wakeDelayT <= 0) {
          if (!this.activeEnemy && !this.spawning) { this.spawnTier(0); if (this.difficulty.id !== "easy") { this.secondSpawnT = 25; this.thirdSpawnT = this.difficulty.id === "fast" ? 55 : 80; } }
          else if (this.activeEnemy && this.activeEnemy.state === "dormant") {
            this.activeEnemy.activate(this.level.entitySpawnCell);
            this.audio.stinger(0.55);
            this.toast("屋里有动静了——她醒了");
          }
        }
      }

      if (this.secondSpawnT > 0) { this.secondSpawnT -= dt; if (this.secondSpawnT <= 0 && this.enemies.length < 2) this.spawnTier(1); }
      if (this.thirdSpawnT > 0) { this.thirdSpawnT -= dt; if (this.thirdSpawnT <= 0 && this.enemies.length < 3) this.spawnTier(2); }
      const camDir = this.player.camera.getWorldDirection(this.vCamDir);
      for (const e of this.enemies) {
        if (this.cheats.freeze && !e.dying) continue;
        e.update(dt, {
          playerPos: this.player.pos,
          playerHead: this.player.camera.position,
          camDir,
          playerSpeed: this.player.speed,
          playerVel: this.player.vel,
          playerSprinting: this.player.sprinting,
          playerSneaking: this.player.sneaking,
          playerHidden: this.hiding.active !== null || this.inGrass,
          flashlightOn: this.player.flashlightOn,
          time: t,
        });
      }

      // v0.118 pack coordination: a chasing hunter screams your position to the others (cooldown),
      // pack mates converge from other corridors instead of wandering; rear enemy yields so they don't stack.
      this.packAlertCd -= dt; this.exitGuardCd -= dt;
      const chaser = this.enemies.find((e) => e.state === "chase" && !e.downed && !e.dying);
      if (chaser && this.packAlertCd <= 0 && this.enemies.length > 1) {
        this.packAlertCd = 14;
        for (const e of this.enemies) if (e !== chaser && !e.downed) e.hearNoise(this.player.pos.clone(), 60, "pack");
        this.toast("她尖叫报了你的位置——其他东西也过来了");
      }
      for (let i = 0; i < this.enemies.length; i++) for (let j = i + 1; j < this.enemies.length; j++) {
        const a = this.enemies[i], b = this.enemies[j];
        if (a.pos.distanceTo(b.pos) < 2.6 && b.state === "chase") b.hearNoise(this.player.pos.clone().add(new (this.player.pos.constructor as any)(6, 0, 6)), 40, "flank");
      }
      // v0.118 endgame guard: at 6+ books the tall one drifts to guard the exit hall
      if (this.books >= 6 && this.exitGuardCd <= 0 && this.enemies[2] && !this.enemies[2].downed && this.enemies[2].state !== "chase") {
        this.exitGuardCd = 25;
        this.enemies[2].hearNoise(new (this.player.pos.constructor as any)(this.level.exit.doorPos.x, 0, this.level.exit.doorPos.z), 80, "guard");
      }
      this.items.update(dt, t);
      this.level.updateDoors(dt);
      this.updateTrapsCreaksStone(dt);
      this.updateEnemyDoors(dt);
      this.updateBarricadeLights(dt);
      this.weapons.update(dt, t, this.enemies);
      this.promptT -= dt; if (this.promptT <= 0) { this.promptT = 0.066; this.updateInteractionPrompt(camDir); } // v0.92 15Hz, imperceptible
      this.updateAtmosphere(dt);
      this.updateBreath(dt);

      // Walking into the light beyond the open door = escape.
      const doorDx = this.player.pos.x - this.level.exit.doorPos.x;
      const doorDz = this.player.pos.z - this.level.exit.doorPos.z;
      if (this.items.exitOpen && Math.hypot(doorDx, doorDz) < 1.05) {
        this.winEscape("你逃出去了——大门");
      }
    } else if (this.state === "dying") {
      this.updateDeath(dt);
    }

    this.updateFixtures(t, dt);
    this.updateFearAndAudio(dt);
    if (this.subtitleT > 0) {
      this.subtitleT -= dt;
      if (this.subtitleT <= 0) { this.subtitleText = null; this.pushHud(true); }
    }
    if (this.lightningLight) {
      this.lightningT = Math.max(0, this.lightningT - dt);
      const k = this.lightningT > 0
        ? Math.max(0, Math.sin(this.lightningT * 22)) * (this.lightningT / 0.55)
        : 0;
      this.lightningLight.intensity = k * 2.6;
    }
    this.hitFlashT = Math.max(0, this.hitFlashT - dt);
    this.vfx.update(dt); // ticks in every state — effects finish during death cam

    this.fx.update(t, this.fear, this.glitch, this.beat, this.deathT);
    this.fx.render();

    this.hudTimer -= dt;
    if (this.hudTimer <= 0 && (this.state === "playing" || this.state === "dying")) {
      this.hudTimer = this.cheatCfg.espLine ? 0.03 : 0.12;
      this.pushHud();
    }
  };

  private updateDeath(dt: number) {
    this.deathT = Math.min(1, this.deathT + dt * 0.55);
    // Camera wrenched around to face it.
    const head = this.killer ? this.killer.headWorldPos : this.vB.set(0, 1.5, 0);
    const cam = this.player.camera;
    const target = this.vA.subVectors(head, cam.position);
    const yaw = Math.atan2(-target.x, -target.z);
    const pitch = Math.atan2(target.y, Math.hypot(target.x, target.z));
    const k = Math.min(1, dt * 7);
    cam.rotation.y += (yaw - cam.rotation.y) * k;
    cam.rotation.x += (pitch - cam.rotation.x) * k;
    cam.position.y += (1.1 - cam.position.y) * dt * 0.7; // dragged down
    this.player.shake = 0.7;

    if (this.deathT >= 1) {
      if (this.day < this.maxLives()) { // v0.91 lives: easy 4 / normal 3 / fast 2
        this.nextDay(); // v0.2 five-day system
        return;
      }
      this.catches++;
      this.recordRunEnd(false, "caught");
      this.setState("dead");
      this.callbacks.onStats({
        seconds: Math.floor(this.elapsed - this.startedAt),
        kills: this.kills,
        enemy: this.killer?.cfg.slug ?? "old-lady",
      });
      document.exitPointerLock();
    }
  }

  private updateInteractionPrompt(camDir: THREE.Vector3) {
    // v0.5 fix: prompt only. v0.4 executed portals/drawers/escapes on
    // walk-near (instant stair teleport, auto-loot, locked-door toast
    // spam every frame); execution belongs to tryInteract().
    let prompt: string | null;
    if (this.hiding.active) {
      prompt = this.hiding.exiting ? null : "出来";
    } else {
      const hit = this.items.findInteractable(this.player.camera.position, camDir);
      const door = this.level.doorInReach(this.player.camera.position, camDir);
      const escP = this.escapeInReach();
      const fuelP=this.fuelCanInReach(); if (fuelP>=0) prompt = "拿燃油罐";
      else if (this.genOn && this.genInReach() && this.fuelCans>0) prompt = `给发电机加油（剩${this.fuelCans}罐）`;
      else { const bellP=this.bellInReach(); if (bellP>=0) prompt = this.bellRopeCd[bellP]>0 ? `钟绳（${Math.ceil(this.bellRopeCd[bellP])}秒）` : "拉钟绳引开它们";
      else if (!this.genOn && this.genInReach()) prompt = `摇发电机 ${this.genCranks}/3`;
      else if (escP) prompt = escP.ok ? escP.label : escP.need;
      else if (this.drawerInReach()) prompt = this.player.sneaking ? "安静搜抽屉（慢但无声）" : "搜抽屉（有声·潜行可安静搜）";
      else if (door && (!hit || hit.type !== "door")) prompt = door.locked ? "锁着的门" : door.open ? "关门" : "开门";
      else prompt = hit ? hit.label : null; }
    }
    if (prompt !== this.lastPrompt) {
      this.lastPrompt = prompt;
      this.pushHud(true);
    }
  }

  /* --------------------- v0.5 atmosphere events --------------------- */

  private updateAtmosphere(dt: number) {
    this.blackoutT = Math.max(0, this.blackoutT - dt);
    // Radio switching itself on somewhere near — she goes to check it.
    this.nextRadioEvent -= dt;
    if (this.nextRadioEvent <= 0) {
      this.nextRadioEvent = 70 + Math.random() * 80;
      if (this.activeEnemy && this.activeEnemy.state !== "chase") {
        const ang = Math.random() * Math.PI * 2;
        const d = 9 + Math.random() * 6;
        const pos = new THREE.Vector3(
          this.player.pos.x + Math.cos(ang) * d, 0,
          this.player.pos.z + Math.sin(ang) * d,
        );
        const camDir = this.player.camera.getWorldDirection(this.vCamDir);
        const right = this.vB.crossVectors(camDir, UP).normalize();
        const toRadio = this.vA.subVectors(pos, this.player.pos).normalize();
        this.audio.radioBurst(toRadio.dot(right));
        this.activeEnemy.hearNoise(pos, 26, "decoy");
      }
    }
  }

  /**
   * Breath-hold while hidden: sneak toggle = hold breath. Holding drains
   * the meter; empty = gasp (loud). Not holding while she is close lets
   * breathing give you away.
   */
  private updateBreath(dt: number) {
    this.gaspCd = Math.max(0, this.gaspCd - dt);
    const holding = !!this.hiding.active && this.player.sneaking;
    if (holding) {
      this.breath = Math.max(0, this.breath - dt / 6);
      if (this.breath <= 0 && this.gaspCd <= 0) {
        this.gaspCd = 4;
        this.player.sneaking = false;
        this.breath = 0.35;
        this.audio.gasp();
        this.fearSpike = Math.min(1, this.fearSpike + 0.3);
        this.enemies.forEach((en) => en.hearNoise(this.player.pos.clone(), 13));
        this.pushHud(true);
      }
    } else {
      this.breath = Math.min(1, this.breath + dt / 3);
      // audible breathing when she is very close and you are not holding
      const e = this.activeEnemy;
      if (this.hiding.active && e && !e.downed && e.state !== "dormant" &&
          e.pos.distanceTo(this.player.pos) < 4.5 && Math.random() < dt * 0.25) {
        e.hearNoise(this.player.pos.clone(), 6);
      }
    }
  }

  /* --------------------------- light orchestra --------------------------- */

  private updateFixtures(t: number, dt: number) {
    const fixtures = this.level.fixtures;
    const playerPos = this.player.pos;
    const hunter = this.activeEnemy && !this.activeEnemy.dying ? this.activeEnemy : null;

    // Random ambient events. Two flavors:
    //  - choke: a nearby light strangles for a few seconds (scare)
    //  - flare: a DEAD light down some corridor sputters alive, then dies
    //    again (lure — something to walk toward)
    this.nextAmbientEvent -= dt;
    // v0.116 apparition: brief figure ahead in corridor, gone when approached
    if (this.apparitionT > 0) { this.apparitionT -= dt; if (this.apparitionT <= 0 && this.apparition) this.apparition.visible = false; }
    this.nextApparition -= dt;
    if (this.nextApparition <= 0 && this.state === "playing" && this.activeEnemy?.state !== "chase" && this.apparition) {
      this.nextApparition = 45 + Math.random() * 35;
      const fx = -Math.sin(this.player.yaw), fz = -Math.cos(this.player.yaw);
      this.apparition.position.set(this.player.pos.x + fx * 9, 0, this.player.pos.z + fz * 9);
      this.apparition.lookAt(this.player.pos.x, 0, this.player.pos.z);
      this.apparition.visible = true; this.apparitionT = 0.8;
      this.audio.stinger(0.4); this.fearSpike = Math.min(1, this.fearSpike + 0.35); this.vibrate(40);
    }
    if (this.nextAmbientEvent <= 0 && this.state === "playing") {
      this.nextAmbientEvent = randRange(Math.random, 16, 38);
      if (this.activeEnemy?.state !== "chase") {
        const wantFlare = Math.random() < 0.45;
        const dead = wantFlare
          ? fixtures.filter((f) => {
              if (f.state !== "off") return false;
              const d = f.pos.distanceToSquared(playerPos);
              return d > 100 && d < 484; // 10-22m: visible, not adjacent
            })
          : [];
        if (dead.length > 0) {
          const f = dead[Math.floor(Math.random() * dead.length)];
          this.fixtureFlare.set(f.index, 4.5 + Math.random() * 3);
          this.audio.buzz();
        } else if (Math.random() < 0.22 && this.blackoutT <= 0) {
          // v0.5 blackout: whole house goes dark for a few seconds
          this.blackoutT = 5 + Math.random() * 4;
          this.audio.blackoutSound();
          this.fearSpike = Math.min(1, this.fearSpike + 0.25);
          this.vibrate(50);
        } else {
          const near = fixtures.filter(
            (f) => f.state === "on" && f.pos.distanceToSquared(playerPos) < 169,
          );
          if (near.length > 0) {
            const f = near[Math.floor(Math.random() * near.length)];
            this.fixtureBurst.set(f.index, 2.5 + Math.random() * 2);
            this.audio.zap();
            this.fearSpike = Math.min(1, this.fearSpike + 0.12);
          }
        }
      }
    }

    const candidates: { f: (typeof fixtures)[number]; d: number; mult: number }[] = [];
    this.nearestLitSq = Infinity;

    for (const f of fixtures) {
      const dSq = f.pos.distanceToSquared(playerPos);
      if (f.state !== "off" && dSq < this.nearestLitSq) this.nearestLitSq = dSq;
      if (dSq > 676) continue; // beyond fog (26m) — irrelevant this frame

      let mult: number;
      switch (f.state) {
        case "off":
          mult = 0.006;
          break;
        case "flicker": {
          const n = Math.sin(t * 13 + f.phase * 7) + Math.sin(t * 31 + f.phase);
          mult = n > 0.4 ? 1 : n > -0.6 ? 0.45 : 0.05;
          break;
        }
        default:
          mult = 0.97 + Math.sin(t * 40 + f.phase) * 0.03;
      }

      // Flare events: a dead panel arcs back to life, stuttering.
      const flare = this.fixtureFlare.get(f.index);
      if (flare !== undefined) {
        if (flare <= 0) this.fixtureFlare.delete(f.index);
        else {
          this.fixtureFlare.set(f.index, flare - dt);
          // bangs on like a real tube, stutters, then sputters out
          const n = Math.sin(t * 19 + f.phase) + Math.sin(t * 47 + f.phase * 3);
          const dieOff = Math.min(1, flare * 1.2);
          mult = Math.max(mult, (n > -0.3 ? 0.9 : 0.12) * dieOff);
        }
      }

      if (this.sabotagedLights.has(f.index)) mult *= 0.02; // v0.7 she turned it off
      // v0.5 blackout overrides everything lit
      if (this.blackoutT > 0) mult *= 0.03;

      // Burst events override.
      const burst = this.fixtureBurst.get(f.index);
      if (burst !== undefined) {
        if (burst <= 0) this.fixtureBurst.delete(f.index);
        else {
          this.fixtureBurst.set(f.index, burst - dt);
          mult *= Math.random() < 0.45 ? 0.08 : 0.7;
        }
      }

      // The hunter smothers light around it.
      if (hunter) {
        const dEntSq = f.pos.distanceToSquared(hunter.pos);
        if (dEntSq < 64) {
          const aura = 1 - Math.sqrt(dEntSq) / 8;
          f.aura += (aura - f.aura) * Math.min(1, dt * 6);
        } else {
          f.aura += (0 - f.aura) * Math.min(1, dt * 3);
        }
        if (f.aura > 0.01) {
          const strangle = Math.random() < f.aura * 0.7 ? 0.06 : 1 - f.aura * 0.75;
          mult *= strangle;
        }
      }

      // Update instanced panel color only when it changed noticeably.
      if (Math.abs(mult - this.fixtureMult[f.index]) > 0.025) {
        this.fixtureMult[f.index] = mult;
        this.level.setFixtureColor(
          f.index,
          f.base[0] * mult,
          f.base[1] * mult,
          f.base[2] * mult,
        );
      }

      if (mult > 0.04 && (f.state !== "off" || this.fixtureFlare.has(f.index)))
        candidates.push({ f, d: dSq, mult });
    }

    // v0.72 assign point lights at ~30Hz (flicker mult still per-frame above)
    this.lightAssignT -= dt;
    if (this.lightAssignT > 0) return;
    this.lightAssignT = 1 / 30;
    candidates.sort((a, b) => a.d - b.d);
    for (let i = 0; i < POOL_SIZE; i++) {
      const light = this.lightPool[i];
      const c = i < this.effLights() ? candidates[i] : undefined; // v0.61 auto degrade
      if (c) {
        light.position.set(c.f.pos.x, c.f.pos.y - 0.18, c.f.pos.z);
        light.intensity = 5.2 * c.mult * (this.powerOn ? 1.55 : 1); // v0.17 fuse restores power // v0.8 one weak light per room // tungsten lamps — dimmer than fluorescents
        // light color tracks the panel so anomaly zones wash the room
        light.color.setRGB(c.f.base[0] * 0.53, c.f.base[1] * 0.53, c.f.base[2] * 0.54);
      } else {
        light.intensity = 0;
      }
    }

    // Enemy interference with the flashlight.
    if (this.enemies.length) {
      const d = Math.min(...this.enemies.map((en) => en.pos.distanceTo(playerPos)));
      this.player.flashlightInterference = d < 9 ? (1 - d / 9) * 0.85 : 0;
    } else {
      this.player.flashlightInterference = 0;
    }
  }

  /* ----------------------------- fear/audio ----------------------------- */

  private get beat(): number {
    return Math.pow(Math.max(0, Math.sin(this.beatPhase)), 6);
  }

  private updateFearAndAudio(dt: number) {
    const playerPos = this.player.pos;

    // Darkness factor — nearest live light, computed in the fixture pass.
    const nearestLit = Math.sqrt(this.nearestLitSq);
    let dark = Math.min(1, Math.max(0, (nearestLit - 5) / 13));
    if (this.player.flashlightOn) dark = Math.min(dark, 0.55);

    // Enemy factor.
    const hunter = this.activeEnemy && !this.activeEnemy.dying ? this.activeEnemy : null;
    const eDist = hunter ? hunter.pos.distanceTo(playerPos) : Infinity;
    let entityFear = 0;
    if (hunter) {
      switch (hunter.state) {
        case "roam": entityFear = Math.max(0, 1 - eDist / 40) * 0.3; break;
        case "stalk": entityFear = 0.4 + Math.max(0, 1 - eDist / 30) * 0.3; break;
        case "search": entityFear = 0.45; break;
        case "chase": entityFear = 0.95; break;
      }
    }
    if (eDist < 8) entityFear = Math.max(entityFear, 0.8);

    this.fearSpike = Math.max(0, this.fearSpike - dt * (this.player.sneaking ? 0.45 : 0.25)); // v0.110 crouching calms fear faster
    // v0.106 research: staring at her face drains stamina; look away to recover
    if (hunter && eDist < 18) { const cd=this.player.camera.getWorldDirection(this.vCamDir); const tx=hunter.pos.x-playerPos.x, tz=hunter.pos.z-playerPos.z; const tl=Math.hypot(tx,tz)||1; const facing=(cd.x*tx+cd.z*tz)/tl; if (facing > 0.9) { this.player.stamina=Math.max(0,this.player.stamina-dt*0.12); this.fearSpike=Math.min(1,this.fearSpike+dt*0.35); } else if (facing < 0) { this.fearSpike=Math.max(0,this.fearSpike-dt*0.5); } } // v0.109 research: turning away calms fear faster
    if (this.player.exhausted && Math.random() < dt * 0.5) this.enemies.forEach((en) => en.hearNoise(this.player.pos, 7)); // v0.108 exhausted panting gives you away
    // Hidden: the heart never quite settles while you're stuffed in a box.
    const target = Math.min(1, dark * 0.35 + entityFear + this.fearSpike * 0.5 +
      (this.hiding.active ? (this.player.flashlightOn ? 0.25 : 0.1) : 0));
    const rate = target > this.fear ? 1.6 : 0.13;
    this.fear += (target - this.fear) * Math.min(1, dt * rate);

    this.glitch = Math.max(0, this.glitch - dt * 2.2);
    if (eDist < 10) this.glitch = Math.max(this.glitch, (1 - eDist / 10) * 0.25);

    this.beatPhase += dt * Math.PI * 2 * (0.95 + this.fear * 1.25);

    if (this.audio.ready) {
      const camDir = this.player.camera.getWorldDirection(this.vCamDir);
      const toEntity = hunter
        ? this.vA.subVectors(hunter.pos, playerPos).normalize()
        : this.vA.set(0, 0, 0);
      const right = this.vB.crossVectors(camDir, UP).normalize();
      const zone = this.level.zoneOfWorld(playerPos.x, playerPos.z);
      this.audio.setParams({
        fear: this.fear,
        entityDist: eDist,
        entityPan: isFinite(eDist) ? toEntity.dot(right) : 0,
        chasing: hunter?.state === "chase",
        alertLevel: !hunter ? 0
          : hunter.state === "chase" || hunter.anger >= 3 ? 2
          : hunter.state === "stalk" || hunter.state === "search" || hunter.anger >= 1 ? 1 : 0,
        zone,
        sameZone: hunter
          ? this.level.zoneOfWorld(hunter.pos.x, hunter.pos.z) === zone
          : true,
        hidden: !!this.hiding.active,
        breathHold: !!this.hiding.active && this.player.sneaking,
      });
      this.audio.update(dt);
    }
  }

  /* ------------------------------- HUD ------------------------------- */

  /** v0.74 in-game plane map item: own layout drawn from ROOMS rects */
  /** v0.75 touch map button + KeyM */
  toggleMap(forceOpen = false) {
    if (!this.hasMap && !forceOpen) { this.toast("还没有地图"); return; }
    if (this.mapEl && !forceOpen) { this.mapEl.remove(); this.mapEl = null; return; }
    if (this.mapEl) this.mapEl.remove();
    const el = document.createElement("div");
    el.style.cssText = "position:fixed;inset:4% 6%;z-index:60;background:rgba(18,14,8,.96);border:2px solid #8a6f3a;border-radius:12px;padding:10px;color:#e8d9b0;font:14px sans-serif";
    el.innerHTML = "<b>地窖平面图</b>（点任意处关闭）<br>";
    const cv = document.createElement("canvas"); cv.width = 720; cv.height = 780; const MS=7.6; // v0.120 fit east wing cv.style.cssText = "width:100%;height:calc(100% - 24px)";
    const g = cv.getContext("2d")!;
    for (const r of ROOMS) {
      g.fillStyle = !this.visitedRooms.has(r.id) ? "#171410" : r.id === "exit-hall" ? "#5a3a1a" : r.id === "entry" ? "#2a4a2a" : LOCKED_ROOMS.includes(r.id) ? "#5a1f1f" : "#4a4232"; // v0.99 visited brighter
      g.fillRect(r.rect.x0 * MS, r.rect.z0 * MS, (r.rect.x1 - r.rect.x0 + 1) * MS, (r.rect.z1 - r.rect.z0 + 1) * MS);
      g.strokeStyle = "#c9b078"; g.strokeRect(r.rect.x0 * MS, r.rect.z0 * MS, (r.rect.x1 - r.rect.x0 + 1) * MS, (r.rect.z1 - r.rect.z0 + 1) * MS);
      g.fillStyle = this.visitedRooms.has(r.id) ? "#e8d9b0" : "#6a604c"; g.font = "11px sans-serif"; g.fillText(r.name, r.rect.x0 * MS + 3, r.rect.z0 * MS + 14);
      if (LOCKED_ROOMS.includes(r.id)) { g.fillStyle = "#ff8888"; g.fillText("锁", r.rect.x0 * MS + 3, r.rect.z0 * MS + 28); }
      if (r.id === "exit-hall") { g.fillStyle = "#ffd977"; g.font = "bold 13px sans-serif"; g.fillText("EXIT", r.rect.x0 * MS + 3, r.rect.z0 * MS + 30); }
    }
    g.fillStyle="#ffd977"; g.font="bold 11px sans-serif"; g.fillText("暗道", 66*MS, 89*MS); // v0.119
    g.fillStyle="#ffcc66"; for (const [bx,bz] of [[27,5],[45,41],[83,7]] as const) g.fillText("钟", bx*MS, bz*MS); // v0.124 bell markers
    g.fillStyle="#88ff88"; g.fillText("发电机", 84*MS, 89*MS);
    g.fillStyle="#ff9966"; [[82,20],[45,70],[20,88]].forEach(([fx,fz],i)=>{ if(this.fuelCanMeshes[i]?.visible) g.fillText("油", fx*MS, fz*MS); }); // v0.124 fuel markers
    g.strokeStyle="rgba(255,217,119,.75)"; g.lineWidth=2; g.beginPath(); this.trail.forEach((t,i)=>{const x=t.x*MS,z=t.z*MS; if(i===0)g.moveTo(x,z); else g.lineTo(x,z);}); g.stroke(); // v0.105 trail
    const px = (this.player.pos.x - hxToWorld(0)) * MS, pz = (this.player.pos.z - hzToWorld(0)) * MS;
    g.fillStyle = "#ff4444"; g.beginPath(); g.arc(px, pz, 6, 0, 7); g.fill();
    const fx = Math.sin(this.player.yaw), fz = Math.cos(this.player.yaw);
    g.strokeStyle = "#ff4444"; g.lineWidth = 3; g.beginPath(); g.moveTo(px, pz); g.lineTo(px - fx * 16, pz - fz * 16); g.stroke();
    el.appendChild(cv);
    el.onclick = () => { el.remove(); this.mapEl = null; };
    document.body.appendChild(el); this.mapEl = el;
  }
  private pushHud(force = false) {
    void force;
    const active: string[] = [];
    if (this.cheats.god) active.push("GOD");
    if (this.cheats.noclip) active.push("NOCLIP");
    if (this.cheats.fullbright) active.push("BRIGHT");
    if (this.cheats.freeze) active.push("FROZEN");
    const hunter = this.activeEnemy;
    const w = this.weapons.current ? WEAPONS[this.weapons.current] : null;
    // The objective line walks the player through the run: arm yourself,
    // survive the chain, then run for the door. GameShell re-banners it
    // whenever the phase (text before the dash) changes.
    const objective = this.exitUnlocked ? "门开了，快跑" : `旧书 ${this.books}/8 · 出口锁 ${3-this.items.locksLeft.length}/3`;
    const heldTools = [...this.tools].map((t) => TOOL_NAMES[t]).join("、");
    this.callbacks.onHud({
      kills: this.kills,
      day: this.day,
      preset: this.items.presetIndex + 1,
      locks: heldTools,
      downedLeft: hunter ? Math.ceil(hunter.downedT) : 0,
      stamina: this.player.stamina,
      prompt: this.lastPrompt ? this.lastPrompt.split("——")[0].split("（")[0] : null,
      objective,
      enemy: hunter ? hunter.cfg.displayName : null,
      flashlight: this.player.flashlightOn,
      sneaking: this.player.sneaking,
      cheats: active.length > 0 ? active.join(" · ") : null,
      weapon: w ? { name: w.name, ammo: w.kind === "gun" ? this.weapons.ammoFor(this.weapons.current) : null } : null,
      slots: this.weapons.owned.size > 0
        ? WEAPON_SLOTS.filter((id) => this.weapons.owned.has(id))
            .map((id) => `[${WEAPON_SLOTS.indexOf(id) + 1}] ${WEAPONS[id].name}`)
            .join("  ")
        : null,
      hitFlash: this.hitFlashT > 0,
      hidden: this.hiding.active ? this.hiding.active.def.kind : null,
      battery: this.player.battery,
      difficulty: this.difficulty.name,
      notes: `${this.notesFound}/${this.notes.length}`,
      trappedLeft: Math.ceil(this.player.trappedT),
      esp: this.espScreenPos(),
      esp2: this.esp2ScreenPos(),
      floor: `${ZONE_NAMES[this.level.zoneOfWorld(this.player.pos.x, this.player.pos.z)] ?? "地面层"}·${this.level.roomNameAtWorld(this.player.pos.x, this.player.pos.z)}${this.player.elevated ? "·夹层" : ""}·朝${this.facingLabel()}`, // v0.61 compass
      subtitle: this.settings.subtitles ? this.subtitleText : null,
      breath: this.breath,
      breathHold: !!this.hiding.active && this.player.sneaking,
      pack: "", // v0.61 HUD subtraction: no status soup
      timer: (() => {
        const used = Math.max(0, Math.floor(this.elapsed - this.startedAt));
        const t = this.mode.id === "timed" ? Math.max(0, Engine.TIMED_SECONDS - used) : used;
        return `${this.mode.id === "timed" ? "剩" : ""}${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
      })(),
      safePad: this.safePadOpen ? this.safeEntry.padEnd(3, "·") : null,
      mood: this.mode.id === "practice" ? "练习·她不在家" : hunter ? hunter.mood : "屋里安静",
      mode: this.mode.name,
      fps: this.fpsShown,
      hasMap: this.hasMap,
      quality: `${this.quality.name}${this.autoLevel === 1 ? "·省电" : this.autoLevel >= 2 ? "·极省" : ""}·${this.renderer.info.render.calls}绘制`, // v0.61
    });
  }

  /* ---------------- v0.9 stats + achievements (local) ---------------- */
  private loadStats(): Record<string, number> {
    try { return JSON.parse(localStorage.getItem("laowu-stats") ?? "{}") as Record<string, number>; }
    catch { return {}; }
  }
  private saveStats(st: Record<string, number>) {
    try { localStorage.setItem("laowu-stats", JSON.stringify(st)); } catch { /* private */ }
  }
  private recordRunStart() {
    if (this.runRecorded) return;
    this.runRecorded = true;
    const st = this.loadStats();
    st.runs = (st.runs ?? 0) + 1;
    this.saveStats(st);
  }
  private recordRunEnd(escaped: boolean, route: string) {
    const st = this.loadStats();
    const secs = Math.floor(this.elapsed - this.startedAt);
    if (escaped) {
      st.escapes = (st.escapes ?? 0) + 1;
      st[`route-${route}`] = (st[`route-${route}`] ?? 0) + 1;
      if (!st.fastest || secs < st.fastest) st.fastest = secs;
      if (this.mode.id === "daily") {
        try {
          const now = new Date();
          const key = `laowu-daily-${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
          const prev = Number(localStorage.getItem(key) ?? 0);
          if (!prev || secs < prev) localStorage.setItem(key, String(secs));
        } catch { /* private */ }
      }
    } else {
      st.failures = (st.failures ?? 0) + 1;
    }
    st.catches = (st.catches ?? 0) + this.catches;
    this.saveStats(st);
  }

  /* ----------------------------- teardown ----------------------------- */

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    if (this.pendingLock !== null) clearTimeout(this.pendingLock);
    this.detachInput?.();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.audio.dispose();
    this.fx.dispose();
    this.vfx.dispose(this.scene);
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          for (const key of Object.keys(m)) {
            const v = (m as unknown as Record<string, unknown>)[key];
            if (v instanceof THREE.Texture) v.dispose();
          }
          m.dispose();
        }
      }
    });
    this.renderer.dispose();
  }
}
