using UnityEngine;
using UnityEngine.UI;

namespace LaowuTrial
{
    // v1.7 ending / fail / restart / stats. No new assets: plain UI
    // text panels in the 1.0 menu style. Run stats (time / caught /
    // hides) ride along in the progress save so Continue keeps
    // counting; best clear times and lifetime totals live in their
    // own PlayerPrefs keys and survive ClearSave.
    public partial class Game
    {
        // ---------- this run ----------
        float runTime;            // seconds actually played (see Update)
        int runCaught;            // captures this run, final one included
        int runHides;             // completed cabinet hides (doors shut)
        bool statsFinalized;      // win/fail settled exactly once
        float statsAutosaveAt;    // next 30s stats autosave (Time.time)
        Text winSub, winStats, caughtStats;

        static string FormatTime(float seconds)
        {
            if (float.IsNaN(seconds) || float.IsInfinity(seconds))
                seconds = 0f; // v2.50
            int s = Mathf.Clamp(Mathf.FloorToInt(seconds), 0, 359999);
            int h = s / 3600, m = s % 3600 / 60, sec = s % 60;
            return h > 0
                ? h + ":" + m.ToString("00") + ":" + sec.ToString("00")
                : m + ":" + sec.ToString("00");
        }

        int TriggerCount()
        {
            // Map 2 has 4 triggers (no second baby cry).
            return (screamDone ? 1 : 0) + (babyCryDone ? 1 : 0)
                + (stingerDone ? 1 : 0) + (ghostDone ? 1 : 0)
                + (currentMap == 1 ? 0 : (babyCry2Done ? 1 : 0));
        }

        // ---------- persisted records ----------
        // Best time of the SELECTED map (stats page / menu); during
        // a run selected == current, so run blocks read correctly.
        float BestTime(int difficultyIdx)
        {
            float v = PlayerPrefs.GetFloat(
                SelKey("laowu_best_time_" + difficultyIdx), 0f);
            return float.IsNaN(v) || float.IsInfinity(v) || v < 0f
                || v > 359999f ? 0f : v; // v2.68 absurd best = none
        }

        // Lifetime counters belong to the map being played.
        void AddLifetime(string key, int delta = 1)
        {
            if (string.IsNullOrEmpty(key)) return; // v2.62
            key = RunKey(key);
            // v2.50: corrupt/overflowed counters never go negative
            long nv = (long)PlayerPrefs.GetInt(key, 0) + delta; // v2.55 no overflow
            PlayerPrefs.SetInt(key, (int)System.Math.Max(0L,
                System.Math.Min(999999999L, nv)));
            PlayerPrefs.Save();
        }

        void ResetRunStats()
        {
            runTime = 0f; runCaught = 0; runHides = 0;
            statsFinalized = false;
            statsAutosaveAt = Time.time + 30f;
        }

        string RunStatsBlock(bool won, bool newBest)
        {
            float best = BestTime(DifficultyIndex());
            string diffName = string.IsNullOrEmpty(Diff.name) ? "普通" : Diff.name; // v2.68
            string bestLine = best > 0f
                ? diffName + "最佳 " + FormatTime(best) + (newBest ? " · 新纪录" : "")
                : diffName + "最佳 暂无";
            string rating = won ? RunRating() : "未通关";
            int caughtSafe = Mathf.Clamp(runCaught, 0, 9999); // v2.62
            int hidesSafe = Mathf.Clamp(runHides, 0, 9999);
            return (won ? "你逃出来了，她还在里面。\n" : "") + "评级 " + rating + " · 难度 " + diffName + " · 双重恐惧 " + (runDoubleFear?"开":"关") + "\n天数 第" + (caughtSafe+1) + "天 · 用时 " + FormatTime(runTime) + "\n"
                + "旧书 " + Mathf.Clamp(booksGot, 0, 8) + "/8 · 被抓 " + caughtSafe + " 次 · 躲藏 "
                + hidesSafe + " 次 · 触发惊吓 " + TriggerCount()
                + "/" + TriggerTotal + "\n"
                + bestLine;
        }

        string RunRating() // v2.22
        {
            float score = (float.IsNaN(runTime) || float.IsInfinity(runTime)
                ? 0f : Mathf.Clamp(runTime, 0f, 359999f))
                + Mathf.Clamp(runCaught, 0, 9999) * 180f; // v2.68 no inf score
            float k = 1f + DifficultyIndex() * 0.25f;
            return score < 600f*k ? "S" : score < 1050f*k ? "A" : score < 1650f*k ? "B" : "C";
        }
        // Settle the run the moment it ends (exit door opened / last
        // life gone), before any button: records land even if the
        // player just closes the app on the ending panel.
        void FinalizeRun(bool won)
        {
            if (statsFinalized) return;
            statsFinalized = true;
            int idx = DifficultyIndex();
            // v2.68 NaN/huge runTime must never land in best-time prefs
            if (float.IsNaN(runTime) || float.IsInfinity(runTime)
                || runTime < 0f) runTime = 0f;
            runTime = Mathf.Min(runTime, 359999f);
            runCaught = Mathf.Clamp(runCaught, 0, 9999);
            runHides = Mathf.Clamp(runHides, 0, 9999);
            bool newBest = false;
            if (won)
            {
                float best = BestTime(idx);
                if (runTime > 0f && (best <= 0f || runTime < best))
                {
                    PlayerPrefs.SetFloat(
                        RunKey("laowu_best_time_" + idx), runTime);
                    newBest = true;
                }
                AddLifetime("laowu_stat_wins_" + idx);
                string rk = RunKey("laowu_best_rating_" + idx);
                string cur = PlayerPrefs.GetString(rk, "");
                // v2.50: only a real S/A/B/C counts as a stored best
                bool curValid = cur.Length == 1 && "SABC".IndexOf(cur[0]) >= 0;
                if (!curValid || RunRating()[0] < cur[0]) PlayerPrefs.SetString(rk, RunRating());
            }
            else
            {
                AddLifetime("laowu_stat_fails_" + idx);
            }
            PlayerPrefs.Save();
            if (won && winStats != null) winStats.text = RunStatsBlock(true, newBest);
            if (!won && caughtStats != null) caughtStats.text = RunStatsBlock(false, false);
            Debug.Log("[LaowuTrial] v1.7 finalize won=" + won + " difficulty=" + Diff.name
                + " time=" + FormatTime(runTime) + " books=" + booksGot + "/8 caught="
                + runCaught + " hides=" + runHides + " triggers=" + TriggerCount()
                + "/" + TriggerTotal + " newBest=" + newBest);
        }

        // ---------- lifetime stats page (from the main menu) ----------
        GameObject statsPanel;
        Text statsBody;

        void BuildStatsPage(Transform root)
        {
            if (root == null) return; // v2.68
            var content = MakeScrollPage(root, "战绩", 1180f,
                () => statsPanel.SetActive(false), out statsPanel);
            if (content == null) return; // v2.68
            statsBody = MakeText(content, "", 34, new Vector2(0.5f, 1f),
                new Vector2(0, -560), new Vector2(1320, 1080), TextAnchor.UpperLeft);
            if (statsBody == null) return; // v2.68
            statsBody.horizontalOverflow = HorizontalWrapMode.Wrap;
            statsBody.verticalOverflow = VerticalWrapMode.Overflow;
            statsBody.lineSpacing = 1.35f;
            statsContent = content; // v2.55 refit on refresh
        }
        Transform statsContent;

        void OpenStats()
        {
            if (statsPanel == null) return; // v2.49
            RefreshStatsPage();
            statsPanel.SetActive(true);
            statsPanel.transform.SetAsLastSibling();
            if (fpsText != null) fpsText.transform.SetAsLastSibling();
        }

        string BestRatingText(int i) // v2.55 only S/A/B/C is real
        {
            string r = PlayerPrefs.GetString(
                SelKey("laowu_best_rating_" + i), "");
            return r.Length == 1 && "SABC".IndexOf(r[0]) >= 0 ? r : "暂无";
        }

        void RefreshStatsPage()
        {
            if (statsBody == null) return;
            var sb = new System.Text.StringBuilder();
            sb.Append(selectedMap == 1 ? "深窖" : "地窖")
                .Append(" 战绩（两张图分开记）\n\n最佳通关时间（每难度独立，失败不记）\n\n");
            if (DifficultyPresets == null) { statsBody.text = sb.ToString(); return; } // v2.68
            for (int i = 0; i < DifficultyPresets.Length; i++)
            {
                float best = BestTime(i);
                // v2.68 per-difficulty counters: corrupt negatives
                // displayed raw (only cumulative were sanitized)
                sb.Append(string.IsNullOrEmpty(DifficultyPresets[i].name)
                        ? "难度" + i : DifficultyPresets[i].name).Append("：最佳 ")
                    .Append(best > 0f ? FormatTime(best) : "暂无")
                    .Append(" · 通关 ").Append(Mathf.Max(0, PlayerPrefs.GetInt(SelKey("laowu_stat_wins_" + i), 0)))
                    .Append(" · 失败 ").Append(Mathf.Max(0, PlayerPrefs.GetInt(SelKey("laowu_stat_fails_" + i), 0)))
                    .Append(" · 最佳评级 ").Append(BestRatingText(i)).Append(" · 开局 ").Append(Mathf.Max(0, PlayerPrefs.GetInt(SelKey("laowu_stat_starts_" + i), 0)))
                    .Append("\n");
            }
            sb.Append("\n累计（全部难度）\n\n");
            // v2.62: corrupt negative counters display as 0
            sb.Append("拿起旧书 ").Append(Mathf.Max(0, PlayerPrefs.GetInt(SelKey("laowu_stat_books"), 0)))
                .Append(" 本 · 被她抓到 ").Append(Mathf.Max(0, PlayerPrefs.GetInt(SelKey("laowu_stat_caught"), 0)))
                .Append(" 次\n");
            sb.Append("躲进柜子 ").Append(Mathf.Max(0, PlayerPrefs.GetInt(SelKey("laowu_stat_hides"), 0)))
                .Append(" 次 · 触发惊吓 ").Append(Mathf.Max(0, PlayerPrefs.GetInt(SelKey("laowu_stat_triggers"), 0)))
                .Append(" 次\n\n");
            sb.Append("战绩保存在本机，两张图分开记；通关或命数用完只清本局存档，不清战绩。");
            statsBody.text = sb.ToString();
            FitScrollContent(statsContent, statsBody, 1180f); // v2.55
        }
    }
}
