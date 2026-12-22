using UnityEngine;
using UnityEngine.UI;

namespace LaowuTrial
{
    // v2.12: crosshair (white dot + forgiving ring on interactables)
    // and sparse corridor hanging-lamp flicker/sway.
    public partial class Game
    {
        GameObject crossDot, crossRing;
        float crossRingK;
        Light[] hangLights;
        float[] hangBase;
        Vector3[] hangPos;

        static Sprite CircleSprite(bool ring)
        {
            int s = 128;
            var tex = new Texture2D(s, s, TextureFormat.RGBA32, false);
            var px = new Color32[s * s];
            for (int y = 0; y < s; y++)
                for (int x = 0; x < s; x++)
                {
                    float d = Vector2.Distance(new Vector2(x, y),
                        new Vector2(s / 2f, s / 2f)) / (s / 2f);
                    float a = ring
                        ? Mathf.Clamp01(1f - Mathf.Abs(d - 0.86f) / 0.10f)
                        : Mathf.Clamp01(1f - (d - 0.82f) / 0.18f);
                    px[y * s + x] = new Color32(255, 255, 255,
                        (byte)(a * 255f));
                }
            tex.SetPixels32(px); tex.Apply();
            return Sprite.Create(tex, new Rect(0, 0, s, s),
                new Vector2(0.5f, 0.5f));
        }

        void BuildCrosshair(Transform root)
        {
            crossRing = new GameObject("CrossRing",
                typeof(RectTransform), typeof(Image));
            crossRing.transform.SetParent(root, false);
            var ri = crossRing.GetComponent<Image>();
            ri.sprite = CircleSprite(true);
            ri.color = new Color(1f, 1f, 1f, 0f);
            ri.raycastTarget = false;
            var rrt = crossRing.GetComponent<RectTransform>();
            rrt.anchorMin = rrt.anchorMax = new Vector2(0.5f, 0.5f);
            rrt.anchoredPosition = Vector2.zero;
            rrt.sizeDelta = new Vector2(54f, 54f);

            crossDot = new GameObject("CrossDot",
                typeof(RectTransform), typeof(Image));
            crossDot.transform.SetParent(root, false);
            var di = crossDot.GetComponent<Image>();
            di.sprite = CircleSprite(false);
            di.color = new Color(1f, 1f, 1f, 0.92f);
            di.raycastTarget = false;
            var drt = crossDot.GetComponent<RectTransform>();
            drt.anchorMin = drt.anchorMax = new Vector2(0.5f, 0.5f);
            drt.anchoredPosition = Vector2.zero;
            drt.sizeDelta = new Vector2(11f, 11f);
            crossDot.SetActive(false); crossRing.SetActive(false);

            var all = FindObjectsByType<Light>(FindObjectsSortMode.None);
            var list = new System.Collections.Generic.List<Light>();
            foreach (var l in all)
                if (l.name.StartsWith("HangLamp")) list.Add(l);
            hangLights = list.ToArray();
            hangBase = new float[hangLights.Length];
            hangPos = new Vector3[hangLights.Length];
            for (int i = 0; i < hangLights.Length; i++)
            {
                hangBase[i] = hangLights[i].intensity;
                hangPos[i] = hangLights[i].transform.position;
            }
            Debug.Log("[LaowuTrial] v2.12 hangLamps=" + hangLights.Length);
            GroundCorridorProps();
        }

        // v2.17 floating-prop audit. Editor placement grounded
        // most props by bounds, but pile items were stacked with
        // a fixed +0.18/+0.20 Y offset whether or not anything
        // was under them (wine piles / trash bags seen floating).
        // GroundProp re-seats a prop by its real renderer bounds:
        // raycast down from just above its lowest point (own
        // colliders disabled) to the supporting surface, then
        // move so bounds.min sits flush on it. Soft piles sink
        // a little into the bag below instead of perching.
        // Returns true if it actually moved (>3mm).
        bool GroundProp(GameObject go, bool softPile)
        {
            if (go == null) return false;
            var rends = go.GetComponentsInChildren<Renderer>(true);
            if (rends.Length == 0) return false;
            var b = rends[0].bounds;
            foreach (var r in rends) b.Encapsulate(r.bounds);
            if (b.size.y < 0.01f) return false;
            var cols = go.GetComponentsInChildren<Collider>(true);
            var wasEnabled = new bool[cols.Length];
            for (int i = 0; i < cols.Length; i++)
            {
                wasEnabled[i] = cols[i].enabled;
                cols[i].enabled = false;
            }
            Physics.SyncTransforms();
            var origin = new Vector3(b.center.x, b.min.y + 0.6f, b.center.z);
            // Support must be at/below the current lowest point
            // (+5cm): a shelf board above a prop is not its floor.
            RaycastHit rh = default;
            bool hit = false;
            foreach (var h in Physics.RaycastAll(origin, Vector3.down,
                3.5f, ~0, QueryTriggerInteraction.Ignore))
                if (h.point.y <= b.min.y + 0.30f // v2.18.2 sunken too
                    && (!hit || h.point.y > rh.point.y))
                { rh = h; hit = true; }
            for (int i = 0; i < cols.Length; i++)
                cols[i].enabled = wasEnabled[i];
            if (!hit) return false;
            float sink = softPile && rh.collider.name.Contains("Bag")
                ? 0.10f : 0f;
            float dy = (rh.point.y + 0.005f - sink) - b.min.y;
            if (Mathf.Abs(dy) < 0.003f || Mathf.Abs(dy) > 1.2f)
                return false;
            go.transform.position += new Vector3(0f, dy, 0f);
            Debug.Log("[LaowuTrial] v2.17 grounded " + go.name
                + " dy=" + dy.ToString("F3") + " on " + rh.collider.name);
            return true;
        }

        // Every corridor prop flush to floor/wall/ceiling:
        // collapsed shelves, wine piles, bag pile, trash cans,
        // radio table + boombox, cross spots (on furniture),
        // hanging lamps (top flush to ceiling, they hung 16cm
        // short). Sorted low-to-high so pile bases seat first.
        void GroundCorridorProps()
        {
            var props = new System.Collections.Generic.List<GameObject>();
            foreach (var go in allObjects)
            {
                if (go == null) continue;
                string n = go.name;
                // v2.18.2: audit EVERY floor prop, not just
                // corridor fill: bottles, bags, shelves,
                // barrels, crates, cabinets, tables, wheelchair.
                // (B2 props audited in B2.cs after their move;
                // Inside_/Book/Key sit on furniture by design.)
                if (n.StartsWith("CorrShelf_") || n.StartsWith("CorrWine")
                    || n.StartsWith("CorrBag_") || n.StartsWith("TrashCan_")
                    || n.StartsWith("Furn_") || n.StartsWith("Cabinet_")
                    || n.StartsWith("Drawer_") || n.StartsWith("Painted_")
                    || n.StartsWith("Crate_")
                    || n == "RadioTable" || n == "RadioBoombox"
                    || n.StartsWith("CrossSpot_"))
                    props.Add(go);
            }
            props.Sort((a, c) =>
                a.transform.position.y.CompareTo(c.transform.position.y));
            int moved = 0;
            var catCount = new System.Collections.Generic.Dictionary<string,int>();
            var catMoved = new System.Collections.Generic.Dictionary<string,int>();
            foreach (var go in props)
            {
                string n = go.name;
                string cat = n.StartsWith("CorrWine") ? "bottles"
                    : n.StartsWith("CorrBag_") ? "bags"
                    : n.Contains("barrel") ? "barrels"
                    : n.StartsWith("Crate_") ? "crates"
                    : n.Contains("shelf") || n.Contains("Shelf")
                        || n.Contains("steel") ? "shelves"
                    : "otherFurniture";
                catCount[cat] = catCount.TryGetValue(cat, out int c0) ? c0 + 1 : 1;
                if (GroundProp(go, go.name.StartsWith("CorrBag_")))
                {
                    moved++;
                    catMoved[cat] = catMoved.TryGetValue(cat, out int c1) ? c1 + 1 : 1;
                }
            }
            foreach (var kv in catCount)
                Debug.Log("[LaowuTrial] v2.18.2 propAudit " + kv.Key
                    + " audited=" + kv.Value + " reseated="
                    + (catMoved.TryGetValue(kv.Key, out int cm) ? cm : 0));
            // Hanging lamps: bounds top flush to the 3.4 ceiling.
            foreach (var go in allObjects)
            {
                if (go == null || !go.name.StartsWith("HangLampModel_"))
                    continue;
                var rends = go.GetComponentsInChildren<Renderer>(true);
                if (rends.Length == 0) continue;
                var b = rends[0].bounds;
                foreach (var r in rends) b.Encapsulate(r.bounds);
                float dy = 3.4f - b.max.y;
                if (Mathf.Abs(dy) > 0.003f && Mathf.Abs(dy) < 0.6f)
                {
                    go.transform.position += new Vector3(0f, dy, 0f);
                    moved++;
                }
            }
            // Captured homes must follow the grounded positions,
            // or trash-can reset / radio checks snap back floating.
            foreach (var t in trashCans) t.homePos = t.root.position;
            if (radioGo != null) radioPos = radioGo.transform.position;
            Debug.Log("[LaowuTrial] v2.17 corridor props audited="
                + props.Count + " reseated=" + moved);
        }

        Vector3 NearTargetPos()
        {
            if (nearKind == "cross" && crossGo != null) return crossGo.transform.position;
            if (nearKind == "crowbar" && crowbarGo != null) return crowbarGo.transform.position; // v2.16 audit
            if (nearKind == "book" && nearIdx >= 0 && nearIdx < books.Length
                && books[nearIdx] != null) return books[nearIdx].transform.position;
            if (nearKind == "key" && nearIdx >= 0 && nearIdx < keys.Length
                && keys[nearIdx] != null) return keys[nearIdx].transform.position;
            if (nearKind == "map" && mapItem != null)
                return mapItem.transform.position;
            if (nearKind == "crate" && nearIdx >= 0 && nearIdx < crates.Count)
                return crates[nearIdx].root.position + Vector3.up * 0.4f;
            if (nearKind == "openable" && nearIdx >= 0
                && nearIdx < openables.Count)
            {
                var rend = openables[nearIdx].part.GetComponent<Renderer>();
                return rend != null ? rend.bounds.center
                    : openables[nearIdx].part.position;
            }
            if (nearKind == "door" && nearIdx >= 0 && nearIdx < doors.Length)
                return doors[nearIdx].pivot.childCount > 0
                    ? doors[nearIdx].pivot.GetChild(0).position
                    : doors[nearIdx].pivot.position;
            if (nearKind == "hide" && nearIdx >= 0
                && nearIdx < hideSpots.Count)
                return hideSpots[nearIdx].exit;
            return Vector3.zero;
        }

        void UpdateCorridorFx()
        {
            // Hanging lamps: gentle sway + occasional flicker.
            if (hangLights != null)
                for (int i = 0; i < hangLights.Length; i++)
                {
                    var l = hangLights[i];
                    if (l == null) continue;
                    float t = Time.time * 0.9f + i * 2.7f;
                    l.transform.position = hangPos[i] + new Vector3(
                        Mathf.Sin(t) * 0.035f, 0f, Mathf.Cos(t * 0.83f) * 0.03f);
                    float n = Mathf.PerlinNoise(t * 2.3f, i * 13.1f);
                    float flick = n > 0.78f
                        ? 0.35f + 0.65f * Mathf.Abs(Mathf.Sin(Time.time * 31f + i))
                        : 0.92f + 0.08f * n;
                    l.intensity = hangBase[i] * flick;
                }

            bool show = state == State.Playing && !mapOpen
                && hidePhase == 0 && crossDot != null
                && !stairBusy && !doorOpening && !captureBusy && !faintBusy; // v2.16 audit
            if (crossDot != null) crossDot.SetActive(show);
            if (crossRing != null) crossRing.SetActive(show);
            if (!show) { crossRingK = 0f; return; }

            // Ring: forgiving aim - any current interact candidate
            // within a wide 38-degree cone of the view centre.
            bool aim = false;
            if (nearKind != null && camT != null)
            {
                Vector3 tp = NearTargetPos();
                Vector3 to = tp - camT.position;
                if (to.sqrMagnitude > 0.01f)
                    aim = Vector3.Angle(camT.forward, to) < 38f;
            }
            crossRingK = Mathf.MoveTowards(crossRingK, aim ? 1f : 0f,
                Time.deltaTime * 7f);
            float k = crossRingK * crossRingK * (3f - 2f * crossRingK);
            var ri = crossRing.GetComponent<Image>();
            ri.color = new Color(1f, 1f, 1f, 0.9f * k);
            float sz = Mathf.Lerp(34f, 56f, k);
            crossRing.GetComponent<RectTransform>().sizeDelta =
                new Vector2(sz, sz);
        }
    }
}
