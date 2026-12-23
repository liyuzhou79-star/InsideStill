using System.Collections;
using UnityEngine;
using UnityEngine.UI;

namespace LaowuTrial
{
    // v2.19 Tuxun intro, native UI replication of intro v10 (10s).
    // Order: Unity official splash (ProjectSettings, retained) ->
    // this animation -> main menu (already staged behind black).
    // Layers are the connected-component letter strokes of the
    // approved logo (T/u1/x/u2/n/underline), never a vertical cut.
    // Timing/curves copied from render_v10.py: sound over black
    // 0-1.1, x rush 1.10-1.35 (ease-in, velocity building), brake
    // cliff at 1.35, damped creep 1.35-4.85, Tu slide 3.7-5.3 no
    // bounce, touch 4.9 u/un fade + TX converge 4.9-6.7, TX hold
    // 6.7-8.2, TX fade 8.2-9.7, black tail to menu.
    // Bottom-center small Unity icon (official mark file shipped
    // with Unity itself, not redrawn) fades with the animation.
    public partial class Game
    {
        static bool introPlayed219;
        bool introActive219, introSkip219; // v2.91 back key skips, never quits

        // layer boxes in approved-logo source coords (2192x976)
        static readonly float[][] IntroBoxes =
        {
            new float[] { 675, 294, 1072, 690 },   // T
            new float[] { 883, 433, 1044, 581 },   // u1
            new float[] { 1018, 380, 1215, 584 },  // x
            new float[] { 1176, 444, 1319, 583 },  // u2
            new float[] { 1303, 430, 1528, 583 },  // n
            new float[] { 866, 585, 1507, 627 },   // underline
        };

        void PlayIntro219()
        {
            if (introPlayed219) return;
            introPlayed219 = true;
            StartCoroutine(IntroRoutine219());
        }

        static float Clamp01(float v) => // v2.71 NaN easing = NaN scale
            float.IsNaN(v) || float.IsInfinity(v) ? 0f : Mathf.Clamp01(v);
        static float EaseOutQuint(float t) => 1f - Mathf.Pow(1f - t, 5f);
        static float EaseOutCubic(float t) => 1f - Mathf.Pow(1f - t, 3f);
        static float EaseInOut(float t) => t * t * (3f - 2f * t);

        IEnumerator IntroRoutine219()
        {
            var canvas = GameObject.Find("Canvas");
            if (canvas == null) yield break;
            const float S = 1080f / 976f;
            const float OX = (1920f - 2192f * S) / 2f;
            var logoX = new Vector2(981.0f, 542.2f); // x centre, canvas px

            var overlay = new GameObject("Intro219", typeof(RectTransform), typeof(Image));
            overlay.transform.SetParent(canvas.transform, false);
            var ort = overlay.GetComponent<RectTransform>();
            ort.anchorMin = Vector2.zero; ort.anchorMax = Vector2.one;
            ort.offsetMin = ort.offsetMax = Vector2.zero;
            var bg = overlay.GetComponent<Image>();
            bg.color = Color.black; bg.raycastTarget = true;
            overlay.transform.SetAsLastSibling();

            // group parents: xun scales/rotates about the x centre,
            // Tu slides as one piece.
            RectTransform MakeGroup(string name, Vector2 centreCanvas)
            {
                var g = new GameObject(name, typeof(RectTransform));
                g.transform.SetParent(overlay.transform, false);
                var rt = g.GetComponent<RectTransform>();
                rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
                rt.sizeDelta = Vector2.zero;
                rt.anchoredPosition = new Vector2(centreCanvas.x - 960f, 540f - centreCanvas.y);
                return rt;
            }
            var xunG = MakeGroup("IntroXun", logoX);
            var tuG = MakeGroup("IntroTu", new Vector2(960f, 540f));

            var imgs = new Image[6];
            int layersLoaded = 0; // v2.58
            for (int i = 0; i < 6; i++)
            {
                var tex = Resources.Load<Texture2D>("Intro/layer" + i);
                if (tex == null) continue;
                var go = new GameObject("IntroLayer" + i, typeof(RectTransform), typeof(Image));
                bool xun = i >= 2;
                go.transform.SetParent(xun ? xunG : tuG, false);
                var rt = go.GetComponent<RectTransform>();
                float[] b = IntroBoxes[i];
                float w = (b[2] - b[0]) * S, h = (b[3] - b[1]) * S;
                float cx = OX + (b[0] + b[2]) / 2f * S;
                float cy = (b[1] + b[3]) / 2f * S;
                rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
                rt.sizeDelta = new Vector2(w, h);
                Vector2 pivot = xun ? logoX : new Vector2(960f, 540f);
                rt.anchoredPosition = new Vector2(cx - pivot.x, pivot.y - cy);
                var img = go.GetComponent<Image>();
                img.sprite = Sprite.Create(tex, new Rect(0, 0, tex.width, tex.height),
                    new Vector2(0.5f, 0.5f), 100f);
                img.raycastTarget = false;
                imgs[i] = img; layersLoaded++; // v2.58
            }

            // v2.58: no layers = no intro; never black-block the
            // staged menu for 10s over missing resources.
            if (layersLoaded == 0)
            {
                Destroy(overlay);
                Debug.LogError("[LaowuTrial] v2.58 intro layers missing, skipped");
                yield break;
            }

            // bottom-centre Unity official icon, small, fades along
            Image unityIcon = null;
            var iconTex = Resources.Load<Texture2D>("Intro/unity-icon");
            if (iconTex != null)
            {
                var go = new GameObject("IntroUnityIcon", typeof(RectTransform), typeof(Image));
                go.transform.SetParent(overlay.transform, false);
                var rt = go.GetComponent<RectTransform>();
                rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0f);
                rt.anchoredPosition = new Vector2(0f, 64f);
                rt.sizeDelta = new Vector2(72f, 72f);
                unityIcon = go.GetComponent<Image>();
                unityIcon.sprite = Sprite.Create(iconTex,
                    new Rect(0, 0, iconTex.width, iconTex.height),
                    new Vector2(0.5f, 0.5f), 100f);
                unityIcon.raycastTarget = false;
            }

            // audio: stretched Epic Whoosh, sound first over black,
            // peak on the 1.35s brake (baked into intro-whoosh.wav)
            var clip = Resources.Load<AudioClip>("Audio/intro-whoosh");
            AudioSource src = null;
            if (clip != null)
            {
                src = MakeSource(0.9f, false);
                src.clip = clip; src.Play();
            }
            // v2.58: only resume what was actually playing.
            bool bgmWas = bgmSrc != null && bgmSrc.isPlaying;
            bool ambWas = ambSrc != null && ambSrc.isPlaying;
            bool lowWas = ambLowSrc != null && ambLowSrc.isPlaying; // v3.21
            bool dripWas = dripSrc != null && dripSrc.isPlaying; // v3.21
            if (bgmSrc != null) bgmSrc.Pause();
            if (ambSrc != null) ambSrc.Pause();
            if (ambLowSrc != null) ambLowSrc.Pause(); // v3.21
            if (dripSrc != null) dripSrc.Pause(); // v3.21

            float t0 = Time.realtimeSinceStartup;
            bool skipped = false;
            introActive219 = true; introSkip219 = false; // v2.91
            while (true)
            {
                if (overlay == null || xunG == null || tuG == null)
                    break; // v2.58 destroyed mid-intro: safe exit
                float t = Time.realtimeSinceStartup - t0;
                if (t > 0.5f && (Input.GetMouseButtonDown(0) || Input.touchCount > 0
                    || introSkip219)) // v2.91
                    skipped = true;
                if (skipped || t >= 10.0f) break;

                float fadeOp = 1f - EaseInOut(Clamp01((t - 4.90f) / 1.80f));
                float finalOp = 1f - EaseInOut(Clamp01((t - 8.20f) / 1.50f));
                float cu = EaseInOut(Clamp01((t - 4.90f) / 1.80f));

                // xun group
                if (t < 1.10f) { xunG.gameObject.SetActive(false); }
                else
                {
                    xunG.gameObject.SetActive(true);
                    float k, angle; Vector2 pc;
                    if (t < 1.35f)
                    {
                        float u = Clamp01((t - 1.10f) / 0.25f);
                        k = 30f - 18f * u * u;
                        float s = 0.10f * u * u;
                        pc = new Vector2(960f + (logoX.x - 960f) * s,
                                         540f + (logoX.y - 540f) * s);
                        angle = -7f + 4.5f * u * u;
                    }
                    else if (t < 4.85f)
                    {
                        float v = Clamp01((t - 1.35f) / 3.50f);
                        k = 1f + 11f * Mathf.Pow(1f - v, 3f);
                        float s = 0.10f + 0.90f * EaseOutQuint(v);
                        pc = new Vector2(960f + (logoX.x - 960f) * s,
                                         540f + (logoX.y - 540f) * s);
                        angle = -2.5f * (1f - v) * (1f - v);
                    }
                    else { k = 1f; pc = logoX; angle = 0f; }
                    pc = new Vector2(pc.x + 92.09f * cu, pc.y - 2f * cu);
                    xunG.anchoredPosition = new Vector2(pc.x - 960f, 540f - pc.y);
                    xunG.localScale = new Vector3(k, k, 1f);
                    xunG.localRotation = Quaternion.Euler(0f, 0f, angle);
                }

                // Tu group: early slide from left, no bounce
                if (t < 3.70f) { tuG.gameObject.SetActive(false); }
                else
                {
                    tuG.gameObject.SetActive(true);
                    float u = Clamp01((t - 3.70f) / 1.60f);
                    float dx = -840f * (1f - EaseOutQuint(u)) + 242.09f * cu;
                    float dy = -4f * cu;
                    tuG.anchoredPosition = new Vector2(dx, -dy);
                    tuG.localRotation = Quaternion.Euler(0f, 0f,
                        -1.6f * (1f - EaseOutCubic(u)));
                }

                for (int i = 0; i < 6; i++)
                {
                    if (imgs[i] == null) continue;
                    float a = (i == 0 || i == 2) ? finalOp : fadeOp;
                    imgs[i].color = new Color(1f, 1f, 1f, a);
                }
                if (unityIcon != null)
                {
                    float a = Clamp01(t / 1.10f) * finalOp;
                    unityIcon.color = new Color(1f, 1f, 1f, a);
                }
                // black tail fades into the menu
                float bgA = 1f - EaseInOut(Clamp01((t - 9.70f) / 0.30f));
                bg.color = new Color(0f, 0f, 0f, bgA);
                yield return null;
            }

            introActive219 = false; introSkip219 = false; // v2.91
            if (src != null) { src.Stop(); Destroy(src.gameObject); }
            if (overlay != null) Destroy(overlay); // v2.58
            if (bgmWas && bgmSrc != null && bgmSrc.clip) bgmSrc.UnPause();
            if (ambWas && ambSrc != null && ambSrc.clip) ambSrc.UnPause();
            if (lowWas && ambLowSrc != null && ambLowSrc.clip) ambLowSrc.UnPause(); // v3.21
            if (dripWas && dripSrc != null && dripSrc.clip && menuStaged) dripSrc.UnPause(); // v3.21
            Debug.Log("[LaowuTrial] v2.19 intro done skipped=" + skipped);
        }
    }
}
