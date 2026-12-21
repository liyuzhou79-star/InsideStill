"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { Engine, EngineCallbacks, GameState, HudState } from "./engine/Engine";

const GameCanvas = dynamic(() => import("./GameCanvas"), { ssr: false });

const INITIAL_HUD: HudState = {
  kills: 0,
  day: 1,
  preset: 1,
  locks: "大门锁 0/3",
  downedLeft: 0,
  stamina: 1,
  prompt: null,
  objective: "找开锁工具——她在家",
  flashlight: true,
  sneaking: false,
  cheats: null,
  enemy: null,
  weapon: null,
  slots: null,
  hitFlash: false,
  hidden: null,
  battery: 1,
  difficulty: "正常",
  notes: "0/6",
  trappedLeft: 0,
  esp: null,
  esp2: null,
  floor: "上层",
  subtitle: null,
  breath: 1,
  breathHold: false,
  pack: "",
  timer: "0:00",
  safePad: null, mood: "屋里安静", mode: "普通", fps: 60, quality: "自动",
};

interface SoundSettings {
  master: number; music: number; sfx: number;
  subtitles: boolean; vibration: boolean;
}
const DEFAULT_SOUND: SoundSettings = {
  master: 1, music: 1, sfx: 1, subtitles: true, vibration: true,
};
function loadSound(): SoundSettings {
  try {
    const raw = localStorage.getItem("laowu-sound");
    if (raw) return { ...DEFAULT_SOUND, ...JSON.parse(raw) };
  } catch { /* default */ }
  return DEFAULT_SOUND;
}

export const APP_VERSION = "0.60-test";
const SAVE_KEYS_PREFIX = "laowu-";
function collectSave(): string {
  const data: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(SAVE_KEYS_PREFIX) && k !== "laowu-save-v1") data[k] = localStorage.getItem(k) ?? "";
    }
  } catch { /* ignore */ }
  return btoa(unescape(encodeURIComponent(JSON.stringify({ v: 1, app: "laowu", data }))));
}
function applySaveCode(code: string): boolean {
  try {
    const obj = JSON.parse(decodeURIComponent(escape(atob(code.trim())))) as { app?: string; data?: Record<string, string> };
    if (obj.app !== "laowu" || !obj.data) return false;
    for (const [k, v] of Object.entries(obj.data)) if (k.startsWith(SAVE_KEYS_PREFIX)) localStorage.setItem(k, v);
    return true;
  } catch { return false; }
}
function saveSummary() {
  let st: Record<string, number> = {}; let ach = 0; let col = 0;
  try {
    st = JSON.parse(localStorage.getItem("laowu-stats") ?? "{}");
    ach = (JSON.parse(localStorage.getItem("laowu-achievements") ?? "[]") as string[]).length;
    col = (JSON.parse(localStorage.getItem("laowu-collections") ?? "[]") as string[]).length;
  } catch { /* fresh */ }
  return { runs: st.runs ?? 0, escapes: st.escapes ?? 0, fastest: st.fastest ?? 0, ach, col };
}
const TUTORIAL_STEPS: [string, string][] = [
  ["你在老屋里醒来", "五天时间。找黄铜钥匙、断线钳、撬棍，开大门三道锁逃出去；也能走地窖管道、棚屋侧门，或找汽油/火花塞/车钥匙修地下车库的车开出去。"],
  ["移动与看向", "左摇杆移动、右半屏拖动看向，摇杆推满是冲刺。冲刺快，但脚步声会把她引来。"],
  ["她听得见", "走路、响地板、开抽屉、扔东西都有声。潜行（SNEAK）几乎无声，背后她看不见——绕到她身后走。"],
  ["躲起来", "衣柜和床底能躲，后院高草丛潜行蹲入也能躲。被她看见躲进去会被拖出来；躲时按潜行屏息，憋不住喘气会暴露。"],
  ["开锁与工具", "一次只能拿一件工具。武器只能放倒她一阵子，她会爬起来——趁她倒地赶紧搜。"],
  ["被抓不结束", "被抓就过一天，醒来继续，已开的锁保留。第五天被抓才是真失败。戴耳机，听她的哼唱方位。"],
  ["机关与求救", "她进桑拿房时在门外加热能热晕她；门厅铃铛能引她来；花瓶别碰倒。秘密区找信号电池，带去阁楼信号灯守 20 秒也能获救。"],
  ["机关链", "锤子+木板能钉封起始卧室/厨房/书房门拖住她（她会砸开）；剪刀剪后院铁丝网；厨房冬瓜带去工坊铡台切开得阁楼小钥匙开箱；书房座机拨通后玄关座机响引她；玄关画像后有暗格；布玩偶按 Y 放下放哨，她靠近会吱声；保险丝装进地下配电箱全屋来电。"],
  ["井口与机关二", "车库麻绳+阁楼摇柄装后院井口绞盘，摇 8 秒降下去是第六条逃生路；客厅留声机唱起来引她来查，她到跟前会砸坏；厨房煤油灯按 U 开关不耗手电但她更容易察觉，储藏室煤油壶补充；万能钥匙一次性开任意大门锁；肾上腺素按 B 加速 12 秒；下水道水阀放水让蜘蛛减速；厨房燃气灶布气，她进灶边爆燃放倒，你别站近。"],
  ["机关四", "煤块投地下土房锅炉升压，满压她靠近喷蒸汽放倒；浴室淋浴水声引她来查；客厅钢琴琴声引她、她在附近可能被安抚降怒；香薰蜡烛在婴儿房烛台点燃，烛边她更难察觉；阁楼放鸽子去玄关扑腾引开她；后院晾衣床单后能躲15秒；厨房奶酪放储藏室鼠洞，老鼠吱声引她。"],
  ["机关五", "地下车库按汽车喇叭全屋引她来车库；厨房微波炉定时15秒后叮声引她来厨房；胡椒粉潜行撒脚下，她踩中打喷嚏停5秒；浴室毛巾包着工具丢下不出声；衣帽间挂衣后面能躲18秒；后院推秋千吱呀引她来后院；餐厅拉吊灯摇晃，餐厅里她更难察觉你。"],
  ["机关六", "厨房烤面包机定时12秒后弹起声引她来厨房；冰块潜行撒脚下她踩中滑倒8秒、40秒融化，机油泼脚下滑倒12秒；客厅电视雪花噪音引她来客厅，她到跟前会砸坏；窗帘后面能躲16秒；地下水泵水声引她来地下；阁楼摇横梁落灰，阁楼里她更难察觉你。"],
  ["机关七", "厨房电水壶定时10秒后鸣笛声引她来厨房；胶水潜行涂脚下她踩中被粘住7秒、60秒干；缝纫间开缝纫机哒哒声引她来查，她到跟前会砸坏；储藏阁纸箱堆后面能躲18秒；后院开水龙头水声引她来后院；阁楼推倒模特哐当一声引她来阁楼；地下走廊开发电机轰隆声引她来地下，运转时手电慢慢回电。"],
  ["机关八", "书房敲打字机哒哒声引她来查，她到跟前会砸坏；弹珠潜行撒脚下她踩中滑倒6秒、45秒滚散；楼梯柜里能躲16秒；工坊开电钻滋滋声引她来工坊；阁楼八音盒上弦18秒后响声引她来阁楼；厨房高压锅12秒后喷气声引她来厨房；后院拨风车吱呀引她来后院；浴缸里能躲15秒。被盯着时别钻躲藏点，先断视线再躲。"],
  ["机关九", "棚屋开链锯轰鸣引她来查，她到跟前会砸坏；下水道拉铁链把蜘蛛引去排水道20秒；浴室开吹风机嗡嗡引她来查；婴儿房摇摇篮，她在附近可能被安抚降怒；后院敲狗盆狗叫引她来后院；地下隧道推矿车哐当引她来地下；上层浴室冲马桶哗啦引她来上层；香水瓶潜行撒脚下，她踩中停下闻香5秒。"],
  ["机关十", "地下开吸尘器轰鸣引她来查，她到跟前会砸停；厨房电饭煲定时14秒后跳闸声引她来厨房；阁楼望远镜能确认她大致在哪层哪间（冷却60秒）；后院开喷水器水声引她来后院；餐厅桌下能躲16秒；图钉潜行撒脚下，她踩中跳脚停7秒；工坊砂轮磨工具耐久全满，但滋滋声引她来工坊；土房拿铁锹挖补给，挖土声会引她。被盯着时别钻桌下，先断视线再躲。"],
  ["机关十一", "厨房开抽油烟机轰鸣引她来查，她到跟前会关掉；工坊开台锯滋滋引她来工坊；地下车库摇千斤顶哐当引她来地下；阁楼摇牢房铁门哐当引她来阁楼；后院摇篱笆门吱呀引她来后院；秘密区肉房开冷柜嗡嗡引她来秘密区；主卧床幔后面能躲16秒；蜂蜜罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻床幔，先断视线再躲。"],
  ["机关十二", "厨房开搅拌机轰鸣引她来查，她到跟前会关掉；工坊开空压机突突引她来工坊；书房开投影仪风扇嗡嗡引她来书房；阁楼摇摇椅吱呀引她来阁楼；后院开割草机轰鸣引她来后院；秘密区上层开节拍器哒哒引她来秘密区；阳光房绿植后面能躲16秒；沥青桶潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻绿植，先断视线再躲。"],
  ["机关十三", "厨房开洗碗机轰鸣引她来查，她到跟前会关掉；工坊开电焊机滋滋引她来工坊；书房开碎纸机哒哒引她来书房；阁楼开吊扇吱呀引她来阁楼；后院点烧烤炉噼啪引她来后院；秘密区中层开电风扇嗡嗡引她来秘密区；藏书角书架后面能躲16秒；树脂桶潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻书架，先断视线再躲。"],
  ["机关十四", "厨房开榨汁机轰鸣引她来查，她到跟前会关掉；工坊开角磨机滋滋引她来工坊；书房开打印机哒哒引她来书房；阁楼开排气扇嗡嗡引她来阁楼；后院开喷泉哗哗引她来后院；秘密区开除湿机嗡嗡引她来秘密区；屏风后面能躲16秒；松香块潜行撒脚下，她踩中被粘住停6秒。被盯着时别钻屏风，先断视线再躲。"],
  ["机关十五", "厨房开咖啡机轰鸣引她来查，她到跟前会关掉；工坊开冲击钻哒哒引她来工坊；书房开传真机滋滋引她来书房；阁楼开电暖器嗡嗡引她来阁楼；后院开高压水枪哗哗引她来后院；秘密区开空气净化器嗡嗡引她来秘密区；落地钟后面能躲16秒；麦芽糖罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻落地钟后，先断视线再躲。"],
  ["机关十六", "厨房开面条机轰鸣引她来查，她到跟前会关掉；工坊开电锯滋滋引她来工坊；书房开扫描仪滋滋引她来书房；阁楼开加湿器嗡嗡引她来阁楼；后院开吹叶机轰鸣引她来后院；秘密区开烘干机嗡嗡引她来秘密区；衣柜顶上能躲16秒；糖浆罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别爬衣柜顶，先断视线再躲。"],
  ["机关十七", "厨房开豆浆机轰鸣引她来查，她到跟前会关掉；工坊开气钉枪哒哒引她来工坊；书房开电报机哒哒引她来书房；阁楼开电唱机引她来阁楼；后院开修枝剪引她来后院；秘密区开恒温箱嗡嗡引她来秘密区；浴帘后面能躲16秒；果酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻浴帘后，先断视线再躲。"],
  ["机关十八", "厨房开破壁机轰鸣引她来查，她到跟前会关掉；工坊开抛光机滋滋引她来工坊；书房开电动窗帘机引她来书房；阁楼开老电视机引她来阁楼；后院开打草机引她来后院；秘密区开排风机嗡嗡引她来秘密区；淋浴间里能躲16秒；炼乳罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻淋浴间，先断视线再躲。"],
  ["机关十九", "厨房开电饼铛滋滋引她来查，她到跟前会关掉；工坊开气泵突突引她来工坊；书房开空调嗡嗡引她来书房；阁楼开老收音机引她来阁楼；后院开柴油机轰鸣引她来后院；秘密区开制冰机嗡嗡引她来秘密区；衣帽架后面能躲16秒；奶糖罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻衣帽架后，先断视线再躲。"],
  ["机关二十", "厨房开绞肉机轰鸣引她来查，她到跟前会关掉；工坊开电刨滋滋引她来工坊；书房开台扇嗡嗡引她来书房；阁楼开手摇发电机引她来阁楼；后院开水泥搅拌机轰鸣引她来后院；秘密区开真空泵嗡嗡引她来秘密区；钢琴后面能躲16秒；棉花糖罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻钢琴后，先断视线再躲。"],
  ["机关二十一", "厨房开电烤箱滋滋引她来查，她到跟前会关掉；工坊开切割机滋滋引她来工坊；书房开电脑主机嗡嗡引她来书房；阁楼开旧冰箱嗡嗡引她来阁楼；后院开电动喷雾器哗哗引她来后院；秘密区开增压泵嗡嗡引她来秘密区；沙发后面能躲16秒；巧克力酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻沙发后，先断视线再躲。"],
  ["机关二十二", "厨房开电蒸锅滋滋引她来查，她到跟前会关掉；工坊开台钻滋滋引她来工坊；书房开暖风机嗡嗡引她来书房；阁楼开老电扇嗡嗡引她来阁楼；后院开电动三轮车嗡嗡引她来后院；秘密区开老式鼓风机嗡嗡引她来秘密区；门后面能躲16秒；花生酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻门后，先断视线再躲。"],
  ["机关二十三", "厨房开电陶炉滋滋引她来查，她到跟前会关掉；工坊开电圆锯滋滋引她来工坊；书房开电动订书机哒哒引她来书房；阁楼摇手摇风琴引她来阁楼；后院开老式拖拉机轰鸣引她来后院；秘密区开离心机嗡嗡引她来秘密区；壁橱里面能躲16秒；芝麻酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻壁橱，先断视线再躲。"],
  ["机关二十四", "厨房开电炖锅咕嘟引她来查，她到跟前会关掉；工坊开电锤哒哒引她来工坊；书房开电动削笔机滋滋引她来书房；阁楼拨老式座钟引她来阁楼；后院开电动播种机嗡嗡引她来后院；秘密区开空调压缩机嗡嗡引她来秘密区；酒柜后面能躲16秒；豆瓣酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻酒柜后，先断视线再躲。"],
  ["机关二十五", "厨房开空气炸锅滋滋引她来查，她到跟前会关掉；工坊开砂带机滋滋引她来工坊；书房开电动打孔机哒哒引她来书房；阁楼摇手摇磨豆机引她来阁楼；后院开电动施肥机嗡嗡引她来后院；秘密区开冷冻干燥机嗡嗡引她来秘密区；茶柜后面能躲16秒；辣椒酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻茶柜后，先断视线再躲。"],
  ["机关二十六", "厨房开早餐机滋滋引她来查，她到跟前会关掉；工坊开电动扳手哒哒引她来工坊；书房开电动装订机哒哒引她来书房；阁楼摇手摇磨面机引她来阁楼；后院开电动松土机嗡嗡引她来后院；秘密区开超声波清洗机嗡嗡引她来秘密区；鞋柜后面能躲16秒；番茄酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻鞋柜后，先断视线再躲。"],
  ["机关二十七", "厨房开电火锅咕嘟引她来查，她到跟前会关掉；工坊开电动螺丝刀滋滋引她来工坊；书房开电动裁纸机哒哒引她来书房；阁楼摇手摇脱粒机引她来阁楼；后院开电动喷灌机哗哗引她来后院；秘密区开恒温水浴锅嗡嗡引她来秘密区；餐边柜后面能躲16秒；沙拉酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻餐边柜后，先断视线再躲。"],
  ["机关二十八", "厨房开电煎锅滋滋引她来查，她到跟前会关掉；工坊开电动铆钉枪哒哒引她来工坊；书房开电动折纸机哒哒引她来书房；阁楼摇手摇榨油机引她来阁楼；后院开电动割灌机嗡嗡引她来后院；秘密区开真空干燥箱嗡嗡引她来秘密区；碗柜后面能躲16秒；黄油罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻碗柜后，先断视线再躲。"],
  ["机关二十九", "厨房开电烤盘滋滋引她来查，她到跟前会关掉；工坊开电动攻丝机滋滋引她来工坊；书房开电动覆膜机嗡嗡引她来书房；阁楼摇手摇压面机引她来阁楼；后院开电动旋耕机轰鸣引她来后院；秘密区开恒温培养箱嗡嗡引她来秘密区；储物柜后面能躲16秒；奶油罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻储物柜后，先断视线再躲。"],
  ["机关三十", "厨房开电热饭盒滋滋引她来查，她到跟前会关掉；工坊开电动热风枪滋滋引她来工坊；书房开老式幻灯机嗡嗡引她来书房；阁楼摇手摇纺车引她来阁楼；后院开老式抽水机哗哗引她来后院；秘密区开恒温摇床嗡嗡引她来秘密区；斗柜后面能躲16秒；枫糖浆罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻斗柜后，先断视线再躲。"],
  ["机关三十一", "厨房开电煮锅咕嘟引她来查，她到跟前会关掉；工坊开电动卷扬机哒哒引她来工坊；书房开电动绘图仪嗡嗡引她来书房；阁楼摇手摇织布机引她来阁楼；后院开电动碎枝机轰鸣引她来后院；秘密区开恒温水槽嗡嗡引她来秘密区；玄关柜后面能躲16秒；红糖罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻玄关柜后，先断视线再躲。"],
  ["机关三十二", "厨房开电焖锅咕嘟引她来查，她到跟前会关掉；工坊开电动弯管机滋滋引她来工坊；书房开电动压痕机哒哒引她来书房；阁楼摇手摇缫丝机引她来阁楼；后院开电动开沟机轰鸣引她来后院；秘密区开恒温振荡器嗡嗡引她来秘密区；博古架后面能躲16秒；白糖罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻博古架后，先断视线再躲。"],
  ["机关三十三", "厨房开电砂锅咕嘟引她来查，她到跟前会关掉；工坊开电动开槽机滋滋引她来工坊；书房开电动胶装机哒哒引她来书房；阁楼摇手摇轧棉机引她来阁楼；后院开电动培土机轰鸣引她来后院；秘密区开恒温油浴锅嗡嗡引她来秘密区；花架后面能躲16秒；冰糖罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻花架后，先断视线再躲。"],
  ["机关三十四", "厨房开电炒锅滋滋引她来查，她到跟前会关掉；工坊开电动倒角机滋滋引她来工坊；书房开电动标签机哒哒引她来书房；阁楼摇手摇脱水机引她来阁楼；后院开电动移苗机轰鸣引她来后院；秘密区开恒温沙浴锅嗡嗡引她来秘密区；梳妆台后面能躲16秒；桂花蜜罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻梳妆台后，先断视线再躲。"],
  ["机关三十五", "厨房开电汤锅咕嘟引她来查，她到跟前会关掉；工坊开电动铣床滋滋引她来工坊；书房开电动点钞机哒哒引她来书房；阁楼摇手摇绞肉机引她来阁楼；后院开电动收割机轰鸣引她来后院；秘密区开恒温磁力搅拌器嗡嗡引她来秘密区；壁炉后面能躲16秒；枇杷膏罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻壁炉后，先断视线再躲。"],
  ["机关三十六", "厨房开电蒸箱滋滋引她来查，她到跟前会关掉；工坊开电动喷枪滋滋引她来工坊；书房开电动热熔胶枪哒哒引她来书房；阁楼摇手摇水车引她来阁楼；后院开电动锄草机轰鸣引她来后院；秘密区开恒温灭菌器嗡嗡引她来秘密区；橱柜后面能躲16秒；杏子酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻橱柜后，先断视线再躲。"],
  ["机关三十七", "厨房开电炸锅滋滋引她来查，她到跟前会关掉；工坊开电动拉铆枪哒哒引她来工坊；书房开电动速印机哒哒引她来书房；阁楼摇手摇风箱引她来阁楼；后院开电动打捆机轰鸣引她来后院；秘密区开恒温电热套嗡嗡引她来秘密区；药柜后面能躲16秒；桃子酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻药柜后，先断视线再躲。"],
  ["机关三十八", "厨房开电炖盅咕嘟引她来查，她到跟前会关掉；工坊开电动磨光机滋滋引她来工坊；书房开电动压线机哒哒引她来书房；阁楼摇手摇轧花机引她来阁楼；后院开电动耘锄机轰鸣引她来后院；秘密区开恒温超声水槽嗡嗡引她来秘密区；吊柜后面能躲16秒；蓝莓酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻吊柜后，先断视线再躲。"],
  ["机关三十九", "厨房开电慢炖锅咕嘟引她来查，她到跟前会关掉；工坊开电动砂轮机滋滋引她来工坊；书房开电动装订打孔机哒哒引她来书房；阁楼摇手摇压榨机引她来阁楼；后院开电动除草机轰鸣引她来后院；秘密区开恒温水浴振荡器嗡嗡引她来秘密区；立柜后面能躲16秒；草莓酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻立柜后，先断视线再躲。"],
  ["机关四十", "厨房开电蒸蛋器滋滋引她来查，她到跟前会关掉；工坊开电动抛丸机滋滋引她来工坊；书房开电动切纸机哒哒引她来书房；阁楼摇手摇碾米机引她来阁楼；后院开电动起垄机轰鸣引她来后院；秘密区开恒温热风循环箱嗡嗡引她来秘密区；屏柜后面能躲16秒；樱桃酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻屏柜后，先断视线再躲。"],
  ["机关四十一", "厨房开电酸奶机滋滋引她来查，她到跟前会关掉；工坊开电动喷砂机滋滋引她来工坊；书房开电动塑封机哒哒引她来书房；阁楼摇手摇榨汁机引她来阁楼；后院开电动撒肥机轰鸣引她来后院；秘密区开恒温低温箱嗡嗡引她来秘密区；储物架后面能躲16秒；葡萄酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻储物架后，先断视线再躲。"],
  ["机关四十二", "厨房开电温奶器滋滋引她来查，她到跟前会关掉；工坊开电动铆接机哒哒引她来工坊；书房开电动打码机哒哒引她来书房；阁楼摇手摇切菜机引她来阁楼；后院开电动翻土机轰鸣引她来后院；秘密区开恒温干燥塔嗡嗡引她来秘密区；挂毯后面能躲16秒；山楂酱罐潜行泼脚下，她踩中被粘住停6秒。被盯着时别钻挂毯后，先断视线再躲。"],
  ["核心手感", "设置里新增手感与画面：视野角度60到90、走路头晃强度、画面亮度、胶片噪点、字幕字号、触控按钮透明度，拖动立刻生效并保存。摇杆加了死区和细腻曲线，轻推慢走、推满快跑；转视角做了平滑，不再一格一格跳。晕3D就把头晃拉到0、视野拉大。"],
  ["暂存与诱饵", "大门、棚屋、管道出口旁有暂存箱：工具先分段运到存好，空手按互动取出。丢工具按钮（键盘 X）把工具咣当丢地上引她来查，潜行时是轻放无声。潜行搜抽屉慢但无声；同一躲藏点别反复用，她会想起；越往后几天她越快、听得越远，放倒她也越来越短。"],
];

/** banner subtitle per objective phase (objective text before the dash) */
const OBJECTIVE_HINTS: Record<string, string> = {
  "找开锁工具": "黄铜钥匙、断线钳、撬棍——开大门三道锁",
  "去大门开锁": "玄关南墙就是大门",
  "门开了，快跑": "冲出去，别回头",
};

/** per-killer death screen titles */
const DEATH_TITLES: Record<string, string> = {
  devil: "她抓到你了",
  "old-lady": "她抓到你了",
};

export default function GameShell() {
  const engineRef = useRef<Engine | null>(null);
  const autoStartRef = useRef(false);
  const [runId, setRunId] = useState(0);
  const [state, setState] = useState<GameState>("idle");
  const [booted, setBooted] = useState(false);
  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [stats, setStats] = useState<{ seconds: number; kills: number; enemy: string | null }>({
    seconds: 0,
    kills: 0,
    enemy: null,
  });
  const [toast, setToast] = useState<string | null>(null);
  const [resuming, setResuming] = useState(false);
  const [banner, setBanner] = useState<{ title: string; hint: string } | null>(null);
  const [showCredits, setShowCredits] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);
  const [saveCode, setSaveCode] = useState("");
  const [saveMsg, setSaveMsg] = useState("");
  const [logOn, setLogOn] = useState<boolean>(() => { try { return localStorage.getItem("laowu-log") === "1"; } catch { return false; } });
  const [sensitivity, setSensitivity] = useState<number>(() => { try { return Number(localStorage.getItem("laowu-sensitivity") ?? 1) || 1; } catch { return 1; } });
  // v0.60 display feel: FOV/bob/brightness/grain/subtitle size/touch opacity
  const [display, setDisplay] = useState<{fov:number;bob:number;brightness:number;grain:number;subSize:number;touchOpacity:number}>(() => {
    const def = { fov: 72, bob: 1, brightness: 1, grain: 1, subSize: 13, touchOpacity: 1 };
    try { return { ...def, ...JSON.parse(localStorage.getItem("laowu-display") ?? "{}") }; } catch { return def; }
  });
  const applyDisplay = (patch: Partial<typeof display>) => {
    const next = { ...display, ...patch };
    setDisplay(next);
    try { localStorage.setItem("laowu-display", JSON.stringify(next)); } catch { /* ignore */ }
    engineRef.current?.applyDisplaySettings(next);
  };
  const [showCheats, setShowCheats] = useState(false);
  const [cheat, setCheat] = useState({
    playerSpeed: 1, enemySpeed: 1, invincible: false,
    deaf: false, blind: false, frozen: false, noclip: false, fly: false,
    espOutline: false, espFill: false, espLine: false,
  });
  // floating cheat button position (top-center default, draggable)
  const [cheatPos, setCheatPos] = useState<{ x: number; y: number } | null>(null);
  const cheatDragRef = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const titlePressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const applyCheat = (patch: Partial<typeof cheat>) => {
    const next = { ...cheat, ...patch };
    setCheat(next);
    const eng = engineRef.current;
    if (eng) { Object.assign(eng.cheatCfg, next); eng.cheatApply(); }
  };
  const [sound, setSound] = useState<SoundSettings>(loadSound);
  const applySound = (patch: Partial<SoundSettings>) => {
    const next = { ...sound, ...patch };
    setSound(next);
    try { localStorage.setItem("laowu-sound", JSON.stringify(next)); } catch { /* ignore */ }
    engineRef.current?.applyAudioSettings(next);
  };
  const [difficulty, setDifficulty] = useState<string>(() => {
    try { return localStorage.getItem("laowu-difficulty") ?? "normal"; } catch { return "normal"; }
  });
  const pickDifficulty = (id: string) => {
    setDifficulty(id);
    try { localStorage.setItem("laowu-difficulty", id); } catch { /* ignore */ }
    resetRun(false); // engine reads difficulty at construction
  };
  const [mode, setMode] = useState<string>(() => {
    try { return localStorage.getItem("laowu-mode") ?? "normal"; } catch { return "normal"; }
  });
  const pickMode = (id: string) => {
    setMode(id);
    try { localStorage.setItem("laowu-mode", id); } catch { /* ignore */ }
    resetRun(false);
  };
  const [enemyLook, setEnemyLook] = useState<string>(() => {
    try { return localStorage.getItem("laowu-enemy-look") ?? "witch"; } catch { return "witch"; }
  });
  const pickLook = (id: string) => {
    setEnemyLook(id);
    try { localStorage.setItem("laowu-enemy-look", id); } catch { /* ignore */ }
    resetRun(false);
  };
  const [quality, setQuality] = useState<string>(() => {
    try { return localStorage.getItem("laowu-quality") ?? "auto"; } catch { return "auto"; }
  });
  const pickQuality = (id: string) => {
    setQuality(id);
    try { localStorage.setItem("laowu-quality", id); } catch { /* ignore */ }
    engineRef.current?.applyQuality(id);
  };
  const isTouch = useMediaQuery("(pointer: coarse)");
  const portrait = useMediaQuery("(orientation: portrait)");

  const bannerKindRef = useRef("");
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTouchRef = useRef(false);
  useEffect(() => {
    isTouchRef.current = isTouch;
  }, [isTouch]);

  const callbacksRef = useRef<EngineCallbacks>({
    onState: (s) => {
      setState(s);
      if (s !== "paused") setResuming(false); // clears "RESUMING…" feedback
    },
    onHud: (h) => {
      setHud(h);
      // Big objective banner whenever the objective *phase* changes (run
      // start, armed, tier transitions, door open) — not on every HUD tick.
      // New players were missing the tiny corner text entirely.
      const kind = h.objective.split("—")[0].trim();
      if (kind !== bannerKindRef.current) {
        bannerKindRef.current = kind;
        setBanner({ title: h.objective, hint: OBJECTIVE_HINTS[kind] ?? "" });
        if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = setTimeout(() => setBanner(null), 5200);
      }
    },
    onStats: (s) => setStats(s),
    onToast: (m) => setToast(m),
  });

  const handleReady = useCallback((engine: Engine) => {
    engineRef.current = engine;
    engine.applyAudioSettings(loadSound());
    setBooted(true);
    if (autoStartRef.current) {
      autoStartRef.current = false;
      engine.start();
    }
  }, []);

  // Toasts fade out on their own.
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.length > 18 ? 6500 : 3200);
    return () => clearTimeout(id);
  }, [toast]);

  // Rotating to portrait mid-run pauses the game (phones play landscape).
  useEffect(() => {
    if (isTouch && portrait) engineRef.current?.pause();
  }, [isTouch, portrait]);

  const begin = () => {
    let seen = true;
    try { seen = localStorage.getItem("laowu-tutorial-seen") === "1"; } catch { /* ignore */ }
    if (!seen) { setTutorialStep(0); setShowTutorial(true); return; }
    engineRef.current?.start();
  };
  const finishTutorial = (startAfter: boolean) => {
    try { localStorage.setItem("laowu-tutorial-seen", "1"); } catch { /* ignore */ }
    setShowTutorial(false);
    if (startAfter) engineRef.current?.start();
  };
  const resume = () => {
    setResuming(true);
    engineRef.current?.resume();
  };
  /** Tear down the current run and remount a fresh engine. */
  const resetRun = (autoStart: boolean) => {
    autoStartRef.current = autoStart;
    setBooted(false);
    setState("idle");
    setHud(INITIAL_HUD);
    setBanner(null);
    setShowCredits(false);
    bannerKindRef.current = ""; // next run re-announces the objective
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    engineRef.current = null;
    setRunId((r) => r + 1);
  };
  const retry = () => resetRun(true);
  const exitToMenu = () => resetRun(false);

  const mmss = useMemo(() => {
    const m = Math.floor(stats.seconds / 60);
    const s = stats.seconds % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  }, [stats.seconds]);

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-black">
      <GameCanvas key={runId} callbacksRef={callbacksRef} onReady={handleReady} />

      {/* dev/cheat toast — sits above everything */}
      {toast && (
        <div className="font-elite pointer-events-none absolute left-1/2 top-[8%] z-20 -translate-x-1/2 border border-emerald-200/20 bg-black/80 px-5 py-2 text-[12px] tracking-[0.25em] text-emerald-100/90 shadow-[0_0_30px_rgba(0,0,0,0.8)]">
          {toast}
        </div>
      )}

      {/* phones must play in landscape */}
      {isTouch && portrait && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-6 bg-[#0a0905]/97">
          <div className="phone-spin h-16 w-10 rounded-md border-2 border-amber-100/60" />

          <div className="font-elite text-lg tracking-[0.35em] text-amber-100/80">
            ROTATE YOUR DEVICE
          </div>
          <p className="font-elite max-w-xs text-center text-xs leading-5 tracking-[0.15em] text-amber-100/40">
            the house only exists in landscape
          </p>
        </div>
      )}

      {/* touch controls */}
      {isTouch && !portrait && state === "playing" && (
        <TouchControls
          engineRef={engineRef}
          prompt={hud.prompt}
          flashlight={hud.flashlight}
          sneaking={hud.sneaking}
          weapon={hud.weapon}
          opacity={display.touchOpacity}
        />
      )}

      {/* ------------------------------ HUD ------------------------------ */}
      {(state === "playing" || state === "dying") && (
        <div className="pointer-events-none absolute inset-0 cursor-none">
          {/* P5 occlusion: peering out of a hiding spot. The wardrobe is
              near-black with a thin door-crack slit; under the bed the
              frame and shadow swallow the top and bottom of the view. */}
          {hud.hidden === "wardrobe" && (
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(90deg, rgba(2,1,0,0.985) 0%, rgba(2,1,0,0.985) 40%, rgba(2,1,0,0.72) 46%, rgba(2,1,0,0.38) 50%, rgba(2,1,0,0.72) 54%, rgba(2,1,0,0.985) 60%, rgba(2,1,0,0.985) 100%)",
              }}
            />
          )}
          {hud.hidden === "under-bed" && (
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(180deg, rgba(2,1,0,0.94) 0%, rgba(2,1,0,0.62) 30%, rgba(2,1,0,0.14) 60%, rgba(2,1,0,0.6) 100%)",
              }}
            />
          )}

          {/* v0.3 ESP antenna line: top-center -> her head (red; grandpa=blue reserved) */}
          {hud.esp && (
            <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
              <line x1={50} y1={0} x2={hud.esp.x} y2={hud.esp.y} stroke="#ff2a2a" strokeWidth={0.35} />
              <circle cx={hud.esp.x} cy={hud.esp.y} r={1.1} fill="none" stroke="#ff2a2a" strokeWidth={0.35} />
            </svg>
          )}

          {/* crosshair (dims while hidden — nothing to aim at in here) */}
          <div
            className={`absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full ${
              hud.hidden ? "bg-amber-100/15" : "bg-amber-100/40"
            }`}
          />

          {/* hit marker — brief red × when an attack connects */}
          {hud.hitFlash && (
            <div className="font-elite absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-xl leading-none text-red-400/90 [text-shadow:0_0_10px_rgba(255,60,60,0.7)]">
              ×
            </div>
          )}

          {hud.esp2 && (
            <svg className="pointer-events-none absolute inset-0 z-20 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
              <line x1={50} y1={0} x2={hud.esp2.x} y2={hud.esp2.y} stroke="#2a7fff" strokeWidth={0.35} />
              <circle cx={hud.esp2.x} cy={hud.esp2.y} r={1.1} fill="none" stroke="#2a7fff" strokeWidth={0.35} />
            </svg>
          )}
          {/* objective — bright + glowing so new players actually see it */}
          <div className="font-elite absolute left-5 top-4 text-sm tracking-[0.25em] text-amber-50/95 [text-shadow:0_0_14px_rgba(255,225,150,0.5)]">
            {hud.objective} · {hud.mode}模式 · 她：{hud.mood} · {hud.floor} · 第 {hud.day} 天 · 预设 {hud.preset}/5 · {hud.difficulty} · 纸条 {hud.notes} · 🔦{Math.round(hud.battery * 100)}% · ⏱{hud.timer} · {hud.fps}帧 · 画质{hud.quality}
          </div>
          <div className="font-elite absolute left-5 top-10 text-[12px] tracking-[0.2em] text-amber-100/70 [text-shadow:0_0_10px_rgba(0,0,0,0.8)]">
            {hud.pack}
          </div>
          {hud.safePad !== null && (
            <div className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-amber-100/30 bg-black/85 p-5 text-center">
              <div className="font-elite text-sm tracking-[0.4em] text-amber-100/80">保险箱密码</div>
              <div className="font-elite my-3 text-3xl tracking-[0.6em] text-amber-50">{hud.safePad}</div>
              <div className="grid grid-cols-3 gap-2">
                {["1","2","3","4","5","6","7","8","9","","0","✕"].map((d, i) => (
                  <button key={i} disabled={!d}
                    className="font-elite rounded-lg border border-amber-100/30 bg-white/5 px-5 py-3 text-lg text-amber-100 disabled:opacity-0"
                    onPointerDown={() => d === "✕" ? engineRef.current?.safeClose() : engineRef.current?.safeDigit(d)}>
                    {d}
                  </button>
                ))}
              </div>
              <div className="font-elite mt-3 text-[11px] tracking-[0.25em] text-amber-100/40">线索在上层书房纸条上</div>
            </div>
          )}

          {/* objective banner — announces goal changes front and center */}
          {banner && (
            <div className="objective-pop absolute left-1/2 top-[28%] border-y border-amber-100/15 bg-black/45 px-10 py-4 text-center shadow-[0_0_50px_rgba(0,0,0,0.55)] backdrop-blur-[2px]">
              <div className="font-elite text-[11px] tracking-[0.55em] text-amber-100/55">
                OBJECTIVE
              </div>
              <div className="font-elite mt-2 whitespace-nowrap text-2xl tracking-[0.3em] text-amber-50 [text-shadow:0_0_26px_rgba(255,230,160,0.7)]">
                {banner.title}
              </div>
              <div className="font-elite mt-3 text-[12px] tracking-[0.28em] text-amber-100/80">
                {banner.hint}
              </div>
            </div>
          )}

          {/* active cheats — always visible while any cheat is on */}
          {hud.cheats && (
            <div className="font-elite absolute left-5 top-16 text-[11px] tracking-[0.25em] text-emerald-300/80 [text-shadow:0_0_10px_rgba(60,255,160,0.35)]">
              CHEATS: {hud.cheats}
            </div>
          )}

          {hud.trappedLeft > 0 && (
            <div className="font-elite absolute bottom-[24%] left-1/2 -translate-x-1/2 animate-pulse text-lg tracking-[0.3em] text-red-300 [text-shadow:0_0_16px_rgba(255,40,40,0.7)]">
              被夹住了！挣脱中… {hud.trappedLeft}
            </div>
          )}

          {/* sneaking / hidden indicator */}
          {hud.hidden ? (
            <div className="font-elite absolute bottom-14 left-1/2 -translate-x-1/2 text-[11px] tracking-[0.4em] text-amber-100/55 [text-shadow:0_0_10px_rgba(255,220,150,0.25)]">
              — 躲好了 · 别出声 —
            </div>
          ) : (
            hud.sneaking && (
              <div className="font-elite absolute bottom-14 left-1/2 -translate-x-1/2 text-[11px] tracking-[0.4em] text-amber-100/45">
                — 潜行中 —
              </div>
            )
          )}

          {/* the thing hunting you, or the kill-chain score in the gaps */}
          <div className="font-elite absolute bottom-4 left-5 text-sm tracking-[0.3em] text-amber-100/60">
            {hud.downedLeft > 0
              ? `她倒地中 · ${hud.downedLeft} 秒后爬起来`
              : hud.enemy
                ? `⚠ ${hud.enemy}在屋里`
                : hud.locks}
          </div>

          {/* key hints (desktop only) */}
          {!isTouch && (
            <div className="font-elite absolute bottom-4 right-5 text-[11px] tracking-[0.25em] text-amber-100/35">
              [F] TORCH {hud.flashlight ? "ON" : "OFF"} · [SHIFT] RUN · [C] SNEAK{" "}
              {hud.sneaking ? "ON" : "OFF"}
            </div>
          )}

          {/* equipped weapon + ammo, slot hints (not while hidden) */}
          {hud.weapon && !hud.hidden && (
            <div className="font-elite absolute bottom-10 right-5 text-right">
              <div className="text-sm tracking-[0.3em] text-amber-100/85 [text-shadow:0_0_12px_rgba(255,220,150,0.35)]">
                {hud.weapon.name}
                {hud.weapon.ammo !== null && (
                  <span className={hud.weapon.ammo === 0 ? "text-red-300/90" : ""}>
                    {" "}• {hud.weapon.ammo}
                  </span>
                )}
              </div>
              {hud.slots && (
                <div className="mt-1 text-[10px] tracking-[0.2em] text-amber-100/35">
                  {hud.slots}
                </div>
              )}
            </div>
          )}

          {/* stamina */}
          {hud.stamina < 0.995 && (
            <div className="absolute bottom-9 left-1/2 h-[3px] w-44 -translate-x-1/2 overflow-hidden rounded bg-white/10">
              <div
                className={`h-full transition-[width] duration-150 ${
                  hud.stamina < 0.25 ? "bg-red-400/80" : "bg-amber-100/70"
                }`}
                style={{ width: `${hud.stamina * 100}%` }}
              />
            </div>
          )}

          {/* v0.5 sound subtitles */}
          {hud.subtitle && (
            <div className="font-elite absolute bottom-[11%] left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/65 px-4 py-1.5 tracking-[0.2em] text-amber-50/95" style={{ fontSize: display.subSize }}>
              {hud.subtitle}
            </div>
          )}

          {/* v0.5 breath meter while hidden */}
          {hud.hidden && (
            <div className="absolute bottom-[21%] left-1/2 w-44 -translate-x-1/2 text-center">
              <div className="font-elite mb-1 text-[11px] tracking-[0.3em] text-sky-100/80">
                {hud.breathHold ? "屏息中…" : "按潜行键屏息"}
              </div>
              <div className="h-[4px] overflow-hidden rounded bg-white/10">
                <div
                  className={`h-full transition-[width] duration-150 ${hud.breath < 0.3 ? "bg-red-400/90" : "bg-sky-200/80"}`}
                  style={{ width: `${hud.breath * 100}%` }}
                />
              </div>
            </div>
          )}

          {/* interaction prompt */}
          {hud.prompt && (
            <div className="font-elite absolute bottom-[18%] left-1/2 -translate-x-1/2 animate-pulse text-base tracking-[0.3em] text-amber-100/90 [text-shadow:0_0_12px_rgba(255,220,150,0.5)]">
              {hud.prompt}
            </div>
          )}
        </div>
      )}


      {showTutorial && state === "idle" && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/85 px-6">
          <div className="w-full max-w-md rounded-3xl border border-amber-100/25 bg-[#14110a] px-7 py-7 text-center shadow-[0_20px_60px_rgba(0,0,0,0.9)]">
            <div className="font-elite text-[11px] tracking-[0.5em] text-amber-100/40">新手引导 {tutorialStep + 1}/{TUTORIAL_STEPS.length}</div>
            <h3 className="font-elite mt-3 text-2xl tracking-[0.2em] text-amber-50">{TUTORIAL_STEPS[tutorialStep][0]}</h3>
            <p className="font-elite mt-4 min-h-20 text-left text-[14px] leading-7 text-amber-100/70">{TUTORIAL_STEPS[tutorialStep][1]}</p>
            <div className="mt-2 flex justify-center gap-1.5">
              {TUTORIAL_STEPS.map((_, i) => (
                <span key={i} className={`h-1.5 w-5 rounded-full ${i === tutorialStep ? "bg-amber-100" : "bg-amber-100/20"}`} />
              ))}
            </div>
            <div className="mt-6 flex items-center justify-between gap-3">
              <button className="font-elite px-3 py-2 text-[12px] tracking-[0.25em] text-amber-100/45"
                onClick={() => finishTutorial(false)}>跳过</button>
              <div className="flex gap-2">
                {tutorialStep > 0 && (
                  <button className="font-elite border border-amber-100/35 px-5 py-2.5 text-sm tracking-[0.25em] text-amber-100/75"
                    onClick={() => setTutorialStep(tutorialStep - 1)}>上一步</button>
                )}
                {tutorialStep < TUTORIAL_STEPS.length - 1 ? (
                  <button className="font-elite bg-amber-100/90 px-6 py-2.5 text-sm tracking-[0.25em] text-black"
                    onClick={() => setTutorialStep(tutorialStep + 1)}>下一步</button>
                ) : (
                  <button className="font-elite bg-amber-100/90 px-6 py-2.5 text-sm tracking-[0.25em] text-black"
                    onClick={() => finishTutorial(true)}>进入老屋</button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* v0.3 cheat menu: floating circular button (top-center, draggable) */}
      <div
        className="absolute z-40"
        style={
          cheatPos
            ? { left: cheatPos.x, top: cheatPos.y }
            : { left: "50%", top: 10, transform: "translateX(-50%)" }
        }
      >
        <button
          aria-label="作弊菜单"
          aria-expanded={showCheats}
          className={`flex h-14 w-14 touch-none select-none items-center justify-center rounded-full border-2 text-[12px] font-bold tracking-widest shadow-[0_4px_18px_rgba(0,0,0,0.65)] backdrop-blur ${showCheats ? "border-red-300 bg-red-600/90 text-white" : "border-red-500/80 bg-[#14161c]/90 text-red-100"}`}
          onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            cheatDragRef.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false };
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* WebView quirk */ }
          }}
          onPointerMove={(e) => {
            const d = cheatDragRef.current;
            if (!d) return;
            // v0.4 fix: tap vs drag by 12px threshold. v0.3 marked any
            // pointermove jitter as a drag, so taps never toggled.
            if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 12) return;
            d.moved = true;
            setCheatPos({
              x: Math.max(0, Math.min(window.innerWidth - 56, e.clientX - d.dx)),
              y: Math.max(0, Math.min(window.innerHeight - 56, e.clientY - d.dy)),
            });
          }}
          onPointerUp={() => {
            if (cheatDragRef.current && !cheatDragRef.current.moved) setShowCheats((v) => !v);
            cheatDragRef.current = null;
          }}
          onPointerCancel={() => { cheatDragRef.current = null; }}
        >
          {showCheats ? "关闭" : "作弊"}
        </button>
        {showCheats && (
          <div className="absolute left-1/2 top-14 max-h-[78vh] w-72 -translate-x-1/2 overflow-y-auto rounded-2xl border border-white/10 bg-[#14161c]/95 p-4 shadow-[0_12px_40px_rgba(0,0,0,0.8)] backdrop-blur">
            <div className="mb-3 text-center text-sm font-bold tracking-[0.3em] text-red-100">作弊菜单</div>
            <div className="mb-3 text-center text-[11px] text-zinc-400">ESP 与全部作弊默认关闭，点开关才开</div>
            <div className="flex flex-col gap-3 text-[13px] text-zinc-200">
              <label className="block">
                <span className="mb-1 flex justify-between"><span>玩家速度</span><span className="text-red-300">×{cheat.playerSpeed.toFixed(1)}</span></span>
                <input type="range" min={0.5} max={3} step={0.1} value={cheat.playerSpeed}
                  onChange={(e) => applyCheat({ playerSpeed: Number(e.target.value) })} className="w-full accent-red-500" />
              </label>
              <label className="block">
                <span className="mb-1 flex justify-between"><span>她速度</span><span className="text-red-300">×{cheat.enemySpeed.toFixed(1)}</span></span>
                <input type="range" min={0} max={2} step={0.1} value={cheat.enemySpeed}
                  onChange={(e) => applyCheat({ enemySpeed: Number(e.target.value) })} className="w-full accent-red-500" />
              </label>
              {([
                ["invincible", "无敌（抓不到）"],
                ["deaf", "她耳聋"],
                ["blind", "她眼瞎"],
                ["frozen", "她冻结"],
                ["noclip", "穿墙"],
                ["fly", "飞行（空格升/Z降）"],
                ["espOutline", "ESP 描边"],
                ["espFill", "ESP 隔墙填充"],
                ["espLine", "ESP 天线线"],
              ] as const).map(([key, label]) => (
                <button key={key} onClick={() => applyCheat({ [key]: !cheat[key] })}
                  className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
                  <span>{label}</span>
                  <span className={`relative h-6 w-11 rounded-full transition-colors ${cheat[key] ? "bg-red-500" : "bg-zinc-600"}`}>
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${cheat[key] ? "left-[22px]" : "left-0.5"}`} />
                  </span>
                </button>
              ))}
              <div className="grid grid-cols-2 gap-2">
                <button className="rounded-lg bg-white/8 px-2 py-2.5" onClick={() => engineRef.current?.cheatUnlockAll()}>解锁全部锁</button>
                <button className="rounded-lg bg-white/8 px-2 py-2.5" onClick={() => engineRef.current?.cheatGiveAll()}>给全部物品</button>
                <button className="rounded-lg bg-white/8 px-2 py-2.5" onClick={() => engineRef.current?.cheatSkipDay()}>跳到下一天</button>
                <button className="rounded-lg bg-white/8 px-2 py-2.5" onClick={() => engineRef.current?.cheatKnockDown()}>立刻放倒她</button>
                <button className="rounded-lg bg-white/8 px-2 py-2.5" onClick={() => engineRef.current?.cheatFullBattery()}>手电回满</button>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-zinc-400">预设</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} className="flex-1 rounded-lg bg-white/8 py-2"
                    onClick={() => {
                      try { localStorage.setItem("laowu-preset", String(n - 1)); } catch { /* ignore */ }
                      setShowCheats(false);
                      resetRun(false);
                    }}>{n}</button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* --------------------------- START MENU --------------------------- */}
      {state === "idle" && (
        <div onPointerDown={() => engineRef.current?.unlockAudio()}>
        <Overlay vhs>
          {showCredits ? (
            <>
              <h2 className="vhs-title font-elite text-3xl tracking-[0.35em] text-amber-50/90">
                关于
              </h2>
              <div className="mt-5 flex w-full max-w-md items-center gap-4 rounded-3xl border border-amber-100/20 bg-black/50 px-6 py-5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="./icon.png" alt="" className="h-16 w-16 rounded-2xl" />
                <div className="text-left">
                  <div className="font-elite text-xl tracking-[0.25em] text-amber-50">老屋惊魂</div>
                  <div className="font-elite mt-1 text-[12px] tracking-[0.2em] text-amber-100/50">版本 v{APP_VERSION} · AGPLv3 开源</div>
                </div>
              </div>
              <div className="mt-4 w-full max-w-md overflow-hidden rounded-2xl border border-amber-100/15 bg-black/40 text-left">
                <div className="font-elite px-5 pt-3 text-[11px] tracking-[0.4em] text-amber-100/40">关于</div>
                {[
                  ["查看源码", "github.com/liyuzhou79-star/TuxunLaowu", "https://github.com/liyuzhou79-star/TuxunLaowu"],
                  ["开源许可", "本作改动 AGPLv3，上游代码 MIT", "https://github.com/liyuzhou79-star/TuxunLaowu/blob/main/LICENSE"],
                  ["取得更新", "发布页下载最新测试版", "https://github.com/liyuzhou79-star/TuxunLaowu/releases"],
                ].map(([t, sub, href]) => (
                  <a key={t} href={href} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-white/5">
                    <span><span className="font-elite block text-[14px] text-amber-50/90">{t}</span>
                    <span className="font-elite block text-[11px] text-amber-100/40">{sub}</span></span>
                    <span className="text-amber-100/40">›</span>
                  </a>
                ))}
                <div className="font-elite px-5 pt-2 text-[11px] tracking-[0.4em] text-amber-100/40">侦错</div>
                <button className="flex w-full items-center justify-between px-5 py-3 text-left hover:bg-white/5"
                  onClick={() => { const n = !logOn; setLogOn(n); try { localStorage.setItem("laowu-log", n ? "1" : "0"); } catch { /* ignore */ } }}>
                  <span><span className="font-elite block text-[14px] text-amber-50/90">保存日志</span>
                  <span className="font-elite block text-[11px] text-amber-100/40">记录版本与存档摘要，方便反馈问题</span></span>
                  <span className={`relative h-6 w-11 shrink-0 rounded-full ${logOn ? "bg-amber-200" : "bg-zinc-600"}`}>
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${logOn ? "left-[22px]" : "left-0.5"}`} /></span>
                </button>
                <button className="flex w-full items-center justify-between px-5 py-3 text-left hover:bg-white/5"
                  onClick={() => {
                    const sm = saveSummary();
                    const text = `老屋惊魂 v${APP_VERSION} 日志\n总局 ${sm.runs} 逃脱 ${sm.escapes} 成就 ${sm.ach}/14 收藏 ${sm.col}/8\n难度 ${difficulty} 模式 ${mode} 形象 ${enemyLook} 画质 ${quality}\n`;
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
                    a.download = "laowu-log.txt"; a.click(); URL.revokeObjectURL(a.href);
                  }}>
                  <span><span className="font-elite block text-[14px] text-amber-50/90">导出日志</span>
                  <span className="font-elite block text-[11px] text-amber-100/40">下载 laowu-log.txt</span></span>
                  <span className="text-amber-100/40">›</span>
                </button>
              </div>
              <div className="font-elite mt-8 flex max-h-[62vh] max-w-md flex-col items-center gap-3 overflow-y-auto text-center text-[13px] leading-6 tracking-[0.12em] text-amber-100/55">
                <p>关于 / 致谢</p>
                <p>感谢上游开源游戏作者 Profexor（jennofrie/Horror-Granny，代码 MIT 许可证），本作在其基础上二次修改，上游版权声明保留于 LICENSE。</p>
                <p className="text-amber-100/35">
                  感谢 CC0 / CC-BY 素材作者：Kenney、Kevin MacLeod、TinyWorlds、Bob Smaude、Ko'asuna、ExileGL，以及 Sketchfab 模型作者 Vlasov Daniil、Slayer4Demons、Oliver Triplett、SuperMopsek、Kuutti Siitonen、donnichols、glezova、Coozy、MaX3Dd、Matthew Collings、sergeilihandristov、FordVFX、MAR.COS.、Marsy、Meerschaum Digital 等；完整署名与来源见 public/assets/ATTRIBUTION.md。
                </p>
                <p className="text-amber-100/35">
                  感谢 Three.js、Next.js、React、WebAudio 等开源项目。敌人形象模型：女巫、白裙女鬼与拄拐老太太来自 Mint（mint.gg）CC0 1.0 静态模型，游戏内程序化动画。钢琴采样：Salamander Grand Piano（雅马哈 C5 真钢琴录音），Alexander Holm，CC BY 3.0，经 Tone.js 分发。
                </p>
                <p className="text-amber-100/35">
                  感谢 Granny Wiki 贡献者的参考文档，帮助我们理解恐怖逃脱玩法的房间功能与连接逻辑；我们只学习机制与结构原则，户型、角色、素材与文本均为自有。
                </p>
                <p className="text-amber-100/35">
                  本作受经典恐怖逃脱游戏启发，与 DVloper 无任何隶属、合作或背书关系；未使用其模型、贴图、声音、名字或代码。
                </p>
                <p className="text-amber-100/35">
                  本作改动以 AGPLv3 开源；作弊菜单与 ESP 默认关闭，在面板里手动开启。
                </p>
                <GalleryBlock />
              </div>
              <div className="mt-7 flex items-center gap-8">
                <GitHubBadge />
                
              </div>
              <ArmedButton
                onClick={() => setShowCredits(false)}
                className="font-elite mt-10 border border-amber-100/30 px-10 py-2.5 text-sm tracking-[0.4em] text-amber-100/70 transition-all hover:border-amber-100/80 hover:bg-amber-100/5"
              >
                返回
              </ArmedButton>
            </>
) : showSettings ? (
            <>
              <h2 className="vhs-title font-elite text-3xl tracking-[0.35em] text-amber-50/90">设置</h2>
              <div className="mt-2 flex w-full max-w-md flex-col items-center pb-2">
              <div className="mt-7 flex items-center gap-3">
                <span className="font-elite text-[12px] tracking-[0.3em] text-amber-100/40">难度</span>
                {[
                  { id: "easy", name: "简单" },
                  { id: "normal", name: "正常" },
                  { id: "fast", name: "飞快" },
                ].map((d) => (
                  <button
                    key={d.id}
                    onClick={() => pickDifficulty(d.id)}
                    className={`font-elite border px-5 py-2 text-sm tracking-[0.3em] transition-all ${
                      difficulty === d.id
                        ? "border-amber-100 bg-amber-100/90 text-black"
                        : "border-amber-100/35 text-amber-100/65 hover:border-amber-100/80"
                    }`}
                  >
                    {d.name}
                  </button>
                ))}
              </div>

              <div className="mt-4 w-full max-w-md rounded-xl border border-amber-100/15 bg-black/40 px-5 py-4">
                <div className="font-elite mb-3 text-center text-[12px] tracking-[0.4em] text-amber-100/60">模式</div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "normal", name: "普通" },
                    { id: "practice", name: "练习" },
                    { id: "nightmare", name: "噩梦" },
                    { id: "timed", name: "计时" },
                    { id: "daily", name: "每日挑战" },
                    { id: "extra", name: "额外锁" },
                  ].map((m) => (
                    <button key={m.id} onClick={() => pickMode(m.id)}
                      className={`font-elite whitespace-normal break-keep border px-2 py-2 text-[13px] leading-5 transition-all ${
                        mode === m.id ? "border-amber-100 bg-amber-100/90 text-black" : "border-amber-100/35 text-amber-100/60"}`}>
                      {m.name}
                    </button>
                  ))}
                </div>
                <div className="font-elite mt-2 text-center text-[10px] leading-4 tracking-[0.12em] text-amber-100/35">
                  练习她不在家 · 噩梦更暗更快多一道电锁 · 计时12分钟 · 每日固定预设 · 额外锁找螺丝刀开电锁
                </div>
              </div>

              {/* v0.6 enemy appearance picker + real 3D drag preview */}
              <div className="mt-4 w-full max-w-md rounded-xl border border-amber-100/15 bg-black/40 px-5 py-4">
                <div className="font-elite mb-3 text-center text-[12px] tracking-[0.4em] text-amber-100/60">
                  敌人形象（拖动预览可旋转，全身）
                </div>
                <LookPreview look={enemyLook} />
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[
                    { id: "witch", name: "女巫" },
                    { id: "witch-red", name: "血裙女巫" },
                    { id: "ghost", name: "白裙女鬼" },
                    { id: "ghost-pale", name: "苍白女鬼" },
                    { id: "cane", name: "拄拐老太太" },
                    { id: "procedural", name: "程序化老太太" },
                  ].map((o) => (
                    <button key={o.id} onClick={() => pickLook(o.id)}
                      className={`font-elite whitespace-normal break-keep border px-2 py-2 text-[13px] leading-5 tracking-normal transition-all ${
                        enemyLook === o.id
                          ? "border-amber-100 bg-amber-100/90 text-black"
                          : "border-amber-100/35 text-amber-100/60"}`}>
                      {o.name}
                    </button>
                  ))}
                </div>
                <div className="font-elite mt-2 text-center text-[10px] tracking-[0.15em] text-amber-100/35">
                  女巫/白裙女鬼/拄拐为 CC0 静态模型，游戏内程序化摆动动画；默认女巫
                </div>
              </div>

              {/* v0.10 quality tiers */}
              <div className="mt-4 w-full max-w-md rounded-xl border border-amber-100/15 bg-black/40 px-5 py-4">
                <div className="font-elite mb-3 text-center text-[12px] tracking-[0.4em] text-amber-100/60">画质</div>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { id: "auto", name: "自动" },
                    { id: "smooth", name: "流畅" },
                    { id: "balanced", name: "均衡" },
                    { id: "pretty", name: "精美" },
                  ].map((q) => (
                    <button key={q.id} onClick={() => pickQuality(q.id)}
                      className={`font-elite whitespace-normal break-keep border px-2 py-2 text-[13px] leading-5 transition-all ${
                        quality === q.id ? "border-amber-100 bg-amber-100/90 text-black" : "border-amber-100/35 text-amber-100/60"}`}>
                      {q.name}
                    </button>
                  ))}
                </div>
                <div className="font-elite mt-2 text-center text-[10px] leading-4 tracking-[0.12em] text-amber-100/35">
                  自动按帧率调分辨率 · 流畅关泛光降阴影保帧 · 精美全开 · 点选立刻生效
                </div>
              </div>

              {/* v0.5 sound settings */}
              <div className="mt-4 w-full max-w-md rounded-xl border border-amber-100/15 bg-black/40 px-5 py-4">
                <div className="font-elite mb-3 text-center text-[12px] tracking-[0.4em] text-amber-100/60">
                  声音设置
                </div>
                {([
                  ["master", "主音量"],
                  ["music", "音乐"],
                  ["sfx", "音效"],
                ] as const).map(([key, label]) => (
                  <label key={key} className="font-elite mb-2 flex items-center gap-3 text-[12px] tracking-[0.2em] text-amber-100/70">
                    <span className="w-14">{label}</span>
                    <input
                      type="range" min={0} max={1} step={0.05} value={sound[key]}
                      onChange={(e) => applySound({ [key]: Number(e.target.value) })}
                      className="flex-1 accent-amber-200"
                    />
                    <span className="w-10 text-right">{Math.round(sound[key] * 100)}%</span>
                  </label>
                ))}
                <div className="mt-3 flex justify-center gap-3">
                  {([
                    ["subtitles", "声音字幕"],
                    ["vibration", "振动反馈"],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => applySound({ [key]: !sound[key] })}
                      className={`font-elite border px-4 py-1.5 text-[12px] tracking-[0.25em] transition-all ${
                        sound[key]
                          ? "border-amber-100 bg-amber-100/90 text-black"
                          : "border-amber-100/35 text-amber-100/60"
                      }`}
                    >
                      {label}{sound[key] ? " 开" : " 关"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 w-full max-w-md rounded-xl border border-amber-100/15 bg-black/40 px-5 py-4">
                <div className="font-elite mb-3 text-center text-[12px] tracking-[0.4em] text-amber-100/60">手感与画面</div>
                <label className="font-elite flex items-center gap-3 text-[12px] tracking-[0.2em] text-amber-100/70">
                  <span className="w-14">看向</span>
                  <input type="range" min={0.4} max={2} step={0.1} value={sensitivity}
                    onChange={(e) => { const v = Number(e.target.value); setSensitivity(v); try { localStorage.setItem("laowu-sensitivity", String(v)); } catch { /* ignore */ } }}
                    className="flex-1 accent-amber-200" />
                  <span className="w-10 text-right">×{sensitivity.toFixed(1)}</span>
                </label>
                {([
                  ["视野", display.fov, 60, 90, 1, (v:number)=>applyDisplay({fov:v}), `${Math.round(display.fov)}°`],
                  ["头晃", display.bob*100, 0, 100, 5, (v:number)=>applyDisplay({bob:v/100}), `${Math.round(display.bob*100)}%`],
                  ["亮度", display.brightness*100, 70, 140, 5, (v:number)=>applyDisplay({brightness:v/100}), `${Math.round(display.brightness*100)}%`],
                  ["噪点", display.grain*100, 0, 100, 5, (v:number)=>applyDisplay({grain:v/100}), `${Math.round(display.grain*100)}%`],
                  ["字幕", display.subSize, 11, 20, 1, (v:number)=>applyDisplay({subSize:v}), `${Math.round(display.subSize)}px`],
                  ["按钮", display.touchOpacity*100, 30, 100, 5, (v:number)=>applyDisplay({touchOpacity:v/100}), `${Math.round(display.touchOpacity*100)}%`],
                ] as [string,number,number,number,number,(v:number)=>void,string][]).map(([label,val,min,max,step,onChange,show]) => (
                  <label key={label} className="font-elite mt-2 flex items-center gap-3 text-[12px] tracking-[0.2em] text-amber-100/70">
                    <span className="w-14">{label}</span>
                    <input type="range" min={min} max={max} step={step} value={val}
                      onChange={(e) => onChange(Number(e.target.value))}
                      className="flex-1 accent-amber-200" />
                    <span className="w-10 text-right">{show}</span>
                  </label>
                ))}
              </div>

              <div className="mt-4 w-full max-w-md rounded-xl border border-amber-100/15 bg-black/40 px-5 py-4">
                <div className="font-elite mb-3 text-center text-[12px] tracking-[0.4em] text-amber-100/60">存档管理</div>
                <div className="grid grid-cols-2 gap-2">
                  <button className="font-elite border border-amber-100/35 px-2 py-2 text-[13px] text-amber-100/75"
                    onClick={() => { const c = collectSave(); setSaveCode(c); try { localStorage.setItem("laowu-save-v1", c); } catch { /* ignore */ }
                      void navigator.clipboard?.writeText(c).catch(() => {}); setSaveMsg("存档码已生成并复制，粘贴保存好"); }}>导出存档码</button>
                  <button className="font-elite border border-amber-100/35 px-2 py-2 text-[13px] text-amber-100/75"
                    onClick={() => { if (applySaveCode(saveCode)) { setSaveMsg("导入成功，正在重开…"); setTimeout(() => resetRun(false), 600); } else setSaveMsg("存档码不对，检查粘贴内容"); }}>导入存档码</button>
                </div>
                <textarea value={saveCode} onChange={(e) => setSaveCode(e.target.value)} rows={3}
                  placeholder="导出后这里会出现存档码；导入时把存档码粘贴到这里"
                  className="font-elite mt-2 w-full rounded border border-amber-100/20 bg-black/50 px-3 py-2 text-[11px] text-amber-100/80" />
                {saveMsg && <div className="font-elite mt-2 text-center text-[11px] text-amber-100/60">{saveMsg}</div>}
                <div className="mt-3 flex justify-center gap-3">
                  <button className="font-elite border border-amber-100/35 px-4 py-1.5 text-[12px] tracking-[0.25em] text-amber-100/70"
                    onClick={() => { setShowSettings(false); setTutorialStep(0); setShowTutorial(true); }}>重看新手引导</button>
                  <button className="font-elite border border-red-300/40 px-4 py-1.5 text-[12px] tracking-[0.25em] text-red-200/80"
                    onClick={() => { if (saveMsg === "再点一次确认清空") {
                        try { const ks: string[] = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith("laowu-")) ks.push(k); } ks.forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
                        setSaveMsg("已清空，正在重开…"); setTimeout(() => resetRun(false), 600);
                      } else setSaveMsg("再点一次确认清空"); }}>清空存档</button>
                </div>
              </div>

              </div>
              <ArmedButton onClick={() => setShowSettings(false)}
                className="font-elite mt-5 border border-amber-100/30 px-10 py-2.5 text-sm tracking-[0.4em] text-amber-100/70 transition-all hover:border-amber-100/80 hover:bg-amber-100/5">
                返回
              </ArmedButton>
            </>
          ) : (
            <>
              <div className="flicker-slow font-elite text-[11px] tracking-[0.6em] text-amber-200/40">
                测试版 · v{APP_VERSION}
              </div>
              <h1
                className="vhs-title font-elite mt-3 select-none text-5xl tracking-[0.14em] text-amber-50/95 sm:text-6xl"
                onPointerDown={() => {
                  titlePressRef.current = setTimeout(() => setShowCheats(true), 900);
                }}
                onPointerUp={() => { if (titlePressRef.current) clearTimeout(titlePressRef.current); }}
                onPointerLeave={() => { if (titlePressRef.current) clearTimeout(titlePressRef.current); }}
              >
                老屋惊魂
              </h1>
              <p className="font-elite mt-6 max-w-md text-center text-sm leading-6 text-amber-100/45">
                五天时间。找黄铜钥匙、断线钳、撬棍，开大门三道锁逃出去。
                她听得见脚步和响地板，躲衣柜床底，关门能拖她，石子能引开她。
              </p>

              {isTouch ? (
                <div className="font-elite mt-7 grid grid-cols-2 gap-x-10 gap-y-1.5 text-[12px] tracking-[0.2em] text-amber-100/35">
                  <span>左摇杆 — 移动</span>
                  <span>右半屏 — 看向</span>
                  <span>摇杆推满 — 冲刺</span>
                  <span>按钮 — 手电/潜行/攻击</span>
                </div>
              ) : (
                <div className="font-elite mt-7 grid grid-cols-2 gap-x-10 gap-y-1.5 text-[12px] tracking-[0.2em] text-amber-100/35">
                  <span>WASD — 移动</span>
                  <span>鼠标 — 看向</span>
                  <span>左键 — 攻击</span>
                  <span>E — 互动</span>
                  <span>1-5 — 武器</span>
                  <span>Shift — 冲刺</span>
                  <span>C — 潜行</span>
                  <span>F — 手电</span>
                  <span>Esc — 暂停</span>
                  <span>Q — 放闹钟诱饵</span>
                  <span>H — 用绷带</span>
                  <span>R — 防狼喷雾</span>
                  <span>T — 冰冻陷阱</span>
                </div>
              )}

              <div className="mt-7 flex flex-wrap items-center justify-center gap-4">
                <button
                  onClick={begin}
                  disabled={!booted}
                  className="font-elite group flex items-center gap-3 bg-amber-100/90 px-10 py-3 text-base tracking-[0.4em] text-black transition-all hover:bg-amber-50 hover:shadow-[0_0_30px_rgba(255,230,170,0.25)] disabled:opacity-40"
                >
                  <svg viewBox="0 0 10 12" className="h-3 w-3 fill-current" aria-hidden="true">
                    <path d="M0 0 L10 6 L0 12 Z" />
                  </svg>
                  {booted ? "进入老屋" : "加载中…"}
                </button>
                <button
                  onClick={() => setShowCredits(true)}
                  className="font-elite border border-amber-100/40 px-8 py-3 text-base tracking-[0.3em] text-amber-100/75 transition-all hover:border-amber-100/80 hover:bg-amber-100/5 hover:text-amber-100"
                >
                  关于
                </button>
                <button
                  onClick={() => { setTutorialStep(0); setShowTutorial(true); }}
                  className="font-elite border border-amber-100/40 px-8 py-3 text-base tracking-[0.3em] text-amber-100/75 transition-all hover:border-amber-100/80 hover:bg-amber-100/5 hover:text-amber-100"
                >
                  新手引导
                </button>
                <button
                  onClick={() => setShowSettings(true)}
                  className="font-elite border border-amber-100/40 px-8 py-3 text-base tracking-[0.3em] text-amber-100/75 transition-all hover:border-amber-100/80 hover:bg-amber-100/5 hover:text-amber-100"
                >
                  设置
                </button>
              </div>

              {(() => { const sm = saveSummary(); return (
                <div className="font-elite mt-6 w-full max-w-md rounded-2xl border border-amber-100/15 bg-black/40 px-5 py-3 text-center text-[12px] leading-6 tracking-[0.15em] text-amber-100/60">
                  存档：总局 {sm.runs} · 逃脱 {sm.escapes} · 成就 {sm.ach}/8 · 收藏 {sm.col}/8{sm.fastest ? ` · 最快 ${Math.floor(sm.fastest / 60)}:${String(sm.fastest % 60).padStart(2, "0")}` : ""}
                </div> ); })()}
              <p className="font-elite mt-4 text-[11px] tracking-[0.3em] text-amber-100/25">
                强烈建议戴耳机
              </p>
            </>
          )}
        </Overlay>
      </div>
      )}

      {/* ----------------------------- 已暂停 ----------------------------- */}
      {state === "paused" && (
        <Overlay>
          <h2 className="font-elite text-4xl tracking-[0.3em] text-amber-100/80">
            已暂停
          </h2>
          <p className="font-elite mt-4 text-sm tracking-[0.2em] text-amber-100/40">
            她还在里面。她不会暂停。
          </p>
          <ArmedButton
            onClick={resume}
            disabled={resuming}
            className="font-elite mt-8 border border-amber-100/30 px-10 py-3 tracking-[0.4em] text-amber-100/80 transition-all hover:border-amber-100/80 hover:bg-amber-100/5 disabled:opacity-50"
          >
            {resuming ? "恢复中…" : "继续"}
          </ArmedButton>
          <ArmedButton
            onClick={exitToMenu}
            className="font-elite mt-4 border border-amber-100/15 px-10 py-2.5 text-sm tracking-[0.4em] text-amber-100/45 transition-all hover:border-red-300/50 hover:text-red-200/80 disabled:opacity-50"
          >
            回到菜单
          </ArmedButton>
          <p className="font-elite mt-3 text-[10px] tracking-[0.25em] text-amber-100/20">
            这一局没了。老屋留下了它。
          </p>
          <div className="mt-8 flex items-center gap-8">
            <GitHubBadge />
            
          </div>
        </Overlay>
      )}

      {/* ------------------------------ DEAD ------------------------------ */}
      {state === "dead" && (
        <Overlay tint="red">
          <h2 className="font-elite glitch-text text-5xl tracking-[0.25em] text-red-300/90 [text-shadow:0_0_40px_rgba(255,40,40,0.4)]">
            {DEATH_TITLES[stats.enemy ?? "devil"] ?? "她抓到你了"}
          </h2>
          <p className="font-elite mt-6 text-sm tracking-[0.25em] text-red-200/40">
            五天用完 · 存活 {mmss} · 放倒她 {stats.kills} 次
          </p>
          <p className="font-elite mt-2 text-xs tracking-[0.2em] text-red-200/30">
            老屋留下了它抓住的东西。
          </p>
          <ArmedButton
            onClick={retry}
            className="font-elite mt-10 border border-red-300/30 px-10 py-3 tracking-[0.4em] text-red-200/80 transition-all hover:border-red-300/80 hover:bg-red-300/5 disabled:opacity-40"
          >
            再次醒来
          </ArmedButton>
        </Overlay>
      )}

      {/* ------------------------------ WON ------------------------------ */}
      {state === "won" && (
        <Overlay tint="light">
          <h2 className="font-elite text-5xl tracking-[0.25em] text-amber-50 [text-shadow:0_0_50px_rgba(255,255,220,0.8)]">
            你逃出来了
          </h2>
          <p className="font-elite mt-6 text-sm tracking-[0.25em] text-amber-100/60">
            用时 {mmss} · 放倒她 {stats.kills} 次
          </p>
          <p className="font-elite mt-2 text-xs tracking-[0.2em] text-amber-100/40">
            ……还是老屋故意放你走的？
          </p>
          <ArmedButton
            onClick={retry}
            className="font-elite mt-10 border border-amber-100/40 px-10 py-3 tracking-[0.4em] text-amber-100/90 transition-all hover:border-amber-100/90 hover:bg-amber-100/10 disabled:opacity-40"
          >
            再进去
          </ArmedButton>
          <GitHubBadge className="mt-8" label="上游代码 MIT 许可证" />
        </Overlay>
      )}
    </div>
  );
}

/**
 * A button that ignores input for its first 450ms on screen — soaks up the
 * second half of an accidental double-click (which used to instantly retry
 * or quit a run the moment an overlay appeared).
 */
function ArmedButton({
  children,
  onClick,
  className,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  className?: string;
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setArmed(true), 450);
    return () => clearTimeout(id);
  }, []);
  return (
    <button onClick={onClick} disabled={!armed || disabled} className={className}>
      {children}
    </button>
  );
}

function GitHubBadge({
  className = "",
  label = "上游作者 Profexor（MIT）",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <a
      href="https://github.com/jennofrie"
      target="_blank"
      rel="noopener noreferrer"
      className={`font-elite group flex items-center gap-2 text-[11px] tracking-[0.2em] text-amber-100/30 transition-all hover:text-amber-100/80 hover:[text-shadow:0_0_14px_rgba(255,220,140,0.4)] ${className}`}
    >
      <svg
        viewBox="0 0 16 16"
        aria-hidden="true"
        className="h-4 w-4 fill-current opacity-70 transition-opacity group-hover:opacity-100"
      >
        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
      </svg>
      {label}
    </a>
  );
}

function XBadge({
  className = "",
  label = "@Profexor",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <a
      href="https://x.com/Profexor"
      target="_blank"
      rel="noopener noreferrer"
      className={`font-elite group flex items-center gap-2 text-[11px] tracking-[0.2em] text-amber-100/30 transition-all hover:text-amber-100/80 hover:[text-shadow:0_0_14px_rgba(255,220,140,0.4)] ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="h-3.5 w-3.5 fill-current opacity-70 transition-opacity group-hover:opacity-100"
      >
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.451-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117l11.966 15.644Z" />
      </svg>
      {label}
    </a>
  );
}

/* ------------------------------ touch UI ------------------------------ */

function TouchControls({
  engineRef,
  prompt,
  flashlight,
  sneaking,
  weapon,
  opacity,
}: {
  engineRef: React.RefObject<Engine | null>;
  prompt: string | null;
  flashlight: boolean;
  sneaking: boolean;
  weapon: HudState["weapon"];
  opacity: number;
}) {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const stickActive = useRef(false);
  const lookLast = useRef<{ id: number; x: number; y: number } | null>(null);
  const lookPending = useRef({ x: 0, y: 0 });
  const lookRaf = useRef(0);
  const pumpLook = () => {
    const p = lookPending.current;
    if (Math.abs(p.x) < 0.05 && Math.abs(p.y) < 0.05) { lookRaf.current = 0; return; }
    engineRef.current?.touchLook(p.x * 0.6, p.y * 0.6);
    p.x *= 0.4; p.y *= 0.4;
    lookRaf.current = requestAnimationFrame(pumpLook);
  };

  const moveKnob = (e: React.PointerEvent) => {
    const base = baseRef.current, knob = knobRef.current;
    if (!base || !knob) return;
    const r = base.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const R = r.width / 2 - 18;
    const m = Math.hypot(dx, dy);
    if (m > R) {
      dx = (dx / m) * R;
      dy = (dy / m) * R;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    // v0.60 stick feel: 12% deadzone + expo curve — light push creeps, full push sprints
    const nx = dx / R, ny = dy / R, mag = Math.hypot(nx, ny);
    if (mag < 0.12) engineRef.current?.setTouchMove(0, 0);
    else { const scaled = Math.pow((mag - 0.12) / 0.88, 1.35) / mag;
      engineRef.current?.setTouchMove(nx * scaled, ny * scaled); }
  };
  const releaseKnob = () => {
    stickActive.current = false;
    if (knobRef.current) knobRef.current.style.transform = "translate(0px, 0px)";
    engineRef.current?.setTouchMove(0, 0);
  };

  return (
    <div className="absolute inset-0 z-10 select-none" style={{ touchAction: "none", opacity }}>
      {/* look pad — right two thirds of the screen */}
      <div
        className="absolute bottom-0 right-0 top-0 w-[62%]"
        onPointerDown={(e) => {
          lookLast.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const last = lookLast.current;
          if (!last || last.id !== e.pointerId) return;
          { let sens = 1; try { sens = Number(localStorage.getItem("laowu-sensitivity") ?? 1) || 1; } catch { /* default */ }
            // v0.60 smoothed look: deltas queue and drain over frames, no stepping
            lookPending.current.x += (e.clientX - last.x) * 2.4 * sens;
            lookPending.current.y += (e.clientY - last.y) * 2.4 * sens;
            if (!lookRaf.current) lookRaf.current = requestAnimationFrame(pumpLook); }
          lookLast.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (lookLast.current = null)}
        onPointerCancel={() => (lookLast.current = null)}
      />

      {/* movement stick */}
      <div
        ref={baseRef}
        className="absolute bottom-8 left-8 h-36 w-36 rounded-full border border-amber-100/25 bg-black/25"
        onPointerDown={(e) => {
          stickActive.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          moveKnob(e);
        }}
        onPointerMove={(e) => stickActive.current && moveKnob(e)}
        onPointerUp={releaseKnob}
        onPointerCancel={releaseKnob}
      >
        <div
          ref={knobRef}
          className="pointer-events-none absolute left-1/2 top-1/2 -ml-7 -mt-7 h-14 w-14 rounded-full border border-amber-100/40 bg-amber-100/20"
        />
      </div>

      {/* action buttons */}
      <div className="absolute bottom-10 right-5 flex flex-col items-end gap-3">
        {weapon && (
          <div className="flex gap-3">
            <button
              className="font-elite rounded border border-amber-100/30 bg-black/30 px-4 py-3 text-[11px] tracking-[0.2em] text-amber-100/70"
              onPointerDown={() => engineRef.current?.touchCycleWeapon()}
            >
              WEAPON
            </button>
            <button
              className="font-elite rounded border border-red-300/50 bg-red-400/15 px-7 py-3.5 text-sm tracking-[0.25em] text-red-100"
              onPointerDown={() => engineRef.current?.touchAttack()}
            >
              FIRE
            </button>
          </div>
        )}
        {prompt && (
          <button
            className="font-elite animate-pulse rounded border border-amber-100/60 bg-amber-100/15 px-6 py-3.5 text-sm tracking-[0.25em] text-amber-100"
            onPointerDown={() => engineRef.current?.touchInteract()}
          >
            {prompt.replace("[E] ", "")}
          </button>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <button
            className="font-elite rounded border border-amber-100/30 bg-black/30 px-4 py-3 text-[11px] tracking-[0.2em] text-amber-100/70"
            onPointerDown={() => engineRef.current?.touchDrop()}
          >
            丢工具
          </button>
          <button
            className="font-elite rounded border border-amber-100/30 bg-black/30 px-4 py-3 text-[11px] tracking-[0.2em] text-amber-100/70"
            onPointerDown={() => engineRef.current?.touchDoll()}
          >
            玩偶
          </button>
          <button
            className="font-elite rounded border border-amber-100/30 bg-black/30 px-4 py-3 text-[11px] tracking-[0.2em] text-amber-100/70"
            onPointerDown={() => engineRef.current?.touchLamp()}
          >
            煤油灯
          </button>
          <button
            className="font-elite rounded border border-amber-100/30 bg-black/30 px-4 py-3 text-[11px] tracking-[0.2em] text-amber-100/70"
            onPointerDown={() => engineRef.current?.touchAdrenaline()}
          >
            肾上腺
          </button>
          <button
            className="font-elite rounded border border-amber-100/30 bg-black/30 px-4 py-3 text-[11px] tracking-[0.2em] text-amber-100/70"
            onPointerDown={() => engineRef.current?.touchThrow()}
          >
            扔石子
          </button>
          <button
            className="font-elite rounded border border-amber-100/30 bg-black/30 px-4 py-3 text-[11px] tracking-[0.2em] text-amber-100/70"
            onPointerDown={() => engineRef.current?.touchClock()}
          >
            闹钟
          </button>
          <button
            className="font-elite rounded border border-amber-100/30 bg-black/30 px-4 py-3 text-[11px] tracking-[0.2em] text-amber-100/70"
            onPointerDown={() => engineRef.current?.touchBandage()}
          >
            绷带
          </button>
          <button
            className="font-elite rounded border border-amber-100/30 bg-black/30 px-4 py-3 text-[11px] tracking-[0.2em] text-amber-100/70"
            onPointerDown={() => engineRef.current?.touchSpray()}
          >
            喷雾
          </button>
          <button
            className="font-elite rounded border border-amber-100/30 bg-black/30 px-4 py-3 text-[11px] tracking-[0.2em] text-amber-100/70"
            onPointerDown={() => engineRef.current?.touchFreeze()}
          >
            冰冻
          </button>
          <button
            className="font-elite rounded border border-amber-100/30 bg-black/30 px-4 py-3 text-[11px] tracking-[0.2em] text-amber-100/70"
            onPointerDown={() => engineRef.current?.touchFood()}
          >
            罐头
          </button>
          <button
            className={`font-elite rounded border px-4 py-3 text-[11px] tracking-[0.2em] ${
              sneaking
                ? "border-amber-100/70 bg-amber-100/25 text-amber-100"
                : "border-amber-100/30 bg-black/30 text-amber-100/70"
            }`}
            onPointerDown={() => engineRef.current?.setSneak(!sneaking)}
          >
            SNEAK
          </button>
          <button
            className={`font-elite rounded border px-4 py-3 text-[11px] tracking-[0.2em] ${
              flashlight
                ? "border-amber-100/50 bg-amber-100/15 text-amber-100/90"
                : "border-amber-100/30 bg-black/30 text-amber-100/60"
            }`}
            onPointerDown={() => engineRef.current?.touchTorch()}
          >
            TORCH
          </button>
        </div>
      </div>

      {/* pause */}
      <button
        className="font-elite absolute right-4 top-4 rounded border border-amber-100/30 bg-black/30 px-3.5 py-2 text-[11px] tracking-[0.2em] text-amber-100/70"
        onPointerDown={() => engineRef.current?.pause()}
      >
        ❚❚
      </button>
    </div>
  );
}

function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false, // SSR: assume desktop, corrected on hydration
  );
}

function LookPreview({ look }: { look: string }) {
  const [loadError, setLoadError] = useState(false);
  useEffect(() => { setLoadError(false); }, [look]);
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let dead = false;
    let raf = 0;
    let cleanup = () => {};
    void (async () => {
      const THREE = await import("three");
      const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
      const canvas = ref.current;
      if (!canvas || dead) return;
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setSize(340, 300, false);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      const scene = new THREE.Scene();
      const cam = new THREE.PerspectiveCamera(34, 340 / 300, 0.1, 50);
      cam.position.set(0, 0.92, 5.6);
      cam.lookAt(0, 0.82, 0);
      scene.add(new THREE.AmbientLight(0xfff2dd, 2.4));
      scene.add(new THREE.HemisphereLight(0xfff6e0, 0x334, 1.2));
      const key = new THREE.DirectionalLight(0xffe6bb, 3.6);
      key.position.set(2, 3, 3);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xaabbff, 1.6);
      rim.position.set(-2, 2, -2);
      scene.add(rim);
      const holder = new THREE.Group();
      scene.add(holder);
      if (look === "procedural") {
        const dress = new THREE.MeshStandardMaterial({ color: 0x3a3348, roughness: 0.95 });
        const skin = new THREE.MeshStandardMaterial({ color: 0xd8c4ae, roughness: 0.85 });
        const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.42, 0.95, 14), dress);
        skirt.position.y = 0.48;
        const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.34, 6, 12), dress);
        torso.position.set(0, 1.12, 0.07); torso.rotation.x = 0.38;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 13), skin);
        head.position.set(0, 1.47, 0.17);
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0x9a9a98, roughness: 0.9 }));
        bun.position.set(0, 1.6, 0.06);
        holder.add(skirt, torso, head, bun);
      } else {
        const slug = look.startsWith("witch") ? "witch" : look.startsWith("ghost") ? "ghost-woman" : "cane-lady";
        try {
          const gltf = await new GLTFLoader().loadAsync(`./assets/models/${slug}/scene.glb`)
            .catch(() => new GLTFLoader().loadAsync(`file:///android_asset/assets/models/${slug}/scene.glb`));
          if (dead) return;
          const bbox = new THREE.Box3().setFromObject(gltf.scene);
          const h = Math.max(0.01, bbox.max.y - bbox.min.y);
          const sc = 1.42 / h;
          gltf.scene.scale.setScalar(sc);
          gltf.scene.position.set(-((bbox.min.x + bbox.max.x) / 2) * sc,
            -bbox.min.y * sc, -((bbox.min.z + bbox.max.z) / 2) * sc);
          gltf.scene.traverse((o) => {
            const mesh = o as InstanceType<typeof THREE.Mesh>;
            if (mesh.isMesh) {
              const m = mesh.material as InstanceType<typeof THREE.MeshStandardMaterial>;
              if (m && "color" in m) { m.color.multiplyScalar(look === "ghost-pale" ? 1.3 : 1.05); if (look === "witch-red") m.color.r = Math.min(1, m.color.r * 1.9); }
            }
          });
          holder.add(gltf.scene);
        } catch { if (!dead) setLoadError(true); }
      }
      let yaw = 0.4, pitch = 0, dragging = false, lx = 0, ly = 0;
      const down = (e: PointerEvent) => { dragging = true; lx = e.clientX; ly = e.clientY; };
      const move = (e: PointerEvent) => {
        if (!dragging) return;
        yaw += (e.clientX - lx) * 0.012;
        pitch = Math.max(-0.5, Math.min(0.5, pitch + (e.clientY - ly) * 0.008));
        lx = e.clientX; ly = e.clientY;
      };
      const up = () => { dragging = false; };
      canvas.addEventListener("pointerdown", down);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      const t0 = performance.now();
      const tick = () => {
        if (dead) return;
        const t = (performance.now() - t0) / 1000;
        holder.rotation.y = yaw + (dragging ? 0 : t * 0.5);
        holder.rotation.x = pitch;
        holder.position.y = Math.abs(Math.sin(t * 3.2)) * 0.03;
        renderer.render(scene, cam);
        raf = requestAnimationFrame(tick);
      };
      tick();
      cleanup = () => {
        canvas.removeEventListener("pointerdown", down);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        renderer.dispose();
      };
    })();
    return () => { dead = true; cancelAnimationFrame(raf); cleanup(); };
  }, [look]);
  return (
    <div className="relative mx-auto w-fit max-w-full">
      <canvas ref={ref} width={340} height={300}
        className="mx-auto block touch-pan-y rounded-lg bg-[#2a2620]" style={{ height: "min(36vh, 230px)", width: "auto", maxWidth: "100%" }} />
      {loadError && look !== "procedural" && (
        <p className="absolute inset-x-2 bottom-2 rounded bg-black/70 px-2 py-1 text-center text-xs text-amber-200">
          模型加载失败，游戏内将使用程序化老太太
        </p>
      )}
    </div>
  );
}

const COLLECTIONS: [string, string][] = [
  ["porcelain-cat", "瓷猫"], ["brass-keyring", "铜钥匙扣"], ["old-watch", "旧怀表"],
  ["wooden-horse", "木马"], ["glass-marble", "玻璃弹珠"], ["silver-spoon", "银勺子"],
  ["tin-soldier", "锡兵"], ["safe-gem", "保险箱绿宝石"],
];
const ACH_LIST: [string, string, string][] = [
  ["first-escape", "初逃", "第一次逃出"], ["no-catch", "毫发无伤", "没被抓逃出"],
  ["nightmare-escape", "噩梦生还", "噩梦逃出"], ["timed-escape", "争分夺秒", "计时逃出"],
  ["daily-done", "今日功课", "完成每日挑战"], ["collector", "收藏家", "集齐8件收藏"],
  ["notes-all", "读完纸条", "读完所有纸条"], ["knock3", "别惹我", "一局放倒她3次"],
  ["car-escape", "开车走人", "修车开出去"], ["sewer-escape", "钻管而逃", "下水道逃出"],
  ["quiet-hunter", "以静制动", "麻醉弩放倒她"], ["sauna-trap", "蒸个桑拿", "桑拿加热放倒她"],
  ["signal-escape", "信号求救", "阁楼信号获救"], ["map-complete", "拼齐地图", "集齐3片碎片"],
];
function GalleryBlock() {
  let found: string[] = [];
  let ach: string[] = [];
  let st: Record<string, number> = {};
  const best: string[] = [];
  try {
    found = JSON.parse(localStorage.getItem("laowu-collections") ?? "[]") as string[];
    ach = JSON.parse(localStorage.getItem("laowu-achievements") ?? "[]") as string[];
    st = JSON.parse(localStorage.getItem("laowu-stats") ?? "{}") as Record<string, number>;
    for (let i = 1; i <= 5; i++) {
      const v = Number(localStorage.getItem(`laowu-best-${i}`) ?? 0);
      best.push(v ? `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}` : "—");
    }
  } catch { /* fresh */ }
  return (
    <div className="w-full max-w-md text-left">
      <p className="text-center text-amber-100/70">收藏品图鉴 {found.length}/8</p>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        {COLLECTIONS.map(([id, name]) => (
          <div key={id} className={`rounded border px-3 py-1.5 text-[12px] ${found.includes(id) ? "border-amber-100/50 text-amber-50" : "border-white/10 text-amber-100/30"}`}>
            {found.includes(id) ? "◆" : "◇"} {found.includes(id) ? name : "？？？"}
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-amber-100/50">
        预设最佳逃脱：{best.map((b, i) => `预设${i + 1} ${b}`).join(" · ")}
      </p>
      <p className="mt-4 text-center text-amber-100/70">成就 {ach.length}/{ACH_LIST.length}</p>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        {ACH_LIST.map(([id, name, desc]) => (
          <div key={id} className={`rounded border px-3 py-1.5 text-[12px] ${ach.includes(id) ? "border-amber-100/50 text-amber-50" : "border-white/10 text-amber-100/30"}`}>
            {ach.includes(id) ? "🏆" : "◇"} {name} · {desc}
          </div>
        ))}
      </div>
      <p className="mt-3 text-center leading-6 text-amber-100/50">
        统计：总局 {st.runs ?? 0} · 逃脱 {st.escapes ?? 0} · 失败 {st.failures ?? 0} · 被抓 {st.catches ?? 0} 次
        {st.fastest ? ` · 最快 ${Math.floor(st.fastest / 60)}:${String(st.fastest % 60).padStart(2, "0")}` : ""}
        <br />路线：大门 {st["route-front"] ?? 0} · 管道 {st["route-pipe"] ?? 0} · 棚屋 {st["route-shed"] ?? 0} · 修车 {st["route-car"] ?? 0} · 下水道 {st["route-sewer"] ?? 0} · 信号 {st["route-signal"] ?? 0}
      </p>
    </div>
  );
}

function Overlay({
  children,
  tint = "dark",
  vhs = false,
}: {
  children: React.ReactNode;
  tint?: "dark" | "red" | "light";
  vhs?: boolean;
}) {
  const bg = vhs
    ? "bg-black"
    : tint === "red"
      ? "bg-[#180404]/90"
      : tint === "light"
        ? "bg-[#15130c]/85"
        : "bg-[#0a0905]/92";
  return (
    <div className={`absolute inset-0 z-10 ${bg}`}>
      {vhs && <VHSNoise />}
      <div className="crt-grain pointer-events-none absolute inset-0 opacity-[0.07]" />
      <div className="scanlines pointer-events-none absolute inset-0 opacity-[0.05]" />
      {vhs && (
        <>
          <div className="tracking-band pointer-events-none absolute inset-x-0 h-32" />
          <RecOSD />
        </>
      )}
      {/* Scroll layer: on short screens (phone landscape) the menu is taller
          than the viewport — center when it fits, scroll when it doesn't.
          (Flex centering directly on the overflow container would clip the
          top of the content with no way to reach it.) */}
      <div className="absolute inset-0 overflow-y-auto overscroll-contain">
        <div className="flex min-h-full flex-col items-center justify-center px-6 py-10">
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * Analog tape snow: a tiny canvas of random grayscale redrawn ~12fps and
 * stretched across the screen. Cheap (20k pixels) and reads far more like
 * a real camcorder than any CSS trick.
 */
function VHSNoise() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const W = 320, H = 180;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d")!;
    const img = ctx.createImageData(W, H);
    const d = img.data;
    let raf = 0;
    let last = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 80) return; // ~12fps — chunky, like real snow
      last = t;
      for (let i = 0; i < d.length; i += 4) {
        const v = Math.random() * 255;
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <canvas
      ref={ref}
      className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.11] [image-rendering:pixelated]"
    />
  );
}

/** Camcorder on-screen display: blinking REC + a ticking tape counter. */
function RecOSD() {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60).toString().padStart(2, "0");
  const s = (secs % 60).toString().padStart(2, "0");
  return (
    <>
      <div className="font-elite pointer-events-none absolute left-5 top-4 flex items-center gap-2 text-[12px] tracking-[0.3em] text-amber-50/70">
        <span className="rec-dot h-2.5 w-2.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(255,40,40,0.8)]" />
        REC
      </div>
      <div className="font-elite pointer-events-none absolute right-5 top-4 text-[12px] tracking-[0.25em] text-amber-50/50">
        SP {h}:{m}:{s}
      </div>
    </>
  );
}
