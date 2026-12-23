using UnityEngine.UI;
using UnityEngine;
namespace LaowuTrial
{
    // v2.95 look-back mode: she does not patrol. She appears
    // behind you / at a corner as you turn, freezes staring,
    // camera is pulled to her face; look away fast or die.
    public partial class Game
    {
        bool lookBack; Text lookBackLabel;
        bool lbActive; float lbNextAt = -1f, lbStare, lbAway;
        bool lbSeen; float lbAge, lbSide; // v2.96
        float lbSwipe; Camera lbCam; // v3.40 swipe speed deg/s
        float lbPrevYaw; bool lbVeins; AudioSource lbSrc; float lbFade=-1f;
        void ToggleLookBack()
        {
            lookBack = !lookBack;
            PlayerPrefs.SetInt("laowu_lookback", lookBack ? 1 : 0);
            PlayerPrefs.Save(); RefreshLookBackLabel();
            if (!lookBack)
            {
                if (lbActive) lbFade = 0f;
                EndLookBack(true);
                if (Ghost2On) ghost2Snap.ghostT.gameObject.SetActive(true);
            }
            Debug.Log("[LaowuTrial] v2.95 lookBack=" + lookBack);
        }
        void RefreshLookBackLabel()
        {
            if (lookBackLabel == null) return;
            lookBackLabel.text = "回头模式：" + (lookBack ? "开" : "关");
            lookBackLabel.color = lookBack
                ? new Color(0.95f, 0.45f, 0.40f)
                : new Color(0.92f, 0.90f, 0.85f);
        }
        void EndLookBack(bool restoreGhost)
        {
            lbActive = false; lbStare = 0f; lbAway = 0f; lbVeins = false;
            lbSeen = false; lbAge = 0f; lbSide = 0f; // v2.96
            lbNextAt = Time.time + Random.Range(16f, 30f);
            if (ghostT != null)
                ghostT.gameObject.SetActive(restoreGhost);
        }
        // Called from UpdateGhosts instead of patrol AI.
        void UpdateLookBack(Vector3 p)
        {
            float dt = Time.deltaTime;
            // v2.96: second ghost never stands frozen in look-back.
            if (Ghost2On && ghost2Snap.ghostT.gameObject.activeSelf
                && activeGhostIdx == 0)
                ghost2Snap.ghostT.gameObject.SetActive(false);
            if (lbFade >= 0f && lbSrc != null)
            {
                lbFade += dt;
                float k = Mathf.Clamp01(lbFade / 1.4f);
                lbSrc.pitch = Mathf.Lerp(1.25f, 0.55f, k);
                lbSrc.volume = Mathf.Lerp(0.85f, 0f, k);
                if (k >= 1f) { lbSrc.Stop(); lbFade = -1f; }
            }
            if (ghostT == null || cc == null || captureBusy
                || faintBusy || state != State.Playing) return;
            if (lbActive && (mapOpen || hidePhase != 0 || doorOpening)) // v3.05
            { EndLookBack(false); return; } // v2.96 no frozen stare
            float turnRate = dt > 0f
                ? Mathf.Abs(Mathf.DeltaAngle(lbPrevYaw, yaw)) / dt : 0f;
            lbPrevYaw = yaw;
            if (!lbActive)
            {
                if (ghostT.gameObject.activeSelf)
                    ghostT.gameObject.SetActive(false);
                if (lbNextAt < 0f)
                    lbNextAt = Time.time + Random.Range(10f, 18f);
                bool due = Time.time >= lbNextAt;
                bool turning = turnRate > 55f && Time.time >= lbNextAt - 6f;
                if ((due || turning) && hidePhase == 0 && !mapOpen
                    && !doorOpening && !InSpawnZone(p)
                    && Time.time - playStartTime >= Diff.graceSeconds) // v3.17
                    SpawnLookBack(p);
                return;
            }
            // Frozen stare: face player, body sway/twitch only.
            Vector3 toP = p - ghostT.position; toP.y = 0f;
            if (toP.sqrMagnitude > 0.01f)
            {
                gYaw = Mathf.Atan2(toP.x, toP.z) * Mathf.Rad2Deg;
                ghostT.rotation = Quaternion.Euler(0f, gYaw, 0f);
            }
            UpdateGhostBody(dt);
            Vector3 toG = (ghostT.position + Vector3.up * 1.75f)
                - camT.position;
            float ang = Vector3.Angle(camT.forward, toG);
            lbAge += dt; // v2.96
            lbSwipe *= Mathf.Exp(-6f * dt); // v3.40 decay
            // v3.05 stare/pull need real line of sight: rounding
            // a wall breaks it (vanish + cooldown), never a
            // through-wall stare kill.
            bool los = !SightBlocked(camT.position,
                ghostT.position + Vector3.up * 1.6f, ghostT);
            // v3.40: ANYWHERE on screen counts. Viewport test,
            // not a centre cone: edge-of-screen sighting still
            // triggers scream/veins and the camera yank.
            if (lbCam == null) lbCam = camT.GetComponent<Camera>();
            Vector3 vp = lbCam != null
                ? lbCam.WorldToViewportPoint(
                    ghostT.position + Vector3.up * 1.6f)
                : Vector3.zero;
            bool onScreen = lbCam != null && vp.z > 0f
                && vp.x > -0.08f && vp.x < 1.08f
                && vp.y > -0.08f && vp.y < 1.08f;
            if (!lbSeen && onScreen && los)
            {
                lbSeen = true;
                if (lbSrc != null)
                {
                    lbSrc.transform.position =
                        ghostT.position + Vector3.up * 1.6f;
                    lbSrc.clip = screamClip; lbSrc.pitch = 1.25f;
                    lbSrc.volume = 0.85f; lbFade = -1f; lbSrc.Play();
                }
            }
            if ((!lbSeen && lbAge > 7f) || toG.magnitude > 11f)
            { EndLookBack(false); return; }
            if (lbSeen && !los)
            { lbFade = 0f; EndLookBack(false); return; }
            lbVeins = lbSeen && onScreen && los;
            if (lbSeen && los && ang < 75f)
            {
                // v3.40 forcible pull to her face from anywhere
                // on screen. Pull starts 90deg/s and strengthens
                // with stare: a gentle swipe (<pull) is dragged
                // back to her; only a fast forceful swipe
                // (>280deg/s) can break past 55deg and escape.
                lbStare += dt * (ang < 35f ? 1f : 0.45f);
                lbAway = 0f; lbSide = 0f;
                float targetYaw = Mathf.Atan2(toG.x, toG.z)
                    * Mathf.Rad2Deg;
                float pull = Mathf.Min(220f,
                    90f + lbStare * 80f) * dt;
                yaw = Mathf.MoveTowardsAngle(yaw, targetYaw, pull);
                float targetPitch = -Mathf.Atan2(toG.y,
                    new Vector2(toG.x, toG.z).magnitude)
                    * Mathf.Rad2Deg;
                pitch = Mathf.MoveTowards(pitch,
                    Mathf.Clamp(targetPitch, -60f, 60f), pull * 0.7f);
                if (lbStare >= 2.2f)
                {
                    lbActive = false; lbVeins = false;
                    lbNextAt = Time.time + Random.Range(16f, 30f);
                    ghostT.gameObject.SetActive(true);
                    OnPlayerCaught(false); // stared too long: die
                }
            }
            else if (lbSeen && ang > 55f
                && (lbSwipe > 280f || ang > 85f))
            {
                lbFade = 0f; // scream glides down, not cut
                EndLookBack(false); // fast swipe escaped: vanish
            }
            else if (lbSeen)
            {
                lbSide += dt; // off-screen stall cannot camp her
                if (lbSide > 1.2f) { lbFade = 0f; EndLookBack(false); }
            }
        }
        void SpawnLookBack(Vector3 p)
        {
            // Behind the player (look-back) or ahead at a turn,
            // 3.2-4.5m, clear of walls, same floor.
            for (int i = 0; i < 8; i++)
            {
                float a = (yaw + (Random.value < 0.22f ? Random.Range(50f, 80f) * (Random.value < 0.5f ? -1f : 1f) : 180f + Random.Range(-35f, 35f)))
                    * Mathf.Deg2Rad;
                float d = Random.Range(3f, 6f);
                Vector3 pos = new Vector3(p.x + Mathf.Sin(a) * d,
                    p.y - 1.62f, p.z + Mathf.Cos(a) * d);
                if (playerFloor == 2) pos.y = B2FloorY;
                else pos.y = 0f;
                // Valid spot only: floor below, not inside a
                // wall/furniture, clear LOS from player.
                if (!Physics.Raycast(pos + Vector3.up * 0.5f,
                        Vector3.down, 1.2f, ~0,
                        QueryTriggerInteraction.Ignore)) continue;
                if (Physics.CheckSphere(pos + Vector3.up * 1.1f, 0.38f,
                        ~0, QueryTriggerInteraction.Ignore)) continue;
                Vector3 eye = p + Vector3.up * 0.1f;
                if (Physics.Raycast(eye,
                        (pos + Vector3.up * 1.6f - eye).normalized,
                        d - 0.5f, ~0,
                        QueryTriggerInteraction.Ignore)) continue;
                ghostT.position = pos;
                ghostT.gameObject.SetActive(true);
                lbActive = true; lbStare = 0f; lbAway = 0f;
                lbSeen = false; lbAge = 0f; lbSide = 0f;
                if (lbSrc == null)
                {
                    var so = new GameObject("LookBackScream");
                    so.transform.SetParent(transform, false);
                    lbSrc = so.AddComponent<AudioSource>();
                    lbSrc.spatialBlend = 1f; lbSrc.minDistance = 3f;
                    lbSrc.maxDistance = 30f;
                }
                // v2.96 silent spawn; scream starts on first sight.
                Debug.Log("[LaowuTrial] v2.95 lookback appear at " + pos);
                return;
            }
            lbNextAt = Time.time + 5f;
        }
    }
}
