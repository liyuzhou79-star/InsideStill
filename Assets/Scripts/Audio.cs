using UnityEngine;

namespace LaowuTrial
{
    // v1.1 sound polish. Existing license-clean clips only, no new
    // assets, no creaky floor. Rules (DESIGN-CARD v1.1):
    // - Gameplay information sounds (her footsteps/breath, doors,
    //   triggers) are positional with per-type distance ranges and
    //   wall occlusion (muffled + quieter through walls, direction
    //   kept). Player steps are close-ear with left/right pan.
    // - BGM/ambient sit UNDER the information sounds and duck
    //   further when she is alert/chasing, when a scare trigger
    //   fires, in pause, and inside a hiding cabinet.
    // - Ghost breath: echo version = through a wall or far away,
    //   dry version = clear and close. The echo itself is the
    //   information; no text hint.
    public partial class Game
    {
        AudioSource ambLowSrc;      // low room-tone layer (ambient, offset+lowpassed)
        // v2.9 audit perf: pooled positional sources.
        readonly System.Collections.Generic.List<(AudioSource src, AudioLowPassFilter lp, float freeAt)> posPool
            = new System.Collections.Generic.List<(AudioSource, AudioLowPassFilter, float)>();
        AudioSource chaseBreathSrc; // player breathing loop while chased
        AudioLowPassFilter bgmLP, ambLP;
        float duckSmooth = 1f, ambDuckSmooth = 1f;
        float duckUntil = -1f, duckAmount = 0.15f;
        float gStepDist; int gStepIdx;
        bool audioInitDone; // v2.69
        Vector3 gPrevPos; bool gPrevInit;

        // Called from Awake after clips are loaded.
        void InitAudio()
        {
            if (audioInitDone) return; // v2.69 double lowpass/ambLow stack
            if (sfxSrc == null || breathSrc == null || bgmSrc == null
                || ambSrc == null) return; // v2.54
            audioInitDone = true;
            sfxSrc.volume = 1f;           // scales below are effective volumes
            sfxSrc.spatialBlend = 0f;
            breathSrc.volume = 0.75f;     // scare breathing, close to ear
            breathSrc.spatialBlend = 0f;
            bgmSrc.spatialBlend = 0f;
            ambSrc.spatialBlend = 0f;
            bgmLP = bgmSrc.gameObject.AddComponent<AudioLowPassFilter>();
            ambLP = ambSrc.gameObject.AddComponent<AudioLowPassFilter>();
            // v2.0.1: never let audio init kill Awake/UI again.
            if (bgmLP != null) bgmLP.cutoffFrequency = 22000f;
            if (ambLP != null) ambLP.cutoffFrequency = 22000f;

            // Third ambient layer: same Darkest Child clip started at a
            // different offset, pitched down and lowpassed into a deep
            // room tone under the piano + pad. No new asset.
            ambLowSrc = MakeSource(0.022f, true);
            if (ambLowSrc == null) return; // v2.69
            ambLowSrc.clip = ambSrc.clip;
            ambLowSrc.pitch = 0.75f;
            ambLowSrc.spatialBlend = 0f;
            var lowLP = ambLowSrc.gameObject.AddComponent<AudioLowPassFilter>();
            if (lowLP != null) lowLP.cutoffFrequency = 300f;
            if (ambLowSrc.clip != null)
            {
                if (ambLowSrc.clip.length > 90f) ambLowSrc.time = 73f;
                ambLowSrc.Play();
            }

            chaseBreathSrc = MakeSource(0f, true);
            if (chaseBreathSrc == null) return; // v2.69
            chaseBreathSrc.clip = breathingClip;
            chaseBreathSrc.pitch = 1.06f;
            chaseBreathSrc.spatialBlend = 0f;
            Debug.Log("[LaowuTrial] v1.1 audio init bgm=" + (bgmSrc.clip != null)
                + " amb=" + (ambSrc.clip != null)
                + " steps=" + (steps != null && steps.Length > 0 && steps[0] != null)); // v2.54
        }

        // Scare trigger fired: pull music/ambient down so the trigger
        // is never covered, then let UpdateAudio ease it back.
        void DuckFor(float seconds, float amount = 0.15f)
        {
            if (float.IsNaN(seconds) || float.IsNaN(amount)
                || float.IsInfinity(seconds) || float.IsInfinity(amount))
                return; // v2.69
            if (float.IsNaN(duckUntil)) duckUntil = -1f;
            if (float.IsNaN(duckAmount)) duckAmount = 0.15f;
            seconds = Mathf.Clamp(seconds, 0f, 30f);
            amount = Mathf.Clamp01(amount);
            if (Time.time < duckUntil) duckAmount = Mathf.Min(duckAmount, amount);
            else duckAmount = amount;
            duckUntil = Mathf.Max(duckUntil, Time.time + seconds);
        }

        // Every frame (menu/pause included): music levels, ducking,
        // cabinet muffle, chase breathing. Settings music volume
        // multiplies the base levels; master volume is AudioListener.
        void UpdateAudio()
        {
            if (bgmSrc == null || ambSrc == null) return; // v2.54
            // v2.69 NaN smooth/music-vol poisoned every volume forever
            if (float.IsNaN(duckSmooth) || float.IsInfinity(duckSmooth)) duckSmooth = 1f;
            if (float.IsNaN(ambDuckSmooth) || float.IsInfinity(ambDuckSmooth)) ambDuckSmooth = 1f;
            float musicVol = SafeFloat(setMusicVol, 1f, 0f, 1f);
            float dt = Mathf.Clamp(Time.unscaledDeltaTime, 0.0001f, 0.1f);
            if (float.IsNaN(dt)) dt = 0.016f;
            bool menuLike = state == State.Menu || state == State.Won
                || state == State.GameOver;
            float bgmBase = menuLike ? 0.55f : 0.38f; // v2.93 piano audible (was buried)
            float ambBase = menuLike ? 0.09f : 0.06f;
            float lowBase = menuLike ? 0.022f : 0.045f;

            float bgmDuck = 1f, ambDuck = 1f;
            if (state == State.Paused) { bgmDuck = 0.30f; ambDuck = 0.35f; }
            else if (state == State.Caught) { bgmDuck = 0.25f; ambDuck = 0.30f; }
            else if (state == State.Playing)
            {
                // The more alert she is, the more the music steps back;
                // in a chase her footsteps/breath/doors sit on top.
                bgmDuck = 1f - 0.45f * MaxGhostAlert(); // v2.18
                ambDuck = 1f - 0.30f * MaxGhostAlert();
                if (AnyGhostChase()) { bgmDuck = 0.22f; ambDuck = 0.40f; }
                if (Time.time < duckUntil)
                {
                    bgmDuck = Mathf.Min(bgmDuck, duckAmount);
                    ambDuck = Mathf.Min(ambDuck, Mathf.Max(duckAmount, 0.25f));
                }
                if (hidePhase == 2) { bgmDuck *= 0.35f; ambDuck *= 0.35f; }
            }
            // Fast attack (duck out of the way), slow release (no pumping).
            float kB = 1f - Mathf.Exp(-dt * (bgmDuck < duckSmooth ? 6f : 1.6f));
            float kA = 1f - Mathf.Exp(-dt * (ambDuck < ambDuckSmooth ? 6f : 1.6f));
            duckSmooth = Mathf.Lerp(duckSmooth, bgmDuck, kB);
            ambDuckSmooth = Mathf.Lerp(ambDuckSmooth, ambDuck, kA);

            bgmSrc.volume = bgmBase * musicVol * Mathf.Clamp01(duckSmooth); // v2.69
            // v2.93 piano must actually be heard: if it ever
            // stopped (intro pause race etc.) restart it.
            if (bgmSrc.clip != null && !bgmSrc.isPlaying
                && !introActive219) bgmSrc.Play();
            ambSrc.volume = ambBase * musicVol * Mathf.Clamp01(ambDuckSmooth);
            if (ambLowSrc != null)
                ambLowSrc.volume = lowBase * musicVol * Mathf.Clamp01(ambDuckSmooth);
            // Inside a cabinet the outside world is muffled, music too.
            float lpTarget = hidePhase == 2 ? 700f : 22000f;
            float kLp = 1f - Mathf.Exp(-dt * 5f);
            if (bgmLP != null) bgmLP.cutoffFrequency =
                Mathf.Lerp(bgmLP.cutoffFrequency, lpTarget, kLp);
            if (ambLP != null) ambLP.cutoffFrequency =
                Mathf.Lerp(ambLP.cutoffFrequency, lpTarget, kLp);

            // Chase breathing: quiet loop under her footsteps, louder
            // the closer she is. Stops when the chase breaks off.
            if (chaseBreathSrc != null && chaseBreathSrc.clip != null)
            {
                float target = 0f;
                // v2.77: no chase breathing over map/capture/faint
                if (state == State.Playing && !mapOpen
                    && !captureBusy && !faintBusy && !doorOpening
                    && ghostT != null && cc != null
                    && (AnyGhostChase() || booksGot >= 8))
                {
                    float d = NearestGhostDist(cc.transform.position); // v2.18
                    target = AnyGhostChase()
                        ? Mathf.Lerp(0.50f, 0.18f, Mathf.Clamp01(d / 14f))
                        : d < 13f ? Mathf.Lerp(0.34f, 0.10f, d / 13f) : 0f; // v2.6
                }
                float k = 1f - Mathf.Exp(-dt * 3f);
                if (float.IsNaN(chaseBreathSrc.volume)) chaseBreathSrc.volume = 0f; // v2.69
                if (float.IsNaN(target)) target = 0f;
                chaseBreathSrc.volume = Mathf.Lerp(chaseBreathSrc.volume, target, k);
                if (target > 0.01f && !chaseBreathSrc.isPlaying) chaseBreathSrc.Play();
                else if (target <= 0.01f && chaseBreathSrc.volume < 0.02f
                    && chaseBreathSrc.isPlaying) chaseBreathSrc.Stop();
            }
        }

        // Close-ear one-shot (player steps, UI-ish sounds). Pitch/pan
        // are set per call so a step can never colour the next sound.
        void PlaySfx(AudioClip clip, float vol, float pitch = 1f, float pan = 0f)
        {
            if (clip == null || sfxSrc == null) return;
            if (float.IsNaN(vol) || float.IsNaN(pitch) || float.IsNaN(pan)) return; // v2.54
            sfxSrc.pitch = Mathf.Clamp(pitch, 0.1f, 3f);
            sfxSrc.panStereo = Mathf.Clamp(pan, -1f, 1f);
            sfxSrc.PlayOneShot(clip, Mathf.Clamp01(vol));
        }

        // Player footsteps: crouch near-silent, sprint loudest (matches
        // how far she hears each), feet alternate left/right in pan.
        void PlayPlayerStep(bool crouching, bool sprinting)
        {
            if (steps == null || steps.Length == 0) return;
            stepIdx = ((stepIdx % 100000) + 100000) % 100000; // v2.54 wrap
            var clip = steps[stepIdx % steps.Length];
            float pan = (stepIdx % 2 == 0) ? -0.12f : 0.12f;
            stepIdx++;
            float vol = crouching ? 0.06f : sprinting ? 0.30f : 0.16f;
            PlaySfx(clip, vol, Random.Range(0.95f, 1.05f), pan);
        }

        // Walls/doors between camera and a sound. Hits right at the
        // source (the door panel itself) do not count.
        int OcclusionWalls(Vector3 pos)
        {
            if (camT == null || rayBuf == null) return 0; // v2.69
            if (float.IsNaN(pos.x) || float.IsNaN(pos.y) || float.IsNaN(pos.z))
                return 0; // v2.69 NaN raycast
            Vector3 from = camT.position;
            float dist = Vector3.Distance(from, pos);
            if (dist < 0.5f) return 0;
            int walls = 0;
            int hitCount = Physics.RaycastNonAlloc(from, (pos - from).normalized,
                rayBuf, dist);
            for (int hi = 0; hi < hitCount; hi++)
            {
                var hit = rayBuf[hi];
                if (hit.collider == null) continue; // v2.69
                if (hit.distance > dist - 0.35f) continue;
                string n = hit.collider.gameObject.name;
                if (n.StartsWith("Wall") || n.StartsWith("Door")
                    || n.StartsWith("Lintel") || n.StartsWith("B2Wall")
                    || n.StartsWith("B2Lintel") || n.StartsWith("B2HallDoorWall")
                    || n.StartsWith("B2Stair") || n == "Floor"
                    || n == "B2Floor" || n == "B2Ceil") // v3.14
                {
                    walls++;
                    if (walls >= 2) break;
                }
            }
            return walls;
        }

        // One-shot 3D sound from a place in the cellar. Occluded
        // sounds get quieter and muffled (lowpass) but keep their
        // direction; hiding in a cabinet adds one more layer.
        void PlayPositional(AudioClip clip, Vector3 pos, float vol,
            float minDist = 2f, float maxDist = 28f, float pitch = 1f,
            bool occlude = true)
        {
            if (clip == null) return;
            if (float.IsNaN(vol) || float.IsNaN(pitch)
                || float.IsInfinity(vol) || float.IsInfinity(pitch)) return; // v2.69
            if (float.IsNaN(pos.x) || float.IsNaN(pos.y) || float.IsNaN(pos.z)) return;
            if (float.IsNaN(minDist) || float.IsInfinity(minDist)) minDist = 2f;
            if (float.IsNaN(maxDist) || float.IsInfinity(maxDist)) maxDist = 28f;
            vol = Mathf.Clamp01(vol); pitch = Mathf.Clamp(pitch, 0.1f, 3f);
            minDist = Mathf.Clamp(minDist, 0.1f, 50f);
            maxDist = Mathf.Clamp(maxDist, minDist + 0.1f, 100f);
            int walls = occlude ? OcclusionWalls(pos) : 0;
            if (occlude && hidePhase == 2) walls = Mathf.Min(walls + 1, 2);
            float volScale = walls == 0 ? 1f : walls == 1 ? 0.55f : 0.30f;
            // v2.9 pooled source + its own lowpass (one per object).
            int slot = -1;
            for (int i = 0; i < posPool.Count; i++)
                // v2.77: pool clock is unscaled - clips keep
                // playing through pause/map while Time.time froze,
                // so slots stayed locked and sounds got dropped.
                if (posPool[i].src != null
                    && Time.unscaledTime >= posPool[i].freeAt
                    && !posPool[i].src.isPlaying) // v2.39
                { slot = i; break; }
            if (slot < 0) // v2.54 recycle a destroyed slot, else pool dies full
                for (int i = 0; i < posPool.Count; i++)
                    if (posPool[i].src == null)
                    {
                        var go2 = new GameObject("PositionalSound");
                        var s2 = go2.AddComponent<AudioSource>();
                        var lp2 = go2.AddComponent<AudioLowPassFilter>();
                        posPool[i] = (s2, lp2, 0f); slot = i; break;
                    }
            if (slot < 0 && posPool.Count < 14)
            {
                var go = new GameObject("PositionalSound");
                var s0 = go.AddComponent<AudioSource>();
                var lp0 = go.AddComponent<AudioLowPassFilter>();
                posPool.Add((s0, lp0, 0f));
                slot = posPool.Count - 1;
            }
            if (slot < 0) return; // pool busy: drop, never churn
            var entry = posPool[slot];
            var src = entry.src;
            src.transform.position = pos;
            src.clip = clip;
            src.volume = Mathf.Clamp01(vol * volScale);
            src.pitch = pitch;
            src.spatialBlend = 1f;
            src.minDistance = minDist;
            src.maxDistance = maxDist;
            src.rolloffMode = AudioRolloffMode.Logarithmic;
            src.dopplerLevel = 0f; src.reverbZoneMix = 0.6f; // v2.27 echo space
            src.spread = 10f;
            src.loop = false;
            if (entry.lp != null) entry.lp.cutoffFrequency =
                walls == 0 ? 22000f : walls == 1 ? 850f : 550f; // v2.39
            float clipLen = float.IsNaN(clip.length) || clip.length < 0f
                ? 1f : Mathf.Min(clip.length, 120f); // v2.69
            posPool[slot] = (src, entry.lp, // v2.77 unscaled
                Time.unscaledTime
                + clipLen / Mathf.Max(pitch, 0.1f) + 0.3f);
            src.Play();
        }

        // Ghost breath hearing design: through a wall (or far away) it
        // carries echo - muffled, distant, spatial. Clear and
        // echo-free means very close with nothing in between. The
        // echo itself is the information, no text hint. The echo/dry
        // choice IS the occlusion here, so no extra lowpass on top.
        void PlayGhostBreath(Vector3 pos)
        {
            if (camT == null) return; // v2.39
            float dist = Vector3.Distance(camT.position, pos);
            bool echo = OcclusionWalls(pos) > 0 || dist > 11f;
            float vol = echo ? 1.0f : 0.9f;
            if (hidePhase == 2) vol *= 0.6f; // heard through cabinet doors
            PlayPositional(echo ? ghostEchoClip : ghostDryClip, pos, vol,
                2.5f, 26f, 1f, false);
        }

        // Her footsteps: same Kenney clips as the player's but pitched
        // down (heavier, tellable apart), from her feet, eating wall
        // occlusion. Patrol is soft, a chase is loud and faster.
        // Called at the end of UpdateGhost after she has moved.
        void UpdateGhostAudio()
        {
            if (ghostT == null || steps == null || steps.Length == 0) return;
            if (float.IsNaN(gStepDist) || float.IsInfinity(gStepDist)) gStepDist = 0f; // v2.69
            if (float.IsNaN(gSpeed)) return;
            Vector3 pos = ghostT.position;
            if (float.IsNaN(pos.x) || float.IsNaN(pos.z)) return; // v2.69
            if (!gPrevInit) { gPrevPos = pos; gPrevInit = true; return; }
            Vector3 delta = pos - gPrevPos;
            delta.y = 0f;
            gPrevPos = pos;
            if (delta.magnitude > 2.5f) { gStepDist = 0f; return; } // v2.54 teleport/reset: no phantom step
            if (state != State.Playing || gSpeed < 0.3f) return;
            gStepDist += delta.magnitude;
            bool chase = gState == GhostState.Chase;
            float stride = chase ? 1.9f
                : gState == GhostState.Patrol ? 1.4f : 1.6f;
            if (gStepDist < stride) return;
            gStepDist = 0f;
            if (cc != null
                && Vector3.Distance(pos, cc.transform.position) > 24f) return;
            gStepIdx = ((gStepIdx % 100000) + 100000) % 100000; // v2.54
            var clip = steps[gStepIdx++ % steps.Length];
            float vol = chase ? 0.65f
                : gState == GhostState.Patrol ? 0.35f : 0.45f;
            PlayPositional(clip, pos + Vector3.up * 0.15f, vol,
                1.2f, chase ? 20f : 16f, Random.Range(0.78f, 0.88f));
        }
    }
}
