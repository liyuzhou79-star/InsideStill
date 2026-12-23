using System.Collections;
using UnityEngine;
using UnityEngine.UI;

namespace LaowuTrial
{
    // v2.13 cross item + heartbeat + blood-vein edges.
    // Cross: Kenney Graveyard Kit Cross Wood (CC0), hidden in a
    // random crate each run. Caught with it: no life lost, she
    // thinks she got you, blackout 6-7s, eyelids open, veins
    // flicker at the screen edges for the rest of that life.
    // Heartbeat: TRP 570983 real low-freq heartbeat (CC0),
    // loudness-normalized; single source, volume = max(chase,
    // cross-life), never stacked.
    public partial class Game
    {
        bool hasCross, crossTaken, veinsLife, faintBusy;
        GameObject crossGo;
        System.Collections.Generic.List<GameObject> crossSpots; // v2.96
        CrateState crossCrate;
        AudioSource heartSrc;
        float heartVol; float veinTickAt; // v2.99
        // v2.48 heartbeat single writer: menu double-fear beat and
        // its fade into the run are inputs to UpdateCrossFx, which
        // alone sets volume/Play/Stop (menu code used to fight it
        // every frame and the menu beat was stopped instantly).
        bool menuHeartOn;
        float menuHeartUntil = -1f;
        GameObject veinRoot, lidTop, lidBottom, blackFade;
        Image[] veinImgs;

        void InitCross()
        {
            var crosses = new System.Collections.Generic.List<GameObject>();
            if (allObjects == null || crates == null) return; // v2.65
            foreach (var go in allObjects)
                if (go != null) // v2.65
                // v2.16 audit: unlocked rooms only (no Locked crate)
                if ((go.name.StartsWith("CrossIn_")
                    && !go.name.Contains("Locked"))
                    || go.name.StartsWith("CrossSpot_")) crosses.Add(go);
            if (crosses.Count == 0 || crates.Count == 0)
            {
                Debug.Log("[LaowuTrial] v2.13 cross none placed");
                return;
            }
            crossSpots = crosses;
            RepickCross();
        }
        // v2.96: InitCross runs in Awake when presetIndex is
        // still 0, so the cross was always in the same crate.
        // ApplyPreset (new game + continue) re-picks per preset.
        void RepickCross()
        {
            if (crossSpots == null || crossSpots.Count == 0
                || crates == null || crossTaken) return;
            int pick = PresetPick(crossSpots.Count, 3);
            crossCrate = null;
            for (int i = 0; i < crossSpots.Count; i++)
            {
                if (crossSpots[i] == null) continue;
                if (i == pick) crossGo = crossSpots[i];
                else crossSpots[i].SetActive(false);
            }
            if (crossGo == null) return;
            string crateName = crossGo.name.StartsWith("CrossIn_")
                ? crossGo.name.Substring("CrossIn_".Length) : "";
            foreach (var c in crates)
                if (c != null && c.name == crateName) crossCrate = c;
            crossGo.SetActive(crossCrate == null);
            Debug.Log("[LaowuTrial] v2.96 cross preset=" + presetIndex
                + " hidden in " + crateName
                + " of " + crossSpots.Count + " spots");
        }

        void BuildCrossUI(Transform root)
        {
            if (root == null) return; // v2.65 menu/HUD still builds
            // Blood-vein edges: existing blood splat texture
            // (johndh CC-BY / ExileGL CC0) in the four corners.
            veinRoot = new GameObject("Veins", typeof(RectTransform));
            veinRoot.transform.SetParent(root, false);
            var vrt = veinRoot.GetComponent<RectTransform>();
            vrt.anchorMin = Vector2.zero; vrt.anchorMax = Vector2.one;
            vrt.offsetMin = vrt.offsetMax = Vector2.zero;
            var tex = Resources.Load<Texture2D>("Map/blood");
            Sprite spr = tex != null && tex.width > 0 && tex.height > 0 // v2.65
                ? Sprite.Create(tex,
                new Rect(0, 0, tex.width, tex.height),
                new Vector2(0.5f, 0.5f)) : null;
            veinImgs = new Image[4];
            Vector2[] anchors =
            {
                new Vector2(0f, 1f), new Vector2(1f, 1f),
                new Vector2(0f, 0f), new Vector2(1f, 0f),
            };
            for (int i = 0; i < 4; i++)
            {
                var go = new GameObject("Vein" + i,
                    typeof(RectTransform), typeof(Image));
                go.transform.SetParent(veinRoot.transform, false);
                var img = go.GetComponent<Image>();
                img.sprite = spr;
                img.color = new Color(0.55f, 0.04f, 0.04f, 0f);
                img.raycastTarget = false;
                var rt = go.GetComponent<RectTransform>();
                rt.anchorMin = rt.anchorMax = anchors[i];
                rt.anchoredPosition = Vector2.zero;
                rt.sizeDelta = new Vector2(760f, 560f);
                rt.rotation = Quaternion.Euler(0f, 0f, i * 90f + 20f);
                veinImgs[i] = img;
            }
            veinRoot.SetActive(false);

            blackFade = MakePanel(root, new Color(0f, 0f, 0f, 0f));
            if (blackFade != null) // v2.65
            {
                var bfImg = blackFade.GetComponent<Image>();
                if (bfImg != null) bfImg.raycastTarget = false;
                blackFade.SetActive(false);
            }
            lidTop = MakePanel(root, Color.black);
            lidBottom = MakePanel(root, Color.black);
            foreach (var lid in new[] { lidTop, lidBottom })
            {
                if (lid == null) continue; // v2.65
                var lidImg = lid.GetComponent<Image>();
                if (lidImg != null) lidImg.raycastTarget = false;
                lid.SetActive(false);
            }
            if (lidTop == null || lidBottom == null) return; // v2.65
            var topRt = lidTop.GetComponent<RectTransform>();
            topRt.anchorMin = new Vector2(0f, 1f);
            topRt.anchorMax = new Vector2(1f, 1f);
            topRt.pivot = new Vector2(0.5f, 1f);
            var botRt = lidBottom.GetComponent<RectTransform>();
            botRt.anchorMin = Vector2.zero;
            botRt.anchorMax = new Vector2(1f, 0f);
            botRt.pivot = new Vector2(0.5f, 0f);

            heartSrc = MakeSource(0f, true);
            if (heartSrc != null) // v2.65
            {
                heartSrc.clip = Resources.Load<AudioClip>("Audio/heartbeat");
                heartSrc.spatialBlend = 0f;
            }
        }

        // Called from RefreshInteract competition + Interact.
        bool CrossAvailable()
        {
            return !crossTaken && crossGo != null
                && (crossCrate == null || crossCrate.opened);
        }

        void TakeCross()
        {
            if (crossTaken || !CrossAvailable()) return; // v2.48 once only
            crossTaken = true;
            hasCross = true;
            if (crossGo != null) crossGo.SetActive(false);
            if (cc != null) // v2.65 cc missing must not eat the pickup
            {
                GhostNoise(cc.transform.position, 6f);
                PlayPositional(pickupClip,
                    cc.transform.position + Vector3.up * 0.3f,
                    0.35f, 1f, 8f, 0.8f, false);
            }
            SaveProgress(); // v2.16 audit
            Debug.Log("[LaowuTrial] v2.13 cross taken");
        }

        void UpdateCrossFx()
        {
            // Reveal cross once its crate is open.
            if (crossGo != null && !crossTaken)
            {
                bool reveal = crossCrate == null || crossCrate.opened;
                if (crossGo.activeSelf != reveal) // v2.40
                    crossGo.SetActive(reveal);
            }

            // Veins flicker for the rest of that life.
            bool showVeins = (veinsLife || lbVeins) && state == State.Playing
                && !mapOpen && !faintBusy && !captureBusy && !doorOpening; // v2.85
            if (veinRoot != null && veinRoot.activeSelf != showVeins)
                veinRoot.SetActive(showVeins); // v2.40
            if (showVeins && veinImgs != null
                && Time.time >= veinTickAt) // v2.99 ~15Hz, no per-frame canvas rebuild
            { veinTickAt = Time.time + 1f / 15f;
                for (int i = 0; i < veinImgs.Length; i++)
                {
                    float n = Mathf.PerlinNoise(
                        Time.time * 2.6f + i * 7.3f, i * 3.1f);
                    float a = 0.30f + 0.45f * n
                        + 0.12f * Mathf.Sin(Time.time * 5.2f + i);
                    if (veinImgs[i] == null) continue; // v2.65
                    veinImgs[i].color = new Color(0.55f, 0.04f, 0.04f,
                        Mathf.Clamp01(a));
                }
            }

            // Heartbeat: single source, max of states, gradual.
            if (float.IsNaN(heartVol) || float.IsInfinity(heartVol))
                heartVol = 0f; // v2.65 NaN would poison MoveTowards forever
            if (float.IsNaN(menuHeartUntil)) menuHeartUntil = -1f; // v2.65
            float target = 0f;
            if (state == State.Menu && menuHeartOn) target = 0.55f; // v2.48
            if (state == State.Playing && !faintBusy && !mapOpen && !captureBusy && !doorOpening) // v2.85
            {
                if (AnyGhostChase()) target = 0.85f; // v2.18
                if (veinsLife) target = Mathf.Max(target, 0.45f);
                if (Time.time < radioHeartUntil) target = Mathf.Max(target, 0.7f); // v2.14
                float menuLeft = menuHeartUntil - Time.time; // v2.48 fade-in beat
                if (menuLeft > 0f)
                    target = Mathf.Max(target,
                        0.55f * Mathf.Clamp01(menuLeft / 1.5f));
            }
            float rate = target > heartVol ? 0.55f : 0.16f; // v2.16 audit faster rise
            heartVol = Mathf.MoveTowards(heartVol, target,
                rate * Time.unscaledDeltaTime); // v2.16 audit: pause/map fade out
            if (heartSrc != null && heartSrc.clip != null)
            {
                heartSrc.volume = heartVol;
                if (heartVol > 0.01f && !heartSrc.isPlaying)
                    heartSrc.Play();
                else if (heartVol <= 0.01f && heartSrc.isPlaying)
                    heartSrc.Stop();
            }
        }

        // Cross save: she thinks she caught you. Blackout, then
        // eyelids slowly open where you fell. No life lost.
        IEnumerator CrossFaintRoutine(bool dragged)
        {
            if (faintBusy) yield break; // v2.48 never stack faints
            faintBusy = true;
            if (dragged && currentSpot != null && cc != null) // v2.65
            {
                var spot = currentSpot;
                SetCabinetDoors(spot, 1f);
                Vector3 from = cc.transform.position;
                Vector3 to = spot.exit + Vector3.up * 0.05f;
                float t = 0f;
                while (t < 1f)
                {
                    t += Time.deltaTime / 0.6f;
                    if (cc == null) break; // v2.65
                    cc.transform.position = Vector3.Lerp(from, to,
                        Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t)));
                    yield return null;
                }
                currentSpot = null; hidePhase = 0;
                if (cc != null) cc.enabled = true; // v2.96 was never re-enabled: fall/softlock
                if (flash != null)
                    flash.enabled = hasFlashlight && flashWasOn;
            }
            // Fall: camera sinks, screen blacks out fast.
            if (blackFade != null) blackFade.SetActive(true); // v2.65
            var fadeImg = blackFade != null
                ? blackFade.GetComponent<Image>() : null;
            float ft = 0f;
            while (ft < 1f)
            {
                ft += Time.deltaTime / 0.7f;
                if (fadeImg != null) fadeImg.color = new Color(0f, 0f, 0f, // v2.65
                    Mathf.Clamp01(ft));
                camBaseH = Mathf.Lerp(camBaseH, 0.35f,
                    Time.deltaTime * 5f);
                yield return null;
            }
            ResetGhostToSpawn(); // she leaves, thinks it's done
            // v2.97 grace starts at wake-up, not blackout start
            yield return new WaitForSeconds(6.5f);
            // Eyelids: black bars top/bottom slowly open, brighten.
            if (lidTop != null) lidTop.SetActive(true); // v2.65
            if (lidBottom != null) lidBottom.SetActive(true);
            var topRt = lidTop != null
                ? lidTop.GetComponent<RectTransform>() : null;
            var botRt = lidBottom != null
                ? lidBottom.GetComponent<RectTransform>() : null;
            float ot = 0f;
            while (ot < 1f)
            {
                ot += Time.deltaTime / 3.2f;
                float k = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(ot));
                float lidH = Mathf.Lerp(560f, 0f, k);
                if (topRt != null) topRt.sizeDelta = new Vector2(0f, lidH); // v2.65
                if (botRt != null) botRt.sizeDelta = new Vector2(0f, lidH);
                if (fadeImg != null) fadeImg.color = new Color(0f, 0f, 0f,
                    Mathf.Lerp(1f, 0f, k));
                camBaseH = Mathf.Lerp(0.35f, crouch ? 1.0f : 1.62f, k);
                yield return null;
            }
            if (lidTop != null) lidTop.SetActive(false); // v2.65
            if (lidBottom != null) lidBottom.SetActive(false);
            if (blackFade != null) blackFade.SetActive(false);
            playStartTime = Time.time; // v2.97 grace from wake-up
            nextEventAt = -1f; // v3.31 re-arm random events
            veinsLife = true; // blood veins for this life
            SaveProgress(); // v2.16 audit
            faintBusy = false;
            captureBusy = false;
            Debug.Log("[LaowuTrial] v2.13 cross faint done, veins on");
        }
    }
}
// v2.13 rebuild
