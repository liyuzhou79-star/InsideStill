using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace LaowuTrial
{
    // v2.14 noise lures: metal trash cans + radio.
    // Trash can: Poly Haven metal_trash_can (CC0); knock sounds
    // TRP 717566 (CC0) cropped to 6, cycled 1-6. Player knocks
    // it over, she never does; she heads to the sound from
    // anywhere at normal speed. Resets upright after 1 minute
    // only while the player is away.
    // Radio: Poly Haven boombox (CC0) on the SouthMid table;
    // player opening that room's door lights the dial and plays
    // a ~15s muffled 1938 War of the Worlds news clip (public
    // domain, archive.org), once per run. Ghost opening the
    // door never triggers it.
    public partial class Game
    {
        class TrashState
        {
            public Transform root;
            public Vector3 homePos;
            public Quaternion homeRot;
            public bool down, animating;
            public float downAt, awaySince = -1f;
        }
        readonly List<TrashState> trashCans = new List<TrashState>();
        AudioClip[] trashClips;
        int trashClipIdx;
        GameObject radioGo;
        Light radioGlow;
        bool radioDone;
        float radioHeartUntil = -1f;
        Vector3 radioPos;

        void InitNoise()
        {
            foreach (var go in allObjects)
            {
                if (go.name.StartsWith("TrashCan_"))
                    trashCans.Add(new TrashState
                    {
                        root = go.transform,
                        homePos = go.transform.position,
                        homeRot = go.transform.rotation,
                    });
                if (go.name == "RadioBoombox")
                {
                    radioGo = go;
                    radioPos = go.transform.position;
                    var glow = new GameObject("RadioGlow");
                    glow.transform.SetParent(go.transform, false);
                    glow.transform.localPosition = new Vector3(0f, 0.25f, 0f);
                    radioGlow = glow.AddComponent<Light>();
                    radioGlow.type = LightType.Point;
                    radioGlow.color = new Color(1f, 0.75f, 0.4f);
                    radioGlow.range = 3.2f;
                    radioGlow.intensity = 0f;
                    radioGlow.shadows = LightShadows.None;
                }
            }
            trashClips = new AudioClip[6];
            for (int i = 0; i < 6; i++)
                trashClips[i] = Resources.Load<AudioClip>("Audio/trash" + (i + 1));
            Debug.Log("[LaowuTrial] v2.14 trashCans=" + trashCans.Count
                + " radio=" + (radioGo != null));
        }

        // She heads to an exact sound position from anywhere, at
        // her normal investigate speed (pathing, no teleport).
        void GhostLure(Vector3 pos)
        {
            GhostLureOne(pos);
            if (Ghost2On && activeGhostIdx == 0)
            { SwapGhosts(); GhostLureOne(pos); SwapGhosts(); } // v2.18 both converge
        }

        void GhostLureOne(Vector3 pos)
        {
            if (ghostT == null || ModGhostIgnore) return;
            if (gState == GhostState.Chase) return;
            // v2.16 audit: grace + do not steal cabinet check
            bool grace = playStartTime >= 0f
                && Time.time - playStartTime < Diff.graceSeconds;
            if (grace) return;
            if (gState == GhostState.CheckCabinet)
            { gLastKnown = pos; gHasLastKnown = true; return; }
            gLastKnown = pos; gHasLastKnown = true;
            gAlert = Mathf.Max(gAlert, 0.8f);
            gState = GhostState.Investigate;
            SetPathTo(pos);
        }

        void GhostBreathTwice()
        {
            StartCoroutine(BreathTwiceRoutine());
        }
        IEnumerator BreathTwiceRoutine()
        {
            if (ghostT != null)
                PlayGhostBreath(ghostT.position + Vector3.up * 1.65f);
            if (Ghost2On)
                PlayGhostBreath(ghost2Snap.ghostT.position + Vector3.up * 1.65f);
            yield return new WaitForSeconds(2.6f);
            if (ghostT != null && state == State.Playing)
                PlayGhostBreath(ghostT.position + Vector3.up * 1.65f);
        }

        void UpdateNoise()
        {
            if (state != State.Playing || cc == null) return;
            Vector3 p = cc.transform.position;
            foreach (var t in trashCans)
            {
                if (!t.down && !t.animating && hidePhase == 0)
                {
                    float d = Vector3.Distance(p, t.root.position);
                    if (d < 1.02f) // v2.16 audit: twin-can long axis reachable
                        StartCoroutine(KnockTrash(t, p));
                }
                else if (t.down && !t.animating)
                {
                    // Reset after 1 minute away; returning cancels
                    // the timer, leaving restarts the full minute.
                    float d = Vector3.Distance(p, t.homePos);
                    if (d < 6f) t.awaySince = -1f;
                    else
                    {
                        if (t.awaySince < 0f) t.awaySince = Time.time;
                        else if (Time.time - t.awaySince >= 60f)
                        {
                            t.root.position = t.homePos;
                            t.root.rotation = t.homeRot;
                            t.down = false; t.awaySince = -1f;
                            Debug.Log("[LaowuTrial] v2.14 trash reset");
                        }
                    }
                }
            }
        }

        IEnumerator KnockTrash(TrashState t, Vector3 playerPos)
        {
            t.animating = true; t.down = true; t.downAt = Time.time;
            Vector3 away = t.root.position - playerPos;
            away.y = 0f;
            if (away.sqrMagnitude < 0.001f) away = Vector3.forward;
            away.Normalize();
            Vector3 axis = Vector3.Cross(Vector3.up, away);
            Vector3 startPos = t.root.position;
            Quaternion startRot = t.root.rotation;
            float rollDist = Random.Range(0.55f, 0.95f);
            // v2.16 audit: do not roll through walls/furniture
            if (Physics.Raycast(startPos + Vector3.up * 0.35f, away,
                    out var rollHit, rollDist + 0.35f)
                && rollHit.collider != cc)
                rollDist = Mathf.Max(0.12f, rollHit.distance - 0.35f);
            // Sound + prompt + lure at the knock moment.
            var clip = trashClips[trashClipIdx % 6];
            trashClipIdx++;
            PlayPositional(clip, startPos + Vector3.up * 0.4f,
                0.95f, 3f, 30f);
            ShowHint("她好像...发现了啊！", 3f);
            GhostLure(startPos);
            GhostBreathTwice();
            Debug.Log("[LaowuTrial] v2.14 trash knocked clip="
                + (trashClipIdx % 6 + 1));
            float dur = 0.85f, e = 0f;
            while (e < dur)
            {
                e += Time.deltaTime;
                float k = Mathf.Clamp01(e / dur);
                float ease = 1f - Mathf.Pow(1f - k, 3f); // decel
                float ang = ease * 88f;
                t.root.rotation = Quaternion.AngleAxis(ang, axis) * startRot;
                Vector3 pos = startPos + away * (rollDist * ease);
                // Keep the can resting on the floor: lift by the
                // tip arc, settle at lying height, never sink.
                pos.y = startPos.y + Mathf.Sin(ease * Mathf.PI) * 0.10f
                    + ease * 0.20f; // v2.16 audit: lying radius, no sink
                t.root.position = pos;
                yield return null;
            }
            t.animating = false;
        }

        // v2.16 audit: entering SouthMid also triggers (she may
        // have opened the door first); ghost opening never does.
        void UpdateRadioEnter(Vector3 p)
        {
            if (radioDone || radioGo == null || playerFloor != 1) return;
            if (Vector3.Distance(p, radioPos) < 3.2f)
            {
                radioDone = true;
                SaveProgress();
                StartCoroutine(RadioRoutine());
            }
        }
        // Player opened a room door: radio room check.
        void OnPlayerOpenedDoor(Vector3 doorPos)
        {
            if (radioDone || radioGo == null) return;
            if (Vector3.Distance(doorPos, radioPos) > 9f) return;
            radioDone = true;
            SaveProgress(); // v2.16 audit: once per run survives continue
            StartCoroutine(RadioRoutine());
        }

        IEnumerator RadioRoutine()
        {
            ShowHint("该死的！为什么这东西会这样", 3.5f);
            radioHeartUntil = Time.time + 18f;
            GhostLure(radioPos);
            GhostBreathTwice();
            var clip = Resources.Load<AudioClip>("Audio/radio-news");
            if (clip != null)
                PlayPositional(clip, radioPos + Vector3.up * 0.2f,
                    0.9f, 2.5f, 26f);
            Debug.Log("[LaowuTrial] v2.14 radio triggered");
            float e = 0f;
            while (e < 15f)
            {
                e += Time.deltaTime;
                if (radioGlow != null)
                    radioGlow.intensity = 2.2f
                        + Mathf.PerlinNoise(Time.time * 7f, 0f) * 1.4f;
                yield return null;
            }
            if (radioGlow != null) radioGlow.intensity = 0f;
            // She keeps heading here at normal speed after it stops.
            GhostLure(radioPos);
        }
    }
}
