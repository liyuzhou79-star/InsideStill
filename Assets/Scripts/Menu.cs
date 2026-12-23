using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace LaowuTrial
{
    // v1.0 main menu / difficulty select / settings / save / about /
    // pause. No new assets: plain UI over the existing cellar, font
    // is the Unity built-in one (Chinese via system fallback, as in
    // 0.9). Difficulty uses the exact v0.9 DifficultyPresets table.
    public partial class Game
    {
        // ---------- settings (persisted, applied live) ----------
        static readonly string[] QualityNames = { "流畅", "均衡", "精美" }; // v2.40
        int setFpsCap = 60;
        float setSens = 1f; int setQuality = 1; // v2.26 0流畅1均衡2精美          // look sensitivity multiplier
        float setMasterVol = 1f;
        float setMusicVol = 1f;
        float setFlashIntensity = 55f;
        float setFlashRange = 20f;
        float setFlashAngle = 58f;
        bool setFlashDefaultOn = true;

        // v2.62: Mathf.Clamp(NaN) is NaN - corrupt prefs must
        // be sanitized BEFORE clamping or they poison look/mix.
        static float SafeFloat(float v, float fallback, float lo, float hi)
            => float.IsNaN(v) || float.IsInfinity(v)
                ? fallback : Mathf.Clamp(v, lo, hi);

        void LoadSettings()
        {
            setFpsCap = PlayerPrefs.GetInt("laowu_fps_cap", 60);
            // v2.0 audit: only the four offered caps are legal; a
            // corrupt value must not reach targetFrameRate.
            if (setFpsCap != 30 && setFpsCap != 60 && setFpsCap != 90 && setFpsCap != 120)
                setFpsCap = 60;
            setSens = SafeFloat(PlayerPrefs.GetFloat("laowu_sens", 1f), 1f, 0.5f, 2f); setQuality = Mathf.Clamp(PlayerPrefs.GetInt("laowu_quality",1),0,2);
            setMasterVol = SafeFloat(PlayerPrefs.GetFloat("laowu_vol_master", 1f), 1f, 0f, 1f); // v2.62
            setMusicVol = SafeFloat(PlayerPrefs.GetFloat("laowu_vol_music", 1f), 1f, 0f, 1f);
            setFlashIntensity = SafeFloat(PlayerPrefs.GetFloat("laowu_flash_intensity", 55f), 55f, 20f, 95f);
            setFlashRange = SafeFloat(PlayerPrefs.GetFloat("laowu_flash_range", 20f), 20f, 10f, 30f);
            setFlashAngle = SafeFloat(PlayerPrefs.GetFloat("laowu_flash_angle", 58f), 58f, 38f, 78f);
            setFlashDefaultOn = PlayerPrefs.GetInt("laowu_flash_default", 1) != 0;
            selectedDifficulty = Mathf.Clamp(
                PlayerPrefs.GetInt("laowu_difficulty", 1), 0, DifficultyPresets.Length - 1);
            LoadMapSelect(); // v1.8
            LoadMod(); // v2.11
            RefreshSaveInfo();
        }

        float settingsSaveAt = -1f; // v2.43 slider-save debounce
        void PersistSettingsSoon()
        { settingsSaveAt = Time.unscaledTime + 0.6f; }
        void FlushSettingsSave()
        {
            if (settingsSaveAt < 0f
                || Time.unscaledTime < settingsSaveAt) return;
            settingsSaveAt = -1f;
            ApplySettings(true);
        }
        void ApplySettings(bool persist)
        {
            // v2.62: sanitize again at apply/persist time (slider
            // callbacks write these fields directly).
            setSens = SafeFloat(setSens, 1f, 0.5f, 2f);
            setMasterVol = SafeFloat(setMasterVol, 1f, 0f, 1f);
            setMusicVol = SafeFloat(setMusicVol, 1f, 0f, 1f);
            setFlashIntensity = SafeFloat(setFlashIntensity, 55f, 20f, 95f);
            setFlashRange = SafeFloat(setFlashRange, 20f, 10f, 30f);
            setFlashAngle = SafeFloat(setFlashAngle, 58f, 38f, 78f);
            if (setFpsCap != 30 && setFpsCap != 60
                && setFpsCap != 90 && setFpsCap != 120) setFpsCap = 60;
            setQuality = Mathf.Clamp(setQuality, 0,
                Mathf.Min(2, Mathf.Max(0,
                    QualitySettings.names.Length - 1))); // v2.72 label=3 tiers
            // v2.72: quality must apply on startup too, not only
            // when persisting (saved tier was ignored every launch).
            if (QualitySettings.GetQualityLevel() != setQuality)
                QualitySettings.SetQualityLevel(setQuality, true);
            QualitySettings.vSyncCount = 0; // v3.24 fps cap must win
            Application.targetFrameRate = setFpsCap;
            AudioListener.volume = setMasterVol;
            if (dripSrc != null) dripSrc.volume = 0.55f * setMusicVol; // v3.30
            // v1.1 bgm/ambient levels + ducking owned by UpdateAudio
            // (Audio.cs); setMusicVol multiplies there.
            if (flash != null)
            {
                // v2.92 staged menu keeps its weak 16 face light;
                // a settings slider must not blast it to 55.
                flash.intensity = state == State.Menu && menuStaged && !menuTransition
                    ? 16f : setFlashIntensity;
                flash.range = setFlashRange;
                flash.spotAngle = setFlashAngle;
                flash.innerSpotAngle = setFlashAngle * 0.55f;
            }
            if (tableFlash != null) // v2.72 table lamp follows settings
            {
                tableFlash.intensity = setFlashIntensity;
                tableFlash.range = setFlashRange;
                tableFlash.spotAngle = setFlashAngle;
                tableFlash.innerSpotAngle = setFlashAngle * 0.55f;
            }
            if (!persist) return;
            PlayerPrefs.SetInt("laowu_fps_cap", setFpsCap);
            PlayerPrefs.SetFloat("laowu_sens", setSens); PlayerPrefs.SetInt("laowu_quality", setQuality); // v2.72 applied above
            PlayerPrefs.SetFloat("laowu_vol_master", setMasterVol);
            PlayerPrefs.SetFloat("laowu_vol_music", setMusicVol);
            PlayerPrefs.SetFloat("laowu_flash_intensity", setFlashIntensity);
            PlayerPrefs.SetFloat("laowu_flash_range", setFlashRange);
            PlayerPrefs.SetFloat("laowu_flash_angle", setFlashAngle);
            PlayerPrefs.SetInt("laowu_flash_default", setFlashDefaultOn ? 1 : 0);
            PlayerPrefs.Save();
        }

        // ---------- save progress ----------
        // Books/keys by index, keys held, lives, difficulty, unlocked
        // locked doors, fired scare triggers. Continue wakes in the
        // hall (like after a capture); crate/cabinet open states are
        // not saved - an uncollected book is still in its crate.
        bool runActive;
        bool[] collectedBooks = new bool[8];
        bool[] collectedKeys = new bool[4];
        bool saveExists;
        int saveBooks, saveKeysHeld, saveLives, saveDifficulty = 1;
        int selectedDifficulty = 1;

        void RefreshSaveInfo()
        {
            saveExists = PlayerPrefs.GetInt(SelKey("laowu_save_exists"), 0) != 0;
            if (!saveExists) return;
            int mask = PlayerPrefs.GetInt(SelKey("laowu_save_books"), 0);
            saveBooks = 0;
            for (int i = 0; i < 8; i++) if ((mask & (1 << i)) != 0) saveBooks++;
            saveKeysHeld = Mathf.Clamp(PlayerPrefs.GetInt(SelKey("laowu_save_keys_held"), 0), 0, 4); // v2.0
            saveLives = Mathf.Clamp(PlayerPrefs.GetInt(SelKey("laowu_save_lives"), 3), 0, 5); // v2.0
            saveDifficulty = Mathf.Clamp(PlayerPrefs.GetInt(SelKey("laowu_save_difficulty"), 1),
                0, DifficultyPresets.Length - 1);
            if (saveLives <= 0) saveExists = false; // a dead run never resumes
        }

        void SaveProgress()
        {
            if (!runActive || lives <= 0) return;
            if (state == State.Won || state == State.GameOver) return;
            int bookMask = 0, keyMask = 0; // v2.57 length guards
            for (int i = 0; i < 8 && collectedBooks != null
                && i < collectedBooks.Length; i++)
                if (collectedBooks[i]) bookMask |= 1 << i;
            for (int i = 0; i < 4 && collectedKeys != null
                && i < collectedKeys.Length; i++)
                if (collectedKeys[i]) keyMask |= 1 << i;
            int triggerMask = (screamDone ? 1 : 0) | (babyCryDone ? 2 : 0)
                | (stingerDone ? 4 : 0) | (ghostDone ? 8 : 0) | (babyCry2Done ? 16 : 0);
            var unlocked = new System.Collections.Generic.List<string>();
            if (doors != null)
                foreach (var d in doors)
                    if (d.locked && d.unlocked) unlocked.Add(d.name);
            PlayerPrefs.SetInt(RunKey("laowu_save_exists"), 1);
            PlayerPrefs.SetInt(RunKey("laowu_save_books"), bookMask);
            PlayerPrefs.SetInt(RunKey("laowu_save_keys"), keyMask);
            PlayerPrefs.SetInt(RunKey("laowu_save_keys_held"), Mathf.Clamp(keysHeld, 0, 4)); // v2.57
            PlayerPrefs.SetInt(RunKey("laowu_save_lives"), Mathf.Clamp(lives, 0, 5)); // v2.57
            PlayerPrefs.SetInt(RunKey("laowu_save_difficulty"), DifficultyIndex());
            PlayerPrefs.SetInt(RunKey("laowu_save_triggers"), triggerMask);
            PlayerPrefs.SetString(RunKey("laowu_save_unlocked"), string.Join(",", unlocked));
            // v1.3: preset / map item / visited zones. A v1.2 save has
            // none of these: preset 0 (original layout), no map yet,
            // hall-only visited - progress continues, no softlock.
            // v1.7: run stats ride along; a v1.6 save has none and
            // continues from 0 without losing progress.
            PlayerPrefs.SetFloat(RunKey("laowu_save_time"), float.IsNaN(runTime) || float.IsInfinity(runTime) ? 0f : Mathf.Clamp(runTime, 0f, 359999f)); // v2.57
            PlayerPrefs.SetInt(RunKey("laowu_save_caught"), Mathf.Clamp(runCaught, 0, 9999)); // v2.57
            PlayerPrefs.SetInt(RunKey("laowu_save_hides"), Mathf.Clamp(runHides, 0, 9999)); // v2.57
            PlayerPrefs.SetInt(RunKey("laowu_save_preset"),
                Mathf.Clamp(presetIndex, 0, 5)); // v2.62 six presets
            PlayerPrefs.SetInt(RunKey("laowu_save_hasmap"), hasMap ? 1 : 0);
            PlayerPrefs.SetString(RunKey("laowu_save_visited"), VisitedToString());
            // v2.16 audit: 2.13-2.15 progress must survive continue
            // (cross/radio once-per-run, crowbar, boards, B2 paper).
            PlayerPrefs.SetInt(RunKey("laowu_save_cross"), hasCross ? 1 : 0);
            PlayerPrefs.SetInt(RunKey("laowu_save_crosstaken"), crossTaken ? 1 : 0);
            PlayerPrefs.SetInt(RunKey("laowu_save_veins"), veinsLife ? 1 : 0);
            PlayerPrefs.SetInt(RunKey("laowu_save_radio"), radioDone ? 1 : 0);
            PlayerPrefs.SetInt(RunKey("laowu_save_crowbar"), hasCrowbar ? 1 : 0);
            PlayerPrefs.SetInt(RunKey("laowu_save_crowbartaken"), crowbarTaken ? 1 : 0);
            PlayerPrefs.SetInt(RunKey("laowu_save_boards"), Mathf.Clamp(boardsLeft, 0, 2)); // v2.57
            PlayerPrefs.SetInt(RunKey("laowu_save_b2paper"), b2PaperTaken ? 1 : 0);
            PlayerPrefs.SetInt(RunKey("laowu_save_double"), runDoubleFear ? 1 : 0); // v2.18
            PlayerPrefs.SetInt(RunKey("laowu_save_nightmare"), nightmare ? 1 : 0); // v3.06
            PlayerPrefs.SetInt(RunKey("laowu_save_lookback"), lookBack ? 1 : 0); // v3.06
            PlayerPrefs.SetInt(RunKey("laowu_save_flash"), hasFlashlight ? 1 : 0); // v2.18.1
            PlayerPrefs.SetString(RunKey("laowu_save_b2visited"),
                b2Visited == null ? "" : string.Join("", System.Array.ConvertAll(b2Visited, b => b ? "1" : "0")));
            PlayerPrefs.Save();
            RefreshSaveInfo();
            RefreshMenuLabels();
            Debug.Log("[LaowuTrial] v1.0 saved books=" + booksGot + "/8 keysHeld="
                + keysHeld + " lives=" + lives + " difficulty=" + Diff.name);
        }

        int DifficultyIndex()
        {
            if (string.IsNullOrEmpty(Diff.name)) return 1; // v2.62
            for (int i = 0; i < DifficultyPresets.Length; i++)
                if (DifficultyPresets[i].name == Diff.name) return i;
            return 1;
        }

        void ClearSave()
        {
            runActive = false;
            PlayerPrefs.SetInt(RunKey("laowu_save_exists"), 0);
            PlayerPrefs.Save();
            RefreshSaveInfo();
            RefreshMenuLabels();
        }

        void OnApplicationPause(bool paused)
        {
            if (!paused) return;
            // v2.62: flush a debounced slider change before the
            // OS can kill us inside the 0.6s window.
            if (settingsSaveAt >= 0f)
            { settingsSaveAt = -1f; ApplySettings(true); }
            if (runActive
                && (state == State.Playing || state == State.Paused))
                SaveProgress();
        }

        void OnApplicationQuit()
        {
            if (runActive && (state == State.Playing || state == State.Paused))
                SaveProgress();
        }

        // ---------- menu flow ----------
        GameObject settingsPanel, aboutPanel, pausePanel;
        Button continueBtn, startBtn, flashDefaultBtn;
        Text continueLabel, startLabel, menuNote, pauseNote, flashDefaultLabel, qualityLabel; // v2.51 qualityLabel was never declared (2.35)
        Button[] difficultyBtns = new Button[4];
        Button[] fpsBtns = new Button[4];
        Slider sensSlider, masterSlider, musicSlider, flashIntSlider, flashRangeSlider, flashAngleSlider;
        Text sensVal, masterVal, musicVal, flashIntVal, flashRangeVal, flashAngleVal;
        bool settingsFromPause;

        // First frame: menu, unless "play again" asked for a fresh
        // run of the same difficulty after a scene reload.
        void InitMenuFlow()
        {
            int pending = PlayerPrefs.GetInt("laowu_pending_newgame", -1);
            if (pending >= 0)
            {
                PlayerPrefs.SetInt("laowu_pending_newgame", -1);
                PlayerPrefs.Save();
                selectedDifficulty = Mathf.Clamp(pending, 0, DifficultyPresets.Length - 1);
                StartNewGameReal(); // selected map == this scene: starts now
                return;
            }
            if (PlayerPrefs.GetInt("laowu_pending_continue", 0) != 0)
            {
                PlayerPrefs.SetInt("laowu_pending_continue", 0);
                PlayerPrefs.Save();
                RefreshSaveInfo();
                // v2.44: save died between scenes (cleared / lives 0):
                // fall through to the staged menu instead of returning
                // into a scene with no menu and no run.
                if (saveExists) { ContinueGameReal(); return; }
            }
            RefreshSaveInfo();
            if (!saveExists)
            {
                int other = 1 - selectedMap;
                if (PlayerPrefs.GetInt(MapKey("laowu_save_exists", other), 0) != 0)
                { selectedMap = other;
                  PlayerPrefs.SetInt("laowu_map", selectedMap); // v3.03 persist flip
                  PlayerPrefs.Save(); RefreshSaveInfo(); }
            }
            RefreshMenuLabels();
            StageMenu(); // v2.3 ghost in the doorway, camera push-in
            SetState(State.Menu);
            PlayIntro219(); // v2.19 Tuxun TX intro over staged menu
        }

        void StartNewGameReal()
        {
            // v1.9: both maps playable. Selecting the other map and
            // pressing start loads its scene and starts directly
            // (pending flag), no second menu, no preview page.
            if (selectedMap != currentMap)
            {
                PlayerPrefs.SetInt("laowu_pending_newgame", selectedDifficulty);
                PlayerPrefs.SetInt("laowu_map", selectedMap); // v3.03
                PlayerPrefs.Save();
                SceneManager.LoadScene(selectedMap);
                return;
            }
            selectedDifficulty = Mathf.Clamp(selectedDifficulty,
                0, DifficultyPresets.Length - 1); // v2.49
            Diff = DifficultyPresets[selectedDifficulty];
            PlayerPrefs.SetInt("laowu_difficulty", selectedDifficulty);
            PlayerPrefs.Save();
            lives = Diff.lives;
            booksGot = 0; keysHeld = 0;
            hasCross = false; crossTaken = false; veinsLife = false; radioDone = false; playerFloor = 1; ghostFloor = 1; hasCrowbar = false; crowbarTaken = false; boardsLeft = 2; b2PaperTaken = false; // v2.13-2.15
            // v2.16 audit: same-scene new game restores taken objects
            if (crossGo != null) crossGo.SetActive(crossCrate == null);
            if (crowbarGo != null) crowbarGo.SetActive(crowbarCrate == null);
            if (b2Paper != null) b2Paper.SetActive(true);
            if (exitBoards != null) foreach (var bd in exitBoards) if (bd != null) bd.SetActive(true);
            if (b2Visited != null) { for (int i = 0; i < b2Visited.Length; i++) b2Visited[i] = i == 0; }
            if (radioGlow != null) radioGlow.intensity = 0f;
            // v2.0 defensive reset (normal path reloads the scene):
            screamDone = stingerDone = babyCryDone = babyCry2Done = ghostDone = false;
            doorOpening = false; captureBusy = false; hidePhase = 0;
            crouch = false;
            collectedBooks = new bool[8];
            collectedKeys = new bool[4];
            // v1.3: random preset, never the same as last run; map
            // item back on the hall table, visited reset to the hall.
            int lastPreset = PlayerPrefs.GetInt(RunKey("laowu_last_preset"), -1);
            int p;
            do { p = Random.Range(0, PresetBookRooms.Length); } while (p == lastPreset);
            PlayerPrefs.SetInt(RunKey("laowu_last_preset"), p);
            ApplyPreset(p);
            hasMap = false;
            if (mapItem != null) mapItem.SetActive(true);
            ResetVisited();
            ApplyMod(); // v2.11 map button / full reveal
            runActive = true;
            ResetRunStats(); // v1.7
            AddLifetime("laowu_stat_starts_" + selectedDifficulty);
            ResetTableFlashlight218(); // v2.18.1 no handheld until pickup
            playStartTime = Time.time;
            SetRunDoubleFear(doubleFear);
            ResetGhostToSpawn();
            UpdateCount();
            SpawnNightmareBlood(); ApplyNightmare(); // v2.38 all start paths
            SetState(State.Playing);
            SaveProgress(); // a fresh save exists from the first second
            Debug.Log("[LaowuTrial] v1.9 new game map=" + currentMap
                + " difficulty=" + Diff.name + " lives=" + lives + " preset=" + presetIndex);
        }

        void ContinueGameReal()
        {
            RefreshSaveInfo(); // selected map's save
            if (!saveExists) return;
            if (selectedMap != currentMap)
            {
                PlayerPrefs.SetInt("laowu_pending_continue", 1);
                PlayerPrefs.SetInt("laowu_map", selectedMap); // v3.03
                PlayerPrefs.Save();
                SceneManager.LoadScene(selectedMap);
                return;
            }
            Diff = DifficultyPresets[saveDifficulty];
            selectedDifficulty = saveDifficulty;
            lives = saveLives;
            keysHeld = saveKeysHeld;
            int bookMask = PlayerPrefs.GetInt(SelKey("laowu_save_books"), 0);
            int keyMask = PlayerPrefs.GetInt(SelKey("laowu_save_keys"), 0);
            booksGot = 0;
            for (int i = 0; i < 8; i++)
            {
                collectedBooks[i] = (bookMask & (1 << i)) != 0;
                if (collectedBooks[i])
                {
                    booksGot++;
                    if (books[i] != null)
                    {
                        foreach (var col in books[i].GetComponentsInChildren<Collider>(true))
                            col.enabled = false;
                        books[i].SetActive(false);
                    }
                }
            }
            for (int i = 0; i < 4; i++)
            {
                collectedKeys[i] = (keyMask & (1 << i)) != 0;
                if (collectedKeys[i] && keys[i] != null)
                {
                    foreach (var col in keys[i].GetComponentsInChildren<Collider>(true))
                        col.enabled = false;
                    keys[i].SetActive(false);
                }
            }
            string unlocked = PlayerPrefs.GetString(SelKey("laowu_save_unlocked"), "");
            if (unlocked.Length > 0 && doors != null) // v2.44 null/empty guard
                foreach (var raw in unlocked.Split(','))
                {
                    string name = raw.Trim();
                    if (name.Length == 0) continue;
                    for (int i = 0; i < doors.Length; i++)
                        if (doors[i].name == name) // v2.51 tuple entry
                            doors[i].unlocked = true;
                }
            // v2.44: held keys can be fewer than collected (spent on
            // locks) but never more; a corrupt/old save must not mint keys.
            int keysCollected = 0;
            for (int i = 0; i < 4; i++) if (collectedKeys[i]) keysCollected++;
            keysHeld = Mathf.Clamp(keysHeld, 0, keysCollected);
            // v1.3: lay out the saved preset first, then hide what
            // was already collected (above). Old saves default to
            // preset 0 / no map / hall-only visited.
            ApplyPreset(PlayerPrefs.GetInt(SelKey("laowu_save_preset"), 0));
            for (int i = 0; i < 8; i++)
                if (collectedBooks[i] && books[i] != null) books[i].SetActive(false);
            for (int i = 0; i < 4; i++)
                if (collectedKeys[i] && keys[i] != null) keys[i].SetActive(false);
            hasMap = PlayerPrefs.GetInt(SelKey("laowu_save_hasmap"), 0) != 0;
            if (mapItem != null) mapItem.SetActive(!hasMap);
            ApplyMod(); // v2.11
            LoadVisited(PlayerPrefs.GetString(SelKey("laowu_save_visited"), ""));
            int tm = PlayerPrefs.GetInt(SelKey("laowu_save_triggers"), 0);
            screamDone = (tm & 1) != 0; babyCryDone = (tm & 2) != 0;
            stingerDone = (tm & 4) != 0; ghostDone = (tm & 8) != 0;
            babyCry2Done = (tm & 16) != 0;
            // v2.16 audit: restore 2.13-2.15 progress (old saves
            // default to untouched, no softlock: crowbar respawns).
            hasCross = PlayerPrefs.GetInt(SelKey("laowu_save_cross"), 0) != 0;
            crossTaken = PlayerPrefs.GetInt(SelKey("laowu_save_crosstaken"), 0) != 0;
            veinsLife = PlayerPrefs.GetInt(SelKey("laowu_save_veins"), 0) != 0;
            radioDone = PlayerPrefs.GetInt(SelKey("laowu_save_radio"), 0) != 0;
            hasCrowbar = PlayerPrefs.GetInt(SelKey("laowu_save_crowbar"), 0) != 0;
            crowbarTaken = PlayerPrefs.GetInt(SelKey("laowu_save_crowbartaken"), 0) != 0;
            boardsLeft = Mathf.Clamp(PlayerPrefs.GetInt(SelKey("laowu_save_boards"), 2), 0, 2);
            b2PaperTaken = PlayerPrefs.GetInt(SelKey("laowu_save_b2paper"), 0) != 0;
            // v2.44: holding an item implies it was taken; normalize
            // an inconsistent save so the world copy cannot duplicate it.
            if (hasCross) crossTaken = true;
            if (hasCrowbar) crowbarTaken = true;
            if (crossTaken && crossGo != null) crossGo.SetActive(false);
            if (crowbarTaken && crowbarGo != null) crowbarGo.SetActive(false);
            if (b2PaperTaken && b2Paper != null) b2Paper.SetActive(false);
            if (exitBoards != null)
                for (int i = 0; i < exitBoards.Length; i++)
                    if (exitBoards[i] != null) exitBoards[i].SetActive(i < boardsLeft);
            string b2v = PlayerPrefs.GetString(SelKey("laowu_save_b2visited"), "");
            if (b2Visited != null) // v2.53 common prefix, not all-or-nothing
                for (int i = 0; i < Mathf.Min(b2v.Length, b2Visited.Length); i++)
                    b2Visited[i] = b2v[i] == '1';
            playerFloor = 1; ghostFloor = 1;
            runActive = true;
            // v1.7: run stats continue where they left off.
            float savedTime = PlayerPrefs.GetFloat(SelKey("laowu_save_time"), 0f);
            // v2.44: NaN/Inf in a damaged save poisons rating + HUD forever.
            runTime = float.IsNaN(savedTime) || float.IsInfinity(savedTime)
                ? 0f : Mathf.Clamp(savedTime, 0f, 359999f);
            runCaught = Mathf.Clamp(PlayerPrefs.GetInt(SelKey("laowu_save_caught"), 0), 0, 9999);
            runHides = Mathf.Clamp(PlayerPrefs.GetInt(SelKey("laowu_save_hides"), 0), 0, 9999);
            statsFinalized = false;
            statsAutosaveAt = Time.time + 30f;
            ApplyContinueFlashlight218(PlayerPrefs.GetInt(SelKey("laowu_save_flash"), 1) != 0); // v2.18.1
            playStartTime = Time.time;
            doubleFear = PlayerPrefs.GetInt(SelKey("laowu_save_double"), 0) != 0; // v2.18
            SetRunDoubleFear(doubleFear);
            nightmare = PlayerPrefs.GetInt(SelKey("laowu_save_nightmare"), 0) != 0; // v3.08
            lookBack = PlayerPrefs.GetInt(SelKey("laowu_save_lookback"), 0) != 0; // v3.08
            ResetGhostToSpawn();
            UpdateCount();
            SpawnNightmareBlood(); ApplyNightmare(); // v2.38 all start paths
            RefreshMenuLabels();
            SetState(State.Playing);
            Debug.Log("[LaowuTrial] v1.9 continue map=" + currentMap + " preset=" + presetIndex + " hasMap=" + hasMap + " books=" + booksGot + "/8 keysHeld="
                + keysHeld + " lives=" + lives + " difficulty=" + Diff.name);
        }

        void ReplaySameDifficulty()
        {
            PlayerPrefs.SetInt("laowu_pending_newgame", DifficultyIndex());
            PlayerPrefs.Save();
            SceneManager.LoadScene(SceneManager.GetActiveScene().buildIndex);
        }

        void SaveAndReturnToMenu()
        {
            SaveProgress();
            SceneManager.LoadScene(SceneManager.GetActiveScene().buildIndex);
        }

        void QuitGame()
        {
            if (runActive && (state == State.Playing || state == State.Paused))
                SaveProgress();
            Application.Quit();
        }

        void OpenPause()
        {
            if (state != State.Playing) return;
            // v2.76: no pausing through capture/faint/exit演出
            // (froze the coroutine; save+menu dodged the result)
            // or while reading the map (already frozen).
            if (captureBusy || faintBusy || doorOpening
                || mapOpen) return;
            if (pauseNote != null)
                pauseNote.text = Diff.name + "难度 · 书 " + booksGot + "/8 · 钥匙 "
                    + keysHeld + " · 命 " + lives + " · 用时 " + FormatTime(runTime);
            RefreshModLabels();
            SetState(State.Paused);
        }

        void OpenSettings(bool fromPause)
        {
            if (settingsPanel == null) return; // v2.49
            settingsFromPause = fromPause;
            RefreshSettingsUI();
            settingsPanel.SetActive(true);
            settingsPanel.transform.SetAsLastSibling();
            if (fpsText != null) fpsText.transform.SetAsLastSibling();
        }

        void CloseSettings()
        {
            settingsSaveAt = 0f; FlushSettingsSave(); // v2.43
            settingsPanel.SetActive(false);
            if (settingsFromPause && state == State.Paused && pausePanel != null)
                pausePanel.transform.SetAsLastSibling();
        }

        void OpenAbout()
        {
            if (aboutPanel == null) return; // v2.49
            aboutPanel.SetActive(true);
            aboutPanel.transform.SetAsLastSibling();
            if (fpsText != null) fpsText.transform.SetAsLastSibling();
        }

        // Android back button / Esc.
        void HandleBackKey()
        {
            if (!Input.GetKeyDown(KeyCode.Escape)) return;
            if (introActive219) { introSkip219 = true; return; } // v2.91 skip intro, don't quit
            if (flowModPanel != null && flowModPanel.activeSelf)
            { flowModPanel.SetActive(false);
              if (flowDiffPanel != null) { flowDiffPanel.SetActive(true); flowDiffPanel.transform.SetAsLastSibling(); } }
            else if (flowDiffPanel != null && flowDiffPanel.activeSelf)
            { flowDiffPanel.SetActive(false);
              if (flowMapPanel != null) { flowMapPanel.SetActive(true); flowMapPanel.transform.SetAsLastSibling(); } } // v2.49
            else if (flowMapPanel != null && flowMapPanel.activeSelf)
            { flowMapPanel.SetActive(false);
              if (menuPanel != null) menuPanel.SetActive(true); } // v2.49 back restores menu (button already did)
            else if (mapOpen) CloseMap();
            else if (settingsPanel != null && settingsPanel.activeSelf) CloseSettings();
            else if (aboutPanel != null && aboutPanel.activeSelf) aboutPanel.SetActive(false);
            else if (statsPanel != null && statsPanel.activeSelf) statsPanel.SetActive(false);
            else if (state == State.Playing) OpenPause();
            else if (state == State.Paused) SetState(State.Playing);
            else if (state == State.Menu && !menuTransition) QuitGame(); // v2.9
        }

        void RefreshMenuLabels()
        {
            if (continueBtn == null) return;
            continueBtn.interactable = saveExists;
            var contImg = continueBtn.GetComponent<Image>(); // v2.64
            if (contImg != null) contImg.color = saveExists
                ? new Color(0.10f, 0.10f, 0.12f, 0.78f)
                : new Color(0f, 0f, 0f, 0.30f);
            if (continueLabel != null) // v2.64
            {
                continueLabel.text = "继续游戏";
                continueLabel.color = saveExists
                    ? new Color(0.92f, 0.90f, 0.85f) : new Color(0.55f, 0.53f, 0.50f);
            }
            // v1.9: both maps start directly; save/note follow the
            // selected map (the other map's save is never touched).
            if (startLabel != null) startLabel.text = "开始新游戏"; // v2.64
            for (int i = 0; mapBtns != null && i < mapBtns.Length; i++)
                if (mapBtns[i] != null && mapBtns[i].GetComponent<Image>() != null)
                    mapBtns[i].GetComponent<Image>().color = i == selectedMap
                        ? new Color(0.45f, 0.10f, 0.10f, 0.85f)
                        : new Color(0f, 0f, 0f, 0.45f);
            for (int i = 0; difficultyBtns != null && i < difficultyBtns.Length; i++) // v2.64
                if (difficultyBtns[i] != null && difficultyBtns[i].GetComponent<Image>() != null)
                    difficultyBtns[i].GetComponent<Image>().color = i == selectedDifficulty
                        ? new Color(0.45f, 0.10f, 0.10f, 0.85f)
                        : new Color(0f, 0f, 0f, 0.45f);
        }

        void RefreshSettingsUI()
        {
            int[] caps = { 30, 60, 90, 120 };
            for (int i = 0; fpsBtns != null && i < fpsBtns.Length
                && i < caps.Length; i++) // v2.64
                if (fpsBtns[i] != null && fpsBtns[i].GetComponent<Image>() != null)
                    fpsBtns[i].GetComponent<Image>().color = caps[i] == setFpsCap
                        ? new Color(0.45f, 0.10f, 0.10f, 0.85f)
                        : new Color(0f, 0f, 0f, 0.45f);
            // v2.64: each slider guarded on its own (was: sens
            // present + any other missing = crash opening settings)
            if (sensSlider != null) sensSlider.SetValueWithoutNotify(setSens);
            if (masterSlider != null) masterSlider.SetValueWithoutNotify(setMasterVol);
            if (musicSlider != null) musicSlider.SetValueWithoutNotify(setMusicVol);
            if (flashIntSlider != null) flashIntSlider.SetValueWithoutNotify(setFlashIntensity);
            if (flashRangeSlider != null) flashRangeSlider.SetValueWithoutNotify(setFlashRange);
            if (flashAngleSlider != null) flashAngleSlider.SetValueWithoutNotify(setFlashAngle);
            UpdateSettingsLabels();
        }

        void UpdateSettingsLabels()
        { if(qualityLabel!=null) qualityLabel.text=QualityNames[Mathf.Clamp(setQuality,0,2)]; // v2.40
            if (sensVal == null) return;
            sensVal.text = SafeFloat(setSens, 1f, 0.5f, 2f).ToString("0.00") + " 倍"; // v2.64
            if (masterVal != null) masterVal.text = Mathf.RoundToInt(SafeFloat(setMasterVol,1f,0f,1f) * 100f) + "%";
            if (musicVal != null) musicVal.text = Mathf.RoundToInt(SafeFloat(setMusicVol,1f,0f,1f) * 100f) + "%";
            if (flashIntVal != null) flashIntVal.text = Mathf.RoundToInt(SafeFloat(setFlashIntensity,55f,20f,95f)).ToString();
            if (flashRangeVal != null) flashRangeVal.text = Mathf.RoundToInt(SafeFloat(setFlashRange,20f,10f,30f)) + " 米";
            if (flashAngleVal != null) flashAngleVal.text = Mathf.RoundToInt(SafeFloat(setFlashAngle,58f,38f,78f)) + "°";
            if (flashDefaultLabel != null) flashDefaultLabel.text = setFlashDefaultOn ? "开" : "关"; // v2.51
        }

        // ---------- UI construction ----------
        // v2.3 3D main menu: the cellar itself is the backdrop
        // (ghost standing in the exit doorway, camera slowly
        // pushing in). Title top-right in the horror font, big
        // buttons down the left, map/difficulty along the bottom.
        // Everything on ONE screen, start visible first frame.
        void BuildMenu(Transform root)
        {
            menuPanel = MakePanel(root, new Color(0.01f, 0.01f, 0.02f, 0.20f));
            var m = menuPanel.transform;
            var title = MakeText(m, "静谧之中", 124, new Vector2(1f, 1f),
                new Vector2(-360, -118), new Vector2(680, 170),
                TextAnchor.MiddleRight, true);
            title.color = new Color(0.88f, 0.84f, 0.78f);
            // Left column, big horror-font buttons.
            continueBtn = MakeButton(m, "继续游戏", new Vector2(0f, 1f),
                new Vector2(320, -170), new Vector2(560, 88), ContinueGame, 40, true);
            continueLabel = continueBtn.GetComponentInChildren<Text>();
            startBtn = MakeButton(m, "开始游戏", new Vector2(0f, 1f),
                new Vector2(320, -285), new Vector2(560, 112), OpenNewGameFlow, 58, true);
            startBtn.GetComponent<Image>().color = new Color(0.35f, 0.07f, 0.07f, 0.82f);
            startLabel = startBtn.GetComponentInChildren<Text>();
            MakeButton(m, "设置", new Vector2(0f, 1f), new Vector2(320, -415),
                new Vector2(560, 84), () => OpenSettings(false), 42, true);
            MakeButton(m, "战绩", new Vector2(0f, 1f), new Vector2(320, -525),
                new Vector2(560, 84), OpenStats, 42, true);
            MakeButton(m, "关于", new Vector2(0f, 1f), new Vector2(320, -635),
                new Vector2(560, 84), OpenAbout, 42, true);
            MakeButton(m, "退出游戏", new Vector2(0f, 1f), new Vector2(320, -745),
                new Vector2(560, 84), QuitGame, 42, true);
            // v2.11 clean menu: map/difficulty/Mod are picked
            // in the start flow, not piled on the main menu.
            MakeText(m, "版本 " + Application.version // v2.87 was hardcoded 2.78
                , 23, new Vector2(1f, 0f),
                new Vector2(-430, 44), new Vector2(820, 38), TextAnchor.MiddleRight);
            RefreshMenuLabels();
        }

        // ---------- v2.3 menu staging / camera / enter演出 ----------
        bool menuStaged, menuTransition;
        float menuT;
        Vector3 menuCamFrom, menuCamTo, menuDoorPos, menuCamCorner; Light menuFill; // v2.23 dolly
        float menuYawBase;
        Image fadeImg;
        AudioSource dripSrc;

        // Stand her in the exit doorway facing the camera, open
        // the exit door, park the player across the hall looking
        // at her. Restored exactly when the run starts.
        void StageMenu()
        {
            if (ghostT == null || cc == null || camT == null) return; // v2.64
            menuStaged = true;
            menuT = 0f;
            Vector3 ghostPos;
            if (currentMap == 1)
            {
                // South hall, exit in the south wall: look south.
                menuCamFrom = M(21f, 57.3f); menuCamTo = M(21f, 60.1f);
                ghostPos = M(21f, 63.35f); menuDoorPos = M(21f, 64f);
                menuYawBase = 180f; gYaw = 0f;
                if (doorPivot != null) doorPivot.transform.rotation = Quaternion.Euler(0, 105f, 0); // v2.64
            }
            else
            {
                // North hall, exit in the north wall: look north.
                menuCamFrom = M(36f, 11.1f); menuCamTo = M(36f, 8.3f);
                ghostPos = M(36f, 4.65f); menuDoorPos = M(36f, 4f);
                menuYawBase = 0f; gYaw = 180f;
                if (doorPivot != null) doorPivot.transform.rotation = Quaternion.Euler(0, -105f, 0); // v2.64
            }
            if (ghostCc != null) ghostCc.enabled = false; // v2.64
            ghostT.position = ghostPos + Vector3.up * 0.02f;
            ghostT.rotation = Quaternion.Euler(0, gYaw, 0);
            gSpeed = 0f;
            cc.enabled = false;
            Vector3 side = Vector3.Cross(Vector3.up, (menuDoorPos-menuCamFrom).normalized);
            menuCamCorner = menuCamFrom - (menuDoorPos-menuCamFrom).normalized*3.5f + side*5.5f;
            cc.transform.position = menuCamCorner + Vector3.up * 0.05f;
            if (menuFill == null) { var fg=new GameObject("MenuFill"); menuFill=fg.AddComponent<Light>(); menuFill.type=LightType.Point; menuFill.range=9f; menuFill.intensity=2.2f; menuFill.color=new Color(0.85f,0.88f,0.95f); menuFill.shadows=LightShadows.None; // v2.28 }
            menuFill.enabled = true; }
            yaw = menuYawBase; pitch = -1.5f;
            cc.transform.rotation = Quaternion.Euler(0, yaw, 0);
            camT.localPosition = new Vector3(0f, 1.62f, 0f);
            camT.localRotation = Quaternion.Euler(pitch, 0, 0);
            // Weak flashlight on her; settings value restored on start.
            if (flash != null) { flash.enabled = true; flash.intensity = 16f; } // v2.64
            // Distant dripping from beyond the doorway (CC0).
            if (dripSrc == null)
            {
                var clip = Resources.Load<AudioClip>("Audio/drip");
                if (clip != null)
                {
                    var go = new GameObject("MenuDrip");
                    go.transform.position = menuDoorPos + Vector3.up * 1.4f;
                    dripSrc = go.AddComponent<AudioSource>();
                    dripSrc.clip = clip;
                    dripSrc.loop = true;
                    dripSrc.volume = 0.55f * setMusicVol; // v3.30
                    dripSrc.spatialBlend = 1f;
                    dripSrc.minDistance = 2f;
                    dripSrc.maxDistance = 22f;
                    dripSrc.rolloffMode = AudioRolloffMode.Logarithmic;
                    dripSrc.dopplerLevel = 0f;
                    if (clip.length > 8f) dripSrc.time = Random.Range(0f, clip.length - 6f);
                    dripSrc.Play();
                }
            }
            else if (!dripSrc.isPlaying) dripSrc.Play();
            Debug.Log("[LaowuTrial] v2.3 menu staged map=" + currentMap
                + " ghostAt=" + ghostT.position);
        }

        void UpdateMenuCamera()
        {
            if (!menuStaged || menuTransition || cc == null || camT == null) return; // v2.64
            menuT += Time.unscaledDeltaTime;
            // v2.23 one-take dolly: corner -> turn -> arrive, smooth
            // translation only (no walking bob), speed slightly up.
            float u = Mathf.Clamp01(menuT / 14f);
            float k = u * u * (3f - 2f * u) * 0.85f + u * u * u * 0.15f;
            Vector3 a = Vector3.Lerp(menuCamCorner, menuCamFrom, k);
            Vector3 b = Vector3.Lerp(menuCamFrom, menuCamTo, k);
            Vector3 pos = Vector3.Lerp(a, b, k) + Vector3.up * 0.05f;
            cc.transform.position = pos;
            Vector3 look = menuDoorPos - pos; look.y = 0f;
            float targetYaw = Mathf.Atan2(look.x, look.z) * Mathf.Rad2Deg;
            float drift = u >= 1f ? Mathf.Sin(menuT * 0.23f) * 1.2f : 0f;
            yaw = Mathf.LerpAngle(yaw, targetYaw + drift, 1f - Mathf.Exp(-2.2f * Time.unscaledDeltaTime));
            cc.transform.rotation = Quaternion.Euler(0, yaw, 0);
            camT.localRotation = Quaternion.Euler(-1.5f, 0, 0);
            camT.localPosition = new Vector3(0f, 1.62f, 0f);
            if (menuFill != null) menuFill.transform.position = pos + Vector3.up * 1.7f;
            gSpeed = 0f;
            UpdateGhostBody(Time.unscaledDeltaTime);
        }

        Coroutine menuDualCo; // v3.15
        void MenuDualGhost(bool on) // v2.30 real Ghost2, same AI/body
        {
            if (!menuStaged) return;
            EnsureSecondGhost();
            if (ghost2Snap == null || ghost2Snap.ghostT == null) return;
            if (menuDualCo != null) StopCoroutine(menuDualCo); // v3.15
            menuDualCo = StartCoroutine(MenuDualRoutine(on));
            menuHeartOn = on; if (on) heartVol = Mathf.Max(heartVol, 0.55f); // v2.48 single writer
        }
        System.Collections.IEnumerator MenuDualRoutine(bool on)
        {
            if (ghost2Snap == null || ghost2Snap.ghostT == null
                || ghostT == null) yield break; // v2.64
            var g2 = ghost2Snap.ghostT;
            Vector3 side = Vector3.Cross(Vector3.up,(menuDoorPos-menuCamTo).normalized);
            Vector3 beside = ghostT.position + side*1.25f; beside.y = ghostT.position.y;
            Vector3 off = beside + side*6f; off.y = ghostT.position.y;
            g2.gameObject.SetActive(true);
            if (ghost2Snap.ghostCc != null) ghost2Snap.ghostCc.enabled = false;
            Vector3 from = on ? off : beside, to = on ? beside : off;
            g2.position = from;
            float t=0f;
            while(t<1f){ if(g2==null) yield break; // v2.64
                t+=Time.unscaledDeltaTime/2.2f; float k=Mathf.Clamp01(t);
                g2.position=Vector3.Lerp(from,to,k*k*(3f-2f*k));
                Vector3 face=(on?-side:side);
                if(face.sqrMagnitude>0.001f) g2.rotation=Quaternion.LookRotation(face); // v2.64
                ForceGhostFacing(ghost2Snap.ghostModel);
                yield return null; }
            if(g2==null) yield break; // v2.64
            if(!on) g2.gameObject.SetActive(false);
            else { g2.rotation=Quaternion.Euler(0,gYaw,0); ghost2Snap.gYaw=gYaw; }
            if (ghost2Snap.ghostCc != null) ghost2Snap.ghostCc.enabled = true;
        }
        void StartNewGame()
        {
            if (menuTransition) return;
            if (state == State.Menu && menuStaged && selectedMap == currentMap)
                StartCoroutine(MenuEnterRoutine(false));
            else StartNewGameReal();
        }

        void ContinueGame()
        {
            if (menuTransition) return;
            RefreshSaveInfo();
            if (!saveExists) return;
            if (state == State.Menu && menuStaged && selectedMap == currentMap)
                StartCoroutine(MenuEnterRoutine(true));
            else ContinueGameReal();
        }

        // Tap start: camera pushes through the doorway past her,
        // flashlight sputters, black for a beat, then the run
        // begins at the hall spawn with everything restored.
        System.Collections.IEnumerator MenuEnterRoutine(bool cont)
        {
            if (menuDualCo != null) { StopCoroutine(menuDualCo); menuDualCo = null; } // v3.15
            menuTransition = true;
            if (menuPanel != null) menuPanel.SetActive(false); // v3.15
            if (dripSrc != null) dripSrc.Stop();
            gTwitchStart = Time.time; // she reacts as you approach
            Vector3 from = cc.transform.position;
            Vector3 through = menuDoorPos + (menuDoorPos - menuCamTo).normalized * 1.6f
                + Vector3.up * 0.05f;
            float t = 0f;
            while (t < 1f)
            {
                t += Time.unscaledDeltaTime / 1.7f;
                float k = Mathf.Clamp01(t);
                float ease = k * k * (3f - 2f * k);
                cc.transform.position = Vector3.Lerp(from, through, ease);
                cc.transform.rotation = Quaternion.Euler(0, menuYawBase
                    + Mathf.Sin(t * 9f) * 1.2f * k, 0);
                camT.localRotation = Quaternion.Euler(
                    -1.5f + Mathf.Sin(t * 14f) * 0.7f * k, 0, 0);
                // Sputter harder the closer you get to her.
                flash.intensity = Random.value < 0.25f + 0.5f * k
                    ? Random.Range(1f, 6f) : 16f;
                UpdateGhostBody(Time.unscaledDeltaTime);
                yield return null;
            }
            // Black beat while the world is put back.
            EnsureFade();
            fadeImg.color = new Color(0f, 0f, 0f, 1f);
            yield return new WaitForSecondsRealtime(2f); // v2.25 black ~2s
            fadeImg.color = new Color(0f,0f,0f,0f);
            { float rt=0f; Vector3 rf=cc.transform.position;
              while(rt<1f){ rt+=Time.unscaledDeltaTime/2.6f; float k=Mathf.Clamp01(rt); float e=k*k*(3f-2f*k);
                Vector3 a=Vector3.Lerp(menuCamTo,menuCamFrom,e); Vector3 b=Vector3.Lerp(menuCamFrom,menuCamCorner,e);
                cc.transform.position=Vector3.Lerp(Vector3.Lerp(rf,a,e),b,e)+Vector3.up*0.05f;
                yield return null; }
              float tt=0f; float y0=yaw;
              while(tt<1f){ tt+=Time.unscaledDeltaTime/1.1f; yaw=Mathf.LerpAngle(y0,menuYawBase+180f,Mathf.Clamp01(tt));
                cc.transform.rotation=Quaternion.Euler(0,yaw,0); yield return null; } }
            EnsureFade(); fadeImg.color = new Color(0f,0f,0f,1f);
            doorPivot.transform.rotation = Quaternion.identity;
            cc.transform.position = HallSpawn;
            yaw = 0f; pitch = 0f;
            cc.transform.rotation = Quaternion.identity;
            camT.localPosition = new Vector3(0f, 1.62f, 0f);
            camT.localRotation = Quaternion.identity;
            cc.enabled = true;
            ghostCc.enabled = true;
            menuStaged = false; if (menuFill != null) menuFill.enabled = false; // v2.23 fill removed in game
            menuTransition = false;
            ApplySettings(false); // flashlight back to settings
            if (cont) ContinueGameReal(); else StartNewGameReal(); SpawnNightmareBlood(); ApplyNightmare();
            menuHeartOn = false; // v2.48 beat fades via UpdateCrossFx envelope
            if (doubleFear) { menuHeartUntil = Time.time + 4.5f; heartVol = Mathf.Max(heartVol, 0.55f); }
            // Fade back in on the hall.
            float ft = 0f;
            while (ft < 1f)
            {
                ft += Time.unscaledDeltaTime / 0.6f;
                fadeImg.color = new Color(0f, 0f, 0f, 1f - Mathf.Clamp01(ft));
                yield return null;
            }
            fadeImg.color = new Color(0f, 0f, 0f, 0f);
        }

        System.Collections.IEnumerator FadeMenuHeart()
        { yield return new WaitForSecondsRealtime(3f); float t=0f;
          while(t<1f){ t+=Time.unscaledDeltaTime/1.5f; if(heartSrc!=null) heartSrc.volume=0.55f*(1f-Mathf.Clamp01(t)); yield return null; }
          if(heartSrc!=null) heartSrc.Stop(); }
        void EnsureFade()
        {
            if (fadeImg != null) return;
            var go = new GameObject("Fade", typeof(RectTransform), typeof(Image));
            go.transform.SetParent(menuPanel.transform.parent, false);
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one;
            rt.offsetMin = rt.offsetMax = Vector2.zero;
            fadeImg = go.GetComponent<Image>();
            fadeImg.color = new Color(0f, 0f, 0f, 0f);
            fadeImg.raycastTarget = false;
            go.transform.SetAsLastSibling();
            if (fpsText != null) fpsText.transform.SetAsLastSibling();
            if (hintText != null) hintText.transform.SetAsLastSibling();
        }

        // Scrollable page: title + back + ScrollRect (drag to scroll,
        // scrollbar on the right). Content is taller than the screen.
        Transform MakeScrollPage(Transform root, string title, float contentHeight,
            UnityEngine.Events.UnityAction onBack, out GameObject panel)
        {
            panel = MakePanel(root, new Color(0.02f, 0.02f, 0.03f, 0.94f));
            var p = panel.transform;
            MakeText(p, title, 58, new Vector2(0.5f, 0.93f), Vector2.zero, new Vector2(900, 80));
            MakeButton(p, "返回", new Vector2(0f, 1f), new Vector2(130, -62),
                new Vector2(210, 84), onBack, 38);
            MakeText(p, "可上下滑动", 25, new Vector2(1f, 1f), new Vector2(-140, -62),
                new Vector2(240, 44));

            var viewport = new GameObject("Viewport", typeof(RectTransform), typeof(Image), typeof(Mask));
            viewport.transform.SetParent(p, false);
            var vrt = viewport.GetComponent<RectTransform>();
            vrt.anchorMin = new Vector2(0.5f, 0f); vrt.anchorMax = new Vector2(0.5f, 1f);
            vrt.offsetMin = new Vector2(-720, 36); vrt.offsetMax = new Vector2(720, -150);
            viewport.GetComponent<Image>().color = new Color(1f, 1f, 1f, 0.03f);
            viewport.GetComponent<Mask>().showMaskGraphic = true;

            var content = new GameObject("Content", typeof(RectTransform));
            content.transform.SetParent(viewport.transform, false);
            var crt = content.GetComponent<RectTransform>();
            crt.anchorMin = new Vector2(0f, 1f); crt.anchorMax = new Vector2(1f, 1f);
            crt.pivot = new Vector2(0.5f, 1f);
            crt.anchoredPosition = Vector2.zero;
            crt.sizeDelta = new Vector2(0f, contentHeight);

            // ScrollRect lives on the viewport itself in Unity UI.
            var scroll = viewport.AddComponent<ScrollRect>();
            scroll.viewport = vrt;
            scroll.content = crt;
            scroll.horizontal = false;
            scroll.vertical = true;
            scroll.movementType = ScrollRect.MovementType.Elastic;
            scroll.scrollSensitivity = 28f;

            // Vertical scrollbar.
            var barGo = new GameObject("Scrollbar", typeof(RectTransform), typeof(Image), typeof(Scrollbar));
            barGo.transform.SetParent(p, false);
            var brt = barGo.GetComponent<RectTransform>();
            brt.anchorMin = new Vector2(0.5f, 0f); brt.anchorMax = new Vector2(0.5f, 1f);
            brt.offsetMin = new Vector2(728, 36); brt.offsetMax = new Vector2(752, -150);
            barGo.GetComponent<Image>().color = new Color(1f, 1f, 1f, 0.10f);
            var slide = new GameObject("SlidingArea", typeof(RectTransform));
            slide.transform.SetParent(barGo.transform, false);
            var srt = slide.GetComponent<RectTransform>();
            srt.anchorMin = Vector2.zero; srt.anchorMax = Vector2.one;
            srt.offsetMin = new Vector2(2, 2); srt.offsetMax = new Vector2(-2, -2);
            var handle = new GameObject("Handle", typeof(RectTransform), typeof(Image));
            handle.transform.SetParent(slide.transform, false);
            var hrt = handle.GetComponent<RectTransform>();
            hrt.anchorMin = Vector2.zero; hrt.anchorMax = Vector2.one;
            hrt.offsetMin = hrt.offsetMax = Vector2.zero;
            handle.GetComponent<Image>().color = new Color(0.75f, 0.30f, 0.30f, 0.85f);
            var bar = barGo.GetComponent<Scrollbar>();
            bar.handleRect = hrt;
            bar.direction = Scrollbar.Direction.BottomToTop;
            scroll.verticalScrollbar = bar;
            scroll.verticalScrollbarVisibility = ScrollRect.ScrollbarVisibility.Permanent;

            panel.SetActive(false);
            return content.transform;
        }

        Slider MakeSlider(Transform parent, float y, float min, float max, float value,
            UnityEngine.Events.UnityAction<float> onChanged)
        {
            var go = new GameObject("Slider", typeof(RectTransform), typeof(Slider));
            go.transform.SetParent(parent, false);
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 1f);
            rt.anchoredPosition = new Vector2(90, y);
            rt.sizeDelta = new Vector2(640, 56);

            var bg = new GameObject("Background", typeof(RectTransform), typeof(Image));
            bg.transform.SetParent(go.transform, false);
            var brt = bg.GetComponent<RectTransform>();
            brt.anchorMin = new Vector2(0f, 0.5f); brt.anchorMax = new Vector2(1f, 0.5f);
            brt.offsetMin = new Vector2(0, -9); brt.offsetMax = new Vector2(0, 9);
            bg.GetComponent<Image>().color = new Color(1f, 1f, 1f, 0.16f);

            var fillArea = new GameObject("FillArea", typeof(RectTransform));
            fillArea.transform.SetParent(go.transform, false);
            var fart = fillArea.GetComponent<RectTransform>();
            fart.anchorMin = new Vector2(0f, 0.5f); fart.anchorMax = new Vector2(1f, 0.5f);
            fart.offsetMin = new Vector2(0, -9); fart.offsetMax = new Vector2(0, 9);
            var fill = new GameObject("Fill", typeof(RectTransform), typeof(Image));
            fill.transform.SetParent(fillArea.transform, false);
            var frt = fill.GetComponent<RectTransform>();
            frt.anchorMin = Vector2.zero; frt.anchorMax = Vector2.one;
            frt.offsetMin = frt.offsetMax = Vector2.zero;
            fill.GetComponent<Image>().color = new Color(0.62f, 0.16f, 0.16f, 0.90f);

            var handleArea = new GameObject("HandleArea", typeof(RectTransform));
            handleArea.transform.SetParent(go.transform, false);
            var hart = handleArea.GetComponent<RectTransform>();
            hart.anchorMin = Vector2.zero; hart.anchorMax = Vector2.one;
            hart.offsetMin = new Vector2(24, 0); hart.offsetMax = new Vector2(-24, 0);
            var handle = new GameObject("Handle", typeof(RectTransform), typeof(Image));
            handle.transform.SetParent(handleArea.transform, false);
            var hrt = handle.GetComponent<RectTransform>();
            hrt.sizeDelta = new Vector2(48, 48);
            handle.GetComponent<Image>().color = new Color(0.92f, 0.90f, 0.85f, 0.95f);

            var slider = go.GetComponent<Slider>();
            slider.fillRect = frt;
            slider.handleRect = hrt;
            slider.targetGraphic = handle.GetComponent<Image>();
            slider.direction = Slider.Direction.LeftToRight;
            slider.minValue = min; slider.maxValue = max;
            slider.SetValueWithoutNotify(value);
            slider.onValueChanged.AddListener(onChanged);
            return slider;
        }

        // One settings row: label left, control centre, value right.
        Text SettingsRow(Transform content, string label, float y)
        {
            MakeText(content, label, 36, new Vector2(0.5f, 1f), new Vector2(-470, y),
                new Vector2(380, 56), TextAnchor.MiddleLeft);
            return MakeText(content, "", 34, new Vector2(0.5f, 1f), new Vector2(545, y),
                new Vector2(210, 56), TextAnchor.MiddleLeft);
        }

        void BuildSettings(Transform root)
        {
            var content = MakeScrollPage(root, "设置", 1560f, CloseSettings, out settingsPanel);

            // FPS cap segmented row.
            MakeText(content, "帧率上限", 36, new Vector2(0.5f, 1f), new Vector2(-470, -90),
                new Vector2(380, 56), TextAnchor.MiddleLeft);
            int[] caps = { 30, 60, 90, 120 };
            for (int i = 0; i < caps.Length; i++)
            {
                int cap = caps[i];
                fpsBtns[i] = MakeButton(content, cap.ToString(), new Vector2(0.5f, 1f),
                    new Vector2(-160 + i * 185, -90), new Vector2(168, 80),
                    () => { setFpsCap = cap; ApplySettings(true); RefreshSettingsUI(); }, 36);
            }
            MakeText(content, "帧率上限越高越流畅，也越耗电发热", 26,
                new Vector2(0.5f, 1f), new Vector2(90, -168), new Vector2(900, 42));

            sensVal = SettingsRow(content, "视角灵敏度", -280);
            sensSlider = MakeSlider(content, -280, 0.5f, 2f, setSens,
                v => { setSens = v; ApplySettings(false); PersistSettingsSoon(); UpdateSettingsLabels(); });

            masterVal = SettingsRow(content, "总音量", -420);
            masterSlider = MakeSlider(content, -420, 0f, 1f, setMasterVol,
                v => { setMasterVol = v; ApplySettings(false); PersistSettingsSoon(); UpdateSettingsLabels(); });

            musicVal = SettingsRow(content, "音乐音量", -560);
            musicSlider = MakeSlider(content, -560, 0f, 1f, setMusicVol,
                v => { setMusicVol = v; ApplySettings(false); PersistSettingsSoon(); UpdateSettingsLabels(); });
            MakeText(content, "音乐含背景钢琴与环境声；总音量管全部声音", 26,
                new Vector2(0.5f, 1f), new Vector2(90, -638), new Vector2(900, 42));

            flashIntVal = SettingsRow(content, "手电亮度", -750);
            flashIntSlider = MakeSlider(content, -750, 20f, 95f, setFlashIntensity,
                v => { setFlashIntensity = v; ApplySettings(false); PersistSettingsSoon(); UpdateSettingsLabels(); });

            flashRangeVal = SettingsRow(content, "手电照射距离", -890);
            flashRangeSlider = MakeSlider(content, -890, 10f, 30f, setFlashRange,
                v => { setFlashRange = v; ApplySettings(false); PersistSettingsSoon(); UpdateSettingsLabels(); });

            flashAngleVal = SettingsRow(content, "手电光束角度", -1030);
            flashAngleSlider = MakeSlider(content, -1030, 38f, 78f, setFlashAngle,
                v => { setFlashAngle = v; ApplySettings(false); PersistSettingsSoon(); UpdateSettingsLabels(); });
            MakeText(content, "手电强弱只改画面；开着灯更容易被她发现，关灯更难", 26,
                new Vector2(0.5f, 1f), new Vector2(90, -1108), new Vector2(980, 42));

            MakeText(content, "开局手电默认", 36, new Vector2(0.5f, 1f), new Vector2(-470, -1220),
                new Vector2(380, 56), TextAnchor.MiddleLeft);
            flashDefaultBtn = MakeButton(content, "开", new Vector2(0.5f, 1f),
                new Vector2(90, -1220), new Vector2(300, 84),
                () => { setFlashDefaultOn = !setFlashDefaultOn; ApplySettings(true); UpdateSettingsLabels(); }, 38);
            flashDefaultLabel = flashDefaultBtn.GetComponentInChildren<Text>();

            MakeText(content, "画质", 36, new Vector2(0.5f, 1f), new Vector2(-470, -1310), new Vector2(380, 56), TextAnchor.MiddleLeft);
            var qBtn = MakeButton(content, "均衡", new Vector2(0.5f, 1f), new Vector2(90, -1310), new Vector2(300, 84),
                () => { setQuality = (setQuality + 1) % 3; ApplySettings(true); UpdateSettingsLabels(); }, 38); // v2.43 label was stale
            qualityLabel = qBtn.GetComponentInChildren<Text>(); UpdateSettingsLabels();
            MakeButton(content, "恢复默认设置", new Vector2(0.5f, 1f),
                new Vector2(90, -1400), new Vector2(460, 96),
                () =>
                {
                    setFpsCap = 60; setSens = 1f; setMasterVol = 1f; setMusicVol = 1f;
                    setFlashIntensity = 55f; setFlashRange = 20f; setFlashAngle = 58f;
                    setFlashDefaultOn = true; setQuality = 1; // v2.43 was missing
                    ApplySettings(true); RefreshSettingsUI();
                }, 38);
            RefreshSettingsUI();
        }

        // v2.55: size scroll content from the text's real laid-out
        // height so the last lines are reachable, not clipped.
        void FitScrollContent(Transform content, Text t, float minH)
        {
            if (content == null || t == null) return;
            Canvas.ForceUpdateCanvases();
            float need = t.preferredHeight + 90f;
            float h = Mathf.Max(minH, need);
            var crt = content.GetComponent<RectTransform>();
            if (crt != null) crt.sizeDelta = new Vector2(0f, h);
            var trt = t.GetComponent<RectTransform>();
            if (trt != null)
            {
                trt.sizeDelta = new Vector2(trt.sizeDelta.x, h - 60f);
                trt.anchoredPosition = new Vector2(0f, -h * 0.5f);
            }
        }

        void BuildAbout(Transform root)
        {
            var content = MakeScrollPage(root, "关于", 3300f,
                () => aboutPanel.SetActive(false), out aboutPanel);
            var t = MakeText(content, AboutText, 30, new Vector2(0.5f, 1f),
                new Vector2(0, -1650), new Vector2(1320, 3240), TextAnchor.UpperLeft);
            t.horizontalOverflow = HorizontalWrapMode.Wrap;
            t.verticalOverflow = VerticalWrapMode.Overflow;
            t.lineSpacing = 1.25f;
            FitScrollContent(content, t, 3300f); // v2.55 scroll reaches last line
        }

        static string AboutText => // v2.87 getter: Application.version is illegal in a static initializer
            "静谧之中 · 版本 " + Application.version + "\n\n她在门后等你。不要出声，不要回头，\n书页翻动的声音，就是她走近的声音。\n\n" +
            "你在地窖里醒来。集齐 8 本旧书，打开大厅的出口大门逃出去" +
            "（「地窖」出口在大厅北墙；「深窖」大厅在南边、" +
            "出口在南墙、出生朝北）。" +
            "3 间锁房各藏 1 本书，第 8 本在负二楼（西南走廊楼梯口下去），" +
            "出口大门还钉着两块木板，要在负二楼找到撬杠撬开才能走。" +
            "4 把钥匙都在开放房间里。每局书和钥匙的位置" +
            "会换一套（钥匙永远不在锁房里，不会卡死）。大厅桌上有一张纸，" +
            "拿了以后点右上「地图」：走过的地方才会手绘到纸上，没走过的纸上空白，开图时她不动。" +
            "她在地窖里巡逻——" +
            "脚步声她听不见，但撞翻东西、开门和拿东西的声音会引她来，也看得见开着的手电。" +
            "躲进哥特柜能避开她，但同一柜子连着躲、或被她看见进柜，她会来开门检查。" +
            "开始新游戏时在 Mod 页打开「双重恐惧」，地窖里会有两只一模一样的她各自巡逻。\n\n" +
            "操作：左半屏摇杆移动（推满向前疾跑），右半屏滑动转视角；蹲、灯、" +
            "走近出现的互动按钮（拿书/拿钥匙/开门/打开箱子/躲进柜子）。" +
            "顶部「暂停」可进设置或保存回主菜单。\n\n" +
            "难度：简单 5 命、普通 3 命、困难 2 命、极难 1 命；难度越高她走得越快、" +
            "看得越远、听得越清、搜得越久、越爱查柜子。追逐速度始终慢于疾跑，甩得开；" +
            "追久了她会喘着放弃、搜不到就走开，不会守在出口大厅。\n\n" +
            "存档：拿书、拿钥匙、开锁、被抓扣命都会自动保存（书/钥匙/命数/难度/" +
            "已解锁的门），两张图各存各的、互不覆盖。继续游戏在大厅醒来，进度保留。" +
            "通关或命数用完后只清这张图的存档。\n\n" +
            "结局与战绩：通关或命数用完会结算本局（用时只算真正在玩的时间，暂停/" +
            "开图不算；被抓、躲藏、触发惊吓次数），可同难度再来一局或回主菜单。" +
            "每难度最佳通关时间与累计战绩在主菜单「战绩」里（按所选地图显示），" +
            "保存在本机、两张图分开记，清存档不清战绩。\n\n" +
            "「深窖」：开始新游戏时选它——西脊柱贯通南北、" +
            "三环相扣、躲藏柜在西上/东上/南西内/南中四间房，南边一条死路。\n\n" +
            "素材署名与许可证（全部为现成素材，无自生成图片/模型/字体）：\n\n" +
            "· 墙/地贴图、家具与道具模型（书架、哥特柜、抽屉柜、剥漆柜、木桌、" +
            "酒桶、木箱、铁架、烛台、轮椅、油灯、黑塑料袋、酒瓶、吊灯）：Poly Haven，CC0 1.0\n" +
            "  https://polyhaven.com\n" +
            "· 旧书 Death Book（kindland）：CC0\n" +
            "  https://opengameart.org/content/death-book\n" +
            "· 钥匙 Old Key（Meerschaum Digital）：CC-BY\n" +
            "  https://sketchfab.com/3d-models/Old-Key-dcf61f79745b47778ad10aa28199df50\n" +
            "· 女鬼 Ghost Woman in White Dress（Mint）：CC0 1.0\n" +
            "  https://mint.gg/free-3d-models/ghost-woman-in-white-dress\n" +
            "· 地图羊皮纸 large parchment texture（Luke.RUSTLTD）：CC0\n" +
            "  https://opengameart.org/node/8797\n" +
            "· 血迹贴花（johndh）：CC-BY 3.0；blood-hi（ExileGL）：CC0\n" +
            "· 血迹 Splat Pack（Kenney）/Liquid Splatter（AlejandroHaibi）\n" +
            "  Blood splat（TobiasM）/SplatTexture（Alexander123）：CC0\n" +
            "  https://opengameart.org/content/splatter-pack\n" +
            "  https://opengameart.org/content/blood-splatter\n" +
            "· 背景钢琴：Salamander Grand Piano 采样（Alexander Holm），CC-BY 3.0\n" +
            "· 环境声 Darkest Child（Kevin MacLeod）：CC-BY 4.0，incompetech.com\n" +
            "· 脚步/拾取/开门音效：Kenney，CC0\n" +
            "· 女鬼扭曲尖叫 distorted jumpscare（Breviceps，压低限幅）：CC0\n" +
            "  https://freesound.org/people/Breviceps/sounds/587354/\n" +
            "· 男主绝望叫 Male Death Scream（Thanra）：CC0\n" +
            "  https://freesound.org/people/Thanra/sounds/178313/\n" +
            "· 男主绝望叫 human male scream 1（JohnsonBrandEditing）：CC0\n" +
            "  https://freesound.org/people/JohnsonBrandEditing/sounds/243377/\n" +
            "· 恐怖惊吓音（TinyWorlds）：CC0\n" +
            "  https://opengameart.org/content/horror-sfx\n" +
            "· 婴儿哭声（the_yura）：CC0\n" +
            "  https://commons.wikimedia.org/wiki/File:Crying_newborn_baby.ogg\n" +
            "· 玩家喘气 Scared Breathing 2（TheCurlyOne）：CC0\n" +
            "  https://freesound.org/people/TheCurlyOne/sounds/434548/\n" +
            "· 鬼呼吸 Ghost breath（qubodup）：CC0\n" +
            "  https://opengameart.org/content/ghost-breath\n\n" +
            "· 标题字体 香萃潮汐宋 W40（Miiiller）：SIL OFL 1.1（子集化进包）\n" +
            "  https://github.com/Miiiller/Xiangcui-Chaoxisong\n" +
            "· 主菜单滴水 Droplets in a cave（iampagan）：CC0\n" +
            "  https://freesound.org/people/iampagan/sounds/177031/\n" +
            "· 十字架 Cross Wood（Kenney Graveyard Kit）：CC0\n" +
            "  https://kenney.nl/assets/graveyard-kit\n" +
            "· 心跳 Heartbeat real low freq loop（TRP）：CC0\n" +
            "  https://freesound.org/people/TRP/sounds/570983/\n" +
            "· 金属垃圾桶/收音机/生锈撬杠：Poly Haven，CC0\n" +
            "  https://polyhaven.com/a/metal_trash_can\n" +
            "  https://polyhaven.com/a/boombox\n" +
            "  https://polyhaven.com/a/crowbar_01\n" +
            "· 垃圾桶撞翻声（TRP）：CC0\n" +
            "  https://freesound.org/people/TRP/sounds/717566/\n" +
            "· 收音机新闻：1938《世界大战》电台广播片段，公版\n" +
            "  https://archive.org/details/WarOfTheWorlds1938RadioBroadcast256kbps\n" +
            "· 石阶 Set of Stairs（JamesWhite）：CC0\n" +
            "  https://opengameart.org/content/set-of-stairs\n" +
            "· 出口木板 Planks 025 A（ambientCG）：CC0\n" +
            "  https://ambientcg.com/view?id=Planks025A\n\n" +
            "其余文字：Unity 内置字体，中文由系统字体回退显示。\n" +
            "引擎：Unity。";

        void BuildPause(Transform root)
        {
            pausePanel = MakePanel(root, new Color(0.02f, 0.02f, 0.03f, 0.86f));
            var p = pausePanel.transform;
            MakeText(p, "暂停", 72, new Vector2(0.5f, 0.80f), Vector2.zero, new Vector2(800, 100));
            pauseNote = MakeText(p, "", 32, new Vector2(0.5f, 0.705f), Vector2.zero, new Vector2(1000, 50));
            MakeButton(p, "继续游戏", new Vector2(0.5f, 0.585f), Vector2.zero,
                new Vector2(560, 96), () => SetState(State.Playing), 42);
            MakeButton(p, "设置", new Vector2(0.5f, 0.465f), Vector2.zero,
                new Vector2(560, 96), () => OpenSettings(true), 42);
            MakeButton(p, "保存并回主菜单", new Vector2(0.5f, 0.345f), Vector2.zero,
                new Vector2(560, 96), SaveAndReturnToMenu, 42);
            MakeButton(p, "退出游戏", new Vector2(0.5f, 0.225f), Vector2.zero,
                new Vector2(560, 96), QuitGame, 42);
            pausePanel.SetActive(false);
        }
    }
}
