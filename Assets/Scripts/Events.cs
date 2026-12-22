using System.Collections;
using UnityEngine;

namespace LaowuTrial
{
    // v1.2 phantom / random events (DESIGN-CARD v1.2). No new assets,
    // no self-generated anything, no creaky floor:
    // - Phantom: runtime clone of the in-package CC0 ghost model,
    //   standing ahead in the corridor for ~2s, fades out. Never
    //   chases, never damages, silent, never alerts the real ghost.
    // - Flashlight flicker / brief blackout: intensity only, restored
    //   exactly to the settings value. Her sight rules still key off
    //   the flashlight switch, so flicker grants/removes no stealth.
    // - Distant door slam: existing Kenney door clip, low pitch, at a
    //   real far door. Sound only - that door's state never changes.
    // - Radio static: existing qubodup ghost-breath echo clip pitched
    //   up and band-passed into hiss, crackling under the BGM.
    // Restrained cadence: first event 40-65s in, then at most one per
    // 50-85s; suppressed during chase / high alert / her proximity /
    // grace / scare-trigger duck / hiding. No damage, no save impact.
    public partial class Game
    {
        float nextEventAt = -1f;      // Time.time of next possible event
        float phantomReadyAt;         // phantom-only long cooldown
        bool phantomActive;
        // light event state (flicker/blackout share one channel)
        float lightEventUntil = -1f, lightStepAt;
        float lightFactor = 1f;
        bool lightBlackout;
        Color ambientBase = new Color(0.10f, 0.10f, 0.11f);

        void InitEvents()
        {
            ambientBase = RenderSettings.ambientLight;
            Debug.Log("[LaowuTrial] v1.2 events init ambient=" + ambientBase);
        }

        // Called every frame from Update (menu/pause included so a
        // light event can never leak darkness into a menu/cabinet).
        void UpdateEvents()
        {
            // --- light channel ---
            if (lightEventUntil > 0f)
            {
                if (state != State.Playing || hidePhase != 0
                    || Time.time >= lightEventUntil)
                {
                    EndLightEvent();
                }
                else
                {
                    if (Time.time >= lightStepAt)
                    {
                        lightStepAt = Time.time + Random.Range(0.04f, 0.09f);
                        float t = lightEventUntil - Time.time;
                        if (lightBlackout)
                        {
                            // sputter out, hold dark, sputter back
                            float total = lightEventSpan;
                            float done = total - t;
                            if (done < 0.18f || t < 0.22f)
                                lightFactor = Random.value < 0.45f
                                    ? Random.Range(0.05f, 0.5f) : 0.02f;
                            else lightFactor = 0.02f;
                        }
                        else
                        {
                            lightFactor = Random.value < 0.55f
                                ? Random.Range(0.15f, 0.55f)
                                : Random.Range(0.7f, 1f);
                        }
                    }
                    flash.intensity = setFlashIntensity * lightFactor;
                    float ambK = lightBlackout
                        ? Mathf.Lerp(0.15f, 1f, lightFactor)
                        : Mathf.Lerp(0.55f, 1f, lightFactor);
                    RenderSettings.ambientLight = ambientBase * ambK;
                }
            }

            // --- scheduler ---
            if (state != State.Playing || hidePhase != 0) return;
            if (playStartTime < 0f) return;
            if (nextEventAt < 0f)
            {
                nextEventAt = playStartTime + Random.Range(35f, 55f); // v2.5
                return;
            }
            if (Time.time < nextEventAt) return;
            // Suppression: never stack on real danger or a scare
            // trigger. Postpone a little instead of forcing it.
            bool grace = Time.time - playStartTime < Diff.graceSeconds;
            float ghostDist = NearestGhostDist(cc.transform.position); // v2.18
            if (grace || AnyGhostChase() || MaxGhostAlert() > 0.6f
                || ghostDist < 8f || Time.time < duckUntil
                || phantomActive || lightEventUntil > 0f)
            {
                nextEventAt = Time.time + Random.Range(6f, 12f);
                return;
            }
            FireRandomEvent();
            // Restrained cadence; slightly tighter as books pile up.
            float lo = Mathf.Max(40f, 48f - booksGot * 1.5f); // v2.5
            float hi = Mathf.Max(55f, 80f - booksGot * 2.5f);
            nextEventAt = Time.time + Random.Range(lo, hi);
        }

        float lightEventSpan;
        void StartLightEvent(bool blackout, float spanOverride = -1f)
        {
            lightBlackout = blackout;
            lightEventSpan = spanOverride > 0f ? spanOverride : blackout
                ? Random.Range(0.9f, 1.5f)   // incl. sputter in/out
                : Random.Range(1.2f, 2.0f);
            lightEventUntil = Time.time + lightEventSpan;
            lightStepAt = 0f;
            Debug.Log("[LaowuTrial] v1.2 event " + (blackout ? "blackout" : "flicker"));
        }

        void EndLightEvent()
        {
            lightEventUntil = -1f;
            lightFactor = 1f;
            if (flash != null) flash.intensity = setFlashIntensity;
            RenderSettings.ambientLight = ambientBase;
        }

        void FireRandomEvent()
        {
            // Weighted pick with per-type conditions; a type whose
            // conditions fail falls through to the next candidates.
            // v2.5: door that moves itself / whisper behind /
            // something falls, alongside the v1.2 set.
            float roll = Random.value; if (booksGot>=4 && roll<0.30f && TryPhantom()) return; // v2.24
            if (roll < 0.24f && TryPhantom()) return;
            if (roll < 0.42f && flash.enabled) { StartLightEvent(false); return; }
            if (roll < 0.54f && flash.enabled) { StartLightEvent(true); return; }
            if (roll < 0.68f && TryDoorMovesItself()) return;
            if (roll < 0.78f && TryDoorSlam()) return;
            if (roll < 0.88f && TryWhisperBehind()) return;
            if (roll < 0.95f && TryObjectFall()) return;
            if (TryStatic()) return;
            // Everything failed (e.g. flash off + no far door): a
            // quiet flicker of ambient only would be invisible, so
            // just let the cadence timer run to the next slot.
            Debug.Log("[LaowuTrial] v1.2 event slot skipped (conditions)");
        }

        // Phantom ahead in the corridor: graph node 8-16m away, in
        // front of the player, clear sight line, well away from the
        // real ghost so the two are never confused.
        bool TryPhantom()
        {
            if (phantomActive || ghostModel == null) return false;
            if (MaxGhostAlert() > 0.35f) return false; // v2.20 fair
            if (cc.velocity.magnitude > 4.2f) return false; // sprinting: no phantom
            if (Time.time < phantomReadyAt) return false;
            Vector3 p = cc.transform.position;
            Vector3 fwd = cc.transform.forward; fwd.y = 0f;
            fwd.Normalize();
            Vector3 eye = camT.position;
            // Shuffle candidate order so it is not always the same node.
            int start = Random.Range(0, gNodes.Count);
            for (int k = 0; k < gNodes.Count; k++)
            {
                Vector3 node = gNodes[(start + k) % gNodes.Count];
                Vector3 to = node - p; to.y = 0f;
                float d = to.magnitude;
                if (d < 9f || d > 14f) continue; // v2.20
                if (Vector3.Dot(fwd, to / d) < 0.75f) continue; // v2.20 central view
                if (Mathf.Abs(node.y - p.y) > 1.2f) continue; // same floor
                if (ghostT != null
                    && AnyGhostNear(node, 8f)) continue; // v2.20 fair: far from real ghost
                if (SightBlocked(eye, node + Vector3.up * 1.3f)) continue;
                StartCoroutine(PhantomRoutine(node, p));
                // v2.11 flashlight flickers the instant she appears
                if (flash.enabled) StartLightEvent(false, 1.45f); // v2.20
                phantomReadyAt = Time.time + 135f; // v2.20
                return true;
            }
            return false;
        }

        IEnumerator PhantomRoutine(Vector3 node, Vector3 playerAtSpawn)
        {
            phantomActive = true;
            var root = new GameObject("Phantom");
            root.transform.position = node + Vector3.up * 0.02f;
            Vector3 face = playerAtSpawn - node; face.y = 0f;
            if (face.sqrMagnitude > 0.01f)
                root.transform.rotation = Quaternion.LookRotation(face);
            var model = Instantiate(ghostModel.gameObject, root.transform);
            model.name = "PhantomModel";
            model.transform.localPosition = ghostModel.localPosition;
            model.transform.localRotation = ghostModel.localRotation;
            model.transform.localScale = ghostModel.localScale;
            foreach (var col in model.GetComponentsInChildren<Collider>(true))
                Destroy(col);
            // Clone materials and make them fadeable. glTF shaders
            // expose _BaseColor/_Color; URP Lit wants the transparent
            // surface keywords. If a shader ignores alpha the figure
            // still simply stands there and vanishes - acceptable.
            var mats = new System.Collections.Generic.List<Material>();
            foreach (var rend in model.GetComponentsInChildren<Renderer>(true))
            {
                rend.shadowCastingMode =
                    UnityEngine.Rendering.ShadowCastingMode.Off;
                rend.receiveShadows = false;
                var cloned = new Material[rend.sharedMaterials.Length];
                for (int i = 0; i < cloned.Length; i++)
                {
                    cloned[i] = new Material(rend.sharedMaterials[i]);
                    var m = cloned[i];
                    m.SetFloat("_Surface", 1f);
                    m.SetFloat("_Blend", 0f);
                    m.SetFloat("_ZWrite", 0f);
                    m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
                    m.renderQueue = (int)UnityEngine.Rendering.RenderQueue.Transparent;
                    mats.Add(m);
                }
                rend.materials = cloned;
            }
            var baseColors = new Color[mats.Count];
            for (int i = 0; i < mats.Count; i++)
            {
                baseColors[i] = mats[i].HasProperty("_BaseColor")
                    ? mats[i].GetColor("_BaseColor")
                    : mats[i].HasProperty("_Color")
                        ? mats[i].GetColor("_Color") : Color.white;
            }
            Debug.Log("[LaowuTrial] v1.2 event phantom at " + node
                + " mats=" + mats.Count);
            // v2.20 real fog CC0: Thick Fog (LFA) crossed quads +
            // Smoke Vapor Particles (Fupi) billboards. No spheres.
            var mist = new System.Collections.Generic.List<Transform>();
            var mistMats = new System.Collections.Generic.List<Material>();
            System.Func<string,float,Material> fogMat = (name,a) => {
                var m = new Material(Shader.Find("Sprites/Default"));
                m.mainTexture = Resources.Load<Texture2D>("Fog/"+name);
                m.color = new Color(0.92f,0.94f,0.96f,a);
                m.renderQueue = (int)UnityEngine.Rendering.RenderQueue.Transparent + 1;
                mistMats.Add(m); return m; };
            var thickMat = fogMat("thick-fog", 0.30f);
            for (int i = 0; i < 2; i++)
            {
                var q = GameObject.CreatePrimitive(PrimitiveType.Quad);
                q.name = "PhantomFogThick";
                Destroy(q.GetComponent<Collider>());
                q.transform.SetParent(root.transform, false);
                q.transform.localPosition = new Vector3(0f, 0.85f, 0f);
                q.transform.localRotation = Quaternion.Euler(0f, i * 90f, 0f);
                q.transform.localScale = new Vector3(3.2f, 1.9f, 1f);
                var r = q.GetComponent<Renderer>();
                r.sharedMaterial = thickMat;
                r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                r.receiveShadows = false;
            }
            for (int i = 0; i < 8; i++)
            {
                var q = GameObject.CreatePrimitive(PrimitiveType.Quad);
                q.name = "PhantomFogSmoke";
                Destroy(q.GetComponent<Collider>());
                q.transform.SetParent(root.transform, false);
                float ang = i * 2.4f;
                q.transform.localPosition = new Vector3(
                    Mathf.Cos(ang) * Random.Range(0.15f, 0.6f),
                    Random.Range(0.25f, 1.6f),
                    Mathf.Sin(ang) * Random.Range(0.15f, 0.6f));
                float sc = Random.Range(0.9f, 1.7f);
                q.transform.localScale = new Vector3(sc, sc, 1f);
                var r = q.GetComponent<Renderer>();
                r.sharedMaterial = fogMat("smoke" + (i % 4 + 1), 0.34f);
                r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                r.receiveShadows = false;
                mist.Add(q.transform);
            }
            // v2.11 gone when the flicker ends (~1.05s), not lingering
            float hold = 1.45f; // v2.20 was 1.05
            float t = 0f;
            while (t < hold)
            {
                if (state != State.Playing) break;
                // Approached: gone before you can reach her.
                float d = Vector3.Distance(cc.transform.position, node);
                if (d < 5.5f) t = Mathf.Max(t, hold - 0.35f);
                t += Time.deltaTime;
                model.transform.localRotation = ghostModel.localRotation * Quaternion.Euler(0f, 0f, t > 0.6f ? 14f : 0f); // v2.20 head tilt
                foreach (var puff in mist)
                {
                    puff.localPosition += Vector3.up
                        * (0.14f * Time.deltaTime);
                    puff.localScale *= 1f + 0.25f * Time.deltaTime;
                    Vector3 toCam = camT.position - puff.position; toCam.y = 0f;
                    if (toCam.sqrMagnitude > 0.01f) puff.rotation = Quaternion.LookRotation(-toCam);
                }
                // semi-transparent, not too transparent (0.72)
                float alpha = Mathf.Clamp01(Mathf.Min(
                    t / 0.18f, (hold - t) / 0.22f)) * 0.72f;
                for (int i = 0; i < mats.Count; i++)
                {
                    var c = baseColors[i]; c.a = alpha;
                    if (mats[i].HasProperty("_BaseColor"))
                        mats[i].SetColor("_BaseColor", c);
                    if (mats[i].HasProperty("_Color"))
                        mats[i].SetColor("_Color", c);
                }
                yield return null;
            }
            foreach (var m in mats) Destroy(m);
            foreach (var m in mistMats) Destroy(m);
            Destroy(root);
            phantomActive = false;
        }

        // Distant door slam: a real far door's position, low-pitched
        // door clip + one muffled thud. The door itself never moves.
        bool TryDoorSlam()
        {
            if (doors == null || doors.Length == 0 || doorClip == null)
                return false;
            Vector3 p = cc.transform.position;
            int start = Random.Range(0, doors.Length);
            for (int k = 0; k < doors.Length; k++)
            {
                var d = doors[(start + k) % doors.Length];
                Vector3 dp = d.pivot.childCount > 0
                    ? d.pivot.GetChild(0).position : d.pivot.position;
                float dist = Vector3.Distance(p, dp);
                if (dist < 12f || dist > 26f) continue;
                Vector3 pos = dp + Vector3.up * 1.1f;
                PlayPositional(doorClip, pos, 0.60f, 2f, 30f, 0.62f);
                if (steps != null && steps.Length > 0)
                    PlayPositional(steps[Random.Range(0, steps.Length)],
                        pos - Vector3.up * 0.9f, 0.30f, 2f, 26f, 0.5f);
                DuckFor(1.5f, 0.5f); // heard clearly, under trigger level
                Debug.Log("[LaowuTrial] v1.2 event doorslam " + d.name
                    + " dist=" + dist.ToString("0.0"));
                return true;
            }
            return false;
        }

        // Radio static: ghost-breath echo clip, pitched up and
        // band-passed into hiss, crackling in bursts from a nearby
        // node. Quiet and positional - sits under the BGM, no duck.
        bool TryStatic()
        {
            if (ghostEchoClip == null) return false;
            Vector3 p = cc.transform.position;
            int start = Random.Range(0, gNodes.Count);
            for (int k = 0; k < gNodes.Count; k++)
            {
                Vector3 node = gNodes[(start + k) % gNodes.Count];
                float dist = Vector3.Distance(p, node);
                if (dist < 6f || dist > 12f) continue;
                if (ghostT != null
                    && AnyGhostNear(node, 5f)) continue; // v2.18
                StartCoroutine(StaticRoutine(node + Vector3.up * 1.0f));
                Debug.Log("[LaowuTrial] v1.2 event static at " + node
                    + " dist=" + dist.ToString("0.0"));
                return true;
            }
            return false;
        }

        IEnumerator StaticRoutine(Vector3 pos)
        {
            var go = new GameObject("RadioStatic");
            go.transform.position = pos;
            var src = go.AddComponent<AudioSource>();
            src.clip = ghostEchoClip;
            src.pitch = 1.7f;
            src.spatialBlend = 1f;
            src.minDistance = 1.5f;
            src.maxDistance = 18f;
            src.rolloffMode = AudioRolloffMode.Logarithmic;
            src.dopplerLevel = 0f;
            src.loop = true;
            var hp = go.AddComponent<AudioHighPassFilter>();
            hp.cutoffFrequency = 900f;
            var lp = go.AddComponent<AudioLowPassFilter>();
            lp.cutoffFrequency = 3800f;
            if (OcclusionWalls(pos) > 0) lp.cutoffFrequency = 1600f;
            src.Play();
            // Crackle: 3-5 short bursts with gaps, ~2.5s total.
            float total = 0f;
            int bursts = Random.Range(3, 6);
            for (int i = 0; i < bursts && total < 2.6f; i++)
            {
                if (state != State.Playing) break; // v2.9 no hiss in pause/menu
                src.volume = Random.Range(0.14f, 0.24f);
                float on = Random.Range(0.25f, 0.55f);
                yield return new WaitForSecondsRealtime(on);
                total += on;
                src.volume = 0f;
                float gap = Random.Range(0.12f, 0.4f);
                yield return new WaitForSecondsRealtime(gap); // v2.9
                total += gap;
            }
            Destroy(go);
        }

        // v2.5 a far door moves by itself: a closed unlocked door
        // 12-26m away slowly creaks open (or an open one eases
        // shut). Real state change - walk there and it really is
        // open. Never a locked door, never near the player, and
        // she is far too, so it cannot be mistaken for her.
        bool TryDoorMovesItself()
        {
            if (doors == null || doors.Length == 0) return false;
            Vector3 p = cc.transform.position;
            int start = Random.Range(0, doors.Length);
            for (int k = 0; k < doors.Length; k++)
            {
                int i = (start + k) % doors.Length;
                var d = doors[i];
                if (d.moving || (d.locked && !d.unlocked)) continue;
                Vector3 dp = d.pivot.childCount > 0
                    ? d.pivot.GetChild(0).position : d.pivot.position;
                float dist = Vector3.Distance(p, dp);
                if (dist < 12f || dist > 26f) continue;
                if (ghostT != null
                    && AnyGhostNear(dp, 7f)) continue; // v2.18
                bool opening = !d.opened;
                doors[i].opened = opening;
                doors[i].moving = true;
                StartCoroutine(SwingDoor(i, opening)); // creak included
                DuckFor(2f, 0.45f);
                Debug.Log("[LaowuTrial] v2.5 event door-itself " + d.name
                    + " opening=" + opening + " dist=" + dist.ToString("0.0"));
                return true;
            }
            return false;
        }

        // v2.5 whisper right behind you: her echo-breath clip
        // pitched down, 2.2m behind the camera, quiet. Only when
        // the real ghost is far away - it is never her, and it
        // never alerts her. Turn around: nothing there.
        bool TryWhisperBehind()
        {
            if (ghostEchoClip == null) return false;
            Vector3 p = cc.transform.position;
            if (ghostT != null
                && AnyGhostNear(p, 14f)) return false; // v2.18
            Vector3 back = -cc.transform.forward; back.y = 0f;
            Vector3 pos = p + back.normalized * 2.2f + Vector3.up * 1.55f;
            if (SightBlocked(camT.position, pos)) return false;
            PlayPositional(ghostEchoClip, pos, 0.50f, 0.8f, 7f, 0.78f, false);
            DuckFor(2.5f, 0.35f);
            Debug.Log("[LaowuTrial] v2.5 event whisper-behind");
            return true;
        }

        // v2.5 something falls in a far room: a dull thud plus a
        // small clatter, positional and occluded. Sound only.
        bool TryObjectFall()
        {
            Vector3 p = cc.transform.position;
            int start = Random.Range(0, gNodes.Count);
            for (int k = 0; k < gNodes.Count; k++)
            {
                Vector3 node = gNodes[(start + k) % gNodes.Count];
                float dist = Vector3.Distance(p, node);
                if (dist < 11f || dist > 24f) continue;
                if (ghostT != null
                    && AnyGhostNear(node, 6f)) continue; // v2.18
                if (steps != null && steps.Length > 0)
                    PlayPositional(steps[Random.Range(0, steps.Length)],
                        node + Vector3.up * 0.3f, 0.55f, 2f, 28f, 0.45f);
                if (pickupClip != null)
                    PlayPositional(pickupClip, node + Vector3.up * 0.5f,
                        0.30f, 2f, 24f, 0.65f);
                DuckFor(1.5f, 0.5f);
                Debug.Log("[LaowuTrial] v2.5 event object-fall dist="
                    + dist.ToString("0.0"));
                return true;
            }
            return false;
        }
    }
}
