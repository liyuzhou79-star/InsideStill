import * as THREE from "three";
import { Level } from "./level";
import { hxToWorld, hzToWorld } from "./house";
import { loadGLTF } from "./gltf";

/* -------------------------------------------------------------------------
 * Furniture GLTF swap-in (P5): the plan's placeholder boxes are replaced by
 * real models, keyed by the stable furniture ids. Colliders are untouched —
 * the AABBs from the plan still drive collide()/solidAtWorld, only the
 * placeholder mesh is hidden. Placement fits the model into the def's AABB
 * (uniform scale, aspect preserved) and yaws it to face the room.
 * ------------------------------------------------------------------------- */

interface FurnSpec {
  slug: string;
  /** yaw of the placed model, rad — 0 faces the model's authored front to +Z */
  yaw: number;
  /** contain = fit the whole bbox in the AABB; footprint = fit XZ only */
  fit: "contain" | "footprint";
}

const PI = Math.PI;

/** slugs prewarmed by the engine so the swap resolves without a hitch */
export const FURNITURE_SLUGS = [
  "wardrobe",
  "bed",
  "sofa",
  "table",
  "chair",
  "bookshelf",
  "fridge",
  "kitchen-counter",
  "bathtub",
  "toilet",
  "bathroom-sink",
  "crib",
  "ammo-box",
];

const SPECS: Record<string, FurnSpec> = {
  // --- the 8 hiding spots (wardrobes face their HIDING_SPOTS yaw)
  "bed1-wardrobe": { slug: "wardrobe", yaw: -PI / 2, fit: "contain" },
  "storage-wardrobe": { slug: "wardrobe", yaw: -PI / 2, fit: "contain" },
  "bed2-wardrobe": { slug: "wardrobe", yaw: PI / 2, fit: "contain" },
  "bed3-wardrobe-a": { slug: "wardrobe", yaw: PI / 2, fit: "contain" },
  "bed3-wardrobe-b": { slug: "wardrobe", yaw: -PI / 2, fit: "contain" },
  "bed1-bed": { slug: "bed", yaw: 0, fit: "footprint" },
  "bed2-bed": { slug: "bed", yaw: 0, fit: "footprint" },
  "bed3-bed": { slug: "bed", yaw: 0, fit: "footprint" },
  // --- other placeholders with a downloaded model on disk
  sofa: { slug: "sofa", yaw: PI, fit: "footprint" },
  loveseat: { slug: "sofa", yaw: -PI / 2, fit: "footprint" },
  "dining-table": { slug: "table", yaw: 0, fit: "footprint" },
  "dining-chair-1": { slug: "chair", yaw: 0, fit: "footprint" },
  "dining-chair-2": { slug: "chair", yaw: 0, fit: "footprint" },
  "dining-chair-3": { slug: "chair", yaw: PI, fit: "footprint" },
  "dining-chair-4": { slug: "chair", yaw: PI, fit: "footprint" },
  "office-chair": { slug: "chair", yaw: PI, fit: "footprint" },
  "study-bookshelf-a": { slug: "bookshelf", yaw: PI / 2, fit: "contain" },
  "study-bookshelf-b": { slug: "bookshelf", yaw: -PI / 2, fit: "contain" },
  "living-bookshelf": { slug: "bookshelf", yaw: -PI / 2, fit: "contain" },
  fridge: { slug: "fridge", yaw: -PI / 2, fit: "contain" },
};

/**
 * Fire-and-forget: each mapped placeholder swaps for its model as the GLB
 * lands (the cache is prewarmed, so these resolve within a frame or two).
 */
export function loadFurnitureModels(level: Level) {
  for (const inst of level.furniture) {
    // v0.62: generic keyword swap so every reference furniture kind uses a
    // clean CC-BY model (wardrobe/bed/table/chair/bookshelf/fridge/sofa),
    // not a placeholder box. Yaw faces the room from its wall.
    let spec = SPECS[inst.def.id];
    if (!spec) {
      const id = inst.def.id;
      // v0.66: Kenney Furniture Kit CC0 bathtub/toilet/sink + Mint CC0
      // crib swap in; kinds without a clean model (mannequin/car body)
      // stay boxes and are reported, not invented.
      // v0.129: fridge/counter/sofa/ammo ids (corridor landmarks + room
      // types) map to their existing clean models too — no placeholder boxes.
      const slug = id.includes("fridge") ? "fridge"
        : id.includes("counter") ? "kitchen-counter"
        : id.includes("sofa") ? "sofa"
        : id.includes("ammo") ? "ammo-box"
        : id.includes("tub") ? "bathtub"
        : id.includes("toilet") ? "toilet"
        : id.includes("sink") ? "bathroom-sink"
        : id.includes("crib") ? "crib"
        : id.includes("wardrobe") || id.includes("rack") ? "wardrobe"
        : id.includes("bookshelf") || id.includes("shelf") || id.includes("cabinet") ? "bookshelf"
        : id.includes("armchair") ? "sofa"
        : id.includes("chair") || id.includes("bench") ? "chair"
        : id.includes("table") || id.includes("desk") || id.includes("dresser") || id.includes("sideboard") || id.includes("console") || id.includes("nightstand") || id.includes("tv-stand") || id.includes("chest") || id.includes("crates") || id.includes("boxes") ? "table"
        : id.includes("bed") && !id.includes("bedroom") && !id.includes("crib") ? "bed"
        : id === "kitchen-counter" ? "kitchen-counter"
        : null;
      if (slug) {
        const def0 = inst.def;
        const yaw = def0.w >= def0.d ? 0 : Math.PI / 2;
        spec = { slug, yaw, fit: slug === "wardrobe" || slug === "bookshelf" ? "contain" : "footprint" };
      }
    }
    if (!spec) continue;
    const def = inst.def;
    void loadGLTF(`./assets/models/${spec.slug}/scene.glb`)
      .then((gltf) => {
        const root = gltf.scene.clone(true);
        const box = new THREE.Box3().setFromObject(root);
        const dim = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        // AABB dims in the model's rotated frame (90° yaw swaps footprint)
        const swap = Math.abs(Math.sin(spec.yaw)) > 0.5;
        const aw = swap ? def.d : def.w;
        const ad = swap ? def.w : def.d;
        const s =
          spec.fit === "contain"
            ? Math.min(aw / dim.x, def.h / dim.y, ad / dim.z)
            : Math.min(aw / dim.x, ad / dim.z);
        root.scale.setScalar(s);
        root.position.set(-center.x * s, -box.min.y * s, -center.z * s);
        const g = new THREE.Group();
        g.add(root);
        g.rotation.y = spec.yaw;
        g.position.set(hxToWorld(def.x + def.w / 2), 0, hzToWorld(def.z + def.d / 2));
        g.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = def.h > 1.2; // v0.65 small furniture out of shadow pass
            o.receiveShadow = true;
          }
        });
        // v0.66 FPS: furniture never moves — freeze matrices
        g.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
        level.group.add(g);
        inst.mesh.visible = false; // collider AABB stays — visual only
      })
      .catch((err) => console.error(`failed to load furniture ${spec.slug}:`, err));
  }
}
