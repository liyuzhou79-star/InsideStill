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
        CrateState crossCrate;
        AudioSource heartSrc;
        float heartVol;
        GameObject veinRoot, lidTop, lidBottom, blackFade;
        Image[] veinImgs;

        void InitCross()
        {
            var crosses = new System.Collections.Generic.List<GameObject>();
            foreach (var go in allObjects)
                // v2.16 audit: unlocked rooms only (no Locked crate)
                if ((go.name.StartsWith("CrossIn_")
                    && !go.name.Contains("Locked"))
                    || go.name.StartsWith("CrossSpot_")) crosses.Add(go);
            if (crosses.Count == 0 || crates.Count == 0)
            {
                Debug.Log("[LaowuTrial] v2.13 cross none placed");
                return;
            }
            int pick = PresetPick(crosses.Count, 3); // v2.21 preset rotation
            for (int i = 0; i < crosses.Count; i++)
            {
                if (i == pick) crossGo = crosses[i];
                else crosses[i].SetActive(false);
            }
            string crateName = crossGo.name.StartsWith("CrossIn_")
                ? crossGo.name.Substring("CrossIn_".Length) : "";
            foreach (var c in crates)
                if (c.name == crateName) crossCrate = c;
            // Crate crosses hide until opened; shelf/cabinet/
            // table spots (unlocked rooms) are visible.
            crossGo.SetActive(crossCrate == null);
            Debug.Log("[LaowuTrial] v2.13 cross hidden in " + crateName
                + " of " + crosses.Count + " crates");
        }

        void BuildCrossUI(Transform root)
        {
            // Blood-vein edges: existing blood splat texture
            // (johndh CC-BY / ExileGL CC0) in the four corners.
            veinRoot = new GameObject("Veins", typeof(RectTransform));
            veinRoot.transform.SetParent(root, false);
            var vrt = veinRoot.GetComponent<RectTransform>();
            vrt.anchorMin = Vector2.zero; vrt.anchorMax = Vector2.one;
            vrt.offsetMin = vrt.offsetMax = Vector2.zero;
            var tex = Resources.Load<Texture2D>("Map/blood");
            Sprite spr = tex != null ? Sprite.Create(tex,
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
            blackFade.GetComponent<Image>().raycastTarget = false;
            blackFade.SetActive(false);
            lidTop = MakePanel(root, Color.black);
            lidBottom = MakePanel(root, Color.black);
            foreach (var lid in new[] { lidTop, lidBottom })
            {
                lid.GetComponent<Image>().raycastTarget = false;
                lid.SetActive(false);
            }
            var topRt = lidTop.GetComponent<RectTransform>();
            topRt.anchorMin = new Vector2(0f, 1f);
            topRt.anchorMax = new Vector2(1f, 1f);
            topRt.pivot = new Vector2(0.5f, 1f);
            var botRt = lidBottom.GetComponent<RectTransform>();
            botRt.anchorMin = Vector2.zero;
            botRt.anchorMax = new Vector2(1f, 0f);
            botRt.pivot = new Vector2(0.5f, 0f);

            heartSrc = MakeSource(0f, true);
            heartSrc.clip = Resources.Load<AudioClip>("Audio/heartbeat");
            heartSrc.spatialBlend = 0f;
        }

        // Called from RefreshInteract competition + Interact.
        bool CrossAvailable()
        {
            return !crossTaken && crossGo != null
                && (crossCrate == null || crossCrate.opened);
        }

        void TakeCross()
        {
            crossTaken = true;
            hasCross = true;
            if (crossGo != null) crossGo.SetActive(false);
            GhostNoise(cc.transform.position, 6f);
            PlayPositional(pickupClip,
                cc.transform.position + Vector3.up * 0.3f,
                0.35f, 1f, 8f, 0.8f, false);
            SaveProgress(); // v2.16 audit
            Debug.Log("[LaowuTrial] v2.13 cross taken");
        }

        void UpdateCrossFx()
        {
            // Reveal cross once its crate is open.
            if (crossGo != null && !crossTaken)
                crossGo.SetActive(crossCrate == null || crossCrate.opened);

            // Veins flicker for the rest of that life.
            bool showVeins = veinsLife && state == State.Playing
                && !mapOpen && !faintBusy; // v2.16 audit
            if (veinRoot != null) veinRoot.SetActive(showVeins);
            if (showVeins && veinImgs != null)
                for (int i = 0; i < veinImgs.Length; i++)
                {
                    float n = Mathf.PerlinNoise(
                        Time.time * 2.6f + i * 7.3f, i * 3.1f);
                    float a = 0.30f + 0.45f * n
                        + 0.12f * Mathf.Sin(Time.time * 5.2f + i);
                    veinImgs[i].color = new Color(0.55f, 0.04f, 0.04f,
                        Mathf.Clamp01(a));
                }

            // Heartbeat: single source, max of states, gradual.
            float target = 0f;
            if (state == State.Playing && !faintBusy && !mapOpen)
            {
                if (AnyGhostChase()) target = 0.85f; // v2.18
                if (veinsLife) target = Mathf.Max(target, 0.45f);
                if (Time.time < radioHeartUntil) target = Mathf.Max(target, 0.7f); // v2.14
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
            faintBusy = true;
            if (dragged && currentSpot != null)
            {
                var spot = currentSpot;
                SetCabinetDoors(spot, 1f);
                Vector3 from = cc.transform.position;
                Vector3 to = spot.exit + Vector3.up * 0.05f;
                float t = 0f;
                while (t < 1f)
                {
                    t += Time.deltaTime / 0.6f;
                    cc.transform.position = Vector3.Lerp(from, to,
                        Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t)));
                    yield return null;
                }
                currentSpot = null; hidePhase = 0;
            }
            // Fall: camera sinks, screen blacks out fast.
            blackFade.SetActive(true);
            var fadeImg = blackFade.GetComponent<Image>();
            float ft = 0f;
            while (ft < 1f)
            {
                ft += Time.deltaTime / 0.7f;
                fadeImg.color = new Color(0f, 0f, 0f,
                    Mathf.Clamp01(ft));
                camBaseH = Mathf.Lerp(camBaseH, 0.35f,
                    Time.deltaTime * 5f);
                yield return null;
            }
            ResetGhostToSpawn(); // she leaves, thinks it's done
            playStartTime = Time.time; // grace while unconscious
            yield return new WaitForSeconds(6.5f);
            // Eyelids: black bars top/bottom slowly open, brighten.
            lidTop.SetActive(true); lidBottom.SetActive(true);
            var topRt = lidTop.GetComponent<RectTransform>();
            var botRt = lidBottom.GetComponent<RectTransform>();
            float ot = 0f;
            while (ot < 1f)
            {
                ot += Time.deltaTime / 3.2f;
                float k = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(ot));
                float lidH = Mathf.Lerp(560f, 0f, k);
                topRt.sizeDelta = new Vector2(0f, lidH);
                botRt.sizeDelta = new Vector2(0f, lidH);
                fadeImg.color = new Color(0f, 0f, 0f,
                    Mathf.Lerp(1f, 0f, k));
                camBaseH = Mathf.Lerp(0.35f, crouch ? 1.0f : 1.62f, k);
                yield return null;
            }
            lidTop.SetActive(false); lidBottom.SetActive(false);
            blackFade.SetActive(false);
            veinsLife = true; // blood veins for this life
            SaveProgress(); // v2.16 audit
            faintBusy = false;
            captureBusy = false;
            Debug.Log("[LaowuTrial] v2.13 cross faint done, veins on");
        }
    }
}
// v2.13 rebuild
