import * as THREE from "three";
import { Level, WALL_H } from "./level";
import { Player, EYE_HEIGHT } from "./player";
import { Enemy, ENEMIES, CAUGHT_WINDOW } from "./enemy";
import { preloadModel } from "./gltf";
import { GameAudio } from "./audio";
import { GameFX } from "./fx";
import { VFX } from "./vfx";
import { Items, TOOL_NAMES, DOOR_LOCKS } from "./items";
import { Weapons, WEAPONS, WEAPON_SLOTS, AMMO_PER_BOX, WeaponId } from "./weapons";
import { Hiding, HIDE_EXIT_TIME } from "./hiding";
import { FURNITURE_SLUGS, loadFurnitureModels } from "./furniture";
import { randRange } from "./rng";
import { DOORWAYS, hxToWorld, hzToWorld, PORTALS, ZONE_NAMES } from "./house";

export type GameState = "idle" | "playing" | "paused" | "dying" | "dead" | "won";

export interface HudState {
  /** v0.2: times knocked down this run */
  kills: number;
  /** v0.2 five-day system */
  day: number;
  /** v0.2 preset 1-5 */
  preset: number;
  /** v0.2 door locks remaining + held tools line */
  locks: string;
  /** v0.2 seconds until she gets up, 0 = she is up */
  downedLeft: number;
  stamina: number;
  prompt: string | null;
  objective: string;
  flashlight: boolean;
  sneaking: boolean;
  /** compact list of active cheats, e.g. "GOD · NOCLIP" — null when none */
  cheats: string | null;
  /** name of the thing currently hunting you — null in the quiet gaps */
  enemy: string | null;
  /** equipped weapon + ammo (null ammo = melee) — null when empty-handed */
  weapon: { name: string; ammo: number | null } | null;
  /** owned slot hints, e.g. "[1] HANDGUN  [2] FIRE AXE" — null when none */
  slots: string | null;
  /** brief true pulse when an attack connects — crosshair hit marker */
  hitFlash: boolean;
  /** P5: the kind of spot the player is hidden in — null when out in the open */
  hidden: "wardrobe" | "under-bed" | null;
  /** v0.3 flashlight battery 0..1 */
  battery: number;
  /** v0.3 difficulty label */
  difficulty: string;
  /** v0.3 story notes found / total */
  notes: string;
  /** v0.3 trapped seconds left */
  trappedLeft: number;
  /** v0.3 ESP antenna line target (percent coords) */
  esp: { x: number; y: number } | null;
  /** v0.15 spider blue ESP antenna */
  esp2: { x: number; y: number } | null;
  /** v0.4 current floor name */
  floor: string;
  /** v0.5 sound subtitle line (null = none) */
  subtitle: string | null;
  /** v0.5 breath 0..1 while hidden (1 = full) */
  breath: number;
  /** v0.5 holding breath right now */
  breathHold: boolean;
  /** v0.6 backpack line: clocks/bandages/collections/injury/durability */
  pack: string;
  /** v0.6 run timer mm:ss */
  timer: string;
  /** v0.6 safe keypad open (entered digits) or null */
  safePad: string | null;
  /** v0.7 her mood/anger stage label */
  mood: string;
  /** v0.9 mode label */
  mode: string;
  /** v0.10 fps + quality tier label */
  fps: number;
  quality: string;
}

/** v0.10 quality tiers — promise: tier means exactly these costs, auto adapts resolution only */
export const QUALITIES = [
  { id: "auto", name: "自动", pr: 1.5, shadow: 1024, lights: 9, far: 46, aniso: 4 },
  { id: "smooth", name: "流畅", pr: 1, shadow: 512, lights: 6, far: 34, aniso: 2 },
  { id: "balanced", name: "均衡", pr: 1.5, shadow: 1024, lights: 9, far: 46, aniso: 4 },
  { id: "pretty", name: "精美", pr: 2, shadow: 2048, lights: 12, far: 70, aniso: 8 },
] as const;

/** v0.9 modes (benchmark: practice she absent, nightmare darker, extra locks) */
export const MODES = [
  { id: "normal", name: "普通" },
  { id: "practice", name: "练习" },
  { id: "nightmare", name: "噩梦" },
  { id: "timed", name: "计时" },
  { id: "daily", name: "每日挑战" },
  { id: "extra", name: "额外锁" },
] as const;
export const ACHIEVEMENTS = [
  { id: "first-escape", name: "初逃", desc: "第一次逃出老屋" },
  { id: "no-catch", name: "毫发无伤", desc: "一整局没被抓就逃出" },
  { id: "nightmare-escape", name: "噩梦生还", desc: "噩梦模式逃出" },
  { id: "timed-escape", name: "争分夺秒", desc: "计时模式逃出" },
  { id: "daily-done", name: "今日功课", desc: "完成一次每日挑战" },
  { id: "collector", name: "收藏家", desc: "集齐 8 件收藏品" },
  { id: "notes-all", name: "读完纸条", desc: "一局读完所有故事纸条" },
  { id: "knock3", name: "别惹我", desc: "一局放倒她 3 次" },
  { id: "car-escape", name: "开车走人", desc: "修好地下车库的车开出去" },
  { id: "sewer-escape", name: "钻管而逃", desc: "从下水道管道逃出" },
  { id: "quiet-hunter", name: "以静制动", desc: "用麻醉弩放倒她" },
  { id: "sauna-trap", name: "蒸个桑拿", desc: "用桑拿房加热放倒她" },
  { id: "signal-escape", name: "信号求救", desc: "阁楼信号灯引来救援" },
  { id: "map-complete", name: "拼齐地图", desc: "集齐 3 片地图碎片" },
  { id: "melon-key", name: "切瓜高手", desc: "铡开冬瓜拿到阁楼小钥匙" },
  { id: "board-seal", name: "钉死这扇门", desc: "用木板封住一扇门拖住她" },
  { id: "power-on", name: "来电了", desc: "装上保险丝恢复全屋供电" },
  { id: "well-escape", name: "井底逃生", desc: "摇井口绞盘降下去逃出" },
  { id: "gas-boom", name: "燃气爆燃", desc: "用厨房燃气灶放倒她" },
  { id: "gramophone-lure", name: "留声机诱饵", desc: "留声机把她引到客厅" },
  { id: "washer-lure", name: "洗衣机震动", desc: "洗衣机把她引到地下室" },
  { id: "mirror-blind", name: "镜面反光", desc: "用梳妆镜反光晃住她" },
  { id: "flour-tracks", name: "面粉脚印", desc: "撒面粉看清她的脚印" },
  { id: "fireplace-smoke", name: "壁炉烟雾", desc: "点壁炉用烟雾呛退她" },
  { id: "tripwire", name: "绊她一跤", desc: "布绊绳把她绊倒" },
  { id: "salt-line", name: "盐线", desc: "撒盐线拦住她" },
  { id: "boiler-steam", name: "锅炉蒸汽", desc: "锅炉满压喷蒸汽放倒她" },
  { id: "piano-calm", name: "钢琴安抚", desc: "弹钢琴让她怒气降一阶" },
  { id: "pigeon-post", name: "信鸽报信", desc: "放鸽子在玄关引开她" },
  { id: "car-horn", name: "汽车喇叭", desc: "按地下车库汽车喇叭引开她" },
  { id: "microwave-ding", name: "微波炉叮", desc: "微波炉定时叮声引她去厨房" },
  { id: "pepper-sneeze", name: "胡椒喷嚏", desc: "撒胡椒粉让她打喷嚏停下" },
  { id: "toaster-pop", name: "烤面包弹起", desc: "烤面包机弹起声引她去厨房" },
  { id: "ice-slip", name: "冰面滑倒", desc: "撒冰块让她滑倒" },
  { id: "tv-static", name: "电视雪花", desc: "电视雪花噪音把她引到客厅" },
  { id: "dust-fall", name: "阁楼落灰", desc: "摇阁楼横梁落灰遮住她的眼" },
  { id: "kettle-whistle", name: "水壶鸣笛", desc: "电水壶鸣笛声引她去厨房" },
  { id: "glue-trap", name: "胶水陷阱", desc: "涂胶水把她粘在原地" },
  { id: "sewing-machine", name: "缝纫机", desc: "缝纫机哒哒声把她引到缝纫间" },
  { id: "mannequin-fall", name: "模特倒下", desc: "推倒阁楼模特引开她" },
  { id: "generator", name: "发电机", desc: "开发电机轰隆声引开她" },
  { id: "typewriter", name: "打字机", desc: "打字机哒哒声把她引到书房" },
  { id: "marbles", name: "弹珠满地", desc: "撒弹珠让她滑倒" },
  { id: "music-box", name: "八音盒", desc: "八音盒定时响起引她去阁楼" },
  { id: "pressure-cooker", name: "高压锅喷气", desc: "高压锅喷气声引她去厨房" },
  { id: "windmill", name: "后院风车", desc: "风车吱呀声把她引到后院" },
  { id: "chainsaw", name: "链锯轰鸣", desc: "链锯轰鸣声把她引到棚屋" },
  { id: "chain-spider", name: "铁链引蛛", desc: "拉下水道铁链把蜘蛛引开" },
  { id: "hair-dryer", name: "吹风机", desc: "吹风机嗡嗡声把她引到浴室" },
  { id: "cradle", name: "摇篮曲", desc: "摇摇篮让她怒气降一阶" },
  { id: "dog-bowl", name: "敲狗盆", desc: "敲狗盆狗叫把她引到后院" },
  { id: "mine-cart", name: "推矿车", desc: "推矿车哐当声把她引到地下隧道" },
  { id: "flush", name: "冲马桶", desc: "冲马桶水声把她引到上层浴室" },
  { id: "perfume", name: "香水迷魂", desc: "撒香水让她停下闻香" },
  { id: "vacuum", name: "吸尘器轰鸣", desc: "吸尘器把她引到地下室" },
  { id: "rice-cooker", name: "电饭煲跳闸", desc: "电饭煲定时跳闸声引她去厨房" },
  { id: "telescope", name: "阁楼望远镜", desc: "用望远镜确认她的大致位置" },
  { id: "sprinkler", name: "后院喷水器", desc: "喷水器水声把她引到后院" },
  { id: "grinder", name: "砂轮磨工具", desc: "用砂轮把工具耐久磨满" },
  { id: "dig-loot", name: "土房挖宝", desc: "在土房挖出补给" },
  { id: "thumbtacks", name: "图钉扎脚", desc: "撒图钉让她跳脚停下" },
  { id: "range-hood", name: "抽油烟机", desc: "抽油烟机轰鸣声把她引到厨房" },
  { id: "table-saw", name: "工坊台锯", desc: "台锯滋滋声把她引到工坊" },
  { id: "car-jack", name: "摇千斤顶", desc: "千斤顶哐当声把她引到地下车库" },
  { id: "jail-gate", name: "牢房铁门", desc: "摇牢房铁门把她引到阁楼" },
  { id: "fence-gate", name: "篱笆门", desc: "篱笆门吱呀声把她引到后院" },
  { id: "freezer-hum", name: "冷柜嗡嗡", desc: "冷柜嗡嗡声把她引到秘密区" },
  { id: "honey", name: "蜂蜜粘脚", desc: "泼蜂蜜把她粘在原地" },
  { id: "blender", name: "搅拌机轰鸣", desc: "搅拌机轰鸣声把她引到厨房" },
  { id: "compressor", name: "空压机突突", desc: "空压机突突声把她引到工坊" },
  { id: "projector", name: "投影仪风扇", desc: "投影仪风扇声把她引到书房" },
  { id: "rocking-chair", name: "阁楼摇椅", desc: "摇椅吱呀声把她引到阁楼" },
  { id: "mower", name: "割草机轰鸣", desc: "割草机轰鸣声把她引到后院" },
  { id: "metronome", name: "节拍器哒哒", desc: "节拍器哒哒声把她引到秘密区" },
  { id: "tar", name: "沥青粘脚", desc: "泼沥青把她粘在原地" },
  { id: "dishwasher", name: "洗碗机轰鸣", desc: "洗碗机轰鸣声把她引到厨房" },
  { id: "welder", name: "电焊机滋滋", desc: "电焊机滋滋声把她引到工坊" },
  { id: "shredder", name: "碎纸机", desc: "碎纸机声把她引到书房" },
  { id: "ceiling-fan", name: "阁楼吊扇", desc: "吊扇吱呀声把她引到阁楼" },
  { id: "grill", name: "后院烧烤炉", desc: "烧烤炉噼啪声把她引到后院" },
  { id: "secret-fan", name: "秘密区电风扇", desc: "电风扇嗡嗡声把她引到秘密区" },
  { id: "resin", name: "树脂粘脚", desc: "泼树脂把她粘在原地" },
  { id: "juicer", name: "榨汁机轰鸣", desc: "榨汁机轰鸣声把她引到厨房" },
  { id: "angle-grinder", name: "角磨机火花", desc: "角磨机滋滋声把她引到工坊" },
  { id: "printer", name: "打印机哒哒", desc: "打印机声把她引到书房" },
  { id: "exhaust-fan", name: "阁楼排气扇", desc: "排气扇嗡嗡声把她引到阁楼" },
  { id: "fountain", name: "后院喷泉", desc: "喷泉水声把她引到后院" },
  { id: "dehumidifier", name: "除湿机嗡嗡", desc: "除湿机嗡嗡声把她引到秘密区" },
  { id: "rosin", name: "松香粘脚", desc: "撒松香把她粘在原地" },
  { id: "coffee-machine", name: "咖啡机轰鸣", desc: "咖啡机轰鸣声把她引到厨房" },
  { id: "impact-drill", name: "冲击钻", desc: "冲击钻哒哒声把她引到工坊" },
  { id: "fax", name: "传真机", desc: "传真机滋滋声把她引到书房" },
  { id: "heater", name: "阁楼电暖器", desc: "电暖器嗡嗡声把她引到阁楼" },
  { id: "pressure-washer", name: "高压水枪", desc: "高压水枪水声把她引到后院" },
  { id: "air-purifier", name: "空气净化器", desc: "空气净化器嗡嗡声把她引到秘密区" },
  { id: "maltose", name: "麦芽糖粘脚", desc: "泼麦芽糖把她粘在原地" },
  { id: "noodle-maker", name: "面条机轰鸣", desc: "面条机轰鸣声把她引到厨房" },
  { id: "electric-saw", name: "电锯滋滋", desc: "电锯声把她引到工坊" },
  { id: "scanner", name: "扫描仪", desc: "扫描仪声把她引到书房" },
  { id: "humidifier", name: "阁楼加湿器", desc: "加湿器嗡嗡声把她引到阁楼" },
  { id: "leaf-blower", name: "吹叶机轰鸣", desc: "吹叶机声把她引到后院" },
  { id: "clothes-dryer", name: "秘密区烘干机", desc: "烘干机嗡嗡声把她引到秘密区" },
  { id: "syrup", name: "糖浆粘脚", desc: "泼糖浆把她粘在原地" },
  { id: "soy-milk", name: "豆浆机轰鸣", desc: "豆浆机轰鸣声把她引到厨房" },
  { id: "nail-gun", name: "气钉枪", desc: "气钉枪哒哒声把她引到工坊" },
  { id: "telegraph", name: "电报机", desc: "电报机哒哒声把她引到书房" },
  { id: "record-player", name: "阁楼电唱机", desc: "电唱机声把她引到阁楼" },
  { id: "hedge-trimmer", name: "后院修枝剪", desc: "修枝剪声把她引到后院" },
  { id: "incubator", name: "秘密区恒温箱", desc: "恒温箱嗡嗡声把她引到秘密区" },
  { id: "jam", name: "果酱粘脚", desc: "泼果酱把她粘在原地" },
  { id: "wall-breaker", name: "破壁机轰鸣", desc: "破壁机轰鸣声把她引到厨房" },
  { id: "polisher", name: "抛光机", desc: "抛光机滋滋声把她引到工坊" },
  { id: "curtain-motor", name: "电动窗帘机", desc: "窗帘机声把她引到书房" },
  { id: "attic-tv", name: "阁楼老电视机", desc: "电视机声把她引到阁楼" },
  { id: "string-trimmer", name: "后院打草机", desc: "打草机声把她引到后院" },
  { id: "secret-vent", name: "秘密区排风机", desc: "排风机嗡嗡声把她引到秘密区" },
  { id: "condensed-milk", name: "炼乳粘脚", desc: "泼炼乳把她粘在原地" },
  { id: "griddle", name: "电饼铛滋滋", desc: "电饼铛滋滋声把她引到厨房" },
  { id: "air-pump", name: "气泵突突", desc: "气泵声把她引到工坊" },
  { id: "air-con", name: "书房空调", desc: "空调嗡嗡声把她引到书房" },
  { id: "attic-radio", name: "阁楼老收音机", desc: "收音机声把她引到阁楼" },
  { id: "diesel-gen", name: "后院柴油机", desc: "柴油机轰鸣声把她引到后院" },
  { id: "ice-maker", name: "秘密区制冰机", desc: "制冰机嗡嗡声把她引到秘密区" },
  { id: "toffee", name: "奶糖粘脚", desc: "泼奶糖把她粘在原地" },
  { id: "meat-grinder", name: "绞肉机轰鸣", desc: "绞肉机轰鸣声把她引到厨房" },
  { id: "electric-planer", name: "电刨滋滋", desc: "电刨滋滋声把她引到工坊" },
  { id: "table-fan", name: "书房台扇", desc: "台扇嗡嗡声把她引到书房" },
  { id: "hand-crank-gen", name: "阁楼手摇发电机", desc: "手摇发电机声把她引到阁楼" },
  { id: "cement-mixer", name: "后院水泥搅拌机", desc: "水泥搅拌机轰鸣声把她引到后院" },
  { id: "vacuum-pump", name: "秘密区真空泵", desc: "真空泵嗡嗡声把她引到秘密区" },
  { id: "marshmallow", name: "棉花糖粘脚", desc: "泼棉花糖把她粘在原地" },
  { id: "oven", name: "电烤箱滋滋", desc: "电烤箱滋滋声把她引到厨房" },
  { id: "cutter", name: "切割机滋滋", desc: "切割机滋滋声把她引到工坊" },
  { id: "pc-fan", name: "书房电脑主机", desc: "电脑主机嗡嗡声把她引到书房" },
  { id: "attic-fridge", name: "阁楼旧冰箱", desc: "旧冰箱嗡嗡声把她引到阁楼" },
  { id: "sprayer", name: "后院电动喷雾器", desc: "喷雾器水声把她引到后院" },
  { id: "booster-pump", name: "秘密区增压泵", desc: "增压泵嗡嗡声把她引到秘密区" },
  { id: "chocolate", name: "巧克力酱粘脚", desc: "泼巧克力酱把她粘在原地" },
  { id: "steamer", name: "电蒸锅滋滋", desc: "电蒸锅滋滋声把她引到厨房" },
  { id: "bench-drill", name: "工坊台钻", desc: "台钻滋滋声把她引到工坊" },
  { id: "warm-air", name: "书房暖风机", desc: "暖风机嗡嗡声把她引到书房" },
  { id: "attic-fan", name: "阁楼老电扇", desc: "老电扇嗡嗡声把她引到阁楼" },
  { id: "trike", name: "后院电动三轮车", desc: "三轮车嗡嗡声把她引到后院" },
  { id: "old-blower", name: "秘密区老式鼓风机", desc: "鼓风机嗡嗡声把她引到秘密区" },
  { id: "peanut", name: "花生酱粘脚", desc: "泼花生酱把她粘在原地" },
  { id: "ceramic", name: "电陶炉滋滋", desc: "电陶炉滋滋声把她引到厨房" },
  { id: "circular-saw", name: "工坊电圆锯", desc: "电圆锯滋滋声把她引到工坊" },
  { id: "stapler", name: "电动订书机", desc: "订书机哒哒声把她引到书房" },
  { id: "organ", name: "阁楼手摇风琴", desc: "风琴声把她引到阁楼" },
  { id: "tractor", name: "后院老式拖拉机", desc: "拖拉机轰鸣声把她引到后院" },
  { id: "centrifuge", name: "秘密区离心机", desc: "离心机嗡嗡声把她引到秘密区" },
  { id: "sesame", name: "芝麻酱粘脚", desc: "泼芝麻酱把她粘在原地" },
  { id: "stew-pot", name: "电炖锅咕嘟", desc: "电炖锅咕嘟声把她引到厨房" },
  { id: "rotary-hammer", name: "工坊电锤", desc: "电锤哒哒声把她引到工坊" },
  { id: "sharpener", name: "电动削笔机", desc: "削笔机滋滋声把她引到书房" },
  { id: "pendulum-clock", name: "阁楼老式座钟", desc: "座钟钟摆声把她引到阁楼" },
  { id: "seeder", name: "后院电动播种机", desc: "播种机嗡嗡声把她引到后院" },
  { id: "ac-compressor", name: "秘密区空调压缩机", desc: "空调压缩机嗡嗡声把她引到秘密区" },
  { id: "douban", name: "豆瓣酱粘脚", desc: "泼豆瓣酱把她粘在原地" },
  { id: "air-fryer", name: "空气炸锅滋滋", desc: "空气炸锅滋滋声把她引到厨房" },
  { id: "belt-sander", name: "工坊砂带机", desc: "砂带机滋滋声把她引到工坊" },
  { id: "hole-punch", name: "电动打孔机", desc: "打孔机哒哒声把她引到书房" },
  { id: "coffee-grinder", name: "阁楼手摇磨豆机", desc: "磨豆机声把她引到阁楼" },
  { id: "fertilizer", name: "后院电动施肥机", desc: "施肥机嗡嗡声把她引到后院" },
  { id: "freeze-dryer", name: "秘密区冷冻干燥机", desc: "冷冻干燥机嗡嗡声把她引到秘密区" },
  { id: "chili", name: "辣椒酱粘脚", desc: "泼辣椒酱把她粘在原地" },
  { id: "breakfast-maker", name: "早餐机滋滋", desc: "早餐机滋滋声把她引到厨房" },
  { id: "impact-wrench", name: "工坊电动扳手", desc: "电动扳手哒哒声把她引到工坊" },
  { id: "binding-machine", name: "电动装订机", desc: "装订机哒哒声把她引到书房" },
  { id: "flour-mill", name: "阁楼手摇磨面机", desc: "磨面机咯吱声把她引到阁楼" },
  { id: "tiller", name: "后院电动松土机", desc: "松土机嗡嗡声把她引到后院" },
  { id: "ultrasonic-cleaner", name: "秘密区超声波清洗机", desc: "清洗机嗡嗡声把她引到秘密区" },
  { id: "ketchup", name: "番茄酱粘脚", desc: "泼番茄酱把她粘在原地" },
  { id: "hot-pot", name: "电火锅咕嘟", desc: "电火锅咕嘟声把她引到厨房" },
  { id: "electric-screwdriver", name: "工坊电动螺丝刀", desc: "电动螺丝刀滋滋声把她引到工坊" },
  { id: "paper-cutter", name: "电动裁纸机", desc: "裁纸机哒哒声把她引到书房" },
  { id: "thresher", name: "阁楼手摇脱粒机", desc: "脱粒机咯吱声把她引到阁楼" },
  { id: "irrigator", name: "后院电动喷灌机", desc: "喷灌机哗哗声把她引到后院" },
  { id: "water-bath", name: "秘密区恒温水浴锅", desc: "水浴锅嗡嗡声把她引到秘密区" },
  { id: "mayo", name: "沙拉酱粘脚", desc: "泼沙拉酱把她粘在原地" },
  { id: "electric-skillet", name: "电煎锅滋滋", desc: "电煎锅滋滋声把她引到厨房" },
  { id: "rivet-gun", name: "工坊电动铆钉枪", desc: "铆钉枪哒哒声把她引到工坊" },
  { id: "paper-folder", name: "电动折纸机", desc: "折纸机哒哒声把她引到书房" },
  { id: "oil-press", name: "阁楼手摇榨油机", desc: "榨油机咯吱声把她引到阁楼" },
  { id: "brush-cutter", name: "后院电动割灌机", desc: "割灌机嗡嗡声把她引到后院" },
  { id: "vacuum-oven", name: "秘密区真空干燥箱", desc: "干燥箱嗡嗡声把她引到秘密区" },
  { id: "butter", name: "黄油粘脚", desc: "泼黄油把她粘在原地" },
  { id: "electric-griddle", name: "电烤盘滋滋", desc: "电烤盘滋滋声把她引到厨房" },
  { id: "tapping-machine", name: "工坊电动攻丝机", desc: "攻丝机滋滋声把她引到工坊" },
  { id: "laminator", name: "电动覆膜机", desc: "覆膜机嗡嗡声把她引到书房" },
  { id: "noodle-press", name: "阁楼手摇压面机", desc: "压面机咯吱声把她引到阁楼" },
  { id: "rotary-tiller", name: "后院电动旋耕机", desc: "旋耕机轰鸣把她引到后院" },
  { id: "incubator-box", name: "秘密区恒温培养箱", desc: "培养箱嗡嗡声把她引到秘密区" },
  { id: "cream", name: "奶油粘脚", desc: "泼奶油把她粘在原地" },
  { id: "electric-lunchbox", name: "电热饭盒滋滋", desc: "电热饭盒滋滋声把她引到厨房" },
  { id: "heat-gun", name: "工坊电动热风枪", desc: "热风枪滋滋声把她引到工坊" },
  { id: "slide-projector", name: "老式幻灯机", desc: "幻灯机嗡嗡声把她引到书房" },
  { id: "spinning-wheel", name: "阁楼手摇纺车", desc: "纺车咯吱声把她引到阁楼" },
  { id: "yard-water-pump", name: "后院老式抽水机", desc: "抽水机哗哗声把她引到后院" },
  { id: "rocking-incubator", name: "秘密区恒温摇床", desc: "恒温摇床嗡嗡声把她引到秘密区" },
  { id: "maple-syrup", name: "枫糖浆粘脚", desc: "泼枫糖浆把她粘在原地" },
  { id: "electric-stew-pot", name: "电煮锅咕嘟", desc: "电煮锅咕嘟声把她引到厨房" },
  { id: "workshop-winch", name: "工坊电动卷扬机", desc: "卷扬机哒哒声把她引到工坊" },
  { id: "plotter", name: "电动绘图仪", desc: "绘图仪嗡嗡声把她引到书房" },
  { id: "loom", name: "阁楼手摇织布机", desc: "织布机咯吱声把她引到阁楼" },
  { id: "chipper", name: "后院电动碎枝机", desc: "碎枝机轰鸣把她引到后院" },
  { id: "water-trough", name: "秘密区恒温水槽", desc: "水槽嗡嗡声把她引到秘密区" },
  { id: "brown-sugar", name: "红糖粘脚", desc: "泼红糖把她粘在原地" },
  { id: "electric-braise-pot", name: "电焖锅咕嘟", desc: "电焖锅咕嘟声把她引到厨房" },
  { id: "pipe-bender", name: "工坊电动弯管机", desc: "弯管机滋滋声把她引到工坊" },
  { id: "creasing-machine", name: "电动压痕机", desc: "压痕机哒哒声把她引到书房" },
  { id: "silk-reeler", name: "阁楼手摇缫丝机", desc: "缫丝机咯吱声把她引到阁楼" },
  { id: "trencher", name: "后院电动开沟机", desc: "开沟机轰鸣把她引到后院" },
  { id: "thermo-shaker", name: "秘密区恒温振荡器", desc: "振荡器嗡嗡声把她引到秘密区" },
  { id: "white-sugar", name: "白糖粘脚", desc: "泼白糖把她粘在原地" },
  { id: "electric-clay-pot", name: "电砂锅咕嘟", desc: "电砂锅咕嘟声把她引到厨房" },
  { id: "grooving-machine", name: "工坊电动开槽机", desc: "开槽机滋滋声把她引到工坊" },
  { id: "binding-machine", name: "电动胶装机", desc: "胶装机哒哒声把她引到书房" },
  { id: "cotton-gin", name: "阁楼手摇轧棉机", desc: "轧棉机咯吱声把她引到阁楼" },
  { id: "ridger", name: "后院电动培土机", desc: "培土机轰鸣把她引到后院" },
  { id: "oil-bath", name: "秘密区恒温油浴锅", desc: "油浴锅嗡嗡声把她引到秘密区" },
  { id: "rock-sugar", name: "冰糖粘脚", desc: "泼冰糖把她粘在原地" },
  { id: "electric-stir-fry-pot", name: "电炒锅滋滋", desc: "电炒锅滋滋声把她引到厨房" },
  { id: "chamfer-machine", name: "工坊电动倒角机", desc: "倒角机滋滋声把她引到工坊" },
  { id: "label-printer", name: "电动标签机", desc: "标签机哒哒声把她引到书房" },
  { id: "spin-dryer", name: "阁楼手摇脱水机", desc: "脱水机咯吱声把她引到阁楼" },
  { id: "transplanter", name: "后院电动移苗机", desc: "移苗机轰鸣把她引到后院" },
  { id: "sand-bath", name: "秘密区恒温沙浴锅", desc: "沙浴锅嗡嗡声把她引到秘密区" },
  { id: "osmanthus-honey", name: "桂花蜜粘脚", desc: "泼桂花蜜把她粘在原地" },
  { id: "electric-soup-pot", name: "电汤锅咕嘟", desc: "电汤锅咕嘟声把她引到厨房" },
  { id: "milling-machine", name: "工坊电动铣床", desc: "铣床滋滋声把她引到工坊" },
  { id: "bill-counter", name: "电动点钞机", desc: "点钞机哒哒声把她引到书房" },
  { id: "hand-grinder", name: "阁楼手摇绞肉机", desc: "绞肉机咯吱声把她引到阁楼" },
  { id: "harvester", name: "后院电动收割机", desc: "收割机轰鸣把她引到后院" },
  { id: "magnetic-stirrer", name: "秘密区恒温磁力搅拌器", desc: "搅拌器嗡嗡声把她引到秘密区" },
  { id: "loquat-paste", name: "枇杷膏粘脚", desc: "泼枇杷膏把她粘在原地" },
  { id: "electric-steam-box", name: "电蒸箱滋滋", desc: "电蒸箱滋滋声把她引到厨房" },
  { id: "spray-gun", name: "工坊电动喷枪", desc: "喷枪滋滋声把她引到工坊" },
  { id: "glue-gun", name: "电动热熔胶枪", desc: "热熔胶枪哒哒声把她引到书房" },
  { id: "hand-waterwheel", name: "阁楼手摇水车", desc: "水车咯吱声把她引到阁楼" },
  { id: "electric-weeder", name: "后院电动锄草机", desc: "锄草机轰鸣把她引到后院" },
  { id: "sterilizer", name: "秘密区恒温灭菌器", desc: "灭菌器嗡嗡声把她引到秘密区" },
  { id: "apricot-jam", name: "杏子酱粘脚", desc: "泼杏子酱把她粘在原地" },
  { id: "electric-fryer", name: "电炸锅滋滋", desc: "电炸锅滋滋声把她引到厨房" },
  { id: "pull-rivet-gun", name: "工坊电动拉铆枪", desc: "拉铆枪哒哒声把她引到工坊" },
  { id: "duplicator", name: "电动速印机", desc: "速印机哒哒声把她引到书房" },
  { id: "hand-bellows", name: "阁楼手摇风箱", desc: "风箱咯吱声把她引到阁楼" },
  { id: "electric-baler", name: "后院电动打捆机", desc: "打捆机轰鸣把她引到后院" },
  { id: "heating-mantle", name: "秘密区恒温电热套", desc: "电热套嗡嗡声把她引到秘密区" },
  { id: "peach-jam", name: "桃子酱粘脚", desc: "泼桃子酱把她粘在原地" },
  { id: "electric-stew-cup", name: "电炖盅咕嘟", desc: "电炖盅咕嘟声把她引到厨房" },
  { id: "angle-grinder-polisher", name: "工坊电动磨光机", desc: "磨光机滋滋声把她引到工坊" },
  { id: "creasing-machine-55", name: "电动压线机", desc: "压线机哒哒声把她引到书房" },
  { id: "hand-gin", name: "阁楼手摇轧花机", desc: "轧花机咯吱声把她引到阁楼" },
  { id: "electric-hoe", name: "后院电动耘锄机", desc: "耘锄机轰鸣把她引到后院" },
  { id: "ultrasonic-bath", name: "秘密区恒温超声水槽", desc: "超声水槽嗡嗡声把她引到秘密区" },
  { id: "blueberry-jam", name: "蓝莓酱粘脚", desc: "泼蓝莓酱把她粘在原地" },
  { id: "electric-slow-cooker", name: "电慢炖锅咕嘟", desc: "电慢炖锅咕嘟声把她引到厨房" },
  { id: "bench-grinder", name: "工坊电动砂轮机", desc: "砂轮机滋滋声把她引到工坊" },
  { id: "binding-punch", name: "电动装订打孔机", desc: "装订打孔机哒哒声把她引到书房" },
  { id: "hand-press", name: "阁楼手摇压榨机", desc: "压榨机咯吱声把她引到阁楼" },
  { id: "weed-cutter", name: "后院电动除草机", desc: "除草机轰鸣把她引到后院" },
  { id: "water-bath-shaker", name: "秘密区恒温水浴振荡器", desc: "水浴振荡器嗡嗡声把她引到秘密区" },
  { id: "strawberry-jam", name: "草莓酱粘脚", desc: "泼草莓酱把她粘在原地" },
  { id: "electric-egg-steamer", name: "电蒸蛋器滋滋", desc: "电蒸蛋器滋滋声把她引到厨房" },
  { id: "shot-blaster", name: "工坊电动抛丸机", desc: "抛丸机滋滋声把她引到工坊" },
  { id: "sheet-cutter", name: "电动切纸机", desc: "切纸机哒哒声把她引到书房" },
  { id: "hand-rice-huller", name: "阁楼手摇碾米机", desc: "碾米机咯吱声把她引到阁楼" },
  { id: "ridge-former", name: "后院电动起垄机", desc: "起垄机轰鸣把她引到后院" },
  { id: "hot-air-box", name: "秘密区恒温热风循环箱", desc: "热风循环箱嗡嗡声把她引到秘密区" },
  { id: "cherry-jam", name: "樱桃酱粘脚", desc: "泼樱桃酱把她粘在原地" },
  { id: "electric-yogurt-maker", name: "电酸奶机滋滋", desc: "电酸奶机滋滋声把她引到厨房" },
  { id: "sand-blaster", name: "工坊电动喷砂机", desc: "喷砂机滋滋声把她引到工坊" },
  { id: "electric-sealer", name: "电动塑封机", desc: "塑封机哒哒声把她引到书房" },
  { id: "hand-juicer", name: "阁楼手摇榨汁机", desc: "榨汁机咯吱声把她引到阁楼" },
  { id: "fertilizer-spreader", name: "后院电动撒肥机", desc: "撒肥机轰鸣把她引到后院" },
  { id: "low-temp-box", name: "秘密区恒温低温箱", desc: "低温箱嗡嗡声把她引到秘密区" },
  { id: "grape-jam", name: "葡萄酱粘脚", desc: "泼葡萄酱把她粘在原地" },
  { id: "electric-milk-warmer", name: "电温奶器滋滋", desc: "电温奶器滋滋声把她引到厨房" },
  { id: "electric-riveter", name: "工坊电动铆接机", desc: "铆接机哒哒声把她引到工坊" },
  { id: "electric-coder", name: "电动打码机", desc: "打码机哒哒声把她引到书房" },
  { id: "hand-chopper", name: "阁楼手摇切菜机", desc: "切菜机咯吱声把她引到阁楼" },
  { id: "electric-tiller", name: "后院电动翻土机", desc: "翻土机轰鸣把她引到后院" },
  { id: "drying-tower", name: "秘密区恒温干燥塔", desc: "干燥塔嗡嗡声把她引到秘密区" },
  { id: "hawthorn-jam", name: "山楂酱粘脚", desc: "泼山楂酱把她粘在原地" },
] as const;

/** v0.3 difficulty tiers — hardest keeps the user's fly-fast chase ratio. */
export const DIFFICULTIES = [
  { id: "easy", name: "简单", chaseMult: 0.75, hearMult: 0.75, noticeMult: 0.8, downedSeconds: 60 },
  { id: "normal", name: "正常", chaseMult: 0.88, hearMult: 1, noticeMult: 1, downedSeconds: 50 },
  { id: "fast", name: "飞快", chaseMult: 0.95, hearMult: 1.18, noticeMult: 1.15, downedSeconds: 30 },
] as const;

export interface EngineCallbacks {
  onState: (state: GameState) => void;
  onHud: (hud: HudState) => void;
  /** run-over stats — kills = enemies put down, enemy = slug of the killer (death) or null (escaped) */
  onStats: (stats: { seconds: number; kills: number; enemy: string | null }) => void;
  onToast: (msg: string) => void;
}

const POOL_SIZE = 12;
const UP = new THREE.Vector3(0, 1, 0);
/** keys the browser must not act on while playing (Ctrl+S, space scroll…) */
const GAME_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight",
  "KeyE", "KeyF", "KeyC", "Space",
]);
/** movement keys — pressing one while hidden starts the climb out */
const MOVE_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
]);

export class Engine {
  state: GameState = "idle";

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private level: Level;
  private player: Player;
  /** every enemy spawned this run — corpses included (mixers keep ticking) */
  private enemies: Enemy[] = [];
  /** the enemy currently hunting, null during calm gaps / before first spawn */
  private activeEnemy: Enemy | null = null;
  /** the one that landed the killing blow — the death cam stares at it */
  private killer: Enemy | null = null;
  /** v0.2: one hunter only; knockdowns counted, she always gets up */
  private knockdowns = 0;
  private get kills(): number { return this.knockdowns; }
  private spawning = false;
  /** v0.2: all door locks removed */
  exitUnlocked = false;
  /** v0.2 five-day system */
  private day = 1;
  /** seconds until she (re)activates after wake-up */
  private wakeDelayT = Engine.FIRST_SPAWN_DELAY;
  /** v0.2 held door tools */
  private tools = new Set<string>();
  private items: Items;
  /** v0.3 difficulty (menu choice in localStorage) */
  private difficulty = DIFFICULTIES[1] as (typeof DIFFICULTIES)[number];
  /** v0.9 mode + run bookkeeping */
  private mode: (typeof MODES)[number] = MODES[0];
  private catches = 0;
  private runRecorded = false;
  private timedWarned = false;
  private static readonly TIMED_SECONDS = 720;
  /** v0.3 bear traps */
  private traps: { pos: THREE.Vector3; armed: boolean; group: THREE.Group }[] = [];
  /** v0.3 creaky floor spots */
  private creaks: { pos: THREE.Vector3; cd: number }[] = [];
  private creakHintShown = false;
  /** v0.3 story notes */
  private notes: { pos: THREE.Vector3; text: string; read: boolean; mesh: THREE.Mesh }[] = [];
  private notesFound = 0;
  /** v0.4 searchable drawers/cabinets */
  private drawers: { pos: THREE.Vector3; loot: string; searched: boolean; mesh: THREE.Mesh }[] = [];
  /** v0.6 item depth */
  private clocks = 0;
  private bandages = 0;
  private sprays = 0;
  private freezeTraps = 0;
  private placedFreeze: { pos: THREE.Vector3; mesh: THREE.Group }[] = [];
  private placedClock: { pos: THREE.Vector3; mesh: THREE.Group; armT: number; ringT: number } | null = null;
  private pickups06: { kind: string; name: string; pos: THREE.Vector3; mesh: THREE.Object3D; taken: boolean }[] = [];
  private collectionsFound = new Set<string>();
  private safeCode = "000";
  private safeOpened = false;
  private safePadOpen = false;
  private safeEntry = "";
  private clueRead = false;
  private durability: Record<string, number> = { crowbar: 3, "bolt-cutters": 3 };
  private brokenFloorCd = 0;
  /** v0.12 car escape: installed parts + cranking + grass hiding */
  private carInstalled = new Set<string>();
  private carCrankT = 0;
  private inGrass = false;
  /** v0.13 sewer second enemy prototype */
  private spider: { group: THREE.Group; legs: THREE.Object3D[]; pos: THREE.Vector3; wp: number; chase: boolean; t: number } | null = null;
  private sewerHintShown = false;
  private grassHintShown = false;
  /** v0.15 mechanisms */
  private saunaCd = 0; private bellCd = 0;
  private vases: { pos: THREE.Vector3; mesh: THREE.Group; fallen: boolean }[] = [];
  private pickups15: { kind: string; name: string; pos: THREE.Vector3; mesh: THREE.Object3D; taken: boolean }[] = [];
  private mapFrags = 0; private cans = 0; private signalBattery = false;
  private signalT = -1; private foodBoostT = 0; private steam: THREE.Mesh | null = null;
  /** v0.16 staging crates at 3 exits + dropped-tool decoy + repeat-hide suspicion */
  private stageCrates: { label: string; pos: THREE.Vector3; stored: string[]; marker: THREE.Mesh }[] = [];
  private droppedTools: { tool: string; pos: THREE.Vector3; mesh: THREE.Group }[] = [];
  private hideUseCount = new Map<number, number>();
  /** v0.17 benchmark mechanisms: boards/scissors/melon/phone/painting/doll/fuse */
  private hasHammer = false; private boards = 0; private hasScissors = false;
  private hasMelon = false; private atticKey = false; private chestOpened = false;
  private hasDoll = false; private dollPlaced: { pos: THREE.Vector3; mesh: THREE.Group; cd: number } | null = null;
  private hasFuse = false; private powerOn = false;
  private phoneCd = 0; private phoneRingT = -1;
  private paintingOpened = false; private wireCut = false;
  private pickups17: { kind: string; name: string; pos: THREE.Vector3; mesh: THREE.Object3D; taken: boolean }[] = [];
  private sealSpots: { label: string; pos: THREE.Vector3; sealed: boolean; mesh: THREE.Group; breakT: number }[] = [];
  /** v0.18 mechanisms: well winch / gramophone / lamp / skeleton key / adrenaline / valve / gas */
  private hasRope=false; private hasCrank=false; private wellReady=false; private wellT=-1;
  private gramT=0; private gramCd=0; private gramBroken=false; private gramDisc: THREE.Mesh|null=null; private gramPulse=0;
  private hasLamp=false; private lampOn=false; private lampOil=180; private lampLight: THREE.PointLight|null=null;
  private skeletonKeys=0; private adrenaline=0; private adrenalineT=0;
  private valveT=0; private valveLoot=false; private gasT=0; private gasUsed=false;
  private pickups18: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.19 research round: washer/clock/mirror/flour/carpet/freezer/ladder (own) */
  private washerT=0; private washerCd=0; private washerPulse=0; private washerBroken=false;
  private clockT=-1; private mirrorCd=0; private flour=0; private flourT=0; private flourMarks: THREE.Mesh[]=[]; private flourMarkT=0;
  private hasCarpet=false; private carpetPlaced:{pos:THREE.Vector3;mesh:THREE.Mesh}|null=null;
  private freezerT=0; private hasLadder=false; private ladderUsed=false;
  private pickups19: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.20 mechanisms: fireplace/tripwire/recorder/salt/skylight/fog-clue/wind-chime */
  private matches=0; private smokeT=0; private smokeHit=false; private fireMesh: THREE.Mesh|null=null;
  private hasTrip=false; private tripPlaced:{pos:THREE.Vector3;mesh:THREE.Mesh}|null=null;
  private hasRecorder=false; private recorderT=-1; private recorderPos: THREE.Vector3|null=null;
  private salt=0; private saltLine:{pos:THREE.Vector3;mesh:THREE.Mesh}|null=null;
  private skylightOpen=false; private fogClueDay=0; private chimeCd=0;
  private pickups20: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.21 mechanisms: boiler/shower/piano/candle/pigeon/sheet/cheese-mouse */
  private coal=0; private boilerPressure=0;
  private showerT=0; private showerCd=0; private showerPulse=0;
  private pianoCd=0; private candles=0; private candleT=0; private candleMesh: THREE.Mesh|null=null;
  private pigeonUsed=false; private pigeonT=-1;
  private sheetT=0; private hasCheese=false; private mouseT=-1;
  private pickups21: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.22 research round: horn/microwave/pepper/towel/coats/swing/lamp-sway */  
  private hornCd=0; private microT=-1; private microCd=0;
  private pepper=0; private pepperPile:{pos:THREE.Vector3;mesh:THREE.Mesh}|null=null;
  private hasTowel=false; private coatT=0;
  private swingT=0; private swingPulse=0; private swingMesh:THREE.Mesh|null=null;
  private lampSwayT=0; private lampSwayCd=0; private lampMesh:THREE.Mesh|null=null;
  private pickups22: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.23 mechanisms: toaster/ice/oil/tv/curtain/pump/dust */
  private toastT=-1; private toastCd=0;
  private ice=0; private icePile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private oil=0; private oilPile:{pos:THREE.Vector3;mesh:THREE.Mesh}|null=null;
  private tvT=0; private tvCd=0; private tvPulse=0; private tvMesh:THREE.Mesh|null=null;
  private curtainT=0;
  private pumpT=0; private pumpCd=0; private pumpPulse=0;
  private dustT=0; private dustCd=0; private beamMesh:THREE.Mesh|null=null;
  private pickups23: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.24 mechanisms: kettle/glue/sewing/boxes/tap/mannequin/generator */
  private kettleT=-1; private kettleCd=0;
  private glue=0; private gluePile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private sewingT=0; private sewingCd=0; private sewingPulse=0;
  private boxT=0;
  private tapT=0; private tapCd=0; private tapPulse=0;
  private mannequinCd=0; private mannequinMesh:THREE.Mesh|null=null;
  private genT=0; private genCd=0; private genPulse=0; private genMesh:THREE.Mesh|null=null;
  private pickups24: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.25 research round mechanisms: typewriter/marbles/stair-cupboard/drill/music-box/pressure-cooker/windmill/bathtub */
  private typeT=0; private typeCd=0; private typePulse=0;
  private marbles=0; private marblePile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private stairHideT=0;
  private drillT=0; private drillCd=0; private drillPulse=0; private drillMesh:THREE.Mesh|null=null;
  private musicT=-1; private musicCd=0;
  private cookerT=-1; private cookerCd=0;
  private windT=0; private windPulse=0; private windMesh:THREE.Mesh|null=null;
  private bathT=0;
  private pickups25: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.26 mechanisms: chainsaw/sewer-chain/hair-dryer/cradle/dog-bowl/mine-cart/flush/perfume */
  private sawT=0; private sawCd=0; private sawPulse=0; private sawMesh:THREE.Mesh|null=null;
  private chainT=0; private chainCd=0;
  private dryerT=0; private dryerCd=0; private dryerPulse=0; private dryerMesh:THREE.Mesh|null=null;
  private cradleCd=0; private cradleMesh:THREE.Mesh|null=null; private cradleSwingT=0;
  private bowlCd=0;
  private cartCd=0; private cartMesh:THREE.Mesh|null=null; private cartRollT=0;
  private flushCd=0;
  private perfume=0; private perfumePile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups26: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.27 mechanisms: vacuum/rice-cooker/telescope/sprinkler/table-hide/thumbtacks/grinder/dig */
  private vacuumT=0; private vacuumCd=0; private vacuumPulse=0; private vacuumMesh:THREE.Mesh|null=null;
  private riceT=-1; private riceCd=0;
  private scopeCd=0;
  private sprinklerT=0; private sprinklerCd=0; private sprinklerPulse=0; private sprinklerMesh:THREE.Mesh|null=null;
  private tableHideT=0;
  private thumbtacks=0; private tackPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private grinderCd=0; private grinderMesh:THREE.Mesh|null=null;
  private digUsed=false;
  private pickups27: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.28 research round mechanisms: hood/table-saw/jack/jail-gate/fence-gate/freezer/canopy-hide/honey */
  private hoodT=0; private hoodCd=0; private hoodPulse=0; private hoodMesh:THREE.Mesh|null=null;
  private sawBenchT=0; private sawBenchCd=0; private sawBenchPulse=0; private sawBenchMesh:THREE.Mesh|null=null;
  private jackCd=0;
  private gateT=0; private gateCd=0; private gatePulse=0; private gateMesh:THREE.Mesh|null=null;
  private fenceT=0; private fenceCd=0; private fencePulse=0; private fenceMesh:THREE.Mesh|null=null;
  private freezerHumT=0; private freezerHumCd=0; private freezerHumPulse=0; private freezerHumMesh:THREE.Mesh|null=null;
  private canopyT=0;
  private honey=0; private honeyPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups28: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.29 mechanisms: blender/compressor/projector/rocking-chair/mower/metronome/plant-hide/tar */
  private blenderT=0; private blenderCd=0; private blenderPulse=0; private blenderMesh:THREE.Mesh|null=null;
  private compressorT=0; private compressorCd=0; private compressorPulse=0; private compressorMesh:THREE.Mesh|null=null;
  private projectorT=0; private projectorCd=0; private projectorPulse=0; private projectorMesh:THREE.Mesh|null=null;
  private rockingT=0; private rockingCd=0; private rockingPulse=0; private rockingMesh:THREE.Mesh|null=null;
  private mowerT=0; private mowerCd=0; private mowerPulse=0; private mowerMesh:THREE.Mesh|null=null;
  private metronomeT=0; private metronomeCd=0; private metronomePulse=0; private metronomeMesh:THREE.Mesh|null=null;
  private plantHideT=0;
  private tar=0; private tarPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups29: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.30 mechanisms: dishwasher/welder/shredder/ceiling-fan/grill/secret-fan/shelf-hide/resin */
  private dishwasherT=0; private dishwasherCd=0; private dishwasherPulse=0; private dishwasherMesh:THREE.Mesh|null=null;
  private welderT=0; private welderCd=0; private welderPulse=0; private welderMesh:THREE.Mesh|null=null;
  private shredderT=0; private shredderCd=0; private shredderPulse=0; private shredderMesh:THREE.Mesh|null=null;
  private ceilingFanT=0; private ceilingFanCd=0; private ceilingFanPulse=0; private ceilingFanMesh:THREE.Mesh|null=null;
  private grillT=0; private grillCd=0; private grillPulse=0; private grillMesh:THREE.Mesh|null=null;
  private secretFanT=0; private secretFanCd=0; private secretFanPulse=0; private secretFanMesh:THREE.Mesh|null=null;
  private shelfHideT=0;
  private resin=0; private resinPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups30: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.31 mechanisms: juicer/angleGrinder/printer/exhaust/fountain/dehumidifier/screen-hide/rosin */
  private juicerT=0; private juicerCd=0; private juicerPulse=0; private juicerMesh:THREE.Mesh|null=null;
  private angleGrinderT=0; private angleGrinderCd=0; private angleGrinderPulse=0; private angleGrinderMesh:THREE.Mesh|null=null;
  private printerT=0; private printerCd=0; private printerPulse=0; private printerMesh:THREE.Mesh|null=null;
  private exhaustT=0; private exhaustCd=0; private exhaustPulse=0; private exhaustMesh:THREE.Mesh|null=null;
  private fountainT=0; private fountainCd=0; private fountainPulse=0; private fountainMesh:THREE.Mesh|null=null;
  private dehumidT=0; private dehumidCd=0; private dehumidPulse=0; private dehumidMesh:THREE.Mesh|null=null;
  private screenHideT=0;
  private rosin=0; private rosinPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups31: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.32 mechanisms: coffee/impactDrill/fax/heater/washerGun/purifier/screen-hide/maltose */
  private coffeeT=0; private coffeeCd=0; private coffeePulse=0; private coffeeMesh:THREE.Mesh|null=null;
  private impactDrillT=0; private impactDrillCd=0; private impactDrillPulse=0; private impactDrillMesh:THREE.Mesh|null=null;
  private faxT=0; private faxCd=0; private faxPulse=0; private faxMesh:THREE.Mesh|null=null;
  private heaterT=0; private heaterCd=0; private heaterPulse=0; private heaterMesh:THREE.Mesh|null=null;
  private washerGunT=0; private washerGunCd=0; private washerGunPulse=0; private washerGunMesh:THREE.Mesh|null=null;
  private purifierT=0; private purifierCd=0; private purifierPulse=0; private purifierMesh:THREE.Mesh|null=null;
  private clockHideT=0;
  private maltose=0; private maltosePile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups32: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.33 mechanisms: noodle/electricSaw/scanner/humidifier/leafBlower/dryer/wardrobe-top-hide/syrup */
  private noodleT=0; private noodleCd=0; private noodlePulse=0; private noodleMesh:THREE.Mesh|null=null;
  private electricSawT=0; private electricSawCd=0; private electricSawPulse=0; private electricSawMesh:THREE.Mesh|null=null;
  private scannerT=0; private scannerCd=0; private scannerPulse=0; private scannerMesh:THREE.Mesh|null=null;
  private humidifierT=0; private humidifierCd=0; private humidifierPulse=0; private humidifierMesh:THREE.Mesh|null=null;
  private leafBlowerT=0; private leafBlowerCd=0; private leafBlowerPulse=0; private leafBlowerMesh:THREE.Mesh|null=null;
  private clothesDryerT=0; private clothesDryerCd=0; private clothesDryerPulse=0; private clothesDryerMesh:THREE.Mesh|null=null;
  private wardrobeTopHideT=0;
  private syrup=0; private syrupPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups33: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.34 mechanisms: soyMilk/nailGun/telegraph/recordPlayer/hedgeTrimmer/incubator/curtain-hide/jam */
  private soyMilkT=0; private soyMilkCd=0; private soyMilkPulse=0; private soyMilkMesh:THREE.Mesh|null=null;
  private nailGunT=0; private nailGunCd=0; private nailGunPulse=0; private nailGunMesh:THREE.Mesh|null=null;
  private telegraphT=0; private telegraphCd=0; private telegraphPulse=0; private telegraphMesh:THREE.Mesh|null=null;
  private recordPlayerT=0; private recordPlayerCd=0; private recordPlayerPulse=0; private recordPlayerMesh:THREE.Mesh|null=null;
  private hedgeTrimmerT=0; private hedgeTrimmerCd=0; private hedgeTrimmerPulse=0; private hedgeTrimmerMesh:THREE.Mesh|null=null;
  private incubatorT=0; private incubatorCd=0; private incubatorPulse=0; private incubatorMesh:THREE.Mesh|null=null;
  private curtainHideT=0;
  private jam=0; private jamPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups34: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.35 mechanisms: wallBreaker/polisher/curtainMotor/atticTv/stringTrimmer/secretVent/shower-hide/condensedMilk */
  private wallBreakerT=0; private wallBreakerCd=0; private wallBreakerPulse=0; private wallBreakerMesh:THREE.Mesh|null=null;
  private polisherT=0; private polisherCd=0; private polisherPulse=0; private polisherMesh:THREE.Mesh|null=null;
  private curtainMotorT=0; private curtainMotorCd=0; private curtainMotorPulse=0; private curtainMotorMesh:THREE.Mesh|null=null;
  private atticTvT=0; private atticTvCd=0; private atticTvPulse=0; private atticTvMesh:THREE.Mesh|null=null;
  private stringTrimmerT=0; private stringTrimmerCd=0; private stringTrimmerPulse=0; private stringTrimmerMesh:THREE.Mesh|null=null;
  private secretVentT=0; private secretVentCd=0; private secretVentPulse=0; private secretVentMesh:THREE.Mesh|null=null;
  private showerHideT=0;
  private condensedMilk=0; private condensedMilkPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups35: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.36 mechanisms: griddle/airPump/airCon/atticRadio/dieselGen/iceMaker/shower-hide/toffee */
  private griddleT=0; private griddleCd=0; private griddlePulse=0; private griddleMesh:THREE.Mesh|null=null;
  private airPumpT=0; private airPumpCd=0; private airPumpPulse=0; private airPumpMesh:THREE.Mesh|null=null;
  private airConT=0; private airConCd=0; private airConPulse=0; private airConMesh:THREE.Mesh|null=null;
  private atticRadioT=0; private atticRadioCd=0; private atticRadioPulse=0; private atticRadioMesh:THREE.Mesh|null=null;
  private dieselGenT=0; private dieselGenCd=0; private dieselGenPulse=0; private dieselGenMesh:THREE.Mesh|null=null;
  private iceMakerT=0; private iceMakerCd=0; private iceMakerPulse=0; private iceMakerMesh:THREE.Mesh|null=null;
  private coatRackHideT=0;
  private toffee=0; private toffeePile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups36: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.37 mechanisms: meatGrinder/electricPlaner/tableFan/handCrankGen/cementMixer/vacuumPump/piano-hide/marshmallow */
  private meatGrinderT=0; private meatGrinderCd=0; private meatGrinderPulse=0; private meatGrinderMesh:THREE.Mesh|null=null;
  private electricPlanerT=0; private electricPlanerCd=0; private electricPlanerPulse=0; private electricPlanerMesh:THREE.Mesh|null=null;
  private tableFanT=0; private tableFanCd=0; private tableFanPulse=0; private tableFanMesh:THREE.Mesh|null=null;
  private handCrankGenT=0; private handCrankGenCd=0; private handCrankGenPulse=0; private handCrankGenMesh:THREE.Mesh|null=null;
  private cementMixerT=0; private cementMixerCd=0; private cementMixerPulse=0; private cementMixerMesh:THREE.Mesh|null=null;
  private vacuumPumpT=0; private vacuumPumpCd=0; private vacuumPumpPulse=0; private vacuumPumpMesh:THREE.Mesh|null=null;
  private pianoHideT=0;
  private marshmallow=0; private marshmallowPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups37: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.38 mechanisms: oven/cutter/pcFan/atticFridge/sprayer/boosterPump/sofa-hide/chocolate */
  private ovenT=0; private ovenCd=0; private ovenPulse=0; private ovenMesh:THREE.Mesh|null=null;
  private cutterT=0; private cutterCd=0; private cutterPulse=0; private cutterMesh:THREE.Mesh|null=null;
  private pcFanT=0; private pcFanCd=0; private pcFanPulse=0; private pcFanMesh:THREE.Mesh|null=null;
  private atticFridgeT=0; private atticFridgeCd=0; private atticFridgePulse=0; private atticFridgeMesh:THREE.Mesh|null=null;
  private sprayerT=0; private sprayerCd=0; private sprayerPulse=0; private sprayerMesh:THREE.Mesh|null=null;
  private boosterPumpT=0; private boosterPumpCd=0; private boosterPumpPulse=0; private boosterPumpMesh:THREE.Mesh|null=null;
  private sofaHideT=0;
  private chocolate=0; private chocolatePile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups38: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.39 mechanisms: steamer/benchDrill/warmAir/atticFan/trike/oldBlower/door-hide/peanut */
  private steamerT=0; private steamerCd=0; private steamerPulse=0; private steamerMesh:THREE.Mesh|null=null;
  private benchDrillT=0; private benchDrillCd=0; private benchDrillPulse=0; private benchDrillMesh:THREE.Mesh|null=null;
  private warmAirT=0; private warmAirCd=0; private warmAirPulse=0; private warmAirMesh:THREE.Mesh|null=null;
  private atticFanT=0; private atticFanCd=0; private atticFanPulse=0; private atticFanMesh:THREE.Mesh|null=null;
  private trikeT=0; private trikeCd=0; private trikePulse=0; private trikeMesh:THREE.Mesh|null=null;
  private oldBlowerT=0; private oldBlowerCd=0; private oldBlowerPulse=0; private oldBlowerMesh:THREE.Mesh|null=null;
  private doorHideT=0;
  private peanut=0; private peanutPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups39: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.40 mechanisms: ceramic/circularSaw/stapler/organ/tractor/centrifuge/closet-hide/sesame */
  private ceramicT=0; private ceramicCd=0; private ceramicPulse=0; private ceramicMesh:THREE.Mesh|null=null;
  private circularSawT=0; private circularSawCd=0; private circularSawPulse=0; private circularSawMesh:THREE.Mesh|null=null;
  private staplerT=0; private staplerCd=0; private staplerPulse=0; private staplerMesh:THREE.Mesh|null=null;
  private organT=0; private organCd=0; private organPulse=0; private organMesh:THREE.Mesh|null=null;
  private tractorT=0; private tractorCd=0; private tractorPulse=0; private tractorMesh:THREE.Mesh|null=null;
  private centrifugeT=0; private centrifugeCd=0; private centrifugePulse=0; private centrifugeMesh:THREE.Mesh|null=null;
  private closetHideT=0;
  private sesame=0; private sesamePile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups40: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.41 mechanisms: stewpot/rotaryHammer/sharpener/pendulumClock/seeder/acCompressor/wine-hide/douban */
  private stewpotT=0; private stewpotCd=0; private stewpotPulse=0; private stewpotMesh:THREE.Mesh|null=null;
  private rotaryHammerT=0; private rotaryHammerCd=0; private rotaryHammerPulse=0; private rotaryHammerMesh:THREE.Mesh|null=null;
  private sharpenerT=0; private sharpenerCd=0; private sharpenerPulse=0; private sharpenerMesh:THREE.Mesh|null=null;
  private pendulumClockT=0; private pendulumClockCd=0; private pendulumClockPulse=0; private pendulumClockMesh:THREE.Mesh|null=null;
  private seederT=0; private seederCd=0; private seederPulse=0; private seederMesh:THREE.Mesh|null=null;
  private acCompressorT=0; private acCompressorCd=0; private acCompressorPulse=0; private acCompressorMesh:THREE.Mesh|null=null;
  private wineHideT=0;
  private douban=0; private doubanPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups41: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.42 mechanisms: airFryer/beltSander/holePunch/coffeeGrinder/fertilizer/freezeDryer/tea-hide/chili */
  private airFryerT=0; private airFryerCd=0; private airFryerPulse=0; private airFryerMesh:THREE.Mesh|null=null;
  private beltSanderT=0; private beltSanderCd=0; private beltSanderPulse=0; private beltSanderMesh:THREE.Mesh|null=null;
  private holePunchT=0; private holePunchCd=0; private holePunchPulse=0; private holePunchMesh:THREE.Mesh|null=null;
  private coffeeGrinderT=0; private coffeeGrinderCd=0; private coffeeGrinderPulse=0; private coffeeGrinderMesh:THREE.Mesh|null=null;
  private fertilizerT=0; private fertilizerCd=0; private fertilizerPulse=0; private fertilizerMesh:THREE.Mesh|null=null;
  private freezeDryerT=0; private freezeDryerCd=0; private freezeDryerPulse=0; private freezeDryerMesh:THREE.Mesh|null=null;
  private teaHideT=0;
  private chili=0; private chiliPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups42: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.43 mechanisms: breakfastMaker/impactWrench/bindingMachine/flourMill/tiller/ultrasonicCleaner/shoe-hide/ketchup */
  private breakfastMakerT=0; private breakfastMakerCd=0; private breakfastMakerPulse=0; private breakfastMakerMesh:THREE.Mesh|null=null;
  private impactWrenchT=0; private impactWrenchCd=0; private impactWrenchPulse=0; private impactWrenchMesh:THREE.Mesh|null=null;
  private bindingMachineT=0; private bindingMachineCd=0; private bindingMachinePulse=0; private bindingMachineMesh:THREE.Mesh|null=null;
  private flourMillT=0; private flourMillCd=0; private flourMillPulse=0; private flourMillMesh:THREE.Mesh|null=null;
  private tillerT=0; private tillerCd=0; private tillerPulse=0; private tillerMesh:THREE.Mesh|null=null;
  private ultrasonicCleanerT=0; private ultrasonicCleanerCd=0; private ultrasonicCleanerPulse=0; private ultrasonicCleanerMesh:THREE.Mesh|null=null;
  private shoeHideT=0;
  private ketchup=0; private ketchupPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups43: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.44 mechanisms: hotpot/electricScrewdriver/paperCutter/thresher/irrigator/waterBath/sideboard-hide/mayo */
  private hotpotT=0; private hotpotCd=0; private hotpotPulse=0; private hotpotMesh:THREE.Mesh|null=null;
  private electricScrewdriverT=0; private electricScrewdriverCd=0; private electricScrewdriverPulse=0; private electricScrewdriverMesh:THREE.Mesh|null=null;
  private paperCutterT=0; private paperCutterCd=0; private paperCutterPulse=0; private paperCutterMesh:THREE.Mesh|null=null;
  private thresherT=0; private thresherCd=0; private thresherPulse=0; private thresherMesh:THREE.Mesh|null=null;
  private irrigatorT=0; private irrigatorCd=0; private irrigatorPulse=0; private irrigatorMesh:THREE.Mesh|null=null;
  private waterBathT=0; private waterBathCd=0; private waterBathPulse=0; private waterBathMesh:THREE.Mesh|null=null;
  private sideboardHideT=0;
  private mayo=0; private mayoPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups44: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.45 mechanisms: skillet/rivetGun/paperFolder/oilPress/brushCutter/vacuumOven/dishCabinet-hide/butter */
  private skilletT=0; private skilletCd=0; private skilletPulse=0; private skilletMesh:THREE.Mesh|null=null;
  private rivetGunT=0; private rivetGunCd=0; private rivetGunPulse=0; private rivetGunMesh:THREE.Mesh|null=null;
  private paperFolderT=0; private paperFolderCd=0; private paperFolderPulse=0; private paperFolderMesh:THREE.Mesh|null=null;
  private oilPressT=0; private oilPressCd=0; private oilPressPulse=0; private oilPressMesh:THREE.Mesh|null=null;
  private brushCutterT=0; private brushCutterCd=0; private brushCutterPulse=0; private brushCutterMesh:THREE.Mesh|null=null;
  private vacuumOvenT=0; private vacuumOvenCd=0; private vacuumOvenPulse=0; private vacuumOvenMesh:THREE.Mesh|null=null;
  private dishCabinetHideT=0;
  private butter=0; private butterPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups45: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.46 mechanisms: griddlePan/tappingMachine/laminator/noodlePress/rotaryTiller/incubatorBox/storageCabinet-hide/cream */
  private griddlePanT=0; private griddlePanCd=0; private griddlePanPulse=0; private griddlePanMesh:THREE.Mesh|null=null;
  private tappingMachineT=0; private tappingMachineCd=0; private tappingMachinePulse=0; private tappingMachineMesh:THREE.Mesh|null=null;
  private laminatorT=0; private laminatorCd=0; private laminatorPulse=0; private laminatorMesh:THREE.Mesh|null=null;
  private noodlePressT=0; private noodlePressCd=0; private noodlePressPulse=0; private noodlePressMesh:THREE.Mesh|null=null;
  private rotaryTillerT=0; private rotaryTillerCd=0; private rotaryTillerPulse=0; private rotaryTillerMesh:THREE.Mesh|null=null;
  private incubatorBoxT=0; private incubatorBoxCd=0; private incubatorBoxPulse=0; private incubatorBoxMesh:THREE.Mesh|null=null;
  private storageCabinetHideT=0;
  private cream=0; private creamPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups46: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.47 mechanisms: lunchBox/heatGun/slideProjector/spinningWheel/yardPump/rockingIncubator/chest-hide/mapleSyrup */
  private lunchBoxT=0; private lunchBoxCd=0; private lunchBoxPulse=0; private lunchBoxMesh:THREE.Mesh|null=null;
  private heatGunT=0; private heatGunCd=0; private heatGunPulse=0; private heatGunMesh:THREE.Mesh|null=null;
  private slideProjectorT=0; private slideProjectorCd=0; private slideProjectorPulse=0; private slideProjectorMesh:THREE.Mesh|null=null;
  private spinningWheelT=0; private spinningWheelCd=0; private spinningWheelPulse=0; private spinningWheelMesh:THREE.Mesh|null=null;
  private yardPumpT=0; private yardPumpCd=0; private yardPumpPulse=0; private yardPumpMesh:THREE.Mesh|null=null;
  private rockingIncubatorT=0; private rockingIncubatorCd=0; private rockingIncubatorPulse=0; private rockingIncubatorMesh:THREE.Mesh|null=null;
  private chestHideT=0;
  private mapleSyrup=0; private mapleSyrupPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups47: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.48 mechanisms: stewPot/winch/plotter/loom/chipper/waterTrough/entryCabinet-hide/brownSugar */
  private stewPotT=0; private stewPotCd=0; private stewPotPulse=0; private stewPotMesh:THREE.Mesh|null=null;
  private winchT=0; private winchCd=0; private winchPulse=0; private winchMesh:THREE.Mesh|null=null;
  private plotterT=0; private plotterCd=0; private plotterPulse=0; private plotterMesh:THREE.Mesh|null=null;
  private loomT=0; private loomCd=0; private loomPulse=0; private loomMesh:THREE.Mesh|null=null;
  private chipperT=0; private chipperCd=0; private chipperPulse=0; private chipperMesh:THREE.Mesh|null=null;
  private waterTroughT=0; private waterTroughCd=0; private waterTroughPulse=0; private waterTroughMesh:THREE.Mesh|null=null;
  private entryCabinetHideT=0;
  private brownSugar=0; private brownSugarPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups48: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.49 mechanisms: braisePot/pipeBender/creasing/silkReeler/trencher/thermoShaker/curioShelf-hide/whiteSugar */
  private braisePotT=0; private braisePotCd=0; private braisePotPulse=0; private braisePotMesh:THREE.Mesh|null=null;
  private pipeBenderT=0; private pipeBenderCd=0; private pipeBenderPulse=0; private pipeBenderMesh:THREE.Mesh|null=null;
  private creasingT=0; private creasingCd=0; private creasingPulse=0; private creasingMesh:THREE.Mesh|null=null;
  private silkReelerT=0; private silkReelerCd=0; private silkReelerPulse=0; private silkReelerMesh:THREE.Mesh|null=null;
  private trencherT=0; private trencherCd=0; private trencherPulse=0; private trencherMesh:THREE.Mesh|null=null;
  private thermoShakerT=0; private thermoShakerCd=0; private thermoShakerPulse=0; private thermoShakerMesh:THREE.Mesh|null=null;
  private curioShelfHideT=0;
  private whiteSugar=0; private whiteSugarPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups49: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.50 mechanisms: clayPot/grooving/binding/cottonGin/ridger/oilBath/flowerStand-hide/rockSugar */
  private clayPotT=0; private clayPotCd=0; private clayPotPulse=0; private clayPotMesh:THREE.Mesh|null=null;
  private groovingT=0; private groovingCd=0; private groovingPulse=0; private groovingMesh:THREE.Mesh|null=null;
  private bindingT=0; private bindingCd=0; private bindingPulse=0; private bindingMesh:THREE.Mesh|null=null;
  private cottonGinT=0; private cottonGinCd=0; private cottonGinPulse=0; private cottonGinMesh:THREE.Mesh|null=null;
  private ridgerT=0; private ridgerCd=0; private ridgerPulse=0; private ridgerMesh:THREE.Mesh|null=null;
  private oilBathT=0; private oilBathCd=0; private oilBathPulse=0; private oilBathMesh:THREE.Mesh|null=null;
  private flowerStandHideT=0;
  private rockSugar=0; private rockSugarPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups50: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.51 mechanisms: stirFryPot/chamfer/labelPrinter/spinDryer/transplanter/sandBath/dressing-hide/osmanthusHoney */
  private stirFryPotT=0; private stirFryPotCd=0; private stirFryPotPulse=0; private stirFryPotMesh:THREE.Mesh|null=null;
  private chamferT=0; private chamferCd=0; private chamferPulse=0; private chamferMesh:THREE.Mesh|null=null;
  private labelPrinterT=0; private labelPrinterCd=0; private labelPrinterPulse=0; private labelPrinterMesh:THREE.Mesh|null=null;
  private spinDryerT=0; private spinDryerCd=0; private spinDryerPulse=0; private spinDryerMesh:THREE.Mesh|null=null;
  private transplanterT=0; private transplanterCd=0; private transplanterPulse=0; private transplanterMesh:THREE.Mesh|null=null;
  private sandBathT=0; private sandBathCd=0; private sandBathPulse=0; private sandBathMesh:THREE.Mesh|null=null;
  private dressingHideT=0;
  private osmanthusHoney=0; private osmanthusHoneyPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups51: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.52 mechanisms: soupPot/milling/billCounter/handGrinder/harvester/magneticStirrer/fireplace-hide/loquatPaste */
  private soupPotT=0; private soupPotCd=0; private soupPotPulse=0; private soupPotMesh:THREE.Mesh|null=null;
  private millingT=0; private millingCd=0; private millingPulse=0; private millingMesh:THREE.Mesh|null=null;
  private billCounterT=0; private billCounterCd=0; private billCounterPulse=0; private billCounterMesh:THREE.Mesh|null=null;
  private handGrinderT=0; private handGrinderCd=0; private handGrinderPulse=0; private handGrinderMesh:THREE.Mesh|null=null;
  private harvesterT=0; private harvesterCd=0; private harvesterPulse=0; private harvesterMesh:THREE.Mesh|null=null;
  private magneticStirrerT=0; private magneticStirrerCd=0; private magneticStirrerPulse=0; private magneticStirrerMesh:THREE.Mesh|null=null;
  private fireplaceHideT=0;
  private loquatPaste=0; private loquatPastePile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups52: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.53 mechanisms: steamBox/sprayGun/glueGun/handWaterwheel/weeder/sterilizer/cupboard-hide/apricotJam */
  private steamBoxT=0; private steamBoxCd=0; private steamBoxPulse=0; private steamBoxMesh:THREE.Mesh|null=null;
  private sprayGunT=0; private sprayGunCd=0; private sprayGunPulse=0; private sprayGunMesh:THREE.Mesh|null=null;
  private glueGunT=0; private glueGunCd=0; private glueGunPulse=0; private glueGunMesh:THREE.Mesh|null=null;
  private handWaterwheelT=0; private handWaterwheelCd=0; private handWaterwheelPulse=0; private handWaterwheelMesh:THREE.Mesh|null=null;
  private weederT=0; private weederCd=0; private weederPulse=0; private weederMesh:THREE.Mesh|null=null;
  private sterilizerT=0; private sterilizerCd=0; private sterilizerPulse=0; private sterilizerMesh:THREE.Mesh|null=null;
  private cupboardHideT=0;
  private apricotJam=0; private apricotJamPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups53: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.54 mechanisms: fryer/pullRivetGun/duplicator/handBellows/baler/heatingMantle/medicineCabinet-hide/peachJam */
  private fryerT=0; private fryerCd=0; private fryerPulse=0; private fryerMesh:THREE.Mesh|null=null;
  private pullRivetGunT=0; private pullRivetGunCd=0; private pullRivetGunPulse=0; private pullRivetGunMesh:THREE.Mesh|null=null;
  private duplicatorT=0; private duplicatorCd=0; private duplicatorPulse=0; private duplicatorMesh:THREE.Mesh|null=null;
  private handBellowsT=0; private handBellowsCd=0; private handBellowsPulse=0; private handBellowsMesh:THREE.Mesh|null=null;
  private balerT=0; private balerCd=0; private balerPulse=0; private balerMesh:THREE.Mesh|null=null;
  private heatingMantleT=0; private heatingMantleCd=0; private heatingMantlePulse=0; private heatingMantleMesh:THREE.Mesh|null=null;
  private medicineCabinetHideT=0;
  private peachJam=0; private peachJamPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups54: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.55 mechanisms: stewCup/anglePolisher/creasing55/handGin/hoe/ultrasonicBath/wallCabinet-hide/blueberryJam */
  private stewCupT=0; private stewCupCd=0; private stewCupPulse=0; private stewCupMesh:THREE.Mesh|null=null;
  private anglePolisherT=0; private anglePolisherCd=0; private anglePolisherPulse=0; private anglePolisherMesh:THREE.Mesh|null=null;
  private creasing55T=0; private creasing55Cd=0; private creasing55Pulse=0; private creasing55Mesh:THREE.Mesh|null=null;
  private handGinT=0; private handGinCd=0; private handGinPulse=0; private handGinMesh:THREE.Mesh|null=null;
  private hoeT=0; private hoeCd=0; private hoePulse=0; private hoeMesh:THREE.Mesh|null=null;
  private ultrasonicBathT=0; private ultrasonicBathCd=0; private ultrasonicBathPulse=0; private ultrasonicBathMesh:THREE.Mesh|null=null;
  private wallCabinetHideT=0;
  private blueberryJam=0; private blueberryJamPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups55: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.56 mechanisms: slowCooker/benchGrinder/bindingPunch/handPress/weedCutter/waterBathShaker/wardrobe56-hide/strawberryJam */
  private slowCookerT=0; private slowCookerCd=0; private slowCookerPulse=0; private slowCookerMesh:THREE.Mesh|null=null;
  private benchGrinderT=0; private benchGrinderCd=0; private benchGrinderPulse=0; private benchGrinderMesh:THREE.Mesh|null=null;
  private bindingPunchT=0; private bindingPunchCd=0; private bindingPunchPulse=0; private bindingPunchMesh:THREE.Mesh|null=null;
  private handPressT=0; private handPressCd=0; private handPressPulse=0; private handPressMesh:THREE.Mesh|null=null;
  private weedCutterT=0; private weedCutterCd=0; private weedCutterPulse=0; private weedCutterMesh:THREE.Mesh|null=null;
  private waterBathShakerT=0; private waterBathShakerCd=0; private waterBathShakerPulse=0; private waterBathShakerMesh:THREE.Mesh|null=null;
  private wardrobe56HideT=0;
  private strawberryJam=0; private strawberryJamPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups56: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.57 mechanisms: eggSteamer57/shotBlaster57/sheetCutter57/riceHuller57/ridgeFormer57/hotAirBox57/screenCabinet57-hide/cherryJam */
  private eggSteamer57T=0; private eggSteamer57Cd=0; private eggSteamer57Pulse=0; private eggSteamer57Mesh:THREE.Mesh|null=null;
  private shotBlaster57T=0; private shotBlaster57Cd=0; private shotBlaster57Pulse=0; private shotBlaster57Mesh:THREE.Mesh|null=null;
  private sheetCutter57T=0; private sheetCutter57Cd=0; private sheetCutter57Pulse=0; private sheetCutter57Mesh:THREE.Mesh|null=null;
  private riceHuller57T=0; private riceHuller57Cd=0; private riceHuller57Pulse=0; private riceHuller57Mesh:THREE.Mesh|null=null;
  private ridgeFormer57T=0; private ridgeFormer57Cd=0; private ridgeFormer57Pulse=0; private ridgeFormer57Mesh:THREE.Mesh|null=null;
  private hotAirBox57T=0; private hotAirBox57Cd=0; private hotAirBox57Pulse=0; private hotAirBox57Mesh:THREE.Mesh|null=null;
  private screenCabinet57HideT=0;
  private cherryJam=0; private cherryJamPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups57: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.58 mechanisms: yogurtMaker58/sandBlaster58/laminator58/handJuicer58/fertilizerSpreader58/lowTempBox58/shelf58-hide/grapeJam */
  private yogurtMaker58T=0; private yogurtMaker58Cd=0; private yogurtMaker58Pulse=0; private yogurtMaker58Mesh:THREE.Mesh|null=null;
  private sandBlaster58T=0; private sandBlaster58Cd=0; private sandBlaster58Pulse=0; private sandBlaster58Mesh:THREE.Mesh|null=null;
  private laminator58T=0; private laminator58Cd=0; private laminator58Pulse=0; private laminator58Mesh:THREE.Mesh|null=null;
  private handJuicer58T=0; private handJuicer58Cd=0; private handJuicer58Pulse=0; private handJuicer58Mesh:THREE.Mesh|null=null;
  private fertilizerSpreader58T=0; private fertilizerSpreader58Cd=0; private fertilizerSpreader58Pulse=0; private fertilizerSpreader58Mesh:THREE.Mesh|null=null;
  private lowTempBox58T=0; private lowTempBox58Cd=0; private lowTempBox58Pulse=0; private lowTempBox58Mesh:THREE.Mesh|null=null;
  private shelf58HideT=0;
  private grapeJam=0; private grapeJamPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups58: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  /** v0.59 mechanisms: milkWarmer59/riveter59/coder59/handChopper59/tiller59/dryTower59/tapestry59-hide/hawthornJam */
  private milkWarmer59T=0; private milkWarmer59Cd=0; private milkWarmer59Pulse=0; private milkWarmer59Mesh:THREE.Mesh|null=null;
  private riveter59T=0; private riveter59Cd=0; private riveter59Pulse=0; private riveter59Mesh:THREE.Mesh|null=null;
  private coder59T=0; private coder59Cd=0; private coder59Pulse=0; private coder59Mesh:THREE.Mesh|null=null;
  private handChopper59T=0; private handChopper59Cd=0; private handChopper59Pulse=0; private handChopper59Mesh:THREE.Mesh|null=null;
  private tiller59T=0; private tiller59Cd=0; private tiller59Pulse=0; private tiller59Mesh:THREE.Mesh|null=null;
  private dryTower59T=0; private dryTower59Cd=0; private dryTower59Pulse=0; private dryTower59Mesh:THREE.Mesh|null=null;
  private tapestry59HideT=0;
  private hawthornJam=0; private hawthornJamPile:{pos:THREE.Vector3;mesh:THREE.Mesh;t:number}|null=null;
  private pickups59: { kind:string; name:string; pos:THREE.Vector3; mesh:THREE.Object3D; taken:boolean }[]=[];
  private knockdownsToday = 0;
  private dropCd = 0;
  private searchChannel: { drawer: { pos: THREE.Vector3; loot: string; searched: boolean; mesh: THREE.Mesh }; t: number; total: number } | null = null;
  static readonly CAR_PARTS = ["gasoline", "spark-plug", "car-key"] as const;
  static readonly GRASS_PATCHES: [number, number, number][] = [[2.5, 64, 2.3], [17, 58, 2.1], [12, 69, 2.2]];
  /** v0.7 light sabotage + barricade */
  private sabotagedLights = new Map<number, number>();
  private barricade: { cell: { x: number; z: number }; mesh: THREE.Group; t: number } | null = null;
  /** v0.3 thrown stone */
  private throwCd = 0;
  private stone: { mesh: THREE.Mesh; vel: THREE.Vector3; active: boolean } | null = null;
  /** P5: wardrobe / under-bed hiding spots + the climb-out lerp */
  private hiding: Hiding;
  /** inventory + first-person viewmodels + hit resolution (P4) */
  readonly weapons: Weapons;
  private audio = new GameAudio();
  private fx: GameFX;
  /** P6: pooled world-space particles — muzzle flash, impacts, blood, smoke */
  readonly vfx: VFX;

  private clock = new THREE.Clock();
  private elapsed = 0;
  private raf = 0;

  private fear = 0;
  private fearSpike = 0;
  private glitch = 0;
  private beatPhase = 0;
  private deathT = 0;
  private startedAt = 0;

  private lightPool: THREE.PointLight[] = [];
  private fixtureMult: Float32Array;
  private fixtureBurst = new Map<number, number>();
  /** dead fixtures temporarily sputtering alive — index -> seconds left */
  private fixtureFlare = new Map<number, number>();
  private nextAmbientEvent = 18;
  /** v0.5 atmosphere: blackout seconds left, radio event timer, lightning */
  private blackoutT = 0;
  private nextRadioEvent = 55;
  private lightningT = 0;
  private lightningLight: THREE.AmbientLight | null = null;
  /** v0.5 subtitles + breath-hold */
  private subtitleText: string | null = null;
  private subtitleT = 0;
  private breath = 1;
  private gaspCd = 0;
  /** v0.5 settings from shell (persisted there) */
  private settings = { subtitles: true, vibration: true };
  private hudTimer = 0;
  /** v0.10 quality + fps + dynamic resolution */
  private quality: (typeof QUALITIES)[number] = QUALITIES[0];
  private dynPr = 1.5;
  private fpsEma = 60;
  private fpsShown = 60;
  private dynTimer = 0;
  private dust: THREE.Points | null = null;
  private beam: THREE.Mesh | null = null;
  private lastPrompt: string | null = null;
  /** crosshair hit-marker seconds left (P4) */
  private hitFlashT = 0;

  /** dev cheats — unlocked by typing "redrum" while playing */
  readonly cheats = { unlocked: false, god: false, noclip: false, fullbright: false, freeze: false };
  private cheatBuffer = "";
  /** one-time "sneak is C, not Ctrl" toast for muscle-memory players */
  private ctrlHintShown = false;
  private brightLight: THREE.AmbientLight | null = null;

  // pointer-lock bookkeeping (Chromium enforces a ~1.25s relock cooldown)
  private unlockAt = -10000;
  private pendingLock: ReturnType<typeof setTimeout> | null = null;
  /** true once a pointer lock has ever engaged — arms the in-game watchdog */
  private hasLockedOnce = false;
  private lockLossT = 0;
  /** ignore mousemove until this time — lock engagement fires garbage deltas */
  private lockGraceUntil = 0;
  /** primary input is touch (phone/tablet) — no pointer lock on these */
  readonly touchPrimary =
    typeof window !== "undefined" &&
    window.matchMedia?.("(pointer: coarse)").matches === true;

  // scratch vectors — the hot loop must not allocate (GC pauses = stutter)
  private vCamDir = new THREE.Vector3();
  private vA = new THREE.Vector3();
  private vB = new THREE.Vector3();
  private nearestLitSq = Infinity;

  private disposed = false;
  private detachInput: (() => void) | null = null;

  constructor(
    private container: HTMLElement,
    private canvas: HTMLCanvasElement,
    private callbacks: EngineCallbacks,
    private seed = (Date.now() ^ (Math.random() * 0xffffff)) >>> 0,
  ) {
    const width = container.clientWidth;
    const height = container.clientHeight;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    try {
      const q = localStorage.getItem("laowu-quality");
      this.quality = QUALITIES.find((x) => x.id === q) ?? QUALITIES[0];
    } catch { /* auto */ }
    this.dynPr = this.quality.pr;
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.dynPr));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;

    const fogColor = new THREE.Color(0x0e0b06);
    this.scene.background = fogColor;
    this.scene.fog = new THREE.FogExp2(fogColor, 0.036);

    // A dim, warm house at night: faint bounce light only — the tungsten
    // ceiling lamps (fixtures) and the flashlight do the real work.
    this.scene.add(new THREE.AmbientLight(0x352c1c, 0.55));
    this.scene.add(new THREE.HemisphereLight(0xffe2b0, 0x2e2820, 0.35));
    // v0.5 lightning flash light (intensity driven in loop)
    this.lightningLight = new THREE.AmbientLight(0xcfe0ff, 0);
    this.scene.add(this.lightningLight);
    // v0.10 cold moonlight wash (no shadow cost) — windows feel like night outside
    const moon = new THREE.DirectionalLight(0x8fb4e8, 0.35);
    moon.position.set(18, 30, -12);
    this.scene.add(moon);
    this.audio.onEvent = (text) => { if (this.settings.subtitles) this.showSubtitle(text); };
    this.audio.onLightning = () => { this.lightningT = 0.55; this.vibrate(35); };

    this.level = new Level(seed);
    this.level.build(this.scene);
    this.fixtureMult = new Float32Array(this.level.fixtures.length).fill(-1);

    try {
      const d = localStorage.getItem("laowu-difficulty");
      this.difficulty = DIFFICULTIES.find((x) => x.id === d) ?? DIFFICULTIES[1];
      const m = localStorage.getItem("laowu-mode");
      this.mode = MODES.find((x) => x.id === m) ?? MODES[0];
    } catch { /* default normal */ }
    if (this.mode.id === "nightmare") {
      // darker: thicker fog, lower exposure (own values)
      this.scene.fog = new THREE.FogExp2(0x070503, 0.052);
      this.renderer.toneMappingExposure = 0.92;
    }

    this.player = new Player(this.level, width / height);
    this.player.addTo(this.scene);
    this.player.onStep = (sprinting) => {
      this.audio.playerStep(sprinting);
      // v0.3 footstep noise: sprinting carries, walking is local, sneak silent
      if (!this.hiding.active) {
        this.activeEnemy?.hearNoise(this.player.pos, sprinting ? 15 : 6);
      }
    };

    // Warm the GLTF cache now — the ~20s grace before hunter wakes is
    // plenty of cover for the downloads, so no spawn ever hitches.
    // v0.3: she is procedural now — no enemy model to preload.
    for (const slug of ["handgun", "axe", "shovel", "ammo-box"]) preloadModel(slug);
    for (const slug of FURNITURE_SLUGS) preloadModel(slug);

    this.hiding = new Hiding(this.level);
    // v0.2: five own presets rotate in order across runs (local counter)
    let presetIndex = 0;
    try {
      if (this.mode.id === "daily") {
        const now = new Date();
        const dayNum = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
        presetIndex = ((dayNum % 5) + 5) % 5;
      } else {
        presetIndex = Number(localStorage.getItem("laowu-preset") ?? 0) || 0;
        localStorage.setItem("laowu-preset", String((presetIndex + 1) % 5));
      }
    } catch { /* private mode — preset 1 */ }
    this.items = new Items(this.level, seed, this.scene, this.hiding.spots, presetIndex);
    if (this.mode.id === "extra" || this.mode.id === "nightmare") {
      this.items.locksLeft = [...this.items.locksLeft, "electric"];
    }
    loadFurnitureModels(this.level);
    this.buildTrapsCreaksNotes();
    this.buildPortalsDrawers();
    this.buildHouseDressing();
    this.buildYard();
    this.buildItems06();
    this.buildSewer();
    this.buildMechanisms15();
    this.buildStaging16();
    this.build17();
    this.build18();
    this.build19();
    this.build20();
    this.build21();
    this.build22();
    this.build23();
    this.build24();
    this.build25();
    this.build26();
    this.build27();
    this.build28();
    this.build29();
    this.build30();
    this.build31();
    this.build32();
    this.build33();
    this.build34();
    this.build35();
    this.build36();
    this.build37();
    this.build38();
    this.build39();
    this.build40();
    this.build41();
    this.build42();
    this.build43();
    this.build44();
    this.build45();
    this.build46();
    this.build47();
    this.build48();
    this.build49();
    this.build50();
    this.build51();
    this.build52();
    this.build53();
    this.build54();
    this.build55();
    this.build56();
    this.build57();
    this.build58();
    this.build59();

    this.weapons = new Weapons(this.level, this.player);
    this.weapons.addTo(this.scene);
    // Loud actions wake the hunter; hits flash the crosshair; dry fire clicks.
    this.weapons.onNoise = (radius) =>
      this.activeEnemy?.hearNoise(this.player.pos, radius);
    this.weapons.onHitEnemy = () => {
      this.hitFlashT = 0.18;
      this.audio.meleeImpact();
    };
    this.weapons.onDryFire = () => this.audio.click();
    this.weapons.onWeaponKnock = (id) => { if (id === "crossbow") this.unlockAchievement("quiet-hunter"); };
    this.weapons.onSwing = () => this.audio.meleeSwing();

    // P6: hang world-space effects off the weapon events.
    this.vfx = new VFX(this.scene);
    this.weapons.onFire = (pos) => {
      this.player.camera.getWorldDirection(this.vCamDir);
      this.vfx.gunshot(pos, this.vCamDir);
      this.audio.gunshot();
    };
    this.weapons.onImpact = (point, hitEnemy) => {
      if (hitEnemy) {
        const melee =
          this.weapons.current !== null &&
          WEAPONS[this.weapons.current].kind === "melee";
        this.vfx.blood(point, melee ? 0.65 : 1);
        // not every hit paints the room — decals are the occasional souvenir
        if (Math.random() < (melee ? 0.3 : 0.55)) this.bloodDecalNear(point);
      } else {
        this.vfx.impact(point, this.surfaceNormalAt(point, this.vA));
      }
    };

    for (let i = 0; i < POOL_SIZE; i++) {
      const l = new THREE.PointLight(0xffd9a0, 0, 13, 1.8);
      this.lightPool.push(l);
      this.scene.add(l);
    }

    this.fx = new GameFX(this.renderer, this.scene, this.player.camera, width, height);
    this.buildDustAndBeam();
    this.applyQuality(this.quality.id, true);
    try { const d = JSON.parse(localStorage.getItem("laowu-display") ?? "{}");
      this.applyDisplaySettings({ fov: d.fov ?? 72, bob: d.bob ?? 1, brightness: d.brightness ?? 1, grain: d.grain ?? 1 }); } catch { /* defaults */ }

    this.attachInput();
    this.loop();
  }

  /* ----------------------------- lifecycle ----------------------------- */

  /** v0.10 dust motes in flashlight + fake volumetric beam cone */
  private buildDustAndBeam() {
    const N = 420;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 16;
      pos[i * 3 + 1] = Math.random() * 3;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 16;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffe9c4, size: 0.035, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
    const cone = new THREE.ConeGeometry(1.55, 7, 24, 1, true);
    cone.translate(0, -3.5, 0);
    cone.rotateX(-Math.PI / 2);
    this.beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({
      color: 0xffedb8, transparent: true, opacity: 0.055,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    }));
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 9;
    this.scene.add(this.beam);
  }

  /** v0.10 quality tier — live, no restart. Auto = balanced costs + dynamic resolution. */
  applyQuality(id: string, silent = false) {
    const q = QUALITIES.find((x) => x.id === id) ?? QUALITIES[0];
    this.quality = q;
    this.dynPr = q.pr;
    try { localStorage.setItem("laowu-quality", q.id); } catch { /* ignore */ }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.dynPr));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = q.id === "smooth" ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    const fl = this.player.flashlight;
    if (fl.shadow.mapSize.x !== q.shadow) {
      fl.shadow.mapSize.set(q.shadow, q.shadow);
      if (fl.shadow.map) { fl.shadow.map.dispose(); fl.shadow.map = null; }
    }
    this.player.camera.far = q.far;
    this.player.camera.updateProjectionMatrix();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const aniso = Math.min(q.aniso, maxAniso);
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of mats) {
        const mm = m as THREE.MeshStandardMaterial;
        for (const t of [mm.map, mm.normalMap, mm.roughnessMap]) {
          if (t && t.anisotropy !== aniso) { t.anisotropy = aniso; t.needsUpdate = true; }
        }
      }
    });
    this.fx?.setQuality(q.id);
    if (this.dust) this.dust.visible = q.id !== "smooth";
    if (this.beam) this.beam.visible = q.id === "pretty" || q.id === "balanced" || q.id === "auto";
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h, false);
    this.fx?.setSize(w, h, this.renderer.getPixelRatio());
    if (!silent) this.toast(`画质：${q.name}${q.id === "auto" ? "（按帧率自动调分辨率）" : ""}`);
    this.pushHud(true);
  }

  /** v0.60 display feel from shell: FOV / head-bob / brightness / film grain.
      Brightness multiplies the mode base exposure (nightmare stays darker). */
  applyDisplaySettings(s: { fov: number; bob: number; brightness: number; grain: number }) {
    this.player.baseFov = Math.min(90, Math.max(60, s.fov));
    this.player.bobScale = Math.min(1, Math.max(0, s.bob));
    const base = this.mode.id === "nightmare" ? 0.92 : 1.2;
    this.renderer.toneMappingExposure = base * Math.min(1.4, Math.max(0.7, s.brightness));
    this.fx?.setGrainScale(s.grain);
  }

  /** v0.5 sound settings from shell; safe any time */
  applyAudioSettings(s: {
    master: number; music: number; sfx: number;
    subtitles: boolean; vibration: boolean;
  }) {
    this.settings.subtitles = s.subtitles;
    this.settings.vibration = s.vibration;
    this.audio.setVolumes(s.master, s.music, s.sfx);
  }

  private showSubtitle(text: string) {
    this.subtitleText = text;
    this.subtitleT = 3.2;
    this.pushHud(true);
  }

  private vibrate(pattern: number | number[]) {
    if (!this.settings.vibration) return;
    try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
  }

  /** Menu BGM: browsers need a gesture before audio can start. */
  unlockAudio() {
    this.audio.init();
    void this.audio.resume();
  }
  start() {
    if (this.state !== "idle") return;
    this.audio.init();
    void this.audio.resume();
    this.setState("playing");
    this.startedAt = this.elapsed;
    this.recordRunStart();
    this.toast(this.mode.id === "practice"
      ? `练习模式——她不在家，熟悉预设 ${this.items.presetIndex + 1}/5 的路线（陷阱还在）`
      : this.mode.id === "timed"
        ? `计时模式——12 分钟内逃出去，预设 ${this.items.presetIndex + 1}/5`
        : this.mode.id === "daily"
          ? `每日挑战——今天固定预设 ${this.items.presetIndex + 1}/5`
          : `第 1 天——${this.mode.name}模式，预设 ${this.items.presetIndex + 1}/5，找工具开大门锁`);
    if (this.touchPrimary) this.enterTouchFullscreen();
    else this.lockPointer();
    this.pushHud(true);
  }

  resume() {
    if (this.state !== "paused") return;
    if (this.touchPrimary) {
      // No pointer lock on touch devices — resume directly (and re-grab
      // fullscreen, the back gesture / Esc may have dropped it).
      this.enterTouchFullscreen();
      void this.audio.resume();
      this.setState("playing");
      return;
    }
    // The state flips to "playing" once the pointer lock actually engages
    // (see onLockChange) — flipping early would fight the relock cooldown.
    this.lockPointer();
  }

  /**
   * Phones only: browser chrome eats ~25% of a small landscape screen, so
   * go fullscreen on the start/resume tap (a user gesture, as required).
   * Desktop deliberately stays in-tab. iPhone Safari has no Fullscreen API
   * at all — there the manifest's display:fullscreen (add to home screen)
   * is the only route, so a rejection here is silently ignored.
   */
  private enterTouchFullscreen() {
    if (document.fullscreenElement) return;
    try {
      const p = document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
      void p
        ?.then(() => {
          // Pin landscape while fullscreen (Android; needs fullscreen first).
          const o = screen.orientation as ScreenOrientation & {
            lock?: (o: string) => Promise<void>;
          };
          return o.lock?.("landscape");
        })
        .catch(() => {});
    } catch {
      // older WebKit throws synchronously — nothing to do
    }
  }

  /** External pause (pause button on touch UI / rotate-to-portrait). */
  pause() {
    if (this.state !== "playing") return;
    this.player.clearKeys();
    this.player.touchMove.x = 0;
    this.player.touchMove.z = 0;
    void this.audio.suspend();
    this.setState("paused");
  }

  private setState(s: GameState) {
    if (this.state === s) return;
    this.state = s;
    this.callbacks.onState(s);
  }

  /**
   * Cooldown-aware pointer lock. Chromium rejects requestPointerLock for
   * ~1.25s after an unlock; firing into that window silently fails and the
   * game feels like "the mouse stopped working". Queue the request instead.
   */
  private lockPointer() {
    if (this.pendingLock !== null) {
      clearTimeout(this.pendingLock);
      this.pendingLock = null;
    }
    const wait = 1350 - (performance.now() - this.unlockAt);
    if (wait > 0) {
      this.pendingLock = setTimeout(() => {
        this.pendingLock = null;
        if (!this.disposed && document.pointerLockElement !== this.canvas) {
          this.doLock();
        }
      }, wait);
    } else {
      this.doLock();
    }
  }

  private doLock() {
    const el = this.canvas as HTMLCanvasElement & {
      requestPointerLock(options?: { unadjustedMovement?: boolean }): Promise<void> | void;
    };
    try {
      const res = el.requestPointerLock({ unadjustedMovement: true });
      if (res && typeof (res as Promise<void>).catch === "function") {
        (res as Promise<void>).catch(() => el.requestPointerLock());
      }
    } catch {
      el.requestPointerLock();
    }
  }

  private attachInput() {
    const onMouseMove = (e: MouseEvent) => {
      if (this.state === "playing" && document.pointerLockElement === this.canvas) {
        // Chromium fires bogus movement deltas right as the lock engages
        // (cursor recenter leaks in) — would snap the view across the room.
        if (performance.now() < this.lockGraceUntil) return;
        this.player.onMouseDelta(e.movementX, e.movementY);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (this.state !== "playing") return;
      // Keep game keys away from the browser (Ctrl+S dialog, space scroll…).
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      // OS key repeat fires keydown over and over while a key is held —
      // without this, every toggle (sneak, torch) strobes on/off. Movement
      // is held-key-set based, so repeats carry no information at all.
      if (e.repeat) return;
      // Old habit guard: Ctrl is NOT sneak. A held Ctrl makes W close the
      // tab (Ctrl+W is browser-reserved, unblockable outside fullscreen).
      if (e.code === "ControlLeft" || e.code === "ControlRight") {
        if (!this.ctrlHintShown) {
          this.ctrlHintShown = true;
          this.toast("SNEAK IS ON [C] — DON'T HOLD CTRL, CTRL+W CLOSES THE TAB");
        }
        return;
      }
      // Hidden: E or any movement key starts the climb out; everything else
      // (torch, sneak, weapon slots, fire) is dead until you're out.
      if (this.hiding.active) {
        if (e.code === "KeyE") this.tryInteract();
        else if (MOVE_KEYS.has(e.code)) this.beginExitHiding();
        this.handleCheatKeys(e);
        return;
      }
      this.player.keyDown(e.code);
      if (this.safePadOpen) {
        if (/^Digit[0-9]$/.test(e.code)) this.safeDigit(e.code.slice(-1));
        if (e.code === "Escape" || e.code === "KeyE") { this.safePadOpen = false; this.pushHud(true); }
        return;
      }
      if (e.code === "KeyE") this.tryInteract();
      if (e.code === "KeyG") this.throwStone();
      if (e.code === "KeyQ") this.placeClock();
      if (e.code === "KeyH") this.useBandage();
      if (e.code === "KeyR") this.useSpray();
      if (e.code === "KeyT") this.placeFreeze();
      if (e.code === "KeyV") this.eatCan();
      if (e.code === "KeyX") this.dropHeldTool();
      if (e.code === "KeyY") this.placeDoll();
      if (e.code === "KeyU") this.toggleLamp();
      if (e.code === "KeyB") this.useAdrenaline();
      if (e.code === "KeyF") this.audio.click();
      if (e.code === "Digit1" || e.code === "Digit2" || e.code === "Digit3" || e.code === "Digit4" || e.code === "Digit5") {
        if (this.weapons.selectSlot(Number(e.code.slice(-1)) - 1)) this.pushHud(true);
      }
      this.handleCheatKeys(e);
    };
    const onMouseDown = (e: MouseEvent) => {
      // Attack only while the pointer is captured — an unlocked click is the
      // player's "give me back the mouse" gesture (see onCanvasClick), not a
      // shot, so the two never fight. No firing from inside a wardrobe.
      if (e.button === 0 && this.state === "playing" && !this.hiding.active &&
          document.pointerLockElement === this.canvas) {
        this.weapons.tryAttack(this.enemies);
      }
    };
    const onCanvasClick = () => {
      // Safety net: relock if the browser dropped the lock without pausing us.
      if (this.state === "playing" && !this.touchPrimary &&
          document.pointerLockElement !== this.canvas) {
        this.lockPointer();
      }
    };
    const onBlur = () => {
      // Focus stolen (alt-tab, OS popup, click outside a windowed game) —
      // pause so keys don't stick and the run isn't lost blind.
      if (this.state === "playing" && !this.touchPrimary) this.pause();
    };
    const onKeyUp = (e: KeyboardEvent) => this.player.keyUp(e.code);
    const onLockChange = () => {
      if (document.pointerLockElement === this.canvas) {
        this.hasLockedOnce = true;
        this.lockGraceUntil = performance.now() + 200;
        // Lock (re)acquired — if we were waiting in the pause menu, resume.
        if (this.state === "paused") {
          void this.audio.resume();
          this.setState("playing");
        }
      } else {
        this.unlockAt = performance.now();
        if (this.state === "playing") {
          this.player.clearKeys();
          void this.audio.suspend();
          this.setState("paused");
        }
      }
    };
    const onResize = () => {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      this.player.camera.aspect = w / h;
      this.player.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      this.fx.setSize(w, h, this.renderer.getPixelRatio());
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("pointerlockchange", onLockChange);
    window.addEventListener("resize", onResize);
    window.addEventListener("blur", onBlur);
    this.canvas.addEventListener("click", onCanvasClick);

    this.detachInput = () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("pointerlockchange", onLockChange);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("blur", onBlur);
      this.canvas.removeEventListener("click", onCanvasClick);
    };
  }

  /* --------------------------- touch controls --------------------------- */
  // Driven by the React touch overlay (joystick / look pad / buttons).

  setTouchMove(x: number, z: number) {
    // pushing the stick while hidden = climb out
    if (this.hiding.active && Math.hypot(x, z) > 0.5) {
      this.beginExitHiding();
      return;
    }
    this.player.touchMove.x = x;
    this.player.touchMove.z = z;
  }

  touchLook(dx: number, dy: number) {
    if (this.state === "playing") this.player.onMouseDelta(dx, dy);
  }

  touchInteract() {
    if (this.state === "playing") this.tryInteract();
  }

  touchTorch() {
    if (this.state !== "playing" || this.hiding.active) return;
    this.player.toggleFlashlight();
    this.audio.click();
  }

  setSneak(on: boolean) {
    this.player.sneaking = on;
  }

  touchAttack() {
    if (this.state === "playing" && !this.hiding.active) this.weapons.tryAttack(this.enemies);
  }

  touchThrow() {
    if (this.state === "playing" && !this.hiding.active) this.throwStone();
  }

  touchClock() { if (this.state === "playing" && !this.hiding.active) this.placeClock(); }
  touchBandage() { if (this.state === "playing") this.useBandage(); }
  touchSpray() { if (this.state === "playing" && !this.hiding.active) this.useSpray(); }
  touchFreeze() { if (this.state === "playing" && !this.hiding.active) this.placeFreeze(); }
  touchFood() { if (this.state === "playing" && !this.hiding.active) this.eatCan(); }
  touchDrop() { if (this.state === "playing" && !this.hiding.active) this.dropHeldTool(); }
  touchDoll() { if (this.state === "playing" && !this.hiding.active) this.placeDoll(); }
  touchLamp() { if (this.state === "playing" && !this.hiding.active) this.toggleLamp(); }
  touchAdrenaline() { if (this.state === "playing" && !this.hiding.active) this.useAdrenaline(); }
  private eatCan() {
    if (this.cans <= 0) { this.toast("没有罐头——厨房和储藏室找找"); return; }
    this.cans--; this.player.stamina = 1; this.foodBoostT = 20;
    this.audio.pickup(); this.toast("吃了罐头——体力回满，20 秒脚步更轻快（腿伤还得绷带）"); this.pushHud(true);
  }
  private useSpray() {
    if (this.sprays <= 0) { this.toast("没有防狼喷雾——屋里找找"); return; }
    this.sprays--;
    const e = this.activeEnemy;
    const dir = this.player.camera.getWorldDirection(this.vCamDir);
    let hit = false;
    if (e && e.state !== "dormant" && !e.downed) {
      const to = e.pos.clone().sub(this.player.pos); const d = to.length();
      if (d < 3.5 && to.normalize().dot(dir) > 0.55) { e.stun(6); hit = true; }
    }
    this.audio.click();
    this.toast(hit ? "喷中了！她捂着眼睛——快跑，6 秒！" : "喷空了——要贴近她正对着喷");
    if (hit) this.activeEnemy?.raiseAnger(1);
    this.pushHud(true);
  }
  private placeFreeze() {
    if (this.freezeTraps <= 0) { this.toast("没有冰冻陷阱——屋里找找"); return; }
    this.freezeTraps--;
    const g = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 20),
      new THREE.MeshStandardMaterial({ color: 0x7fd4ff, emissive: 0x2266aa, emissiveIntensity: 0.7, roughness: 0.3 }));
    g.add(disc);
    g.position.set(this.player.pos.x, this.player.pos.y + 0.04, this.player.pos.z);
    this.scene.add(g);
    this.placedFreeze.push({ pos: g.position.clone(), mesh: g });
    this.toast("冰冻陷阱放下了——引她踩上来");
    this.pushHud(true);
  }
  private updateFreeze() {
    for (let i = this.placedFreeze.length - 1; i >= 0; i--) {
      const f = this.placedFreeze[i];
      const e = this.activeEnemy;
      if (e && e.state !== "dormant" && !e.downed && Math.hypot(e.pos.x - f.pos.x, e.pos.z - f.pos.z) < 0.8) {
        e.knockDown(35); this.scene.remove(f.mesh); this.placedFreeze.splice(i, 1);
        this.toast("她踩中冰冻陷阱——冻倒了，约 35 秒！"); this.audio.stinger(0.5); this.pushHud(true);
      }
    }
  }
  safeDigit(d: string) {
    if (!this.safePadOpen) return;
    this.safeEntry = (this.safeEntry + d).slice(0, 3);
    this.audio.click();
    if (this.safeEntry.length === 3) {
      if (this.safeEntry === this.safeCode) {
        this.safeOpened = true; this.safePadOpen = false;
        this.player.battery = 1; this.weapons.addAmmo(6);
        this.collectItem("safe-gem", "保险箱里的绿宝石");
        this.toast("保险箱开了！绿宝石+电池+子弹");
        this.audio.pickup();
      } else {
        this.safeEntry = "";
        this.toast("密码不对——按键声引她注意了");
        this.audio.buzz();
        this.activeEnemy?.hearNoise(this.player.pos.clone(), 16);
      }
    }
    this.pushHud(true);
  }
  safeClose() { this.safePadOpen = false; this.pushHud(true); }
  touchCycleWeapon() {
    if (this.state === "playing" && this.weapons.cycle()) this.pushHud(true);
  }

  /* ---------------------------- progression ---------------------------- */
  // One hunter at a time: hunter -> hunter2 -> devil. A kill buys a few
  // seconds of quiet, then something worse walks in. Killing the devil
  // breaks the house's hold on the front door.

  /** How long after wake-up she starts moving. */
  private static readonly FIRST_SPAWN_DELAY = 15;

  private spawnTier(tier: number) {
    if (this.spawning || tier >= ENEMIES.length) return;
    const cfg = ENEMIES[tier];
    const e = new Enemy(this.level, this.seed + tier * 7919, cfg);
    this.applyDayEscalation(e); // v0.16: difficulty/mode base + capped per-day escalation
    e.cheatSpeedMult = this.cheatCfg.enemySpeed;
    e.deaf = this.cheatCfg.deaf;
    e.blind = this.cheatCfg.blind;
    e.setEsp(this.cheatCfg.espOutline, this.cheatCfg.espFill);
    e.addTo(this.scene);
    e.hidingSpots = this.hiding.spots;
    e.onScreech = () => this.onScreech();
    e.onStep = () => this.onEnemyStep(e);
    e.onKill = () => this.beginDeath(e);
    e.onDeath = () => this.onEnemyDeath(e);
    e.onDown = () => {
      this.knockdowns++;
      // v0.16 knockdown diminishing returns within a day (weapons are temporary)
      const kdFactor = Math.max(0.45, 1 - 0.18 * this.knockdownsToday);
      if (this.knockdownsToday > 0) e.downedT = Math.max(12, e.downedT * kdFactor);
      const kdNote = this.knockdownsToday > 0 ? `（今天倒过 ${this.knockdownsToday} 次，她爬起更快）` : "";
      this.knockdownsToday++;
      this.onScreech();
      this.toast(`她倒下了——约 ${Math.round(e.downedT)} 秒后爬起来，趁现在搜！${kdNote}`);
      this.pushHud(true);
    };
    e.onRise = () => {
      this.toast("她爬起来了……");
      this.audio.stinger(0.5);
      this.pushHud(true);
    };
    e.onCheckSpot = () => this.onEnemyCheckSpot(e);
    e.onLearnHide = () => { this.toast("她记住了这个藏身处——换个地方躲"); if (this.settings.subtitles) this.showSubtitle("她记住了这个藏身处"); };
    e.onFakeLeave = (phase) => {
      if (phase === "leave") { this.toast("脚步声远去了……真的走了吗？"); if (this.settings.subtitles) this.showSubtitle("脚步声渐渐远去"); }
      if (phase === "return") { this.toast("脚步声又回来了——她在诈你！"); this.audio.stinger(0.45); if (this.settings.subtitles) this.showSubtitle("脚步声折返——她没走远"); }
    };
    e.onAnger = (stage) => { this.toast(["", "她警觉起来了", "她生气了——更快更执着", "她暴怒了——别被她看见"][stage] ?? ""); this.pushHud(true); };
    e.onSabotageLight = (pos) => this.sabotageLight(pos);
    e.onBarricade = (pos) => this.placeBarricade(pos);
    e.onStairs = () => { this.toast("楼梯有脚步声——她换层了"); if (this.settings.subtitles) this.showSubtitle("楼梯有脚步声——她换层了"); this.audio.creak("wardrobe"); };
    e.onTeleport = (from, to) => {
      this.vfx.teleportPuff(from, false);
      this.vfx.teleportPuff(to, false);
    };
    e.activate(this.level.entitySpawnCell);
    this.vfx.teleportPuff(e.pos, false);
    this.enemies.push(e);
    this.activeEnemy = e;
    this.audio.stinger(0.55);
    this.toast("屋里有动静了——她醒了");
    this.pushHud(true);
  }

  /** v0.7: she kills the nearest lit fixture for ~45s */
  private sabotageLight(pos: THREE.Vector3) {
    let best: (typeof this.level.fixtures)[number] | null = null; let bd = 64;
    for (const f of this.level.fixtures) {
      if (f.state === "off" || this.sabotagedLights.has(f.index)) continue;
      const d = f.pos.distanceToSquared(pos);
      if (d < bd) { bd = d; best = f; }
    }
    if (!best) return;
    this.sabotagedLights.set(best.index, 45);
    this.audio.zap();
    if (best.pos.distanceTo(this.player.pos) < 18) {
      this.toast("咔哒——她把灯关了");
      if (this.settings.subtitles) this.showSubtitle("咔哒——附近的灯被关了");
    }
  }
  /** v0.7: crate shoved into a doorway cell near the hunt (one cell, timed) */
  private placeBarricade(near: THREE.Vector3) {
    if (this.barricade) return;
    const c = this.level.cellOf(near.x, near.z);
    // find a doorway-ish cell: open cell with walls on two opposite sides, near hunt, not on player/enemy
    for (let r = 2; r < 9; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const x = c.x + dx, z = c.z + dz;
        if (this.level.isBlocked(x, z)) continue;
        const pc = this.level.cellOf(this.player.pos.x, this.player.pos.z);
        if (Math.abs(x - pc.x) + Math.abs(z - pc.z) < 3) continue;
        const v = this.level.hasWallV(x, z) && this.level.hasWallV(x + 1, z);
        const h = this.level.hasWallH(x, z) && this.level.hasWallH(x, z + 1);
        if (!v && !h) continue;
        // must still leave a route: neighbours reachable around it (open cells exist both sides)
        this.level.setBarricade(x, z, true);
        const g = new THREE.Group();
        const wood = new THREE.MeshStandardMaterial({ color: 0x7a5c38, roughness: 0.9 });
        const dark = new THREE.MeshStandardMaterial({ color: 0x543e24, roughness: 0.95 });
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.84, 0.84), wood);
        box.position.y = 0.42; box.castShadow = true; g.add(box);
        for (const ry of [0.15, 0.7]) {
          const band = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.1, 0.88), dark);
          band.position.y = ry; g.add(band);
        }
        g.position.set(this.level.worldX(x), 0, this.level.worldZ(z));
        g.rotation.y = 0.3;
        this.scene.add(g);
        this.barricade = { cell: { x, z }, mesh: g, t: 75 };
        this.audio.creak("wardrobe");
        this.toast("她把木箱推过来堵路了——绕过去");
        if (this.settings.subtitles) this.showSubtitle("木箱拖动声——有路被堵了");
        return;
      }
    }
  }
  private updateBarricadeLights(dt: number) {
    for (const [idx, t] of [...this.sabotagedLights]) {
      if (t - dt <= 0) this.sabotagedLights.delete(idx);
      else this.sabotagedLights.set(idx, t - dt);
    }
    if (this.barricade) {
      this.barricade.t -= dt;
      if (this.barricade.t <= 0) {
        this.level.setBarricade(this.barricade.cell.x, this.barricade.cell.z, false);
        this.scene.remove(this.barricade.mesh);
        this.barricade = null;
        this.toast("堵路的木箱被挪开了");
      }
    }
  }

  private onEnemyDeath(e: Enemy) {
    // v0.2: she cannot die — knockdown handles it; kept for safety.
    void e;
    this.pushHud(true);
  }

  /** v0.2: caught before day 5 = wake up next day, progress kept. */
  private nextDay() {
    this.catches++;
    this.day++;
    this.clearHiding();
    this.player.pos.copy(this.level.spawn);
    this.player.vel.set(0, 0, 0);
    this.player.yaw = Math.PI * 0.25;
    this.player.clearKeys();
    this.weapons.setVisible(true);
    this.killer = null;
    this.deathT = 0;
    this.knockdownsToday = 0;
    this.searchChannel = null;
    if (this.activeEnemy) {
      this.activeEnemy.resetForDay(this.level.entitySpawnCell);
      this.applyDayEscalation(this.activeEnemy);
    }
    this.wakeDelayT = Engine.FIRST_SPAWN_DELAY;
    for (const t of this.traps) { t.armed = true; t.group.visible = true; }
    for (const v of this.vases) { v.fallen = false; v.mesh.rotation.z = 0; v.mesh.position.y = 0; }
    this.signalT = -1;
    this.gramBroken=false; this.gramT=0; this.gasUsed=false; this.gasT=0; this.wellT=-1;
    this.washerBroken=false; this.washerT=0; this.clockT=-1; this.freezerT=0; this.smokeT=0; this.recorderT=-1; this.showerT=0; this.candleT=0; this.pigeonUsed=false; this.pigeonT=-1; this.sheetT=0; this.mouseT=-1; this.microT=-1; this.coatT=0; this.swingT=0; this.lampSwayT=0;
    this.kettleT=-1; this.sewingT=0; this.boxT=0; this.tapT=0; this.genT=0; this.mannequinCd=0; if(this.mannequinMesh)this.mannequinMesh.rotation.z=0;
    this.typeT=0; this.stairHideT=0; this.drillT=0; this.musicT=-1; this.cookerT=-1; this.windT=0; this.bathT=0;
    this.sawT=0; this.chainT=0; this.dryerT=0; this.cradleSwingT=0; this.cartRollT=0; if(this.cartMesh)this.cartMesh.position.set(hxToWorld(92.5),0.55,hzToWorld(60.5));
    this.vacuumT=0; this.riceT=-1; this.sprinklerT=0; this.tableHideT=0; this.digUsed=false;
    this.hoodT=0; this.sawBenchT=0; this.gateT=0; this.fenceT=0; this.freezerHumT=0; this.canopyT=0;
    this.blenderT=0; this.compressorT=0; this.projectorT=0; this.rockingT=0; this.mowerT=0; this.metronomeT=0; this.plantHideT=0;
    this.dishwasherT=0; this.welderT=0; this.shredderT=0; this.ceilingFanT=0; this.grillT=0; this.secretFanT=0; this.shelfHideT=0;
    this.juicerT=0; this.angleGrinderT=0; this.printerT=0; this.exhaustT=0; this.fountainT=0; this.dehumidT=0; this.screenHideT=0;
    this.coffeeT=0; this.impactDrillT=0; this.faxT=0; this.heaterT=0; this.washerGunT=0; this.purifierT=0; this.clockHideT=0;
    this.noodleT=0; this.electricSawT=0; this.scannerT=0; this.humidifierT=0; this.leafBlowerT=0; this.clothesDryerT=0; this.wardrobeTopHideT=0;
    this.soyMilkT=0; this.nailGunT=0; this.telegraphT=0; this.recordPlayerT=0; this.hedgeTrimmerT=0; this.incubatorT=0; this.curtainHideT=0;
    this.player.trappedT = 0;
    this.player.battery = Math.max(this.player.battery, 0.5);
    this.setState("playing");
    this.toast(`第 ${this.day} 天——你又醒来了，锁、暂存箱和物品都还在。她比昨天更快、听得更远了`);
    this.pushHud(true);
  }


  /* ---------------- v0.3 traps / creaks / notes / stone ---------------- */

  private buildTrapsCreaksNotes() {
    // Bear traps near doorways (house-local coords, own placement).
    const trapSpots: [number, number][] = [
      [21, 20], [10, 17], [44, 20], [36, 31], [15, 26], [53, 13], [10, 60], [18, 64], [24, 61],
    ];
    const steel = new THREE.MeshStandardMaterial({ color: 0x555a60, roughness: 0.45, metalness: 0.8 });
    const rust = new THREE.MeshStandardMaterial({ color: 0x6e4a30, roughness: 0.8, metalness: 0.4 });
    for (const [hx, hz] of trapSpots) {
      const group = new THREE.Group();
      const pos = new THREE.Vector3(hxToWorld(hx), 0, hzToWorld(hz));
      group.position.copy(pos);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.05, 14), rust);
      plate.position.y = 0.03;
      group.add(plate);
      for (const side of [-1, 1]) {
        const jaw = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.028, 8, 18, Math.PI), steel);
        jaw.rotation.set(0, 0, side > 0 ? 0 : Math.PI);
        jaw.rotation.x = side * 0.5;
        jaw.position.y = 0.06;
        group.add(jaw);
        for (let i = 0; i < 7; i++) {
          const a = (i / 6) * Math.PI;
          const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.09, 6), steel);
          tooth.position.set(Math.cos(a) * 0.3, 0.1 + Math.sin(a) * 0.12, side * 0.05);
          group.add(tooth);
        }
      }
      const pedal = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 12), steel);
      pedal.position.y = 0.07;
      group.add(pedal);
      group.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
      this.scene.add(group);
      this.traps.push({ pos, armed: true, group });
    }

    // Creaky floorboards (visual: darker plank patch).
    const creakSpots: [number, number][] = [
      [26, 20], [20, 33], [44, 26], [32, 15], [6, 33], [54, 27], [20, 12], [36, 25],
    ];
    const plankMat = new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.95 });
    for (const [hx, hz] of creakSpots) {
      const pos = new THREE.Vector3(hxToWorld(hx), 0, hzToWorld(hz));
      const patch = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.02, 1.1), plankMat);
      patch.position.set(pos.x, 0.012, pos.z);
      patch.receiveShadow = true;
      this.scene.add(patch);
      this.creaks.push({ pos, cd: 0 });
    }

    // Story notes — own text fragments.
    const noteDefs: { x: number; y: number; z: number; text: string }[] = [
      { x: 45.5, y: 0.7, z: 27, text: "纸条：「醒了就别喊。她听得见，也数得清天数。」" },
      { x: 32, y: 0.85, z: 3.6, text: "纸条：「大门三道锁，工具散在屋里。别想一次拿完。」" },
      { x: 20, y: 0.85, z: 13.9, text: "纸条：「她踩自己的夹子也会倒。门关上，她要推一会儿。」" },
      { x: 56, y: 0.9, z: 6.9, text: "纸条：「缝纫机停了以后，她就开始哼歌。哼歌时她不在找你。」" },
      { x: 4, y: 1.0, z: 16.9, text: "纸条：「地下车库的车缺汽油、火花塞和车钥匙。装一件响一声，发动更响。」" },
      { x: 54.5, y: 0.95, z: 23.2, text: "纸条：「婴儿房没有婴儿。摇椅自己动的时候，躲好。」" },
    ];
    const paperMat = new THREE.MeshStandardMaterial({
      color: 0xe8e0c8, roughness: 0.9, emissive: new THREE.Color(0x554a30), emissiveIntensity: 0.35,
      side: THREE.DoubleSide,
    });
    for (const n of noteDefs) {
      const pos = new THREE.Vector3(hxToWorld(n.x), n.y, hzToWorld(n.z));
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.4), paperMat);
      mesh.position.copy(pos);
      mesh.rotation.set(-0.5, Math.random() * Math.PI, 0);
      this.scene.add(mesh);
      this.notes.push({ pos, text: n.text, read: false, mesh });
    }
  }

  private noteInReach(camDir: THREE.Vector3) {
    for (const n of this.notes) {
      const to = this.vA.subVectors(n.pos, this.player.camera.position);
      const d = to.length();
      if (d < 2.1 && to.normalize().dot(camDir) > 0.8) return n;
    }
    return null;
  }

  /** Throw a stone: lands ahead, noise pulls her to look. Cooldown 8s. */
  private throwStone() {
    if (this.throwCd > 0 || this.hiding.active) return;
    this.throwCd = 8;
    if (!this.stone) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x777777, roughness: 0.9 }),
      );
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.stone = { mesh, vel: new THREE.Vector3(), active: false };
    }
    const dir = this.player.camera.getWorldDirection(this.vCamDir);
    this.stone.mesh.position.copy(this.player.camera.position).addScaledVector(dir, 0.4);
    this.stone.vel.copy(dir).multiplyScalar(11);
    this.stone.vel.y += 2.2;
    this.stone.active = true;
    this.stone.mesh.visible = true;
    this.toast("石子扔出去了");
  }

  private updateTrapsCreaksStone(dt: number) {
    this.throwCd = Math.max(0, this.throwCd - dt);
    this.update06(dt); this.updateFreeze();
    // stone flight + landing noise
    if (this.stone?.active) {
      const st = this.stone;
      st.vel.y -= 14 * dt;
      st.mesh.position.addScaledVector(st.vel, dt);
      const p = st.mesh.position;
      if (p.y <= 0.06 || this.level.solidAtWorld(p.x, p.z)) {
        p.y = Math.max(0.06, p.y);
        st.active = false;
        this.audio.click();
        this.activeEnemy?.hearNoise(p.clone(), 20);
      }
    }
    const pp = this.player.pos;
    // traps vs player (sneaking avoids) and vs her (long knockdown)
    for (const t of this.traps) {
      if (!t.armed) continue;
      if (!this.hiding.active && !this.player.sneaking && this.player.trappedT <= 0 &&
          Math.hypot(pp.x - t.pos.x, pp.z - t.pos.z) < 0.45) {
        t.armed = false;
        t.group.visible = false;
        this.player.trappedT = 3;
        this.player.injured = true; // v0.6 limp until bandaged
        this.player.shake = 1;
        this.vibrate(140);
        this.audio.stinger(0.7);
        this.activeEnemy?.hearNoise(pp.clone(), 32);
        this.toast("捕兽夹！腿受伤了（移速降）——找绷带按 H 治疗");
        this.pushHud(true);
        continue;
      }
      const e = this.activeEnemy;
      if (e && !e.downed && e.state !== "dormant" &&
          Math.hypot(e.pos.x - t.pos.x, e.pos.z - t.pos.z) < 0.45) {
        t.armed = false;
        t.group.visible = false;
        this.toast("她踩中自己的捕兽夹了！"); e.raiseAnger(1);
        e.knockDown(this.difficulty.downedSeconds + 20);
      }
    }
    // creaky floors
    for (const c of this.creaks) {
      c.cd = Math.max(0, c.cd - dt);
      if (c.cd <= 0 && !this.hiding.active && !this.player.sneaking &&
          this.player.speed > 0.6 &&
          Math.hypot(pp.x - c.pos.x, pp.z - c.pos.z) < 0.6) {
        c.cd = 4;
        this.audio.creak("wardrobe");
        this.activeEnemy?.hearNoise(pp.clone(), 17);
        if (!this.creakHintShown) {
          this.creakHintShown = true;
          this.toast("地板吱呀响——她听见了，潜行能避开");
        }
      }
    }
  }

  /** She pushes closed doors open (takes ~1.2s, audible) instead of routing around forever. */
  private updateEnemyDoors(dt: number) {
    const e = this.activeEnemy;
    if (!e || e.downed || e.state === "dormant" || e.state === "roam") return;
    for (const d of this.level.doors) {
      if (d.open) continue;
      const dist = Math.hypot(e.pos.x - d.pos.x, e.pos.z - d.pos.z);
      if (dist < 1.35) {
        if (d.pushT <= 0) {
          d.pushT = 1.2;
          this.audio.creak("wardrobe");
          this.toast("她在推门——");
        }
        d.pushT -= dt;
        if (d.pushT <= 0) {
          this.level.setDoorOpen(d, true);
          this.audio.doorOpen();
        }
      } else if (d.pushT > 0) {
        d.pushT = 0;
      }
    }
  }


  /* ---------------- v0.3 cheat menu (own game, hidden entry) ---------------- */
  readonly cheatCfg = {
    playerSpeed: 1, enemySpeed: 1, invincible: false,
    deaf: false, blind: false, frozen: false, noclip: false, fly: false,
    espOutline: false, espFill: false, espLine: false,
  };
  cheatApply() {
    const c = this.cheatCfg;
    this.player.speedMult = c.playerSpeed;
    this.player.noclip = c.noclip;
    this.player.fly = c.fly;
    this.cheats.god = c.invincible;
    this.cheats.freeze = c.frozen;
    if (this.activeEnemy) {
      this.activeEnemy.cheatSpeedMult = c.enemySpeed;
      this.activeEnemy.deaf = c.deaf;
      this.activeEnemy.blind = c.blind;
      this.activeEnemy.setEsp(c.espOutline, c.espFill);
    }
    this.pushHud(true);
  }
  cheatUnlockAll() {
    this.items.locksLeft = [];
    this.items.exitUnlocked = true;
    this.exitUnlocked = true;
    this.toast("作弊：大门三道锁全开");
    this.pushHud(true);
  }
  cheatGiveAll() {
    for (const t of ["brass-key", "bolt-cutters", "crowbar", ...Engine.CAR_PARTS]) this.tools.add(t);
    for (const id of WEAPON_SLOTS) this.weapons.give(id);
    this.weapons.addAmmo(99); this.weapons.addPool("darts", 9); this.weapons.addPool("shells", 9); this.hasRope=true; this.hasCrank=true; this.hasLamp=true; this.lampOil=300; this.skeletonKeys+=1; this.adrenaline+=2; this.sprays += 3; this.freezeTraps += 3; this.cans += 3; this.signalBattery = true; this.matches+=3; this.hasTrip=true; this.hasRecorder=true; this.salt+=3; this.flour+=2; this.coal+=3; this.candles+=2; this.hasCheese=true; this.pepper+=2; this.hasTowel=true; this.ice+=2; this.oil+=1; this.glue+=2; this.marbles+=2; this.perfume+=2; this.thumbtacks+=2; this.honey+=2; this.tar+=2; this.resin+=2; this.rosin+=2; this.maltose+=2; this.syrup+=2; this.jam+=2; this.condensedMilk+=2; this.toffee+=2; this.marshmallow+=2; this.chocolate+=2; this.peanut+=2; this.sesame+=2; this.douban+=2; this.chili+=2; this.ketchup+=2; this.mayo+=2; this.butter+=2; this.cream+=2; this.mapleSyrup+=2; this.brownSugar+=2; this.whiteSugar+=2; this.rockSugar+=2; this.osmanthusHoney+=2; this.loquatPaste+=2; this.apricotJam+=2; this.peachJam+=2; this.blueberryJam+=2; this.strawberryJam+=2; this.cherryJam+=2; this.grapeJam+=2; this.hawthornJam+=2;
    this.player.battery = 1;
    this.toast("作弊：全部工具+武器+子弹到手");
    this.pushHud(true);
  }
  cheatSkipDay() {
    if (this.day >= 5) { this.toast("已经是第 5 天了"); return; }
    this.nextDay();
  }
  cheatKnockDown() {
    if (this.activeEnemy && !this.activeEnemy.downed) this.activeEnemy.knockDown(60);
    else this.toast("她还没出动");
  }
  private esp2ScreenPos(): { x: number; y: number } | null {
    if (!this.cheatCfg.espLine || !this.spider || this.mode.id === "practice") return null;
    const v = this.vA.copy(this.spider.pos).setY(0.8).project(this.player.camera);
    if (v.z > 1) return null;
    return { x: Math.max(0, Math.min(100, (v.x * 0.5 + 0.5) * 100)), y: Math.max(0, Math.min(100, (-v.y * 0.5 + 0.5) * 100)) };
  }
  private espScreenPos(): { x: number; y: number } | null {
    if (!this.cheatCfg.espLine || !this.activeEnemy || this.activeEnemy.state === "dormant") return null;
    const v = this.vA.copy(this.activeEnemy.headWorldPos).project(this.player.camera);
    if (v.z > 1) return null;
    return {
      x: Math.max(0, Math.min(100, (v.x * 0.5 + 0.5) * 100)),
      y: Math.max(0, Math.min(100, (-v.y * 0.5 + 0.5) * 100)),
    };
  }
  cheatFullBattery() {
    this.player.battery = 1;
    this.toast("作弊：手电回满");
    this.pushHud(true);
  }

  /* ------------------------------ cheats ------------------------------ */

  /**
   * Developer cheats. Type "redrum" during a run to unlock, then:
   * G god · N noclip · B fullbright · X freeze enemy · K damage enemy · T to exit
   */
  private handleCheatKeys(e: KeyboardEvent) {
    if (/^[a-z]$/i.test(e.key)) {
      this.cheatBuffer = (this.cheatBuffer + e.key.toLowerCase()).slice(-10);
      if (!this.cheats.unlocked && this.cheatBuffer.endsWith("redrum")) {
        this.cheats.unlocked = true;
        this.toast("CHEATS UNLOCKED — [G]OD [N]OCLIP [B]RIGHT [X]FREEZE [K]DAMAGE [T]ELEPORT");
        return;
      }
    }
    if (!this.cheats.unlocked) return;

    switch (e.code) {
      case "KeyG":
        this.cheats.god = !this.cheats.god;
        this.toast(`GOD MODE ${this.cheats.god ? "ON" : "OFF"}`);
        break;
      case "KeyN":
        this.cheats.noclip = !this.cheats.noclip;
        this.player.noclip = this.cheats.noclip;
        this.toast(`NOCLIP ${this.cheats.noclip ? "ON — through the walls" : "OFF"}`);
        break;
      case "KeyB":
        this.cheats.fullbright = !this.cheats.fullbright;
        if (this.cheats.fullbright && !this.brightLight) {
          this.brightLight = new THREE.AmbientLight(0xfff4d8, 2.4);
          this.scene.add(this.brightLight);
        } else if (!this.cheats.fullbright && this.brightLight) {
          this.scene.remove(this.brightLight);
          this.brightLight = null;
        }
        this.toast(`FULLBRIGHT ${this.cheats.fullbright ? "ON" : "OFF"}`);
        break;
      case "KeyX":
        this.cheats.freeze = !this.cheats.freeze;
        this.toast(`ENEMY ${this.cheats.freeze ? "FROZEN" : "RELEASED"}`);
        break;
      case "KeyK": {
        // Hand-drive the kill chain: 50 damage to whatever is hunting.
        const target = this.activeEnemy;
        if (target && !target.dying) {
          target.takeDamage(50);
          this.toast(`DEALT 50 — ${target.cfg.displayName.toUpperCase()} HP ${Math.max(0, target.hp)}`);
        } else {
          this.toast("NOTHING TO HIT");
        }
        break;
      }
      case "KeyT": {
        const exit = this.level.exit;
        this.player.pos.set(
          exit.doorPos.x + exit.facing.x * 1.6,
          0,
          exit.doorPos.z + exit.facing.z * 1.6,
        );
        this.player.vel.set(0, 0, 0);
        this.player.yaw = Math.atan2(-exit.facing.x, -exit.facing.z) + Math.PI;
        this.toast("TELEPORTED TO THE EXIT DOOR");
        break;
      }
    }
  }

  private toast(msg: string) {
    this.callbacks.onToast(msg);
  }

  /* ------------------------------ VFX (P6) ------------------------------ */

  /**
   * Best-guess surface normal at a bullet hit: probe the grid 18cm out on
   * each axis (walls), then floor/ceiling by height, else face the shooter.
   */
  private surfaceNormalAt(point: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const P = 0.18;
    if (this.level.solidAtWorld(point.x + P, point.z)) return out.set(-1, 0, 0);
    if (this.level.solidAtWorld(point.x - P, point.z)) return out.set(1, 0, 0);
    if (this.level.solidAtWorld(point.x, point.z + P)) return out.set(0, 0, -1);
    if (this.level.solidAtWorld(point.x, point.z - P)) return out.set(0, 0, 1);
    if (point.y < 0.35) return out.set(0, 1, 0);
    if (point.y > WALL_H - 0.35) return out.set(0, -1, 0);
    return out.subVectors(this.player.camera.position, point).normalize();
  }

  /** Splatter near an enemy hit: wall behind it if one's close, else the floor. */
  private bloodDecalNear(point: THREE.Vector3) {
    const n = this.surfaceNormalAt(point, this.vB);
    const p = this.vA.copy(point).addScaledVector(n, 0.03);
    if (n.y > 0.5) p.y = 0.02 + Math.random() * 0.012; // sit just above the boards
    this.vfx.bloodDecal(p, n, randRange(Math.random, 0.9, 1.5));
  }

  /* ----------------------------- gameplay ----------------------------- */


  /* ---------------- v0.4 portals / drawers / escapes ---------------- */
  private buildPortalsDrawers() {
    // v0.5 visible staircases at every portal end (own geometry): flight
    // of steps + stringers + railing balusters + handrail + newel post +
    // top landing + warm lamp, so floors read as a real multi-story house
    // instead of teleport pads. Visual only; interaction stays at the base.
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x6b5136, roughness: 0.85 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x7a5c3a, roughness: 0.8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x3d2f20, roughness: 0.95 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffc873 });
    for (const p of PORTALS) {
      for (const end of [p.a, p.b]) {
        const g = new THREE.Group();
        g.position.set(hxToWorld(end.x + 0.5), 0, hzToWorld(end.z + 0.5));
        // deterministic facing per portal end so flights vary
        g.rotation.y = ((end.x * 7 + end.z * 13) % 4) * (Math.PI / 2);
        const STEPS = 9;
        for (let i = 0; i < STEPS; i++) {
          const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.09, 0.34), stepMat);
          step.position.set(0, 0.12 + i * 0.27, 0.9 - i * 0.32);
          step.castShadow = true; step.receiveShadow = true;
          g.add(step);
          const riser = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.27, 0.05), darkMat);
          riser.position.set(0, 0.0 + i * 0.27, 1.05 - i * 0.32);
          g.add(riser);
        }
        // top landing slab
        const landing = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 1.1), stepMat);
        landing.position.set(0, 0.12 + STEPS * 0.27, 0.9 - STEPS * 0.32 - 0.4);
        landing.castShadow = true;
        g.add(landing);
        // railings both sides: balusters + sloped handrail + newel balls
        for (const side of [-0.82, 0.82]) {
          for (let i = 0; i < STEPS; i += 1) {
            const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6), railMat);
            bal.position.set(side, 0.55 + i * 0.27, 0.9 - i * 0.32);
            g.add(bal);
          }
          const railLen = Math.hypot(STEPS * 0.32, STEPS * 0.27);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, railLen), railMat);
          rail.position.set(side, 1.0 + (STEPS * 0.27) / 2, 0.9 - (STEPS * 0.32) / 2);
          rail.rotation.x = Math.atan2(STEPS * 0.27, STEPS * 0.32);
          rail.castShadow = true;
          g.add(rail);
          const newel = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.15, 0.13), darkMat);
          newel.position.set(side, 0.57, 1.15);
          g.add(newel);
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), railMat);
          ball.position.set(side, 1.2, 1.15);
          g.add(ball);
        }
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), glowMat);
        lamp.position.set(0.95, 2.1, -0.6);
        g.add(lamp);
        this.scene.add(g);
      }
    }
    // v0.8 searchable drawers: 2-4 per main room, all wall-hugging
    // (axis-aligned, centre walkway clear), loot cycles battery/ammo/note.
    const drawerDefs: [number, number][] = [
      [74, 0.55], [78, 0.55], [84, 0.55], [88, 0.55], [92, 0.55], [98, 10.45],
      [102, 0.55], [108, 14.45], [74, 16.55], [80, 26.45], [86, 16.55], [93, 26.45],
      [122, 0.55], [134, 10.45], [138, 0.55], [150, 10.45], [122, 12.55],
      [136, 12.55], [142, 22.45], [72, 36.55], [80, 46.45], [84, 36.55],
      [94, 50.45], [98, 36.55], [98, 48.55], [108, 62.45], [122, 36.55],
      [142, 44.45], [122, 46.55], [130, 58.45], [134, 46.55], [134, 58.45],
      [15, 8.55], [25, 17.45], [29, 0.55], [36, 10.45], [1, 23], [12, 42.45],
      [21, 42.45], [32, 23], [41, 23], [48, 42.45], [21, 52.55], [28, 62.45],
      [1, 70.45], [18, 53], [20, 0.55], [44, 17.45],
      [122, 64.55], [142, 64.55], [150, 64.55], [122, 90.45], [150, 90.45], [146, 74.55],
    ];
    const wood = new THREE.MeshStandardMaterial({ color: 0x6f5232, roughness: 0.85 });
    const lootCycle = ["battery", "ammo", "note", "ammo"];
    drawerDefs.forEach(([hx, hz], i) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.55), wood);
      mesh.position.set(hxToWorld(hx), 0.45, hzToWorld(hz));
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.drawers.push({ pos: mesh.position.clone(), loot: lootCycle[i % lootCycle.length], searched: false, mesh });
    });
    // Broken attic floor visual (dark hole patch in jail).
    const hole = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.03, 1.3),
      new THREE.MeshStandardMaterial({ color: 0x0a0806, roughness: 1 }),
    );
    hole.position.set(hxToWorld(126.5), 0.02, hzToWorld(17.5));
    this.scene.add(hole);
  }

  /**
   * v0.5 house-look pass (own geometry/materials): foyer two-story feel
   * (mezzanine balcony + railing + paintings + candlesticks + bell alarm
   * + high shelf with tin + stair-closet door), upper landing railing,
   * per-zone clutter, cobwebs, floating dust, basement car body.
   */
  private buildHouseDressing() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x6f5232, roughness: 0.85 });
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x46331f, roughness: 0.92 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x7a5c3a, roughness: 0.8 });
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x8a6f47, roughness: 0.95 });
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x5d4a33, roughness: 0.9 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
    const add = (mesh: THREE.Mesh, hx: number, y: number, hz: number, ry = 0) => {
      mesh.position.set(hxToWorld(hx), y, hzToWorld(hz));
      mesh.rotation.y = ry;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      return mesh;
    };
    const box = (w: number, h: number, d: number, m: THREE.Material) =>
      new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

    /* ---- foyer: WALKABLE mezzanine (v0.6 heightfield) + stair ramp ---- */
    // platform hx31.3..34 hz24..34 @2.62, ramp hz34..40.5 descending south;
    // geometry matches level.groundHeightHouse so feet land on the boards.
    add(box(2.7, 0.14, 10, wood), 32.65, 2.55, 29); // platform slab
    for (let i = 0; i < 17; i++) {
      const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6), railMat);
      add(bal, 31.45, 3.05, 24.3 + i * 0.58);
    }
    add(box(0.08, 0.07, 10, railMat), 31.45, 3.5, 29); // handrail
    // support posts (under-platform passage stays walkable)
    for (const pz of [25, 29, 33]) add(box(0.16, 2.5, 0.16, darkWood), 31.5, 1.25, pz);
    // stair flight: 13 steps matching ramp height
    for (let i = 0; i < 13; i++) {
      const hz = 40.25 - i * 0.5;
      const h = 2.62 * (40.5 - hz) / 6.5;
      add(box(2.5, 0.1, 0.52, wood), 32.65, h - 0.05, hz);
      const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6), railMat);
      add(bal, 31.5, h + 0.42, hz);
    }
    const stairRail = box(0.07, 0.06, 7.2, railMat);
    stairRail.rotation.x = Math.atan2(2.62, 6.5);
    add(stairRail, 31.5, 2.1, 37.25);
    // newel post + lamp at stair foot
    add(box(0.14, 1.15, 0.14, darkWood), 31.5, 0.57, 40.6);
    const stairLamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), glowMat);
    add(stairLamp, 31.5, 1.28, 40.6);
    // paintings on foyer west wall (own canvas art via colored panels+frames)
    const artCols = [0x4a4238, 0x39424a, 0x54443a];
    for (let i = 0; i < 3; i++) {
      add(box(0.08, 1.5, 0.95, darkWood), 20.35, 1.85, 27 + i * 4.2);
      const art = box(0.05, 1.3, 0.78,
        new THREE.MeshStandardMaterial({ color: artCols[i], roughness: 0.95 }));
      add(art, 20.42, 1.85, 27 + i * 4.2);
    }
    // candlesticks flanking the front door + bell alarm + high shelf/tin
    for (const cx of [27.6, 31.6]) {
      add(box(0.7, 0.06, 0.3, wood), cx, 1.72, 43.2);
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.34, 8),
        new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.6 }));
      add(candle, cx, 1.92, 43.2);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), glowMat);
      add(flame, cx, 2.14, 43.2);
    }
    add(box(0.34, 0.44, 0.14, new THREE.MeshStandardMaterial({
      color: 0x7a2e22, roughness: 0.6, metalness: 0.3 })), 32.4, 1.9, 43.25); // bell alarm box
    add(box(1.5, 0.06, 0.34, wood), 23.5, 2.35, 22.4); // high shelf
    const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.3, 12),
      new THREE.MeshStandardMaterial({ color: 0x5d7263, roughness: 0.45, metalness: 0.6 }));
    add(tin, 23.9, 2.53, 22.4);
    add(box(0.95, 1.9, 0.08, darkWood), 30.8, 0.95, 24.2); // stair-closet door visual

    /* ---- upper landing railing + stairwell shaft glow ---- */
    // landing rect x70..99, z12..15; railing run along the middle south edge
    for (let i = 0; i < 18; i++) {
      const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6), railMat);
      add(bal, 79 + i * 0.62, 0.43, 15.45);
    }
    add(box(11.4, 0.07, 0.08, railMat), 84.3, 0.9, 15.45);

    /* ---- v0.8 clutter cleanup: no centre scatter. At most two
       wall-corner, axis-aligned crate/barrel stacks per zone. ---- */
    const clutter: [number, number, number][] = [
      // hx, hz, kind 0 crate 1 barrel — all in room corners against walls
      [70.6, 10.4, 0], [108.4, 26.4, 0], [120.6, 22.4, 0], [150.4, 0.6, 1],
      [70.6, 62.4, 0], [108.4, 62.4, 1], [120.6, 58.4, 0], [142.4, 36.6, 0],
      [0.6, 70.4, 1], [18.4, 52.6, 0], [58.4, 42.4, 0], [0.6, 0.6, 1],
    ];
    for (const [hx, hz, kind] of clutter) {
      if (kind === 0) {
        add(box(0.85, 0.85, 0.85, crateMat), hx, 0.43, hz);
      } else {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.95, 12), barrelMat);
        add(barrel, hx, 0.48, hz);
      }
    }

    /* ---- v0.8 window light direction: one moonlit window panel on an
       exterior wall of each main room (frame + weak emissive pane), so
       orientation reads from window side, not uniform brightness. ---- */
    const paneMat = new THREE.MeshStandardMaterial({
      color: 0x2c3a48, roughness: 0.25, metalness: 0.2,
      emissive: 0x16222e, emissiveIntensity: 0.65 });
    // [hx, hz, rotY] pane centre on wall face; rotY 0 = north/south wall
    const windows: [number, number, number][] = [
      [75.5, 0.18, 0], [94.5, 0.18, 0], [76.5, 27.82, 0], [89.5, 27.82, 0],
      [20, 0.18, 0], [32.5, 0.18, 0], [44.5, 0.18, 0], [6.5, 43.82, 0],
      [44.5, 43.82, 0], [54.5, 22.18, 0], [127.5, 0.18, 0], [143.5, 0.18, 0],
      [88.5, 36.18, 0], [131.5, 36.18, 0], [24.5, 52.18, 0],
    ];
    for (const [hx, hz, ry] of windows) {
      add(box(1.3, 1.7, 0.09, darkWood), hx, 1.75, hz, ry);
      add(box(1.12, 1.52, 0.06, paneMat), hx, 1.75, hz + (hz % 1 < 0.5 ? 0.03 : -0.03), ry);
      add(box(0.05, 1.52, 0.07, darkWood), hx, 1.75, hz + (hz % 1 < 0.5 ? 0.04 : -0.04), ry);
      add(box(1.12, 0.05, 0.07, darkWood), hx, 1.75, hz + (hz % 1 < 0.5 ? 0.04 : -0.04), ry);
    }

    /* ---- v0.8 door thresholds: a worn strip across every doorway so
       openings read at a glance and sightlines run along walls. ---- */
    const threshMat = new THREE.MeshStandardMaterial({ color: 0x54432c, roughness: 0.95 });
    for (const d of DOORWAYS) {
      if (d.kind === "V") add(box(0.34, 0.035, 2, threshMat), d.x, 0.018, d.z + 1);
      else add(box(2, 0.035, 0.34, threshMat), d.x + 1, 0.018, d.z);
    }

    /* ---- basement car body (own low-poly) + workbench clutter ---- */
    const carPaint = new THREE.MeshStandardMaterial({ color: 0x4d5a63, roughness: 0.5, metalness: 0.4 });
    const carDark = new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 0.9 });
    add(box(1.8, 0.55, 4.2, carPaint), 88.5, 0.55, 43.5);
    add(box(1.6, 0.5, 2.1, carDark), 88.5, 1.05, 43.3);
    for (const [wx, wz] of [[87.7, 42], [89.3, 42], [87.7, 45], [89.3, 45]] as const) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 14), carDark);
      wheel.rotation.z = Math.PI / 2;
      add(wheel, wx, 0.34, wz);
    }

    /* ---- cobwebs in attic/basement/secret corners ---- */
    const webMat = new THREE.LineBasicMaterial({ color: 0xb8b4a4, transparent: true, opacity: 0.4 });
    const webSpots: [number, number][] = [
      [120.4, 0.4], [151.6, 0.4], [120.4, 23.6], [70.4, 36.4], [109.6, 36.4],
      [120.4, 36.4], [143.6, 59.6], [70.4, 0.4], [20.4, 22.4], [59.6, 0.4],
    ];
    for (const [hx, hz] of webSpots) {
      const cx = hxToWorld(hx), cz = hzToWorld(hz);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 7; i++) {
        const a = (i / 6) * Math.PI * 0.5;
        pts.push(new THREE.Vector3(cx, 2.88, cz));
        pts.push(new THREE.Vector3(
          cx + Math.cos(a) * 0.85 * (hx % 1 > 0.5 ? -1 : 1), 2.88 - Math.sin(a) * 0.85,
          cz + Math.sin(a) * 0.85 * (hz % 1 > 0.5 ? -1 : 1)));
      }
      for (let r = 0.3; r <= 0.85; r += 0.18) {
        for (let i = 0; i < 6; i++) {
          const a1 = (i / 6) * Math.PI * 0.5;
          const a2 = ((i + 1) / 6) * Math.PI * 0.5;
          pts.push(new THREE.Vector3(cx + Math.cos(a1) * r, 2.88 - Math.sin(a1) * r, cz + Math.sin(a1) * r));
          pts.push(new THREE.Vector3(cx + Math.cos(a2) * r, 2.88 - Math.sin(a2) * r, cz + Math.sin(a2) * r));
        }
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      this.scene.add(new THREE.LineSegments(geo, webMat));
    }

    /* ---- v0.6 structure identity: two-story foyer chandelier + tall
       windows, upper stairwell shaft, attic beams, basement pipes ---- */
    // chandelier hanging in the two-story foyer void
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 6), darkWood);
    add(chain, 26.5, 5.0, 33);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.045, 8, 24), railMat);
    ring.rotation.x = Math.PI / 2;
    add(ring, 26.5, 4.2, 33);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), glowMat);
      add(bulb, 26.5 + Math.cos(a) * 0.55, 4.32, 33 + Math.sin(a) * 0.55);
    }
    // tall windows on foyer south wall (moonlight panels, own geometry)
    const winMat = new THREE.MeshStandardMaterial({
      color: 0x2c3a48, roughness: 0.25, metalness: 0.2,
      emissive: 0x1a2836, emissiveIntensity: 0.7 });
    for (const wx of [23, 26.5, 32]) {
      add(box(1.5, 3.4, 0.08, darkWood), wx, 2.6, 43.72);
      add(box(1.3, 3.2, 0.05, winMat), wx, 2.6, 43.68);
      add(box(0.06, 3.2, 0.06, darkWood), wx, 2.6, 43.64);
      add(box(1.3, 0.06, 0.06, darkWood), wx, 2.6, 43.64);
    }
    // upper landing stairwell: dark shaft + descending flight visual at
    // the ground<->upper portal end (90,13) so the landing reads as a
    // real stair head overlooking a drop, not a flat corridor
    add(box(2.6, 0.06, 3.4, new THREE.MeshStandardMaterial({ color: 0x090706, roughness: 1 })), 90.5, 0.03, 14.6);
    for (let i = 0; i < 6; i++) {
      add(box(2.2, 0.09, 0.42, wood), 90.5, -0.12 - i * 0.24, 13.4 + i * 0.42);
    }
    // attic roof beams
    for (const bx of [124, 130, 140, 148]) {
      const beam = box(0.18, 0.24, 11, darkWood);
      add(beam, bx, 2.72, 5.5);
    }
    for (const bx of [124, 132, 140, 148]) {
      const beam = box(0.18, 0.24, 11, darkWood);
      add(beam, bx, 2.72, 17.5);
    }
    // basement ceiling pipes
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x4d565e, roughness: 0.45, metalness: 0.7 });
    for (const [px, pz, len, rot] of [[88, 40, 26, 0], [88, 57, 26, 0], [75, 50, 16, 1]] as const) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, len, 10), pipeMat);
      pipe.rotation.z = rot ? 0 : Math.PI / 2;
      if (rot) pipe.rotation.x = Math.PI / 2;
      add(pipe, px, 2.62, pz);
    }
    // secret area: low lintels make it feel squeezed (zone identity)
    for (const [lx, lz] of [[126, 46], [132, 52], [125, 55]] as const) {
      add(box(2.2, 0.5, 0.3, darkWood), lx, 2.45, lz);
    }

    /* ---- v0.6 imaginative structure fill (own details) ---- */
    // under-mezzanine nook: stacked trunks + hanging coats silhouettes
    add(box(1.1, 0.55, 0.6, crateMat), 32.6, 0.28, 26.5, 0.2);
    add(box(0.9, 0.45, 0.5, darkWood), 32.6, 0.78, 26.5, -0.15);
    for (let i = 0; i < 3; i++) {
      const coat = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.7, 4, 8),
        new THREE.MeshStandardMaterial({ color: [0x2e2a33, 0x3a2f28, 0x26302c][i], roughness: 1 }));
      add(coat, 33.55, 1.35, 29.5 + i * 0.75);
    }
    // landing reading corner: armchair silhouette + floor lamp glow
    add(box(0.85, 0.5, 0.8, new THREE.MeshStandardMaterial({ color: 0x4a3436, roughness: 1 })), 72, 0.25, 14);
    add(box(0.85, 0.8, 0.18, new THREE.MeshStandardMaterial({ color: 0x4a3436, roughness: 1 })), 72, 0.7, 14.35);
    const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.26, 12), glowMat);
    add(lampShade, 73.2, 1.55, 14);
    add(box(0.05, 1.5, 0.05, darkWood), 73.2, 0.75, 14);
    // attic round window moonlight disc on gable wall
    const moonWin = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24),
      new THREE.MeshStandardMaterial({ color: 0x36485c, emissive: 0x24384c, emissiveIntensity: 0.9, roughness: 0.3 }));
    moonWin.rotation.y = Math.PI / 2;
    add(moonWin, 120.25, 1.9, 5.5);
    // backyard fence line + dead tree silhouette
    for (let i = 0; i < 14; i++) {
      add(box(0.09, 1.25, 0.04, darkWood), 1 + i * 1.35, 0.62, 70.6, (i % 3) * 0.06);
    }
    add(box(18, 0.08, 0.05, darkWood), 9.5, 1.05, 70.6);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 3.2, 8), darkWood);
    trunk.rotation.z = 0.12;
    add(trunk, 5, 1.6, 66);
    for (let i = 0; i < 4; i++) {
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, 1.6, 6), darkWood);
      branch.rotation.z = 0.7 + i * 0.35;
      branch.rotation.y = i * 1.5;
      add(branch, 5.2, 3.1, 66);
    }

    /* ---- floating dust motes (foyer/attic/upper) ---- */
    const dustCount = 240; // v0.8 cleanup: less visual noise
    const dustPos = new Float32Array(dustCount * 3);
    const dustZones: [number, number, number, number][] = [
      [20, 22, 33, 43], [70, 0, 109, 27], [120, 0, 151, 23],
    ];
    for (let i = 0; i < dustCount; i++) {
      const z = dustZones[i % dustZones.length];
      dustPos[i * 3] = hxToWorld(z[0] + Math.random() * (z[2] - z[0]));
      dustPos[i * 3 + 1] = 0.3 + Math.random() * 2.4;
      dustPos[i * 3 + 2] = hzToWorld(z[1] + Math.random() * (z[3] - z[1]));
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      color: 0xd8c9a3, size: 0.02, transparent: true, opacity: 0.55,
    }));
    this.scene.add(dust);
  }


  /** v0.12 yard & periphery: grass, fence, dog house, well, night sky.
      Own low-poly geometry; landmarks hug the edges, centre stays clear. */
  private buildYard() {
    const add = (mesh: THREE.Mesh, hx: number, y: number, hz: number, ry = 0) => {
      mesh.position.set(hxToWorld(hx), y, hzToWorld(hz));
      mesh.rotation.y = ry;
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.scene.add(mesh); return mesh;
    };
    const box = (w: number, h: number, d: number, m: THREE.Material) =>
      new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x46331f, roughness: 0.92 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x6f5232, roughness: 0.85 });
    // grass ground over the yard rect + dirt path stones shed-ward
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(20, 20),
      new THREE.MeshStandardMaterial({ color: 0x22331e, roughness: 1 }));
    grass.rotation.x = -Math.PI / 2;
    add(grass, 10, 0.015, 61.5).castShadow = false;
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5a5a52, roughness: 0.95 });
    for (let i = 0; i < 7; i++) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.06, 9), stoneMat);
      add(st, 11 + i * 1.25, 0.03, 56.5 + (i % 2) * 0.35).castShadow = false;
    }
    // perimeter picket fence (inside the low yard wall line)
    const picket = (hx: number, hz: number, ry: number) =>
      add(box(0.09, 1.3, 0.04, darkWood), hx, 0.65, hz, ry);
    for (let i = 0; i <= 26; i++) {
      picket(0.4 + i * 0.72, 71.55, (i % 3) * 0.05);
      picket(0.4 + i * 0.72, 52.45, (i % 4) * 0.04);
    }
    for (let i = 0; i <= 26; i++) picket(0.45, 52.6 + i * 0.72, Math.PI / 2 + (i % 3) * 0.05);
    add(box(19.4, 0.08, 0.05, darkWood), 10, 1.05, 71.55);
    add(box(19.4, 0.08, 0.05, darkWood), 10, 1.05, 52.45);
    add(box(0.05, 0.08, 19.4, darkWood), 0.45, 1.05, 62);
    // dog house against south fence: walls, sloped roof, dark mouth, bowl, chain
    add(box(1.5, 0.9, 1.3, wood), 16.5, 0.45, 69.8);
    const roofL = add(box(1.75, 0.07, 0.95, darkWood), 16.5, 1.12, 69.45); roofL.rotation.x = 0.55;
    const roofR = add(box(1.75, 0.07, 0.95, darkWood), 16.5, 1.12, 70.15); roofR.rotation.x = -0.55;
    add(box(0.62, 0.62, 0.06, new THREE.MeshStandardMaterial({ color: 0x070605, roughness: 1 })), 16.5, 0.38, 69.12);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.15, 0.1, 12),
      new THREE.MeshStandardMaterial({ color: 0x7a7f84, roughness: 0.4, metalness: 0.7 }));
    add(bowl, 15.4, 0.05, 68.9);
    for (let i = 0; i < 6; i++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 6, 10),
        new THREE.MeshStandardMaterial({ color: 0x555a60, roughness: 0.45, metalness: 0.8 }));
      link.rotation.x = Math.PI / 2;
      add(link, 16.9 + i * 0.14, 0.03, 68.7 - i * 0.05);
    }
    // well in the NW corner: stone ring, posts, little roof, bucket
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.8, 14, 1, true), stoneMat);
    add(ring, 4, 0.4, 55);
    const wellDark = new THREE.Mesh(new THREE.CircleGeometry(0.72, 14),
      new THREE.MeshBasicMaterial({ color: 0x030507 }));
    wellDark.rotation.x = -Math.PI / 2;
    add(wellDark, 4, 0.55, 55).castShadow = false;
    for (const px of [3.25, 4.75]) add(box(0.1, 1.7, 0.1, darkWood), px, 0.85, 55);
    const wRoof = add(box(2, 0.07, 1.5, darkWood), 4, 1.85, 55); wRoof.rotation.z = 0.14;
    add(box(0.34, 0.34, 0.34, wood), 4, 1.05, 55);
    // grass tufts: sparse short + tall in the three hiding patches
    const tuftMat = new THREE.MeshStandardMaterial({ color: 0x2c4426, roughness: 1 });
    const tallMat = new THREE.MeshStandardMaterial({ color: 0x38542e, roughness: 1 });
    let seed = 12345;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = 0; i < 150; i++) {
      const hx = 0.8 + rnd() * 18.4, hz = 52.8 + rnd() * 18.4;
      if (Math.abs(hz - 56.7) < 0.8 && hx > 10) continue; // keep path clear
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 5), tuftMat);
      add(t, hx, 0.2, hz, rnd() * 3).castShadow = false;
    }
    for (const [cx, cz, r] of Engine.GRASS_PATCHES) {
      for (let i = 0; i < 46; i++) {
        const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r;
        const t = new THREE.Mesh(new THREE.ConeGeometry(0.17, 1.15, 5), tallMat);
        add(t, cx + Math.cos(a) * d, 0.55, cz + Math.sin(a) * d, rnd() * 3).castShadow = false;
      }
    }
    // night sky over the yard: moon disc + stars (fog off so they read)
    const moon = new THREE.Mesh(new THREE.CircleGeometry(2.2, 28),
      new THREE.MeshBasicMaterial({ color: 0xdfe8f2, fog: false }));
    moon.position.set(hxToWorld(2), 26, hzToWorld(88));
    moon.lookAt(hxToWorld(10), 1.6, hzToWorld(61));
    this.scene.add(moon);
    const halo = new THREE.Mesh(new THREE.CircleGeometry(3.4, 28),
      new THREE.MeshBasicMaterial({ color: 0x8fb4e8, transparent: true, opacity: 0.16, fog: false }));
    halo.position.copy(moon.position).add(new THREE.Vector3(0, 0, 0.4));
    halo.lookAt(hxToWorld(10), 1.6, hzToWorld(61));
    this.scene.add(halo);
    const starPos = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) {
      starPos[i * 3] = hxToWorld(-14 + rnd() * 58);
      starPos[i * 3 + 1] = 17 + rnd() * 16;
      starPos[i * 3 + 2] = hzToWorld(48 + rnd() * 52);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    this.scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({
      color: 0xcdd8e8, size: 0.14, fog: false, transparent: true, opacity: 0.85,
    })));
  }

  /* ---------------- v0.6 item depth ---------------- */
  private toolUsable(t: string) {
    return this.tools.has(t) && (this.durability[t] === undefined || this.durability[t] > 0);
  }
  private wearTool(t: string) {
    if (this.durability[t] === undefined) return;
    this.durability[t] = Math.max(0, this.durability[t] - 1);
    if (this.durability[t] === 1) this.toast(`${TOOL_NAMES[t]}快坏了——工坊/车库工作台能修`);
    if (this.durability[t] === 0) this.toast(`${TOOL_NAMES[t]}用钝了！去工作台维修（不丢）`);
  }
  private collectItem(id: string, name: string) {
    if (!this.collectionsFound.has(id)) {
      this.collectionsFound.add(id);
      try {
        const raw = JSON.parse(localStorage.getItem("laowu-collections") ?? "[]") as string[];
        if (!raw.includes(id)) { raw.push(id); localStorage.setItem("laowu-collections", JSON.stringify(raw)); }
      } catch { /* private mode */ }
    }
    this.toast(`收藏品：${name}（${this.collectionsFound.size}/8）`);
  }
  private placeClock() {
    if (this.clocks <= 0) { this.toast("没有闹钟——屋里找找"); return; }
    if (this.placedClock) { this.toast("已经放了一个闹钟了"); return; }
    this.clocks--;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 18),
      new THREE.MeshStandardMaterial({ color: 0xb8a888, roughness: 0.4, metalness: 0.5 }));
    body.rotation.x = Math.PI / 2;
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.115, 18),
      new THREE.MeshBasicMaterial({ color: 0xf2ead2 }));
    face.position.z = 0.04;
    g.add(body, face);
    g.position.set(this.player.pos.x, this.player.pos.y + 0.16, this.player.pos.z);
    this.scene.add(g);
    this.placedClock = { pos: g.position.clone(), mesh: g, armT: 5, ringT: 0 };
    this.toast("闹钟放下了——5 秒后铃响引她，快躲开");
    this.pushHud(true);
  }
  private useBandage() {
    if (!this.player.injured) { this.toast("没受伤，不用绷带"); return; }
    if (this.bandages <= 0) { this.toast("没有绷带——各层找找"); return; }
    this.bandages--;
    this.player.injured = false;
    this.toast("包扎好了，腿不瘸了");
    this.audio.pickup();
    this.pushHud(true);
  }
  private update06(dt: number) {
    const c = this.placedClock;
    if (!c) return;
    if (c.armT > 0) {
      c.armT -= dt;
      if (c.armT <= 0) { c.ringT = 6; this.toast("闹钟响了！"); }
    } else if (c.ringT > 0) {
      c.ringT -= dt;
      c.mesh.rotation.z = Math.sin(this.elapsed * 40) * 0.15;
      if (Math.random() < dt * 6) this.audio.click();
      this.activeEnemy?.hearNoise(c.pos.clone(), 26, "decoy");
      if (c.ringT <= 0) {
        this.scene.remove(c.mesh);
        this.placedClock = null;
        this.clocks++; // recoverable after ringing
        this.toast("闹钟响完了，已回收");
        this.pushHud(true);
      }
    }
  }
  private buildItems06() {
    // safe code per run; clue note in upper study
    this.safeCode = String(100 + Math.floor(Math.random() * 900));
    try {
      const raw = JSON.parse(localStorage.getItem("laowu-collections") ?? "[]") as string[];
      for (const id of raw) this.collectionsFound.add(id);
    } catch { /* fresh */ }
    const mk = (kind: string, name: string, hx: number, y: number, hz: number,
      mesh: THREE.Object3D) => {
      mesh.position.set(hxToWorld(hx), y, hzToWorld(hz));
      mesh.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; } });
      this.scene.add(mesh);
      this.pickups06.push({ kind, name, pos: mesh.position.clone(), mesh, taken: false });
    };
    const clockMesh = () => {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 18),
        new THREE.MeshStandardMaterial({ color: 0xb8a888, roughness: 0.4, metalness: 0.5 }));
      b.rotation.x = Math.PI / 2;
      const f = new THREE.Mesh(new THREE.CircleGeometry(0.115, 18),
        new THREE.MeshBasicMaterial({ color: 0xf2ead2 }));
      f.position.z = 0.04;
      g.add(b, f);
      return g;
    };
    const bandMesh = () => new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.9 }));
    const gemMesh = (color: number) => new THREE.Mesh(new THREE.OctahedronGeometry(0.13),
      new THREE.MeshStandardMaterial({ color, roughness: 0.2, metalness: 0.3, emissive: color, emissiveIntensity: 0.25 }));
    // decoy clocks: mezzanine end + kitchen
    mk("clock", "闹钟", 32.6, 2.85, 24.8, clockMesh());
    mk("clock", "闹钟", 25, 1.05, 1.2, clockMesh());
    // bandages: bathroom / basement dirt / attic nursery
    mk("bandage", "绷带", 47, 0.95, 13, bandMesh());
    mk("bandage", "绷带", 71, 0.6, 37, bandMesh());
    mk("bandage", "绷带", 150, 0.6, 1, bandMesh());
    // collections (7 in world + 1 in safe)
    mk("collect:porcelain-cat", "瓷猫", 32.6, 2.85, 26.2, gemMesh(0xd8cfc0));
    mk("collect:brass-keyring", "铜钥匙扣", 104, 1.0, 3, gemMesh(0xc9a24d));
    mk("collect:old-watch", "旧怀表", 138, 0.9, 13, gemMesh(0x9aa4ae));
    mk("collect:wooden-horse", "木马", 55, 0.9, 23.5, gemMesh(0x8a5f3a));
    mk("collect:glass-marble", "玻璃弹珠", 88, 1.15, 50, gemMesh(0x4d7ac9));
    mk("collect:silver-spoon", "银勺子", 15, 1.0, 9, gemMesh(0xc0c6cc));
    mk("collect:tin-soldier", "锡兵", 137, 0.9, 47, gemMesh(0x7a4d4d));
    // v0.14 counterplay pickups (own placement): spray x2, freeze x2, darts/shells
    const sprayMesh = () => { const g = new THREE.Group();
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 12),
        new THREE.MeshStandardMaterial({ color: 0xd43a2a, roughness: 0.4 })); g.add(can); return g; };
    const freezeMesh = () => new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 18),
      new THREE.MeshStandardMaterial({ color: 0x7fd4ff, emissive: 0x2266aa, emissiveIntensity: 0.6 }));
    mk("spray", "防狼喷雾", 85, 0.95, 2, sprayMesh());
    mk("spray", "防狼喷雾", 20, 1.05, 9, sprayMesh());
    mk("freeze", "冰冻陷阱", 104, 0.95, 8, freezeMesh());
    mk("freeze", "冰冻陷阱", 75, 0.6, 50, freezeMesh());
    mk("darts", "麻醉镖×2", 137, 0.95, 44, gemMesh(0x66ddaa));
    mk("shells", "霰弹×2", 94, 0.95, 46, gemMesh(0xdd6644));
    // safe in study (ground) + clue note in upper study
    const safe = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x2e3438, roughness: 0.45, metalness: 0.7 }));
    mk("safe", "保险箱", 37.3, 0.45, 1.2, safe);
    const clue = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.26),
      new THREE.MeshStandardMaterial({ color: 0xe6dcc2, roughness: 1 }));
    mk("clue", "线索纸条", 89, 0.85, 17.5, clue);
    // workbenches: workshop + basement garage
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x5d4a33, roughness: 0.9 });
    mk("bench", "工作台", 1.2, 0.5, 1.2, new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.0, 0.8), benchMat));
    mk("bench", "工作台", 94, 0.5, 37.2, new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.0, 0.8), benchMat));
    // v0.9 extra-lock screwdriver (workshop bench) for extra/nightmare
    if (this.mode.id === "extra" || this.mode.id === "nightmare") {
      const sd = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.16, 10),
        new THREE.MeshStandardMaterial({ color: 0x9a3324, roughness: 0.6 }));
      handle.rotation.z = Math.PI / 2; sd.add(handle);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 8),
        new THREE.MeshStandardMaterial({ color: 0xb9c0c6, roughness: 0.3, metalness: 0.85 }));
      shaft.rotation.z = Math.PI / 2; shaft.position.x = 0.19; sd.add(shaft);
      mk("tool:screwdriver", "螺丝刀", 1.2, 1.08, 1.2, sd);
    }
  }
  private near06(): (typeof this.pickups06)[number] | null {
    for (const p of this.pickups06) {
      if (p.taken) continue;
      const d = Math.hypot(p.pos.x - this.player.pos.x, p.pos.z - this.player.pos.z);
      const dy = Math.abs(p.pos.y - (this.player.pos.y + 0.9));
      if (d < 1.8 && dy < 2.2) return p;
    }
    return null;
  }
  private prompt06(): string | null {
    const p = this.near06();
    if (!p) return null;
    if (p.kind === "safe") return this.safeOpened ? null : "互动：输入保险箱密码";
    if (p.kind === "clue") return "互动：看线索纸条";
    if (p.kind === "bench") return "互动：维修工具（免费）";
    return `互动：拿${p.name}`;
  }
  private interact06(): boolean {
    const p = this.near06();
    if (!p) return false;
    if (p.kind === "safe") {
      if (this.safeOpened) return false;
      this.safeEntry = "";
      this.safePadOpen = true;
      this.toast(this.clueRead ? "输入三位密码" : "三位密码——线索在上层书房纸条上");
      this.pushHud(true);
      return true;
    }
    if (p.kind === "clue") {
      this.clueRead = true;
      this.toast(`纸条：「保险箱密码 ${this.safeCode}，别让她看见。」`);
      this.audio.pickup();
      return true;
    }
    if (p.kind === "bench") {
      let fixed = false;
      for (const t of Object.keys(this.durability)) {
        if (this.durability[t] < 3) { this.durability[t] = 3; fixed = true; }
      }
      this.toast(fixed ? "工具修好了，耐久回满" : "工具状态良好，不用修");
      this.audio.click();
      this.pushHud(true);
      return true;
    }
    p.taken = true;
    this.scene.remove(p.mesh);
    this.audio.pickup();
    if (p.kind === "clock") { this.clocks++; this.toast("拿到闹钟——按 Q 放下当诱饵"); }
    else if (p.kind === "bandage") { this.bandages++; this.toast("拿到绷带——受伤按 H 治疗"); }
    else if (p.kind === "spray") { this.sprays++; this.toast("拿到防狼喷雾——贴近她按 R 喷，致盲 6 秒"); }
    else if (p.kind === "freeze") { this.freezeTraps++; this.toast("拿到冰冻陷阱——按 T 放下引她踩"); }
    else if (p.kind === "darts") { this.weapons.addPool("darts", 2); this.toast("+2 麻醉镖"); }
    else if (p.kind === "shells") { this.weapons.addPool("shells", 2); this.toast("+2 霰弹"); }
    else if (p.kind.startsWith("collect:")) this.collectItem(p.kind.slice(8), p.name);
    else if (p.kind.startsWith("tool:")) { this.tools.add(p.kind.slice(5)); this.toast(`拿到${p.name}——去大门开电锁`); }
    this.pushHud(true);
    return true;
  }

  /** v0.12 grass hiding: sneaking inside a tall-grass patch hides you */
  private updateGrass() {
    const was = this.inGrass;
    this.inGrass = false;
    if (this.player.sneaking && !this.hiding.active) {
      for (const [hx, hz, r] of Engine.GRASS_PATCHES) {
        if (Math.hypot(hxToWorld(hx) - this.player.pos.x, hzToWorld(hz) - this.player.pos.z) < r) {
          this.inGrass = true; break;
        }
      }
    }
    if (this.inGrass && !was && !this.grassHintShown) {
      this.grassHintShown = true;
      this.toast("蹲进草丛了——她看不见你，站起来就暴露");
    }
  }
  private carInReach(): boolean {
    return Math.hypot(hxToWorld(88.5) - this.player.pos.x, hzToWorld(43.5) - this.player.pos.z) < 2.8;
  }
  private carPrompt(): string | null {
    if (!this.carInReach()) return null;
    if (this.carCrankT > 0) return `引擎打火中…守住车边 ${Math.ceil(this.carCrankT)} 秒`;
    const held = Engine.CAR_PARTS.find((t) => this.tools.has(t) && !this.carInstalled.has(t));
    if (held) return `互动：给旧车装${TOOL_NAMES[held]}（${this.carInstalled.size}/3，会出声）`;
    const missing = Engine.CAR_PARTS.filter((t) => !this.carInstalled.has(t));
    if (missing.length) return `旧车还缺：${missing.map((t) => TOOL_NAMES[t]).join("、")}（已装 ${this.carInstalled.size}/3）`;
    return "互动：发动引擎开车逃出（很响，她会来）";
  }
  private interactCar(): boolean {
    if (!this.carInReach() || this.carCrankT > 0) return false;
    const held = Engine.CAR_PARTS.find((t) => this.tools.has(t) && !this.carInstalled.has(t));
    if (held) {
      this.carInstalled.add(held);
      this.tools.delete(held);
      this.audio.click();
      this.activeEnemy?.hearNoise(this.player.pos.clone(), 20);
      this.toast(`装上${TOOL_NAMES[held]}（${this.carInstalled.size}/3）——动静不小` +
        (this.carInstalled.size >= 3 ? "，三件齐了，能发动了！" : ""));
      this.pushHud(true);
      return true;
    }
    if (this.carInstalled.size >= 3) {
      this.carCrankT = 3;
      this.audio.stinger(0.5);
      this.activeEnemy?.hearNoise(this.player.pos.clone(), 45);
      this.toast("引擎轰轰打火——守在车边别走，她听见了！");
      if (this.settings.subtitles) this.showSubtitle("引擎打火声传遍整栋屋子");
      this.pushHud(true);
      return true;
    }
    this.toast(this.carPrompt() ?? "旧车缺零件");
    this.audio.click();
    return true;
  }
  private updateCar(dt: number) {
    if (this.carCrankT <= 0) return;
    if (!this.carInReach()) {
      this.carCrankT = 0;
      this.toast("你离开车边，引擎熄火了——回来再发动");
      this.pushHud(true);
      return;
    }
    this.carCrankT -= dt;
    if (Math.random() < dt * 8) this.audio.click();
    if (this.carCrankT <= 0) this.winEscape("你开车逃出去了——修车");
  }


  /** v0.13 sewer: procedural spider second enemy (own geometry, animated legs) */
  private buildSewer() {
    const g = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.9 });
    const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), dark);
    abdomen.scale.set(1, 0.75, 1.35); abdomen.position.set(0, 0.62, -0.45); g.add(abdomen);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), dark);
    head.position.set(0, 0.55, 0.35); g.add(head);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
    for (const ex of [-0.13, 0.13]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
      eye.position.set(ex, 0.62, 0.66); g.add(eye);
    }
    const legs: THREE.Object3D[] = [];
    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? -1 : 1;
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.3, 0.55, 0.35 - (i % 4) * 0.28);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.025, 0.95, 6), dark);
      upper.position.set(side * 0.42, 0.22, 0); upper.rotation.z = side * 1.05;
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.012, 0.95, 6), dark);
      lower.position.set(side * 0.82, -0.22, 0); lower.rotation.z = side * 0.35;
      pivot.add(upper, lower); g.add(pivot); legs.push(pivot);
    }
    // pipe mouth visual in pipe room east wall
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.2, 18, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x4a4d4a, roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide }));
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(hxToWorld(142.5), 0.9, hzToWorld(69.5));
    this.scene.add(pipe);
    const pos = new THREE.Vector3(hxToWorld(137), 0, hzToWorld(85));
    g.position.copy(pos);
    this.scene.add(g);
    this.spider = { group: g, legs, pos, wp: 0, chase: false, t: 0 };
  }

  private updateSewer(dt: number) {
    if (!this.spider || this.mode.id === "practice") { if (this.spider) this.spider.group.visible = this.mode.id !== "practice"; return; }
    const sp = this.spider;
    const zone = this.level.zoneOfWorld(this.player.pos.x, this.player.pos.z);
    const inSewer = zone === "sewer";
    if (inSewer && !this.sewerHintShown) {
      this.sewerHintShown = true;
      this.toast("下水道——踩水声会引来地窖蜘蛛，潜行蹲走才安静");
    }
    const waypoints: [number, number][] = [[124, 69], [136, 69], [147, 68], [147, 78], [147, 87], [137, 85], [125, 85], [131, 77]];
    const distP = sp.pos.distanceTo(this.player.pos);
    const sees = inSewer && !this.hiding.active && distP < (this.player.sneaking ? 7 : 14);
    sp.chase = sees;
    let target: THREE.Vector3;
    let speed = this.valveT>0 ? 0.9 : 1.6;
    if (sees) { target = this.player.pos; speed = (this.player.sneaking ? 3.4 : 4.6) * (this.valveT>0 ? 0.55 : 1); }
    else if (this.chainT > 0) {
      target = new THREE.Vector3(hxToWorld(137), 0, hzToWorld(85)); speed = 2.4;
    } else {
      const [wx, wz] = waypoints[sp.wp % waypoints.length];
      target = new THREE.Vector3(hxToWorld(wx), 0, hzToWorld(wz));
      if (sp.pos.distanceTo(target) < 1.2) sp.wp++;
    }
    const dir = target.clone().sub(sp.pos); dir.y = 0;
    const len = dir.length();
    if (len > 0.05) {
      dir.normalize();
      // simple wall slide: try full move, then axis moves, using level collision if available
      const step = dir.multiplyScalar(Math.min(len, speed * dt));
      sp.pos.add(step);
      sp.group.rotation.y = Math.atan2(dir.x, dir.z);
    }
    sp.t += dt * (sp.chase ? 14 : 7);
    sp.legs.forEach((leg, i) => { leg.rotation.y = Math.sin(sp.t + i * 1.7) * 0.35; });
    sp.group.position.copy(sp.pos);
    sp.group.position.y = Math.abs(Math.sin(sp.t * 0.5)) * 0.05;
    if (inSewer && distP < 1.1 && !this.cheatCfg.invincible) {
      this.toast("地窖蜘蛛扑住了你——");
      if (this.day < 5) { this.nextDay(); }
      else {
        this.catches++; this.recordRunEnd(false, "caught"); this.setState("dead");
        this.callbacks.onStats({ seconds: Math.floor(this.elapsed - this.startedAt), kills: this.kills, enemy: "sewer-spider" });
        document.exitPointerLock();
      }
    }
  }


  /* ---------------- v0.15 mechanisms & signal rescue ---------------- */
  private buildMechanisms15() {
    const vaseMat = new THREE.MeshStandardMaterial({ color: 0x8a9a8c, roughness: 0.35 });
    const vaseSpots: [number, number][] = [[20.6,19.6],[44.6,19.6],[26.6,22.6],[75.6,12.6],[94.6,12.6],[127.6,5.6]];
    for (const [hx, hz] of vaseSpots) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.55, 12), vaseMat);
      body.position.y = 0.28; body.castShadow = true; g.add(body);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.22, 10), vaseMat);
      neck.position.y = 0.66; g.add(neck);
      const pos = new THREE.Vector3(hxToWorld(hx), 0, hzToWorld(hz));
      g.position.copy(pos); this.scene.add(g);
      this.vases.push({ pos, mesh: g, fallen: false });
    }
    // sauna heater switch (outside east wall), bell, signal lamp visuals
    const mkBox = (hx: number, y: number, hz: number, w: number, h: number, d: number, color: number, emissive = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color, roughness: 0.6, emissive, emissiveIntensity: emissive ? 0.8 : 0 }));
      m.position.set(hxToWorld(hx), y, hzToWorld(hz)); m.castShadow = true; this.scene.add(m); return m;
    };
    mkBox(110.4, 1.2, 41.5, 0.25, 0.5, 0.4, 0x7a2e22, 0x330d08); // sauna switch
    mkBox(26.5, 1.7, 42.4, 0.35, 0.45, 0.2, 0xb08a3a, 0x332200); // foyer bell
    mkBox(138.5, 1.1, 17.5, 0.55, 0.8, 0.55, 0x2c3438, 0x0a2a33); // attic signal lamp
    const steam = new THREE.Mesh(new THREE.BoxGeometry(11, 2.2, 9),
      new THREE.MeshBasicMaterial({ color: 0xdfe8e4, transparent: true, opacity: 0, depthWrite: false }));
    steam.position.set(hxToWorld(102.5), 1.2, hzToWorld(41.5)); this.scene.add(steam); this.steam = steam;
    const defs: { kind: string; name: string; x: number; y: number; z: number; color: number }[] = [
      { kind: "map", name: "地图碎片", x: 89.5, y: 0.9, z: 21.5, color: 0xe8dcc0 },
      { kind: "map", name: "地图碎片", x: 102.5, y: 0.9, z: 55.5, color: 0xe8dcc0 },
      { kind: "map", name: "地图碎片", x: 147.5, y: 0.9, z: 87.5, color: 0xe8dcc0 },
      { kind: "can", name: "罐头", x: 15.5, y: 0.9, z: 1.5, color: 0xb8542e },
      { kind: "can", name: "罐头", x: 58.5, y: 0.9, z: 13.5, color: 0xb8542e },
      { kind: "can", name: "罐头", x: 24.5, y: 0.9, z: 53.5, color: 0xb8542e },
      { kind: "signal-battery", name: "信号电池", x: 137.5, y: 0.9, z: 49.5, color: 0x3aa655 },
    ];
    for (const d of defs) {
      const mesh = new THREE.Mesh(
        d.kind === "map" ? new THREE.PlaneGeometry(0.42, 0.32) : new THREE.CylinderGeometry(0.13, 0.13, 0.3, 12),
        new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.5, emissive: d.color, emissiveIntensity: 0.18, side: THREE.DoubleSide }));
      const pos = new THREE.Vector3(hxToWorld(d.x), d.y, hzToWorld(d.z));
      mesh.position.copy(pos); mesh.rotation.set(-0.6, 0.4, 0); mesh.castShadow = true;
      this.scene.add(mesh);
      this.pickups15.push({ kind: d.kind, name: d.name, pos, mesh, taken: false });
    }
  }
  private near15(hx: number, hz: number, r = 1.9) {
    return Math.hypot(hxToWorld(hx) - this.player.pos.x, hzToWorld(hz) - this.player.pos.z) < r;
  }
  private enemyInSauna() {
    const e = this.activeEnemy; if (!e || e.downed || e.state === "dormant") return false;
    const hx = e.pos.x - (2 - 95), hz = e.pos.z - (10 - 95);
    return hx >= 96 && hx <= 110 && hz >= 36 && hz <= 48;
  }
  private prompt15(): string | null {
    for (const p of this.pickups15) if (!p.taken && p.pos.distanceTo(this.player.pos) < 1.8) return `捡${p.name}`;
    if (this.near15(110.4, 41.5)) return this.saunaCd > 0 ? `桑拿加热冷却 ${Math.ceil(this.saunaCd)} 秒` : "加热桑拿房（她在里面才有效）";
    if (this.near15(26.5, 42.4)) return this.bellCd > 0 ? `铃铛冷却 ${Math.ceil(this.bellCd)} 秒` : "摇门厅铃铛引她来";
    if (this.near15(138.5, 17.5, 2.2)) return this.signalT >= 0 ? `信号发送中 ${Math.ceil(this.signalT)} 秒——守在阁楼` : this.signalBattery ? "装信号电池启动信号灯" : "信号灯没电——需要信号电池（秘密区）";
    return null;
  }
  private interact15(): boolean {
    for (const p of this.pickups15) {
      if (!p.taken && p.pos.distanceTo(this.player.pos) < 1.8) {
        p.taken = true; p.mesh.visible = false; this.audio.pickup();
        if (p.kind === "map") { this.mapFrags++; this.toast(`地图碎片 ${this.mapFrags}/3${this.mapFrags >= 3 ? "——拼齐了！HUD 显示她的大致方位" : ""}`); if (this.mapFrags >= 3) this.unlockAchievement("map-complete"); }
        else if (p.kind === "can") { this.cans++; this.toast(`拿到罐头（${this.cans}）——按 V 吃，恢复体力`); }
        else { this.signalBattery = true; this.toast("拿到信号电池——带去阁楼特殊间的信号灯"); }
        this.pushHud(true); return true;
      }
    }
    if (this.near15(110.4, 41.5)) {
      if (this.saunaCd > 0) { this.toast(`桑拿还在冷却 ${Math.ceil(this.saunaCd)} 秒`); return true; }
      const playerHx = this.player.pos.x - (2 - 95), playerHz = this.player.pos.z - (10 - 95);
      if (playerHx >= 96 && playerHx <= 110 && playerHz >= 36 && playerHz <= 48) { this.toast("你还在桑拿房里——先出去再加热！"); return true; }
      if (!this.enemyInSauna()) { this.toast("桑拿房里没人——等她进去再加热，别浪费"); this.audio.click(); return true; }
      this.saunaCd = 90;
      this.activeEnemy!.knockDown(60); this.activeEnemy!.raiseAnger(1);
      this.audio.stinger(0.6); this.vibrate(80);
      this.toast("蒸汽喷涌——她在桑拿房里热晕了，约 60 秒！");
      this.unlockAchievement("sauna-trap"); this.pushHud(true); return true;
    }
    if (this.near15(26.5, 42.4)) {
      if (this.bellCd > 0) { this.toast(`铃铛冷却 ${Math.ceil(this.bellCd)} 秒`); return true; }
      this.bellCd = 30; this.audio.click(); this.audio.stinger(0.35);
      this.activeEnemy?.hearNoise(new THREE.Vector3(hxToWorld(26.5), 0, hzToWorld(42.4)), 40, "decoy");
      this.toast("铃声大作——她会来门厅查，快躲开！");
      if (this.settings.subtitles) this.showSubtitle("门厅铃铛响了");
      this.pushHud(true); return true;
    }
    if (this.near15(138.5, 17.5, 2.2)) {
      if (this.signalT >= 0) { this.toast(`信号发送中，还剩 ${Math.ceil(this.signalT)} 秒——守在阁楼别走远`); return true; }
      if (!this.signalBattery) { this.toast("信号灯没电——信号电池在秘密区隐藏柜间"); this.audio.click(); return true; }
      this.signalBattery = false; this.signalT = 20;
      this.audio.stinger(0.5);
      this.toast("信号灯亮了——守在阁楼 20 秒，信号声会引她来！");
      this.activeEnemy?.hearNoise(this.player.pos.clone(), 30);
      this.pushHud(true); return true;
    }
    return false;
  }
  private compassHint(): string {
    if (this.mapFrags < 3) return "";
    const e = this.activeEnemy;
    if (!e || e.downed || e.state === "dormant" || e.state === "chase") return " · 🗺她：—";
    const dx = e.pos.x - this.player.pos.x, dz = e.pos.z - this.player.pos.z;
    const d = Math.hypot(dx, dz);
    const dir = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? "东" : "西") : (dz > 0 ? "南" : "北");
    const band = d < 10 ? "很近" : d < 22 ? "不远" : "远";
    return ` · 🗺她在${dir}边·${band}`;
  }
  private updateMechanisms15(dt: number) {
    this.saunaCd = Math.max(0, this.saunaCd - dt);
    this.bellCd = Math.max(0, this.bellCd - dt);
    if (this.steam) {
      const m = this.steam.material as THREE.MeshBasicMaterial;
      m.opacity += ((this.saunaCd > 82 ? 0.32 : 0) - m.opacity) * Math.min(1, dt * 2);
    }
    if (this.foodBoostT > 0) {
      this.foodBoostT -= dt;
      this.player.stamina = Math.min(1, this.player.stamina + dt * 0.25);
    }
    // vases: non-sneaking brush = crash noise
    if (!this.hiding.active && !this.player.sneaking && this.player.speed > 0.6) {
      for (const v of this.vases) {
        if (!v.fallen && Math.hypot(v.pos.x - this.player.pos.x, v.pos.z - this.player.pos.z) < 0.55) {
          v.fallen = true; v.mesh.rotation.z = Math.PI / 2.2; v.mesh.position.y = -0.15;
          this.audio.click(); this.audio.stinger(0.4);
          this.activeEnemy?.hearNoise(this.player.pos.clone(), 18);
          this.toast("碰倒花瓶了——碎响引她注意，潜行能避开");
          this.pushHud(true);
        }
      }
    }
    // signal rescue: stay in attic zone, leaving pauses
    if (this.signalT >= 0) {
      const zone = this.level.zoneOfWorld(this.player.pos.x, this.player.pos.z);
      if (zone === "attic") {
        const before = Math.ceil(this.signalT);
        this.signalT -= dt;
        if (Math.ceil(this.signalT) !== before && Math.ceil(this.signalT) % 5 === 0) {
          this.activeEnemy?.hearNoise(new THREE.Vector3(hxToWorld(138.5), 0, hzToWorld(17.5)), 26);
          if (this.settings.subtitles) this.showSubtitle(`信号发送中 ${Math.ceil(this.signalT)} 秒`);
        }
        if (this.signalT <= 0) { this.signalT = -1; this.winEscape("你获救了——信号求救"); }
      }
    }
  }

  /* ---------------- v0.16 staging / decoy / escalation / quiet search ---------------- */
  /** v0.16 day escalation: capped, announced, recomputed from base (never compounds) */
  private applyDayEscalation(e: Enemy) {
    const nm = this.mode.id === "nightmare";
    const d = Math.min(4, Math.max(0, this.day - 1));
    e.chaseMult = this.difficulty.chaseMult * (nm ? 1.08 : 1) * (1 + Math.min(0.08, 0.02 * d));
    e.hearMult = this.difficulty.hearMult * (nm ? 1.3 : 1) * (1 + Math.min(0.2, 0.05 * d));
    e.noticeMult = this.difficulty.noticeMult * (nm ? 1.15 : 1) * (1 + Math.min(0.12, 0.03 * d));
    e.downedSeconds = Math.max(15, this.difficulty.downedSeconds - (nm ? 15 : 0) - 2 * d);
  }
  private buildStaging16() {
    // own procedural crates hugging walls beside three exits (visual only, no blocking)
    const spots: [string, number, number][] = [
      ["大门", 24.5, 40.5], ["棚屋", 26.0, 55.0], ["管道", 100.0, 59.0],
    ];
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6f47, roughness: 0.95 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x5d4630, roughness: 0.95 });
    for (const [label, hx, hz] of spots) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.62, 0.9), wood);
      body.position.y = 0.31; body.castShadow = true; g.add(body);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.1, 0.98), dark);
      lid.position.y = 0.67; lid.castShadow = true; g.add(lid);
      for (const ry of [0.14, 0.5]) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.08, 0.94), dark);
        band.position.y = ry; g.add(band);
      }
      const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.11),
        new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xcc8822, emissiveIntensity: 0.9, roughness: 0.3 }));
      marker.position.y = 1.05; marker.visible = false; g.add(marker);
      const pos = new THREE.Vector3(hxToWorld(hx), 0, hzToWorld(hz));
      g.position.copy(pos); this.scene.add(g);
      this.stageCrates.push({ label, pos, stored: [], marker });
    }
  }
  private nearCrate() {
    for (const c of this.stageCrates)
      if (Math.hypot(c.pos.x - this.player.pos.x, c.pos.z - this.player.pos.z) < 1.8) return c;
    return null;
  }
  private lastHeldTool(): string | null {
    const arr = [...this.tools];
    return arr.length ? arr[arr.length - 1] : null;
  }
  private prompt16(): string | null {
    if (this.searchChannel) {
      const pct = Math.round((1 - this.searchChannel.t / this.searchChannel.total) * 100);
      return `安静搜寻中 ${pct}%——保持潜行，别走远`;
    }
    for (const d of this.droppedTools)
      if (Math.hypot(d.pos.x - this.player.pos.x, d.pos.z - this.player.pos.z) < 1.7)
        return `捡回${TOOL_NAMES[d.tool]}`;
    const c = this.nearCrate();
    if (!c) return null;
    const inside = c.stored.length ? c.stored.map((t) => TOOL_NAMES[t]).join("、") : "空";
    const held = this.lastHeldTool();
    if (held && c.stored.length < 3) return `暂存箱[${c.label}]：存入${TOOL_NAMES[held]}（箱内：${inside}）`;
    if (c.stored.length) return `暂存箱[${c.label}]：取出${TOOL_NAMES[c.stored[c.stored.length - 1]]}（箱内：${inside}）`;
    return `暂存箱[${c.label}]空——带工具来存，出口开锁前先分段运到`;
  }
  private interact16(): boolean {
    for (let i = 0; i < this.droppedTools.length; i++) {
      const d = this.droppedTools[i];
      if (Math.hypot(d.pos.x - this.player.pos.x, d.pos.z - this.player.pos.z) < 1.7) {
        this.droppedTools.splice(i, 1);
        this.scene.remove(d.mesh);
        this.tools.add(d.tool);
        this.audio.pickup();
        this.toast(`捡回${TOOL_NAMES[d.tool]}`);
        this.pushHud(true);
        return true;
      }
    }
    const c = this.nearCrate();
    if (!c) return false;
    const held = this.lastHeldTool();
    if (held && c.stored.length < 3) {
      this.tools.delete(held);
      c.stored.push(held);
      c.marker.visible = true;
      this.audio.click();
      this.toast(`${TOOL_NAMES[held]}存进${c.label}暂存箱（${c.stored.length}/3）——空手回来按 E 取`);
    } else if (c.stored.length) {
      const tool = c.stored.pop()!;
      this.tools.add(tool);
      c.marker.visible = c.stored.length > 0;
      this.audio.pickup();
      this.toast(`从${c.label}暂存箱取出${TOOL_NAMES[tool]}`);
    } else {
      this.toast(c.stored.length >= 3 ? "暂存箱满了（3/3）" : "暂存箱空——把工具带过来存，省得来回跑");
      this.audio.click();
    }
    this.pushHud(true);
    return true;
  }
  /** v0.16 drop held tool as a controlled-noise decoy (sneak = gentle, quiet) */
  private dropHeldTool() {
    if (this.dropCd > 0 || this.hiding.active) return;
    const tool = this.lastHeldTool();
    if (!tool) { this.toast("手里没有工具可丢——丢工具落地声能引她来查"); return; }
    this.dropCd = 1;
    this.tools.delete(tool);
    const dir = this.player.camera.getWorldDirection(this.vCamDir);
    const pos = new THREE.Vector3(
      this.player.pos.x + dir.x * 0.8, 0, this.player.pos.z + dir.z * 0.8);
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffcc66, emissive: 0xaa7711, emissiveIntensity: 0.55, roughness: 0.4, metalness: 0.5 });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.55), mat);
    bar.position.y = 0.06; bar.rotation.y = Math.random() * Math.PI; g.add(bar);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.16), mat);
    head.position.set(0.1, 0.07, 0.24); g.add(head);
    g.position.copy(pos); this.scene.add(g);
    this.droppedTools.push({ tool, pos, mesh: g });
    const quiet = this.player.sneaking || this.hasTowel;
    this.audio.click(); if (!quiet) this.audio.stinger(0.35);
    this.activeEnemy?.hearNoise(pos.clone(), quiet ? 5 : 18, "decoy");
    this.toast(quiet
      ? this.hasTowel&&!this.player.sneaking?`毛巾包着${TOOL_NAMES[tool]}轻轻放下——软面落点没声，走近按 E 捡回`:`轻轻放下${TOOL_NAMES[tool]}——几乎没声，走近按 E 捡回`
      : `${TOOL_NAMES[tool]}咣当落地——她会来查这里，快躲开，之后按 E 捡回`);
    if (!quiet && this.settings.subtitles) this.showSubtitle("工具落地的咣当声");
    this.pushHud(true);
  }
  private haveTool(t: string): boolean {
    return this.tools.has(t) || this.stageCrates.some((c) => c.stored.includes(t));
  }
  /** v0.16 route checklist for HUD pack line (staged counts as ready) */
  private routeChecklist(): string {
    const mark = (t: string) => (this.haveTool(t) ? "✓" : "○");
    const totalLocks = this.mode.id === "extra" || this.mode.id === "nightmare" ? 4 : 3;
    const sig = this.signalT >= 0 ? `发送${Math.ceil(this.signalT)}秒` : this.signalBattery ? "✓电池" : "○电池";
    return ` · 🧭大门锁${totalLocks - this.items.locksLeft.length}/${totalLocks}` +
      ` 管道${mark("crowbar")}撬${mark("brass-key")}钥` +
      ` 棚屋${mark("bolt-cutters")}钳 修车${this.carInstalled.size}/3 信号${sig} 井口${this.wellReady?"✓绞盘":(this.hasRope?"✓绳":"○绳")+(this.hasCrank?"✓柄":"○柄")}`;
  }
  private stagingLine(): string {
    const short: Record<string, string> = {
      "brass-key": "钥匙", "bolt-cutters": "断线钳", crowbar: "撬棍", screwdriver: "螺丝刀",
      gasoline: "汽油", "spark-plug": "火花塞", "car-key": "车钥匙",
    };
    return " · 📦" + this.stageCrates.map((c) =>
      `${c.label}:${c.stored.length ? c.stored.map((t) => short[t] ?? t).join("+") : "—"}`).join(" ");
  }
  private lootDrawer(drawer: { pos: THREE.Vector3; loot: string; searched: boolean; mesh: THREE.Mesh }, quiet: boolean) {
    drawer.searched = true;
    drawer.mesh.position.y = 0.3;
    this.audio.creak("wardrobe");
    if (!quiet) this.activeEnemy?.hearNoise(this.player.pos, 7);
    const pre = quiet ? "安静搜到：" : "";
    if (drawer.loot === "battery") { this.player.battery = 1; this.toast(`${pre}抽屉里有电池——手电回满`); }
    else if (drawer.loot === "ammo") { const r = Math.random(); if (r < 0.55) { this.weapons.addAmmo(AMMO_PER_BOX); this.toast(`${pre}抽屉里有子弹`); } else if (r < 0.8) { this.weapons.addPool("darts", 1); this.toast(`${pre}抽屉里有麻醉镖`); } else { this.weapons.addPool("shells", 1); this.toast(`${pre}抽屉里有霰弹`); } }
    else { this.notesFound++; this.toast(`${pre}抽屉里有纸条：「楼梯响的时候，她在换层。」`); }
    this.pushHud(true);
  }
  private update16(dt: number) {
    this.dropCd = Math.max(0, this.dropCd - dt);
    for (const c of this.stageCrates)
      if (c.marker.visible) c.marker.rotation.y += dt * 2.4;
    const ch = this.searchChannel;
    if (!ch) return;
    const near = Math.hypot(ch.drawer.pos.x - this.player.pos.x, ch.drawer.pos.z - this.player.pos.z) < 2.3;
    if (!this.player.sneaking || !near || this.hiding.active) {
      this.searchChannel = null;
      this.toast("安静搜寻中断——保持潜行、别走远才能无声搜");
      this.pushHud(true);
      return;
    }
    ch.t -= dt;
    if (ch.t <= 0) {
      this.searchChannel = null;
      this.lootDrawer(ch.drawer, true);
    }
  }

  /* ---------------- v0.17 benchmark mechanisms (own geometry/names) ---------------- */
  private build17() {
    const mk = (hx: number, y: number, hz: number, geo: THREE.BufferGeometry, color: number, emissive = 0.16) => {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.55, emissive: color, emissiveIntensity: emissive }));
      m.position.set(hxToWorld(hx), y, hzToWorld(hz)); m.castShadow = true; this.scene.add(m); return m;
    };
    const defs: { kind: string; name: string; x: number; y: number; z: number; color: number; geo: THREE.BufferGeometry }[] = [
      { kind: "hammer", name: "锤子", x: 4.5, y: 1.05, z: 2.5, color: 0xc0c8d0, geo: new THREE.BoxGeometry(0.34, 0.12, 0.14) },
      { kind: "board", name: "木板", x: 10.5, y: 0.5, z: 3.5, color: 0xa87c4f, geo: new THREE.BoxGeometry(1.5, 0.08, 0.28) },
      { kind: "board", name: "木板", x: 54.5, y: 0.5, z: 15.5, color: 0xa87c4f, geo: new THREE.BoxGeometry(1.5, 0.08, 0.28) },
      { kind: "scissors", name: "剪刀", x: 55.5, y: 0.95, z: 8.5, color: 0xd8dee6, geo: new THREE.ConeGeometry(0.09, 0.42, 8) },
      { kind: "melon", name: "老冬瓜", x: 20.5, y: 1.15, z: 1.8, color: 0x5d8a4a, geo: new THREE.SphereGeometry(0.3, 14, 10) },
      { kind: "doll", name: "布玩偶", x: 54.5, y: 0.8, z: 24.5, color: 0xc46a7a, geo: new THREE.SphereGeometry(0.22, 12, 10) },
      { kind: "fuse", name: "保险丝", x: 54.5, y: 0.9, z: 13.5, color: 0xe8b13a, geo: new THREE.CylinderGeometry(0.07, 0.07, 0.3, 10) },
    ];
    for (const d of defs) {
      const mesh = mk(d.x, d.y, d.z, d.geo, d.color);
      if (d.kind === "melon") mesh.scale.set(1.25, 0.85, 0.9);
      this.pickups17.push({ kind: d.kind, name: d.name, pos: mesh.position.clone(), mesh, taken: false });
    }
    // stations: cutter bench (workshop), attic chest, study phone, foyer painting, backyard wire, fuse box
    mk(2.0, 0.55, 4.0, new THREE.BoxGeometry(1.5, 1.1, 0.8), 0x6a6f76, 0.05);
    mk(2.0, 1.35, 4.0, new THREE.BoxGeometry(1.3, 0.08, 0.1), 0xb8c0c8, 0.1);
    mk(140.5, 0.4, 14.5, new THREE.BoxGeometry(1.1, 0.8, 0.8), 0x7a5a34, 0.06);
    mk(32.5, 0.95, 1.5, new THREE.BoxGeometry(0.42, 0.22, 0.34), 0x2e2e34, 0.12);
    mk(26.5, 0.95, 24.5, new THREE.BoxGeometry(0.42, 0.22, 0.34), 0x2e2e34, 0.12);
    mk(20.8, 1.7, 30.5, new THREE.BoxGeometry(0.12, 1.5, 1.1), 0x8a6a3a, 0.08);
    mk(18.5, 0.8, 57.5, new THREE.BoxGeometry(0.1, 1.6, 2.2), 0x9aa2aa, 0.05);
    mk(71.0, 1.3, 55.5, new THREE.BoxGeometry(0.25, 0.9, 0.7), 0x3a4a52, 0.12);
    // sealable doorways (boards visual, hidden until sealed)
    const sealDefs: [string, number, number][] = [["起始卧室门", 75.5, 12.5], ["厨房门", 20.5, 8.0], ["书房门", 32.5, 11.5]];
    for (const [label, hx, hz] of sealDefs) {
      const g = new THREE.Group();
      const wood = new THREE.MeshStandardMaterial({ color: 0xa87c4f, roughness: 0.9 });
      for (const [y, rz] of [[0.7, 0.35], [1.3, -0.3], [1.9, 0.15]] as [number, number][]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.3, 0.08), wood);
        b.position.y = y; b.rotation.z = rz; b.castShadow = true; g.add(b);
      }
      const pos = new THREE.Vector3(hxToWorld(hx), 0, hzToWorld(hz));
      g.position.copy(pos); g.visible = false; this.scene.add(g);
      this.sealSpots.push({ label, pos, sealed: false, mesh: g, breakT: 0 });
    }
  }
  private near17(hx: number, hz: number, r = 1.9) {
    return Math.hypot(hxToWorld(hx) - this.player.pos.x, hzToWorld(hz) - this.player.pos.z) < r;
  }
  private line17(): string {
    const bits: string[] = [];
    if (this.hasHammer) bits.push("🔨锤子");
    if (this.boards) bits.push(`🪵木板${this.boards}`);
    if (this.hasScissors) bits.push("✂剪刀");
    if (this.hasMelon) bits.push("🍈冬瓜");
    if (this.atticKey && !this.chestOpened) bits.push("🗝阁楼小钥匙");
    if (this.hasDoll) bits.push("🧸玩偶[Y]");
    if (this.dollPlaced) bits.push("🧸玩偶已放哨");
    if (this.hasFuse) bits.push("🔌保险丝");
    if (this.powerOn) bits.push("💡已来电");
    return bits.length ? " · " + bits.join(" ") : "";
  }
  private prompt17(): string | null {
    for (const p of this.pickups17) if (!p.taken && p.pos.distanceTo(this.player.pos) < 1.8) return `捡${p.name}`;
    if (this.dollPlaced && this.dollPlaced.pos.distanceTo(this.player.pos) < 1.7) return "收回布玩偶";
    for (const sp of this.sealSpots) {
      if (sp.pos.distanceTo(this.player.pos) < 2.0) {
        if (sp.sealed) return `拆掉${sp.label}的木板`;
        return this.hasHammer && this.boards > 0 ? `钉木板封住${sp.label}（拖她）` : `封${sp.label}需要锤子+木板`;
      }
    }
    if (this.near17(2.0, 4.0, 2.1)) return this.hasMelon ? "把老冬瓜放上铡台切开" : "铡台——冬瓜里好像藏着东西（厨房找冬瓜）";
    if (this.near17(140.5, 14.5, 2.1)) return this.chestOpened ? "阁楼箱子已开" : this.atticKey ? "用阁楼小钥匙开箱" : "阁楼箱子锁着——小钥匙藏在冬瓜里";
    if (this.near17(32.5, 1.5)) return this.phoneCd > 0 ? `座机冷却 ${Math.ceil(this.phoneCd)} 秒` : "拨座机——玄关那台会响引她去";
    if (this.near17(20.8, 30.5)) return this.paintingOpened ? "画像后的暗格已空" : "推开玄关画像看看";
    if (this.near17(18.5, 57.5)) return this.wireCut ? "铁丝网已剪开" : this.hasScissors ? "剪开后院铁丝网" : "铁丝网封着井口——需要剪刀（缝纫间）";
    if (this.near17(71.0, 55.5)) return this.powerOn ? "配电箱运转中——全屋来电" : this.hasFuse ? "装保险丝恢复供电" : "配电箱缺保险丝（储藏室）";
    return null;
  }
  private interact17(): boolean {
    for (const p of this.pickups17) {
      if (!p.taken && p.pos.distanceTo(this.player.pos) < 1.8) {
        p.taken = true; p.mesh.visible = false; this.audio.pickup();
        if (p.kind === "hammer") { this.hasHammer = true; this.toast("拿到锤子——配木板能钉封一扇门拖住她"); }
        else if (p.kind === "board") { this.boards++; this.toast(`拿到木板（${this.boards}）——去起始卧室/厨房/书房门口钉封`); }
        else if (p.kind === "scissors") { this.hasScissors = true; this.toast("拿到剪刀——能剪后院井口的铁丝网"); }
        else if (p.kind === "melon") { this.hasMelon = true; this.toast("抱起老冬瓜——里面晃着响，带去工坊铡台切开"); }
        else if (p.kind === "doll") { this.hasDoll = true; this.toast("拿到布玩偶——按 Y/玩偶按钮放下放哨，她靠近会吱声警告"); }
        else { this.hasFuse = true; this.toast("拿到保险丝——带去地下走廊配电箱装上，全屋来电"); }
        this.pushHud(true); return true;
      }
    }
    if (this.dollPlaced && this.dollPlaced.pos.distanceTo(this.player.pos) < 1.7) {
      this.scene.remove(this.dollPlaced.mesh); this.dollPlaced = null; this.hasDoll = true;
      this.audio.pickup(); this.toast("收回布玩偶"); this.pushHud(true); return true;
    }
    for (const sp of this.sealSpots) {
      if (sp.pos.distanceTo(this.player.pos) < 2.0) {
        if (sp.sealed) {
          sp.sealed = false; sp.mesh.visible = false; this.boards++;
          this.audio.creak("wardrobe"); this.toast(`拆下${sp.label}的木板（木板${this.boards}）`);
        } else if (this.hasHammer && this.boards > 0) {
          this.boards--; sp.sealed = true; sp.breakT = 0; sp.mesh.visible = true;
          this.audio.stinger(0.45); this.vibrate(60);
          this.activeEnemy?.hearNoise(sp.pos.clone(), 16);
          this.toast(`钉封${sp.label}——钉子声引她注意，但她得砸开才能过`);
          this.unlockAchievement("board-seal");
        } else { this.toast(`封${sp.label}需要锤子+木板（锤子工坊、木板车库/储藏室）`); this.audio.click(); }
        this.pushHud(true); return true;
      }
    }
    if (this.near17(2.0, 4.0, 2.1)) {
      if (!this.hasMelon) { this.toast("铡台空着——厨房的老冬瓜里好像藏着东西"); this.audio.click(); return true; }
      this.hasMelon = false; this.atticKey = true;
      this.audio.stinger(0.5); this.vibrate(70);
      this.activeEnemy?.hearNoise(this.player.pos.clone(), 12);
      this.toast("铡开冬瓜——里面藏着阁楼小钥匙！去阁楼特殊间开箱");
      this.unlockAchievement("melon-key"); this.pushHud(true); return true;
    }
    if (this.near17(140.5, 14.5, 2.1)) {
      if (this.chestOpened) { this.toast("阁楼箱子已经开过了"); return true; }
      if (!this.atticKey) { this.toast("箱子锁着——小钥匙藏在厨房冬瓜里，工坊铡台切开"); this.audio.click(); return true; }
      this.chestOpened = true; this.sprays++; this.freezeTraps++; this.bandages++;
      this.audio.pickup(); this.toast("开箱：喷雾+1、冰冻陷阱+1、绷带+1");
      this.pushHud(true); return true;
    }
    if (this.near17(32.5, 1.5)) {
      if (this.phoneCd > 0) { this.toast(`座机冷却 ${Math.ceil(this.phoneCd)} 秒`); return true; }
      this.phoneCd = 60; this.phoneRingT = 3;
      this.audio.click(); this.toast("拨通了——3 秒后玄关座机响，她会去玄关查");
      this.pushHud(true); return true;
    }
    if (this.near17(20.8, 30.5)) {
      if (this.paintingOpened) { this.toast("画像后的暗格已经空了"); return true; }
      this.paintingOpened = true; this.clocks++; this.cans++;
      this.audio.creak("wardrobe");
      this.activeEnemy?.hearNoise(this.player.pos.clone(), 10);
      this.toast("推开画像——暗格里有闹钟+罐头，推画像的声响引她注意");
      this.pushHud(true); return true;
    }
    if (this.near17(18.5, 57.5)) {
      if (this.wireCut) { this.toast("铁丝网已经剪开了"); return true; }
      if (!this.hasScissors) { this.toast("铁丝网封着井口——剪刀在缝纫间"); this.audio.click(); return true; }
      this.wireCut = true; this.freezeTraps++; this.cans++;
      this.audio.pickup(); this.toast("剪开铁丝网——井口边藏着冰冻陷阱+罐头");
      this.pushHud(true); return true;
    }
    if (this.near17(71.0, 55.5)) {
      if (this.powerOn) { this.toast("配电箱运转中，全屋来电"); return true; }
      if (!this.hasFuse) { this.toast("配电箱缺保险丝——储藏室找找"); this.audio.click(); return true; }
      this.hasFuse = false; this.powerOn = true;
      this.audio.stinger(0.55); this.vibrate(80);
      this.activeEnemy?.hearNoise(this.player.pos.clone(), 18);
      this.toast("装上保险丝——全屋灯光变亮，合闸声引她来地下室查");
      this.unlockAchievement("power-on"); this.pushHud(true); return true;
    }
    return false;
  }
  private placeDoll() {
    if (!this.hasDoll || this.dollPlaced) { this.toast(this.dollPlaced ? "玩偶已在放哨——走近按互动收回" : "没有布玩偶——婴儿房找找"); return; }
    this.hasDoll = false;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xc46a7a, roughness: 0.8, emissive: 0xc46a7a, emissiveIntensity: 0.15 }));
    body.position.y = 0.24; body.castShadow = true; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xe8d8c8, roughness: 0.8 }));
    head.position.y = 0.55; g.add(head);
    const dir = this.player.camera.getWorldDirection(this.vCamDir);
    const pos = new THREE.Vector3(this.player.pos.x + dir.x * 0.9, 0, this.player.pos.z + dir.z * 0.9);
    g.position.copy(pos); this.scene.add(g);
    this.dollPlaced = { pos, mesh: g, cd: 0 };
    this.audio.click(); this.toast("布玩偶放哨——她靠近 9 米内会吱声警告你");
    this.pushHud(true);
  }
  private update17(dt: number) {
    this.phoneCd = Math.max(0, this.phoneCd - dt);
    if (this.phoneRingT >= 0) {
      this.phoneRingT -= dt;
      if (this.phoneRingT < 0) {
        const ringPos = new THREE.Vector3(hxToWorld(26.5), 0, hzToWorld(24.5));
        this.audio.stinger(0.5);
        this.activeEnemy?.hearNoise(ringPos, 42, "decoy");
        this.toast("玄关座机响了——她去玄关查了");
        if (this.settings.subtitles) this.showSubtitle("玄关座机铃声");
        this.pushHud(true);
      }
    }
    // doll sentry squeak
    const doll = this.dollPlaced;
    if (doll) {
      doll.cd = Math.max(0, doll.cd - dt);
      doll.mesh.rotation.y += dt * 0.6;
      const e = this.activeEnemy;
      if (e && !e.downed && e.state !== "dormant" && doll.cd <= 0 && e.pos.distanceTo(doll.pos) < 9) {
        doll.cd = 20;
        this.audio.stinger(0.3); this.vibrate(50);
        const dx = e.pos.x - this.player.pos.x, dz = e.pos.z - this.player.pos.z;
        const dir = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? "东" : "西") : (dz > 0 ? "南" : "北");
        this.toast(`布玩偶吱了一声——她在${dir}边 9 米内！`);
        if (this.settings.subtitles) this.showSubtitle("玩偶吱声警告");
        this.pushHud(true);
      }
    }
    // sealed boards: she must smash through (rooted, loud, angry), then board breaks
    const e = this.activeEnemy;
    if (e && !e.downed && e.state !== "dormant") {
      for (const sp of this.sealSpots) {
        if (!sp.sealed) continue;
        if (e.pos.distanceTo(sp.pos) < 2.2 && e.state !== "roam") {
          sp.breakT += dt;
          e.stun(0.35);
          if (sp.breakT > 0.4 && sp.breakT - dt <= 0.4) {
            this.audio.stinger(0.6); this.vibrate(70);
            this.toast(`她在砸${sp.label}的木板——约 6 秒砸开，快跑！`);
            if (this.settings.subtitles) this.showSubtitle("砸木板声");
          }
          if (sp.breakT >= 6) {
            sp.sealed = false; sp.mesh.visible = false; sp.breakT = 0;
            e.raiseAnger(1); this.audio.stinger(0.7);
            this.toast(`${sp.label}的木板被她砸开了——她更生气了`);
            this.pushHud(true);
          }
        } else if (sp.breakT > 0) sp.breakT = Math.max(0, sp.breakT - dt * 0.5);
      }
    }
  }

  /* ---------------- v0.18 mechanisms (own geometry/names) ---------------- */
  private build18() {
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.55,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"rope",name:"粗麻绳",x:8.5,y:0.7,z:15.5,color:0xb59a68,geo:new THREE.TorusGeometry(0.32,0.09,8,20)},
      {kind:"crank",name:"绞盘摇柄",x:132.5,y:0.9,z:8.5,color:0x8a929c,geo:new THREE.BoxGeometry(0.5,0.09,0.09)},
      {kind:"lamp",name:"煤油灯",x:18.5,y:0.95,z:5.5,color:0xffb84d,geo:new THREE.CylinderGeometry(0.16,0.2,0.42,12)},
      {kind:"oil",name:"煤油壶",x:58.5,y:0.8,z:10.5,color:0x7a4a22,geo:new THREE.CylinderGeometry(0.18,0.22,0.45,12)},
      {kind:"skeleton",name:"万能钥匙",x:94.5,y:0.95,z:24.5,color:0xffd76a,geo:new THREE.BoxGeometry(0.34,0.06,0.12)},
      {kind:"adrenaline",name:"肾上腺素",x:44.5,y:0.95,z:5.5,color:0xe84a5a,geo:new THREE.CylinderGeometry(0.06,0.06,0.34,10)},
      {kind:"adrenaline",name:"肾上腺素",x:102.5,y:0.95,z:38.5,color:0xe84a5a,geo:new THREE.CylinderGeometry(0.06,0.06,0.34,10)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color); this.pickups18.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    // stations: well winch frame, gramophone, gas stove, sewer valve
    mk(16.5,1.0,57.5,new THREE.BoxGeometry(0.18,2.0,0.18),0x6a5136,0.05);
    mk(20.5,1.0,57.5,new THREE.BoxGeometry(0.18,2.0,0.18),0x6a5136,0.05);
    mk(18.5,1.95,57.5,new THREE.CylinderGeometry(0.14,0.14,4.0,10),0x8a6a44,0.05).rotation.z=Math.PI/2;
    mk(44.5,0.55,22.5,new THREE.BoxGeometry(0.9,1.1,0.9),0x5d4030,0.06);
    this.gramDisc=mk(44.5,1.16,22.5,new THREE.CylinderGeometry(0.38,0.38,0.04,24),0x1c1c20,0.1);
    mk(44.9,1.45,22.1,new THREE.ConeGeometry(0.32,0.55,16),0xb08a3a,0.12);
    mk(17.5,0.55,1.5,new THREE.BoxGeometry(1.1,1.1,0.8),0x3c4148,0.06);
    mk(17.5,1.14,1.5,new THREE.CylinderGeometry(0.3,0.3,0.05,16),0x22262c,0.1);
    mk(131.5,1.1,77.5,new THREE.TorusGeometry(0.42,0.07,8,20),0xa83a2e,0.18);
    this.lampLight=new THREE.PointLight(0xffb45e,0,11,1.6); this.scene.add(this.lampLight);
  }
  private line18():string{
    const b:string[]=[];
    if(this.hasRope)b.push("🪢麻绳"); if(this.hasCrank)b.push("🎡摇柄");
    if(this.wellReady)b.push(this.wellT>=0?`井口摇${Math.ceil(this.wellT)}秒`:"井口绞盘就绪");
    if(this.hasLamp)b.push(`🏮煤油灯${this.lampOn?"亮":"灭"}${Math.ceil(this.lampOil)}秒[U]`);
    if(this.skeletonKeys)b.push(`🗝万能钥匙${this.skeletonKeys}`);
    if(this.adrenaline)b.push(`💉肾上腺${this.adrenaline}[B]`);
    if(this.adrenalineT>0)b.push(`💨加速${Math.ceil(this.adrenalineT)}秒`);
    if(this.gramT>0)b.push(`📻留声机${Math.ceil(this.gramT)}秒`);
    if(this.valveT>0)b.push(`🌊放水${Math.ceil(this.valveT)}秒`);
    if(this.gasT>0)b.push(`🔥燃气布好${Math.ceil(this.gasT)}秒`);
    return b.length?" · "+b.join(" "):"";
  }
  private prompt18():string|null{
    for(const p of this.pickups18) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(18.5,57.5,2.3)) return this.wellT>=0?`摇绞盘中 ${Math.ceil(this.wellT)} 秒——别走远`:this.wellReady?"摇井口绞盘降下去逃出（8秒，声响引她）":(this.hasRope&&this.hasCrank)?"把麻绳和摇柄装上井口绞盘":`井口绞盘缺${this.hasRope?"":"麻绳(车库)"}${this.hasCrank?"":"摇柄(阁楼)"}`;
    if(this.near17(44.5,22.5,2.1)) return this.gramBroken?"留声机被她砸坏了——过天修好":this.gramT>0?"留声机在唱——她会来客厅":this.gramCd>0?`留声机上弦冷却 ${Math.ceil(this.gramCd)} 秒`:"摇留声机——唱片声把她引到客厅";
    if(this.near17(17.5,1.5,2.1)) return this.gasUsed?"燃气灶爆燃过了——过天复原":this.gasT>0?`燃气已布好 ${Math.ceil(this.gasT)} 秒——她进厨房就爆燃，快躲远`:"打开燃气灶布气（她进厨房爆燃放倒，你别站近）";
    if(this.near17(131.5,77.5,2.2)) return this.valveT>0?`水阀放水中 ${Math.ceil(this.valveT)} 秒——蜘蛛游不动`:"拧下水道水阀放水（蜘蛛减速45秒）";
    if(this.skeletonKeys>0&&this.items.locksLeft.length>0&&this.level.exit.doorPos.distanceTo(this.player.pos)<2.4){
      const first=DOOR_LOCKS.find(l=>this.items.locksLeft.includes(l.id));
      if(first&&!this.tools.has(first.tool)) return `用万能钥匙开${first.name}（一次性）`;
    }
    return null;
  }
  private interact18():boolean{
    for(const p of this.pickups18){
      if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
        p.taken=true;p.mesh.visible=false;this.audio.pickup();
        if(p.kind==="rope"){this.hasRope=true;this.toast("拿到粗麻绳——配阁楼摇柄装井口绞盘");}
        else if(p.kind==="crank"){this.hasCrank=true;this.toast("拿到绞盘摇柄——配车库麻绳装井口绞盘");}
        else if(p.kind==="lamp"){this.hasLamp=true;this.toast("拿到煤油灯——按 U/煤油灯按钮开关，不耗手电但灯亮她更容易察觉");}
        else if(p.kind==="oil"){this.lampOil=Math.min(360,this.lampOil+180);this.toast(`煤油加满——灯油 ${Math.ceil(this.lampOil)} 秒`);}
        else if(p.kind==="skeleton"){this.skeletonKeys++;this.toast("拿到万能钥匙——大门任意一道锁一次性打开（有对应工具时不浪费）");}
        else {this.adrenaline++;this.toast(`拿到肾上腺素（${this.adrenaline}）——按 B/肾上腺按钮，12秒加速`);}
        this.pushHud(true);return true;
      }
    }
    if(this.near17(18.5,57.5,2.3)){
      if(this.wellT>=0){this.toast("正在摇绞盘——别走远");return true;}
      if(!this.wellReady){
        if(this.hasRope&&this.hasCrank){this.hasRope=false;this.hasCrank=false;this.wellReady=true;this.audio.creak("wardrobe");this.toast("绞盘装好了——再按互动摇 8 秒降进井底暗道逃出");}
        else {this.toast(`绞盘缺件：${this.hasRope?"":"麻绳在车库 "}${this.hasCrank?"":"摇柄在阁楼"}`);this.audio.click();}
        this.pushHud(true);return true;
      }
      this.wellT=8;this.audio.stinger(0.4);this.toast("开始摇绞盘——吱呀声会引她来后院，守住 8 秒！");
      this.activeEnemy?.hearNoise(this.player.pos.clone(),20,"decoy");
      this.pushHud(true);return true;
    }
    if(this.near17(44.5,22.5,2.1)){
      if(this.gramBroken){this.toast("留声机被砸坏了，过天修好");return true;}
      if(this.gramT>0){this.toast("留声机正在唱");return true;}
      if(this.gramCd>0){this.toast(`留声机冷却 ${Math.ceil(this.gramCd)} 秒`);return true;}
      this.gramT=14;this.gramPulse=0;this.audio.stinger(0.45);
      this.toast("留声机唱起来了——她会来客厅查，快从另一边绕走");
      if(this.settings.subtitles)this.showSubtitle("留声机唱片声");
      this.pushHud(true);return true;
    }
    if(this.near17(17.5,1.5,2.1)){
      if(this.gasUsed){this.toast("燃气灶爆燃过了，过天复原");return true;}
      if(this.gasT>0){this.toast("燃气已经布好了，快躲远");return true;}
      this.gasT=25;this.audio.click();this.toast("燃气布好了——25 秒内她进厨房灶边就爆燃放倒，你别站近！");
      this.pushHud(true);return true;
    }
    if(this.near17(131.5,77.5,2.2)){
      if(this.valveT>0){this.toast("水阀正在放水");return true;}
      this.valveT=45;this.audio.stinger(0.5);this.vibrate(60);
      let loot="";
      if(!this.valveLoot){this.valveLoot=true;this.sprays++;this.bandages++;loot="冲出喷雾+绷带！";}
      this.toast(`拧开水阀——下水道涨水，蜘蛛减速 45 秒。${loot}`);
      this.pushHud(true);return true;
    }
    if(this.skeletonKeys>0&&this.items.locksLeft.length>0&&this.level.exit.doorPos.distanceTo(this.player.pos)<2.4){
      const first=DOOR_LOCKS.find(l=>this.items.locksLeft.includes(l.id));
      if(first&&!this.tools.has(first.tool)){
        this.skeletonKeys--;this.items.locksLeft=this.items.locksLeft.filter(id=>id!==first.id);
        this.activeEnemy?.raiseAnger(1);this.audio.doorOpen();
        if(this.items.locksLeft.length===0){this.items.exitUnlocked=true;this.exitUnlocked=true;this.toast(`万能钥匙开了${first.name}——大门全开，快跑！`);}
        else this.toast(`万能钥匙开了${first.name}——还剩 ${this.items.locksLeft.length} 道锁`);
        this.pushHud(true);return true;
      }
    }
    return false;
  }
  private toggleLamp(){
    if(!this.hasLamp){this.toast("没有煤油灯——厨房找找");return;}
    if(!this.lampOn&&this.lampOil<=0){this.toast("煤油灯没油了——储藏室找煤油壶");return;}
    this.lampOn=!this.lampOn;this.audio.click();
    this.toast(this.lampOn?"煤油灯亮了——暖光照一圈，但她更容易察觉你":"煤油灯灭了");
    this.pushHud(true);
  }
  private useAdrenaline(){
    if(this.adrenaline<=0){this.toast("没有肾上腺素——浴室和桑拿房附近找找");return;}
    if(this.adrenalineT>0){this.toast("肾上腺素还在生效");return;}
    this.adrenaline--;this.adrenalineT=12;this.player.stamina=1;this.player.boostMult=1.28;
    this.audio.stinger(0.35);this.vibrate(50);
    this.toast("肾上腺素——12 秒跑得飞快，体力回满！");
    this.pushHud(true);
  }
  private update18(dt:number){
    this.gramCd=Math.max(0,this.gramCd-dt);
    if(this.gramDisc&&this.gramT>0)this.gramDisc.rotation.y+=dt*4;
    if(this.gramT>0){
      this.gramT-=dt;this.gramPulse-=dt;
      const pos=new THREE.Vector3(hxToWorld(44.5),0,hzToWorld(22.5));
      if(this.gramPulse<=0){this.gramPulse=3;this.activeEnemy?.hearNoise(pos,38,"decoy");}
      const e=this.activeEnemy;
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(pos)<2.6){
        this.gramT=0;this.gramBroken=true;e.raiseAnger(1);this.audio.stinger(0.65);this.vibrate(70);
        this.unlockAchievement("gramophone-lure");
        this.toast("她一巴掌砸停了留声机——更生气了，过天修好");
        this.pushHud(true);
      } else if(this.gramT<=0){this.gramCd=75;this.toast("留声机唱完了——上弦冷却 75 秒");this.pushHud(true);}
    }
    if(this.wellT>=0){
      if(Math.hypot(hxToWorld(18.5)-this.player.pos.x,hzToWorld(57.5)-this.player.pos.z)<3.2&&!this.hiding.active){
        const before=Math.ceil(this.wellT);this.wellT-=dt;
        if(Math.ceil(this.wellT)!==before){this.audio.click();this.activeEnemy?.hearNoise(this.player.pos.clone(),18,"decoy");}
        if(this.wellT<=0){this.wellT=-1;this.winEscape("你逃出去了——井口绞盘");}
      } else {this.toast("离开井口，绞盘停了——回去继续摇");this.wellT=-1;this.pushHud(true);}
    }
    if(this.lampLight){
      if(this.lampOn){
        this.lampOil-=dt;
        if(this.lampOil<=0){this.lampOil=0;this.lampOn=false;this.toast("煤油灯油尽灭了——找煤油壶");this.pushHud(true);}
      }
      this.lampLight.intensity=this.lampOn?14:0;
      this.lampLight.position.set(this.player.pos.x,1.5,this.player.pos.z);
      const e=this.activeEnemy;
      if(e){const nm=this.mode.id==="nightmare";const d=Math.min(4,Math.max(0,this.day-1));
        e.noticeMult=this.difficulty.noticeMult*(nm?1.15:1)*(1+Math.min(0.12,0.03*d))*(this.lampOn&&!this.hiding.active?1.35:1);}
    }
    if(this.adrenalineT>0){this.adrenalineT-=dt;if(this.adrenalineT<=0){this.player.boostMult=1;this.fearSpike=Math.min(1,this.fearSpike+0.25);this.toast("肾上腺素退了——心跳得厉害");this.pushHud(true);}}
    if(this.valveT>0)this.valveT-=dt;
    if(this.gasT>0){
      this.gasT-=dt;
      const stove=new THREE.Vector3(hxToWorld(17.5),0,hzToWorld(1.5));
      const e=this.activeEnemy;
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(stove)<4.2){
        this.gasT=0;this.gasUsed=true;e.knockDown(45);e.raiseAnger(1);
        this.audio.stinger(0.85);this.vibrate([90,40,90]);this.fearSpike=1;
        this.unlockAchievement("gas-boom");
        if(this.player.pos.distanceTo(stove)<4.5){this.player.injured=true;this.toast("燃气爆燃放倒了她——你站太近，腿被燎伤了，找绷带！");}
        else this.toast("燃气爆燃——她被放倒了，约 45 秒，快搜！");
        if(this.settings.subtitles)this.showSubtitle("厨房爆燃声");
        this.pushHud(true);
      } else if(this.gasT<=0){this.toast("燃气散了——灶还能再布");this.pushHud(true);}
    }
  }

  /* ---------------- v0.19 research round (mechanisms learned, own geometry/names) ---------------- */
  private build19(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.6,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"flour",name:"面粉袋",x:12.5,y:0.8,z:8.5,color:0xf2ead8,geo:new THREE.BoxGeometry(0.42,0.55,0.3)},
      {kind:"flour",name:"面粉袋",x:88.5,y:0.8,z:44.5,color:0xf2ead8,geo:new THREE.BoxGeometry(0.42,0.55,0.3)},
      {kind:"carpet",name:"卷地毯",x:36.5,y:0.55,z:34.5,color:0x7a3b4a,geo:new THREE.CylinderGeometry(0.22,0.22,1.5,12)},
      {kind:"ladder",name:"折叠梯",x:58.5,y:0.9,z:52.5,color:0xb08a4a,geo:new THREE.BoxGeometry(0.5,1.7,0.12)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color); if(d.kind==="carpet")mesh.rotation.z=Math.PI/2;
      this.pickups19.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    mk(66.5,0.65,55.5,new THREE.BoxGeometry(1.0,1.3,0.9),0xd8dde2,0.05); // washer basement
    mk(66.5,0.75,55.02,new THREE.CylinderGeometry(0.34,0.34,0.06,20),0x2c3844,0.12).rotation.x=Math.PI/2;
    mk(26.5,1.5,28.5,new THREE.BoxGeometry(0.55,1.5,0.22),0x6a4a2e,0.06); // foyer wall clock
    mk(26.5,1.95,28.36,new THREE.CylinderGeometry(0.24,0.24,0.05,20),0xf0e6cc,0.14).rotation.x=Math.PI/2;
    mk(52.5,1.25,6.5,new THREE.BoxGeometry(0.9,1.5,0.1),0xcfe4ea,0.28); // dressing mirror
    mk(10.5,0.65,12.5,new THREE.BoxGeometry(1.4,1.3,0.9),0xe8eef2,0.05); // kitchen freezer
  }
  private line19():string{ const b:string[]=[];
    if(this.washerT>0)b.push(`🫧洗衣机${Math.ceil(this.washerT)}秒`);
    if(this.clockT>=0)b.push(`🕰挂钟${Math.ceil(this.clockT)}秒后报时`);
    if(this.flour)b.push(`🌾面粉${this.flour}[互动撒]`);
    if(this.flourT>0)b.push(`👣脚印显形${Math.ceil(this.flourT)}秒`);
    if(this.hasCarpet)b.push("🧶卷地毯[互动铺]");
    if(this.freezerT>0)b.push(`🧊冰柜躲藏${Math.ceil(this.freezerHumT)}秒`);
    if(this.hasLadder)b.push("🪜折叠梯");
    return b.length?" · "+b.join(" "):""; }
  private prompt19():string|null{
    for(const p of this.pickups19) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(66.5,55.5,2.2)) return this.washerBroken?"洗衣机被她砸坏了——过天修好":this.washerT>0?"洗衣机在震——她会来地下室":this.washerCd>0?`洗衣机冷却 ${Math.ceil(this.washerCd)} 秒`:"启动洗衣机——震动声把她引到地下室";
    if(this.near17(26.5,28.5,2.2)) return this.clockT>=0?`挂钟 ${Math.ceil(this.clockT)} 秒后报时——快离开玄关`:"给挂钟上弦——20秒后报时引她来玄关";
    if(this.near17(52.5,6.5,2.2)) return this.mirrorCd>0?`梳妆镜反光冷却 ${Math.ceil(this.mirrorCd)} 秒`:"晃梳妆镜反光——她在附近会被晃住几秒";
    if(this.near17(10.5,12.5,2.2)) return this.freezerT>0?"在冰柜里躲着——再按互动出来（最多20秒）":"钻进冰柜躲藏（她很难察觉，但别冻太久）";
    if(this.hasLadder&&this.near17(26.5,32.5,2.6)) return this.ladderUsed?"折叠梯已架在门厅夹层下":"架折叠梯爬上门厅夹层（捷径，梯子留下）";
    if(this.flour>0&&this.player.sneaking) return "撒面粉——她踩过会留下显形脚印45秒";
    if(this.hasCarpet) return "铺卷地毯——站在上面脚步几乎无声";
    return null;
  }
  private interact19():boolean{
    for(const p of this.pickups19){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();
      if(p.kind==="flour"){this.flour++;this.toast(`拿到面粉袋（${this.flour}）——潜行时按互动撒下，她踩过留显形脚印`);}
      else if(p.kind==="carpet"){this.hasCarpet=true;this.toast("拿到卷地毯——按互动铺在脚下，站上去脚步几乎无声");}
      else {this.hasLadder=true;this.toast("拿到折叠梯——带到门厅夹层下架起来爬捷径");}
      this.pushHud(true);return true; } }
    if(this.near17(66.5,55.5,2.2)){
      if(this.washerBroken){this.toast("洗衣机被砸坏了，过天修好");return true;}
      if(this.washerT>0){this.toast("洗衣机正在震");return true;}
      if(this.washerCd>0){this.toast(`洗衣机冷却 ${Math.ceil(this.washerCd)} 秒`);return true;}
      this.washerT=16;this.washerPulse=0;this.audio.stinger(0.4);
      this.toast("洗衣机轰隆震起来——她会来地下室查，快从另一边绕走");
      if(this.settings.subtitles)this.showSubtitle("洗衣机震动声"); this.pushHud(true);return true; }
    if(this.near17(26.5,28.5,2.2)){
      if(this.clockT>=0){this.toast("挂钟已经上弦了");return true;}
      this.clockT=20;this.audio.click();this.toast("挂钟上弦——20 秒后报时引她来玄关，先躲好");
      this.pushHud(true);return true; }
    if(this.near17(52.5,6.5,2.2)){
      if(this.mirrorCd>0){this.toast(`梳妆镜冷却 ${Math.ceil(this.mirrorCd)} 秒`);return true;}
      const e=this.activeEnemy; this.mirrorCd=45;
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.player.pos)<13){
        e.knockDown(4);e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement("mirror-blind");this.toast("镜面反光晃住她了——4 秒，快跑！她更生气了");
      } else this.toast("晃了晃梳妆镜——她不在附近，反光没用上");
      this.pushHud(true);return true; }
    if(this.near17(10.5,12.5,2.2)){
      if(this.freezerT>0){this.freezerT=0;this.toast("从冰柜里爬出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<6){this.toast("她正盯着你——钻冰柜会被她拖出来，先甩开视线");return true;}
      this.freezerT=20;this.audio.creak("wardrobe");this.toast("钻进冰柜——她很难察觉你，最多躲 20 秒，再按互动出来");
      this.pushHud(true);return true; }
    if(this.hasLadder&&this.near17(26.5,32.5,2.6)){
      this.hasLadder=false;this.ladderUsed=true;
      this.player.pos.set(hxToWorld(26.5),2.62,hzToWorld(30.5));this.player.vel.set(0,0,0);
      this.audio.creak("wardrobe");this.toast("架梯爬上门厅夹层——捷径！梯子留在这里");
      this.pushHud(true);return true; }
    if(this.flour>0&&this.player.sneaking){
      this.flour--;this.flourT=45;this.audio.click();
      this.toast("面粉撒下了——45 秒内她踩过的地方会留下发亮脚印，HUD 也报她方位");
      this.pushHud(true);return true; }
    if(this.hasCarpet){
      this.hasCarpet=false;
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(2.6,0.05,2.6),
        new THREE.MeshStandardMaterial({color:0x7a3b4a,roughness:1,emissive:0x7a3b4a,emissiveIntensity:0.08}));
      mesh.position.set(this.player.pos.x,0.04,this.player.pos.z);this.scene.add(mesh);
      this.carpetPlaced={pos:mesh.position.clone(),mesh};
      this.toast("地毯铺好了——站在上面移动几乎无声（她听不见脚步）");
      this.pushHud(true);return true; }
    return false;
  }
  private update19(dt:number){
    this.washerCd=Math.max(0,this.washerCd-dt); this.mirrorCd=Math.max(0,this.mirrorCd-dt);
    if(this.washerT>0){ this.washerT-=dt; this.washerPulse-=dt;
      const pos=new THREE.Vector3(hxToWorld(66.5),0,hzToWorld(55.5));
      if(this.washerPulse<=0){this.washerPulse=2.5;this.activeEnemy?.hearNoise(pos,40,"decoy");}
      const e=this.activeEnemy;
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(pos)<2.8){
        this.washerT=0;this.washerBroken=true;e.raiseAnger(1);this.audio.stinger(0.65);this.vibrate(70);
        this.unlockAchievement("washer-lure");this.toast("她把洗衣机砸停了——更生气了，过天修好");this.pushHud(true);
      } else if(this.washerT<=0){this.washerCd=80;this.toast("洗衣机停了——冷却 80 秒");this.pushHud(true);} }
    if(this.clockT>=0){ this.clockT-=dt;
      if(this.clockT<0){ const pos=new THREE.Vector3(hxToWorld(26.5),0,hzToWorld(28.5));
        this.activeEnemy?.hearNoise(pos,42,"decoy");this.audio.stinger(0.6);
        if(this.settings.subtitles)this.showSubtitle("挂钟报时声");
        this.toast("挂钟报时了——她正往玄关来");this.pushHud(true);} }
    if(this.flourT>0){ this.flourT-=dt; this.flourMarkT-=dt;
      const e=this.activeEnemy;
      if(e&&this.flourMarkT<=0){ this.flourMarkT=0.7;
        const m=new THREE.Mesh(new THREE.CircleGeometry(0.22,12),
          new THREE.MeshBasicMaterial({color:0xfff6dd,transparent:true,opacity:0.85}));
        m.rotation.x=-Math.PI/2;m.position.set(e.pos.x,0.06,e.pos.z);this.scene.add(m);
        this.flourMarks.push(m); if(this.flourMarks.length>40){const old=this.flourMarks.shift();if(old)this.scene.remove(old);}
        if(this.flourMarks.length===3)this.unlockAchievement("flour-tracks"); }
      if(this.flourT<=0){for(const m of this.flourMarks)this.scene.remove(m);this.flourMarks=[];this.pushHud(true);} }
    if(this.freezerT>0){ this.freezerT-=dt;
      const e=this.activeEnemy; if(e)e.noticeMult*=0.12;
      if(this.freezerT<=0){this.player.injured=true;this.toast("冻太久了——爬出来腿都僵了，找绷带！");this.pushHud(true);} }
    if(this.carpetPlaced&&this.player.pos.distanceTo(this.carpetPlaced.pos)<1.5){
      const e=this.activeEnemy; if(e)e.noticeMult*=0.85; }
  }

  /* ---------------- v0.20 mechanisms (own geometry/names) ---------------- */
  private build20(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"matches",name:"火柴盒",x:14.5,y:0.8,z:12.5,color:0xc23b2e,geo:new THREE.BoxGeometry(0.34,0.16,0.24)},
      {kind:"matches",name:"火柴盒",x:88.5,y:0.8,z:40.5,color:0xc23b2e,geo:new THREE.BoxGeometry(0.34,0.16,0.24)},
      {kind:"trip",name:"绊绳",x:4.5,y:0.8,z:4.5,color:0xd8c9a3,geo:new THREE.TorusGeometry(0.26,0.05,8,20)},
      {kind:"recorder",name:"录音机",x:32.5,y:0.8,z:4.5,color:0x3a4149,geo:new THREE.BoxGeometry(0.52,0.3,0.36)},
      {kind:"salt",name:"盐罐",x:17.5,y:0.85,z:4.5,color:0xf4f6f8,geo:new THREE.CylinderGeometry(0.16,0.18,0.42,14)},
      {kind:"salt",name:"盐罐",x:12.5,y:0.85,z:4.5,color:0xf4f6f8,geo:new THREE.CylinderGeometry(0.16,0.18,0.42,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color);
      this.pickups20.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    mk(47.5,0.75,22.5,new THREE.BoxGeometry(1.5,1.5,0.7),0x6e4a3a,0.05); // living-room fireplace
    this.fireMesh=mk(47.5,0.45,22.12,new THREE.BoxGeometry(0.8,0.55,0.12),0xff7a2e,0.05);
    mk(140.5,2.2,10.5,new THREE.BoxGeometry(1.3,0.12,1.3),0xbfe0f2,0.3); // attic skylight
    mk(138.5,1.7,10.5,new THREE.SphereGeometry(0.16,12,10),0xd9c27a,0.25); // wind chime
    mk(52.5,1.35,10.5,new THREE.BoxGeometry(0.85,1.25,0.08),0xdfe9ea,0.18); // fogged mirror
  }
  private line20():string{ const b:string[]=[];
    if(this.matches)b.push(`🔥火柴${this.matches}`);
    if(this.smokeT>0)b.push(`🌫壁炉烟${Math.ceil(this.smokeT)}秒`);
    if(this.hasTrip)b.push("🪢绊绳[潜行互动布]");
    if(this.tripPlaced)b.push("🪢绊绳已布");
    if(this.hasRecorder)b.push("🎙录音机[互动放]");
    if(this.recorderT>=0)b.push(`🎙录音机${Math.ceil(this.recorderT)}秒后响`);
    if(this.salt)b.push(`🧂盐${this.salt}[互动撒]`);
    if(this.skylightOpen)b.push("🌙天窗开");
    return b.length?" · "+b.join(" "):""; }
  private prompt20():string|null{
    for(const p of this.pickups20) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(47.5,22.5,2.3)) return this.smokeT>0?`壁炉烟雾中 ${Math.ceil(this.smokeT)} 秒——她进客厅会被呛住`:this.matches>0?"用火柴点壁炉——烟雾呛退她（火柴-1）":"壁炉没火——找火柴盒（厨房/秘密区）";
    if(this.near17(140.5,10.5,2.6)) return this.skylightOpen?"关上阁楼天窗":"打开阁楼天窗——月光下她更难察觉，手电慢慢回电";
    if(this.near17(52.5,10.5,2.2)) return "看梳妆镜上的雾字——好像是保险箱线索";
    if(this.hasTrip&&this.player.sneaking&&this.flour===0) return "布绊绳——她踩中会绊倒25秒";
    if(this.hasRecorder) return "放下录音机——12秒后播放脚步声引她来";
    if(this.salt>0) return "撒盐线——她跨过会被拦住几秒";
    return null;
  }
  private interact20():boolean{
    for(const p of this.pickups20){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();
      if(p.kind==="matches"){this.matches++;this.toast(`拿到火柴盒（${this.matches}）——去客厅点壁炉，烟雾呛退她`);}
      else if(p.kind==="trip"){this.hasTrip=true;this.toast("拿到绊绳——潜行时按互动布在门口，她踩中绊倒25秒");}
      else if(p.kind==="recorder"){this.hasRecorder=true;this.toast("拿到录音机——按互动放下，12秒后播放脚步声引她来");}
      else {this.salt++;this.toast(`拿到盐罐（${this.salt}）——按互动撒盐线拦她`);}
      this.pushHud(true);return true; } }
    if(this.near17(47.5,22.5,2.3)){
      if(this.smokeT>0){this.toast("壁炉正冒烟");return true;}
      if(this.matches<=0){this.toast("没有火柴——厨房和秘密区各有一盒");return true;}
      this.matches--;this.smokeT=30;this.smokeHit=false;this.audio.stinger(0.35);
      this.toast("壁炉点着了——30秒烟雾，她进客厅会被呛住，快搜");
      if(this.settings.subtitles)this.showSubtitle("壁炉噼啪声");this.pushHud(true);return true; }
    if(this.near17(140.5,10.5,2.6)){
      this.skylightOpen=!this.skylightOpen;this.audio.creak("wardrobe");
      this.toast(this.skylightOpen?"天窗打开了——月光洒进阁楼，她更难察觉你，手电慢慢回电":"天窗关上了");
      this.pushHud(true);return true; }
    if(this.near17(52.5,10.5,2.2)){
      if(this.fogClueDay===this.day){this.toast("雾字已经看过了——保险箱线索记在心里");return true;}
      this.fogClueDay=this.day;this.clueRead=true;this.audio.click();
      this.toast(`雾字写着：保险箱密码是 ${this.safeCode}——别出声，快去开`);
      this.pushHud(true);return true; }
    if(this.hasTrip&&this.player.sneaking&&this.flour===0){
      this.hasTrip=false;
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(2.2,0.05,0.09),
        new THREE.MeshStandardMaterial({color:0xd8c9a3,roughness:1,emissive:0xd8c9a3,emissiveIntensity:0.22}));
      mesh.position.set(this.player.pos.x,0.16,this.player.pos.z);this.scene.add(mesh);
      this.tripPlaced={pos:mesh.position.clone(),mesh};
      this.toast("绊绳布好了——她踩中会绊倒25秒，你自己别踩");
      this.pushHud(true);return true; }
    if(this.hasRecorder){
      this.hasRecorder=false;this.recorderT=12;this.recorderPos=this.player.pos.clone();
      this.audio.click();this.toast("录音机放下了——12秒后播放脚步声，快离开这里");
      this.pushHud(true);return true; }
    if(this.salt>0){
      this.salt--;
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(2.4,0.04,0.34),
        new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.9}));
      mesh.position.set(this.player.pos.x,0.05,this.player.pos.z);this.scene.add(mesh);
      if(this.saltLine)this.scene.remove(this.saltLine.mesh);
      this.saltLine={pos:mesh.position.clone(),mesh};
      this.toast("盐线撒好了——她跨过会被拦住6秒");
      this.pushHud(true);return true; }
    return false;
  }
  private update20(dt:number){
    this.chimeCd=Math.max(0,this.chimeCd-dt);
    const e=this.activeEnemy;
    if(this.fireMesh)(this.fireMesh.material as THREE.MeshStandardMaterial).emissiveIntensity=this.smokeT>0?1.4:0.05;
    if(this.smokeT>0){ this.smokeT-=dt;
      const fp=new THREE.Vector3(hxToWorld(47.5),0,hzToWorld(22.5));
      if(e&&!this.smokeHit&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(fp)<8){
        this.smokeHit=true;e.knockDown(5);e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement("fireplace-smoke");this.toast("她被壁炉烟呛住了——5秒，快跑！她更生气了");this.pushHud(true);
      } else if(this.smokeT<=0){this.toast("壁炉烟散了");this.pushHud(true);} }
    if(this.tripPlaced&&e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.tripPlaced.pos)<1.5){
      this.scene.remove(this.tripPlaced.mesh);this.tripPlaced=null;
      e.knockDown(25);e.raiseAnger(1);this.audio.stinger(0.7);this.vibrate([80,40,80]);
      this.unlockAchievement("tripwire");this.toast("她被绊绳绊倒了——25秒，快搜！");this.pushHud(true); }
    if(this.recorderT>=0){ this.recorderT-=dt;
      if(this.recorderT<0&&this.recorderPos){
        e?.hearNoise(this.recorderPos,42,"decoy");this.audio.stinger(0.5);
        if(this.settings.subtitles)this.showSubtitle("录音机脚步声");
        this.toast("录音机响了——她正往那边去");this.recorderPos=null;this.pushHud(true);} }
    if(this.saltLine&&e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.saltLine.pos)<1.6){
      this.scene.remove(this.saltLine.mesh);this.saltLine=null;
      e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.5);this.vibrate(50);
      this.unlockAchievement("salt-line");this.toast("盐线拦住她了——6秒，快跑！");this.pushHud(true); }
    if(this.skylightOpen&&this.near17(140.5,10.5,4)){
      if(e)e.noticeMult*=0.55;
      this.player.battery=Math.min(1,this.player.battery+dt*0.012); }
    if(e&&this.chimeCd<=0&&!e.downed&&e.state!=="dormant"){
      const cp=new THREE.Vector3(hxToWorld(138.5),0,hzToWorld(10.5));
      if(e.pos.distanceTo(cp)<9&&this.player.pos.distanceTo(cp)<16){
        this.chimeCd=30;this.audio.click();this.vibrate(40);
        if(this.settings.subtitles)this.showSubtitle("阁楼风铃声——她上阁楼了");
        this.toast("阁楼风铃响了——她上阁楼了，躲好");this.pushHud(true);} }
  }

  /* ---------------- v0.21 mechanisms (own geometry/names) ---------------- */
  private build21(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"coal",name:"煤块",x:72.5,y:0.6,z:38.5,color:0x1c1e22,geo:new THREE.DodecahedronGeometry(0.28)},
      {kind:"coal",name:"煤块",x:88.5,y:0.6,z:60.5,color:0x1c1e22,geo:new THREE.DodecahedronGeometry(0.28)},
      {kind:"coal",name:"煤块",x:24.5,y:0.6,z:54.5,color:0x1c1e22,geo:new THREE.DodecahedronGeometry(0.28)},
      {kind:"candle",name:"香薰蜡烛",x:54.5,y:0.85,z:24.5,color:0xf3d9a4,geo:new THREE.CylinderGeometry(0.13,0.15,0.4,12)},
      {kind:"candle",name:"香薰蜡烛",x:55.5,y:0.85,z:2.5,color:0xf3d9a4,geo:new THREE.CylinderGeometry(0.13,0.15,0.4,12)},
      {kind:"cheese",name:"奶酪",x:20.5,y:0.85,z:5.5,color:0xf2c94c,geo:new THREE.CylinderGeometry(0.3,0.3,0.22,3)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color);
      this.pickups21.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    mk(75.5,0.9,44.5,new THREE.CylinderGeometry(0.85,0.95,1.8,16),0x4a3a32,0.06); // basement boiler
    mk(75.5,2.1,44.5,new THREE.CylinderGeometry(0.22,0.22,0.7,10),0x6e5a4a,0.08);
    mk(46.5,1.9,16.5,new THREE.CylinderGeometry(0.3,0.42,0.18,14),0xb8c4cc,0.14); // shower head
    mk(46.5,0.5,16.5,new THREE.BoxGeometry(1.2,1.0,0.14),0xdfe9ea,0.08);
    mk(6.5,0.65,40.5,new THREE.BoxGeometry(2.4,1.1,1.1),0x2a2320,0.05); // living piano
    mk(6.5,0.95,39.9,new THREE.BoxGeometry(2.0,0.1,0.4),0xf0ead8,0.18);
    this.candleMesh=mk(52.5,1.0,30.5,new THREE.CylinderGeometry(0.16,0.2,0.55,12),0xffc46b,0.08); // nursery candle stand
    mk(148.5,1.0,8.5,new THREE.BoxGeometry(1.1,1.2,0.9),0x8a6f4d,0.08); // attic pigeon cage
    mk(148.5,1.15,8.5,new THREE.SphereGeometry(0.24,12,10),0xd8dde2,0.2);
    mk(5.5,1.25,68.5,new THREE.BoxGeometry(2.6,1.9,0.07),0xe8e2d4,0.1); // backyard sheet on line
    mk(57.5,0.35,16.5,new THREE.CircleGeometry(0.34,14),0x14100c,0.02); // storage mouse hole
  }
  private line21():string{ const b:string[]=[];
    if(this.coal)b.push(`⚫煤${this.coal}`);
    if(this.boilerPressure)b.push(`♨锅炉压${this.boilerPressure}/3`);
    if(this.showerT>0)b.push(`🚿淋浴${Math.ceil(this.showerT)}秒`);
    if(this.pianoCd>0)b.push(`🎹钢琴冷却${Math.ceil(this.pianoCd)}秒`);
    if(this.candles)b.push(`🕯蜡烛${this.candles}`);
    if(this.candleT>0)b.push(`🕯烛光${Math.ceil(this.candleT)}秒`);
    if(this.pigeonT>=0)b.push(`🕊鸽子${Math.ceil(this.pigeonT)}秒`);
    if(this.sheetT>0)b.push(`🧺床单躲藏${Math.ceil(this.sheetT)}秒`);
    if(this.hasCheese)b.push("🧀奶酪");
    if(this.mouseT>=0)b.push(`🐭老鼠${Math.ceil(this.mouseT)}秒`);
    return b.length?" · "+b.join(" "):""; }
  private prompt21():string|null{
    for(const p of this.pickups21) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(75.5,44.5,2.4)) return this.boilerPressure>=3?"锅炉满压——她靠近就会喷蒸汽放倒她":this.coal>0?`投煤升压（压力 ${this.boilerPressure}/3，煤-1）`:`锅炉压力 ${this.boilerPressure}/3——找煤块（土房/隧道/棚屋）`;
    if(this.near17(46.5,16.5,2.2)) return this.showerT>0?"淋浴水声中——她会来浴室查":this.showerCd>0?`淋浴冷却 ${Math.ceil(this.showerCd)} 秒`:"开淋浴——水声把她引到浴室";
    if(this.near17(6.5,40.5,2.4)) return this.pianoCd>0?`钢琴冷却 ${Math.ceil(this.pianoCd)} 秒`:"弹钢琴——琴声引她，她在附近可能被安抚";
    if(this.near17(52.5,30.5,2.2)) return this.candleT>0?`香薰烛光中 ${Math.ceil(this.candleT)} 秒——站烛边她更难察觉`:this.candles>0?"点香薰蜡烛——35秒烛光边她更难察觉你（蜡烛-1）":"烛台空着——找香薰蜡烛（婴儿房/更衣间）";
    if(this.near17(148.5,8.5,2.3)) return this.pigeonUsed?"鸽笼空了——明天才有新鸽子":"放鸽子——它会飞去玄关扑腾引开她";
    if(this.near17(5.5,68.5,2.3)) return this.sheetT>0?"躲在晾衣床单后——再按互动出来（最多15秒）":"钻到晾衣床单后躲藏（她很难察觉，最多15秒）";
    if(this.near17(57.5,16.5,2.2)) return this.mouseT>=0?"奶酪放好了——老鼠快出来了":this.hasCheese?"把奶酪放鼠洞口——老鼠吱声引她来储藏室":"鼠洞——放块奶酪能引老鼠出声（厨房找奶酪）";
    return null;
  }
  private interact21():boolean{
    for(const p of this.pickups21){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();
      if(p.kind==="coal"){this.coal++;this.toast(`拿到煤块（${this.coal}）——投进地下土房锅炉升压，满压喷蒸汽放倒她`);}
      else if(p.kind==="candle"){this.candles++;this.toast(`拿到香薰蜡烛（${this.candles}）——去婴儿房烛台点燃，烛边她更难察觉`);}
      else {this.hasCheese=true;this.toast("拿到奶酪——放到储藏室鼠洞口，老鼠吱声引她");}
      this.pushHud(true);return true; } }
    if(this.near17(75.5,44.5,2.4)){
      if(this.boilerPressure>=3){this.toast("锅炉已经满压——等她靠近");return true;}
      if(this.coal<=0){this.toast("没有煤块——土房、地下隧道、棚屋各有一块");return true;}
      this.coal--;this.boilerPressure++;this.audio.stinger(0.3);
      this.toast(this.boilerPressure>=3?"锅炉满压了——她靠近土房就会被蒸汽喷倒30秒，快躲开":"煤投进去了——锅炉压力 "+this.boilerPressure+"/3");
      this.pushHud(true);return true; }
    if(this.near17(46.5,16.5,2.2)){
      if(this.showerT>0){this.toast("淋浴正开着");return true;}
      if(this.showerCd>0){this.toast(`淋浴冷却 ${Math.ceil(this.showerCd)} 秒`);return true;}
      this.showerT=14;this.showerPulse=0;this.audio.stinger(0.35);
      this.toast("淋浴哗哗响起来——她会来浴室查，快从另一边绕走");
      if(this.settings.subtitles)this.showSubtitle("淋浴水声");this.pushHud(true);return true; }
    if(this.near17(6.5,40.5,2.4)){
      if(this.pianoCd>0){this.toast(`钢琴冷却 ${Math.ceil(this.pianoCd)} 秒`);return true;}
      this.pianoCd=60;this.audio.stinger(0.5);
      const e=this.activeEnemy; const pp=new THREE.Vector3(hxToWorld(6.5),0,hzToWorld(40.5));
      if(e&&!e.downed&&e.state!=="dormant"&&e.state!=="chase"&&e.pos.distanceTo(pp)<13&&e.anger>0){
        e.anger=Math.max(0,e.anger-1);this.unlockAchievement("piano-calm");
        this.toast("琴声慢慢响起来——她停下听了听，怒气降了一阶");
      } else { e?.hearNoise(pp,40,"decoy"); this.toast("钢琴声传遍客厅——她正往这边来，快躲好"); }
      if(this.settings.subtitles)this.showSubtitle("钢琴声");this.pushHud(true);return true; }
    if(this.near17(52.5,30.5,2.2)){
      if(this.candleT>0){this.toast("蜡烛正燃着");return true;}
      if(this.candles<=0){this.toast("没有香薰蜡烛——婴儿房和更衣间各有一支");return true;}
      this.candles--;this.candleT=35;this.audio.click();
      this.toast("香薰蜡烛点燃了——35秒内站在烛光边，她更难察觉你");
      this.pushHud(true);return true; }
    if(this.near17(148.5,8.5,2.3)){
      if(this.pigeonUsed){this.toast("鸽笼空了，明天才有新鸽子");return true;}
      this.pigeonUsed=true;this.pigeonT=6;this.audio.click();
      this.toast("鸽子放出去了——6秒后它在玄关扑腾引她，快趁机搜阁楼");
      this.pushHud(true);return true; }
    if(this.near17(5.5,68.5,2.3)){
      if(this.sheetT>0){this.sheetT=0;this.toast("从床单后钻出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<6){this.toast("她正盯着你——钻床单后会被拖出来，先甩开视线");return true;}
      this.sheetT=15;this.audio.creak("wardrobe");
      this.toast("躲到晾衣床单后——她很难察觉你，最多15秒，再按互动出来");
      this.pushHud(true);return true; }
    if(this.near17(57.5,16.5,2.2)){
      if(this.mouseT>=0){this.toast("奶酪已经放好了");return true;}
      if(!this.hasCheese){this.toast("没有奶酪——厨房有一块");return true;}
      this.hasCheese=false;this.mouseT=10;this.audio.click();
      this.toast("奶酪放鼠洞口了——10秒后老鼠出来吱声引她来储藏室，先离开");
      this.pushHud(true);return true; }
    return false;
  }
  private update21(dt:number){
    this.showerCd=Math.max(0,this.showerCd-dt); this.pianoCd=Math.max(0,this.pianoCd-dt);
    const e=this.activeEnemy;
    if(this.candleMesh)(this.candleMesh.material as THREE.MeshStandardMaterial).emissiveIntensity=this.candleT>0?1.6:0.08;
    if(this.boilerPressure>=3&&e&&!e.downed&&e.state!=="dormant"){
      const bp=new THREE.Vector3(hxToWorld(75.5),0,hzToWorld(44.5));
      if(e.pos.distanceTo(bp)<5.5){
        this.boilerPressure=0;e.knockDown(30);e.raiseAnger(1);
        this.audio.stinger(0.85);this.vibrate([90,40,90]);this.fearSpike=1;
        this.unlockAchievement("boiler-steam");
        this.toast("锅炉蒸汽喷出来了——她被放倒约30秒，快搜！");
        if(this.settings.subtitles)this.showSubtitle("锅炉蒸汽喷射声");this.pushHud(true); } }
    if(this.showerT>0){ this.showerT-=dt; this.showerPulse-=dt;
      const sp=new THREE.Vector3(hxToWorld(46.5),0,hzToWorld(16.5));
      if(this.showerPulse<=0){this.showerPulse=2.5;e?.hearNoise(sp,40,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(sp)<3){
        this.showerT=0;this.showerCd=70;e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.toast("她把淋浴关掉了——更生气了，冷却70秒");this.pushHud(true);
      } else if(this.showerT<=0){this.showerCd=70;this.toast("淋浴停了——冷却70秒");this.pushHud(true);} }
    if(this.candleT>0){ this.candleT-=dt;
      if(e&&this.near17(52.5,30.5,3.2))e.noticeMult*=0.4;
      if(this.candleT<=0){this.toast("香薰蜡烛燃尽了");this.pushHud(true);} }
    if(this.pigeonT>=0){ this.pigeonT-=dt;
      if(this.pigeonT<0){ const fp=new THREE.Vector3(hxToWorld(26.5),0,hzToWorld(32.5));
        e?.hearNoise(fp,42,"decoy");this.audio.stinger(0.5);
        this.unlockAchievement("pigeon-post");
        if(this.settings.subtitles)this.showSubtitle("玄关鸽子扑腾声");
        this.toast("鸽子在玄关扑腾——她正往玄关去");this.pushHud(true);} }
    if(this.sheetT>0){ this.sheetT-=dt;
      if(e)e.noticeMult*=0.15;
      if(this.sheetT<=0){this.toast("床单晃动太明显——躲不住了，快走");this.pushHud(true);} }
    if(this.mouseT>=0){ this.mouseT-=dt;
      if(this.mouseT<0){ const mp=new THREE.Vector3(hxToWorld(57.5),0,hzToWorld(16.5));
        e?.hearNoise(mp,36,"decoy");this.audio.click();
        if(this.settings.subtitles)this.showSubtitle("储藏室老鼠吱声");
        this.toast("老鼠出来啃奶酪了——吱声把她引向储藏室");this.pushHud(true);} }
  }

  /* ---------------- v0.22 research round (own geometry/names) ---------------- */
  private build22(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"pepper",name:"胡椒粉",x:15.5,y:0.85,z:9.5,color:0x8a4a2a,geo:new THREE.CylinderGeometry(0.13,0.15,0.4,12)},
      {kind:"pepper",name:"胡椒粉",x:28.5,y:0.85,z:1.5,color:0x8a4a2a,geo:new THREE.CylinderGeometry(0.13,0.15,0.4,12)},
      {kind:"towel",name:"毛巾",x:40.5,y:0.85,z:13.5,color:0xdfe8ea,geo:new THREE.BoxGeometry(0.55,0.18,0.4)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color);
      this.pickups22.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    mk(88.5,0.75,40.5,new THREE.BoxGeometry(2.2,0.9,1.1),0x5a4a3a,0.06); // basement car nose / horn
    mk(15.5,1.15,1.2,new THREE.BoxGeometry(0.9,0.55,0.6),0xb8bcc0,0.12); // kitchen microwave
    mk(36.5,1.25,23.5,new THREE.BoxGeometry(2.2,2.0,0.5),0x4a3a52,0.07); // cloakroom hanging coats
    this.swingMesh=mk(14.5,0.75,66.5,new THREE.BoxGeometry(1.6,0.12,0.55),0x8a6f4d,0.1); // backyard swing seat
    mk(14.5,1.8,66.5,new THREE.BoxGeometry(2.0,0.12,0.12),0x6e5a4a,0.08);
    this.lampMesh=mk(20.5,2.15,13.5,new THREE.ConeGeometry(0.55,0.6,14),0xffd9a0,0.35); // dining pendant lamp
  }
  private line22():string{ const b:string[]=[];
    if(this.hornCd>0)b.push(`📣喇叭冷却${Math.ceil(this.hornCd)}秒`);
    if(this.microT>=0)b.push(`🍱微波炉${Math.ceil(this.microT)}秒后叮`);
    if(this.pepper)b.push(`🧂胡椒粉${this.pepper}[潜行互动撒]`);
    if(this.hasTowel)b.push("🧺毛巾包工具静放");
    if(this.coatT>0)b.push(`🧥大衣躲藏${Math.ceil(this.coatT)}秒`);
    if(this.swingT>0)b.push(`🎠秋千吱呀${Math.ceil(this.swingT)}秒`);
    if(this.lampSwayT>0)b.push(`💡吊灯摇晃${Math.ceil(this.lampSwayT)}秒`);
    return b.length?" · "+b.join(" "):""; }
  private prompt22():string|null{
    for(const p of this.pickups22) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(88.5,40.5,2.4)) return this.hornCd>0?`汽车喇叭冷却 ${Math.ceil(this.hornCd)} 秒`:"按汽车喇叭——全屋都听得见，她会来地下车库";
    if(this.near17(15.5,1.2,2.2)) return this.microT>=0?`微波炉定时中——${Math.ceil(this.microT)}秒后叮`:this.microCd>0?`微波炉冷却 ${Math.ceil(this.microCd)} 秒`:"给微波炉定时——15秒后叮一声引她来厨房";
    if(this.near17(36.5,23.5,2.3)) return this.coatT>0?"躲在挂衣后面——再按互动出来（最多18秒）":"钻到衣帽间挂衣后面躲藏（她很难察觉，最多18秒）";
    if(this.near17(14.5,66.5,2.3)) return this.swingT>0?"秋千正吱呀响——她会来后院查": "推后院秋千——吱呀声把她引来后院";
    if(this.near17(20.5,13.5,2.4)) return this.lampSwayT>0?`吊灯摇晃中 ${Math.ceil(this.lampSwayT)} 秒——餐厅里她更难察觉`:this.lampSwayCd>0?`吊灯冷却 ${Math.ceil(this.lampSwayCd)} 秒`:"拉餐厅吊灯——摇晃的光影让她更难察觉你";
    if(this.pepper>0&&this.player.sneaking&&!this.near17(75.5,44.5,2.4)&&!this.near17(46.5,16.5,2.2)&&!this.near17(6.5,40.5,2.4)&&!this.near17(52.5,30.5,2.2)&&!this.near17(148.5,8.5,2.3)&&!this.near17(5.5,68.5,2.3)&&!this.near17(57.5,16.5,2.2)) return "撒胡椒粉——她踩中会打喷嚏停5秒";
    return null;
  }
  private interact22():boolean{
    for(const p of this.pickups22){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();
      if(p.kind==="pepper"){this.pepper++;this.toast(`拿到胡椒粉（${this.pepper}）——潜行时按互动撒脚下，她踩中打喷嚏停5秒`);}
      else {this.hasTowel=true;this.toast("拿到毛巾——包着工具丢下是软面落点，不出声");}
      this.pushHud(true);return true; } }
    if(this.near17(88.5,40.5,2.4)){
      if(this.hornCd>0){this.toast(`汽车喇叭冷却 ${Math.ceil(this.hornCd)} 秒`);return true;}
      this.hornCd=60;this.audio.stinger(0.9);this.vibrate(70);
      const hp=new THREE.Vector3(hxToWorld(88.5),0,hzToWorld(40.5));
      this.activeEnemy?.hearNoise(hp,60,"decoy");
      this.unlockAchievement("car-horn");
      this.toast("喇叭震天响——她正往地下车库来，快从另一边走");
      if(this.settings.subtitles)this.showSubtitle("汽车喇叭声");this.pushHud(true);return true; }
    if(this.near17(15.5,1.2,2.2)){
      if(this.microT>=0){this.toast("微波炉已经定时了");return true;}
      if(this.microCd>0){this.toast(`微波炉冷却 ${Math.ceil(this.microCd)} 秒`);return true;}
      this.microT=15;this.audio.click();
      this.toast("微波炉定时15秒——到点叮一声引她来厨房，先去别处搜");
      this.pushHud(true);return true; }
    if(this.near17(36.5,23.5,2.3)){
      if(this.coatT>0){this.coatT=0;this.toast("从挂衣后面钻出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<6){this.toast("她正盯着你——钻挂衣后会被拖出来，先甩开视线");return true;}
      this.coatT=18;this.audio.creak("wardrobe");
      this.toast("躲到挂衣后面——她很难察觉你，最多18秒，再按互动出来");
      this.pushHud(true);return true; }
    if(this.near17(14.5,66.5,2.3)){
      if(this.swingT>0){this.toast("秋千正响着");return true;}
      this.swingT=18;this.swingPulse=0;this.audio.creak("wardrobe");
      this.toast("秋千吱呀吱呀响起来——她会来后院查，快进屋");
      if(this.settings.subtitles)this.showSubtitle("后院秋千吱呀声");this.pushHud(true);return true; }
    if(this.near17(20.5,13.5,2.4)){
      if(this.lampSwayT>0){this.toast("吊灯正晃着");return true;}
      if(this.lampSwayCd>0){this.toast(`吊灯冷却 ${Math.ceil(this.lampSwayCd)} 秒`);return true;}
      this.lampSwayT=20;this.audio.click();
      this.toast("吊灯摇晃起来——20秒内在餐厅里她更难察觉你");
      this.pushHud(true);return true; }
    if(this.pepper>0&&this.player.sneaking&&!this.near17(75.5,44.5,2.4)&&!this.near17(46.5,16.5,2.2)&&!this.near17(6.5,40.5,2.4)&&!this.near17(52.5,30.5,2.2)&&!this.near17(148.5,8.5,2.3)&&!this.near17(5.5,68.5,2.3)&&!this.near17(57.5,16.5,2.2)){
      this.pepper--;this.audio.click();
      if(this.pepperPile)this.scene.remove(this.pepperPile.mesh);
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.65,16),
        new THREE.MeshStandardMaterial({color:0x9a5a34,roughness:1,emissive:0x9a5a34,emissiveIntensity:0.25}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);
      this.scene.add(mesh);this.pepperPile={pos:this.player.pos.clone(),mesh};
      this.toast("胡椒粉撒下了——她踩中会打喷嚏停5秒");
      this.pushHud(true);return true; }
    return false;
  }
  private update22(dt:number){
    this.hornCd=Math.max(0,this.hornCd-dt); this.microCd=Math.max(0,this.microCd-dt);
    this.lampSwayCd=Math.max(0,this.lampSwayCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    if(this.microT>=0){ this.microT-=dt;
      if(this.microT<0){ this.microCd=60;
        const mp=new THREE.Vector3(hxToWorld(15.5),0,hzToWorld(1.2));
        e?.hearNoise(mp,44,"decoy");this.audio.stinger(0.6);
        this.unlockAchievement("microwave-ding");
        if(this.settings.subtitles)this.showSubtitle("厨房微波炉叮声");
        this.toast("微波炉叮——她正往厨房去");this.pushHud(true);} }
    if(this.pepperPile&&e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.pepperPile.pos)<1.6){
      this.scene.remove(this.pepperPile.mesh);this.pepperPile=null;
      e.knockDown(5);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);
      this.unlockAchievement("pepper-sneeze");
      this.toast("她踩中胡椒粉连打喷嚏——停5秒，快跑！");
      if(this.settings.subtitles)this.showSubtitle("她的喷嚏声");this.pushHud(true); }
    if(this.coatT>0){ this.coatT-=dt;
      if(e)e.noticeMult*=0.15;
      if(this.coatT<=0){this.toast("挂衣晃动太明显——躲不住了，快走");this.pushHud(true);} }
    if(this.swingT>0){ this.swingT-=dt; this.swingPulse-=dt;
      if(this.swingMesh)this.swingMesh.rotation.x=Math.sin(t*2.2)*0.35;
      const sp=new THREE.Vector3(hxToWorld(14.5),0,hzToWorld(66.5));
      if(this.swingPulse<=0){this.swingPulse=3;e?.hearNoise(sp,40,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(sp)<3){
        this.swingT=0;e.raiseAnger(1);this.audio.stinger(0.5);this.vibrate(50);
        this.toast("她把秋千按停了——更生气了");this.pushHud(true);
      } else if(this.swingT<=0){this.toast("秋千慢慢停了");this.pushHud(true);} }
    if(this.lampSwayT>0){ this.lampSwayT-=dt;
      if(this.lampMesh)this.lampMesh.rotation.z=Math.sin(t*1.8)*0.3;
      if(e&&this.near17(20.5,13.5,4.5))e.noticeMult*=0.45;
      if(this.lampSwayT<=0){this.lampSwayCd=70;if(this.lampMesh)this.lampMesh.rotation.z=0;
        this.toast("吊灯停稳了——冷却70秒");this.pushHud(true);} }
  }

  /* ---------------- v0.23 mechanisms (own geometry/names) ---------------- */
  private build23(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"ice",name:"冰块",x:13.5,y:0.85,z:9.5,color:0xbfe6f2,geo:new THREE.BoxGeometry(0.42,0.3,0.42)},
      {kind:"ice",name:"冰块",x:57.5,y:0.85,z:13.5,color:0xbfe6f2,geo:new THREE.BoxGeometry(0.42,0.3,0.42)},
      {kind:"oil",name:"机油",x:84.5,y:0.85,z:37.5,color:0x2a2a30,geo:new THREE.CylinderGeometry(0.16,0.18,0.5,12)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.22);
      this.pickups23.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    mk(12.5,1.05,1.2,new THREE.BoxGeometry(0.55,0.4,0.4),0xc8ccd0,0.12); // kitchen toaster
    this.tvMesh=mk(9.5,1.15,43.5,new THREE.BoxGeometry(1.5,0.95,0.18),0x9fb6c4,0.3); // living TV
    mk(44.5,1.35,19.5,new THREE.BoxGeometry(1.9,2.5,0.22),0x5a3a4a,0.08); // curtain
    mk(71.5,0.7,44.5,new THREE.CylinderGeometry(0.45,0.55,1.3,14),0x3a5a6a,0.1); // basement pump
    this.beamMesh=mk(144.5,2.5,12.5,new THREE.BoxGeometry(3.2,0.28,0.35),0x6e5638,0.07); // attic beam
  }
  private line23():string{ const b:string[]=[];
    if(this.toastT>=0)b.push(`🍞烤面包${Math.ceil(this.toastT)}秒后弹起`);
    if(this.ice)b.push(`🧊冰块${this.ice}[潜行互动撒]`);
    if(this.oil)b.push(`🛢机油${this.oil}[潜行互动泼]`);
    if(this.tvT>0)b.push(`📺电视雪花${Math.ceil(this.tvT)}秒`);
    if(this.curtainT>0)b.push(`🪟窗帘躲藏${Math.ceil(this.curtainT)}秒`);
    if(this.pumpT>0)b.push(`🚰水泵运转${Math.ceil(this.pumpT)}秒`);
    if(this.dustT>0)b.push(`🌫阁楼落灰${Math.ceil(this.dustT)}秒`);
    return b.length?" · "+b.join(" "):""; }
  private near23Spot(){ return this.near17(12.5,1.2,2.2)||this.near17(9.5,43.5,2.4)||this.near17(44.5,19.5,2.3)||this.near17(71.5,44.5,2.4)||this.near17(144.5,12.5,2.4); }
  private prompt23():string|null{
    for(const p of this.pickups23) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(12.5,1.2,2.2)) return this.toastT>=0?`烤面包机加热中——${Math.ceil(this.toastT)}秒后弹起`:this.toastCd>0?`烤面包机冷却 ${Math.ceil(this.toastCd)} 秒`:"给烤面包机定时——12秒后弹起声引她来厨房";
    if(this.near17(9.5,43.5,2.4)) return this.tvT>0?"电视雪花噪音响着——她会来客厅查":this.tvCd>0?`电视冷却 ${Math.ceil(this.tvCd)} 秒`:"开客厅电视——雪花噪音把她引来客厅";
    if(this.near17(44.5,19.5,2.3)) return this.curtainT>0?"躲在窗帘后面——再按互动出来（最多16秒）":"钻到窗帘后面躲藏（她很难察觉，最多16秒）";
    if(this.near17(71.5,44.5,2.4)) return this.pumpT>0?"水泵运转中——水声把她引向地下":this.pumpCd>0?`水泵冷却 ${Math.ceil(this.pumpCd)} 秒`:"开地下水泵——水声把她引来地下";
    if(this.near17(144.5,12.5,2.4)) return this.dustT>0?`阁楼落灰中 ${Math.ceil(this.dustT)} 秒——她更难察觉`:this.dustCd>0?`横梁冷却 ${Math.ceil(this.dustCd)} 秒`:"摇阁楼横梁——落灰遮眼，她更难察觉你";
    if(this.player.sneaking&&!this.near23Spot()){
      if(this.ice>0) return "撒冰块——她踩中滑倒8秒（40秒融化）";
      if(this.oil>0) return "泼机油——她踩中滑倒12秒"; }
    return null;
  }
  private interact23():boolean{
    for(const p of this.pickups23){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();
      if(p.kind==="ice"){this.ice++;this.toast(`拿到冰块（${this.ice}）——潜行时按互动撒脚下，她踩中滑倒8秒`);}
      else {this.oil++;this.toast(`拿到机油（${this.oil}）——潜行时按互动泼脚下，她踩中滑倒12秒`);}
      this.pushHud(true);return true; } }
    if(this.near17(12.5,1.2,2.2)){
      if(this.toastT>=0){this.toast("烤面包机已经定时了");return true;}
      if(this.toastCd>0){this.toast(`烤面包机冷却 ${Math.ceil(this.toastCd)} 秒`);return true;}
      this.toastT=12;this.audio.click();
      this.toast("烤面包机定时12秒——弹起声会引她来厨房，先去别处搜");
      this.pushHud(true);return true; }
    if(this.near17(9.5,43.5,2.4)){
      if(this.tvT>0){this.toast("电视正响着");return true;}
      if(this.tvCd>0){this.toast(`电视冷却 ${Math.ceil(this.tvCd)} 秒`);return true;}
      this.tvT=16;this.tvPulse=0;this.audio.click();
      this.toast("电视雪花噪音响起来——她会来客厅查，快绕开");
      if(this.settings.subtitles)this.showSubtitle("客厅电视雪花噪音");
      this.pushHud(true);return true; }
    if(this.near17(44.5,19.5,2.3)){
      if(this.curtainT>0){this.curtainT=0;this.toast("从窗帘后面钻出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<6){this.toast("她正盯着你——钻窗帘后会被拖出来，先甩开视线");return true;}
      this.curtainT=16;this.audio.creak("wardrobe");
      this.toast("躲到窗帘后面——她很难察觉你，最多16秒，再按互动出来");
      this.pushHud(true);return true; }
    if(this.near17(71.5,44.5,2.4)){
      if(this.pumpT>0){this.toast("水泵正转着");return true;}
      if(this.pumpCd>0){this.toast(`水泵冷却 ${Math.ceil(this.pumpCd)} 秒`);return true;}
      this.pumpT=14;this.pumpPulse=0;this.audio.click();
      this.toast("水泵轰隆隆转起来——水声把她引向地下，快上楼");
      if(this.settings.subtitles)this.showSubtitle("地下水泵声");
      this.pushHud(true);return true; }
    if(this.near17(144.5,12.5,2.4)){
      if(this.dustT>0){this.toast("灰正落着");return true;}
      if(this.dustCd>0){this.toast(`横梁冷却 ${Math.ceil(this.dustCd)} 秒`);return true;}
      this.dustT=25;this.audio.creak("wardrobe");
      this.unlockAchievement("dust-fall");
      this.toast("横梁一摇灰扑扑落下来——25秒内在阁楼她更难察觉你");
      this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near23Spot()&&(this.ice>0||this.oil>0)){
      const useIce=this.ice>0;
      if(useIce)this.ice--; else this.oil--;
      this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.7,16),
        new THREE.MeshStandardMaterial({color:useIce?0xbfe6f2:0x1c1c22,roughness:0.3,emissive:useIce?0xbfe6f2:0x1c1c22,emissiveIntensity:0.3}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);
      this.scene.add(mesh);
      if(useIce){ if(this.icePile)this.scene.remove(this.icePile.mesh);
        this.icePile={pos:this.player.pos.clone(),mesh,t:40};
        this.toast("冰块撒下了——她踩中滑倒8秒，40秒后融化"); }
      else { if(this.oilPile)this.scene.remove(this.oilPile.mesh);
        this.oilPile={pos:this.player.pos.clone(),mesh};
        this.toast("机油泼下了——她踩中滑倒12秒"); }
      this.pushHud(true);return true; }
    return false;
  }
  private update23(dt:number){
    this.toastCd=Math.max(0,this.toastCd-dt); this.tvCd=Math.max(0,this.tvCd-dt);
    this.pumpCd=Math.max(0,this.pumpCd-dt); this.dustCd=Math.max(0,this.dustCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    if(this.toastT>=0){ this.toastT-=dt;
      if(this.toastT<0){ this.toastCd=60;
        const tp=new THREE.Vector3(hxToWorld(12.5),0,hzToWorld(1.2));
        e?.hearNoise(tp,42,"decoy");this.audio.stinger(0.55);
        this.unlockAchievement("toaster-pop");
        if(this.settings.subtitles)this.showSubtitle("厨房烤面包弹起声");
        this.toast("烤面包弹起来了——她正往厨房去");this.pushHud(true);} }
    if(this.icePile){ this.icePile.t-=dt;
      if(this.icePile.t<=0){this.scene.remove(this.icePile.mesh);this.icePile=null;this.toast("冰块融化了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.icePile.pos)<1.6){
        this.scene.remove(this.icePile.mesh);this.icePile=null;
        e.knockDown(8);e.raiseAnger(1);this.audio.stinger(0.5);this.vibrate(60);
        this.unlockAchievement("ice-slip");
        this.toast("她踩中冰块滑倒了——8秒，快跑！");
        if(this.settings.subtitles)this.showSubtitle("她滑倒的声音");this.pushHud(true); } }
    if(this.oilPile&&e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.oilPile.pos)<1.6){
      this.scene.remove(this.oilPile.mesh);this.oilPile=null;
      e.knockDown(12);e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(70);
      this.toast("她踩中机油滑倒了——12秒，快跑！");
      if(this.settings.subtitles)this.showSubtitle("她滑倒的声音");this.pushHud(true); }
    if(this.tvT>0){ this.tvT-=dt; this.tvPulse-=dt;
      if(this.tvMesh)(this.tvMesh.material as THREE.MeshStandardMaterial).emissiveIntensity=0.25+Math.abs(Math.sin(t*17))*0.75;
      const vp=new THREE.Vector3(hxToWorld(9.5),0,hzToWorld(43.5));
      if(this.tvPulse<=0){this.tvPulse=3;e?.hearNoise(vp,40,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(vp)<3){
        this.tvT=0;this.tvCd=75;e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement("tv-static");
        this.toast("她把电视砸坏了——更生气了，冷却75秒");this.pushHud(true);
      } else if(this.tvT<=0){this.tvCd=75;this.toast("电视雪花停了——冷却75秒");this.pushHud(true);} }
    if(this.curtainT>0){ this.curtainT-=dt;
      if(e)e.noticeMult*=0.15;
      if(this.curtainT<=0){this.toast("窗帘晃动太明显——躲不住了，快走");this.pushHud(true);} }
    if(this.pumpT>0){ this.pumpT-=dt; this.pumpPulse-=dt;
      const pp=new THREE.Vector3(hxToWorld(71.5),0,hzToWorld(44.5));
      if(this.pumpPulse<=0){this.pumpPulse=3;e?.hearNoise(pp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(pp)<3){
        this.pumpT=0;this.pumpCd=70;e.raiseAnger(1);this.audio.stinger(0.5);this.vibrate(50);
        this.toast("她把水泵关掉了——更生气了，冷却70秒");this.pushHud(true);
      } else if(this.pumpT<=0){this.pumpCd=70;this.toast("水泵停了——冷却70秒");this.pushHud(true);} }
    if(this.dustT>0){ this.dustT-=dt;
      if(this.beamMesh)this.beamMesh.rotation.z=Math.sin(t*2.4)*0.04;
      if(e&&this.near17(144.5,12.5,6))e.noticeMult*=0.45;
      if(this.dustT<=0){this.dustCd=70;if(this.beamMesh)this.beamMesh.rotation.z=0;
        this.toast("灰落完了——冷却70秒");this.pushHud(true);} }
  }
  /* ---------------- v0.24 mechanisms (own geometry/names) ---------------- */
  private build24(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"glue",name:"胶水",x:3.5,y:0.85,z:1.5,color:0xe8d44d,geo:new THREE.CylinderGeometry(0.15,0.18,0.45,12)},
      {kind:"glue",name:"胶水",x:57.5,y:0.85,z:13.5,color:0xe8d44d,geo:new THREE.CylinderGeometry(0.15,0.18,0.45,12)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.22);
      this.pickups24.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    mk(21.5,1.0,1.2,new THREE.CylinderGeometry(0.28,0.34,0.55,14),0xb8c4cc,0.14); // kitchen kettle
    mk(55.5,0.95,7.5,new THREE.BoxGeometry(1.1,0.55,0.6),0x4a3a52,0.1); // sewing machine
    mk(54.5,0.8,38.5,new THREE.BoxGeometry(1.7,1.6,0.9),0x8a6f4d,0.07); // storage boxes
    mk(16.5,0.75,55.5,new THREE.CylinderGeometry(0.14,0.14,1.5,10),0x5a7a8a,0.12); // backyard tap
    this.mannequinMesh=mk(127.5,1.05,2.5,new THREE.CylinderGeometry(0.32,0.45,2.1,12),0xc9b8a8,0.08); // attic mannequin
    this.genMesh=mk(75.5,0.65,60.5,new THREE.BoxGeometry(1.5,1.3,0.9),0x6a4a2a,0.1); // basement generator
  }
  private line24():string{ const b:string[]=[];
    if(this.kettleT>=0)b.push(`🫖水壶${Math.ceil(this.kettleT)}秒后鸣笛`);
    if(this.glue)b.push(`🧴胶水${this.glue}[潜行互动涂]`);
    if(this.sewingT>0)b.push(`🧵缝纫机${Math.ceil(this.sewingT)}秒`);
    if(this.boxT>0)b.push(`📦纸箱躲藏${Math.ceil(this.boxT)}秒`);
    if(this.tapT>0)b.push(`🚿水龙头${Math.ceil(this.tapT)}秒`);
    if(this.genT>0)b.push(`⚙发电机${Math.ceil(this.genT)}秒·手电回电`);
    return b.length?" · "+b.join(" "):""; }
  private near24Spot(){ return this.near17(21.5,1.2,2.2)||this.near17(55.5,7.5,2.4)||this.near17(54.5,38.5,2.4)||this.near17(16.5,55.5,2.4)||this.near17(127.5,2.5,2.4)||this.near17(75.5,60.5,2.4); }
  private prompt24():string|null{
    for(const p of this.pickups24) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(21.5,1.2,2.2)) return this.kettleT>=0?`电水壶加热中——${Math.ceil(this.kettleT)}秒后鸣笛`:this.kettleCd>0?`电水壶冷却 ${Math.ceil(this.kettleCd)} 秒`:"烧电水壶——10秒后鸣笛声引她来厨房";
    if(this.near17(55.5,7.5,2.4)) return this.sewingT>0?"缝纫机哒哒响着——她会来缝纫间查":this.sewingCd>0?`缝纫机冷却 ${Math.ceil(this.sewingCd)} 秒`:"开缝纫机——哒哒声把她引来缝纫间";
    if(this.near17(54.5,38.5,2.4)) return this.boxT>0?"躲在纸箱堆后面——再按互动出来（最多18秒）":"钻到纸箱堆后面躲藏（她很难察觉，最多18秒）";
    if(this.near17(16.5,55.5,2.4)) return this.tapT>0?"水龙头哗哗响着——她会来后院查":this.tapCd>0?`水龙头冷却 ${Math.ceil(this.tapCd)} 秒`:"开后院水龙头——水声把她引来后院";
    if(this.near17(127.5,2.5,2.4)) return this.mannequinCd>0?`模特倒着——${Math.ceil(this.mannequinCd)}秒后才能再推`:"推倒阁楼模特——哐当一声引她来阁楼";
    if(this.near17(75.5,60.5,2.4)) return this.genT>0?"发电机轰隆响着——手电在回电，她会来地下":this.genCd>0?`发电机冷却 ${Math.ceil(this.genCd)} 秒`:"开发电机——轰隆声引她来地下，手电慢慢回电";
    if(this.player.sneaking&&!this.near24Spot()&&this.glue>0) return "涂胶水——她踩中被粘住7秒（60秒干）";
    return null;
  }
  private interact24():boolean{
    for(const p of this.pickups24){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.glue++;
      this.toast(`拿到胶水（${this.glue}）——潜行时按互动涂脚下，她踩中被粘住7秒`);
      this.pushHud(true);return true; } }
    if(this.near17(21.5,1.2,2.2)){
      if(this.kettleT>=0){this.toast("电水壶已经在烧了");return true;}
      if(this.kettleCd>0){this.toast(`电水壶冷却 ${Math.ceil(this.kettleCd)} 秒`);return true;}
      this.kettleT=10;this.audio.click();
      this.toast("电水壶烧上了——10秒后鸣笛声会引她来厨房，先去别处搜");
      this.pushHud(true);return true; }
    if(this.near17(55.5,7.5,2.4)){
      if(this.sewingT>0){this.toast("缝纫机正响着");return true;}
      if(this.sewingCd>0){this.toast(`缝纫机冷却 ${Math.ceil(this.sewingCd)} 秒`);return true;}
      this.sewingT=14;this.sewingPulse=0;this.audio.click();
      this.toast("缝纫机哒哒哒响起来——她会来缝纫间查，快绕开");
      if(this.settings.subtitles)this.showSubtitle("缝纫间缝纫机声");
      this.pushHud(true);return true; }
    if(this.near17(54.5,38.5,2.4)){
      if(this.boxT>0){this.boxT=0;this.toast("从纸箱堆后面钻出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<6){this.toast("她正盯着你——钻纸箱后会被拖出来，先甩开视线");return true;}
      this.boxT=18;this.audio.creak("wardrobe");
      this.toast("躲到纸箱堆后面——她很难察觉你，最多18秒，再按互动出来");
      this.pushHud(true);return true; }
    if(this.near17(16.5,55.5,2.4)){
      if(this.tapT>0){this.toast("水龙头正响着");return true;}
      if(this.tapCd>0){this.toast(`水龙头冷却 ${Math.ceil(this.tapCd)} 秒`);return true;}
      this.tapT=16;this.tapPulse=0;this.audio.click();
      this.toast("水龙头哗哗哗——水声把她引来后院，快进屋");
      if(this.settings.subtitles)this.showSubtitle("后院水龙头声");
      this.pushHud(true);return true; }
    if(this.near17(127.5,2.5,2.4)){
      if(this.mannequinCd>0){this.toast("模特已经倒了——过一阵才能再推");return true;}
      this.mannequinCd=80;
      if(this.mannequinMesh)this.mannequinMesh.rotation.z=Math.PI/2.2;
      const mp=new THREE.Vector3(hxToWorld(127.5),0,hzToWorld(2.5));
      this.activeEnemy?.hearNoise(mp,38,"decoy");this.audio.stinger(0.6);this.vibrate(60);
      this.unlockAchievement("mannequin-fall");
      this.toast("模特哐当倒下——她正往阁楼来，快下楼！");
      if(this.settings.subtitles)this.showSubtitle("阁楼模特倒下声");
      this.pushHud(true);return true; }
    if(this.near17(75.5,60.5,2.4)){
      if(this.genT>0){this.toast("发电机正转着");return true;}
      if(this.genCd>0){this.toast(`发电机冷却 ${Math.ceil(this.genCd)} 秒`);return true;}
      this.genT=18;this.genPulse=0;this.audio.click();
      this.toast("发电机轰隆隆——手电在回电，她会来地下查，快上楼");
      if(this.settings.subtitles)this.showSubtitle("地下发电机声");
      this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near24Spot()&&this.glue>0){
      this.glue--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.7,16),
        new THREE.MeshStandardMaterial({color:0xe8d44d,roughness:0.3,emissive:0xe8d44d,emissiveIntensity:0.3}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);
      this.scene.add(mesh);
      if(this.gluePile)this.scene.remove(this.gluePile.mesh);
      this.gluePile={pos:this.player.pos.clone(),mesh,t:60};
      this.toast("胶水涂下了——她踩中被粘住7秒，60秒后干");
      this.pushHud(true);return true; }
    return false;
  }
  private update24(dt:number){
    this.kettleCd=Math.max(0,this.kettleCd-dt); this.sewingCd=Math.max(0,this.sewingCd-dt);
    this.tapCd=Math.max(0,this.tapCd-dt); this.mannequinCd=Math.max(0,this.mannequinCd-dt);
    this.genCd=Math.max(0,this.genCd-dt);
    if(this.mannequinCd<=0&&this.mannequinMesh&&this.mannequinMesh.rotation.z!==0)this.mannequinMesh.rotation.z=0;
    const e=this.activeEnemy; const t=performance.now()/1000;
    if(this.kettleT>=0){ this.kettleT-=dt;
      if(this.kettleT<0){ this.kettleCd=60;
        const kp=new THREE.Vector3(hxToWorld(21.5),0,hzToWorld(1.2));
        e?.hearNoise(kp,42,"decoy");this.audio.stinger(0.55);
        this.unlockAchievement("kettle-whistle");
        if(this.settings.subtitles)this.showSubtitle("厨房电水壶鸣笛声");
        this.toast("电水壶鸣笛了——她正往厨房去");this.pushHud(true);} }
    if(this.gluePile){ this.gluePile.t-=dt;
      if(this.gluePile.t<=0){this.scene.remove(this.gluePile.mesh);this.gluePile=null;this.toast("胶水干了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.gluePile.pos)<1.6){
        this.scene.remove(this.gluePile.mesh);this.gluePile=null;
        e.stun(7);e.raiseAnger(1);this.audio.stinger(0.5);this.vibrate(60);
        this.unlockAchievement("glue-trap");
        this.toast("她踩中胶水被粘住了——7秒，快跑！");
        if(this.settings.subtitles)this.showSubtitle("她挣扎的声音");this.pushHud(true); } }
    if(this.sewingT>0){ this.sewingT-=dt; this.sewingPulse-=dt;
      const sp=new THREE.Vector3(hxToWorld(55.5),0,hzToWorld(7.5));
      if(this.sewingPulse<=0){this.sewingPulse=3;e?.hearNoise(sp,40,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(sp)<3){
        this.sewingT=0;this.sewingCd=70;e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement("sewing-machine");
        this.toast("她把缝纫机砸坏了——更生气了，冷却70秒");this.pushHud(true);
      } else if(this.sewingT<=0){this.sewingCd=70;this.toast("缝纫机停了——冷却70秒");this.pushHud(true);} }
    if(this.boxT>0){ this.boxT-=dt;
      if(e)e.noticeMult*=0.15;
      if(this.boxT<=0){this.toast("纸箱晃动太明显——躲不住了，快走");this.pushHud(true);} }
    if(this.tapT>0){ this.tapT-=dt; this.tapPulse-=dt;
      const tp=new THREE.Vector3(hxToWorld(16.5),0,hzToWorld(55.5));
      if(this.tapPulse<=0){this.tapPulse=3;e?.hearNoise(tp,40,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(tp)<3){
        this.tapT=0;this.tapCd=70;e.raiseAnger(1);this.audio.stinger(0.5);this.vibrate(50);
        this.toast("她把水龙头关掉了——更生气了，冷却70秒");this.pushHud(true);
      } else if(this.tapT<=0){this.tapCd=70;this.toast("水龙头停了——冷却70秒");this.pushHud(true);} }
    if(this.genT>0){ this.genT-=dt; this.genPulse-=dt;
      this.player.battery=Math.min(1,this.player.battery+dt*0.012);
      if(this.genMesh)this.genMesh.position.y=0.65+Math.sin(t*31)*0.02;
      const gp=new THREE.Vector3(hxToWorld(75.5),0,hzToWorld(60.5));
      if(this.genPulse<=0){this.genPulse=3;e?.hearNoise(gp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(gp)<3){
        this.genT=0;this.genCd=80;e.raiseAnger(1);this.audio.stinger(0.6);this.vibrate(70);
        this.unlockAchievement("generator");
        if(this.genMesh)this.genMesh.position.y=0.65;
        this.toast("她把发电机砸坏了——更生气了，冷却80秒");this.pushHud(true);
      } else if(this.genT<=0){this.genCd=80;if(this.genMesh)this.genMesh.position.y=0.65;
        this.toast("发电机停了——冷却80秒");this.pushHud(true);} }
  }

  /* ---------------- v0.25 research-round mechanisms (own geometry/names) ---------------- */
  private build25(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"marbles",name:"弹珠",x:20.5,y:0.85,z:16.5,color:0x4da3ff,geo:new THREE.SphereGeometry(0.22,14,10)},
      {kind:"marbles",name:"弹珠",x:48.5,y:0.85,z:28.5,color:0xff6b9d,geo:new THREE.SphereGeometry(0.22,14,10)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups25.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    mk(30.5,0.95,3.5,new THREE.BoxGeometry(0.95,0.42,0.75),0x333a44,0.1); // study typewriter
    mk(24.5,1.0,28.5,new THREE.BoxGeometry(1.5,2.0,0.8),0x6e5638,0.07); // stair cupboard
    this.drillMesh=mk(6.5,0.95,3.5,new THREE.BoxGeometry(0.85,0.45,0.5),0xc23b2e,0.14); // workshop drill
    mk(135.5,0.9,5.5,new THREE.BoxGeometry(0.62,0.42,0.62),0x8a5aa8,0.18); // attic music box
    mk(18.5,1.0,4.5,new THREE.CylinderGeometry(0.34,0.38,0.62,14),0xd8dde2,0.16); // kitchen pressure cooker
    this.windMesh=mk(8.5,1.55,62.5,new THREE.CylinderGeometry(0.75,0.75,0.1,8),0xc9a86a,0.12); // backyard windmill
    if(this.windMesh)this.windMesh.rotation.x=Math.PI/2;
    mk(48.5,0.55,19.5,new THREE.BoxGeometry(2.0,0.85,0.95),0xe8ecef,0.08); // bathroom tub
  }
  private line25():string{ const b:string[]=[];
    if(this.typeT>0)b.push(`⌨打字机${Math.ceil(this.typeT)}秒`);
    if(this.marbles)b.push(`🔵弹珠${this.marbles}[潜行互动撒]`);
    if(this.stairHideT>0)b.push(`🚪楼梯柜躲藏${Math.ceil(this.stairHideT)}秒`);
    if(this.drillT>0)b.push(`🔩电钻${Math.ceil(this.drillT)}秒`);
    if(this.musicT>=0)b.push(`🎵八音盒${Math.ceil(this.musicT)}秒后响`);
    if(this.cookerT>=0)b.push(`🍲高压锅${Math.ceil(this.cookerT)}秒后喷气`);
    if(this.windT>0)b.push(`🎐风车${Math.ceil(this.windT)}秒`);
    if(this.bathT>0)b.push(`🛁浴缸躲藏${Math.ceil(this.bathT)}秒`);
    return b.length?" · "+b.join(" "):""; }
  private near25Spot(){ return this.near17(30.5,3.5,2.3)||this.near17(24.5,28.5,2.4)||this.near17(6.5,3.5,2.3)||this.near17(135.5,5.5,2.3)||this.near17(18.5,4.5,2.3)||this.near17(8.5,62.5,2.4)||this.near17(48.5,19.5,2.4); }
  private prompt25():string|null{
    for(const p of this.pickups25) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(30.5,3.5,2.3)) return this.typeT>0?"打字机哒哒响着——她会来书房查":this.typeCd>0?`打字机冷却 ${Math.ceil(this.typeCd)} 秒`:"敲打字机——哒哒声把她引来书房";
    if(this.near17(24.5,28.5,2.4)) return this.stairHideT>0?"躲在楼梯柜里——再按互动出来（最多16秒）":"钻进楼梯柜躲藏（她很难察觉，最多16秒）";
    if(this.near17(6.5,3.5,2.3)) return this.drillT>0?"电钻滋滋响着——她会来工坊查":this.drillCd>0?`电钻冷却 ${Math.ceil(this.drillCd)} 秒`:"开工坊电钻——滋滋声把她引来工坊";
    if(this.near17(135.5,5.5,2.3)) return this.musicT>=0?`八音盒上好弦——${Math.ceil(this.musicT)}秒后响`:this.musicCd>0?`八音盒冷却 ${Math.ceil(this.musicCd)} 秒`:"给八音盒上弦——18秒后响声引她来阁楼";
    if(this.near17(18.5,4.5,2.3)) return this.cookerT>=0?`高压锅加热中——${Math.ceil(this.cookerT)}秒后喷气`:this.cookerCd>0?`高压锅冷却 ${Math.ceil(this.cookerCd)} 秒`:"烧高压锅——12秒后喷气声引她来厨房";
    if(this.near17(8.5,62.5,2.4)) return this.windT>0?"风车吱呀转着——她会来后院查":"拨后院风车——吱呀声把她引来后院";
    if(this.near17(48.5,19.5,2.4)) return this.bathT>0?"躺在浴缸里躲着——再按互动出来（最多15秒）":"躺进浴缸躲藏（她很难察觉，最多15秒）";
    if(this.player.sneaking&&!this.near25Spot()&&this.marbles>0) return "撒弹珠——她踩中滑倒6秒（45秒后滚散）";
    return null;
  }
  private interact25():boolean{
    for(const p of this.pickups25){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.marbles++;
      this.toast(`拿到弹珠（${this.marbles}）——潜行时按互动撒脚下，她踩中滑倒6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(30.5,3.5,2.3)){
      if(this.typeT>0){this.toast("打字机正响着");return true;}
      if(this.typeCd>0){this.toast(`打字机冷却 ${Math.ceil(this.typeCd)} 秒`);return true;}
      this.typeT=14;this.typePulse=0;this.audio.click();
      this.toast("打字机哒哒哒响起来——她会来书房查，快绕开");
      if(this.settings.subtitles)this.showSubtitle("书房打字机声");
      this.pushHud(true);return true; }
    if(this.near17(24.5,28.5,2.4)){
      if(this.stairHideT>0){this.stairHideT=0;this.toast("从楼梯柜里钻出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<6){this.toast("她正盯着你——钻楼梯柜会被拖出来，先甩开视线");return true;}
      this.stairHideT=16;this.audio.creak("wardrobe");
      this.toast("躲进楼梯柜——她很难察觉你，最多16秒，再按互动出来");
      this.pushHud(true);return true; }
    if(this.near17(6.5,3.5,2.3)){
      if(this.drillT>0){this.toast("电钻正转着");return true;}
      if(this.drillCd>0){this.toast(`电钻冷却 ${Math.ceil(this.drillCd)} 秒`);return true;}
      this.drillT=14;this.drillPulse=0;this.audio.click();
      this.toast("电钻滋滋滋——她会来工坊查，快绕开");
      if(this.settings.subtitles)this.showSubtitle("工坊电钻声");
      this.pushHud(true);return true; }
    if(this.near17(135.5,5.5,2.3)){
      if(this.musicT>=0){this.toast("八音盒已经上好弦了");return true;}
      if(this.musicCd>0){this.toast(`八音盒冷却 ${Math.ceil(this.musicCd)} 秒`);return true;}
      this.musicT=18;this.audio.click();
      this.toast("八音盒上好弦——18秒后响声会引她来阁楼，先下楼");
      this.pushHud(true);return true; }
    if(this.near17(18.5,4.5,2.3)){
      if(this.cookerT>=0){this.toast("高压锅已经在烧了");return true;}
      if(this.cookerCd>0){this.toast(`高压锅冷却 ${Math.ceil(this.cookerCd)} 秒`);return true;}
      this.cookerT=12;this.audio.click();
      this.toast("高压锅烧上了——12秒后喷气声会引她来厨房，先去别处搜");
      this.pushHud(true);return true; }
    if(this.near17(8.5,62.5,2.4)){
      if(this.windT>0){this.toast("风车正转着");return true;}
      this.windT=18;this.windPulse=0;this.audio.click();
      this.toast("风车吱呀吱呀转起来——她会来后院查，快进屋");
      if(this.settings.subtitles)this.showSubtitle("后院风车声");
      this.pushHud(true);return true; }
    if(this.near17(48.5,19.5,2.4)){
      if(this.bathT>0){this.bathT=0;this.toast("从浴缸里爬出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<6){this.toast("她正盯着你——躺浴缸会被拖出来，先甩开视线");return true;}
      this.bathT=15;this.audio.creak("wardrobe");
      this.toast("躺进浴缸躲藏——她很难察觉你，最多15秒，再按互动出来");
      this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near25Spot()&&this.marbles>0){
      this.marbles--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.75,16),
        new THREE.MeshStandardMaterial({color:0x4da3ff,roughness:0.25,emissive:0x4da3ff,emissiveIntensity:0.35}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);
      this.scene.add(mesh);
      if(this.marblePile)this.scene.remove(this.marblePile.mesh);
      this.marblePile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("弹珠撒下了——她踩中滑倒6秒，45秒后滚散");
      this.pushHud(true);return true; }
    return false;
  }
  private update25(dt:number){
    this.typeCd=Math.max(0,this.typeCd-dt); this.drillCd=Math.max(0,this.drillCd-dt);
    this.musicCd=Math.max(0,this.musicCd-dt); this.cookerCd=Math.max(0,this.cookerCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    if(this.typeT>0){ this.typeT-=dt; this.typePulse-=dt;
      const tp=new THREE.Vector3(hxToWorld(30.5),0,hzToWorld(3.5));
      if(this.typePulse<=0){this.typePulse=3;e?.hearNoise(tp,40,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(tp)<3){
        this.typeT=0;this.typeCd=70;e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement("typewriter");
        this.toast("她把打字机砸坏了——更生气了，冷却70秒");this.pushHud(true);
      } else if(this.typeT<=0){this.typeCd=70;this.toast("打字机停了——冷却70秒");this.pushHud(true);} }
    if(this.marblePile){ this.marblePile.t-=dt;
      if(this.marblePile.t<=0){this.scene.remove(this.marblePile.mesh);this.marblePile=null;this.toast("弹珠滚散了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.marblePile.pos)<1.6){
        this.scene.remove(this.marblePile.mesh);this.marblePile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.5);this.vibrate(60);
        this.unlockAchievement("marbles");
        this.toast("她踩中弹珠滑倒了——6秒，快跑！");
        if(this.settings.subtitles)this.showSubtitle("她滑倒的声音");this.pushHud(true); } }
    if(this.stairHideT>0){ this.stairHideT-=dt;
      if(e)e.noticeMult*=0.15;
      if(this.stairHideT<=0){this.toast("楼梯柜闷不住了——躲不住了，快走");this.pushHud(true);} }
    if(this.drillT>0){ this.drillT-=dt; this.drillPulse-=dt;
      if(this.drillMesh)this.drillMesh.position.y=0.95+Math.sin(t*37)*0.015;
      const dp=new THREE.Vector3(hxToWorld(6.5),0,hzToWorld(3.5));
      if(this.drillPulse<=0){this.drillPulse=3;e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        this.drillT=0;this.drillCd=70;e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        if(this.drillMesh)this.drillMesh.position.y=0.95;
        this.toast("她把电钻砸坏了——更生气了，冷却70秒");this.pushHud(true);
      } else if(this.drillT<=0){this.drillCd=70;if(this.drillMesh)this.drillMesh.position.y=0.95;
        this.toast("电钻停了——冷却70秒");this.pushHud(true);} }
    if(this.musicT>=0){ this.musicT-=dt;
      if(this.musicT<0){ this.musicCd=75;
        const mp=new THREE.Vector3(hxToWorld(135.5),0,hzToWorld(5.5));
        e?.hearNoise(mp,42,"decoy");this.audio.stinger(0.45);
        this.unlockAchievement("music-box");
        if(this.settings.subtitles)this.showSubtitle("阁楼八音盒声");
        this.toast("八音盒响了——她正往阁楼去");this.pushHud(true);} }
    if(this.cookerT>=0){ this.cookerT-=dt;
      if(this.cookerT<0){ this.cookerCd=60;
        const cp=new THREE.Vector3(hxToWorld(18.5),0,hzToWorld(4.5));
        e?.hearNoise(cp,42,"decoy");this.audio.stinger(0.55);
        this.unlockAchievement("pressure-cooker");
        if(this.settings.subtitles)this.showSubtitle("厨房高压锅喷气声");
        this.toast("高压锅喷气了——她正往厨房去");this.pushHud(true);} }
    if(this.windT>0){ this.windT-=dt; this.windPulse-=dt;
      if(this.windMesh)this.windMesh.rotation.z+=dt*2.6;
      const wp=new THREE.Vector3(hxToWorld(8.5),0,hzToWorld(62.5));
      if(this.windPulse<=0){this.windPulse=3;e?.hearNoise(wp,40,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(wp)<3){
        this.windT=0;e.raiseAnger(1);this.audio.stinger(0.5);this.vibrate(50);
        this.unlockAchievement("windmill");
        this.toast("她把风车按停了——更生气了");this.pushHud(true);
      } else if(this.windT<=0){this.toast("风车停了");this.pushHud(true);} }
    if(this.bathT>0){ this.bathT-=dt;
      if(e)e.noticeMult*=0.15;
      if(this.bathT<=0){this.toast("浴缸里躺不住了——躲不住了，快走");this.pushHud(true);} }
  }


  private build26(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"perfume",name:"香水瓶",x:44.5,y:0.85,z:2.5,color:0xff8fd0,geo:new THREE.CylinderGeometry(0.16,0.2,0.5,12)},
      {kind:"perfume",name:"香水瓶",x:55.5,y:0.85,z:2.5,color:0xb48fff,geo:new THREE.CylinderGeometry(0.16,0.2,0.5,12)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.3);
      this.pickups26.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.sawMesh=mk(24.5,0.8,61.5,new THREE.BoxGeometry(1.1,0.45,0.4),0xd86a20,0.16); // shed chainsaw
    mk(133.5,1.1,73.5,new THREE.TorusGeometry(0.42,0.07,8,18),0x8a929c,0.12); // sewer chain ring
    this.dryerMesh=mk(40.5,1.0,13.5,new THREE.BoxGeometry(0.7,0.35,0.35),0xe8e2d4,0.14); // bathroom hair dryer
    this.cradleMesh=mk(57.5,0.7,24.5,new THREE.BoxGeometry(1.5,0.8,0.9),0xc9a0b8,0.1); // nursery cradle
    mk(15.5,0.12,68.5,new THREE.CylinderGeometry(0.3,0.2,0.14,14),0x9aa2ac,0.14); // dog bowl
    this.cartMesh=mk(92.5,0.55,60.5,new THREE.BoxGeometry(1.6,0.9,1.1),0x5c5148,0.08); // mine cart
    mk(83.5,0.75,2.5,new THREE.CylinderGeometry(0.42,0.5,0.85,14),0xe8ecef,0.1); // upper-bathroom toilet
  }
  private line26():string{ const b:string[]=[];
    if(this.sawT>0)b.push(`🪚链锯${Math.ceil(this.sawT)}秒`);
    if(this.chainT>0)b.push(`⛓铁链引蛛${Math.ceil(this.chainT)}秒`);
    if(this.dryerT>0)b.push(`💨吹风机${Math.ceil(this.dryerT)}秒`);
    if(this.cradleCd>0)b.push(`🛏摇篮冷却${Math.ceil(this.cradleCd)}秒`);
    if(this.bowlCd>0)b.push(`🐕狗盆冷却${Math.ceil(this.bowlCd)}秒`);
    if(this.cartCd>0)b.push(`🛒矿车冷却${Math.ceil(this.cartCd)}秒`);
    if(this.flushCd>0)b.push(`🚽冲水冷却${Math.ceil(this.flushCd)}秒`);
    if(this.perfume)b.push(`🌸香水${this.perfume}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near26Spot(){ return this.near17(24.5,61.5,2.3)||this.near17(133.5,73.5,2.3)||this.near17(40.5,13.5,2.3)||this.near17(57.5,24.5,2.3)||this.near17(15.5,68.5,2.0)||this.near17(92.5,60.5,2.4)||this.near17(83.5,2.5,2.3); }
  private prompt26():string|null{
    for(const p of this.pickups26) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(24.5,61.5,2.3)) return this.sawT>0?"链锯轰鸣着——她会来棚屋查":this.sawCd>0?`链锯冷却 ${Math.ceil(this.sawCd)} 秒`:"开棚屋链锯——轰鸣声把她引来棚屋";
    if(this.near17(133.5,73.5,2.3)) return this.chainT>0?"铁链哗啦响着——蜘蛛被引去排水道了":this.chainCd>0?`铁链冷却 ${Math.ceil(this.chainCd)} 秒`:"拉下水道铁链——哗啦声把蜘蛛引去排水道";
    if(this.near17(40.5,13.5,2.3)) return this.dryerT>0?"吹风机嗡嗡响着——她会来浴室查":this.dryerCd>0?`吹风机冷却 ${Math.ceil(this.dryerCd)} 秒`:"开浴室吹风机——嗡嗡声把她引来浴室";
    if(this.near17(57.5,24.5,2.3)) return this.cradleCd>0?`摇篮冷却 ${Math.ceil(this.cradleCd)} 秒`:"摇婴儿房摇篮——她在附近可能被安抚，也会往这边来";
    if(this.near17(15.5,68.5,2.0)) return this.bowlCd>0?`狗盆冷却 ${Math.ceil(this.bowlCd)} 秒`:"敲后院狗盆——狗叫把她引来后院";
    if(this.near17(92.5,60.5,2.4)) return this.cartCd>0?`矿车冷却 ${Math.ceil(this.cartCd)} 秒`:"推地下隧道矿车——哐当声把她引来地下隧道";
    if(this.near17(83.5,2.5,2.3)) return this.flushCd>0?`冲水冷却 ${Math.ceil(this.flushCd)} 秒`:"冲上层浴室马桶——哗啦水声把她引来上层浴室";
    if(this.player.sneaking&&!this.near26Spot()&&this.perfume>0) return "撒香水——她踩中停下闻香5秒（40秒后散香）";
    return null;
  }
  private interact26():boolean{
    for(const p of this.pickups26){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.perfume++;
      this.toast(`拿到香水瓶（${this.perfume}）——潜行时按互动撒脚下，她踩中停下闻香5秒`);
      this.pushHud(true);return true; } }
    if(this.near17(24.5,61.5,2.3)){
      if(this.sawT>0){this.toast("链锯正轰鸣着");return true;}
      if(this.sawCd>0){this.toast(`链锯冷却 ${Math.ceil(this.sawCd)} 秒`);return true;}
      this.sawT=14;this.sawPulse=0;this.audio.click();
      this.toast("链锯轰隆隆响起来——她会来棚屋查，快进屋");
      if(this.settings.subtitles)this.showSubtitle("棚屋链锯声");
      this.pushHud(true);return true; }
    if(this.near17(133.5,73.5,2.3)){
      if(this.chainT>0){this.toast("铁链正哗啦响着");return true;}
      if(this.chainCd>0){this.toast(`铁链冷却 ${Math.ceil(this.chainCd)} 秒`);return true;}
      if(this.mode.id==="practice"){this.toast("练习模式没有蜘蛛——铁链拉了也没用");return true;}
      this.chainT=20;this.audio.stinger(0.5);this.unlockAchievement("chain-spider");
      this.toast("铁链哗啦啦响——蜘蛛被引去排水道了，趁现在搜柜子");
      if(this.settings.subtitles)this.showSubtitle("下水道铁链声");
      this.pushHud(true);return true; }
    if(this.near17(40.5,13.5,2.3)){
      if(this.dryerT>0){this.toast("吹风机正嗡嗡响着");return true;}
      if(this.dryerCd>0){this.toast(`吹风机冷却 ${Math.ceil(this.dryerCd)} 秒`);return true;}
      this.dryerT=14;this.dryerPulse=0;this.audio.click();
      this.toast("吹风机嗡嗡嗡——她会来浴室查，快从另一边绕走");
      if(this.settings.subtitles)this.showSubtitle("浴室吹风机声");
      this.pushHud(true);return true; }
    if(this.near17(57.5,24.5,2.3)){
      if(this.cradleCd>0){this.toast(`摇篮冷却 ${Math.ceil(this.cradleCd)} 秒`);return true;}
      this.cradleCd=75;this.cradleSwingT=6;this.audio.stinger(0.4);
      const e=this.activeEnemy; const cp=new THREE.Vector3(hxToWorld(57.5),0,hzToWorld(24.5));
      if(e&&!e.downed&&e.state!=="dormant"&&e.state!=="chase"&&e.pos.distanceTo(cp)<13&&e.anger>0){
        e.anger=Math.max(0,e.anger-1);this.unlockAchievement("cradle");
        this.toast("摇篮轻轻晃着——她停下听了听，怒气降了一阶");
      } else { e?.hearNoise(cp,40,"decoy"); this.toast("摇篮吱呀吱呀——她正往婴儿房来，快躲好"); }
      if(this.settings.subtitles)this.showSubtitle("婴儿房摇篮声");this.pushHud(true);return true; }
    if(this.near17(15.5,68.5,2.0)){
      if(this.bowlCd>0){this.toast(`狗盆冷却 ${Math.ceil(this.bowlCd)} 秒`);return true;}
      this.bowlCd=70;this.audio.stinger(0.55);this.unlockAchievement("dog-bowl");
      const bp=new THREE.Vector3(hxToWorld(15.5),0,hzToWorld(68.5));
      this.activeEnemy?.hearNoise(bp,42,"decoy");
      this.toast("狗盆哐当一敲，狗叫起来——她正往后院来，快进屋");
      if(this.settings.subtitles)this.showSubtitle("后院狗叫声");this.pushHud(true);return true; }
    if(this.near17(92.5,60.5,2.4)){
      if(this.cartCd>0){this.toast(`矿车冷却 ${Math.ceil(this.cartCd)} 秒`);return true;}
      this.cartCd=80;this.cartRollT=4;this.audio.stinger(0.55);this.unlockAchievement("mine-cart");
      const mp=new THREE.Vector3(hxToWorld(92.5),0,hzToWorld(60.5));
      this.activeEnemy?.hearNoise(mp,42,"decoy");
      this.toast("矿车哐当哐当滚起来——她正往地下隧道来，快上楼");
      if(this.settings.subtitles)this.showSubtitle("地下隧道矿车声");this.pushHud(true);return true; }
    if(this.near17(83.5,2.5,2.3)){
      if(this.flushCd>0){this.toast(`冲水冷却 ${Math.ceil(this.flushCd)} 秒`);return true;}
      this.flushCd=60;this.audio.stinger(0.5);this.unlockAchievement("flush");
      const fp=new THREE.Vector3(hxToWorld(83.5),0,hzToWorld(2.5));
      this.activeEnemy?.hearNoise(fp,42,"decoy");
      this.toast("马桶哗啦啦冲水——她正往上层浴室来，快下楼");
      if(this.settings.subtitles)this.showSubtitle("上层浴室冲水声");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near26Spot()&&this.perfume>0){
      this.perfume--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.75,16),
        new THREE.MeshStandardMaterial({color:0xff8fd0,roughness:0.25,emissive:0xff8fd0,emissiveIntensity:0.35}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);
      this.scene.add(mesh);
      if(this.perfumePile)this.scene.remove(this.perfumePile.mesh);
      this.perfumePile={pos:this.player.pos.clone(),mesh,t:40};
      this.toast("香水撒下了——她踩中停下闻香5秒，40秒后散香");
      this.pushHud(true);return true; }
    return false;
  }
  private update26(dt:number){
    this.sawCd=Math.max(0,this.sawCd-dt); this.chainCd=Math.max(0,this.chainCd-dt);
    this.dryerCd=Math.max(0,this.dryerCd-dt); this.cradleCd=Math.max(0,this.cradleCd-dt);
    this.bowlCd=Math.max(0,this.bowlCd-dt); this.cartCd=Math.max(0,this.cartCd-dt);
    this.flushCd=Math.max(0,this.flushCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    if(this.sawT>0){ this.sawT-=dt; this.sawPulse-=dt;
      if(this.sawMesh)this.sawMesh.position.y=0.8+Math.sin(t*41)*0.02;
      const sp=new THREE.Vector3(hxToWorld(24.5),0,hzToWorld(61.5));
      if(this.sawPulse<=0){this.sawPulse=3;e?.hearNoise(sp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(sp)<3){
        this.sawT=0;this.sawCd=70;e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement("chainsaw");
        if(this.sawMesh)this.sawMesh.position.y=0.8;
        this.toast("她把链锯砸坏了——更生气了，冷却70秒");this.pushHud(true);
      } else if(this.sawT<=0){this.sawCd=70;if(this.sawMesh)this.sawMesh.position.y=0.8;
        this.toast("链锯停了——冷却70秒");this.pushHud(true);} }
    if(this.chainT>0){ this.chainT-=dt;
      if(this.chainT<=0){this.chainCd=75;this.toast("铁链声停了——蜘蛛要回来了");this.pushHud(true);} }
    if(this.dryerT>0){ this.dryerT-=dt; this.dryerPulse-=dt;
      if(this.dryerMesh)this.dryerMesh.position.y=1.0+Math.sin(t*33)*0.015;
      const dp=new THREE.Vector3(hxToWorld(40.5),0,hzToWorld(13.5));
      if(this.dryerPulse<=0){this.dryerPulse=3;e?.hearNoise(dp,40,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        this.dryerT=0;this.dryerCd=70;e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement("hair-dryer");
        if(this.dryerMesh)this.dryerMesh.position.y=1.0;
        this.toast("她把吹风机关掉了——更生气了，冷却70秒");this.pushHud(true);
      } else if(this.dryerT<=0){this.dryerCd=70;if(this.dryerMesh)this.dryerMesh.position.y=1.0;
        this.toast("吹风机停了——冷却70秒");this.pushHud(true);} }
    if(this.cradleSwingT>0){ this.cradleSwingT-=dt;
      if(this.cradleMesh)this.cradleMesh.rotation.z=Math.sin(t*2.4)*0.09*Math.min(1,this.cradleSwingT);
      if(this.cradleSwingT<=0&&this.cradleMesh)this.cradleMesh.rotation.z=0; }
    if(this.cartRollT>0){ this.cartRollT-=dt;
      if(this.cartMesh)this.cartMesh.position.x=hxToWorld(92.5)-Math.min(3,(4-this.cartRollT)*0.9);
      if(this.cartRollT<=0)this.toast("矿车停在隧道口了——过天会推回原位"); }
    if(this.perfumePile){ this.perfumePile.t-=dt;
      if(this.perfumePile.t<=0){this.scene.remove(this.perfumePile.mesh);this.perfumePile=null;this.toast("香水散香了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.perfumePile.pos)<1.6){
        this.scene.remove(this.perfumePile.mesh);this.perfumePile=null;
        e.knockDown(5);this.audio.stinger(0.45);this.vibrate(50);
        this.unlockAchievement("perfume");
        this.toast("她踩中香水停下闻香——5秒，快跑！");
        if(this.settings.subtitles)this.showSubtitle("她闻香的声音");this.pushHud(true); } }
  }


  private build27(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"thumbtacks",name:"图钉盒",x:9.5,y:0.85,z:6.5,color:0xd8d2c4,geo:new THREE.BoxGeometry(0.45,0.22,0.45)},
      {kind:"thumbtacks",name:"图钉盒",x:33.5,y:0.85,z:6.5,color:0xc4d8e8,geo:new THREE.BoxGeometry(0.45,0.22,0.45)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.3);
      this.pickups27.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.vacuumMesh=mk(69.5,0.45,52.5,new THREE.BoxGeometry(0.9,0.6,0.6),0x7a4a8c,0.14);
    mk(24.5,0.95,4.5,new THREE.CylinderGeometry(0.42,0.48,0.55,16),0xe8e2d4,0.14); // rice cooker
    const scope=mk(138.5,1.15,12.5,new THREE.CylinderGeometry(0.16,0.22,1.25,12),0x3a4a5c,0.16); scope.rotation.z=0.85;
    this.sprinklerMesh=mk(20.5,0.35,68.5,new THREE.CylinderGeometry(0.12,0.18,0.7,10),0x4a8c6a,0.18);
    mk(20.5,0.12,16.5,new THREE.BoxGeometry(2.2,0.16,1.3),0x6a4a32,0.06); // under-table shadow board
    this.angleGrinderMesh=mk(3.5,0.95,6.5,new THREE.CylinderGeometry(0.48,0.48,0.22,20),0x9aa2ac,0.14); this.angleGrinderMesh.rotation.x=Math.PI/2;
    const shovel=mk(78.5,0.65,47.5,new THREE.BoxGeometry(0.16,1.25,0.3),0x8a6a42,0.1); shovel.rotation.z=0.5;
  }
  private line27():string{ const b:string[]=[];
    if(this.vacuumT>0)b.push(`🧹吸尘器${Math.ceil(this.vacuumT)}秒`);
    if(this.riceT>=0)b.push(`🍚电饭煲${Math.ceil(this.riceT)}秒后跳闸`);
    if(this.scopeCd>0)b.push(`🔭望远镜冷却${Math.ceil(this.scopeCd)}秒`);
    if(this.sprinklerT>0)b.push(`💦喷水器${Math.ceil(this.sprinklerT)}秒`);
    if(this.tableHideT>0)b.push(`🪑桌下躲藏${Math.ceil(this.tableHideT)}秒`);
    if(this.angleGrinderCd>0)b.push(`⚙砂轮冷却${Math.ceil(this.angleGrinderCd)}秒`);
    if(this.thumbtacks)b.push(`📌图钉${this.thumbtacks}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near27Spot(){ return this.near17(69.5,52.5,2.3)||this.near17(24.5,4.5,2.2)||this.near17(138.5,12.5,2.3)||this.near17(20.5,68.5,2.3)||this.near17(20.5,16.5,2.3)||this.near17(3.5,6.5,2.3)||this.near17(78.5,47.5,2.3); }
  private prompt27():string|null{
    for(const p of this.pickups27) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(69.5,52.5,2.3)) return this.vacuumT>0?"吸尘器轰鸣着——她会来地下室查":this.vacuumCd>0?`吸尘器冷却 ${Math.ceil(this.vacuumCd)} 秒`:"开地下吸尘器——轰鸣声把她引来地下室";
    if(this.near17(24.5,4.5,2.2)) return this.riceT>=0?`电饭煲煮着——${Math.ceil(this.riceT)}秒后跳闸响`:this.riceCd>0?`电饭煲冷却 ${Math.ceil(this.riceCd)} 秒`:"给电饭煲定时——14秒后跳闸声引她来厨房";
    if(this.near17(138.5,12.5,2.3)) return this.scopeCd>0?`望远镜冷却 ${Math.ceil(this.scopeCd)} 秒`:"用阁楼望远镜——确认她大致在哪层哪间";
    if(this.near17(20.5,68.5,2.3)) return this.sprinklerT>0?"喷水器哗哗转着——她会来后院查":this.sprinklerCd>0?`喷水器冷却 ${Math.ceil(this.sprinklerCd)} 秒`:"开后院喷水器——水声把她引来后院";
    if(this.near17(20.5,16.5,2.3)) return this.tableHideT>0?"躲在餐厅桌下——再按互动出来（最多16秒）":"钻到餐厅桌下躲藏（她很难察觉，最多16秒）";
    if(this.near17(3.5,6.5,2.3)) return this.angleGrinderCd>0?`砂轮冷却 ${Math.ceil(this.angleGrinderCd)} 秒`:"用砂轮磨工具——耐久磨满，但滋滋声会引她来工坊";
    if(this.near17(78.5,47.5,2.3)) return this.digUsed?"土房这块挖过了——明天再来":"拿铁锹挖土房——可能挖出补给，挖土声会引她";
    if(this.player.sneaking&&!this.near27Spot()&&this.thumbtacks>0) return "撒图钉——她踩中跳脚停7秒（45秒后散开）";
    return null;
  }
  private interact27():boolean{
    for(const p of this.pickups27){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.thumbtacks++;
      this.toast(`拿到图钉盒（${this.thumbtacks}）——潜行时按互动撒脚下，她踩中跳脚停7秒`);
      this.pushHud(true);return true; } }
    if(this.near17(69.5,52.5,2.3)){
      if(this.vacuumT>0){this.toast("吸尘器正轰鸣着");return true;}
      if(this.vacuumCd>0){this.toast(`吸尘器冷却 ${Math.ceil(this.vacuumCd)} 秒`);return true;}
      this.vacuumT=14;this.vacuumPulse=0;this.audio.click();
      this.toast("吸尘器轰隆隆响起来——她会来地下室查，快上楼");
      if(this.settings.subtitles)this.showSubtitle("地下吸尘器声");
      this.pushHud(true);return true; }
    if(this.near17(24.5,4.5,2.2)){
      if(this.riceT>=0){this.toast("电饭煲正煮着");return true;}
      if(this.riceCd>0){this.toast(`电饭煲冷却 ${Math.ceil(this.riceCd)} 秒`);return true;}
      this.riceT=14;this.audio.click();
      this.toast("电饭煲定时好了——14秒后跳闸咔哒响，快离开厨房");
      this.pushHud(true);return true; }
    if(this.near17(138.5,12.5,2.3)){
      if(this.scopeCd>0){this.toast(`望远镜冷却 ${Math.ceil(this.scopeCd)} 秒`);return true;}
      this.scopeCd=60;this.audio.click();
      const e=this.activeEnemy;
      if(e&&!e.downed&&e.state!=="dormant"){
        const zone=ZONE_NAMES[this.level.zoneOfWorld(e.pos.x,e.pos.z)]??"屋里";
        const room=this.level.roomNameAtWorld(e.pos.x,e.pos.z);
        const d=e.pos.distanceTo(this.player.pos);
        const far=d<14?"离你不远":d<30?"有点距离":"还很远";
        this.unlockAchievement("telescope");
        this.toast(`望远镜里：她在${zone}·${room}一带，${far}`);
        if(this.settings.subtitles)this.showSubtitle(`她在${zone}一带`);
      } else this.toast("望远镜里没看见她——她还没出动或正倒着");
      this.pushHud(true);return true; }
    if(this.near17(20.5,68.5,2.3)){
      if(this.sprinklerT>0){this.toast("喷水器正哗哗转着");return true;}
      if(this.sprinklerCd>0){this.toast(`喷水器冷却 ${Math.ceil(this.sprinklerCd)} 秒`);return true;}
      this.sprinklerT=16;this.sprinklerPulse=0;this.audio.click();
      this.toast("喷水器哗哗转起来——她会来后院查，快进屋");
      if(this.settings.subtitles)this.showSubtitle("后院喷水器声");
      this.pushHud(true);return true; }
    if(this.near17(20.5,16.5,2.3)){
      if(this.tableHideT>0){this.tableHideT=0;this.toast("从桌下钻出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻桌下会被拖出来，先断视线");return true;}
      this.tableHideT=16;this.audio.click();
      this.toast("钻到餐厅桌下了——她很难察觉，最多16秒");
      this.pushHud(true);return true; }
    if(this.near17(3.5,6.5,2.3)){
      if(this.angleGrinderCd>0){this.toast(`砂轮冷却 ${Math.ceil(this.angleGrinderCd)} 秒`);return true;}
      this.angleGrinderCd=70;this.durability.crowbar=3;this.durability["bolt-cutters"]=3;
      this.audio.stinger(0.5);this.unlockAchievement("angleGrinder");
      const gp=new THREE.Vector3(hxToWorld(3.5),0,hzToWorld(6.5));
      this.activeEnemy?.hearNoise(gp,40,"decoy");
      this.toast("砂轮滋滋磨好工具——耐久全满，但她听见了正往工坊来");
      if(this.settings.subtitles)this.showSubtitle("工坊砂轮声");
      this.pushHud(true);return true; }
    if(this.near17(78.5,47.5,2.3)){
      if(this.digUsed){this.toast("这块土挖过了——明天再来");return true;}
      this.digUsed=true;this.player.battery=1;this.weapons.addAmmo(6);
      this.audio.stinger(0.45);this.unlockAchievement("dig-loot");
      const dp=new THREE.Vector3(hxToWorld(78.5),0,hzToWorld(47.5));
      this.activeEnemy?.hearNoise(dp,36,"decoy");
      this.toast("挖出电池和子弹——手电回满，但挖土声可能引她来土房");
      if(this.settings.subtitles)this.showSubtitle("土房挖土声");
      this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near27Spot()&&this.thumbtacks>0){
      this.thumbtacks--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.7,16),
        new THREE.MeshStandardMaterial({color:0xd8d2c4,roughness:0.3,emissive:0xd8d2c4,emissiveIntensity:0.3}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);
      this.scene.add(mesh);
      if(this.tackPile)this.scene.remove(this.tackPile.mesh);
      this.tackPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("图钉撒下了——她踩中跳脚停7秒，45秒后散开");
      this.pushHud(true);return true; }
    return false;
  }
  private update27(dt:number){
    this.vacuumCd=Math.max(0,this.vacuumCd-dt); this.riceCd=Math.max(0,this.riceCd-dt);
    this.scopeCd=Math.max(0,this.scopeCd-dt); this.sprinklerCd=Math.max(0,this.sprinklerCd-dt);
    this.angleGrinderCd=Math.max(0,this.angleGrinderCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    if(this.vacuumT>0){ this.vacuumT-=dt; this.vacuumPulse-=dt;
      if(this.vacuumMesh)this.vacuumMesh.position.y=0.45+Math.sin(t*37)*0.02;
      const vp=new THREE.Vector3(hxToWorld(69.5),0,hzToWorld(52.5));
      if(this.vacuumPulse<=0){this.vacuumPulse=3;e?.hearNoise(vp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(vp)<3){
        this.vacuumT=0;this.vacuumCd=70;e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement("vacuum");
        if(this.vacuumMesh)this.vacuumMesh.position.y=0.45;
        this.toast("她把吸尘器砸停了——更生气了，冷却70秒");this.pushHud(true);
      } else if(this.vacuumT<=0){this.vacuumCd=70;if(this.vacuumMesh)this.vacuumMesh.position.y=0.45;
        this.toast("吸尘器停了——冷却70秒");this.pushHud(true);} }
    if(this.riceT>=0){ this.riceT-=dt;
      if(this.riceT<0){ this.riceCd=60;this.audio.stinger(0.5);this.vibrate(50);
        this.unlockAchievement("rice-cooker");
        const rp=new THREE.Vector3(hxToWorld(24.5),0,hzToWorld(4.5));
        e?.hearNoise(rp,42,"decoy");
        this.toast("电饭煲咔哒跳闸——她正往厨房来");
        if(this.settings.subtitles)this.showSubtitle("厨房电饭煲跳闸声");
        this.pushHud(true); } }
    if(this.sprinklerT>0){ this.sprinklerT-=dt; this.sprinklerPulse-=dt;
      if(this.sprinklerMesh)this.sprinklerMesh.rotation.y=t*3.2;
      const sp=new THREE.Vector3(hxToWorld(20.5),0,hzToWorld(68.5));
      if(this.sprinklerPulse<=0){this.sprinklerPulse=3;e?.hearNoise(sp,40,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(sp)<3){
        this.sprinklerT=0;this.sprinklerCd=70;e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement("sprinkler");
        this.toast("她把喷水器关掉了——更生气了，冷却70秒");this.pushHud(true);
      } else if(this.sprinklerT<=0){this.sprinklerCd=70;
        this.toast("喷水器停了——冷却70秒");this.pushHud(true);} }
    if(this.tableHideT>0){ this.tableHideT-=dt;
      if(e)e.noticeMult*=0.15;
      if(this.tableHideT<=0){this.toast("桌下躲不住了——快走");this.pushHud(true);} }
    if(this.tackPile){ this.tackPile.t-=dt;
      if(this.tackPile.t<=0){this.scene.remove(this.tackPile.mesh);this.tackPile=null;this.toast("图钉散开了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.tackPile.pos)<1.6){
        this.scene.remove(this.tackPile.mesh);this.tackPile=null;
        e.knockDown(7);e.raiseAnger(1);this.audio.stinger(0.5);this.vibrate(50);
        this.unlockAchievement("thumbtacks");
        this.toast("她踩中图钉跳脚——7秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她跳脚的声音");this.pushHud(true); } }
  }

  private build28(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"honey",name:"蜂蜜罐",x:25.5,y:0.85,z:6.5,color:0xd89a2a,geo:new THREE.CylinderGeometry(0.28,0.32,0.5,14)},
      {kind:"honey",name:"蜂蜜罐",x:58.5,y:0.85,z:17.5,color:0xc4861e,geo:new THREE.CylinderGeometry(0.28,0.32,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.3);
      this.pickups28.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.hoodMesh=mk(14.5,1.9,1.2,new THREE.BoxGeometry(1.1,0.7,0.7),0x8c949c,0.14);
    this.sawBenchMesh=mk(6.5,0.75,7.5,new THREE.BoxGeometry(1.1,0.8,0.8),0x6a7a8c,0.14);
    mk(83.5,0.45,50.5,new THREE.BoxGeometry(0.9,0.5,0.5),0xb84a3a,0.16); // car jack
    this.gateMesh=mk(121.5,1.1,22.5,new THREE.BoxGeometry(0.18,2.0,1.4),0x4a5058,0.12);
    this.fenceMesh=mk(1.5,0.9,70.5,new THREE.BoxGeometry(1.4,1.5,0.16),0x7a6248,0.1);
    this.freezerHumMesh=mk(142.5,0.8,58.5,new THREE.BoxGeometry(1.2,1.2,0.9),0xc8d4dc,0.14);
    mk(49.5,1.2,10.5,new THREE.BoxGeometry(0.18,2.2,1.6),0x8c5a6e,0.1); // bed canopy curtain
  }
  private line28():string{ const b:string[]=[];
    if(this.hoodT>0)b.push(`🌫抽油烟机${Math.ceil(this.hoodT)}秒`);
    if(this.sawBenchT>0)b.push(`🪚台锯${Math.ceil(this.sawBenchT)}秒`);
    if(this.jackCd>0)b.push(`🔩千斤顶冷却${Math.ceil(this.jackCd)}秒`);
    if(this.gateT>0)b.push(`⛓牢房铁门${Math.ceil(this.gateT)}秒`);
    if(this.fenceT>0)b.push(`🚪篱笆门${Math.ceil(this.fenceT)}秒`);
    if(this.freezerHumT>0)b.push(`🧊冷柜${Math.ceil(this.freezerHumT)}秒`);
    if(this.canopyT>0)b.push(`🛏床幔躲藏${Math.ceil(this.canopyT)}秒`);
    if(this.honey)b.push(`🍯蜂蜜${this.honey}[潜行互动泼]`);
    return b.length?" · "+b.join(" "):""; }
  private near28Spot(){ return this.near17(14.5,1.2,2.2)||this.near17(6.5,7.5,2.3)||this.near17(83.5,50.5,2.3)||this.near17(121.5,22.5,2.4)||this.near17(1.5,70.5,2.3)||this.near17(142.5,58.5,2.3)||this.near17(49.5,10.5,2.3); }
  private prompt28():string|null{
    for(const p of this.pickups28) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(14.5,1.2,2.2)) return this.hoodT>0?"抽油烟机轰鸣着——她会来厨房查":this.hoodCd>0?`抽油烟机冷却 ${Math.ceil(this.hoodCd)} 秒`:"开厨房抽油烟机——轰鸣声把她引来厨房";
    if(this.near17(6.5,7.5,2.3)) return this.sawBenchT>0?"台锯滋滋响着——她会来工坊查":this.sawBenchCd>0?`台锯冷却 ${Math.ceil(this.sawBenchCd)} 秒`:"开工坊台锯——滋滋声把她引来工坊";
    if(this.near17(83.5,50.5,2.3)) return this.jackCd>0?`千斤顶冷却 ${Math.ceil(this.jackCd)} 秒`:"摇地下车库千斤顶——哐当一声把她引来地下车库";
    if(this.near17(121.5,22.5,2.4)) return this.gateT>0?"牢房铁门哐当响着——她会来阁楼查":this.gateCd>0?`牢房铁门冷却 ${Math.ceil(this.gateCd)} 秒`:"摇阁楼牢房铁门——哐当声把她引来阁楼";
    if(this.near17(1.5,70.5,2.3)) return this.fenceT>0?"篱笆门吱呀响着——她会来后院查":this.fenceCd>0?`篱笆门冷却 ${Math.ceil(this.fenceCd)} 秒`:"摇后院篱笆门——吱呀声把她引来后院";
    if(this.near17(142.5,58.5,2.3)) return this.freezerHumT>0?"冷柜嗡嗡响着——她会来秘密区查":this.freezerHumCd>0?`冷柜冷却 ${Math.ceil(this.freezerHumCd)} 秒`:"开肉房冷柜——嗡嗡声把她引来秘密区";
    if(this.near17(49.5,10.5,2.3)) return this.canopyT>0?"躲在床幔后面——再按互动出来（最多16秒）":"钻到主卧床幔后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near28Spot()&&this.honey>0) return "泼蜂蜜——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy28(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={hood:[14.5,1.2,"抽油烟机轰隆隆响起来——她会来厨房查，快走","厨房抽油烟机声"],saw:[6.5,7.5,"台锯滋滋响起来——她会来工坊查，快走","工坊台锯声"],gate:[121.5,22.5,"牢房铁门哐当哐当响——她会来阁楼查，快走","阁楼铁门声"],fence:[1.5,70.5,"篱笆门吱呀吱呀响——她会来后院查，快进屋","后院篱笆门声"],freezer:[142.5,58.5,"冷柜嗡嗡响起来——她会来秘密区查，快走","秘密区冷柜声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact28():boolean{
    for(const p of this.pickups28){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.honey++;
      this.toast(`拿到蜂蜜罐（${this.honey}）——潜行时按互动泼脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(14.5,1.2,2.2)){ if(this.hoodT>0){this.toast("抽油烟机正轰鸣着");return true;} if(this.hoodCd>0){this.toast(`抽油烟机冷却 ${Math.ceil(this.hoodCd)} 秒`);return true;} this.hoodT=14;this.hoodPulse=0;return this.startDecoy28("hood"); }
    if(this.near17(6.5,7.5,2.3)){ if(this.sawBenchT>0){this.toast("台锯正滋滋响着");return true;} if(this.sawBenchCd>0){this.toast(`台锯冷却 ${Math.ceil(this.sawBenchCd)} 秒`);return true;} this.sawBenchT=14;this.sawBenchPulse=0;return this.startDecoy28("saw"); }
    if(this.near17(83.5,50.5,2.3)){ if(this.jackCd>0){this.toast(`千斤顶冷却 ${Math.ceil(this.jackCd)} 秒`);return true;} this.jackCd=60;this.audio.stinger(0.55);this.vibrate(50);this.unlockAchievement("car-jack"); const jp=new THREE.Vector3(hxToWorld(83.5),0,hzToWorld(50.5)); this.activeEnemy?.hearNoise(jp,42,"decoy"); this.toast("千斤顶哐当一声——她正往地下车库来，快上楼"); if(this.settings.subtitles)this.showSubtitle("地下车库千斤顶声"); this.pushHud(true);return true; }
    if(this.near17(121.5,22.5,2.4)){ if(this.gateT>0){this.toast("牢房铁门正哐当响着");return true;} if(this.gateCd>0){this.toast(`牢房铁门冷却 ${Math.ceil(this.gateCd)} 秒`);return true;} this.gateT=14;this.gatePulse=0;return this.startDecoy28("gate"); }
    if(this.near17(1.5,70.5,2.3)){ if(this.fenceT>0){this.toast("篱笆门正吱呀响着");return true;} if(this.fenceCd>0){this.toast(`篱笆门冷却 ${Math.ceil(this.fenceCd)} 秒`);return true;} this.fenceT=16;this.fencePulse=0;return this.startDecoy28("fence"); }
    if(this.near17(142.5,58.5,2.3)){ if(this.freezerHumT>0){this.toast("冷柜正嗡嗡响着");return true;} if(this.freezerHumCd>0){this.toast(`冷柜冷却 ${Math.ceil(this.freezerHumCd)} 秒`);return true;} this.freezerHumT=14;this.freezerHumPulse=0;return this.startDecoy28("freezer"); }
    if(this.near17(49.5,10.5,2.3)){
      if(this.canopyT>0){this.canopyT=0;this.toast("从床幔后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻床幔后会被拖出来，先断视线");return true;}
      this.canopyT=16;this.audio.click();this.toast("钻到床幔后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near28Spot()&&this.honey>0){
      this.honey--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.75,16),new THREE.MeshStandardMaterial({color:0xd89a2a,roughness:0.25,emissive:0xd89a2a,emissiveIntensity:0.3}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.honeyPile)this.scene.remove(this.honeyPile.mesh);
      this.honeyPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("蜂蜜泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update28(dt:number){
    this.hoodCd=Math.max(0,this.hoodCd-dt); this.sawBenchCd=Math.max(0,this.sawBenchCd-dt);
    this.jackCd=Math.max(0,this.jackCd-dt); this.gateCd=Math.max(0,this.gateCd-dt);
    this.fenceCd=Math.max(0,this.fenceCd-dt); this.freezerHumCd=Math.max(0,this.freezerHumCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.hoodT,set:(v:number)=>{this.hoodT=v;},cd:()=>{this.hoodCd=70;},pulse:()=>this.hoodPulse,setPulse:(v:number)=>{this.hoodPulse=v;},x:14.5,z:1.2,ach:"range-hood",off:"她把抽油烟机关掉了——更生气了，冷却70秒",end:"抽油烟机停了——冷却70秒",mesh:this.hoodMesh,baseY:1.9,shake:0.015},
      {get:()=>this.sawBenchT,set:(v:number)=>{this.sawBenchT=v;},cd:()=>{this.sawBenchCd=70;},pulse:()=>this.sawBenchPulse,setPulse:(v:number)=>{this.sawBenchPulse=v;},x:6.5,z:7.5,ach:"table-saw",off:"她把台锯砸坏了——更生气了，冷却70秒",end:"台锯停了——冷却70秒",mesh:this.sawBenchMesh,baseY:0.75,shake:0.02},
      {get:()=>this.gateT,set:(v:number)=>{this.gateT=v;},cd:()=>{this.gateCd=70;},pulse:()=>this.gatePulse,setPulse:(v:number)=>{this.gatePulse=v;},x:121.5,z:22.5,ach:"jail-gate",off:"她把牢房铁门按住了——更生气了，冷却70秒",end:"牢房铁门不响了——冷却70秒",mesh:this.gateMesh,baseY:1.1,shake:0.03},
      {get:()=>this.fenceT,set:(v:number)=>{this.fenceT=v;},cd:()=>{this.fenceCd=70;},pulse:()=>this.fencePulse,setPulse:(v:number)=>{this.fencePulse=v;},x:1.5,z:70.5,ach:"fence-gate",off:"她把篱笆门按停了——更生气了，冷却70秒",end:"篱笆门停了——冷却70秒",mesh:this.fenceMesh,baseY:0.9,shake:0.04},
      {get:()=>this.freezerHumT,set:(v:number)=>{this.freezerHumT=v;},cd:()=>{this.freezerHumCd=70;},pulse:()=>this.freezerHumPulse,setPulse:(v:number)=>{this.freezerHumPulse=v;},x:142.5,z:58.5,ach:"freezer-hum",off:"她把冷柜关掉了——更生气了，冷却70秒",end:"冷柜停了——冷却70秒",mesh:this.freezerHumMesh,baseY:0.8,shake:0.015},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.canopyT>0){ this.canopyT-=dt; if(e)e.noticeMult*=0.15;
      if(this.canopyT<=0){this.toast("床幔后躲不住了——快走");this.pushHud(true);} }
    if(this.honeyPile){ this.honeyPile.t-=dt;
      if(this.honeyPile.t<=0){this.scene.remove(this.honeyPile.mesh);this.honeyPile=null;this.toast("蜂蜜干了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.honeyPile.pos)<1.6){
        this.scene.remove(this.honeyPile.mesh);this.honeyPile=null;
        e.knockDown(6);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("honey");
        this.toast("她踩中蜂蜜被粘住了——6秒，快跑！");
        if(this.settings.subtitles)this.showSubtitle("她挣蜂蜜的声音");this.pushHud(true); } }
  }

  private build29(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"tar",name:"沥青桶",x:2.5,y:0.45,z:17.5,color:0x1c1e24,geo:new THREE.CylinderGeometry(0.34,0.38,0.65,14)},
      {kind:"tar",name:"沥青桶",x:57.5,y:0.45,z:13.5,color:0x24262e,geo:new THREE.CylinderGeometry(0.34,0.38,0.65,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups29.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.blenderMesh=mk(18.5,1.15,1.2,new THREE.CylinderGeometry(0.28,0.38,0.75,14),0x9ab8c4,0.16);
    this.compressorMesh=mk(1.2,0.55,7.2,new THREE.BoxGeometry(0.9,0.8,0.7),0xb84a3a,0.14);
    this.projectorMesh=mk(36.5,1.05,1.2,new THREE.BoxGeometry(0.8,0.45,0.65),0x4a5058,0.14);
    this.rockingMesh=mk(148.5,0.75,2.5,new THREE.BoxGeometry(0.85,1.15,0.75),0x7a6248,0.1);
    this.mowerMesh=mk(17.5,0.5,69.5,new THREE.BoxGeometry(1.0,0.65,0.8),0x4a7a4a,0.14);
    this.metronomeMesh=mk(121.5,1.0,37.5,new THREE.ConeGeometry(0.38,0.85,4),0x8c6a3a,0.16);
    mk(18.5,1.15,23.5,new THREE.BoxGeometry(0.2,2.2,1.7),0x3a6a3a,0.12); // sunroom plant curtain
  }
  private line29():string{ const b:string[]=[];
    if(this.blenderT>0)b.push(`🥤搅拌机${Math.ceil(this.blenderT)}秒`);
    if(this.compressorT>0)b.push(`💨空压机${Math.ceil(this.compressorT)}秒`);
    if(this.projectorT>0)b.push(`📽投影仪${Math.ceil(this.projectorT)}秒`);
    if(this.rockingT>0)b.push(`🪑摇椅${Math.ceil(this.rockingT)}秒`);
    if(this.mowerT>0)b.push(`🌿割草机${Math.ceil(this.mowerT)}秒`);
    if(this.metronomeT>0)b.push(`🎵节拍器${Math.ceil(this.metronomeT)}秒`);
    if(this.plantHideT>0)b.push(`🪴绿植躲藏${Math.ceil(this.plantHideT)}秒`);
    if(this.tar)b.push(`🛢沥青${this.tar}[潜行互动泼]`);
    return b.length?" · "+b.join(" "):""; }
  private near29Spot(){ return this.near17(18.5,1.2,2.2)||this.near17(1.2,7.2,2.3)||this.near17(36.5,1.2,2.3)||this.near17(148.5,2.5,2.4)||this.near17(17.5,69.5,2.3)||this.near17(121.5,37.5,2.3)||this.near17(18.5,23.5,2.3); }
  private prompt29():string|null{
    for(const p of this.pickups29) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(18.5,1.2,2.2)) return this.blenderT>0?"搅拌机轰鸣着——她会来厨房查":this.blenderCd>0?`搅拌机冷却 ${Math.ceil(this.blenderCd)} 秒`:"开厨房搅拌机——轰鸣声把她引来厨房";
    if(this.near17(1.2,7.2,2.3)) return this.compressorT>0?"空压机突突响着——她会来工坊查":this.compressorCd>0?`空压机冷却 ${Math.ceil(this.compressorCd)} 秒`:"开工坊空压机——突突声把她引来工坊";
    if(this.near17(36.5,1.2,2.3)) return this.projectorT>0?"投影仪风扇嗡嗡响着——她会来书房查":this.projectorCd>0?`投影仪冷却 ${Math.ceil(this.projectorCd)} 秒`:"开书房投影仪——风扇声把她引来书房";
    if(this.near17(148.5,2.5,2.4)) return this.rockingT>0?"摇椅吱呀响着——她会来阁楼查":this.rockingCd>0?`摇椅冷却 ${Math.ceil(this.rockingCd)} 秒`:"摇阁楼摇椅——吱呀声把她引来阁楼";
    if(this.near17(17.5,69.5,2.3)) return this.mowerT>0?"割草机轰鸣着——她会来后院查":this.mowerCd>0?`割草机冷却 ${Math.ceil(this.mowerCd)} 秒`:"开后院割草机——轰鸣声把她引来后院";
    if(this.near17(121.5,37.5,2.3)) return this.metronomeT>0?"节拍器哒哒响着——她会来秘密区查":this.metronomeCd>0?`节拍器冷却 ${Math.ceil(this.metronomeCd)} 秒`:"开秘密区节拍器——哒哒声把她引来秘密区";
    if(this.near17(18.5,23.5,2.3)) return this.plantHideT>0?"躲在阳光房绿植后面——再按互动出来（最多16秒）":"钻到阳光房绿植后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near30Spot()&&!this.near29Spot()&&!this.near28Spot()&&this.tar>0) return "泼沥青——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy29(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={blender:[18.5,1.2,"搅拌机轰隆隆响起来——她会来厨房查，快走","厨房搅拌机声"],compressor:[1.2,7.2,"空压机突突突响起来——她会来工坊查，快走","工坊空压机声"],projector:[36.5,1.2,"投影仪风扇嗡嗡响起来——她会来书房查，快走","书房投影仪声"],rocking:[148.5,2.5,"摇椅吱呀吱呀响——她会来阁楼查，快走","阁楼摇椅声"],mower:[17.5,69.5,"割草机轰隆隆响起来——她会来后院查，快进屋","后院割草机声"],metronome:[121.5,37.5,"节拍器哒哒哒响起来——她会来秘密区查，快走","秘密区节拍器声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact29():boolean{
    for(const p of this.pickups29){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.tar++;
      this.toast(`拿到沥青桶（${this.tar}）——潜行时按互动泼脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(18.5,1.2,2.2)){ if(this.blenderT>0){this.toast("搅拌机正轰鸣着");return true;} if(this.blenderCd>0){this.toast(`搅拌机冷却 ${Math.ceil(this.blenderCd)} 秒`);return true;} this.blenderT=14;this.blenderPulse=0;return this.startDecoy29("blender"); }
    if(this.near17(1.2,7.2,2.3)){ if(this.compressorT>0){this.toast("空压机正突突响着");return true;} if(this.compressorCd>0){this.toast(`空压机冷却 ${Math.ceil(this.compressorCd)} 秒`);return true;} this.compressorT=14;this.compressorPulse=0;return this.startDecoy29("compressor"); }
    if(this.near17(36.5,1.2,2.3)){ if(this.projectorT>0){this.toast("投影仪正嗡嗡响着");return true;} if(this.projectorCd>0){this.toast(`投影仪冷却 ${Math.ceil(this.projectorCd)} 秒`);return true;} this.projectorT=14;this.projectorPulse=0;return this.startDecoy29("projector"); }
    if(this.near17(148.5,2.5,2.4)){ if(this.rockingT>0){this.toast("摇椅正吱呀响着");return true;} if(this.rockingCd>0){this.toast(`摇椅冷却 ${Math.ceil(this.rockingCd)} 秒`);return true;} this.rockingT=16;this.rockingPulse=0;return this.startDecoy29("rocking"); }
    if(this.near17(17.5,69.5,2.3)){ if(this.mowerT>0){this.toast("割草机正轰鸣着");return true;} if(this.mowerCd>0){this.toast(`割草机冷却 ${Math.ceil(this.mowerCd)} 秒`);return true;} this.mowerT=16;this.mowerPulse=0;return this.startDecoy29("mower"); }
    if(this.near17(121.5,37.5,2.3)){ if(this.metronomeT>0){this.toast("节拍器正哒哒响着");return true;} if(this.metronomeCd>0){this.toast(`节拍器冷却 ${Math.ceil(this.metronomeCd)} 秒`);return true;} this.metronomeT=14;this.metronomePulse=0;return this.startDecoy29("metronome"); }
    if(this.near17(18.5,23.5,2.3)){
      if(this.plantHideT>0){this.plantHideT=0;this.toast("从绿植后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻绿植后会被拖出来，先断视线");return true;}
      this.plantHideT=16;this.audio.click();this.toast("钻到绿植后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near30Spot()&&!this.near29Spot()&&!this.near28Spot()&&this.tar>0){
      this.tar--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0x1c1e24,roughness:0.2,emissive:0x1c1e24,emissiveIntensity:0.35}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.tarPile)this.scene.remove(this.tarPile.mesh);
      this.tarPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("沥青泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update29(dt:number){
    this.blenderCd=Math.max(0,this.blenderCd-dt); this.compressorCd=Math.max(0,this.compressorCd-dt);
    this.projectorCd=Math.max(0,this.projectorCd-dt); this.rockingCd=Math.max(0,this.rockingCd-dt);
    this.mowerCd=Math.max(0,this.mowerCd-dt); this.metronomeCd=Math.max(0,this.metronomeCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.blenderT,set:(v:number)=>{this.blenderT=v;},cd:()=>{this.blenderCd=70;},pulse:()=>this.blenderPulse,setPulse:(v:number)=>{this.blenderPulse=v;},x:18.5,z:1.2,ach:"blender",off:"她把搅拌机关掉了——更生气了，冷却70秒",end:"搅拌机停了——冷却70秒",mesh:this.blenderMesh,baseY:1.15,shake:0.02},
      {get:()=>this.compressorT,set:(v:number)=>{this.compressorT=v;},cd:()=>{this.compressorCd=70;},pulse:()=>this.compressorPulse,setPulse:(v:number)=>{this.compressorPulse=v;},x:1.2,z:7.2,ach:"compressor",off:"她把空压机砸坏了——更生气了，冷却70秒",end:"空压机停了——冷却70秒",mesh:this.compressorMesh,baseY:0.55,shake:0.025},
      {get:()=>this.projectorT,set:(v:number)=>{this.projectorT=v;},cd:()=>{this.projectorCd=70;},pulse:()=>this.projectorPulse,setPulse:(v:number)=>{this.projectorPulse=v;},x:36.5,z:1.2,ach:"projector",off:"她把投影仪关掉了——更生气了，冷却70秒",end:"投影仪停了——冷却70秒",mesh:this.projectorMesh,baseY:1.05,shake:0.012},
      {get:()=>this.rockingT,set:(v:number)=>{this.rockingT=v;},cd:()=>{this.rockingCd=70;},pulse:()=>this.rockingPulse,setPulse:(v:number)=>{this.rockingPulse=v;},x:148.5,z:2.5,ach:"rocking-chair",off:"她把摇椅按停了——更生气了，冷却70秒",end:"摇椅不响了——冷却70秒",mesh:this.rockingMesh,baseY:0.75,shake:0.04},
      {get:()=>this.mowerT,set:(v:number)=>{this.mowerT=v;},cd:()=>{this.mowerCd=75;},pulse:()=>this.mowerPulse,setPulse:(v:number)=>{this.mowerPulse=v;},x:17.5,z:69.5,ach:"mower",off:"她把割草机关掉了——更生气了，冷却75秒",end:"割草机停了——冷却75秒",mesh:this.mowerMesh,baseY:0.5,shake:0.025},
      {get:()=>this.metronomeT,set:(v:number)=>{this.metronomeT=v;},cd:()=>{this.metronomeCd=70;},pulse:()=>this.metronomePulse,setPulse:(v:number)=>{this.metronomePulse=v;},x:121.5,z:37.5,ach:"metronome",off:"她把节拍器砸坏了——更生气了，冷却70秒",end:"节拍器停了——冷却70秒",mesh:this.metronomeMesh,baseY:1.0,shake:0.03},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.plantHideT>0){ this.plantHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.plantHideT<=0){this.toast("绿植后躲不住了——快走");this.pushHud(true);} }
    if(this.tarPile){ this.tarPile.t-=dt;
      if(this.tarPile.t<=0){this.scene.remove(this.tarPile.mesh);this.tarPile=null;this.toast("沥青干了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.tarPile.pos)<1.6){
        this.scene.remove(this.tarPile.mesh);this.tarPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("tar");
        this.toast("她踩中沥青被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣沥青的声音");this.pushHud(true); } }
  }

  private build30(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"resin",name:"树脂桶",x:44.5,y:0.45,z:1.5,color:0x8a5a2a,geo:new THREE.CylinderGeometry(0.34,0.38,0.65,14)},
      {kind:"resin",name:"树脂桶",x:108.5,y:0.45,z:26.5,color:0x9a6a34,geo:new THREE.CylinderGeometry(0.34,0.38,0.65,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups30.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.dishwasherMesh=mk(25.5,0.65,1.2,new THREE.BoxGeometry(0.9,1.1,0.8),0xb8c0c8,0.14);
    this.welderMesh=mk(1.2,0.55,1.2,new THREE.BoxGeometry(0.85,0.8,0.7),0x3a5a8c,0.16);
    this.shredderMesh=mk(28.5,0.6,10.5,new THREE.BoxGeometry(0.7,0.95,0.6),0x5a5e66,0.14);
    this.ceilingFanMesh=mk(150.5,2.3,22.5,new THREE.CylinderGeometry(0.85,0.85,0.16,18),0x8c7a5a,0.12);
    this.grillMesh=mk(2.5,0.7,53.5,new THREE.CylinderGeometry(0.55,0.45,0.85,14),0x4a3a32,0.18);
    this.secretFanMesh=mk(121.5,1.0,58.5,new THREE.CylinderGeometry(0.5,0.5,0.35,16),0x6a7a72,0.14);
    mk(18.5,1.15,42.5,new THREE.BoxGeometry(0.25,2.2,1.8),0x6a4a32,0.12); // library shelf curtain
  }
  private line30():string{ const b:string[]=[];
    if(this.dishwasherT>0)b.push(`🍽洗碗机${Math.ceil(this.dishwasherT)}秒`);
    if(this.welderT>0)b.push(`⚡电焊机${Math.ceil(this.welderT)}秒`);
    if(this.shredderT>0)b.push(`🗑碎纸机${Math.ceil(this.shredderT)}秒`);
    if(this.ceilingFanT>0)b.push(`🌀吊扇${Math.ceil(this.ceilingFanT)}秒`);
    if(this.grillT>0)b.push(`🔥烧烤炉${Math.ceil(this.grillT)}秒`);
    if(this.secretFanT>0)b.push(`🌬电风扇${Math.ceil(this.secretFanT)}秒`);
    if(this.shelfHideT>0)b.push(`📚书架躲藏${Math.ceil(this.shelfHideT)}秒`);
    if(this.resin)b.push(`🪣树脂${this.resin}[潜行互动泼]`);
    return b.length?" · "+b.join(" "):""; }
  private near30Spot(){ return this.near17(25.5,1.2,2.3)||this.near17(1.2,1.2,2.3)||this.near17(28.5,10.5,2.3)||this.near17(150.5,22.5,2.4)||this.near17(2.5,53.5,2.3)||this.near17(121.5,58.5,2.3)||this.near17(18.5,42.5,2.3); }
  private prompt30():string|null{
    for(const p of this.pickups30) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(25.5,1.2,2.3)) return this.dishwasherT>0?"洗碗机轰鸣着——她会来厨房查":this.dishwasherCd>0?`洗碗机冷却 ${Math.ceil(this.dishwasherCd)} 秒`:"开厨房洗碗机——轰鸣声把她引来厨房";
    if(this.near17(1.2,1.2,2.3)) return this.welderT>0?"电焊机滋滋响着——她会来工坊查":this.welderCd>0?`电焊机冷却 ${Math.ceil(this.welderCd)} 秒`:"开工坊电焊机——滋滋声把她引来工坊";
    if(this.near17(28.5,10.5,2.3)) return this.shredderT>0?"碎纸机哒哒响着——她会来书房查":this.shredderCd>0?`碎纸机冷却 ${Math.ceil(this.shredderCd)} 秒`:"开书房碎纸机——碎纸声把她引来书房";
    if(this.near17(150.5,22.5,2.4)) return this.ceilingFanT>0?"吊扇吱呀转着——她会来阁楼查":this.ceilingFanCd>0?`吊扇冷却 ${Math.ceil(this.ceilingFanCd)} 秒`:"开阁楼吊扇——吱呀声把她引来阁楼";
    if(this.near17(2.5,53.5,2.3)) return this.grillT>0?"烧烤炉噼啪响着——她会来后院查":this.grillCd>0?`烧烤炉冷却 ${Math.ceil(this.grillCd)} 秒`:"点后院烧烤炉——噼啪声把她引来后院";
    if(this.near17(121.5,58.5,2.3)) return this.secretFanT>0?"电风扇嗡嗡响着——她会来秘密区查":this.secretFanCd>0?`电风扇冷却 ${Math.ceil(this.secretFanCd)} 秒`:"开秘密区电风扇——嗡嗡声把她引来秘密区";
    if(this.near17(18.5,42.5,2.3)) return this.shelfHideT>0?"躲在藏书角书架后面——再按互动出来（最多16秒）":"钻到藏书角书架后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near30Spot()&&!this.near29Spot()&&!this.near28Spot()&&this.resin>0) return "泼树脂——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy30(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={dishwasher:[25.5,1.2,"洗碗机轰隆隆响起来——她会来厨房查，快走","厨房洗碗机声"],welder:[1.2,1.2,"电焊机滋滋滋响起来——她会来工坊查，快走","工坊电焊机声"],shredder:[28.5,10.5,"碎纸机哒哒哒响起来——她会来书房查，快走","书房碎纸机声"],ceilingFan:[150.5,22.5,"吊扇吱呀吱呀转起来——她会来阁楼查，快走","阁楼吊扇声"],grill:[2.5,53.5,"烧烤炉噼里啪啦响起来——她会来后院查，快进屋","后院烧烤炉声"],secretFan:[121.5,58.5,"电风扇嗡嗡嗡响起来——她会来秘密区查，快走","秘密区电风扇声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact30():boolean{
    for(const p of this.pickups30){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.resin++;
      this.toast(`拿到树脂桶（${this.resin}）——潜行时按互动泼脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(25.5,1.2,2.3)){ if(this.dishwasherT>0){this.toast("洗碗机正轰鸣着");return true;} if(this.dishwasherCd>0){this.toast(`洗碗机冷却 ${Math.ceil(this.dishwasherCd)} 秒`);return true;} this.dishwasherT=14;this.dishwasherPulse=0;return this.startDecoy30("dishwasher"); }
    if(this.near17(1.2,1.2,2.3)){ if(this.welderT>0){this.toast("电焊机正滋滋响着");return true;} if(this.welderCd>0){this.toast(`电焊机冷却 ${Math.ceil(this.welderCd)} 秒`);return true;} this.welderT=14;this.welderPulse=0;return this.startDecoy30("welder"); }
    if(this.near17(28.5,10.5,2.3)){ if(this.shredderT>0){this.toast("碎纸机正哒哒响着");return true;} if(this.shredderCd>0){this.toast(`碎纸机冷却 ${Math.ceil(this.shredderCd)} 秒`);return true;} this.shredderT=14;this.shredderPulse=0;return this.startDecoy30("shredder"); }
    if(this.near17(150.5,22.5,2.4)){ if(this.ceilingFanT>0){this.toast("吊扇正吱呀转着");return true;} if(this.ceilingFanCd>0){this.toast(`吊扇冷却 ${Math.ceil(this.ceilingFanCd)} 秒`);return true;} this.ceilingFanT=16;this.ceilingFanPulse=0;return this.startDecoy30("ceilingFan"); }
    if(this.near17(2.5,53.5,2.3)){ if(this.grillT>0){this.toast("烧烤炉正噼啪响着");return true;} if(this.grillCd>0){this.toast(`烧烤炉冷却 ${Math.ceil(this.grillCd)} 秒`);return true;} this.grillT=16;this.grillPulse=0;return this.startDecoy30("grill"); }
    if(this.near17(121.5,58.5,2.3)){ if(this.secretFanT>0){this.toast("电风扇正嗡嗡响着");return true;} if(this.secretFanCd>0){this.toast(`电风扇冷却 ${Math.ceil(this.secretFanCd)} 秒`);return true;} this.secretFanT=14;this.secretFanPulse=0;return this.startDecoy30("secretFan"); }
    if(this.near17(18.5,42.5,2.3)){
      if(this.shelfHideT>0){this.shelfHideT=0;this.toast("从书架后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻书架后会被拖出来，先断视线");return true;}
      this.shelfHideT=16;this.audio.click();this.toast("钻到书架后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near30Spot()&&!this.near29Spot()&&!this.near28Spot()&&this.resin>0){
      this.resin--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0x8a5a2a,roughness:0.2,emissive:0x8a5a2a,emissiveIntensity:0.35}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.resinPile)this.scene.remove(this.resinPile.mesh);
      this.resinPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("树脂泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update30(dt:number){
    this.dishwasherCd=Math.max(0,this.dishwasherCd-dt); this.welderCd=Math.max(0,this.welderCd-dt);
    this.shredderCd=Math.max(0,this.shredderCd-dt); this.ceilingFanCd=Math.max(0,this.ceilingFanCd-dt);
    this.grillCd=Math.max(0,this.grillCd-dt); this.secretFanCd=Math.max(0,this.secretFanCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.dishwasherT,set:(v:number)=>{this.dishwasherT=v;},cd:()=>{this.dishwasherCd=70;},pulse:()=>this.dishwasherPulse,setPulse:(v:number)=>{this.dishwasherPulse=v;},x:25.5,z:1.2,ach:"dishwasher",off:"她把洗碗机关掉了——更生气了，冷却70秒",end:"洗碗机停了——冷却70秒",mesh:this.dishwasherMesh,baseY:0.65,shake:0.02},
      {get:()=>this.welderT,set:(v:number)=>{this.welderT=v;},cd:()=>{this.welderCd=70;},pulse:()=>this.welderPulse,setPulse:(v:number)=>{this.welderPulse=v;},x:1.2,z:1.2,ach:"welder",off:"她把电焊机砸坏了——更生气了，冷却70秒",end:"电焊机停了——冷却70秒",mesh:this.welderMesh,baseY:0.55,shake:0.025},
      {get:()=>this.shredderT,set:(v:number)=>{this.shredderT=v;},cd:()=>{this.shredderCd=70;},pulse:()=>this.shredderPulse,setPulse:(v:number)=>{this.shredderPulse=v;},x:28.5,z:10.5,ach:"shredder",off:"她把碎纸机砸坏了——更生气了，冷却70秒",end:"碎纸机停了——冷却70秒",mesh:this.shredderMesh,baseY:0.6,shake:0.02},
      {get:()=>this.ceilingFanT,set:(v:number)=>{this.ceilingFanT=v;},cd:()=>{this.ceilingFanCd=70;},pulse:()=>this.ceilingFanPulse,setPulse:(v:number)=>{this.ceilingFanPulse=v;},x:150.5,z:22.5,ach:"ceiling-fan",off:"她把吊扇关掉了——更生气了，冷却70秒",end:"吊扇停了——冷却70秒",mesh:this.ceilingFanMesh,baseY:2.3,shake:0.03},
      {get:()=>this.grillT,set:(v:number)=>{this.grillT=v;},cd:()=>{this.grillCd=75;},pulse:()=>this.grillPulse,setPulse:(v:number)=>{this.grillPulse=v;},x:2.5,z:53.5,ach:"grill",off:"她把烧烤炉掀翻了——更生气了，冷却75秒",end:"烧烤炉熄了——冷却75秒",mesh:this.grillMesh,baseY:0.7,shake:0.02},
      {get:()=>this.secretFanT,set:(v:number)=>{this.secretFanT=v;},cd:()=>{this.secretFanCd=70;},pulse:()=>this.secretFanPulse,setPulse:(v:number)=>{this.secretFanPulse=v;},x:121.5,z:58.5,ach:"secret-fan",off:"她把电风扇砸坏了——更生气了，冷却70秒",end:"电风扇停了——冷却70秒",mesh:this.secretFanMesh,baseY:1.0,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.shelfHideT>0){ this.shelfHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.shelfHideT<=0){this.toast("书架后躲不住了——快走");this.pushHud(true);} }
    if(this.resinPile){ this.resinPile.t-=dt;
      if(this.resinPile.t<=0){this.scene.remove(this.resinPile.mesh);this.resinPile=null;this.toast("树脂干了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.resinPile.pos)<1.6){
        this.scene.remove(this.resinPile.mesh);this.resinPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("resin");
        this.toast("她踩中树脂被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣树脂的声音");this.pushHud(true); } }
  }

  private build31(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"rosin",name:"松香块",x:40.5,y:0.4,z:1.5,color:0xd8a84a,geo:new THREE.BoxGeometry(0.5,0.4,0.5)},
      {kind:"rosin",name:"松香块",x:112.5,y:0.4,z:22.5,color:0xc8983a,geo:new THREE.BoxGeometry(0.5,0.4,0.5)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups31.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.juicerMesh=mk(23.5,0.65,1.2,new THREE.CylinderGeometry(0.32,0.4,0.95,14),0xc85a3a,0.15);
    this.angleGrinderMesh=mk(1.2,0.55,4.2,new THREE.BoxGeometry(0.8,0.45,0.5),0x8c3a2a,0.15);
    this.printerMesh=mk(30.5,0.6,10.5,new THREE.BoxGeometry(0.95,0.55,0.7),0xd8d4c8,0.15);
    this.exhaustMesh=mk(146.5,2.1,22.5,new THREE.CylinderGeometry(0.55,0.55,0.3,16),0x7a7e84,0.15);
    this.fountainMesh=mk(6.5,0.55,53.5,new THREE.CylinderGeometry(0.85,0.65,0.8,16),0x5a7a8c,0.15);
    this.dehumidMesh=mk(124.5,0.6,58.5,new THREE.BoxGeometry(0.7,0.95,0.55),0x9ab0a8,0.15);
    mk(22.5,1.1,42.5,new THREE.BoxGeometry(1.8,2.2,0.18),0x7a5a8c,0.12); // folding screen
  }
  private line31():string{ const b:string[]=[];
    if(this.juicerT>0)b.push(`🧃榨汁机${Math.ceil(this.juicerT)}秒`);
    if(this.angleGrinderT>0)b.push(`✨角磨机${Math.ceil(this.angleGrinderT)}秒`);
    if(this.printerT>0)b.push(`🖨打印机${Math.ceil(this.printerT)}秒`);
    if(this.exhaustT>0)b.push(`🌀排气扇${Math.ceil(this.exhaustT)}秒`);
    if(this.fountainT>0)b.push(`⛲喷泉${Math.ceil(this.fountainT)}秒`);
    if(this.dehumidT>0)b.push(`💧除湿机${Math.ceil(this.dehumidT)}秒`);
    if(this.screenHideT>0)b.push(`🪭屏风躲藏${Math.ceil(this.screenHideT)}秒`);
    if(this.rosin)b.push(`🧱松香${this.rosin}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near31Spot(){ return this.near17(23.5,1.2,2.3)||this.near17(1.2,4.2,2.3)||this.near17(30.5,10.5,2.3)||this.near17(146.5,22.5,2.3)||this.near17(6.5,53.5,2.3)||this.near17(124.5,58.5,2.3)||this.near17(22.5,42.5,2.3); }
  private prompt31():string|null{
    for(const p of this.pickups31) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(23.5,1.2,2.3)) return this.juicerT>0?"榨汁机轰鸣响着——她会来厨房查":this.juicerCd>0?`榨汁机冷却 ${Math.ceil(this.juicerCd)} 秒`:"开厨房榨汁机——轰鸣声把她引来厨房";
    if(this.near17(1.2,4.2,2.3)) return this.angleGrinderT>0?"角磨机滋滋响着——她会来工坊查":this.angleGrinderCd>0?`角磨机冷却 ${Math.ceil(this.angleGrinderCd)} 秒`:"开工坊角磨机——滋滋声把她引来工坊";
    if(this.near17(30.5,10.5,2.3)) return this.printerT>0?"打印机哒哒响着——她会来书房查":this.printerCd>0?`打印机冷却 ${Math.ceil(this.printerCd)} 秒`:"开书房打印机——哒哒声把她引来书房";
    if(this.near17(146.5,22.5,2.3)) return this.exhaustT>0?"排气扇嗡嗡响着——她会来阁楼查":this.exhaustCd>0?`排气扇冷却 ${Math.ceil(this.exhaustCd)} 秒`:"开阁楼排气扇——嗡嗡声把她引来阁楼";
    if(this.near17(6.5,53.5,2.3)) return this.fountainT>0?"喷泉哗哗响着——她会来后院查":this.fountainCd>0?`喷泉冷却 ${Math.ceil(this.fountainCd)} 秒`:"开后院喷泉——哗哗声把她引来后院";
    if(this.near17(124.5,58.5,2.3)) return this.dehumidT>0?"除湿机嗡嗡响着——她会来秘密区查":this.dehumidCd>0?`除湿机冷却 ${Math.ceil(this.dehumidCd)} 秒`:"开秘密区除湿机——嗡嗡声把她引来秘密区";
    if(this.near17(22.5,42.5,2.3)) return this.screenHideT>0?"躲在屏风后面——再按互动出来（最多16秒）":"钻到屏风后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near31Spot()&&!this.near30Spot()&&this.rosin>0) return "撒松香——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy31(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={juicer:[23.5,1.2,"榨汁机轰鸣响起来——她会来厨房查，快走","厨房榨汁机声"],angleGrinder:[1.2,4.2,"角磨机滋滋响起来——她会来工坊查，快走","工坊角磨机声"],printer:[30.5,10.5,"打印机哒哒响起来——她会来书房查，快走","书房打印机声"],exhaust:[146.5,22.5,"排气扇嗡嗡响起来——她会来阁楼查，快走","阁楼排气扇声"],fountain:[6.5,53.5,"喷泉哗哗响起来——她会来后院查，快走","后院喷泉声"],dehumid:[124.5,58.5,"除湿机嗡嗡响起来——她会来秘密区查，快走","秘密区除湿机声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact31():boolean{
    for(const p of this.pickups31){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.rosin++;
      this.toast(`拿到松香块（${this.rosin}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(23.5,1.2,2.3)){ if(this.juicerT>0){this.toast("榨汁机正轰鸣响着");return true;} if(this.juicerCd>0){this.toast(`榨汁机冷却 ${Math.ceil(this.juicerCd)} 秒`);return true;} this.juicerT=14;this.juicerPulse=0;return this.startDecoy31("juicer"); }
    if(this.near17(1.2,4.2,2.3)){ if(this.angleGrinderT>0){this.toast("角磨机正滋滋响着");return true;} if(this.angleGrinderCd>0){this.toast(`角磨机冷却 ${Math.ceil(this.angleGrinderCd)} 秒`);return true;} this.angleGrinderT=14;this.angleGrinderPulse=0;return this.startDecoy31("angleGrinder"); }
    if(this.near17(30.5,10.5,2.3)){ if(this.printerT>0){this.toast("打印机正哒哒响着");return true;} if(this.printerCd>0){this.toast(`打印机冷却 ${Math.ceil(this.printerCd)} 秒`);return true;} this.printerT=14;this.printerPulse=0;return this.startDecoy31("printer"); }
    if(this.near17(146.5,22.5,2.3)){ if(this.exhaustT>0){this.toast("排气扇正嗡嗡响着");return true;} if(this.exhaustCd>0){this.toast(`排气扇冷却 ${Math.ceil(this.exhaustCd)} 秒`);return true;} this.exhaustT=16;this.exhaustPulse=0;return this.startDecoy31("exhaust"); }
    if(this.near17(6.5,53.5,2.3)){ if(this.fountainT>0){this.toast("喷泉正哗哗响着");return true;} if(this.fountainCd>0){this.toast(`喷泉冷却 ${Math.ceil(this.fountainCd)} 秒`);return true;} this.fountainT=16;this.fountainPulse=0;return this.startDecoy31("fountain"); }
    if(this.near17(124.5,58.5,2.3)){ if(this.dehumidT>0){this.toast("除湿机正嗡嗡响着");return true;} if(this.dehumidCd>0){this.toast(`除湿机冷却 ${Math.ceil(this.dehumidCd)} 秒`);return true;} this.dehumidT=14;this.dehumidPulse=0;return this.startDecoy31("dehumid"); }
    if(this.near17(22.5,42.5,2.3)){
      if(this.screenHideT>0){this.screenHideT=0;this.toast("从屏风后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻屏风后会被拖出来，先断视线");return true;}
      this.screenHideT=16;this.audio.click();this.toast("钻到屏风后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near31Spot()&&!this.near30Spot()&&this.rosin>0){
      this.rosin--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xd8a84a,roughness:0.2,emissive:0xd8a84a,emissiveIntensity:0.35}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.rosinPile)this.scene.remove(this.rosinPile.mesh);
      this.rosinPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("松香撒下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update31(dt:number){
    this.juicerCd=Math.max(0,this.juicerCd-dt); this.angleGrinderCd=Math.max(0,this.angleGrinderCd-dt); this.printerCd=Math.max(0,this.printerCd-dt); this.exhaustCd=Math.max(0,this.exhaustCd-dt); this.fountainCd=Math.max(0,this.fountainCd-dt); this.dehumidCd=Math.max(0,this.dehumidCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.juicerT,set:(v:number)=>{this.juicerT=v;},cd:()=>{this.juicerCd=70;},pulse:()=>this.juicerPulse,setPulse:(v:number)=>{this.juicerPulse=v;},x:23.5,z:1.2,ach:"juicer",off:"她把榨汁机关掉了——更生气了，冷却70秒",end:"榨汁机停了——冷却70秒",mesh:this.juicerMesh,baseY:0.65,shake:0.02},
      {get:()=>this.angleGrinderT,set:(v:number)=>{this.angleGrinderT=v;},cd:()=>{this.angleGrinderCd=70;},pulse:()=>this.angleGrinderPulse,setPulse:(v:number)=>{this.angleGrinderPulse=v;},x:1.2,z:4.2,ach:"angle-grinder",off:"她把角磨机砸坏了——更生气了，冷却70秒",end:"角磨机停了——冷却70秒",mesh:this.angleGrinderMesh,baseY:0.55,shake:0.02},
      {get:()=>this.printerT,set:(v:number)=>{this.printerT=v;},cd:()=>{this.printerCd=70;},pulse:()=>this.printerPulse,setPulse:(v:number)=>{this.printerPulse=v;},x:30.5,z:10.5,ach:"printer",off:"她把打印机砸坏了——更生气了，冷却70秒",end:"打印机停了——冷却70秒",mesh:this.printerMesh,baseY:0.6,shake:0.02},
      {get:()=>this.exhaustT,set:(v:number)=>{this.exhaustT=v;},cd:()=>{this.exhaustCd=70;},pulse:()=>this.exhaustPulse,setPulse:(v:number)=>{this.exhaustPulse=v;},x:146.5,z:22.5,ach:"exhaust-fan",off:"她把排气扇关掉了——更生气了，冷却70秒",end:"排气扇停了——冷却70秒",mesh:this.exhaustMesh,baseY:2.1,shake:0.02},
      {get:()=>this.fountainT,set:(v:number)=>{this.fountainT=v;},cd:()=>{this.fountainCd=75;},pulse:()=>this.fountainPulse,setPulse:(v:number)=>{this.fountainPulse=v;},x:6.5,z:53.5,ach:"fountain",off:"她把喷泉关掉了——更生气了，冷却75秒",end:"喷泉停了——冷却75秒",mesh:this.fountainMesh,baseY:0.55,shake:0.02},
      {get:()=>this.dehumidT,set:(v:number)=>{this.dehumidT=v;},cd:()=>{this.dehumidCd=70;},pulse:()=>this.dehumidPulse,setPulse:(v:number)=>{this.dehumidPulse=v;},x:124.5,z:58.5,ach:"dehumidifier",off:"她把除湿机关掉了——更生气了，冷却70秒",end:"除湿机停了——冷却70秒",mesh:this.dehumidMesh,baseY:0.6,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.screenHideT>0){ this.screenHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.screenHideT<=0){this.toast("屏风后躲不住了——快走");this.pushHud(true);} }
    if(this.rosinPile){ this.rosinPile.t-=dt;
      if(this.rosinPile.t<=0){this.scene.remove(this.rosinPile.mesh);this.rosinPile=null;this.toast("松香干了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.rosinPile.pos)<1.6){
        this.scene.remove(this.rosinPile.mesh);this.rosinPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("rosin");
        this.toast("她踩中松香被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣松香的声音");this.pushHud(true); } }
  }

  private build32(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"maltose",name:"麦芽糖罐",x:38.5,y:0.4,z:1.5,color:0xd8a84a,geo:new THREE.BoxGeometry(0.5,0.4,0.5)},
      {kind:"maltose",name:"麦芽糖罐",x:107.5,y:0.4,z:25.5,color:0xc8983a,geo:new THREE.BoxGeometry(0.5,0.4,0.5)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups32.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.coffeeMesh=mk(20.5,0.65,6.2,new THREE.CylinderGeometry(0.32,0.4,0.95,14),0xc85a3a,0.15);
    this.impactDrillMesh=mk(4.5,0.55,1.2,new THREE.BoxGeometry(0.8,0.45,0.5),0x8c3a2a,0.15);
    this.faxMesh=mk(35.5,0.6,10.5,new THREE.BoxGeometry(0.95,0.55,0.7),0xd8d4c8,0.15);
    this.heaterMesh=mk(149.5,0.6,22.5,new THREE.CylinderGeometry(0.55,0.55,0.3,16),0x7a7e84,0.15);
    this.washerGunMesh=mk(10.5,0.55,53.5,new THREE.CylinderGeometry(0.85,0.65,0.8,16),0x5a7a8c,0.15);
    this.purifierMesh=mk(127.5,0.6,58.5,new THREE.BoxGeometry(0.7,0.95,0.55),0x9ab0a8,0.15);
    mk(27.5,1.2,42.5,new THREE.BoxGeometry(0.7,2.4,0.5),0x6a4a2a,0.12); // grandfather clock
  }
  private line32():string{ const b:string[]=[];
    if(this.coffeeT>0)b.push(`☕咖啡机${Math.ceil(this.coffeeT)}秒`);
    if(this.impactDrillT>0)b.push(`🔩冲击钻${Math.ceil(this.impactDrillT)}秒`);
    if(this.faxT>0)b.push(`📠传真机${Math.ceil(this.faxT)}秒`);
    if(this.heaterT>0)b.push(`🔥电暖器${Math.ceil(this.heaterT)}秒`);
    if(this.washerGunT>0)b.push(`💦高压水枪${Math.ceil(this.washerGunT)}秒`);
    if(this.purifierT>0)b.push(`🍃空气净化器${Math.ceil(this.purifierT)}秒`);
    if(this.clockHideT>0)b.push(`🕰落地钟躲藏${Math.ceil(this.clockHideT)}秒`);
    if(this.maltose)b.push(`🍯麦芽糖${this.maltose}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near32Spot(){ return this.near17(20.5,6.2,2.3)||this.near17(4.5,1.2,2.3)||this.near17(35.5,10.5,2.3)||this.near17(149.5,22.5,2.3)||this.near17(10.5,53.5,2.3)||this.near17(127.5,58.5,2.3)||this.near17(27.5,42.5,2.3); }
  private prompt32():string|null{
    for(const p of this.pickups32) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(20.5,6.2,2.3)) return this.coffeeT>0?"咖啡机轰鸣响着——她会来厨房查":this.coffeeCd>0?`咖啡机冷却 ${Math.ceil(this.coffeeCd)} 秒`:"开厨房咖啡机——轰鸣声把她引来厨房";
    if(this.near17(4.5,1.2,2.3)) return this.impactDrillT>0?"冲击钻哒哒响着——她会来工坊查":this.impactDrillCd>0?`冲击钻冷却 ${Math.ceil(this.impactDrillCd)} 秒`:"开工坊冲击钻——滋滋声把她引来工坊";
    if(this.near17(35.5,10.5,2.3)) return this.faxT>0?"传真机滋滋响着——她会来书房查":this.faxCd>0?`传真机冷却 ${Math.ceil(this.faxCd)} 秒`:"开书房传真机——哒哒声把她引来书房";
    if(this.near17(149.5,22.5,2.3)) return this.heaterT>0?"电暖器嗡嗡响着——她会来阁楼查":this.heaterCd>0?`电暖器冷却 ${Math.ceil(this.heaterCd)} 秒`:"开阁楼电暖器——嗡嗡声把她引来阁楼";
    if(this.near17(10.5,53.5,2.3)) return this.washerGunT>0?"高压水枪哗哗响着——她会来后院查":this.washerGunCd>0?`高压水枪冷却 ${Math.ceil(this.washerGunCd)} 秒`:"开后院高压水枪——哗哗声把她引来后院";
    if(this.near17(127.5,58.5,2.3)) return this.purifierT>0?"空气净化器嗡嗡响着——她会来秘密区查":this.purifierCd>0?`空气净化器冷却 ${Math.ceil(this.purifierCd)} 秒`:"开秘密区空气净化器——嗡嗡声把她引来秘密区";
    if(this.near17(27.5,42.5,2.3)) return this.clockHideT>0?"躲在落地钟后面——再按互动出来（最多16秒）":"钻到落地钟后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near32Spot()&&!this.near31Spot()&&this.maltose>0) return "泼麦芽糖——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy32(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={coffee:[20.5,6.2,"咖啡机轰鸣响起来——她会来厨房查，快走","厨房咖啡机声"],impactDrill:[4.5,1.2,"冲击钻哒哒响起来——她会来工坊查，快走","工坊冲击钻声"],fax:[35.5,10.5,"传真机滋滋响起来——她会来书房查，快走","书房传真机声"],heater:[149.5,22.5,"电暖器嗡嗡响起来——她会来阁楼查，快走","阁楼电暖器声"],washerGun:[10.5,53.5,"高压水枪哗哗响起来——她会来后院查，快走","后院高压水枪声"],purifier:[127.5,58.5,"空气净化器嗡嗡响起来——她会来秘密区查，快走","秘密区空气净化器声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact32():boolean{
    for(const p of this.pickups32){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.maltose++;
      this.toast(`拿到麦芽糖罐（${this.maltose}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(20.5,6.2,2.3)){ if(this.coffeeT>0){this.toast("咖啡机正轰鸣响着");return true;} if(this.coffeeCd>0){this.toast(`咖啡机冷却 ${Math.ceil(this.coffeeCd)} 秒`);return true;} this.coffeeT=14;this.coffeePulse=0;return this.startDecoy32("coffee"); }
    if(this.near17(4.5,1.2,2.3)){ if(this.impactDrillT>0){this.toast("冲击钻正哒哒响着");return true;} if(this.impactDrillCd>0){this.toast(`冲击钻冷却 ${Math.ceil(this.impactDrillCd)} 秒`);return true;} this.impactDrillT=14;this.impactDrillPulse=0;return this.startDecoy32("impactDrill"); }
    if(this.near17(35.5,10.5,2.3)){ if(this.faxT>0){this.toast("传真机正滋滋响着");return true;} if(this.faxCd>0){this.toast(`传真机冷却 ${Math.ceil(this.faxCd)} 秒`);return true;} this.faxT=14;this.faxPulse=0;return this.startDecoy32("fax"); }
    if(this.near17(149.5,22.5,2.3)){ if(this.heaterT>0){this.toast("电暖器正嗡嗡响着");return true;} if(this.heaterCd>0){this.toast(`电暖器冷却 ${Math.ceil(this.heaterCd)} 秒`);return true;} this.heaterT=16;this.heaterPulse=0;return this.startDecoy32("heater"); }
    if(this.near17(10.5,53.5,2.3)){ if(this.washerGunT>0){this.toast("高压水枪正哗哗响着");return true;} if(this.washerGunCd>0){this.toast(`高压水枪冷却 ${Math.ceil(this.washerGunCd)} 秒`);return true;} this.washerGunT=16;this.washerGunPulse=0;return this.startDecoy32("washerGun"); }
    if(this.near17(127.5,58.5,2.3)){ if(this.purifierT>0){this.toast("空气净化器正嗡嗡响着");return true;} if(this.purifierCd>0){this.toast(`空气净化器冷却 ${Math.ceil(this.purifierCd)} 秒`);return true;} this.purifierT=14;this.purifierPulse=0;return this.startDecoy32("purifier"); }
    if(this.near17(27.5,42.5,2.3)){
      if(this.clockHideT>0){this.clockHideT=0;this.toast("从落地钟后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻落地钟后会被拖出来，先断视线");return true;}
      this.clockHideT=16;this.audio.click();this.toast("钻到落地钟后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near32Spot()&&!this.near31Spot()&&this.maltose>0){
      this.maltose--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xd8a84a,roughness:0.2,emissive:0xd8a84a,emissiveIntensity:0.35}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.maltosePile)this.scene.remove(this.maltosePile.mesh);
      this.maltosePile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("麦芽糖泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update32(dt:number){
    this.coffeeCd=Math.max(0,this.coffeeCd-dt); this.impactDrillCd=Math.max(0,this.impactDrillCd-dt); this.faxCd=Math.max(0,this.faxCd-dt); this.heaterCd=Math.max(0,this.heaterCd-dt); this.washerGunCd=Math.max(0,this.washerGunCd-dt); this.purifierCd=Math.max(0,this.purifierCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.coffeeT,set:(v:number)=>{this.coffeeT=v;},cd:()=>{this.coffeeCd=70;},pulse:()=>this.coffeePulse,setPulse:(v:number)=>{this.coffeePulse=v;},x:20.5,z:6.2,ach:"coffee-machine",off:"她把咖啡机关掉了——更生气了，冷却70秒",end:"咖啡机停了——冷却70秒",mesh:this.coffeeMesh,baseY:0.65,shake:0.02},
      {get:()=>this.impactDrillT,set:(v:number)=>{this.impactDrillT=v;},cd:()=>{this.impactDrillCd=70;},pulse:()=>this.impactDrillPulse,setPulse:(v:number)=>{this.impactDrillPulse=v;},x:4.5,z:1.2,ach:"impact-drill",off:"她把冲击钻砸坏了——更生气了，冷却70秒",end:"冲击钻停了——冷却70秒",mesh:this.impactDrillMesh,baseY:0.55,shake:0.02},
      {get:()=>this.faxT,set:(v:number)=>{this.faxT=v;},cd:()=>{this.faxCd=70;},pulse:()=>this.faxPulse,setPulse:(v:number)=>{this.faxPulse=v;},x:35.5,z:10.5,ach:"fax",off:"她把传真机砸坏了——更生气了，冷却70秒",end:"传真机停了——冷却70秒",mesh:this.faxMesh,baseY:0.6,shake:0.02},
      {get:()=>this.heaterT,set:(v:number)=>{this.heaterT=v;},cd:()=>{this.heaterCd=70;},pulse:()=>this.heaterPulse,setPulse:(v:number)=>{this.heaterPulse=v;},x:149.5,z:22.5,ach:"heater-fan",off:"她把电暖器关掉了——更生气了，冷却70秒",end:"电暖器停了——冷却70秒",mesh:this.heaterMesh,baseY:0.6,shake:0.02},
      {get:()=>this.washerGunT,set:(v:number)=>{this.washerGunT=v;},cd:()=>{this.washerGunCd=75;},pulse:()=>this.washerGunPulse,setPulse:(v:number)=>{this.washerGunPulse=v;},x:10.5,z:53.5,ach:"pressure-washer",off:"她把高压水枪关掉了——更生气了，冷却75秒",end:"高压水枪停了——冷却75秒",mesh:this.washerGunMesh,baseY:0.55,shake:0.02},
      {get:()=>this.purifierT,set:(v:number)=>{this.purifierT=v;},cd:()=>{this.purifierCd=70;},pulse:()=>this.purifierPulse,setPulse:(v:number)=>{this.purifierPulse=v;},x:127.5,z:58.5,ach:"purifier",off:"她把空气净化器关掉了——更生气了，冷却70秒",end:"空气净化器停了——冷却70秒",mesh:this.purifierMesh,baseY:0.6,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.clockHideT>0){ this.clockHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.clockHideT<=0){this.toast("落地钟后躲不住了——快走");this.pushHud(true);} }
    if(this.maltosePile){ this.maltosePile.t-=dt;
      if(this.maltosePile.t<=0){this.scene.remove(this.maltosePile.mesh);this.maltosePile=null;this.toast("麦芽糖凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.maltosePile.pos)<1.6){
        this.scene.remove(this.maltosePile.mesh);this.maltosePile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("maltose");
        this.toast("她踩中麦芽糖被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣麦芽糖的声音");this.pushHud(true); } }
  }

  private build33(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"syrup",name:"糖浆罐",x:41.5,y:0.4,z:1.5,color:0x9a5a2a,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"syrup",name:"糖浆罐",x:110.5,y:0.4,z:25.5,color:0x8a4a22,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups33.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.noodleMesh=mk(26.5,0.65,6.2,new THREE.BoxGeometry(0.85,0.95,0.65),0xb8a888,0.15);
    this.electricSawMesh=mk(7.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.45,0.45),0x3a7a5a,0.15);
    this.scannerMesh=mk(38.5,0.6,10.5,new THREE.BoxGeometry(0.95,0.4,0.75),0xcfd4d8,0.15);
    this.humidifierMesh=mk(152.5,0.6,22.5,new THREE.CylinderGeometry(0.45,0.5,0.95,16),0xa8c4c8,0.15);
    this.leafBlowerMesh=mk(14.5,0.55,53.5,new THREE.CylinderGeometry(0.35,0.5,1.1,14),0xd88a2a,0.15);
    this.clothesDryerMesh=mk(130.5,0.75,58.5,new THREE.BoxGeometry(0.95,1.5,0.8),0xd8d4c8,0.15);
    mk(31.5,1.3,42.5,new THREE.BoxGeometry(1.4,2.6,0.7),0x5a4028,0.12); // wardrobe (top hide)
  }
  private line33():string{ const b:string[]=[];
    if(this.noodleT>0)b.push(`🍜面条机${Math.ceil(this.noodleT)}秒`);
    if(this.electricSawT>0)b.push(`🪚电锯${Math.ceil(this.electricSawT)}秒`);
    if(this.scannerT>0)b.push(`🖨扫描仪${Math.ceil(this.scannerT)}秒`);
    if(this.humidifierT>0)b.push(`💧加湿器${Math.ceil(this.humidifierT)}秒`);
    if(this.leafBlowerT>0)b.push(`🍂吹叶机${Math.ceil(this.leafBlowerT)}秒`);
    if(this.clothesDryerT>0)b.push(`👕烘干机${Math.ceil(this.clothesDryerT)}秒`);
    if(this.wardrobeTopHideT>0)b.push(`🗄衣柜顶躲藏${Math.ceil(this.wardrobeTopHideT)}秒`);
    if(this.syrup)b.push(`🍯糖浆${this.syrup}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near33Spot(){ return this.near17(26.5,6.2,2.3)||this.near17(7.5,1.2,2.3)||this.near17(38.5,10.5,2.3)||this.near17(152.5,22.5,2.3)||this.near17(14.5,53.5,2.3)||this.near17(130.5,58.5,2.3)||this.near17(31.5,42.5,2.3); }
  private prompt33():string|null{
    for(const p of this.pickups33) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(26.5,6.2,2.3)) return this.noodleT>0?"面条机轰鸣响着——她会来厨房查":this.noodleCd>0?`面条机冷却 ${Math.ceil(this.noodleCd)} 秒`:"开厨房面条机——轰鸣声把她引来厨房";
    if(this.near17(7.5,1.2,2.3)) return this.electricSawT>0?"电锯滋滋响着——她会来工坊查":this.electricSawCd>0?`电锯冷却 ${Math.ceil(this.electricSawCd)} 秒`:"开工坊电锯——滋滋声把她引来工坊";
    if(this.near17(38.5,10.5,2.3)) return this.scannerT>0?"扫描仪滋滋响着——她会来书房查":this.scannerCd>0?`扫描仪冷却 ${Math.ceil(this.scannerCd)} 秒`:"开书房扫描仪——滋滋声把她引来书房";
    if(this.near17(152.5,22.5,2.3)) return this.humidifierT>0?"加湿器嗡嗡响着——她会来阁楼查":this.humidifierCd>0?`加湿器冷却 ${Math.ceil(this.humidifierCd)} 秒`:"开阁楼加湿器——嗡嗡声把她引来阁楼";
    if(this.near17(14.5,53.5,2.3)) return this.leafBlowerT>0?"吹叶机轰鸣响着——她会来后院查":this.leafBlowerCd>0?`吹叶机冷却 ${Math.ceil(this.leafBlowerCd)} 秒`:"开后院吹叶机——轰鸣声把她引来后院";
    if(this.near17(130.5,58.5,2.3)) return this.clothesDryerT>0?"烘干机嗡嗡响着——她会来秘密区查":this.clothesDryerCd>0?`烘干机冷却 ${Math.ceil(this.clothesDryerCd)} 秒`:"开秘密区烘干机——嗡嗡声把她引来秘密区";
    if(this.near17(31.5,42.5,2.3)) return this.wardrobeTopHideT>0?"趴在衣柜顶上——再按互动下来（最多16秒）":"爬上衣柜顶躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near33Spot()&&!this.near32Spot()&&this.syrup>0) return "泼糖浆——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy33(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={noodle:[26.5,6.2,"面条机轰鸣响起来——她会来厨房查，快走","厨房面条机声"],electricSaw:[7.5,1.2,"电锯滋滋响起来——她会来工坊查，快走","工坊电锯声"],scanner:[38.5,10.5,"扫描仪滋滋响起来——她会来书房查，快走","书房扫描仪声"],humidifier:[152.5,22.5,"加湿器嗡嗡响起来——她会来阁楼查，快走","阁楼加湿器声"],leafBlower:[14.5,53.5,"吹叶机轰鸣响起来——她会来后院查，快走","后院吹叶机声"],dryer:[130.5,58.5,"烘干机嗡嗡响起来——她会来秘密区查，快走","秘密区烘干机声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact33():boolean{
    for(const p of this.pickups33){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.syrup++;
      this.toast(`拿到糖浆罐（${this.syrup}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(26.5,6.2,2.3)){ if(this.noodleT>0){this.toast("面条机正轰鸣响着");return true;} if(this.noodleCd>0){this.toast(`面条机冷却 ${Math.ceil(this.noodleCd)} 秒`);return true;} this.noodleT=14;this.noodlePulse=0;return this.startDecoy33("noodle"); }
    if(this.near17(7.5,1.2,2.3)){ if(this.electricSawT>0){this.toast("电锯正滋滋响着");return true;} if(this.electricSawCd>0){this.toast(`电锯冷却 ${Math.ceil(this.electricSawCd)} 秒`);return true;} this.electricSawT=14;this.electricSawPulse=0;return this.startDecoy33("electricSaw"); }
    if(this.near17(38.5,10.5,2.3)){ if(this.scannerT>0){this.toast("扫描仪正滋滋响着");return true;} if(this.scannerCd>0){this.toast(`扫描仪冷却 ${Math.ceil(this.scannerCd)} 秒`);return true;} this.scannerT=14;this.scannerPulse=0;return this.startDecoy33("scanner"); }
    if(this.near17(152.5,22.5,2.3)){ if(this.humidifierT>0){this.toast("加湿器正嗡嗡响着");return true;} if(this.humidifierCd>0){this.toast(`加湿器冷却 ${Math.ceil(this.humidifierCd)} 秒`);return true;} this.humidifierT=16;this.humidifierPulse=0;return this.startDecoy33("humidifier"); }
    if(this.near17(14.5,53.5,2.3)){ if(this.leafBlowerT>0){this.toast("吹叶机正轰鸣响着");return true;} if(this.leafBlowerCd>0){this.toast(`吹叶机冷却 ${Math.ceil(this.leafBlowerCd)} 秒`);return true;} this.leafBlowerT=16;this.leafBlowerPulse=0;return this.startDecoy33("leafBlower"); }
    if(this.near17(130.5,58.5,2.3)){ if(this.clothesDryerT>0){this.toast("烘干机正嗡嗡响着");return true;} if(this.clothesDryerCd>0){this.toast(`烘干机冷却 ${Math.ceil(this.clothesDryerCd)} 秒`);return true;} this.clothesDryerT=14;this.clothesDryerPulse=0;return this.startDecoy33("dryer"); }
    if(this.near17(31.5,42.5,2.3)){
      if(this.wardrobeTopHideT>0){this.wardrobeTopHideT=0;this.toast("从衣柜顶下来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——爬衣柜顶会被拖下来，先断视线");return true;}
      this.wardrobeTopHideT=16;this.audio.click();this.toast("爬上衣柜顶了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near33Spot()&&!this.near32Spot()&&this.syrup>0){
      this.syrup--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0x9a5a2a,roughness:0.2,emissive:0x9a5a2a,emissiveIntensity:0.35}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.syrupPile)this.scene.remove(this.syrupPile.mesh);
      this.syrupPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("糖浆泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update33(dt:number){
    this.noodleCd=Math.max(0,this.noodleCd-dt); this.electricSawCd=Math.max(0,this.electricSawCd-dt); this.scannerCd=Math.max(0,this.scannerCd-dt); this.humidifierCd=Math.max(0,this.humidifierCd-dt); this.leafBlowerCd=Math.max(0,this.leafBlowerCd-dt); this.clothesDryerCd=Math.max(0,this.clothesDryerCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.noodleT,set:(v:number)=>{this.noodleT=v;},cd:()=>{this.noodleCd=70;},pulse:()=>this.noodlePulse,setPulse:(v:number)=>{this.noodlePulse=v;},x:26.5,z:6.2,ach:"noodle-maker",off:"她把面条机关掉了——更生气了，冷却70秒",end:"面条机停了——冷却70秒",mesh:this.noodleMesh,baseY:0.65,shake:0.02},
      {get:()=>this.electricSawT,set:(v:number)=>{this.electricSawT=v;},cd:()=>{this.electricSawCd=70;},pulse:()=>this.electricSawPulse,setPulse:(v:number)=>{this.electricSawPulse=v;},x:7.5,z:1.2,ach:"electric-saw",off:"她把电锯砸坏了——更生气了，冷却70秒",end:"电锯停了——冷却70秒",mesh:this.electricSawMesh,baseY:0.55,shake:0.02},
      {get:()=>this.scannerT,set:(v:number)=>{this.scannerT=v;},cd:()=>{this.scannerCd=70;},pulse:()=>this.scannerPulse,setPulse:(v:number)=>{this.scannerPulse=v;},x:38.5,z:10.5,ach:"scanner",off:"她把扫描仪砸坏了——更生气了，冷却70秒",end:"扫描仪停了——冷却70秒",mesh:this.scannerMesh,baseY:0.6,shake:0.02},
      {get:()=>this.humidifierT,set:(v:number)=>{this.humidifierT=v;},cd:()=>{this.humidifierCd=70;},pulse:()=>this.humidifierPulse,setPulse:(v:number)=>{this.humidifierPulse=v;},x:152.5,z:22.5,ach:"humidifier",off:"她把加湿器关掉了——更生气了，冷却70秒",end:"加湿器停了——冷却70秒",mesh:this.humidifierMesh,baseY:0.6,shake:0.02},
      {get:()=>this.leafBlowerT,set:(v:number)=>{this.leafBlowerT=v;},cd:()=>{this.leafBlowerCd=75;},pulse:()=>this.leafBlowerPulse,setPulse:(v:number)=>{this.leafBlowerPulse=v;},x:14.5,z:53.5,ach:"leaf-blower",off:"她把吹叶机关掉了——更生气了，冷却75秒",end:"吹叶机停了——冷却75秒",mesh:this.leafBlowerMesh,baseY:0.55,shake:0.02},
      {get:()=>this.clothesDryerT,set:(v:number)=>{this.clothesDryerT=v;},cd:()=>{this.clothesDryerCd=70;},pulse:()=>this.clothesDryerPulse,setPulse:(v:number)=>{this.clothesDryerPulse=v;},x:130.5,z:58.5,ach:"clothes-dryer",off:"她把烘干机关掉了——更生气了，冷却70秒",end:"烘干机停了——冷却70秒",mesh:this.clothesDryerMesh,baseY:0.75,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.wardrobeTopHideT>0){ this.wardrobeTopHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.wardrobeTopHideT<=0){this.toast("衣柜顶趴不住了——快走");this.pushHud(true);} }
    if(this.syrupPile){ this.syrupPile.t-=dt;
      if(this.syrupPile.t<=0){this.scene.remove(this.syrupPile.mesh);this.syrupPile=null;this.toast("糖浆凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.syrupPile.pos)<1.6){
        this.scene.remove(this.syrupPile.mesh);this.syrupPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("syrup");
        this.toast("她踩中糖浆被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣糖浆的声音");this.pushHud(true); } }
  }

  private build34(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"jam",name:"果酱罐",x:44.5,y:0.4,z:1.5,color:0x9a5a2a,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"jam",name:"果酱罐",x:107.5,y:0.4,z:25.5,color:0x8a4a22,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups34.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.soyMilkMesh=mk(26.5,0.65,6.2,new THREE.BoxGeometry(0.85,0.95,0.65),0xb8a888,0.15);
    this.nailGunMesh=mk(7.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.45,0.45),0x3a7a5a,0.15);
    this.telegraphMesh=mk(38.5,0.6,10.5,new THREE.BoxGeometry(0.95,0.4,0.75),0xcfd4d8,0.15);
    this.recordPlayerMesh=mk(152.5,0.6,22.5,new THREE.CylinderGeometry(0.45,0.5,0.95,16),0xa8c4c8,0.15);
    this.hedgeTrimmerMesh=mk(14.5,0.55,53.5,new THREE.CylinderGeometry(0.35,0.5,1.1,14),0xd88a2a,0.15);
    this.incubatorMesh=mk(130.5,0.75,58.5,new THREE.BoxGeometry(0.95,1.5,0.8),0xd8d4c8,0.15);
    mk(31.5,1.3,42.5,new THREE.BoxGeometry(1.4,2.6,0.7),0x5a4028,0.12); // wardrobe (top hide)
  }
  private line34():string{ const b:string[]=[];
    if(this.soyMilkT>0)b.push(`🥛豆浆机${Math.ceil(this.soyMilkT)}秒`);
    if(this.nailGunT>0)b.push(`🔩气钉枪${Math.ceil(this.nailGunT)}秒`);
    if(this.telegraphT>0)b.push(`📟电报机${Math.ceil(this.telegraphT)}秒`);
    if(this.recordPlayerT>0)b.push(`🎵电唱机${Math.ceil(this.recordPlayerT)}秒`);
    if(this.hedgeTrimmerT>0)b.push(`✂️修枝剪${Math.ceil(this.hedgeTrimmerT)}秒`);
    if(this.incubatorT>0)b.push(`🌡️恒温箱${Math.ceil(this.incubatorT)}秒`);
    if(this.curtainHideT>0)b.push(`🚿浴帘后躲藏${Math.ceil(this.curtainHideT)}秒`);
    if(this.jam)b.push(`🍓果酱${this.jam}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near34Spot(){ return this.near17(23.5,6.2,2.3)||this.near17(6.0,1.2,2.3)||this.near17(37.0,10.5,2.3)||this.near17(151.0,22.5,2.3)||this.near17(12.5,53.5,2.3)||this.near17(129.0,58.5,2.3)||this.near17(42.5,13.5,2.3); }
  private prompt34():string|null{
    for(const p of this.pickups34) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(23.5,6.2,2.3)) return this.soyMilkT>0?"豆浆机轰鸣响着——她会来厨房查":this.soyMilkCd>0?`豆浆机冷却 ${Math.ceil(this.soyMilkCd)} 秒`:"开厨房豆浆机——轰鸣声把她引来厨房";
    if(this.near17(6.0,1.2,2.3)) return this.nailGunT>0?"气钉枪滋滋响着——她会来工坊查":this.nailGunCd>0?`气钉枪冷却 ${Math.ceil(this.nailGunCd)} 秒`:"开工坊气钉枪——滋滋声把她引来工坊";
    if(this.near17(37.0,10.5,2.3)) return this.telegraphT>0?"电报机滋滋响着——她会来书房查":this.telegraphCd>0?`电报机冷却 ${Math.ceil(this.telegraphCd)} 秒`:"开书房电报机——滋滋声把她引来书房";
    if(this.near17(151.0,22.5,2.3)) return this.recordPlayerT>0?"电唱机嗡嗡响着——她会来阁楼查":this.recordPlayerCd>0?`电唱机冷却 ${Math.ceil(this.recordPlayerCd)} 秒`:"开阁楼电唱机——嗡嗡声把她引来阁楼";
    if(this.near17(12.5,53.5,2.3)) return this.hedgeTrimmerT>0?"修枝剪轰鸣响着——她会来后院查":this.hedgeTrimmerCd>0?`修枝剪冷却 ${Math.ceil(this.hedgeTrimmerCd)} 秒`:"开后院修枝剪——轰鸣声把她引来后院";
    if(this.near17(129.0,58.5,2.3)) return this.incubatorT>0?"恒温箱嗡嗡响着——她会来秘密区查":this.incubatorCd>0?`恒温箱冷却 ${Math.ceil(this.incubatorCd)} 秒`:"开秘密区恒温箱——嗡嗡声把她引来秘密区";
    if(this.near17(42.5,13.5,2.3)) return this.curtainHideT>0?"躲在浴帘后——再按互动下来（最多16秒）":"钻到浴帘后躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near34Spot()&&!this.near33Spot()&&!this.near32Spot()&&this.jam>0) return "泼果酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy34(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={soyMilk:[23.5,6.2,"豆浆机轰鸣响起来——她会来厨房查，快走","厨房豆浆机声"],nailGun:[6.0,1.2,"气钉枪滋滋响起来——她会来工坊查，快走","工坊气钉枪声"],telegraph:[37.0,10.5,"电报机滋滋响起来——她会来书房查，快走","书房电报机声"],recordPlayer:[151.0,22.5,"电唱机嗡嗡响起来——她会来阁楼查，快走","阁楼电唱机声"],hedgeTrimmer:[12.5,53.5,"修枝剪轰鸣响起来——她会来后院查，快走","后院修枝剪声"],dryer:[129.0,58.5,"恒温箱嗡嗡响起来——她会来秘密区查，快走","秘密区恒温箱声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact34():boolean{
    for(const p of this.pickups34){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.jam++;
      this.toast(`拿到果酱罐（${this.jam}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(23.5,6.2,2.3)){ if(this.soyMilkT>0){this.toast("豆浆机正轰鸣响着");return true;} if(this.soyMilkCd>0){this.toast(`豆浆机冷却 ${Math.ceil(this.soyMilkCd)} 秒`);return true;} this.soyMilkT=14;this.soyMilkPulse=0;return this.startDecoy34("soyMilk"); }
    if(this.near17(6.0,1.2,2.3)){ if(this.nailGunT>0){this.toast("气钉枪正滋滋响着");return true;} if(this.nailGunCd>0){this.toast(`气钉枪冷却 ${Math.ceil(this.nailGunCd)} 秒`);return true;} this.nailGunT=14;this.nailGunPulse=0;return this.startDecoy34("nailGun"); }
    if(this.near17(37.0,10.5,2.3)){ if(this.telegraphT>0){this.toast("电报机正滋滋响着");return true;} if(this.telegraphCd>0){this.toast(`电报机冷却 ${Math.ceil(this.telegraphCd)} 秒`);return true;} this.telegraphT=14;this.telegraphPulse=0;return this.startDecoy34("telegraph"); }
    if(this.near17(151.0,22.5,2.3)){ if(this.recordPlayerT>0){this.toast("电唱机正嗡嗡响着");return true;} if(this.recordPlayerCd>0){this.toast(`电唱机冷却 ${Math.ceil(this.recordPlayerCd)} 秒`);return true;} this.recordPlayerT=16;this.recordPlayerPulse=0;return this.startDecoy34("recordPlayer"); }
    if(this.near17(12.5,53.5,2.3)){ if(this.hedgeTrimmerT>0){this.toast("修枝剪正轰鸣响着");return true;} if(this.hedgeTrimmerCd>0){this.toast(`修枝剪冷却 ${Math.ceil(this.hedgeTrimmerCd)} 秒`);return true;} this.hedgeTrimmerT=16;this.hedgeTrimmerPulse=0;return this.startDecoy34("hedgeTrimmer"); }
    if(this.near17(129.0,58.5,2.3)){ if(this.incubatorT>0){this.toast("恒温箱正嗡嗡响着");return true;} if(this.incubatorCd>0){this.toast(`恒温箱冷却 ${Math.ceil(this.incubatorCd)} 秒`);return true;} this.incubatorT=14;this.incubatorPulse=0;return this.startDecoy34("dryer"); }
    if(this.near17(42.5,13.5,2.3)){
      if(this.curtainHideT>0){this.curtainHideT=0;this.toast("从浴帘后出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻浴帘后会被拖出来，先断视线");return true;}
      this.curtainHideT=16;this.audio.click();this.toast("钻到浴帘后了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near34Spot()&&!this.near33Spot()&&!this.near32Spot()&&this.jam>0){
      this.jam--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0x9a5a2a,roughness:0.2,emissive:0x9a5a2a,emissiveIntensity:0.35}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.jamPile)this.scene.remove(this.jamPile.mesh);
      this.jamPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("果酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update34(dt:number){
    this.soyMilkCd=Math.max(0,this.soyMilkCd-dt); this.nailGunCd=Math.max(0,this.nailGunCd-dt); this.telegraphCd=Math.max(0,this.telegraphCd-dt); this.recordPlayerCd=Math.max(0,this.recordPlayerCd-dt); this.hedgeTrimmerCd=Math.max(0,this.hedgeTrimmerCd-dt); this.incubatorCd=Math.max(0,this.incubatorCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.soyMilkT,set:(v:number)=>{this.soyMilkT=v;},cd:()=>{this.soyMilkCd=70;},pulse:()=>this.soyMilkPulse,setPulse:(v:number)=>{this.soyMilkPulse=v;},x:23.5,z:6.2,ach:"soy-milk",off:"她把豆浆机关掉了——更生气了，冷却70秒",end:"豆浆机停了——冷却70秒",mesh:this.soyMilkMesh,baseY:0.65,shake:0.02},
      {get:()=>this.nailGunT,set:(v:number)=>{this.nailGunT=v;},cd:()=>{this.nailGunCd=70;},pulse:()=>this.nailGunPulse,setPulse:(v:number)=>{this.nailGunPulse=v;},x:6.0,z:1.2,ach:"nail-gun",off:"她把气钉枪砸坏了——更生气了，冷却70秒",end:"气钉枪停了——冷却70秒",mesh:this.nailGunMesh,baseY:0.55,shake:0.02},
      {get:()=>this.telegraphT,set:(v:number)=>{this.telegraphT=v;},cd:()=>{this.telegraphCd=70;},pulse:()=>this.telegraphPulse,setPulse:(v:number)=>{this.telegraphPulse=v;},x:37.0,z:10.5,ach:"telegraph",off:"她把电报机砸坏了——更生气了，冷却70秒",end:"电报机停了——冷却70秒",mesh:this.telegraphMesh,baseY:0.6,shake:0.02},
      {get:()=>this.recordPlayerT,set:(v:number)=>{this.recordPlayerT=v;},cd:()=>{this.recordPlayerCd=70;},pulse:()=>this.recordPlayerPulse,setPulse:(v:number)=>{this.recordPlayerPulse=v;},x:151.0,z:22.5,ach:"recordPlayer",off:"她把电唱机关掉了——更生气了，冷却70秒",end:"电唱机停了——冷却70秒",mesh:this.recordPlayerMesh,baseY:0.6,shake:0.02},
      {get:()=>this.hedgeTrimmerT,set:(v:number)=>{this.hedgeTrimmerT=v;},cd:()=>{this.hedgeTrimmerCd=75;},pulse:()=>this.hedgeTrimmerPulse,setPulse:(v:number)=>{this.hedgeTrimmerPulse=v;},x:12.5,z:53.5,ach:"hedge-trimmer",off:"她把修枝剪关掉了——更生气了，冷却75秒",end:"修枝剪停了——冷却75秒",mesh:this.hedgeTrimmerMesh,baseY:0.55,shake:0.02},
      {get:()=>this.incubatorT,set:(v:number)=>{this.incubatorT=v;},cd:()=>{this.incubatorCd=70;},pulse:()=>this.incubatorPulse,setPulse:(v:number)=>{this.incubatorPulse=v;},x:129.0,z:58.5,ach:"incubator",off:"她把恒温箱关掉了——更生气了，冷却70秒",end:"恒温箱停了——冷却70秒",mesh:this.incubatorMesh,baseY:0.75,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.curtainHideT>0){ this.curtainHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.curtainHideT<=0){this.toast("浴帘后躲不住了——快走");this.pushHud(true);} }
    if(this.jamPile){ this.jamPile.t-=dt;
      if(this.jamPile.t<=0){this.scene.remove(this.jamPile.mesh);this.jamPile=null;this.toast("果酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.jamPile.pos)<1.6){
        this.scene.remove(this.jamPile.mesh);this.jamPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("jam");
        this.toast("她踩中果酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣果酱的声音");this.pushHud(true); } }
  }

  private build35(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"condensedMilk",name:"炼乳罐",x:46.5,y:0.4,z:1.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"condensedMilk",name:"炼乳罐",x:105.5,y:0.4,z:25.5,color:0xd8c8a8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups35.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.wallBreakerMesh=mk(24.5,0.65,6.2,new THREE.BoxGeometry(0.85,0.95,0.65),0xb8a888,0.15);
    this.anglePolisherMesh=mk(9.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.45,0.45),0x3a7a5a,0.15);
    this.curtainMotorMesh=mk(36.5,0.6,10.5,new THREE.BoxGeometry(0.95,0.4,0.75),0xcfd4d8,0.15);
    this.atticTvMesh=mk(150.5,0.6,22.5,new THREE.CylinderGeometry(0.45,0.5,0.95,16),0xa8c4c8,0.15);
    this.stringTrimmerMesh=mk(12.5,0.55,53.5,new THREE.CylinderGeometry(0.35,0.5,1.1,14),0xd88a2a,0.15);
    this.secretVentMesh=mk(128.5,0.75,58.5,new THREE.BoxGeometry(0.95,1.5,0.8),0xd8d4c8,0.15);
    mk(31.5,1.3,42.5,new THREE.BoxGeometry(1.4,2.6,0.7),0x5a4028,0.12); // wardrobe (top hide)
  }
  private line35():string{ const b:string[]=[];
    if(this.wallBreakerT>0)b.push(`🧋破壁机${Math.ceil(this.wallBreakerT)}秒`);
    if(this.anglePolisherT>0)b.push(`✨抛光机${Math.ceil(this.anglePolisherT)}秒`);
    if(this.curtainMotorT>0)b.push(`🪟电动窗帘机${Math.ceil(this.curtainMotorT)}秒`);
    if(this.atticTvT>0)b.push(`📺老电视机${Math.ceil(this.atticTvT)}秒`);
    if(this.stringTrimmerT>0)b.push(`🌿打草机${Math.ceil(this.stringTrimmerT)}秒`);
    if(this.secretVentT>0)b.push(`🌀排风机${Math.ceil(this.secretVentT)}秒`);
    if(this.showerHideT>0)b.push(`🚿淋浴间躲藏${Math.ceil(this.showerHideT)}秒`);
    if(this.condensedMilk)b.push(`🥫炼乳${this.condensedMilk}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near35Spot(){ return this.near17(21.5,6.2,1.6)||this.near17(8.0,1.2,1.6)||this.near17(35.0,10.5,1.6)||this.near17(149.0,22.5,1.6)||this.near17(10.5,53.5,1.6)||this.near17(127.0,58.5,1.6)||this.near17(40.5,13.5,1.6); }
  private prompt35():string|null{
    for(const p of this.pickups35) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(21.5,6.2,1.6)) return this.wallBreakerT>0?"破壁机轰鸣响着——她会来厨房查":this.wallBreakerCd>0?`破壁机冷却 ${Math.ceil(this.wallBreakerCd)} 秒`:"开厨房破壁机——轰鸣声把她引来厨房";
    if(this.near17(8.0,1.2,1.6)) return this.anglePolisherT>0?"抛光机滋滋响着——她会来工坊查":this.anglePolisherCd>0?`抛光机冷却 ${Math.ceil(this.anglePolisherCd)} 秒`:"开工坊抛光机——滋滋声把她引来工坊";
    if(this.near17(35.0,10.5,1.6)) return this.curtainMotorT>0?"电动窗帘机滋滋响着——她会来书房查":this.curtainMotorCd>0?`电动窗帘机冷却 ${Math.ceil(this.curtainMotorCd)} 秒`:"开书房电动窗帘机——滋滋声把她引来书房";
    if(this.near17(149.0,22.5,1.6)) return this.atticTvT>0?"老电视机嗡嗡响着——她会来阁楼查":this.atticTvCd>0?`老电视机冷却 ${Math.ceil(this.atticTvCd)} 秒`:"开阁楼老电视机——嗡嗡声把她引来阁楼";
    if(this.near17(10.5,53.5,1.6)) return this.stringTrimmerT>0?"打草机轰鸣响着——她会来后院查":this.stringTrimmerCd>0?`打草机冷却 ${Math.ceil(this.stringTrimmerCd)} 秒`:"开后院打草机——轰鸣声把她引来后院";
    if(this.near17(127.0,58.5,1.6)) return this.secretVentT>0?"排风机嗡嗡响着——她会来秘密区查":this.secretVentCd>0?`排风机冷却 ${Math.ceil(this.secretVentCd)} 秒`:"开秘密区排风机——嗡嗡声把她引来秘密区";
    if(this.near17(40.5,13.5,1.6)) return this.showerHideT>0?"躲在淋浴间——再按互动下来（最多16秒）":"钻到淋浴间躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near35Spot()&&!this.near34Spot()&&!this.near33Spot()&&!this.near32Spot()&&this.condensedMilk>0) return "泼炼乳——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy35(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={wallBreaker:[21.5,6.2,"破壁机轰鸣响起来——她会来厨房查，快走","厨房破壁机声"],anglePolisher:[8.0,1.2,"抛光机滋滋响起来——她会来工坊查，快走","工坊抛光机声"],curtainMotor:[35.0,10.5,"电动窗帘机滋滋响起来——她会来书房查，快走","书房电动窗帘机声"],atticTv:[149.0,22.5,"老电视机嗡嗡响起来——她会来阁楼查，快走","阁楼老电视机声"],stringTrimmer:[10.5,53.5,"打草机轰鸣响起来——她会来后院查，快走","后院打草机声"],secretVent:[127.0,58.5,"排风机嗡嗡响起来——她会来秘密区查，快走","秘密区排风机声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact35():boolean{
    for(const p of this.pickups35){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.condensedMilk++;
      this.toast(`拿到炼乳罐（${this.condensedMilk}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(21.5,6.2,1.6)){ if(this.wallBreakerT>0){this.toast("破壁机正轰鸣响着");return true;} if(this.wallBreakerCd>0){this.toast(`破壁机冷却 ${Math.ceil(this.wallBreakerCd)} 秒`);return true;} this.wallBreakerT=14;this.wallBreakerPulse=0;return this.startDecoy35("wallBreaker"); }
    if(this.near17(8.0,1.2,1.6)){ if(this.anglePolisherT>0){this.toast("抛光机正滋滋响着");return true;} if(this.anglePolisherCd>0){this.toast(`抛光机冷却 ${Math.ceil(this.anglePolisherCd)} 秒`);return true;} this.anglePolisherT=14;this.anglePolisherPulse=0;return this.startDecoy35("anglePolisher"); }
    if(this.near17(35.0,10.5,1.6)){ if(this.curtainMotorT>0){this.toast("电动窗帘机正滋滋响着");return true;} if(this.curtainMotorCd>0){this.toast(`电动窗帘机冷却 ${Math.ceil(this.curtainMotorCd)} 秒`);return true;} this.curtainMotorT=14;this.curtainMotorPulse=0;return this.startDecoy35("curtainMotor"); }
    if(this.near17(149.0,22.5,1.6)){ if(this.atticTvT>0){this.toast("老电视机正嗡嗡响着");return true;} if(this.atticTvCd>0){this.toast(`老电视机冷却 ${Math.ceil(this.atticTvCd)} 秒`);return true;} this.atticTvT=16;this.atticTvPulse=0;return this.startDecoy35("atticTv"); }
    if(this.near17(10.5,53.5,1.6)){ if(this.stringTrimmerT>0){this.toast("打草机正轰鸣响着");return true;} if(this.stringTrimmerCd>0){this.toast(`打草机冷却 ${Math.ceil(this.stringTrimmerCd)} 秒`);return true;} this.stringTrimmerT=16;this.stringTrimmerPulse=0;return this.startDecoy35("stringTrimmer"); }
    if(this.near17(127.0,58.5,1.6)){ if(this.secretVentT>0){this.toast("排风机正嗡嗡响着");return true;} if(this.secretVentCd>0){this.toast(`排风机冷却 ${Math.ceil(this.secretVentCd)} 秒`);return true;} this.secretVentT=14;this.secretVentPulse=0;return this.startDecoy35("secretVent"); }
    if(this.near17(40.5,13.5,1.6)){
      if(this.showerHideT>0){this.showerHideT=0;this.toast("从淋浴间出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻淋浴间会被拖出来，先断视线");return true;}
      this.showerHideT=16;this.audio.click();this.toast("钻到淋浴间了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near35Spot()&&!this.near34Spot()&&!this.near33Spot()&&!this.near32Spot()&&this.condensedMilk>0){
      this.condensedMilk--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xe8dcc0,roughness:0.2,emissive:0xe8dcc0,emissiveIntensity:0.35}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.condensedMilkPile)this.scene.remove(this.condensedMilkPile.mesh);
      this.condensedMilkPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("炼乳泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update35(dt:number){
    this.wallBreakerCd=Math.max(0,this.wallBreakerCd-dt); this.anglePolisherCd=Math.max(0,this.anglePolisherCd-dt); this.curtainMotorCd=Math.max(0,this.curtainMotorCd-dt); this.atticTvCd=Math.max(0,this.atticTvCd-dt); this.stringTrimmerCd=Math.max(0,this.stringTrimmerCd-dt); this.secretVentCd=Math.max(0,this.secretVentCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.wallBreakerT,set:(v:number)=>{this.wallBreakerT=v;},cd:()=>{this.wallBreakerCd=70;},pulse:()=>this.wallBreakerPulse,setPulse:(v:number)=>{this.wallBreakerPulse=v;},x:21.5,z:6.2,ach:"wall-breaker",off:"她把破壁机关掉了——更生气了，冷却70秒",end:"破壁机停了——冷却70秒",mesh:this.wallBreakerMesh,baseY:0.65,shake:0.02},
      {get:()=>this.anglePolisherT,set:(v:number)=>{this.anglePolisherT=v;},cd:()=>{this.anglePolisherCd=70;},pulse:()=>this.anglePolisherPulse,setPulse:(v:number)=>{this.anglePolisherPulse=v;},x:8.0,z:1.2,ach:"anglePolisher",off:"她把抛光机砸坏了——更生气了，冷却70秒",end:"抛光机停了——冷却70秒",mesh:this.anglePolisherMesh,baseY:0.55,shake:0.02},
      {get:()=>this.curtainMotorT,set:(v:number)=>{this.curtainMotorT=v;},cd:()=>{this.curtainMotorCd=70;},pulse:()=>this.curtainMotorPulse,setPulse:(v:number)=>{this.curtainMotorPulse=v;},x:35.0,z:10.5,ach:"curtain-motor",off:"她把电动窗帘机砸坏了——更生气了，冷却70秒",end:"电动窗帘机停了——冷却70秒",mesh:this.curtainMotorMesh,baseY:0.6,shake:0.02},
      {get:()=>this.atticTvT,set:(v:number)=>{this.atticTvT=v;},cd:()=>{this.atticTvCd=70;},pulse:()=>this.atticTvPulse,setPulse:(v:number)=>{this.atticTvPulse=v;},x:149.0,z:22.5,ach:"attic-tv",off:"她把老电视机关掉了——更生气了，冷却70秒",end:"老电视机停了——冷却70秒",mesh:this.atticTvMesh,baseY:0.6,shake:0.02},
      {get:()=>this.stringTrimmerT,set:(v:number)=>{this.stringTrimmerT=v;},cd:()=>{this.stringTrimmerCd=75;},pulse:()=>this.stringTrimmerPulse,setPulse:(v:number)=>{this.stringTrimmerPulse=v;},x:10.5,z:53.5,ach:"string-trimmer",off:"她把打草机关掉了——更生气了，冷却75秒",end:"打草机停了——冷却75秒",mesh:this.stringTrimmerMesh,baseY:0.55,shake:0.02},
      {get:()=>this.secretVentT,set:(v:number)=>{this.secretVentT=v;},cd:()=>{this.secretVentCd=70;},pulse:()=>this.secretVentPulse,setPulse:(v:number)=>{this.secretVentPulse=v;},x:127.0,z:58.5,ach:"secret-vent",off:"她把排风机关掉了——更生气了，冷却70秒",end:"排风机停了——冷却70秒",mesh:this.secretVentMesh,baseY:0.75,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.showerHideT>0){ this.showerHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.showerHideT<=0){this.toast("淋浴间躲不住了——快走");this.pushHud(true);} }
    if(this.condensedMilkPile){ this.condensedMilkPile.t-=dt;
      if(this.condensedMilkPile.t<=0){this.scene.remove(this.condensedMilkPile.mesh);this.condensedMilkPile=null;this.toast("炼乳凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.condensedMilkPile.pos)<1.6){
        this.scene.remove(this.condensedMilkPile.mesh);this.condensedMilkPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("condensed-milk");
        this.toast("她踩中炼乳被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣炼乳的声音");this.pushHud(true); } }
  }

  private build36(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"toffee",name:"奶糖罐",x:44.5,y:0.4,z:1.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"toffee",name:"奶糖罐",x:103.5,y:0.4,z:25.5,color:0xd8c8a8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups36.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.griddleMesh=mk(22.0,0.65,6.2,new THREE.BoxGeometry(0.85,0.95,0.65),0xb8a888,0.15);
    this.airPumpMesh=mk(11.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.45,0.45),0x3a7a5a,0.15);
    this.airConMesh=mk(34.5,0.6,10.5,new THREE.BoxGeometry(0.95,0.4,0.75),0xcfd4d8,0.15);
    this.atticRadioMesh=mk(148.5,0.6,22.5,new THREE.CylinderGeometry(0.45,0.5,0.95,16),0xa8c4c8,0.15);
    this.dieselGenMesh=mk(10.0,0.55,53.5,new THREE.CylinderGeometry(0.36,0.5,1.1,14),0xd88a2a,0.15);
    this.iceMakerMesh=mk(126.5,0.75,58.5,new THREE.BoxGeometry(0.95,1.5,0.8),0xd8d4c8,0.15);
    mk(31.5,1.3,42.5,new THREE.BoxGeometry(1.4,2.6,0.7),0x5a4028,0.12); // wardrobe (top hide)
  }
  private line36():string{ const b:string[]=[];
    if(this.griddleT>0)b.push(`🍳电饼铛${Math.ceil(this.griddleT)}秒`);
    if(this.airPumpT>0)b.push(`💨气泵${Math.ceil(this.airPumpT)}秒`);
    if(this.airConT>0)b.push(`❄空调${Math.ceil(this.airConT)}秒`);
    if(this.atticRadioT>0)b.push(`📻老收音机${Math.ceil(this.atticRadioT)}秒`);
    if(this.dieselGenT>0)b.push(`⛽柴油机${Math.ceil(this.dieselGenT)}秒`);
    if(this.iceMakerT>0)b.push(`🧊制冰机${Math.ceil(this.iceMakerT)}秒`);
    if(this.coatRackHideT>0)b.push(`🧥衣帽架躲藏${Math.ceil(this.coatRackHideT)}秒`);
    if(this.toffee)b.push(`🍬奶糖${this.toffee}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near36Spot(){ return this.near17(19.0,6.2,1.6)||this.near17(10.0,1.2,1.6)||this.near17(36.0,10.5,1.6)||this.near17(147.0,22.5,1.6)||this.near17(8.5,53.5,1.6)||this.near17(125.0,58.5,1.6)||this.near17(38.5,13.5,1.6); }
  private prompt36():string|null{
    for(const p of this.pickups36) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(19.0,6.2,1.6)) return this.griddleT>0?"电饼铛滋滋响着——她会来厨房查":this.griddleCd>0?`电饼铛冷却 ${Math.ceil(this.griddleCd)} 秒`:"开厨房电饼铛——滋滋声把她引来厨房";
    if(this.near17(10.0,1.2,1.6)) return this.airPumpT>0?"气泵滋滋响着——她会来工坊查":this.airPumpCd>0?`气泵冷却 ${Math.ceil(this.airPumpCd)} 秒`:"开工坊气泵——滋滋声把她引来工坊";
    if(this.near17(36.0,10.5,1.6)) return this.airConT>0?"空调滋滋响着——她会来书房查":this.airConCd>0?`空调冷却 ${Math.ceil(this.airConCd)} 秒`:"开书房空调——滋滋声把她引来书房";
    if(this.near17(147.0,22.5,1.6)) return this.atticRadioT>0?"老收音机嗡嗡响着——她会来阁楼查":this.atticRadioCd>0?`老收音机冷却 ${Math.ceil(this.atticRadioCd)} 秒`:"开阁楼老收音机——嗡嗡声把她引来阁楼";
    if(this.near17(8.5,53.5,1.6)) return this.dieselGenT>0?"柴油机滋滋响着——她会来后院查":this.dieselGenCd>0?`柴油机冷却 ${Math.ceil(this.dieselGenCd)} 秒`:"开后院柴油机——滋滋声把她引来后院";
    if(this.near17(125.0,58.5,1.6)) return this.iceMakerT>0?"制冰机嗡嗡响着——她会来秘密区查":this.iceMakerCd>0?`制冰机冷却 ${Math.ceil(this.iceMakerCd)} 秒`:"开秘密区制冰机——嗡嗡声把她引来秘密区";
    if(this.near17(38.5,13.5,1.6)) return this.coatRackHideT>0?"躲在衣帽架——再按互动下来（最多16秒）":"钻到衣帽架躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near36Spot()&&!this.near35Spot()&&!this.near34Spot()&&!this.near33Spot()&&this.toffee>0) return "泼奶糖——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy36(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={griddle:[19.0,6.2,"电饼铛滋滋响起来——她会来厨房查，快走","厨房电饼铛声"],airPump:[10.0,1.2,"气泵滋滋响起来——她会来工坊查，快走","工坊气泵声"],airCon:[36.0,10.5,"空调滋滋响起来——她会来书房查，快走","书房空调声"],atticRadio:[147.0,22.5,"老收音机嗡嗡响起来——她会来阁楼查，快走","阁楼老收音机声"],dieselGen:[8.5,53.5,"柴油机滋滋响起来——她会来后院查，快走","后院柴油机声"],iceMaker:[125.0,58.5,"制冰机嗡嗡响起来——她会来秘密区查，快走","秘密区制冰机声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact36():boolean{
    for(const p of this.pickups36){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.toffee++;
      this.toast(`拿到奶糖罐（${this.toffee}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(19.0,6.2,1.6)){ if(this.griddleT>0){this.toast("电饼铛正滋滋响着");return true;} if(this.griddleCd>0){this.toast(`电饼铛冷却 ${Math.ceil(this.griddleCd)} 秒`);return true;} this.griddleT=14;this.griddlePulse=0;return this.startDecoy36("griddle"); }
    if(this.near17(10.0,1.2,1.6)){ if(this.airPumpT>0){this.toast("气泵正滋滋响着");return true;} if(this.airPumpCd>0){this.toast(`气泵冷却 ${Math.ceil(this.airPumpCd)} 秒`);return true;} this.airPumpT=14;this.airPumpPulse=0;return this.startDecoy36("airPump"); }
    if(this.near17(36.0,10.5,1.6)){ if(this.airConT>0){this.toast("空调正滋滋响着");return true;} if(this.airConCd>0){this.toast(`空调冷却 ${Math.ceil(this.airConCd)} 秒`);return true;} this.airConT=14;this.airConPulse=0;return this.startDecoy36("airCon"); }
    if(this.near17(147.0,22.5,1.6)){ if(this.atticRadioT>0){this.toast("老收音机正嗡嗡响着");return true;} if(this.atticRadioCd>0){this.toast(`老收音机冷却 ${Math.ceil(this.atticRadioCd)} 秒`);return true;} this.atticRadioT=16;this.atticRadioPulse=0;return this.startDecoy36("atticRadio"); }
    if(this.near17(8.5,53.5,1.6)){ if(this.dieselGenT>0){this.toast("柴油机正滋滋响着");return true;} if(this.dieselGenCd>0){this.toast(`柴油机冷却 ${Math.ceil(this.dieselGenCd)} 秒`);return true;} this.dieselGenT=16;this.dieselGenPulse=0;return this.startDecoy36("dieselGen"); }
    if(this.near17(125.0,58.5,1.6)){ if(this.iceMakerT>0){this.toast("制冰机正嗡嗡响着");return true;} if(this.iceMakerCd>0){this.toast(`制冰机冷却 ${Math.ceil(this.iceMakerCd)} 秒`);return true;} this.iceMakerT=14;this.iceMakerPulse=0;return this.startDecoy36("iceMaker"); }
    if(this.near17(38.5,13.5,1.6)){
      if(this.coatRackHideT>0){this.coatRackHideT=0;this.toast("从衣帽架后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻衣帽架后会被拖出来，先断视线");return true;}
      this.coatRackHideT=16;this.audio.click();this.toast("钻到衣帽架后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near36Spot()&&!this.near35Spot()&&!this.near34Spot()&&!this.near33Spot()&&this.toffee>0){
      this.toffee--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xe8dcc0,roughness:0.2,emissive:0xe8dcc0,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.toffeePile)this.scene.remove(this.toffeePile.mesh);
      this.toffeePile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("奶糖泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update36(dt:number){
    this.griddleCd=Math.max(0,this.griddleCd-dt); this.airPumpCd=Math.max(0,this.airPumpCd-dt); this.airConCd=Math.max(0,this.airConCd-dt); this.atticRadioCd=Math.max(0,this.atticRadioCd-dt); this.dieselGenCd=Math.max(0,this.dieselGenCd-dt); this.iceMakerCd=Math.max(0,this.iceMakerCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.griddleT,set:(v:number)=>{this.griddleT=v;},cd:()=>{this.griddleCd=70;},pulse:()=>this.griddlePulse,setPulse:(v:number)=>{this.griddlePulse=v;},x:19.0,z:6.2,ach:"griddle",off:"她把电饼铛关掉了——更生气了，冷却70秒",end:"电饼铛停了——冷却70秒",mesh:this.griddleMesh,baseY:0.65,shake:0.02},
      {get:()=>this.airPumpT,set:(v:number)=>{this.airPumpT=v;},cd:()=>{this.airPumpCd=70;},pulse:()=>this.airPumpPulse,setPulse:(v:number)=>{this.airPumpPulse=v;},x:10.0,z:1.2,ach:"airPump",off:"她把气泵砸坏了——更生气了，冷却70秒",end:"气泵停了——冷却70秒",mesh:this.airPumpMesh,baseY:0.55,shake:0.02},
      {get:()=>this.airConT,set:(v:number)=>{this.airConT=v;},cd:()=>{this.airConCd=70;},pulse:()=>this.airConPulse,setPulse:(v:number)=>{this.airConPulse=v;},x:36.0,z:10.5,ach:"air-con",off:"她把空调砸坏了——更生气了，冷却70秒",end:"空调停了——冷却70秒",mesh:this.airConMesh,baseY:0.6,shake:0.02},
      {get:()=>this.atticRadioT,set:(v:number)=>{this.atticRadioT=v;},cd:()=>{this.atticRadioCd=70;},pulse:()=>this.atticRadioPulse,setPulse:(v:number)=>{this.atticRadioPulse=v;},x:147.0,z:22.5,ach:"attic-radio",off:"她把老收音机关掉了——更生气了，冷却70秒",end:"老收音机停了——冷却70秒",mesh:this.atticRadioMesh,baseY:0.6,shake:0.02},
      {get:()=>this.dieselGenT,set:(v:number)=>{this.dieselGenT=v;},cd:()=>{this.dieselGenCd=75;},pulse:()=>this.dieselGenPulse,setPulse:(v:number)=>{this.dieselGenPulse=v;},x:8.5,z:53.5,ach:"diesel-gen",off:"她把柴油机关掉了——更生气了，冷却75秒",end:"柴油机停了——冷却75秒",mesh:this.dieselGenMesh,baseY:0.55,shake:0.02},
      {get:()=>this.iceMakerT,set:(v:number)=>{this.iceMakerT=v;},cd:()=>{this.iceMakerCd=70;},pulse:()=>this.iceMakerPulse,setPulse:(v:number)=>{this.iceMakerPulse=v;},x:125.0,z:58.5,ach:"ice-maker",off:"她把制冰机关掉了——更生气了，冷却70秒",end:"制冰机停了——冷却70秒",mesh:this.iceMakerMesh,baseY:0.75,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.coatRackHideT>0){ this.coatRackHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.coatRackHideT<=0){this.toast("衣帽架后面躲不住了——快走");this.pushHud(true);} }
    if(this.toffeePile){ this.toffeePile.t-=dt;
      if(this.toffeePile.t<=0){this.scene.remove(this.toffeePile.mesh);this.toffeePile=null;this.toast("奶糖凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.toffeePile.pos)<1.6){
        this.scene.remove(this.toffeePile.mesh);this.toffeePile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("toffee");
        this.toast("她踩中奶糖被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣奶糖的声音");this.pushHud(true); } }
  }

  private build37(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"marshmallow",name:"棉花糖罐",x:42.5,y:0.4,z:1.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"marshmallow",name:"棉花糖罐",x:101.5,y:0.4,z:25.5,color:0xd8c8a8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups37.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.meatGrinderMesh=mk(20.0,0.65,6.2,new THREE.BoxGeometry(0.85,0.95,0.65),0xb8a888,0.15);
    this.electricPlanerMesh=mk(13.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.45,0.45),0x3a7a5a,0.15);
    this.tableFanMesh=mk(32.0,0.6,10.5,new THREE.BoxGeometry(0.95,0.4,0.75),0xcfd4d8,0.15);
    this.handCrankGenMesh=mk(146.5,0.6,22.5,new THREE.CylinderGeometry(0.45,0.5,0.95,16),0xa8c4c8,0.15);
    this.cementMixerMesh=mk(8.0,0.55,53.5,new THREE.CylinderGeometry(0.36,0.5,1.1,14),0xd88a2a,0.15);
    this.vacuumPumpMesh=mk(124.5,0.75,58.5,new THREE.BoxGeometry(0.95,1.5,0.8),0xd8d4c8,0.15);
    mk(31.5,1.3,42.5,new THREE.BoxGeometry(1.4,2.6,0.7),0x5a4028,0.12); // wardrobe (top hide)
  }
  private line37():string{ const b:string[]=[];
    if(this.meatGrinderT>0)b.push(`🥩绞肉机${Math.ceil(this.meatGrinderT)}秒`);
    if(this.electricPlanerT>0)b.push(`🪚电刨${Math.ceil(this.electricPlanerT)}秒`);
    if(this.tableFanT>0)b.push(`🌀台扇${Math.ceil(this.tableFanT)}秒`);
    if(this.handCrankGenT>0)b.push(`🔌手摇发电机${Math.ceil(this.handCrankGenT)}秒`);
    if(this.cementMixerT>0)b.push(`🏗水泥搅拌机${Math.ceil(this.cementMixerT)}秒`);
    if(this.vacuumPumpT>0)b.push(`🧪真空泵${Math.ceil(this.vacuumPumpT)}秒`);
    if(this.pianoHideT>0)b.push(`🎹钢琴后躲藏${Math.ceil(this.pianoHideT)}秒`);
    if(this.marshmallow)b.push(`🍡棉花糖${this.marshmallow}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near37Spot(){ return this.near17(17.0,6.2,1.6)||this.near17(12.0,1.2,1.6)||this.near17(33.5,10.5,1.6)||this.near17(145.0,22.5,1.6)||this.near17(6.5,53.5,1.6)||this.near17(123.0,58.5,1.6)||this.near17(36.5,13.5,1.6); }
  private prompt37():string|null{
    for(const p of this.pickups37) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(17.0,6.2,1.6)) return this.meatGrinderT>0?"绞肉机滋滋响着——她会来厨房查":this.meatGrinderCd>0?`绞肉机冷却 ${Math.ceil(this.meatGrinderCd)} 秒`:"开厨房绞肉机——滋滋声把她引来厨房";
    if(this.near17(12.0,1.2,1.6)) return this.electricPlanerT>0?"电刨滋滋响着——她会来工坊查":this.electricPlanerCd>0?`电刨冷却 ${Math.ceil(this.electricPlanerCd)} 秒`:"开工坊电刨——滋滋声把她引来工坊";
    if(this.near17(33.5,10.5,1.6)) return this.tableFanT>0?"台扇滋滋响着——她会来书房查":this.tableFanCd>0?`台扇冷却 ${Math.ceil(this.tableFanCd)} 秒`:"开书房台扇——滋滋声把她引来书房";
    if(this.near17(145.0,22.5,1.6)) return this.handCrankGenT>0?"手摇发电机嗡嗡响着——她会来阁楼查":this.handCrankGenCd>0?`手摇发电机冷却 ${Math.ceil(this.handCrankGenCd)} 秒`:"开阁楼手摇发电机——嗡嗡声把她引来阁楼";
    if(this.near17(6.5,53.5,1.6)) return this.cementMixerT>0?"水泥搅拌机滋滋响着——她会来后院查":this.cementMixerCd>0?`水泥搅拌机冷却 ${Math.ceil(this.cementMixerCd)} 秒`:"开后院水泥搅拌机——滋滋声把她引来后院";
    if(this.near17(123.0,58.5,1.6)) return this.vacuumPumpT>0?"真空泵嗡嗡响着——她会来秘密区查":this.vacuumPumpCd>0?`真空泵冷却 ${Math.ceil(this.vacuumPumpCd)} 秒`:"开秘密区真空泵——嗡嗡声把她引来秘密区";
    if(this.near17(36.5,13.5,1.6)) return this.pianoHideT>0?"躲在钢琴后面——再按互动出来（最多16秒）":"钻到钢琴后躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near37Spot()&&!this.near36Spot()&&!this.near35Spot()&&!this.near34Spot()&&this.marshmallow>0) return "泼棉花糖——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy37(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={meatGrinder:[17.0,6.2,"绞肉机滋滋响起来——她会来厨房查，快走","厨房绞肉机声"],electricPlaner:[12.0,1.2,"电刨滋滋响起来——她会来工坊查，快走","工坊电刨声"],tableFan:[33.5,10.5,"台扇滋滋响起来——她会来书房查，快走","书房台扇声"],handCrankGen:[145.0,22.5,"手摇发电机嗡嗡响起来——她会来阁楼查，快走","阁楼手摇发电机声"],cementMixer:[6.5,53.5,"水泥搅拌机滋滋响起来——她会来后院查，快走","后院水泥搅拌机声"],vacuumPump:[123.0,58.5,"真空泵嗡嗡响起来——她会来秘密区查，快走","秘密区真空泵声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact37():boolean{
    for(const p of this.pickups37){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.marshmallow++;
      this.toast(`拿到棉花糖罐（${this.marshmallow}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(17.0,6.2,1.6)){ if(this.meatGrinderT>0){this.toast("绞肉机正滋滋响着");return true;} if(this.meatGrinderCd>0){this.toast(`绞肉机冷却 ${Math.ceil(this.meatGrinderCd)} 秒`);return true;} this.meatGrinderT=14;this.meatGrinderPulse=0;return this.startDecoy37("meatGrinder"); }
    if(this.near17(12.0,1.2,1.6)){ if(this.electricPlanerT>0){this.toast("电刨正滋滋响着");return true;} if(this.electricPlanerCd>0){this.toast(`电刨冷却 ${Math.ceil(this.electricPlanerCd)} 秒`);return true;} this.electricPlanerT=14;this.electricPlanerPulse=0;return this.startDecoy37("electricPlaner"); }
    if(this.near17(33.5,10.5,1.6)){ if(this.tableFanT>0){this.toast("台扇正滋滋响着");return true;} if(this.tableFanCd>0){this.toast(`台扇冷却 ${Math.ceil(this.tableFanCd)} 秒`);return true;} this.tableFanT=14;this.tableFanPulse=0;return this.startDecoy37("tableFan"); }
    if(this.near17(145.0,22.5,1.6)){ if(this.handCrankGenT>0){this.toast("手摇发电机正嗡嗡响着");return true;} if(this.handCrankGenCd>0){this.toast(`手摇发电机冷却 ${Math.ceil(this.handCrankGenCd)} 秒`);return true;} this.handCrankGenT=16;this.handCrankGenPulse=0;return this.startDecoy37("handCrankGen"); }
    if(this.near17(6.5,53.5,1.6)){ if(this.cementMixerT>0){this.toast("水泥搅拌机正滋滋响着");return true;} if(this.cementMixerCd>0){this.toast(`水泥搅拌机冷却 ${Math.ceil(this.cementMixerCd)} 秒`);return true;} this.cementMixerT=16;this.cementMixerPulse=0;return this.startDecoy37("cementMixer"); }
    if(this.near17(123.0,58.5,1.6)){ if(this.vacuumPumpT>0){this.toast("真空泵正嗡嗡响着");return true;} if(this.vacuumPumpCd>0){this.toast(`真空泵冷却 ${Math.ceil(this.vacuumPumpCd)} 秒`);return true;} this.vacuumPumpT=14;this.vacuumPumpPulse=0;return this.startDecoy37("vacuumPump"); }
    if(this.near17(36.5,13.5,1.6)){
      if(this.pianoHideT>0){this.pianoHideT=0;this.toast("从钢琴后后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻钢琴后后会被拖出来，先断视线");return true;}
      this.pianoHideT=16;this.audio.click();this.toast("钻到钢琴后后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near37Spot()&&!this.near36Spot()&&!this.near35Spot()&&!this.near34Spot()&&this.marshmallow>0){
      this.marshmallow--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xe8dcc0,roughness:0.2,emissive:0xe8dcc0,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.marshmallowPile)this.scene.remove(this.marshmallowPile.mesh);
      this.marshmallowPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("棉花糖泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update37(dt:number){
    this.meatGrinderCd=Math.max(0,this.meatGrinderCd-dt); this.electricPlanerCd=Math.max(0,this.electricPlanerCd-dt); this.tableFanCd=Math.max(0,this.tableFanCd-dt); this.handCrankGenCd=Math.max(0,this.handCrankGenCd-dt); this.cementMixerCd=Math.max(0,this.cementMixerCd-dt); this.vacuumPumpCd=Math.max(0,this.vacuumPumpCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.meatGrinderT,set:(v:number)=>{this.meatGrinderT=v;},cd:()=>{this.meatGrinderCd=70;},pulse:()=>this.meatGrinderPulse,setPulse:(v:number)=>{this.meatGrinderPulse=v;},x:17.0,z:6.2,ach:"meat-grinder",off:"她把绞肉机关掉了——更生气了，冷却70秒",end:"绞肉机停了——冷却70秒",mesh:this.meatGrinderMesh,baseY:0.65,shake:0.02},
      {get:()=>this.electricPlanerT,set:(v:number)=>{this.electricPlanerT=v;},cd:()=>{this.electricPlanerCd=70;},pulse:()=>this.electricPlanerPulse,setPulse:(v:number)=>{this.electricPlanerPulse=v;},x:12.0,z:1.2,ach:"electric-planer",off:"她把电刨砸坏了——更生气了，冷却70秒",end:"电刨停了——冷却70秒",mesh:this.electricPlanerMesh,baseY:0.55,shake:0.02},
      {get:()=>this.tableFanT,set:(v:number)=>{this.tableFanT=v;},cd:()=>{this.tableFanCd=70;},pulse:()=>this.tableFanPulse,setPulse:(v:number)=>{this.tableFanPulse=v;},x:33.5,z:10.5,ach:"table-fan",off:"她把台扇砸坏了——更生气了，冷却70秒",end:"台扇停了——冷却70秒",mesh:this.tableFanMesh,baseY:0.6,shake:0.02},
      {get:()=>this.handCrankGenT,set:(v:number)=>{this.handCrankGenT=v;},cd:()=>{this.handCrankGenCd=70;},pulse:()=>this.handCrankGenPulse,setPulse:(v:number)=>{this.handCrankGenPulse=v;},x:145.0,z:22.5,ach:"hand-crank-gen",off:"她把手摇发电机关掉了——更生气了，冷却70秒",end:"手摇发电机停了——冷却70秒",mesh:this.handCrankGenMesh,baseY:0.6,shake:0.02},
      {get:()=>this.cementMixerT,set:(v:number)=>{this.cementMixerT=v;},cd:()=>{this.cementMixerCd=75;},pulse:()=>this.cementMixerPulse,setPulse:(v:number)=>{this.cementMixerPulse=v;},x:6.5,z:53.5,ach:"cement-mixer",off:"她把水泥搅拌机关掉了——更生气了，冷却75秒",end:"水泥搅拌机停了——冷却75秒",mesh:this.cementMixerMesh,baseY:0.55,shake:0.02},
      {get:()=>this.vacuumPumpT,set:(v:number)=>{this.vacuumPumpT=v;},cd:()=>{this.vacuumPumpCd=70;},pulse:()=>this.vacuumPumpPulse,setPulse:(v:number)=>{this.vacuumPumpPulse=v;},x:123.0,z:58.5,ach:"vacuum-pump",off:"她把真空泵关掉了——更生气了，冷却70秒",end:"真空泵停了——冷却70秒",mesh:this.vacuumPumpMesh,baseY:0.75,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.pianoHideT>0){ this.pianoHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.pianoHideT<=0){this.toast("钢琴后后面躲不住了——快走");this.pushHud(true);} }
    if(this.marshmallowPile){ this.marshmallowPile.t-=dt;
      if(this.marshmallowPile.t<=0){this.scene.remove(this.marshmallowPile.mesh);this.marshmallowPile=null;this.toast("棉花糖凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.marshmallowPile.pos)<1.6){
        this.scene.remove(this.marshmallowPile.mesh);this.marshmallowPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("marshmallow");
        this.toast("她踩中棉花糖被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣棉花糖的声音");this.pushHud(true); } }
  }

  private build38(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"chocolate",name:"巧克力酱罐",x:44.5,y:0.4,z:1.5,color:0x6a4028,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"chocolate",name:"巧克力酱罐",x:99.5,y:0.4,z:25.5,color:0x7a4a2a,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups38.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.ovenMesh=mk(13.5,0.65,6.2,new THREE.BoxGeometry(0.9,0.95,0.7),0x9aa0a8,0.15);
    this.cutterMesh=mk(15.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0xc8a03a,0.15);
    this.pcFanMesh=mk(29.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x3a3f46,0.15);
    this.atticFridgeMesh=mk(144.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0xd8dcc8,0.15);
    this.sprayerMesh=mk(6.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x4a8a4a,0.15);
    this.boosterPumpMesh=mk(122.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0x7a9ab8,0.15);
    mk(33.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x6a4a5a,0.12); // sofa (behind hide)
  }
  private line38():string{ const b:string[]=[];
    if(this.ovenT>0)b.push(`🔥电烤箱${Math.ceil(this.ovenT)}秒`);
    if(this.cutterT>0)b.push(`⚙切割机${Math.ceil(this.cutterT)}秒`);
    if(this.pcFanT>0)b.push(`💻电脑主机${Math.ceil(this.pcFanT)}秒`);
    if(this.atticFridgeT>0)b.push(`🧊旧冰箱${Math.ceil(this.atticFridgeT)}秒`);
    if(this.sprayerT>0)b.push(`💦喷雾器${Math.ceil(this.sprayerT)}秒`);
    if(this.boosterPumpT>0)b.push(`🔩增压泵${Math.ceil(this.boosterPumpT)}秒`);
    if(this.sofaHideT>0)b.push(`🛋沙发后躲藏${Math.ceil(this.sofaHideT)}秒`);
    if(this.chocolate)b.push(`🍫巧克力酱${this.chocolate}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near38Spot(){ return this.near17(15.0,6.2,1.6)||this.near17(14.0,1.2,1.6)||this.near17(31.0,10.5,1.6)||this.near17(143.0,22.5,1.6)||this.near17(4.5,53.5,1.6)||this.near17(121.0,58.5,1.6)||this.near17(34.5,13.5,1.6); }
  private prompt38():string|null{
    for(const p of this.pickups38) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(15.0,6.2,1.6)) return this.ovenT>0?"电烤箱滋滋响着——她会来厨房查":this.ovenCd>0?`电烤箱冷却 ${Math.ceil(this.ovenCd)} 秒`:"开厨房电烤箱——滋滋声把她引来厨房";
    if(this.near17(14.0,1.2,1.6)) return this.cutterT>0?"切割机滋滋响着——她会来工坊查":this.cutterCd>0?`切割机冷却 ${Math.ceil(this.cutterCd)} 秒`:"开工坊切割机——滋滋声把她引来工坊";
    if(this.near17(31.0,10.5,1.6)) return this.pcFanT>0?"电脑主机嗡嗡响着——她会来书房查":this.pcFanCd>0?`电脑主机冷却 ${Math.ceil(this.pcFanCd)} 秒`:"开书房电脑主机——嗡嗡声把她引来书房";
    if(this.near17(143.0,22.5,1.6)) return this.atticFridgeT>0?"旧冰箱嗡嗡响着——她会来阁楼查":this.atticFridgeCd>0?`旧冰箱冷却 ${Math.ceil(this.atticFridgeCd)} 秒`:"开阁楼旧冰箱——嗡嗡声把她引来阁楼";
    if(this.near17(4.5,53.5,1.6)) return this.sprayerT>0?"电动喷雾器哗哗响着——她会来后院查":this.sprayerCd>0?`电动喷雾器冷却 ${Math.ceil(this.sprayerCd)} 秒`:"开后院电动喷雾器——哗哗声把她引来后院";
    if(this.near17(121.0,58.5,1.6)) return this.boosterPumpT>0?"增压泵嗡嗡响着——她会来秘密区查":this.boosterPumpCd>0?`增压泵冷却 ${Math.ceil(this.boosterPumpCd)} 秒`:"开秘密区增压泵——嗡嗡声把她引来秘密区";
    if(this.near17(34.5,13.5,1.6)) return this.sofaHideT>0?"躲在沙发后面——再按互动出来（最多16秒）":"钻到沙发后躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near38Spot()&&!this.near37Spot()&&!this.near36Spot()&&!this.near35Spot()&&this.chocolate>0) return "泼巧克力酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy38(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={oven:[15.0,6.2,"电烤箱滋滋响起来——她会来厨房查，快走","厨房电烤箱声"],cutter:[14.0,1.2,"切割机滋滋响起来——她会来工坊查，快走","工坊切割机声"],pcFan:[31.0,10.5,"电脑主机嗡嗡响起来——她会来书房查，快走","书房电脑主机声"],atticFridge:[143.0,22.5,"旧冰箱嗡嗡响起来——她会来阁楼查，快走","阁楼旧冰箱声"],sprayer:[4.5,53.5,"电动喷雾器哗哗响起来——她会来后院查，快走","后院电动喷雾器声"],boosterPump:[121.0,58.5,"增压泵嗡嗡响起来——她会来秘密区查，快走","秘密区增压泵声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact38():boolean{
    for(const p of this.pickups38){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.chocolate++;
      this.toast(`拿到巧克力酱罐（${this.chocolate}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(15.0,6.2,1.6)){ if(this.ovenT>0){this.toast("电烤箱正滋滋响着");return true;} if(this.ovenCd>0){this.toast(`电烤箱冷却 ${Math.ceil(this.ovenCd)} 秒`);return true;} this.ovenT=14;this.ovenPulse=0;return this.startDecoy38("oven"); }
    if(this.near17(14.0,1.2,1.6)){ if(this.cutterT>0){this.toast("切割机正滋滋响着");return true;} if(this.cutterCd>0){this.toast(`切割机冷却 ${Math.ceil(this.cutterCd)} 秒`);return true;} this.cutterT=14;this.cutterPulse=0;return this.startDecoy38("cutter"); }
    if(this.near17(31.0,10.5,1.6)){ if(this.pcFanT>0){this.toast("电脑主机正嗡嗡响着");return true;} if(this.pcFanCd>0){this.toast(`电脑主机冷却 ${Math.ceil(this.pcFanCd)} 秒`);return true;} this.pcFanT=14;this.pcFanPulse=0;return this.startDecoy38("pcFan"); }
    if(this.near17(143.0,22.5,1.6)){ if(this.atticFridgeT>0){this.toast("旧冰箱正嗡嗡响着");return true;} if(this.atticFridgeCd>0){this.toast(`旧冰箱冷却 ${Math.ceil(this.atticFridgeCd)} 秒`);return true;} this.atticFridgeT=16;this.atticFridgePulse=0;return this.startDecoy38("atticFridge"); }
    if(this.near17(4.5,53.5,1.6)){ if(this.sprayerT>0){this.toast("电动喷雾器正哗哗响着");return true;} if(this.sprayerCd>0){this.toast(`电动喷雾器冷却 ${Math.ceil(this.sprayerCd)} 秒`);return true;} this.sprayerT=16;this.sprayerPulse=0;return this.startDecoy38("sprayer"); }
    if(this.near17(121.0,58.5,1.6)){ if(this.boosterPumpT>0){this.toast("增压泵正嗡嗡响着");return true;} if(this.boosterPumpCd>0){this.toast(`增压泵冷却 ${Math.ceil(this.boosterPumpCd)} 秒`);return true;} this.boosterPumpT=14;this.boosterPumpPulse=0;return this.startDecoy38("boosterPump"); }
    if(this.near17(34.5,13.5,1.6)){
      if(this.sofaHideT>0){this.sofaHideT=0;this.toast("从沙发后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻沙发后会被拖出来，先断视线");return true;}
      this.sofaHideT=16;this.audio.click();this.toast("钻到沙发后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near38Spot()&&!this.near37Spot()&&!this.near36Spot()&&!this.near35Spot()&&this.chocolate>0){
      this.chocolate--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0x6a4028,roughness:0.2,emissive:0x6a4028,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.chocolatePile)this.scene.remove(this.chocolatePile.mesh);
      this.chocolatePile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("巧克力酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update38(dt:number){
    this.ovenCd=Math.max(0,this.ovenCd-dt); this.cutterCd=Math.max(0,this.cutterCd-dt); this.pcFanCd=Math.max(0,this.pcFanCd-dt); this.atticFridgeCd=Math.max(0,this.atticFridgeCd-dt); this.sprayerCd=Math.max(0,this.sprayerCd-dt); this.boosterPumpCd=Math.max(0,this.boosterPumpCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.ovenT,set:(v:number)=>{this.ovenT=v;},cd:()=>{this.ovenCd=70;},pulse:()=>this.ovenPulse,setPulse:(v:number)=>{this.ovenPulse=v;},x:15.0,z:6.2,ach:"oven",off:"她把电烤箱关掉了——更生气了，冷却70秒",end:"电烤箱停了——冷却70秒",mesh:this.ovenMesh,baseY:0.65,shake:0.02},
      {get:()=>this.cutterT,set:(v:number)=>{this.cutterT=v;},cd:()=>{this.cutterCd=70;},pulse:()=>this.cutterPulse,setPulse:(v:number)=>{this.cutterPulse=v;},x:14.0,z:1.2,ach:"cutter",off:"她把切割机砸坏了——更生气了，冷却70秒",end:"切割机停了——冷却70秒",mesh:this.cutterMesh,baseY:0.55,shake:0.02},
      {get:()=>this.pcFanT,set:(v:number)=>{this.pcFanT=v;},cd:()=>{this.pcFanCd=70;},pulse:()=>this.pcFanPulse,setPulse:(v:number)=>{this.pcFanPulse=v;},x:31.0,z:10.5,ach:"pc-fan",off:"她把电脑主机砸坏了——更生气了，冷却70秒",end:"电脑主机停了——冷却70秒",mesh:this.pcFanMesh,baseY:0.6,shake:0.02},
      {get:()=>this.atticFridgeT,set:(v:number)=>{this.atticFridgeT=v;},cd:()=>{this.atticFridgeCd=70;},pulse:()=>this.atticFridgePulse,setPulse:(v:number)=>{this.atticFridgePulse=v;},x:143.0,z:22.5,ach:"attic-fridge",off:"她把旧冰箱关掉了——更生气了，冷却70秒",end:"旧冰箱停了——冷却70秒",mesh:this.atticFridgeMesh,baseY:0.85,shake:0.02},
      {get:()=>this.sprayerT,set:(v:number)=>{this.sprayerT=v;},cd:()=>{this.sprayerCd=75;},pulse:()=>this.sprayerPulse,setPulse:(v:number)=>{this.sprayerPulse=v;},x:4.5,z:53.5,ach:"sprayer",off:"她把电动喷雾器关掉了——更生气了，冷却75秒",end:"电动喷雾器停了——冷却75秒",mesh:this.sprayerMesh,baseY:0.55,shake:0.02},
      {get:()=>this.boosterPumpT,set:(v:number)=>{this.boosterPumpT=v;},cd:()=>{this.boosterPumpCd=70;},pulse:()=>this.boosterPumpPulse,setPulse:(v:number)=>{this.boosterPumpPulse=v;},x:121.0,z:58.5,ach:"booster-pump",off:"她把增压泵关掉了——更生气了，冷却70秒",end:"增压泵停了——冷却70秒",mesh:this.boosterPumpMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.sofaHideT>0){ this.sofaHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.sofaHideT<=0){this.toast("沙发后面躲不住了——快走");this.pushHud(true);} }
    if(this.chocolatePile){ this.chocolatePile.t-=dt;
      if(this.chocolatePile.t<=0){this.scene.remove(this.chocolatePile.mesh);this.chocolatePile=null;this.toast("巧克力酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.chocolatePile.pos)<1.6){
        this.scene.remove(this.chocolatePile.mesh);this.chocolatePile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("chocolate");
        this.toast("她踩中巧克力酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣巧克力酱的声音");this.pushHud(true); } }
  }

  private build39(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"peanut",name:"花生酱罐",x:55.5,y:0.4,z:1.5,color:0xc89858,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"peanut",name:"花生酱罐",x:94.5,y:0.4,z:25.5,color:0xd8a868,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups39.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.steamerMesh=mk(23.5,0.65,6.2,new THREE.BoxGeometry(0.9,0.95,0.7),0x9aa0a8,0.15);
    this.benchDrillMesh=mk(1.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0xc8a03a,0.15);
    this.warmAirMesh=mk(27.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x3a3f46,0.15);
    this.atticFanMesh=mk(139.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0xd8dcc8,0.15);
    this.trikeMesh=mk(15.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x4a8a4a,0.15);
    this.oldBlowerMesh=mk(139.0,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0x7a9ab8,0.15);
    mk(31.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x6a4a5a,0.12); // door (behind hide)
  }
  private line39():string{ const b:string[]=[];
    if(this.steamerT>0)b.push(`🍲电蒸锅${Math.ceil(this.steamerT)}秒`);
    if(this.benchDrillT>0)b.push(`🔩台钻${Math.ceil(this.benchDrillT)}秒`);
    if(this.warmAirT>0)b.push(`🌡暖风机${Math.ceil(this.warmAirT)}秒`);
    if(this.atticFanT>0)b.push(`🌀老电扇${Math.ceil(this.atticFanT)}秒`);
    if(this.trikeT>0)b.push(`🛺三轮车${Math.ceil(this.trikeT)}秒`);
    if(this.oldBlowerT>0)b.push(`💨老式鼓风机${Math.ceil(this.oldBlowerT)}秒`);
    if(this.doorHideT>0)b.push(`🚪门后躲藏${Math.ceil(this.doorHideT)}秒`);
    if(this.peanut)b.push(`🥜花生酱${this.peanut}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near39Spot(){ return this.near17(25.0,6.2,1.6)||this.near17(3.0,1.2,1.6)||this.near17(29.0,10.5,1.6)||this.near17(141.0,22.5,1.6)||this.near17(16.5,53.5,1.6)||this.near17(140.5,58.5,1.6)||this.near17(32.5,13.5,1.6); }
  private prompt39():string|null{
    for(const p of this.pickups39) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(25.0,6.2,1.6)) return this.steamerT>0?"电蒸锅滋滋响着——她会来厨房查":this.steamerCd>0?`电蒸锅冷却 ${Math.ceil(this.steamerCd)} 秒`:"开厨房电蒸锅——滋滋声把她引来厨房";
    if(this.near17(3.0,1.2,1.6)) return this.benchDrillT>0?"台钻滋滋响着——她会来工坊查":this.benchDrillCd>0?`台钻冷却 ${Math.ceil(this.benchDrillCd)} 秒`:"开工坊台钻——滋滋声把她引来工坊";
    if(this.near17(29.0,10.5,1.6)) return this.warmAirT>0?"暖风机嗡嗡响着——她会来书房查":this.warmAirCd>0?`暖风机冷却 ${Math.ceil(this.warmAirCd)} 秒`:"开书房暖风机——嗡嗡声把她引来书房";
    if(this.near17(141.0,22.5,1.6)) return this.atticFanT>0?"老电扇嗡嗡响着——她会来阁楼查":this.atticFanCd>0?`老电扇冷却 ${Math.ceil(this.atticFanCd)} 秒`:"开阁楼老电扇——嗡嗡声把她引来阁楼";
    if(this.near17(16.5,53.5,1.6)) return this.trikeT>0?"电动三轮车嗡嗡响着——她会来后院查":this.trikeCd>0?`电动三轮车冷却 ${Math.ceil(this.trikeCd)} 秒`:"开后院电动三轮车——哗哗声把她引来后院";
    if(this.near17(140.5,58.5,1.6)) return this.oldBlowerT>0?"老式鼓风机嗡嗡响着——她会来秘密区查":this.oldBlowerCd>0?`老式鼓风机冷却 ${Math.ceil(this.oldBlowerCd)} 秒`:"开秘密区老式鼓风机——嗡嗡声把她引来秘密区";
    if(this.near17(32.5,13.5,1.6)) return this.doorHideT>0?"躲在门后面——再按互动出来（最多16秒）":"钻到门后躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near39Spot()&&!this.near38Spot()&&!this.near37Spot()&&!this.near36Spot()&&!this.near35Spot()&&this.peanut>0) return "泼花生酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy39(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={steamer:[25.0,6.2,"电蒸锅滋滋响起来——她会来厨房查，快走","厨房电蒸锅声"],benchDrill:[3.0,1.2,"台钻滋滋响起来——她会来工坊查，快走","工坊台钻声"],warmAir:[29.0,10.5,"暖风机嗡嗡响起来——她会来书房查，快走","书房暖风机声"],atticFan:[141.0,22.5,"老电扇嗡嗡响起来——她会来阁楼查，快走","阁楼老电扇声"],trike:[16.5,53.5,"电动三轮车嗡嗡响起来——她会来后院查，快走","后院电动三轮车声"],oldBlower:[140.5,58.5,"老式鼓风机嗡嗡响起来——她会来秘密区查，快走","秘密区老式鼓风机声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact39():boolean{
    for(const p of this.pickups39){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.peanut++;
      this.toast(`拿到花生酱罐（${this.peanut}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(25.0,6.2,1.6)){ if(this.steamerT>0){this.toast("电蒸锅正滋滋响着");return true;} if(this.steamerCd>0){this.toast(`电蒸锅冷却 ${Math.ceil(this.steamerCd)} 秒`);return true;} this.steamerT=14;this.steamerPulse=0;return this.startDecoy39("steamer"); }
    if(this.near17(3.0,1.2,1.6)){ if(this.benchDrillT>0){this.toast("台钻正滋滋响着");return true;} if(this.benchDrillCd>0){this.toast(`台钻冷却 ${Math.ceil(this.benchDrillCd)} 秒`);return true;} this.benchDrillT=14;this.benchDrillPulse=0;return this.startDecoy39("bench-drill"); }
    if(this.near17(29.0,10.5,1.6)){ if(this.warmAirT>0){this.toast("暖风机正嗡嗡响着");return true;} if(this.warmAirCd>0){this.toast(`暖风机冷却 ${Math.ceil(this.warmAirCd)} 秒`);return true;} this.warmAirT=14;this.warmAirPulse=0;return this.startDecoy39("warmAir"); }
    if(this.near17(141.0,22.5,1.6)){ if(this.atticFanT>0){this.toast("老电扇正嗡嗡响着");return true;} if(this.atticFanCd>0){this.toast(`老电扇冷却 ${Math.ceil(this.atticFanCd)} 秒`);return true;} this.atticFanT=16;this.atticFanPulse=0;return this.startDecoy39("atticFan"); }
    if(this.near17(16.5,53.5,1.6)){ if(this.trikeT>0){this.toast("电动三轮车正哗哗响着");return true;} if(this.trikeCd>0){this.toast(`电动三轮车冷却 ${Math.ceil(this.trikeCd)} 秒`);return true;} this.trikeT=16;this.trikePulse=0;return this.startDecoy39("trike"); }
    if(this.near17(140.5,58.5,1.6)){ if(this.oldBlowerT>0){this.toast("老式鼓风机正嗡嗡响着");return true;} if(this.oldBlowerCd>0){this.toast(`老式鼓风机冷却 ${Math.ceil(this.oldBlowerCd)} 秒`);return true;} this.oldBlowerT=14;this.oldBlowerPulse=0;return this.startDecoy39("oldBlower"); }
    if(this.near17(32.5,13.5,1.6)){
      if(this.doorHideT>0){this.doorHideT=0;this.toast("从门后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻门后会被拖出来，先断视线");return true;}
      this.doorHideT=16;this.audio.click();this.toast("钻到门后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near39Spot()&&!this.near38Spot()&&!this.near37Spot()&&!this.near36Spot()&&!this.near35Spot()&&this.peanut>0){
      this.peanut--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xc89858,roughness:0.2,emissive:0xc89858,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.peanutPile)this.scene.remove(this.peanutPile.mesh);
      this.peanutPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("花生酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update39(dt:number){
    this.steamerCd=Math.max(0,this.steamerCd-dt); this.benchDrillCd=Math.max(0,this.benchDrillCd-dt); this.warmAirCd=Math.max(0,this.warmAirCd-dt); this.atticFanCd=Math.max(0,this.atticFanCd-dt); this.trikeCd=Math.max(0,this.trikeCd-dt); this.oldBlowerCd=Math.max(0,this.oldBlowerCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.steamerT,set:(v:number)=>{this.steamerT=v;},cd:()=>{this.steamerCd=70;},pulse:()=>this.steamerPulse,setPulse:(v:number)=>{this.steamerPulse=v;},x:15.0,z:6.2,ach:"steamer",off:"她把电蒸锅关掉了——更生气了，冷却70秒",end:"电蒸锅停了——冷却70秒",mesh:this.steamerMesh,baseY:0.65,shake:0.02},
      {get:()=>this.benchDrillT,set:(v:number)=>{this.benchDrillT=v;},cd:()=>{this.benchDrillCd=70;},pulse:()=>this.benchDrillPulse,setPulse:(v:number)=>{this.benchDrillPulse=v;},x:14.0,z:1.2,ach:"bench-drill",off:"她把台钻砸坏了——更生气了，冷却70秒",end:"台钻停了——冷却70秒",mesh:this.benchDrillMesh,baseY:0.55,shake:0.02},
      {get:()=>this.warmAirT,set:(v:number)=>{this.warmAirT=v;},cd:()=>{this.warmAirCd=70;},pulse:()=>this.warmAirPulse,setPulse:(v:number)=>{this.warmAirPulse=v;},x:31.0,z:10.5,ach:"warm-air",off:"她把暖风机砸坏了——更生气了，冷却70秒",end:"暖风机停了——冷却70秒",mesh:this.warmAirMesh,baseY:0.6,shake:0.02},
      {get:()=>this.atticFanT,set:(v:number)=>{this.atticFanT=v;},cd:()=>{this.atticFanCd=70;},pulse:()=>this.atticFanPulse,setPulse:(v:number)=>{this.atticFanPulse=v;},x:143.0,z:22.5,ach:"attic-fan",off:"她把老电扇关掉了——更生气了，冷却70秒",end:"老电扇停了——冷却70秒",mesh:this.atticFanMesh,baseY:0.85,shake:0.02},
      {get:()=>this.trikeT,set:(v:number)=>{this.trikeT=v;},cd:()=>{this.trikeCd=75;},pulse:()=>this.trikePulse,setPulse:(v:number)=>{this.trikePulse=v;},x:4.5,z:53.5,ach:"trike",off:"她把电动三轮车关掉了——更生气了，冷却75秒",end:"电动三轮车停了——冷却75秒",mesh:this.trikeMesh,baseY:0.55,shake:0.02},
      {get:()=>this.oldBlowerT,set:(v:number)=>{this.oldBlowerT=v;},cd:()=>{this.oldBlowerCd=70;},pulse:()=>this.oldBlowerPulse,setPulse:(v:number)=>{this.oldBlowerPulse=v;},x:121.0,z:58.5,ach:"old-blower",off:"她把老式鼓风机关掉了——更生气了，冷却70秒",end:"老式鼓风机停了——冷却70秒",mesh:this.oldBlowerMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.doorHideT>0){ this.doorHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.doorHideT<=0){this.toast("门后面躲不住了——快走");this.pushHud(true);} }
    if(this.peanutPile){ this.peanutPile.t-=dt;
      if(this.peanutPile.t<=0){this.scene.remove(this.peanutPile.mesh);this.peanutPile=null;this.toast("花生酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.peanutPile.pos)<1.6){
        this.scene.remove(this.peanutPile.mesh);this.peanutPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("peanut");
        this.toast("她踩中花生酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣花生酱的声音");this.pushHud(true); } }
  }

  private build40(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"sesame",name:"芝麻酱罐",x:50.5,y:0.4,z:1.5,color:0xb89868,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"sesame",name:"芝麻酱罐",x:89.5,y:0.4,z:25.5,color:0xc8a878,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups40.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.ceramicMesh=mk(25.5,0.65,6.2,new THREE.BoxGeometry(0.9,0.95,0.7),0x8a8f96,0.15);
    this.circularSawMesh=mk(3.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0xb84a3a,0.15);
    this.staplerMesh=mk(26.0,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x4a5a6a,0.15);
    this.organMesh=mk(137.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x7a5a3a,0.15);
    this.tractorMesh=mk(17.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x6a7a3a,0.15);
    this.centrifugeMesh=mk(137.0,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0x9ab8c8,0.15);
    mk(29.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a6a4a,0.12); // closet (inside hide)
  }
  private line40():string{ const b:string[]=[];
    if(this.ceramicT>0)b.push(`🔥电陶炉${Math.ceil(this.ceramicT)}秒`);
    if(this.circularSawT>0)b.push(`🪚电圆锯${Math.ceil(this.circularSawT)}秒`);
    if(this.staplerT>0)b.push(`📎订书机${Math.ceil(this.staplerT)}秒`);
    if(this.organT>0)b.push(`🎹手摇风琴${Math.ceil(this.organT)}秒`);
    if(this.tractorT>0)b.push(`🚜拖拉机${Math.ceil(this.tractorT)}秒`);
    if(this.centrifugeT>0)b.push(`🌀离心机${Math.ceil(this.centrifugeT)}秒`);
    if(this.closetHideT>0)b.push(`🚪壁橱躲藏${Math.ceil(this.closetHideT)}秒`);
    if(this.sesame)b.push(`🫙芝麻酱${this.sesame}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near40Spot(){ return this.near17(27.0,6.2,1.6)||this.near17(5.0,1.2,1.6)||this.near17(27.5,10.5,1.6)||this.near17(139.0,22.5,1.6)||this.near17(18.5,53.5,1.6)||this.near17(138.5,58.5,1.6)||this.near17(30.5,13.5,1.6); }
  private prompt40():string|null{
    for(const p of this.pickups40) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(27.0,6.2,1.6)) return this.ceramicT>0?"电陶炉滋滋响着——她会来厨房查":this.ceramicCd>0?`电陶炉冷却 ${Math.ceil(this.ceramicCd)} 秒`:"开厨房电陶炉——滋滋声把她引来厨房";
    if(this.near17(5.0,1.2,1.6)) return this.circularSawT>0?"电圆锯滋滋响着——她会来工坊查":this.circularSawCd>0?`电圆锯冷却 ${Math.ceil(this.circularSawCd)} 秒`:"开工坊电圆锯——滋滋声把她引来工坊";
    if(this.near17(27.5,10.5,1.6)) return this.staplerT>0?"电动订书机哒哒响着——她会来书房查":this.staplerCd>0?`电动订书机冷却 ${Math.ceil(this.staplerCd)} 秒`:"开书房电动订书机——哒哒声把她引来书房";
    if(this.near17(139.0,22.5,1.6)) return this.organT>0?"手摇风琴响着——她会来阁楼查":this.organCd>0?`手摇风琴冷却 ${Math.ceil(this.organCd)} 秒`:"摇阁楼手摇风琴——琴声把她引来阁楼";
    if(this.near17(18.5,53.5,1.6)) return this.tractorT>0?"老式拖拉机轰鸣响着——她会来后院查":this.tractorCd>0?`老式拖拉机冷却 ${Math.ceil(this.tractorCd)} 秒`:"开后院老式拖拉机——轰鸣声把她引来后院";
    if(this.near17(138.5,58.5,1.6)) return this.centrifugeT>0?"离心机嗡嗡响着——她会来秘密区查":this.centrifugeCd>0?`离心机冷却 ${Math.ceil(this.centrifugeCd)} 秒`:"开秘密区离心机——嗡嗡声把她引来秘密区";
    if(this.near17(30.5,13.5,1.6)) return this.closetHideT>0?"躲在壁橱里面——再按互动出来（最多16秒）":"钻进壁橱躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&!this.near37Spot()&&!this.near36Spot()&&this.sesame>0) return "泼芝麻酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy40(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={ceramic:[27.0,6.2,"电陶炉滋滋响起来——她会来厨房查，快走","厨房电陶炉声"],circularSaw:[5.0,1.2,"电圆锯滋滋响起来——她会来工坊查，快走","工坊电圆锯声"],stapler:[27.5,10.5,"电动订书机哒哒响起来——她会来书房查，快走","书房电动订书机声"],organ:[139.0,22.5,"手摇风琴响起来——她会来阁楼查，快走","阁楼手摇风琴声"],tractor:[18.5,53.5,"老式拖拉机轰鸣起来——她会来后院查，快走","后院老式拖拉机声"],centrifuge:[138.5,58.5,"离心机嗡嗡响起来——她会来秘密区查，快走","秘密区离心机声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact40():boolean{
    for(const p of this.pickups40){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.sesame++;
      this.toast(`拿到芝麻酱罐（${this.sesame}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(27.0,6.2,1.6)){ if(this.ceramicT>0){this.toast("电陶炉正滋滋响着");return true;} if(this.ceramicCd>0){this.toast(`电陶炉冷却 ${Math.ceil(this.ceramicCd)} 秒`);return true;} this.ceramicT=14;this.ceramicPulse=0;return this.startDecoy40("ceramic"); }
    if(this.near17(5.0,1.2,1.6)){ if(this.circularSawT>0){this.toast("电圆锯正滋滋响着");return true;} if(this.circularSawCd>0){this.toast(`电圆锯冷却 ${Math.ceil(this.circularSawCd)} 秒`);return true;} this.circularSawT=14;this.circularSawPulse=0;return this.startDecoy40("circularSaw"); }
    if(this.near17(27.5,10.5,1.6)){ if(this.staplerT>0){this.toast("电动订书机正哒哒响着");return true;} if(this.staplerCd>0){this.toast(`电动订书机冷却 ${Math.ceil(this.staplerCd)} 秒`);return true;} this.staplerT=14;this.staplerPulse=0;return this.startDecoy40("stapler"); }
    if(this.near17(139.0,22.5,1.6)){ if(this.organT>0){this.toast("手摇风琴正响着");return true;} if(this.organCd>0){this.toast(`手摇风琴冷却 ${Math.ceil(this.organCd)} 秒`);return true;} this.organT=16;this.organPulse=0;return this.startDecoy40("organ"); }
    if(this.near17(18.5,53.5,1.6)){ if(this.tractorT>0){this.toast("老式拖拉机正轰鸣着");return true;} if(this.tractorCd>0){this.toast(`老式拖拉机冷却 ${Math.ceil(this.tractorCd)} 秒`);return true;} this.tractorT=16;this.tractorPulse=0;return this.startDecoy40("tractor"); }
    if(this.near17(138.5,58.5,1.6)){ if(this.centrifugeT>0){this.toast("离心机正嗡嗡响着");return true;} if(this.centrifugeCd>0){this.toast(`离心机冷却 ${Math.ceil(this.centrifugeCd)} 秒`);return true;} this.centrifugeT=14;this.centrifugePulse=0;return this.startDecoy40("centrifuge"); }
    if(this.near17(30.5,13.5,1.6)){
      if(this.closetHideT>0){this.closetHideT=0;this.toast("从壁橱里面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻壁橱会被拖出来，先断视线");return true;}
      this.closetHideT=16;this.audio.click();this.toast("钻进壁橱了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&!this.near37Spot()&&!this.near36Spot()&&this.sesame>0){
      this.sesame--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xb89868,roughness:0.2,emissive:0xb89868,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.sesamePile)this.scene.remove(this.sesamePile.mesh);
      this.sesamePile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("芝麻酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update40(dt:number){
    this.ceramicCd=Math.max(0,this.ceramicCd-dt); this.circularSawCd=Math.max(0,this.circularSawCd-dt); this.staplerCd=Math.max(0,this.staplerCd-dt); this.organCd=Math.max(0,this.organCd-dt); this.tractorCd=Math.max(0,this.tractorCd-dt); this.centrifugeCd=Math.max(0,this.centrifugeCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.ceramicT,set:(v:number)=>{this.ceramicT=v;},cd:()=>{this.ceramicCd=70;},pulse:()=>this.ceramicPulse,setPulse:(v:number)=>{this.ceramicPulse=v;},x:27.0,z:6.2,ach:"ceramic",off:"她把电陶炉关掉了——更生气了，冷却70秒",end:"电陶炉停了——冷却70秒",mesh:this.ceramicMesh,baseY:0.65,shake:0.02},
      {get:()=>this.circularSawT,set:(v:number)=>{this.circularSawT=v;},cd:()=>{this.circularSawCd=70;},pulse:()=>this.circularSawPulse,setPulse:(v:number)=>{this.circularSawPulse=v;},x:5.0,z:1.2,ach:"circular-saw",off:"她把电圆锯砸坏了——更生气了，冷却70秒",end:"电圆锯停了——冷却70秒",mesh:this.circularSawMesh,baseY:0.55,shake:0.02},
      {get:()=>this.staplerT,set:(v:number)=>{this.staplerT=v;},cd:()=>{this.staplerCd=70;},pulse:()=>this.staplerPulse,setPulse:(v:number)=>{this.staplerPulse=v;},x:27.5,z:10.5,ach:"stapler",off:"她把电动订书机砸坏了——更生气了，冷却70秒",end:"电动订书机停了——冷却70秒",mesh:this.staplerMesh,baseY:0.6,shake:0.02},
      {get:()=>this.organT,set:(v:number)=>{this.organT=v;},cd:()=>{this.organCd=70;},pulse:()=>this.organPulse,setPulse:(v:number)=>{this.organPulse=v;},x:139.0,z:22.5,ach:"organ",off:"她把手摇风琴关掉了——更生气了，冷却70秒",end:"手摇风琴停了——冷却70秒",mesh:this.organMesh,baseY:0.85,shake:0.02},
      {get:()=>this.tractorT,set:(v:number)=>{this.tractorT=v;},cd:()=>{this.tractorCd=75;},pulse:()=>this.tractorPulse,setPulse:(v:number)=>{this.tractorPulse=v;},x:18.5,z:53.5,ach:"tractor",off:"她把老式拖拉机关掉了——更生气了，冷却75秒",end:"老式拖拉机停了——冷却75秒",mesh:this.tractorMesh,baseY:0.55,shake:0.02},
      {get:()=>this.centrifugeT,set:(v:number)=>{this.centrifugeT=v;},cd:()=>{this.centrifugeCd=70;},pulse:()=>this.centrifugePulse,setPulse:(v:number)=>{this.centrifugePulse=v;},x:138.5,z:58.5,ach:"centrifuge",off:"她把离心机关掉了——更生气了，冷却70秒",end:"离心机停了——冷却70秒",mesh:this.centrifugeMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.closetHideT>0){ this.closetHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.closetHideT<=0){this.toast("壁橱里面躲不住了——快走");this.pushHud(true);} }
    if(this.sesamePile){ this.sesamePile.t-=dt;
      if(this.sesamePile.t<=0){this.scene.remove(this.sesamePile.mesh);this.sesamePile=null;this.toast("芝麻酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.sesamePile.pos)<1.6){
        this.scene.remove(this.sesamePile.mesh);this.sesamePile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("sesame");
        this.toast("她踩中芝麻酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣芝麻酱的声音");this.pushHud(true); } }
  }

  private build41(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"douban",name:"豆瓣酱罐",x:52.5,y:0.4,z:1.5,color:0xa03a28,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"douban",name:"豆瓣酱罐",x:91.5,y:0.4,z:25.5,color:0xb84a30,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups41.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.stewpotMesh=mk(21.5,0.65,6.2,new THREE.BoxGeometry(0.9,0.95,0.7),0x8a8f96,0.15);
    this.rotaryHammerMesh=mk(5.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0xb84a3a,0.15);
    this.sharpenerMesh=mk(30.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x4a5a6a,0.15);
    this.pendulumClockMesh=mk(135.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x7a5a3a,0.15);
    this.seederMesh=mk(11.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x6a7a3a,0.15);
    this.acCompressorMesh=mk(135.0,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0x9ab8c8,0.15);
    mk(27.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a6a4a,0.12); // wine cabinet (behind hide)
  }
  private line41():string{ const b:string[]=[];
    if(this.stewpotT>0)b.push(`🍲电炖锅${Math.ceil(this.stewpotT)}秒`);
    if(this.rotaryHammerT>0)b.push(`🔨电锤${Math.ceil(this.rotaryHammerT)}秒`);
    if(this.sharpenerT>0)b.push(`✏️削笔机${Math.ceil(this.sharpenerT)}秒`);
    if(this.pendulumClockT>0)b.push(`🕰️老式座钟${Math.ceil(this.pendulumClockT)}秒`);
    if(this.seederT>0)b.push(`🌱播种机${Math.ceil(this.seederT)}秒`);
    if(this.acCompressorT>0)b.push(`❄️空调压缩机${Math.ceil(this.acCompressorT)}秒`);
    if(this.wineHideT>0)b.push(`🍷酒柜躲藏${Math.ceil(this.wineHideT)}秒`);
    if(this.douban)b.push(`🫙豆瓣酱${this.douban}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near41Spot(){ return this.near17(23.0,6.2,1.6)||this.near17(7.0,1.2,1.6)||this.near17(32.0,10.5,1.6)||this.near17(137.0,22.5,1.6)||this.near17(12.5,53.5,1.6)||this.near17(136.5,58.5,1.6)||this.near17(28.5,13.5,1.6); }
  private prompt41():string|null{
    for(const p of this.pickups41) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(23.0,6.2,1.6)) return this.stewpotT>0?"电炖锅咕嘟响着——她会来厨房查":this.stewpotCd>0?`电炖锅冷却 ${Math.ceil(this.stewpotCd)} 秒`:"开厨房电炖锅——咕嘟声把她引来厨房";
    if(this.near17(7.0,1.2,1.6)) return this.rotaryHammerT>0?"电锤哒哒响着——她会来工坊查":this.rotaryHammerCd>0?`电锤冷却 ${Math.ceil(this.rotaryHammerCd)} 秒`:"开工坊电锤——哒哒声把她引来工坊";
    if(this.near17(32.0,10.5,1.6)) return this.sharpenerT>0?"电动削笔机滋滋响着——她会来书房查":this.sharpenerCd>0?`电动削笔机冷却 ${Math.ceil(this.sharpenerCd)} 秒`:"开书房电动削笔机——滋滋声把她引来书房";
    if(this.near17(137.0,22.5,1.6)) return this.pendulumClockT>0?"老式座钟响着——她会来阁楼查":this.pendulumClockCd>0?`老式座钟冷却 ${Math.ceil(this.pendulumClockCd)} 秒`:"拨阁楼老式座钟——钟摆声把她引来阁楼";
    if(this.near17(12.5,53.5,1.6)) return this.seederT>0?"电动播种机嗡嗡响着——她会来后院查":this.seederCd>0?`电动播种机冷却 ${Math.ceil(this.seederCd)} 秒`:"开后院电动播种机——嗡嗡声把她引来后院";
    if(this.near17(136.5,58.5,1.6)) return this.acCompressorT>0?"空调压缩机嗡嗡响着——她会来秘密区查":this.acCompressorCd>0?`空调压缩机冷却 ${Math.ceil(this.acCompressorCd)} 秒`:"开秘密区空调压缩机——嗡嗡声把她引来秘密区";
    if(this.near17(28.5,13.5,1.6)) return this.wineHideT>0?"躲在酒柜后面——再按互动出来（最多16秒）":"钻到酒柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&!this.near37Spot()&&!this.near36Spot()&&this.douban>0) return "泼豆瓣酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy41(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={stewpot:[23.0,6.2,"电炖锅咕嘟响起来——她会来厨房查，快走","厨房电炖锅声"],rotaryHammer:[7.0,1.2,"电锤哒哒响起来——她会来工坊查，快走","工坊电锤声"],sharpener:[32.0,10.5,"电动削笔机滋滋响起来——她会来书房查，快走","书房电动削笔机声"],pendulumClock:[137.0,22.5,"老式座钟响起来——她会来阁楼查，快走","阁楼老式座钟声"],seeder:[12.5,53.5,"电动播种机嗡嗡起来——她会来后院查，快走","后院电动播种机声"],acCompressor:[136.5,58.5,"空调压缩机嗡嗡响起来——她会来秘密区查，快走","秘密区空调压缩机声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact41():boolean{
    for(const p of this.pickups41){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.douban++;
      this.toast(`拿到豆瓣酱罐（${this.douban}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(23.0,6.2,1.6)){ if(this.stewpotT>0){this.toast("电炖锅正咕嘟响着");return true;} if(this.stewpotCd>0){this.toast(`电炖锅冷却 ${Math.ceil(this.stewpotCd)} 秒`);return true;} this.stewpotT=14;this.stewpotPulse=0;return this.startDecoy41("stewpot"); }
    if(this.near17(7.0,1.2,1.6)){ if(this.rotaryHammerT>0){this.toast("电锤正哒哒响着");return true;} if(this.rotaryHammerCd>0){this.toast(`电锤冷却 ${Math.ceil(this.rotaryHammerCd)} 秒`);return true;} this.rotaryHammerT=14;this.rotaryHammerPulse=0;return this.startDecoy41("rotaryHammer"); }
    if(this.near17(32.0,10.5,1.6)){ if(this.sharpenerT>0){this.toast("电动削笔机正滋滋响着");return true;} if(this.sharpenerCd>0){this.toast(`电动削笔机冷却 ${Math.ceil(this.sharpenerCd)} 秒`);return true;} this.sharpenerT=14;this.sharpenerPulse=0;return this.startDecoy41("sharpener"); }
    if(this.near17(137.0,22.5,1.6)){ if(this.pendulumClockT>0){this.toast("老式座钟正响着");return true;} if(this.pendulumClockCd>0){this.toast(`老式座钟冷却 ${Math.ceil(this.pendulumClockCd)} 秒`);return true;} this.pendulumClockT=16;this.pendulumClockPulse=0;return this.startDecoy41("pendulumClock"); }
    if(this.near17(12.5,53.5,1.6)){ if(this.seederT>0){this.toast("电动播种机正嗡嗡着");return true;} if(this.seederCd>0){this.toast(`电动播种机冷却 ${Math.ceil(this.seederCd)} 秒`);return true;} this.seederT=16;this.seederPulse=0;return this.startDecoy41("seeder"); }
    if(this.near17(136.5,58.5,1.6)){ if(this.acCompressorT>0){this.toast("空调压缩机正嗡嗡响着");return true;} if(this.acCompressorCd>0){this.toast(`空调压缩机冷却 ${Math.ceil(this.acCompressorCd)} 秒`);return true;} this.acCompressorT=14;this.acCompressorPulse=0;return this.startDecoy41("acCompressor"); }
    if(this.near17(28.5,13.5,1.6)){
      if(this.wineHideT>0){this.wineHideT=0;this.toast("从酒柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻酒柜后会被拖出来，先断视线");return true;}
      this.wineHideT=16;this.audio.click();this.toast("钻到酒柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&!this.near37Spot()&&!this.near36Spot()&&this.douban>0){
      this.douban--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xa03a28,roughness:0.2,emissive:0xa03a28,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.doubanPile)this.scene.remove(this.doubanPile.mesh);
      this.doubanPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("豆瓣酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update41(dt:number){
    this.stewpotCd=Math.max(0,this.stewpotCd-dt); this.rotaryHammerCd=Math.max(0,this.rotaryHammerCd-dt); this.sharpenerCd=Math.max(0,this.sharpenerCd-dt); this.pendulumClockCd=Math.max(0,this.pendulumClockCd-dt); this.seederCd=Math.max(0,this.seederCd-dt); this.acCompressorCd=Math.max(0,this.acCompressorCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.stewpotT,set:(v:number)=>{this.stewpotT=v;},cd:()=>{this.stewpotCd=70;},pulse:()=>this.stewpotPulse,setPulse:(v:number)=>{this.stewpotPulse=v;},x:27.0,z:6.2,ach:"stew-pot",off:"她把电炖锅关掉了——更生气了，冷却70秒",end:"电炖锅停了——冷却70秒",mesh:this.stewpotMesh,baseY:0.65,shake:0.02},
      {get:()=>this.rotaryHammerT,set:(v:number)=>{this.rotaryHammerT=v;},cd:()=>{this.rotaryHammerCd=70;},pulse:()=>this.rotaryHammerPulse,setPulse:(v:number)=>{this.rotaryHammerPulse=v;},x:5.0,z:1.2,ach:"rotary-hammer",off:"她把电锤砸坏了——更生气了，冷却70秒",end:"电锤停了——冷却70秒",mesh:this.rotaryHammerMesh,baseY:0.55,shake:0.02},
      {get:()=>this.sharpenerT,set:(v:number)=>{this.sharpenerT=v;},cd:()=>{this.sharpenerCd=70;},pulse:()=>this.sharpenerPulse,setPulse:(v:number)=>{this.sharpenerPulse=v;},x:27.5,z:10.5,ach:"sharpener",off:"她把电动削笔机砸坏了——更生气了，冷却70秒",end:"电动削笔机停了——冷却70秒",mesh:this.sharpenerMesh,baseY:0.6,shake:0.02},
      {get:()=>this.pendulumClockT,set:(v:number)=>{this.pendulumClockT=v;},cd:()=>{this.pendulumClockCd=70;},pulse:()=>this.pendulumClockPulse,setPulse:(v:number)=>{this.pendulumClockPulse=v;},x:139.0,z:22.5,ach:"pendulum-clock",off:"她把老式座钟关掉了——更生气了，冷却70秒",end:"老式座钟停了——冷却70秒",mesh:this.pendulumClockMesh,baseY:0.85,shake:0.02},
      {get:()=>this.seederT,set:(v:number)=>{this.seederT=v;},cd:()=>{this.seederCd=75;},pulse:()=>this.seederPulse,setPulse:(v:number)=>{this.seederPulse=v;},x:18.5,z:53.5,ach:"seeder",off:"她把电动播种机关掉了——更生气了，冷却75秒",end:"电动播种机停了——冷却75秒",mesh:this.seederMesh,baseY:0.55,shake:0.02},
      {get:()=>this.acCompressorT,set:(v:number)=>{this.acCompressorT=v;},cd:()=>{this.acCompressorCd=70;},pulse:()=>this.acCompressorPulse,setPulse:(v:number)=>{this.acCompressorPulse=v;},x:138.5,z:58.5,ach:"ac-compressor",off:"她把空调压缩机关掉了——更生气了，冷却70秒",end:"空调压缩机停了——冷却70秒",mesh:this.acCompressorMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.wineHideT>0){ this.wineHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.wineHideT<=0){this.toast("酒柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.doubanPile){ this.doubanPile.t-=dt;
      if(this.doubanPile.t<=0){this.scene.remove(this.doubanPile.mesh);this.doubanPile=null;this.toast("豆瓣酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.doubanPile.pos)<1.6){
        this.scene.remove(this.doubanPile.mesh);this.doubanPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("douban");
        this.toast("她踩中豆瓣酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣豆瓣酱的声音");this.pushHud(true); } }
  }

  private build42(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"chili",name:"辣椒酱罐",x:54.5,y:0.4,z:1.5,color:0xc02a18,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"chili",name:"辣椒酱罐",x:93.5,y:0.4,z:25.5,color:0xd83a20,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups42.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.airFryerMesh=mk(17.5,0.65,6.2,new THREE.BoxGeometry(0.9,0.95,0.7),0x4a4a52,0.15);
    this.beltSanderMesh=mk(19.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a3a,0.15);
    this.holePunchMesh=mk(40.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x6a4a5a,0.15);
    this.coffeeGrinderMesh=mk(133.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x5a4030,0.15);
    this.fertilizerMesh=mk(19.5,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a8a4a,0.15);
    this.freezeDryerMesh=mk(120.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xb8d4e0,0.15);
    mk(25.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x6a5a3a,0.12); // tea cabinet (behind hide)
  }
  private line42():string{ const b:string[]=[];
    if(this.airFryerT>0)b.push(`🍟空气炸锅${Math.ceil(this.airFryerT)}秒`);
    if(this.beltSanderT>0)b.push(`🪵砂带机${Math.ceil(this.beltSanderT)}秒`);
    if(this.holePunchT>0)b.push(`🕳️电动打孔机${Math.ceil(this.holePunchT)}秒`);
    if(this.coffeeGrinderT>0)b.push(`☕手摇磨豆机${Math.ceil(this.coffeeGrinderT)}秒`);
    if(this.fertilizerT>0)b.push(`🌿电动施肥机${Math.ceil(this.fertilizerT)}秒`);
    if(this.freezeDryerT>0)b.push(`🧊冷冻干燥机${Math.ceil(this.freezeDryerT)}秒`);
    if(this.teaHideT>0)b.push(`🍵茶柜躲藏${Math.ceil(this.teaHideT)}秒`);
    if(this.chili)b.push(`🌶️辣椒酱${this.chili}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near42Spot(){ return this.near17(19.0,6.2,1.6)||this.near17(21.0,1.2,1.6)||this.near17(42.0,10.5,1.6)||this.near17(135.0,22.5,1.6)||this.near17(21.0,53.5,1.6)||this.near17(122.0,58.5,1.6)||this.near17(26.5,13.5,1.6); }
  private prompt42():string|null{
    for(const p of this.pickups42) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(19.0,6.2,1.6)) return this.airFryerT>0?"空气炸锅滋滋响着——她会来厨房查":this.airFryerCd>0?`空气炸锅冷却 ${Math.ceil(this.airFryerCd)} 秒`:"开厨房空气炸锅——滋滋声把她引来厨房";
    if(this.near17(21.0,1.2,1.6)) return this.beltSanderT>0?"砂带机滋滋响着——她会来工坊查":this.beltSanderCd>0?`砂带机冷却 ${Math.ceil(this.beltSanderCd)} 秒`:"开工坊砂带机——滋滋声把她引来工坊";
    if(this.near17(42.0,10.5,1.6)) return this.holePunchT>0?"电动打孔机哒哒响着——她会来书房查":this.holePunchCd>0?`电动打孔机冷却 ${Math.ceil(this.holePunchCd)} 秒`:"开书房电动打孔机——哒哒声把她引来书房";
    if(this.near17(135.0,22.5,1.6)) return this.coffeeGrinderT>0?"手摇磨豆机咯吱响着——她会来阁楼查":this.coffeeGrinderCd>0?`手摇磨豆机冷却 ${Math.ceil(this.coffeeGrinderCd)} 秒`:"开阁楼手摇磨豆机——咯吱声把她引来阁楼";
    if(this.near17(21.0,53.5,1.6)) return this.fertilizerT>0?"电动施肥机嗡嗡响着——她会来后院查":this.fertilizerCd>0?`电动施肥机冷却 ${Math.ceil(this.fertilizerCd)} 秒`:"开后院电动施肥机——嗡嗡声把她引来后院";
    if(this.near17(122.0,58.5,1.6)) return this.freezeDryerT>0?"冷冻干燥机嗡嗡响着——她会来秘密区查":this.freezeDryerCd>0?`冷冻干燥机冷却 ${Math.ceil(this.freezeDryerCd)} 秒`:"开秘密区冷冻干燥机——嗡嗡声把她引来秘密区";
    if(this.near17(26.5,13.5,1.6)) return this.teaHideT>0?"躲在茶柜后面——再按互动出来（最多16秒）":"钻到茶柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&!this.near37Spot()&&!this.near36Spot()&&this.chili>0) return "泼辣椒酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy42(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={airFryer:[19.0,6.2,"空气炸锅滋滋响起来——她会来厨房查，快走","厨房空气炸锅声"],beltSander:[21.0,1.2,"砂带机滋滋响起来——她会来工坊查，快走","工坊砂带机声"],holePunch:[42.0,10.5,"电动打孔机哒哒响起来——她会来书房查，快走","书房电动打孔机声"],coffeeGrinder:[135.0,22.5,"手摇磨豆机咯吱响起来——她会来阁楼查，快走","阁楼手摇磨豆机声"],fertilizer:[21.0,53.5,"电动施肥机嗡嗡响起来——她会来后院查，快走","后院电动施肥机声"],freezeDryer:[122.0,58.5,"冷冻干燥机嗡嗡响起来——她会来秘密区查，快走","秘密区冷冻干燥机声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact42():boolean{
    for(const p of this.pickups42){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.chili++;
      this.toast(`拿到辣椒酱罐（${this.chili}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(19.0,6.2,1.6)){ if(this.airFryerT>0){this.toast("空气炸锅正滋滋响着");return true;} if(this.airFryerCd>0){this.toast(`空气炸锅冷却 ${Math.ceil(this.airFryerCd)} 秒`);return true;} this.airFryerT=14;this.airFryerPulse=0;return this.startDecoy42("airFryer"); }
    if(this.near17(21.0,1.2,1.6)){ if(this.beltSanderT>0){this.toast("砂带机正滋滋响着");return true;} if(this.beltSanderCd>0){this.toast(`砂带机冷却 ${Math.ceil(this.beltSanderCd)} 秒`);return true;} this.beltSanderT=14;this.beltSanderPulse=0;return this.startDecoy42("beltSander"); }
    if(this.near17(42.0,10.5,1.6)){ if(this.holePunchT>0){this.toast("电动打孔机正哒哒响着");return true;} if(this.holePunchCd>0){this.toast(`电动打孔机冷却 ${Math.ceil(this.holePunchCd)} 秒`);return true;} this.holePunchT=14;this.holePunchPulse=0;return this.startDecoy42("holePunch"); }
    if(this.near17(135.0,22.5,1.6)){ if(this.coffeeGrinderT>0){this.toast("手摇磨豆机正咯吱响着");return true;} if(this.coffeeGrinderCd>0){this.toast(`手摇磨豆机冷却 ${Math.ceil(this.coffeeGrinderCd)} 秒`);return true;} this.coffeeGrinderT=16;this.coffeeGrinderPulse=0;return this.startDecoy42("coffeeGrinder"); }
    if(this.near17(21.0,53.5,1.6)){ if(this.fertilizerT>0){this.toast("电动施肥机正嗡嗡响着");return true;} if(this.fertilizerCd>0){this.toast(`电动施肥机冷却 ${Math.ceil(this.fertilizerCd)} 秒`);return true;} this.fertilizerT=16;this.fertilizerPulse=0;return this.startDecoy42("fertilizer"); }
    if(this.near17(122.0,58.5,1.6)){ if(this.freezeDryerT>0){this.toast("冷冻干燥机正嗡嗡响着");return true;} if(this.freezeDryerCd>0){this.toast(`冷冻干燥机冷却 ${Math.ceil(this.freezeDryerCd)} 秒`);return true;} this.freezeDryerT=14;this.freezeDryerPulse=0;return this.startDecoy42("freezeDryer"); }
    if(this.near17(26.5,13.5,1.6)){
      if(this.teaHideT>0){this.teaHideT=0;this.toast("从茶柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻茶柜后会被拖出来，先断视线");return true;}
      this.teaHideT=16;this.audio.click();this.toast("钻到茶柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&!this.near37Spot()&&!this.near36Spot()&&this.chili>0){
      this.chili--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xc02a18,roughness:0.2,emissive:0xc02a18,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.chiliPile)this.scene.remove(this.chiliPile.mesh);
      this.chiliPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("辣椒酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update42(dt:number){
    this.airFryerCd=Math.max(0,this.airFryerCd-dt); this.beltSanderCd=Math.max(0,this.beltSanderCd-dt); this.holePunchCd=Math.max(0,this.holePunchCd-dt); this.coffeeGrinderCd=Math.max(0,this.coffeeGrinderCd-dt); this.fertilizerCd=Math.max(0,this.fertilizerCd-dt); this.freezeDryerCd=Math.max(0,this.freezeDryerCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.airFryerT,set:(v:number)=>{this.airFryerT=v;},cd:()=>{this.airFryerCd=70;},pulse:()=>this.airFryerPulse,setPulse:(v:number)=>{this.airFryerPulse=v;},x:19.0,z:6.2,ach:"air-fryer",off:"她把空气炸锅关掉了——更生气了，冷却70秒",end:"空气炸锅停了——冷却70秒",mesh:this.airFryerMesh,baseY:0.65,shake:0.02},
      {get:()=>this.beltSanderT,set:(v:number)=>{this.beltSanderT=v;},cd:()=>{this.beltSanderCd=70;},pulse:()=>this.beltSanderPulse,setPulse:(v:number)=>{this.beltSanderPulse=v;},x:21.0,z:1.2,ach:"belt-sander",off:"她把砂带机砸坏了——更生气了，冷却70秒",end:"砂带机停了——冷却70秒",mesh:this.beltSanderMesh,baseY:0.55,shake:0.02},
      {get:()=>this.holePunchT,set:(v:number)=>{this.holePunchT=v;},cd:()=>{this.holePunchCd=70;},pulse:()=>this.holePunchPulse,setPulse:(v:number)=>{this.holePunchPulse=v;},x:42.0,z:10.5,ach:"hole-punch",off:"她把电动打孔机砸坏了——更生气了，冷却70秒",end:"电动打孔机停了——冷却70秒",mesh:this.holePunchMesh,baseY:0.6,shake:0.02},
      {get:()=>this.coffeeGrinderT,set:(v:number)=>{this.coffeeGrinderT=v;},cd:()=>{this.coffeeGrinderCd=70;},pulse:()=>this.coffeeGrinderPulse,setPulse:(v:number)=>{this.coffeeGrinderPulse=v;},x:135.0,z:22.5,ach:"coffee-grinder",off:"她把手摇磨豆机关掉了——更生气了，冷却70秒",end:"手摇磨豆机停了——冷却70秒",mesh:this.coffeeGrinderMesh,baseY:0.85,shake:0.02},
      {get:()=>this.fertilizerT,set:(v:number)=>{this.fertilizerT=v;},cd:()=>{this.fertilizerCd=75;},pulse:()=>this.fertilizerPulse,setPulse:(v:number)=>{this.fertilizerPulse=v;},x:21.0,z:53.5,ach:"fertilizer",off:"她把电动施肥机关掉了——更生气了，冷却75秒",end:"电动施肥机停了——冷却75秒",mesh:this.fertilizerMesh,baseY:0.55,shake:0.02},
      {get:()=>this.freezeDryerT,set:(v:number)=>{this.freezeDryerT=v;},cd:()=>{this.freezeDryerCd=70;},pulse:()=>this.freezeDryerPulse,setPulse:(v:number)=>{this.freezeDryerPulse=v;},x:122.0,z:58.5,ach:"freeze-dryer",off:"她把冷冻干燥机关掉了——更生气了，冷却70秒",end:"冷冻干燥机停了——冷却70秒",mesh:this.freezeDryerMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.teaHideT>0){ this.teaHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.teaHideT<=0){this.toast("茶柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.chiliPile){ this.chiliPile.t-=dt;
      if(this.chiliPile.t<=0){this.scene.remove(this.chiliPile.mesh);this.chiliPile=null;this.toast("辣椒酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.chiliPile.pos)<1.6){
        this.scene.remove(this.chiliPile.mesh);this.chiliPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("chili");
        this.toast("她踩中辣椒酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣辣椒酱的声音");this.pushHud(true); } }
  }

  private build43(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"ketchup",name:"番茄酱罐",x:56.5,y:0.4,z:1.5,color:0xb81f24,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"ketchup",name:"番茄酱罐",x:95.5,y:0.4,z:25.5,color:0xd42a2a,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups43.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.breakfastMakerMesh=mk(19.5,0.65,6.2,new THREE.BoxGeometry(0.9,0.95,0.7),0x4a4a52,0.15);
    this.impactWrenchMesh=mk(17.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a3a,0.15);
    this.bindingMachineMesh=mk(38.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x6a4a5a,0.15);
    this.flourMillMesh=mk(131.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x5a4030,0.15);
    this.tillerMesh=mk(13.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a8a4a,0.15);
    this.ultrasonicCleanerMesh=mk(128.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xb8d4e0,0.15);
    mk(23.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x6a5a3a,0.12); // shoe cabinet (behind hide)
  }
  private line43():string{ const b:string[]=[];
    if(this.breakfastMakerT>0)b.push(`🥞早餐机${Math.ceil(this.breakfastMakerT)}秒`);
    if(this.impactWrenchT>0)b.push(`🔧电动扳手${Math.ceil(this.impactWrenchT)}秒`);
    if(this.bindingMachineT>0)b.push(`📚电动装订机${Math.ceil(this.bindingMachineT)}秒`);
    if(this.flourMillT>0)b.push(`🌾手摇磨面机${Math.ceil(this.flourMillT)}秒`);
    if(this.tillerT>0)b.push(`🚜电动松土机${Math.ceil(this.tillerT)}秒`);
    if(this.ultrasonicCleanerT>0)b.push(`🫧超声波清洗机${Math.ceil(this.ultrasonicCleanerT)}秒`);
    if(this.shoeHideT>0)b.push(`👟鞋柜躲藏${Math.ceil(this.shoeHideT)}秒`);
    if(this.ketchup)b.push(`🍅番茄酱${this.ketchup}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near43Spot(){ return this.near17(21.0,6.2,1.6)||this.near17(19.0,1.2,1.6)||this.near17(40.0,10.5,1.6)||this.near17(133.0,22.5,1.6)||this.near17(14.5,53.5,1.6)||this.near17(130.0,58.5,1.6)||this.near17(24.5,13.5,1.6); }
  private prompt43():string|null{
    for(const p of this.pickups43) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(21.0,6.2,1.6)) return this.breakfastMakerT>0?"早餐机滋滋响着——她会来厨房查":this.breakfastMakerCd>0?`早餐机冷却 ${Math.ceil(this.breakfastMakerCd)} 秒`:"开厨房早餐机——滋滋声把她引来厨房";
    if(this.near17(19.0,1.2,1.6)) return this.impactWrenchT>0?"电动扳手滋滋响着——她会来工坊查":this.impactWrenchCd>0?`电动扳手冷却 ${Math.ceil(this.impactWrenchCd)} 秒`:"开工坊电动扳手——滋滋声把她引来工坊";
    if(this.near17(40.0,10.5,1.6)) return this.bindingMachineT>0?"电动装订机哒哒响着——她会来书房查":this.bindingMachineCd>0?`电动装订机冷却 ${Math.ceil(this.bindingMachineCd)} 秒`:"开书房电动装订机——哒哒声把她引来书房";
    if(this.near17(133.0,22.5,1.6)) return this.flourMillT>0?"手摇磨面机咯吱响着——她会来阁楼查":this.flourMillCd>0?`手摇磨面机冷却 ${Math.ceil(this.flourMillCd)} 秒`:"开阁楼手摇磨面机——咯吱声把她引来阁楼";
    if(this.near17(14.5,53.5,1.6)) return this.tillerT>0?"电动松土机嗡嗡响着——她会来后院查":this.tillerCd>0?`电动松土机冷却 ${Math.ceil(this.tillerCd)} 秒`:"开后院电动松土机——嗡嗡声把她引来后院";
    if(this.near17(130.0,58.5,1.6)) return this.ultrasonicCleanerT>0?"超声波清洗机嗡嗡响着——她会来秘密区查":this.ultrasonicCleanerCd>0?`超声波清洗机冷却 ${Math.ceil(this.ultrasonicCleanerCd)} 秒`:"开秘密区超声波清洗机——嗡嗡声把她引来秘密区";
    if(this.near17(24.5,13.5,1.6)) return this.shoeHideT>0?"躲在鞋柜后面——再按互动出来（最多16秒）":"钻到鞋柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near43Spot()&&!this.near43Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&!this.near37Spot()&&this.ketchup>0) return "泼番茄酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy43(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={breakfastMaker:[21.0,6.2,"早餐机滋滋响起来——她会来厨房查，快走","厨房早餐机声"],impactWrench:[19.0,1.2,"电动扳手滋滋响起来——她会来工坊查，快走","工坊电动扳手声"],bindingMachine:[40.0,10.5,"电动装订机哒哒响起来——她会来书房查，快走","书房电动装订机声"],flourMill:[133.0,22.5,"手摇磨面机咯吱响起来——她会来阁楼查，快走","阁楼手摇磨面机声"],tiller:[14.5,53.5,"电动松土机嗡嗡响起来——她会来后院查，快走","后院电动松土机声"],ultrasonicCleaner:[130.0,58.5,"超声波清洗机嗡嗡响起来——她会来秘密区查，快走","秘密区超声波清洗机声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact43():boolean{
    for(const p of this.pickups43){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.ketchup++;
      this.toast(`拿到番茄酱罐（${this.ketchup}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(21.0,6.2,1.6)){ if(this.breakfastMakerT>0){this.toast("早餐机正滋滋响着");return true;} if(this.breakfastMakerCd>0){this.toast(`早餐机冷却 ${Math.ceil(this.breakfastMakerCd)} 秒`);return true;} this.breakfastMakerT=14;this.breakfastMakerPulse=0;return this.startDecoy43("breakfastMaker"); }
    if(this.near17(19.0,1.2,1.6)){ if(this.impactWrenchT>0){this.toast("电动扳手正滋滋响着");return true;} if(this.impactWrenchCd>0){this.toast(`电动扳手冷却 ${Math.ceil(this.impactWrenchCd)} 秒`);return true;} this.impactWrenchT=14;this.impactWrenchPulse=0;return this.startDecoy43("impactWrench"); }
    if(this.near17(40.0,10.5,1.6)){ if(this.bindingMachineT>0){this.toast("电动装订机正哒哒响着");return true;} if(this.bindingMachineCd>0){this.toast(`电动装订机冷却 ${Math.ceil(this.bindingMachineCd)} 秒`);return true;} this.bindingMachineT=14;this.bindingMachinePulse=0;return this.startDecoy43("bindingMachine"); }
    if(this.near17(133.0,22.5,1.6)){ if(this.flourMillT>0){this.toast("手摇磨面机正咯吱响着");return true;} if(this.flourMillCd>0){this.toast(`手摇磨面机冷却 ${Math.ceil(this.flourMillCd)} 秒`);return true;} this.flourMillT=16;this.flourMillPulse=0;return this.startDecoy43("flourMill"); }
    if(this.near17(14.5,53.5,1.6)){ if(this.tillerT>0){this.toast("电动松土机正嗡嗡响着");return true;} if(this.tillerCd>0){this.toast(`电动松土机冷却 ${Math.ceil(this.tillerCd)} 秒`);return true;} this.tillerT=16;this.tillerPulse=0;return this.startDecoy43("tiller"); }
    if(this.near17(130.0,58.5,1.6)){ if(this.ultrasonicCleanerT>0){this.toast("超声波清洗机正嗡嗡响着");return true;} if(this.ultrasonicCleanerCd>0){this.toast(`超声波清洗机冷却 ${Math.ceil(this.ultrasonicCleanerCd)} 秒`);return true;} this.ultrasonicCleanerT=14;this.ultrasonicCleanerPulse=0;return this.startDecoy43("ultrasonicCleaner"); }
    if(this.near17(24.5,13.5,1.6)){
      if(this.shoeHideT>0){this.shoeHideT=0;this.toast("从鞋柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻鞋柜后会被拖出来，先断视线");return true;}
      this.shoeHideT=16;this.audio.click();this.toast("钻到鞋柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near43Spot()&&!this.near43Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&!this.near37Spot()&&this.ketchup>0){
      this.ketchup--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xb81f24,roughness:0.2,emissive:0xb81f24,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.ketchupPile)this.scene.remove(this.ketchupPile.mesh);
      this.ketchupPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("番茄酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update43(dt:number){
    this.breakfastMakerCd=Math.max(0,this.breakfastMakerCd-dt); this.impactWrenchCd=Math.max(0,this.impactWrenchCd-dt); this.bindingMachineCd=Math.max(0,this.bindingMachineCd-dt); this.flourMillCd=Math.max(0,this.flourMillCd-dt); this.tillerCd=Math.max(0,this.tillerCd-dt); this.ultrasonicCleanerCd=Math.max(0,this.ultrasonicCleanerCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.breakfastMakerT,set:(v:number)=>{this.breakfastMakerT=v;},cd:()=>{this.breakfastMakerCd=70;},pulse:()=>this.breakfastMakerPulse,setPulse:(v:number)=>{this.breakfastMakerPulse=v;},x:21.0,z:6.2,ach:"breakfast-maker",off:"她把早餐机关掉了——更生气了，冷却70秒",end:"早餐机停了——冷却70秒",mesh:this.breakfastMakerMesh,baseY:0.65,shake:0.02},
      {get:()=>this.impactWrenchT,set:(v:number)=>{this.impactWrenchT=v;},cd:()=>{this.impactWrenchCd=70;},pulse:()=>this.impactWrenchPulse,setPulse:(v:number)=>{this.impactWrenchPulse=v;},x:19.0,z:1.2,ach:"impact-wrench",off:"她把电动扳手砸坏了——更生气了，冷却70秒",end:"电动扳手停了——冷却70秒",mesh:this.impactWrenchMesh,baseY:0.55,shake:0.02},
      {get:()=>this.bindingMachineT,set:(v:number)=>{this.bindingMachineT=v;},cd:()=>{this.bindingMachineCd=70;},pulse:()=>this.bindingMachinePulse,setPulse:(v:number)=>{this.bindingMachinePulse=v;},x:40.0,z:10.5,ach:"binding-machine",off:"她把电动装订机砸坏了——更生气了，冷却70秒",end:"电动装订机停了——冷却70秒",mesh:this.bindingMachineMesh,baseY:0.6,shake:0.02},
      {get:()=>this.flourMillT,set:(v:number)=>{this.flourMillT=v;},cd:()=>{this.flourMillCd=70;},pulse:()=>this.flourMillPulse,setPulse:(v:number)=>{this.flourMillPulse=v;},x:133.0,z:22.5,ach:"flour-mill",off:"她把手摇磨面机关掉了——更生气了，冷却70秒",end:"手摇磨面机停了——冷却70秒",mesh:this.flourMillMesh,baseY:0.85,shake:0.02},
      {get:()=>this.tillerT,set:(v:number)=>{this.tillerT=v;},cd:()=>{this.tillerCd=75;},pulse:()=>this.tillerPulse,setPulse:(v:number)=>{this.tillerPulse=v;},x:14.5,z:53.5,ach:"tiller",off:"她把电动松土机关掉了——更生气了，冷却75秒",end:"电动松土机停了——冷却75秒",mesh:this.tillerMesh,baseY:0.55,shake:0.02},
      {get:()=>this.ultrasonicCleanerT,set:(v:number)=>{this.ultrasonicCleanerT=v;},cd:()=>{this.ultrasonicCleanerCd=70;},pulse:()=>this.ultrasonicCleanerPulse,setPulse:(v:number)=>{this.ultrasonicCleanerPulse=v;},x:130.0,z:58.5,ach:"ultrasonic-cleaner",off:"她把超声波清洗机关掉了——更生气了，冷却70秒",end:"超声波清洗机停了——冷却70秒",mesh:this.ultrasonicCleanerMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.shoeHideT>0){ this.shoeHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.shoeHideT<=0){this.toast("鞋柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.ketchupPile){ this.ketchupPile.t-=dt;
      if(this.ketchupPile.t<=0){this.scene.remove(this.ketchupPile.mesh);this.ketchupPile=null;this.toast("番茄酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.ketchupPile.pos)<1.6){
        this.scene.remove(this.ketchupPile.mesh);this.ketchupPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("ketchup");
        this.toast("她踩中番茄酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣番茄酱的声音");this.pushHud(true); } }
  }

  private build44(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"mayo",name:"沙拉酱罐",x:58.5,y:0.4,z:1.5,color:0xf2e3b8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"mayo",name:"沙拉酱罐",x:97.5,y:0.4,z:25.5,color:0xe8d49a,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups44.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.hotpotMesh=mk(21.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x8a3a2a,0.15);
    this.electricScrewdriverMesh=mk(15.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x3a6a8a,0.15);
    this.paperCutterMesh=mk(36.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a6a4a,0.15);
    this.thresherMesh=mk(129.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x7a5a2a,0.15);
    this.irrigatorMesh=mk(15.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x4a7a8a,0.15);
    this.waterBathMesh=mk(126.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0x9ab8c8,0.15);
    mk(21.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a4a3a,0.12); // sideboard (behind hide)
  }
  private line44():string{ const b:string[]=[];
    if(this.hotpotT>0)b.push(`🍲电火锅${Math.ceil(this.hotpotT)}秒`);
    if(this.electricScrewdriverT>0)b.push(`🪛电动螺丝刀${Math.ceil(this.electricScrewdriverT)}秒`);
    if(this.paperCutterT>0)b.push(`✂️电动裁纸机${Math.ceil(this.paperCutterT)}秒`);
    if(this.thresherT>0)b.push(`🌾手摇脱粒机${Math.ceil(this.thresherT)}秒`);
    if(this.irrigatorT>0)b.push(`💦电动喷灌机${Math.ceil(this.irrigatorT)}秒`);
    if(this.waterBathT>0)b.push(`🛁恒温水浴锅${Math.ceil(this.waterBathT)}秒`);
    if(this.sideboardHideT>0)b.push(`🗄️餐边柜躲藏${Math.ceil(this.sideboardHideT)}秒`);
    if(this.mayo)b.push(`🥗沙拉酱${this.mayo}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near44Spot(){ return this.near17(23.0,6.2,1.6)||this.near17(17.0,1.2,1.6)||this.near17(38.0,10.5,1.6)||this.near17(131.0,22.5,1.6)||this.near17(16.5,53.5,1.6)||this.near17(128.0,58.5,1.6)||this.near17(22.5,13.5,1.6); }
  private prompt44():string|null{
    for(const p of this.pickups44) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(23.0,6.2,1.6)) return this.hotpotT>0?"电火锅咕嘟响着——她会来厨房查":this.hotpotCd>0?`电火锅冷却 ${Math.ceil(this.hotpotCd)} 秒`:"开厨房电火锅——咕嘟声把她引来厨房";
    if(this.near17(17.0,1.2,1.6)) return this.electricScrewdriverT>0?"电动螺丝刀滋滋响着——她会来工坊查":this.electricScrewdriverCd>0?`电动螺丝刀冷却 ${Math.ceil(this.electricScrewdriverCd)} 秒`:"开工坊电动螺丝刀——滋滋声把她引来工坊";
    if(this.near17(38.0,10.5,1.6)) return this.paperCutterT>0?"电动裁纸机哒哒响着——她会来书房查":this.paperCutterCd>0?`电动裁纸机冷却 ${Math.ceil(this.paperCutterCd)} 秒`:"开书房电动裁纸机——哒哒声把她引来书房";
    if(this.near17(131.0,22.5,1.6)) return this.thresherT>0?"手摇脱粒机咯吱响着——她会来阁楼查":this.thresherCd>0?`手摇脱粒机冷却 ${Math.ceil(this.thresherCd)} 秒`:"摇阁楼手摇脱粒机——咯吱声把她引来阁楼";
    if(this.near17(16.5,53.5,1.6)) return this.irrigatorT>0?"电动喷灌机哗哗响着——她会来后院查":this.irrigatorCd>0?`电动喷灌机冷却 ${Math.ceil(this.irrigatorCd)} 秒`:"开后院电动喷灌机——哗哗声把她引来后院";
    if(this.near17(128.0,58.5,1.6)) return this.waterBathT>0?"恒温水浴锅嗡嗡响着——她会来秘密区查":this.waterBathCd>0?`恒温水浴锅冷却 ${Math.ceil(this.waterBathCd)} 秒`:"开秘密区恒温水浴锅——嗡嗡声把她引来秘密区";
    if(this.near17(22.5,13.5,1.6)) return this.sideboardHideT>0?"躲在餐边柜后面——再按互动出来（最多16秒）":"钻到餐边柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&!this.near37Spot()&&this.mayo>0) return "泼沙拉酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy44(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={hotpot:[23.0,6.2,"电火锅咕嘟响起来——她会来厨房查，快走","厨房电火锅声"],electricScrewdriver:[17.0,1.2,"电动螺丝刀滋滋响起来——她会来工坊查，快走","工坊电动螺丝刀声"],paperCutter:[38.0,10.5,"电动裁纸机哒哒响起来——她会来书房查，快走","书房电动裁纸机声"],thresher:[131.0,22.5,"手摇脱粒机咯吱响起来——她会来阁楼查，快走","阁楼手摇脱粒机声"],irrigator:[16.5,53.5,"电动喷灌机哗哗响起来——她会来后院查，快走","后院电动喷灌机声"],waterBath:[128.0,58.5,"恒温水浴锅嗡嗡响起来——她会来秘密区查，快走","秘密区恒温水浴锅声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact44():boolean{
    for(const p of this.pickups44){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.mayo++;
      this.toast(`拿到沙拉酱罐（${this.mayo}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(23.0,6.2,1.6)){ if(this.hotpotT>0){this.toast("电火锅正咕嘟响着");return true;} if(this.hotpotCd>0){this.toast(`电火锅冷却 ${Math.ceil(this.hotpotCd)} 秒`);return true;} this.hotpotT=14;this.hotpotPulse=0;return this.startDecoy44("hotpot"); }
    if(this.near17(17.0,1.2,1.6)){ if(this.electricScrewdriverT>0){this.toast("电动螺丝刀正滋滋响着");return true;} if(this.electricScrewdriverCd>0){this.toast(`电动螺丝刀冷却 ${Math.ceil(this.electricScrewdriverCd)} 秒`);return true;} this.electricScrewdriverT=14;this.electricScrewdriverPulse=0;return this.startDecoy44("electricScrewdriver"); }
    if(this.near17(38.0,10.5,1.6)){ if(this.paperCutterT>0){this.toast("电动裁纸机正哒哒响着");return true;} if(this.paperCutterCd>0){this.toast(`电动裁纸机冷却 ${Math.ceil(this.paperCutterCd)} 秒`);return true;} this.paperCutterT=14;this.paperCutterPulse=0;return this.startDecoy44("paperCutter"); }
    if(this.near17(131.0,22.5,1.6)){ if(this.thresherT>0){this.toast("手摇脱粒机正咯吱响着");return true;} if(this.thresherCd>0){this.toast(`手摇脱粒机冷却 ${Math.ceil(this.thresherCd)} 秒`);return true;} this.thresherT=16;this.thresherPulse=0;return this.startDecoy44("thresher"); }
    if(this.near17(16.5,53.5,1.6)){ if(this.irrigatorT>0){this.toast("电动喷灌机正哗哗响着");return true;} if(this.irrigatorCd>0){this.toast(`电动喷灌机冷却 ${Math.ceil(this.irrigatorCd)} 秒`);return true;} this.irrigatorT=16;this.irrigatorPulse=0;return this.startDecoy44("irrigator"); }
    if(this.near17(128.0,58.5,1.6)){ if(this.waterBathT>0){this.toast("恒温水浴锅正嗡嗡响着");return true;} if(this.waterBathCd>0){this.toast(`恒温水浴锅冷却 ${Math.ceil(this.waterBathCd)} 秒`);return true;} this.waterBathT=14;this.waterBathPulse=0;return this.startDecoy44("waterBath"); }
    if(this.near17(22.5,13.5,1.6)){
      if(this.sideboardHideT>0){this.sideboardHideT=0;this.toast("从餐边柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻餐边柜后会被拖出来，先断视线");return true;}
      this.sideboardHideT=16;this.audio.click();this.toast("钻到餐边柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&!this.near37Spot()&&this.mayo>0){
      this.mayo--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf2e3b8,roughness:0.2,emissive:0xf2e3b8,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.mayoPile)this.scene.remove(this.mayoPile.mesh);
      this.mayoPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("沙拉酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update44(dt:number){
    this.hotpotCd=Math.max(0,this.hotpotCd-dt); this.electricScrewdriverCd=Math.max(0,this.electricScrewdriverCd-dt); this.paperCutterCd=Math.max(0,this.paperCutterCd-dt); this.thresherCd=Math.max(0,this.thresherCd-dt); this.irrigatorCd=Math.max(0,this.irrigatorCd-dt); this.waterBathCd=Math.max(0,this.waterBathCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.hotpotT,set:(v:number)=>{this.hotpotT=v;},cd:()=>{this.hotpotCd=70;},pulse:()=>this.hotpotPulse,setPulse:(v:number)=>{this.hotpotPulse=v;},x:23.0,z:6.2,ach:"hot-pot",off:"她把电火锅关掉了——更生气了，冷却70秒",end:"电火锅停了——冷却70秒",mesh:this.hotpotMesh,baseY:0.65,shake:0.02},
      {get:()=>this.electricScrewdriverT,set:(v:number)=>{this.electricScrewdriverT=v;},cd:()=>{this.electricScrewdriverCd=70;},pulse:()=>this.electricScrewdriverPulse,setPulse:(v:number)=>{this.electricScrewdriverPulse=v;},x:17.0,z:1.2,ach:"electric-screwdriver",off:"她把电动螺丝刀砸坏了——更生气了，冷却70秒",end:"电动螺丝刀停了——冷却70秒",mesh:this.electricScrewdriverMesh,baseY:0.55,shake:0.02},
      {get:()=>this.paperCutterT,set:(v:number)=>{this.paperCutterT=v;},cd:()=>{this.paperCutterCd=70;},pulse:()=>this.paperCutterPulse,setPulse:(v:number)=>{this.paperCutterPulse=v;},x:38.0,z:10.5,ach:"paper-cutter",off:"她把电动裁纸机砸坏了——更生气了，冷却70秒",end:"电动裁纸机停了——冷却70秒",mesh:this.paperCutterMesh,baseY:0.6,shake:0.02},
      {get:()=>this.thresherT,set:(v:number)=>{this.thresherT=v;},cd:()=>{this.thresherCd=70;},pulse:()=>this.thresherPulse,setPulse:(v:number)=>{this.thresherPulse=v;},x:131.0,z:22.5,ach:"thresher",off:"她把手摇脱粒机关掉了——更生气了，冷却70秒",end:"手摇脱粒机停了——冷却70秒",mesh:this.thresherMesh,baseY:0.85,shake:0.02},
      {get:()=>this.irrigatorT,set:(v:number)=>{this.irrigatorT=v;},cd:()=>{this.irrigatorCd=75;},pulse:()=>this.irrigatorPulse,setPulse:(v:number)=>{this.irrigatorPulse=v;},x:16.5,z:53.5,ach:"irrigator",off:"她把电动喷灌机关掉了——更生气了，冷却75秒",end:"电动喷灌机停了——冷却75秒",mesh:this.irrigatorMesh,baseY:0.55,shake:0.02},
      {get:()=>this.waterBathT,set:(v:number)=>{this.waterBathT=v;},cd:()=>{this.waterBathCd=70;},pulse:()=>this.waterBathPulse,setPulse:(v:number)=>{this.waterBathPulse=v;},x:128.0,z:58.5,ach:"water-bath",off:"她把恒温水浴锅关掉了——更生气了，冷却70秒",end:"恒温水浴锅停了——冷却70秒",mesh:this.waterBathMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.sideboardHideT>0){ this.sideboardHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.sideboardHideT<=0){this.toast("餐边柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.mayoPile){ this.mayoPile.t-=dt;
      if(this.mayoPile.t<=0){this.scene.remove(this.mayoPile.mesh);this.mayoPile=null;this.toast("沙拉酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.mayoPile.pos)<1.6){
        this.scene.remove(this.mayoPile.mesh);this.mayoPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("mayo");
        this.toast("她踩中沙拉酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣沙拉酱的声音");this.pushHud(true); } }
  }

  private build45(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"butter",name:"黄油罐",x:54.5,y:0.4,z:1.5,color:0xf7d774,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"butter",name:"黄油罐",x:93.5,y:0.4,z:25.5,color:0xecc95c,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups45.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.skilletMesh=mk(11.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x8a3a2a,0.15);
    this.rivetGunMesh=mk(9.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x3a6a8a,0.15);
    this.paperFolderMesh=mk(32.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a6a4a,0.15);
    this.oilPressMesh=mk(127.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x7a5a2a,0.15);
    this.brushCutterMesh=mk(9.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x4a7a8a,0.15);
    this.vacuumOvenMesh=mk(124.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0x9ab8c8,0.15);
    mk(19.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a4a3a,0.12); // dish cabinet (behind hide)
  }
  private line45():string{ const b:string[]=[];
    if(this.skilletT>0)b.push(`🍳电煎锅${Math.ceil(this.skilletT)}秒`);
    if(this.rivetGunT>0)b.push(`🔩电动铆钉枪${Math.ceil(this.rivetGunT)}秒`);
    if(this.paperFolderT>0)b.push(`📄电动折纸机${Math.ceil(this.paperFolderT)}秒`);
    if(this.oilPressT>0)b.push(`🫒手摇榨油机${Math.ceil(this.oilPressT)}秒`);
    if(this.brushCutterT>0)b.push(`🌿电动割灌机${Math.ceil(this.brushCutterT)}秒`);
    if(this.vacuumOvenT>0)b.push(`🧪真空干燥箱${Math.ceil(this.vacuumOvenT)}秒`);
    if(this.dishCabinetHideT>0)b.push(`🍽️碗柜躲藏${Math.ceil(this.dishCabinetHideT)}秒`);
    if(this.butter)b.push(`🧈黄油${this.butter}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near45Spot(){ return this.near17(13.0,6.2,1.6)||this.near17(11.0,1.2,1.6)||this.near17(34.0,10.5,1.6)||this.near17(129.0,22.5,1.6)||this.near17(10.5,53.5,1.6)||this.near17(126.0,58.5,1.6)||this.near17(20.5,13.5,1.6); }
  private prompt45():string|null{
    for(const p of this.pickups45) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(13.0,6.2,1.6)) return this.skilletT>0?"电煎锅滋滋响着——她会来厨房查":this.skilletCd>0?`电煎锅冷却 ${Math.ceil(this.skilletCd)} 秒`:"开厨房电煎锅——滋滋声把她引来厨房";
    if(this.near17(11.0,1.2,1.6)) return this.rivetGunT>0?"电动铆钉枪滋滋响着——她会来工坊查":this.rivetGunCd>0?`电动铆钉枪冷却 ${Math.ceil(this.rivetGunCd)} 秒`:"开工坊电动铆钉枪——滋滋声把她引来工坊";
    if(this.near17(34.0,10.5,1.6)) return this.paperFolderT>0?"电动折纸机哒哒响着——她会来书房查":this.paperFolderCd>0?`电动折纸机冷却 ${Math.ceil(this.paperFolderCd)} 秒`:"开书房电动折纸机——哒哒声把她引来书房";
    if(this.near17(129.0,22.5,1.6)) return this.oilPressT>0?"手摇榨油机咯吱响着——她会来阁楼查":this.oilPressCd>0?`手摇榨油机冷却 ${Math.ceil(this.oilPressCd)} 秒`:"摇阁楼手摇榨油机——咯吱声把她引来阁楼";
    if(this.near17(10.5,53.5,1.6)) return this.brushCutterT>0?"电动割灌机嗡嗡响着——她会来后院查":this.brushCutterCd>0?`电动割灌机冷却 ${Math.ceil(this.brushCutterCd)} 秒`:"开后院电动割灌机——嗡嗡声把她引来后院";
    if(this.near17(126.0,58.5,1.6)) return this.vacuumOvenT>0?"真空干燥箱嗡嗡响着——她会来秘密区查":this.vacuumOvenCd>0?`真空干燥箱冷却 ${Math.ceil(this.vacuumOvenCd)} 秒`:"开秘密区真空干燥箱——嗡嗡声把她引来秘密区";
    if(this.near17(20.5,13.5,1.6)) return this.dishCabinetHideT>0?"躲在碗柜后面——再按互动出来（最多16秒）":"钻到碗柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&this.butter>0) return "泼黄油——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy45(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={skillet:[13.0,6.2,"电煎锅滋滋响起来——她会来厨房查，快走","厨房电煎锅声"],rivetGun:[11.0,1.2,"电动铆钉枪滋滋响起来——她会来工坊查，快走","工坊电动铆钉枪声"],paperFolder:[34.0,10.5,"电动折纸机哒哒响起来——她会来书房查，快走","书房电动折纸机声"],oilPress:[129.0,22.5,"手摇榨油机咯吱响起来——她会来阁楼查，快走","阁楼手摇榨油机声"],brushCutter:[10.5,53.5,"电动割灌机嗡嗡响起来——她会来后院查，快走","后院电动割灌机声"],vacuumOven:[126.0,58.5,"真空干燥箱嗡嗡响起来——她会来秘密区查，快走","秘密区真空干燥箱声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact45():boolean{
    for(const p of this.pickups45){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.butter++;
      this.toast(`拿到黄油罐（${this.butter}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(13.0,6.2,1.6)){ if(this.skilletT>0){this.toast("电煎锅正滋滋响着");return true;} if(this.skilletCd>0){this.toast(`电煎锅冷却 ${Math.ceil(this.skilletCd)} 秒`);return true;} this.skilletT=14;this.skilletPulse=0;return this.startDecoy45("skillet"); }
    if(this.near17(11.0,1.2,1.6)){ if(this.rivetGunT>0){this.toast("电动铆钉枪正滋滋响着");return true;} if(this.rivetGunCd>0){this.toast(`电动铆钉枪冷却 ${Math.ceil(this.rivetGunCd)} 秒`);return true;} this.rivetGunT=14;this.rivetGunPulse=0;return this.startDecoy45("rivetGun"); }
    if(this.near17(34.0,10.5,1.6)){ if(this.paperFolderT>0){this.toast("电动折纸机正哒哒响着");return true;} if(this.paperFolderCd>0){this.toast(`电动折纸机冷却 ${Math.ceil(this.paperFolderCd)} 秒`);return true;} this.paperFolderT=14;this.paperFolderPulse=0;return this.startDecoy45("paperFolder"); }
    if(this.near17(129.0,22.5,1.6)){ if(this.oilPressT>0){this.toast("手摇榨油机正咯吱响着");return true;} if(this.oilPressCd>0){this.toast(`手摇榨油机冷却 ${Math.ceil(this.oilPressCd)} 秒`);return true;} this.oilPressT=16;this.oilPressPulse=0;return this.startDecoy45("oilPress"); }
    if(this.near17(10.5,53.5,1.6)){ if(this.brushCutterT>0){this.toast("电动割灌机正嗡嗡响着");return true;} if(this.brushCutterCd>0){this.toast(`电动割灌机冷却 ${Math.ceil(this.brushCutterCd)} 秒`);return true;} this.brushCutterT=16;this.brushCutterPulse=0;return this.startDecoy45("brushCutter"); }
    if(this.near17(126.0,58.5,1.6)){ if(this.vacuumOvenT>0){this.toast("真空干燥箱正嗡嗡响着");return true;} if(this.vacuumOvenCd>0){this.toast(`真空干燥箱冷却 ${Math.ceil(this.vacuumOvenCd)} 秒`);return true;} this.vacuumOvenT=14;this.vacuumOvenPulse=0;return this.startDecoy45("vacuumOven"); }
    if(this.near17(20.5,13.5,1.6)){
      if(this.dishCabinetHideT>0){this.dishCabinetHideT=0;this.toast("从碗柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻碗柜后会被拖出来，先断视线");return true;}
      this.dishCabinetHideT=16;this.audio.click();this.toast("钻到碗柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&this.butter>0){
      this.butter--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf7d774,roughness:0.2,emissive:0xf7d774,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.butterPile)this.scene.remove(this.butterPile.mesh);
      this.butterPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("黄油泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update45(dt:number){
    this.skilletCd=Math.max(0,this.skilletCd-dt); this.rivetGunCd=Math.max(0,this.rivetGunCd-dt); this.paperFolderCd=Math.max(0,this.paperFolderCd-dt); this.oilPressCd=Math.max(0,this.oilPressCd-dt); this.brushCutterCd=Math.max(0,this.brushCutterCd-dt); this.vacuumOvenCd=Math.max(0,this.vacuumOvenCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.skilletT,set:(v:number)=>{this.skilletT=v;},cd:()=>{this.skilletCd=70;},pulse:()=>this.skilletPulse,setPulse:(v:number)=>{this.skilletPulse=v;},x:13.0,z:6.2,ach:"electric-skillet",off:"她把电煎锅关掉了——更生气了，冷却70秒",end:"电煎锅停了——冷却70秒",mesh:this.skilletMesh,baseY:0.65,shake:0.02},
      {get:()=>this.rivetGunT,set:(v:number)=>{this.rivetGunT=v;},cd:()=>{this.rivetGunCd=70;},pulse:()=>this.rivetGunPulse,setPulse:(v:number)=>{this.rivetGunPulse=v;},x:11.0,z:1.2,ach:"rivet-gun",off:"她把电动铆钉枪砸坏了——更生气了，冷却70秒",end:"电动铆钉枪停了——冷却70秒",mesh:this.rivetGunMesh,baseY:0.55,shake:0.02},
      {get:()=>this.paperFolderT,set:(v:number)=>{this.paperFolderT=v;},cd:()=>{this.paperFolderCd=70;},pulse:()=>this.paperFolderPulse,setPulse:(v:number)=>{this.paperFolderPulse=v;},x:34.0,z:10.5,ach:"paper-folder",off:"她把电动折纸机砸坏了——更生气了，冷却70秒",end:"电动折纸机停了——冷却70秒",mesh:this.paperFolderMesh,baseY:0.6,shake:0.02},
      {get:()=>this.oilPressT,set:(v:number)=>{this.oilPressT=v;},cd:()=>{this.oilPressCd=70;},pulse:()=>this.oilPressPulse,setPulse:(v:number)=>{this.oilPressPulse=v;},x:129.0,z:22.5,ach:"oil-press",off:"她把手摇榨油机关掉了——更生气了，冷却70秒",end:"手摇榨油机停了——冷却70秒",mesh:this.oilPressMesh,baseY:0.85,shake:0.02},
      {get:()=>this.brushCutterT,set:(v:number)=>{this.brushCutterT=v;},cd:()=>{this.brushCutterCd=75;},pulse:()=>this.brushCutterPulse,setPulse:(v:number)=>{this.brushCutterPulse=v;},x:10.5,z:53.5,ach:"brush-cutter",off:"她把电动割灌机关掉了——更生气了，冷却75秒",end:"电动割灌机停了——冷却75秒",mesh:this.brushCutterMesh,baseY:0.55,shake:0.02},
      {get:()=>this.vacuumOvenT,set:(v:number)=>{this.vacuumOvenT=v;},cd:()=>{this.vacuumOvenCd=70;},pulse:()=>this.vacuumOvenPulse,setPulse:(v:number)=>{this.vacuumOvenPulse=v;},x:126.0,z:58.5,ach:"vacuum-oven",off:"她把真空干燥箱关掉了——更生气了，冷却70秒",end:"真空干燥箱停了——冷却70秒",mesh:this.vacuumOvenMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.dishCabinetHideT>0){ this.dishCabinetHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.dishCabinetHideT<=0){this.toast("碗柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.butterPile){ this.butterPile.t-=dt;
      if(this.butterPile.t<=0){this.scene.remove(this.butterPile.mesh);this.butterPile=null;this.toast("黄油凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.butterPile.pos)<1.6){
        this.scene.remove(this.butterPile.mesh);this.butterPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("butter");
        this.toast("她踩中黄油被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣黄油的声音");this.pushHud(true); } }
  }

  private build46(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"cream",name:"奶油罐",x:56.5,y:0.4,z:1.5,color:0xfff3e0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"cream",name:"奶油罐",x:95.5,y:0.4,z:25.5,color:0xf5e6cc,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups46.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.griddlePanMesh=mk(13.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x8a3a2a,0.15);
    this.tappingMachineMesh=mk(7.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x3a6a8a,0.15);
    this.laminatorMesh=mk(34.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a6a4a,0.15);
    this.noodlePressMesh=mk(125.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x7a5a2a,0.15);
    this.rotaryTillerMesh=mk(7.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x4a7a8a,0.15);
    this.incubatorBoxMesh=mk(126.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0x9ab8c8,0.15);
    mk(21.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a4a3a,0.12); // storage cabinet (behind hide)
  }
  private line46():string{ const b:string[]=[];
    if(this.griddlePanT>0)b.push(`🥞电烤盘${Math.ceil(this.griddlePanT)}秒`);
    if(this.tappingMachineT>0)b.push(`⚙️电动攻丝机${Math.ceil(this.tappingMachineT)}秒`);
    if(this.laminatorT>0)b.push(`🖨️电动覆膜机${Math.ceil(this.laminatorT)}秒`);
    if(this.noodlePressT>0)b.push(`🍜手摇压面机${Math.ceil(this.noodlePressT)}秒`);
    if(this.rotaryTillerT>0)b.push(`🚜电动旋耕机${Math.ceil(this.rotaryTillerT)}秒`);
    if(this.incubatorBoxT>0)b.push(`🌡️恒温培养箱${Math.ceil(this.incubatorBoxT)}秒`);
    if(this.storageCabinetHideT>0)b.push(`🗄️储物柜躲藏${Math.ceil(this.storageCabinetHideT)}秒`);
    if(this.cream)b.push(`🍦奶油${this.cream}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near46Spot(){ return this.near17(15.0,6.2,1.6)||this.near17(9.0,1.2,1.6)||this.near17(36.0,10.5,1.6)||this.near17(127.0,22.5,1.6)||this.near17(8.5,53.5,1.6)||this.near17(128.0,58.5,1.6)||this.near17(22.5,13.5,1.6); }
  private prompt46():string|null{
    for(const p of this.pickups46) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(15.0,6.2,1.6)) return this.griddlePanT>0?"电烤盘滋滋响着——她会来厨房查":this.griddlePanCd>0?`电烤盘冷却 ${Math.ceil(this.griddlePanCd)} 秒`:"开厨房电烤盘——滋滋声把她引来厨房";
    if(this.near17(9.0,1.2,1.6)) return this.tappingMachineT>0?"电动攻丝机滋滋响着——她会来工坊查":this.tappingMachineCd>0?`电动攻丝机冷却 ${Math.ceil(this.tappingMachineCd)} 秒`:"开工坊电动攻丝机——滋滋声把她引来工坊";
    if(this.near17(36.0,10.5,1.6)) return this.laminatorT>0?"电动覆膜机哒哒响着——她会来书房查":this.laminatorCd>0?`电动覆膜机冷却 ${Math.ceil(this.laminatorCd)} 秒`:"开书房电动覆膜机——哒哒声把她引来书房";
    if(this.near17(127.0,22.5,1.6)) return this.noodlePressT>0?"手摇压面机咯吱响着——她会来阁楼查":this.noodlePressCd>0?`手摇压面机冷却 ${Math.ceil(this.noodlePressCd)} 秒`:"摇阁楼手摇压面机——咯吱声把她引来阁楼";
    if(this.near17(8.5,53.5,1.6)) return this.rotaryTillerT>0?"电动旋耕机嗡嗡响着——她会来后院查":this.rotaryTillerCd>0?`电动旋耕机冷却 ${Math.ceil(this.rotaryTillerCd)} 秒`:"开后院电动旋耕机——嗡嗡声把她引来后院";
    if(this.near17(128.0,58.5,1.6)) return this.incubatorBoxT>0?"恒温培养箱嗡嗡响着——她会来秘密区查":this.incubatorBoxCd>0?`恒温培养箱冷却 ${Math.ceil(this.incubatorBoxCd)} 秒`:"开秘密区恒温培养箱——嗡嗡声把她引来秘密区";
    if(this.near17(22.5,13.5,1.6)) return this.storageCabinetHideT>0?"躲在储物柜后面——再按互动出来（最多16秒）":"钻到储物柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&this.cream>0) return "泼奶油——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy46(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={griddlePan:[15.0,6.2,"电烤盘滋滋响起来——她会来厨房查，快走","厨房电烤盘声"],tappingMachine:[9.0,1.2,"电动攻丝机滋滋响起来——她会来工坊查，快走","工坊电动攻丝机声"],laminator:[36.0,10.5,"电动覆膜机哒哒响起来——她会来书房查，快走","书房电动覆膜机声"],noodlePress:[127.0,22.5,"手摇压面机咯吱响起来——她会来阁楼查，快走","阁楼手摇压面机声"],rotaryTiller:[8.5,53.5,"电动旋耕机嗡嗡响起来——她会来后院查，快走","后院电动旋耕机声"],incubatorBox:[128.0,58.5,"恒温培养箱嗡嗡响起来——她会来秘密区查，快走","秘密区恒温培养箱声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact46():boolean{
    for(const p of this.pickups46){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.cream++;
      this.toast(`拿到奶油罐（${this.cream}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(15.0,6.2,1.6)){ if(this.griddlePanT>0){this.toast("电烤盘正滋滋响着");return true;} if(this.griddlePanCd>0){this.toast(`电烤盘冷却 ${Math.ceil(this.griddlePanCd)} 秒`);return true;} this.griddlePanT=14;this.griddlePanPulse=0;return this.startDecoy46("griddlePan"); }
    if(this.near17(9.0,1.2,1.6)){ if(this.tappingMachineT>0){this.toast("电动攻丝机正滋滋响着");return true;} if(this.tappingMachineCd>0){this.toast(`电动攻丝机冷却 ${Math.ceil(this.tappingMachineCd)} 秒`);return true;} this.tappingMachineT=14;this.tappingMachinePulse=0;return this.startDecoy46("tappingMachine"); }
    if(this.near17(36.0,10.5,1.6)){ if(this.laminatorT>0){this.toast("电动覆膜机正哒哒响着");return true;} if(this.laminatorCd>0){this.toast(`电动覆膜机冷却 ${Math.ceil(this.laminatorCd)} 秒`);return true;} this.laminatorT=14;this.laminatorPulse=0;return this.startDecoy46("laminator"); }
    if(this.near17(127.0,22.5,1.6)){ if(this.noodlePressT>0){this.toast("手摇压面机正咯吱响着");return true;} if(this.noodlePressCd>0){this.toast(`手摇压面机冷却 ${Math.ceil(this.noodlePressCd)} 秒`);return true;} this.noodlePressT=16;this.noodlePressPulse=0;return this.startDecoy46("noodlePress"); }
    if(this.near17(8.5,53.5,1.6)){ if(this.rotaryTillerT>0){this.toast("电动旋耕机正嗡嗡响着");return true;} if(this.rotaryTillerCd>0){this.toast(`电动旋耕机冷却 ${Math.ceil(this.rotaryTillerCd)} 秒`);return true;} this.rotaryTillerT=16;this.rotaryTillerPulse=0;return this.startDecoy46("rotaryTiller"); }
    if(this.near17(128.0,58.5,1.6)){ if(this.incubatorBoxT>0){this.toast("恒温培养箱正嗡嗡响着");return true;} if(this.incubatorBoxCd>0){this.toast(`恒温培养箱冷却 ${Math.ceil(this.incubatorBoxCd)} 秒`);return true;} this.incubatorBoxT=14;this.incubatorBoxPulse=0;return this.startDecoy46("incubatorBox"); }
    if(this.near17(22.5,13.5,1.6)){
      if(this.storageCabinetHideT>0){this.storageCabinetHideT=0;this.toast("从储物柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻储物柜后会被拖出来，先断视线");return true;}
      this.storageCabinetHideT=16;this.audio.click();this.toast("钻到储物柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&!this.near38Spot()&&this.cream>0){
      this.cream--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xfff3e0,roughness:0.2,emissive:0xfff3e0,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.creamPile)this.scene.remove(this.creamPile.mesh);
      this.creamPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("奶油泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update46(dt:number){
    this.griddlePanCd=Math.max(0,this.griddlePanCd-dt); this.tappingMachineCd=Math.max(0,this.tappingMachineCd-dt); this.laminatorCd=Math.max(0,this.laminatorCd-dt); this.noodlePressCd=Math.max(0,this.noodlePressCd-dt); this.rotaryTillerCd=Math.max(0,this.rotaryTillerCd-dt); this.incubatorBoxCd=Math.max(0,this.incubatorBoxCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.griddlePanT,set:(v:number)=>{this.griddlePanT=v;},cd:()=>{this.griddlePanCd=70;},pulse:()=>this.griddlePanPulse,setPulse:(v:number)=>{this.griddlePanPulse=v;},x:15.0,z:6.2,ach:"electric-griddle",off:"她把电烤盘关掉了——更生气了，冷却70秒",end:"电烤盘停了——冷却70秒",mesh:this.griddlePanMesh,baseY:0.65,shake:0.02},
      {get:()=>this.tappingMachineT,set:(v:number)=>{this.tappingMachineT=v;},cd:()=>{this.tappingMachineCd=70;},pulse:()=>this.tappingMachinePulse,setPulse:(v:number)=>{this.tappingMachinePulse=v;},x:11.0,z:1.2,ach:"tapping-machine",off:"她把电动攻丝机砸坏了——更生气了，冷却70秒",end:"电动攻丝机停了——冷却70秒",mesh:this.tappingMachineMesh,baseY:0.55,shake:0.02},
      {get:()=>this.laminatorT,set:(v:number)=>{this.laminatorT=v;},cd:()=>{this.laminatorCd=70;},pulse:()=>this.laminatorPulse,setPulse:(v:number)=>{this.laminatorPulse=v;},x:34.0,z:10.5,ach:"laminator",off:"她把电动覆膜机砸坏了——更生气了，冷却70秒",end:"电动覆膜机停了——冷却70秒",mesh:this.laminatorMesh,baseY:0.6,shake:0.02},
      {get:()=>this.noodlePressT,set:(v:number)=>{this.noodlePressT=v;},cd:()=>{this.noodlePressCd=70;},pulse:()=>this.noodlePressPulse,setPulse:(v:number)=>{this.noodlePressPulse=v;},x:129.0,z:22.5,ach:"noodle-press",off:"她把手摇压面机关掉了——更生气了，冷却70秒",end:"手摇压面机停了——冷却70秒",mesh:this.noodlePressMesh,baseY:0.85,shake:0.02},
      {get:()=>this.rotaryTillerT,set:(v:number)=>{this.rotaryTillerT=v;},cd:()=>{this.rotaryTillerCd=75;},pulse:()=>this.rotaryTillerPulse,setPulse:(v:number)=>{this.rotaryTillerPulse=v;},x:10.5,z:53.5,ach:"rotary-tiller",off:"她把电动旋耕机关掉了——更生气了，冷却75秒",end:"电动旋耕机停了——冷却75秒",mesh:this.rotaryTillerMesh,baseY:0.55,shake:0.02},
      {get:()=>this.incubatorBoxT,set:(v:number)=>{this.incubatorBoxT=v;},cd:()=>{this.incubatorBoxCd=70;},pulse:()=>this.incubatorBoxPulse,setPulse:(v:number)=>{this.incubatorBoxPulse=v;},x:126.0,z:58.5,ach:"incubator-box",off:"她把恒温培养箱关掉了——更生气了，冷却70秒",end:"恒温培养箱停了——冷却70秒",mesh:this.incubatorBoxMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.storageCabinetHideT>0){ this.storageCabinetHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.storageCabinetHideT<=0){this.toast("储物柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.creamPile){ this.creamPile.t-=dt;
      if(this.creamPile.t<=0){this.scene.remove(this.creamPile.mesh);this.creamPile=null;this.toast("奶油凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.creamPile.pos)<1.6){
        this.scene.remove(this.creamPile.mesh);this.creamPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("cream");
        this.toast("她踩中奶油被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣奶油的声音");this.pushHud(true); } }
  }

  private build47(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"mapleSyrup",name:"枫糖浆罐",x:58.5,y:0.4,z:1.5,color:0xb85c1e,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"mapleSyrup",name:"枫糖浆罐",x:97.5,y:0.4,z:25.5,color:0x9a4a16,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups47.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.lunchBoxMesh=mk(15.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x8a5a2a,0.15);
    this.heatGunMesh=mk(11.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0xa83a2a,0.15);
    this.slideProjectorMesh=mk(36.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x4a4a6a,0.15);
    this.spinningWheelMesh=mk(123.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x6a4a2a,0.15);
    this.yardPumpMesh=mk(5.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x3a6a5a,0.15);
    this.rockingIncubatorMesh=mk(128.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xc8a8b8,0.15);
    mk(23.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x6a4a3a,0.12); // chest of drawers (behind hide)
  }
  private line47():string{ const b:string[]=[];
    if(this.lunchBoxT>0)b.push(`🍱电热饭盒${Math.ceil(this.lunchBoxT)}秒`);
    if(this.heatGunT>0)b.push(`🔥电动热风枪${Math.ceil(this.heatGunT)}秒`);
    if(this.slideProjectorT>0)b.push(`🎞️老式幻灯机${Math.ceil(this.slideProjectorT)}秒`);
    if(this.spinningWheelT>0)b.push(`🧶手摇纺车${Math.ceil(this.spinningWheelT)}秒`);
    if(this.yardPumpT>0)b.push(`💧老式抽水机${Math.ceil(this.yardPumpT)}秒`);
    if(this.rockingIncubatorT>0)b.push(`🛏️恒温摇床${Math.ceil(this.rockingIncubatorT)}秒`);
    if(this.chestHideT>0)b.push(`🗄️斗柜躲藏${Math.ceil(this.chestHideT)}秒`);
    if(this.mapleSyrup)b.push(`🍁枫糖浆${this.mapleSyrup}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near47Spot(){ return this.near17(17.0,6.2,1.6)||this.near17(13.0,1.2,1.6)||this.near17(38.0,10.5,1.6)||this.near17(125.0,22.5,1.6)||this.near17(6.5,53.5,1.6)||this.near17(130.0,58.5,1.6)||this.near17(24.5,13.5,1.6); }
  private prompt47():string|null{
    for(const p of this.pickups47) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(17.0,6.2,1.6)) return this.lunchBoxT>0?"电热饭盒滋滋响着——她会来厨房查":this.lunchBoxCd>0?`电热饭盒冷却 ${Math.ceil(this.lunchBoxCd)} 秒`:"开厨房电热饭盒——滋滋声把她引来厨房";
    if(this.near17(13.0,1.2,1.6)) return this.heatGunT>0?"电动热风枪滋滋响着——她会来工坊查":this.heatGunCd>0?`电动热风枪冷却 ${Math.ceil(this.heatGunCd)} 秒`:"开工坊电动热风枪——滋滋声把她引来工坊";
    if(this.near17(38.0,10.5,1.6)) return this.slideProjectorT>0?"老式幻灯机嗡嗡响着——她会来书房查":this.slideProjectorCd>0?`老式幻灯机冷却 ${Math.ceil(this.slideProjectorCd)} 秒`:"开书房老式幻灯机——嗡嗡声把她引来书房";
    if(this.near17(125.0,22.5,1.6)) return this.spinningWheelT>0?"手摇纺车咯吱响着——她会来阁楼查":this.spinningWheelCd>0?`手摇纺车冷却 ${Math.ceil(this.spinningWheelCd)} 秒`:"摇阁楼手摇纺车——咯吱声把她引来阁楼";
    if(this.near17(6.5,53.5,1.6)) return this.yardPumpT>0?"老式抽水机哗哗响着——她会来后院查":this.yardPumpCd>0?`老式抽水机冷却 ${Math.ceil(this.yardPumpCd)} 秒`:"开后院老式抽水机——哗哗声把她引来后院";
    if(this.near17(130.0,58.5,1.6)) return this.rockingIncubatorT>0?"恒温摇床嗡嗡响着——她会来秘密区查":this.rockingIncubatorCd>0?`恒温摇床冷却 ${Math.ceil(this.rockingIncubatorCd)} 秒`:"开秘密区恒温摇床——嗡嗡声把她引来秘密区";
    if(this.near17(24.5,13.5,1.6)) return this.chestHideT>0?"躲在斗柜后面——再按互动出来（最多16秒）":"钻到斗柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&this.mapleSyrup>0) return "泼枫糖浆——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy47(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={lunchBox:[17.0,6.2,"电热饭盒滋滋响起来——她会来厨房查，快走","厨房电热饭盒声"],heatGun:[13.0,1.2,"电动热风枪滋滋响起来——她会来工坊查，快走","工坊电动热风枪声"],slideProjector:[38.0,10.5,"老式幻灯机嗡嗡响起来——她会来书房查，快走","书房老式幻灯机声"],spinningWheel:[125.0,22.5,"手摇纺车咯吱响起来——她会来阁楼查，快走","阁楼手摇纺车声"],yardPump:[6.5,53.5,"老式抽水机哗哗响起来——她会来后院查，快走","后院老式抽水机声"],rockingIncubator:[130.0,58.5,"恒温摇床嗡嗡响起来——她会来秘密区查，快走","秘密区恒温摇床声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact47():boolean{
    for(const p of this.pickups47){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.mapleSyrup++;
      this.toast(`拿到枫糖浆罐（${this.mapleSyrup}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(17.0,6.2,1.6)){ if(this.lunchBoxT>0){this.toast("电热饭盒正滋滋响着");return true;} if(this.lunchBoxCd>0){this.toast(`电热饭盒冷却 ${Math.ceil(this.lunchBoxCd)} 秒`);return true;} this.lunchBoxT=14;this.lunchBoxPulse=0;return this.startDecoy47("lunchBox"); }
    if(this.near17(13.0,1.2,1.6)){ if(this.heatGunT>0){this.toast("电动热风枪正滋滋响着");return true;} if(this.heatGunCd>0){this.toast(`电动热风枪冷却 ${Math.ceil(this.heatGunCd)} 秒`);return true;} this.heatGunT=14;this.heatGunPulse=0;return this.startDecoy47("heatGun"); }
    if(this.near17(38.0,10.5,1.6)){ if(this.slideProjectorT>0){this.toast("老式幻灯机正嗡嗡响着");return true;} if(this.slideProjectorCd>0){this.toast(`老式幻灯机冷却 ${Math.ceil(this.slideProjectorCd)} 秒`);return true;} this.slideProjectorT=14;this.slideProjectorPulse=0;return this.startDecoy47("slideProjector"); }
    if(this.near17(125.0,22.5,1.6)){ if(this.spinningWheelT>0){this.toast("手摇纺车正咯吱响着");return true;} if(this.spinningWheelCd>0){this.toast(`手摇纺车冷却 ${Math.ceil(this.spinningWheelCd)} 秒`);return true;} this.spinningWheelT=16;this.spinningWheelPulse=0;return this.startDecoy47("spinningWheel"); }
    if(this.near17(6.5,53.5,1.6)){ if(this.yardPumpT>0){this.toast("老式抽水机正哗哗响着");return true;} if(this.yardPumpCd>0){this.toast(`老式抽水机冷却 ${Math.ceil(this.yardPumpCd)} 秒`);return true;} this.yardPumpT=16;this.yardPumpPulse=0;return this.startDecoy47("yardPump"); }
    if(this.near17(130.0,58.5,1.6)){ if(this.rockingIncubatorT>0){this.toast("恒温摇床正嗡嗡响着");return true;} if(this.rockingIncubatorCd>0){this.toast(`恒温摇床冷却 ${Math.ceil(this.rockingIncubatorCd)} 秒`);return true;} this.rockingIncubatorT=14;this.rockingIncubatorPulse=0;return this.startDecoy47("rockingIncubator"); }
    if(this.near17(24.5,13.5,1.6)){
      if(this.chestHideT>0){this.chestHideT=0;this.toast("从斗柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻斗柜后会被拖出来，先断视线");return true;}
      this.chestHideT=16;this.audio.click();this.toast("钻到斗柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&!this.near39Spot()&&this.mapleSyrup>0){
      this.mapleSyrup--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xb85c1e,roughness:0.2,emissive:0xb85c1e,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.mapleSyrupPile)this.scene.remove(this.mapleSyrupPile.mesh);
      this.mapleSyrupPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("枫糖浆泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update47(dt:number){
    this.lunchBoxCd=Math.max(0,this.lunchBoxCd-dt); this.heatGunCd=Math.max(0,this.heatGunCd-dt); this.slideProjectorCd=Math.max(0,this.slideProjectorCd-dt); this.spinningWheelCd=Math.max(0,this.spinningWheelCd-dt); this.yardPumpCd=Math.max(0,this.yardPumpCd-dt); this.rockingIncubatorCd=Math.max(0,this.rockingIncubatorCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.lunchBoxT,set:(v:number)=>{this.lunchBoxT=v;},cd:()=>{this.lunchBoxCd=70;},pulse:()=>this.lunchBoxPulse,setPulse:(v:number)=>{this.lunchBoxPulse=v;},x:17.0,z:6.2,ach:"electric-lunchbox",off:"她把电热饭盒关掉了——更生气了，冷却70秒",end:"电热饭盒停了——冷却70秒",mesh:this.lunchBoxMesh,baseY:0.65,shake:0.02},
      {get:()=>this.heatGunT,set:(v:number)=>{this.heatGunT=v;},cd:()=>{this.heatGunCd=70;},pulse:()=>this.heatGunPulse,setPulse:(v:number)=>{this.heatGunPulse=v;},x:15.0,z:1.2,ach:"heat-gun",off:"她把电动热风枪砸坏了——更生气了，冷却70秒",end:"电动热风枪停了——冷却70秒",mesh:this.heatGunMesh,baseY:0.55,shake:0.02},
      {get:()=>this.slideProjectorT,set:(v:number)=>{this.slideProjectorT=v;},cd:()=>{this.slideProjectorCd=70;},pulse:()=>this.slideProjectorPulse,setPulse:(v:number)=>{this.slideProjectorPulse=v;},x:36.0,z:10.5,ach:"slide-projector",off:"她把老式幻灯机砸坏了——更生气了，冷却70秒",end:"老式幻灯机停了——冷却70秒",mesh:this.slideProjectorMesh,baseY:0.6,shake:0.02},
      {get:()=>this.spinningWheelT,set:(v:number)=>{this.spinningWheelT=v;},cd:()=>{this.spinningWheelCd=70;},pulse:()=>this.spinningWheelPulse,setPulse:(v:number)=>{this.spinningWheelPulse=v;},x:127.0,z:22.5,ach:"spinning-wheel",off:"她把手摇纺车关掉了——更生气了，冷却70秒",end:"手摇纺车停了——冷却70秒",mesh:this.spinningWheelMesh,baseY:0.85,shake:0.02},
      {get:()=>this.yardPumpT,set:(v:number)=>{this.yardPumpT=v;},cd:()=>{this.yardPumpCd=75;},pulse:()=>this.yardPumpPulse,setPulse:(v:number)=>{this.yardPumpPulse=v;},x:8.5,z:53.5,ach:"yard-water-pump",off:"她把老式抽水机关掉了——更生气了，冷却75秒",end:"老式抽水机停了——冷却75秒",mesh:this.yardPumpMesh,baseY:0.55,shake:0.02},
      {get:()=>this.rockingIncubatorT,set:(v:number)=>{this.rockingIncubatorT=v;},cd:()=>{this.rockingIncubatorCd=70;},pulse:()=>this.rockingIncubatorPulse,setPulse:(v:number)=>{this.rockingIncubatorPulse=v;},x:128.0,z:58.5,ach:"rocking-incubator",off:"她把恒温摇床关掉了——更生气了，冷却70秒",end:"恒温摇床停了——冷却70秒",mesh:this.rockingIncubatorMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.chestHideT>0){ this.chestHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.chestHideT<=0){this.toast("斗柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.mapleSyrupPile){ this.mapleSyrupPile.t-=dt;
      if(this.mapleSyrupPile.t<=0){this.scene.remove(this.mapleSyrupPile.mesh);this.mapleSyrupPile=null;this.toast("枫糖浆凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.mapleSyrupPile.pos)<1.6){
        this.scene.remove(this.mapleSyrupPile.mesh);this.mapleSyrupPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("maple-syrup");
        this.toast("她踩中枫糖浆被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣枫糖浆的声音");this.pushHud(true); } }
  }

  private build48(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"brownSugar",name:"红糖罐",x:60.5,y:0.4,z:1.5,color:0x8a3a1a,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"brownSugar",name:"红糖罐",x:99.5,y:0.4,z:25.5,color:0x7a2f14,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups48.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.stewPotMesh=mk(17.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x8a5a2a,0.15);
    this.winchMesh=mk(13.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0xa83a2a,0.15);
    this.plotterMesh=mk(38.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x4a4a6a,0.15);
    this.loomMesh=mk(121.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x6a4a2a,0.15);
    this.chipperMesh=mk(3.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x3a6a5a,0.15);
    this.waterTroughMesh=mk(130.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xc8a8b8,0.15);
    mk(25.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x6a4a3a,0.12); // entry cabinet (behind hide)
  }
  private line48():string{ const b:string[]=[];
    if(this.stewPotT>0)b.push(`🍲电煮锅${Math.ceil(this.stewPotT)}秒`);
    if(this.winchT>0)b.push(`🪝电动卷扬机${Math.ceil(this.winchT)}秒`);
    if(this.plotterT>0)b.push(`📐电动绘图仪${Math.ceil(this.plotterT)}秒`);
    if(this.loomT>0)b.push(`🧵手摇织布机${Math.ceil(this.loomT)}秒`);
    if(this.chipperT>0)b.push(`🪵电动碎枝机${Math.ceil(this.chipperT)}秒`);
    if(this.waterTroughT>0)b.push(`🛁恒温水槽${Math.ceil(this.waterTroughT)}秒`);
    if(this.entryCabinetHideT>0)b.push(`🗄️玄关柜躲藏${Math.ceil(this.entryCabinetHideT)}秒`);
    if(this.brownSugar)b.push(`🍬红糖${this.brownSugar}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near48Spot(){ return this.near17(19.0,6.2,1.6)||this.near17(15.0,1.2,1.6)||this.near17(40.0,10.5,1.6)||this.near17(123.0,22.5,1.6)||this.near17(4.5,53.5,1.6)||this.near17(132.0,58.5,1.6)||this.near17(26.5,13.5,1.6); }
  private prompt48():string|null{
    for(const p of this.pickups48) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(19.0,6.2,1.6)) return this.stewPotT>0?"电煮锅咕嘟响着——她会来厨房查":this.stewPotCd>0?`电煮锅冷却 ${Math.ceil(this.stewPotCd)} 秒`:"开厨房电煮锅——滋滋声把她引来厨房";
    if(this.near17(15.0,1.2,1.6)) return this.winchT>0?"电动卷扬机哒哒响着——她会来工坊查":this.winchCd>0?`电动卷扬机冷却 ${Math.ceil(this.winchCd)} 秒`:"开工坊电动卷扬机——滋滋声把她引来工坊";
    if(this.near17(40.0,10.5,1.6)) return this.plotterT>0?"电动绘图仪嗡嗡响着——她会来书房查":this.plotterCd>0?`电动绘图仪冷却 ${Math.ceil(this.plotterCd)} 秒`:"开书房电动绘图仪——嗡嗡声把她引来书房";
    if(this.near17(123.0,22.5,1.6)) return this.loomT>0?"手摇织布机咯吱响着——她会来阁楼查":this.loomCd>0?`手摇织布机冷却 ${Math.ceil(this.loomCd)} 秒`:"摇阁楼手摇织布机——咯吱声把她引来阁楼";
    if(this.near17(4.5,53.5,1.6)) return this.chipperT>0?"电动碎枝机轰鸣响着——她会来后院查":this.chipperCd>0?`电动碎枝机冷却 ${Math.ceil(this.chipperCd)} 秒`:"开后院电动碎枝机——哗哗声把她引来后院";
    if(this.near17(132.0,58.5,1.6)) return this.waterTroughT>0?"恒温水槽嗡嗡响着——她会来秘密区查":this.waterTroughCd>0?`恒温水槽冷却 ${Math.ceil(this.waterTroughCd)} 秒`:"开秘密区恒温水槽——嗡嗡声把她引来秘密区";
    if(this.near17(26.5,13.5,1.6)) return this.entryCabinetHideT>0?"躲在玄关柜后面——再按互动出来（最多16秒）":"钻到玄关柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.brownSugar>0) return "泼红糖——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy48(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={stewPot:[19.0,6.2,"电煮锅咕嘟响起来——她会来厨房查，快走","厨房电煮锅声"],winch:[15.0,1.2,"电动卷扬机哒哒响起来——她会来工坊查，快走","工坊电动卷扬机声"],plotter:[40.0,10.5,"电动绘图仪嗡嗡响起来——她会来书房查，快走","书房电动绘图仪声"],loom:[123.0,22.5,"手摇织布机咯吱响起来——她会来阁楼查，快走","阁楼手摇织布机声"],chipper:[4.5,53.5,"电动碎枝机轰鸣响起来——她会来后院查，快走","后院电动碎枝机声"],waterTrough:[132.0,58.5,"恒温水槽嗡嗡响起来——她会来秘密区查，快走","秘密区恒温水槽声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact48():boolean{
    for(const p of this.pickups48){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.brownSugar++;
      this.toast(`拿到红糖罐（${this.brownSugar}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(19.0,6.2,1.6)){ if(this.stewPotT>0){this.toast("电煮锅正滋滋响着");return true;} if(this.stewPotCd>0){this.toast(`电煮锅冷却 ${Math.ceil(this.stewPotCd)} 秒`);return true;} this.stewPotT=14;this.stewPotPulse=0;return this.startDecoy48("stewPot"); }
    if(this.near17(15.0,1.2,1.6)){ if(this.winchT>0){this.toast("电动卷扬机正滋滋响着");return true;} if(this.winchCd>0){this.toast(`电动卷扬机冷却 ${Math.ceil(this.winchCd)} 秒`);return true;} this.winchT=14;this.winchPulse=0;return this.startDecoy48("winch"); }
    if(this.near17(40.0,10.5,1.6)){ if(this.plotterT>0){this.toast("电动绘图仪正嗡嗡响着");return true;} if(this.plotterCd>0){this.toast(`电动绘图仪冷却 ${Math.ceil(this.plotterCd)} 秒`);return true;} this.plotterT=14;this.plotterPulse=0;return this.startDecoy48("plotter"); }
    if(this.near17(123.0,22.5,1.6)){ if(this.loomT>0){this.toast("手摇织布机正咯吱响着");return true;} if(this.loomCd>0){this.toast(`手摇织布机冷却 ${Math.ceil(this.loomCd)} 秒`);return true;} this.loomT=16;this.loomPulse=0;return this.startDecoy48("loom"); }
    if(this.near17(4.5,53.5,1.6)){ if(this.chipperT>0){this.toast("电动碎枝机正哗哗响着");return true;} if(this.chipperCd>0){this.toast(`电动碎枝机冷却 ${Math.ceil(this.chipperCd)} 秒`);return true;} this.chipperT=16;this.chipperPulse=0;return this.startDecoy48("chipper"); }
    if(this.near17(132.0,58.5,1.6)){ if(this.waterTroughT>0){this.toast("恒温水槽正嗡嗡响着");return true;} if(this.waterTroughCd>0){this.toast(`恒温水槽冷却 ${Math.ceil(this.waterTroughCd)} 秒`);return true;} this.waterTroughT=14;this.waterTroughPulse=0;return this.startDecoy48("waterTrough"); }
    if(this.near17(26.5,13.5,1.6)){
      if(this.entryCabinetHideT>0){this.entryCabinetHideT=0;this.toast("从玄关柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻玄关柜后会被拖出来，先断视线");return true;}
      this.entryCabinetHideT=16;this.audio.click();this.toast("钻到玄关柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.brownSugar>0){
      this.brownSugar--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0x8a3a1a,roughness:0.2,emissive:0x8a3a1a,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.brownSugarPile)this.scene.remove(this.brownSugarPile.mesh);
      this.brownSugarPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("红糖泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update48(dt:number){
    this.stewPotCd=Math.max(0,this.stewPotCd-dt); this.winchCd=Math.max(0,this.winchCd-dt); this.plotterCd=Math.max(0,this.plotterCd-dt); this.loomCd=Math.max(0,this.loomCd-dt); this.chipperCd=Math.max(0,this.chipperCd-dt); this.waterTroughCd=Math.max(0,this.waterTroughCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.stewPotT,set:(v:number)=>{this.stewPotT=v;},cd:()=>{this.stewPotCd=70;},pulse:()=>this.stewPotPulse,setPulse:(v:number)=>{this.stewPotPulse=v;},x:17.0,z:6.2,ach:"electric-stew-pot",off:"她把电煮锅关掉了——更生气了，冷却70秒",end:"电煮锅停了——冷却70秒",mesh:this.stewPotMesh,baseY:0.65,shake:0.02},
      {get:()=>this.winchT,set:(v:number)=>{this.winchT=v;},cd:()=>{this.winchCd=70;},pulse:()=>this.winchPulse,setPulse:(v:number)=>{this.winchPulse=v;},x:15.0,z:1.2,ach:"workshop-winch",off:"她把电动卷扬机砸坏了——更生气了，冷却70秒",end:"电动卷扬机停了——冷却70秒",mesh:this.winchMesh,baseY:0.55,shake:0.02},
      {get:()=>this.plotterT,set:(v:number)=>{this.plotterT=v;},cd:()=>{this.plotterCd=70;},pulse:()=>this.plotterPulse,setPulse:(v:number)=>{this.plotterPulse=v;},x:40.0,z:10.5,ach:"plotter",off:"她把电动绘图仪砸坏了——更生气了，冷却70秒",end:"电动绘图仪停了——冷却70秒",mesh:this.plotterMesh,baseY:0.6,shake:0.02},
      {get:()=>this.loomT,set:(v:number)=>{this.loomT=v;},cd:()=>{this.loomCd=70;},pulse:()=>this.loomPulse,setPulse:(v:number)=>{this.loomPulse=v;},x:123.0,z:22.5,ach:"loom",off:"她把手摇织布机关掉了——更生气了，冷却70秒",end:"手摇织布机停了——冷却70秒",mesh:this.loomMesh,baseY:0.85,shake:0.02},
      {get:()=>this.chipperT,set:(v:number)=>{this.chipperT=v;},cd:()=>{this.chipperCd=75;},pulse:()=>this.chipperPulse,setPulse:(v:number)=>{this.chipperPulse=v;},x:4.5,z:53.5,ach:"chipper",off:"她把电动碎枝机关掉了——更生气了，冷却75秒",end:"电动碎枝机停了——冷却75秒",mesh:this.chipperMesh,baseY:0.55,shake:0.02},
      {get:()=>this.waterTroughT,set:(v:number)=>{this.waterTroughT=v;},cd:()=>{this.waterTroughCd=70;},pulse:()=>this.waterTroughPulse,setPulse:(v:number)=>{this.waterTroughPulse=v;},x:132.0,z:58.5,ach:"water-trough",off:"她把恒温水槽关掉了——更生气了，冷却70秒",end:"恒温水槽停了——冷却70秒",mesh:this.waterTroughMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.entryCabinetHideT>0){ this.entryCabinetHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.entryCabinetHideT<=0){this.toast("玄关柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.brownSugarPile){ this.brownSugarPile.t-=dt;
      if(this.brownSugarPile.t<=0){this.scene.remove(this.brownSugarPile.mesh);this.brownSugarPile=null;this.toast("红糖凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.brownSugarPile.pos)<1.6){
        this.scene.remove(this.brownSugarPile.mesh);this.brownSugarPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("brown-sugar");
        this.toast("她踩中红糖被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣红糖的声音");this.pushHud(true); } }
  }

  private build49(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"whiteSugar",name:"白糖罐",x:62.5,y:0.4,z:1.5,color:0xf2ead8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"whiteSugar",name:"白糖罐",x:101.5,y:0.4,z:25.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups49.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.braisePotMesh=mk(19.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x6a7a8a,0.15);
    this.pipeBenderMesh=mk(15.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a2a,0.15);
    this.creasingMesh=mk(40.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a5a7a,0.15);
    this.silkReelerMesh=mk(119.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x8a7a5a,0.15);
    this.trencherMesh=mk(1.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a5a2a,0.15);
    this.thermoShakerMesh=mk(132.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xa8c8d8,0.15);
    mk(27.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a3a2a,0.12); // curio shelf (behind hide)
  }
  private line49():string{ const b:string[]=[];
    if(this.braisePotT>0)b.push(`🍲电焖锅${Math.ceil(this.braisePotT)}秒`);
    if(this.pipeBenderT>0)b.push(`🔩电动弯管机${Math.ceil(this.pipeBenderT)}秒`);
    if(this.creasingT>0)b.push(`📄电动压痕机${Math.ceil(this.creasingT)}秒`);
    if(this.silkReelerT>0)b.push(`🧵手摇缫丝机${Math.ceil(this.silkReelerT)}秒`);
    if(this.trencherT>0)b.push(`⛏️电动开沟机${Math.ceil(this.trencherT)}秒`);
    if(this.thermoShakerT>0)b.push(`🧪恒温振荡器${Math.ceil(this.thermoShakerT)}秒`);
    if(this.curioShelfHideT>0)b.push(`🗄️博古架躲藏${Math.ceil(this.curioShelfHideT)}秒`);
    if(this.whiteSugar)b.push(`🍬白糖${this.whiteSugar}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near49Spot(){ return this.near17(21.0,6.2,1.6)||this.near17(17.0,1.2,1.6)||this.near17(42.0,10.5,1.6)||this.near17(121.0,22.5,1.6)||this.near17(2.5,53.5,1.6)||this.near17(134.0,58.5,1.6)||this.near17(28.5,13.5,1.6); }
  private prompt49():string|null{
    for(const p of this.pickups49) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(21.0,6.2,1.6)) return this.braisePotT>0?"电焖锅咕嘟响着——她会来厨房查":this.braisePotCd>0?`电焖锅冷却 ${Math.ceil(this.braisePotCd)} 秒`:"开厨房电焖锅——咕嘟声把她引来厨房";
    if(this.near17(17.0,1.2,1.6)) return this.pipeBenderT>0?"电动弯管机滋滋响着——她会来工坊查":this.pipeBenderCd>0?`电动弯管机冷却 ${Math.ceil(this.pipeBenderCd)} 秒`:"开工坊电动弯管机——滋滋声把她引来工坊";
    if(this.near17(42.0,10.5,1.6)) return this.creasingT>0?"电动压痕机哒哒响着——她会来书房查":this.creasingCd>0?`电动压痕机冷却 ${Math.ceil(this.creasingCd)} 秒`:"开书房电动压痕机——哒哒声把她引来书房";
    if(this.near17(121.0,22.5,1.6)) return this.silkReelerT>0?"手摇缫丝机咯吱响着——她会来阁楼查":this.silkReelerCd>0?`手摇缫丝机冷却 ${Math.ceil(this.silkReelerCd)} 秒`:"摇阁楼手摇缫丝机——咯吱声把她引来阁楼";
    if(this.near17(2.5,53.5,1.6)) return this.trencherT>0?"电动开沟机轰鸣响着——她会来后院查":this.trencherCd>0?`电动开沟机冷却 ${Math.ceil(this.trencherCd)} 秒`:"开后院电动开沟机——轰鸣声把她引来后院";
    if(this.near17(134.0,58.5,1.6)) return this.thermoShakerT>0?"恒温振荡器嗡嗡响着——她会来秘密区查":this.thermoShakerCd>0?`恒温振荡器冷却 ${Math.ceil(this.thermoShakerCd)} 秒`:"开秘密区恒温振荡器——嗡嗡声把她引来秘密区";
    if(this.near17(28.5,13.5,1.6)) return this.curioShelfHideT>0?"躲在博古架后面——再按互动出来（最多16秒）":"钻到博古架后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.whiteSugar>0) return "泼白糖——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy49(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={braisePot:[21.0,6.2,"电焖锅咕嘟响起来——她会来厨房查，快走","厨房电焖锅声"],pipeBender:[17.0,1.2,"电动弯管机滋滋响起来——她会来工坊查，快走","工坊电动弯管机声"],creasing:[42.0,10.5,"电动压痕机哒哒响起来——她会来书房查，快走","书房电动压痕机声"],silkReeler:[121.0,22.5,"手摇缫丝机咯吱响起来——她会来阁楼查，快走","阁楼手摇缫丝机声"],trencher:[2.5,53.5,"电动开沟机轰鸣响起来——她会来后院查，快走","后院电动开沟机声"],thermoShaker:[134.0,58.5,"恒温振荡器嗡嗡响起来——她会来秘密区查，快走","秘密区恒温振荡器声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact49():boolean{
    for(const p of this.pickups49){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.whiteSugar++;
      this.toast(`拿到白糖罐（${this.whiteSugar}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(21.0,6.2,1.6)){ if(this.braisePotT>0){this.toast("电焖锅正咕嘟响着");return true;} if(this.braisePotCd>0){this.toast(`电焖锅冷却 ${Math.ceil(this.braisePotCd)} 秒`);return true;} this.braisePotT=14;this.braisePotPulse=0;return this.startDecoy49("braisePot"); }
    if(this.near17(17.0,1.2,1.6)){ if(this.pipeBenderT>0){this.toast("电动弯管机正滋滋响着");return true;} if(this.pipeBenderCd>0){this.toast(`电动弯管机冷却 ${Math.ceil(this.pipeBenderCd)} 秒`);return true;} this.pipeBenderT=14;this.pipeBenderPulse=0;return this.startDecoy49("pipeBender"); }
    if(this.near17(42.0,10.5,1.6)){ if(this.creasingT>0){this.toast("电动压痕机正哒哒响着");return true;} if(this.creasingCd>0){this.toast(`电动压痕机冷却 ${Math.ceil(this.creasingCd)} 秒`);return true;} this.creasingT=14;this.creasingPulse=0;return this.startDecoy49("creasing"); }
    if(this.near17(121.0,22.5,1.6)){ if(this.silkReelerT>0){this.toast("手摇缫丝机正咯吱响着");return true;} if(this.silkReelerCd>0){this.toast(`手摇缫丝机冷却 ${Math.ceil(this.silkReelerCd)} 秒`);return true;} this.silkReelerT=16;this.silkReelerPulse=0;return this.startDecoy49("silkReeler"); }
    if(this.near17(2.5,53.5,1.6)){ if(this.trencherT>0){this.toast("电动开沟机正轰鸣响着");return true;} if(this.trencherCd>0){this.toast(`电动开沟机冷却 ${Math.ceil(this.trencherCd)} 秒`);return true;} this.trencherT=16;this.trencherPulse=0;return this.startDecoy49("trencher"); }
    if(this.near17(134.0,58.5,1.6)){ if(this.thermoShakerT>0){this.toast("恒温振荡器正嗡嗡响着");return true;} if(this.thermoShakerCd>0){this.toast(`恒温振荡器冷却 ${Math.ceil(this.thermoShakerCd)} 秒`);return true;} this.thermoShakerT=14;this.thermoShakerPulse=0;return this.startDecoy49("thermoShaker"); }
    if(this.near17(28.5,13.5,1.6)){
      if(this.curioShelfHideT>0){this.curioShelfHideT=0;this.toast("从博古架后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻博古架后会被拖出来，先断视线");return true;}
      this.curioShelfHideT=16;this.audio.click();this.toast("钻到博古架后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.whiteSugar>0){
      this.whiteSugar--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf2ead8,roughness:0.2,emissive:0xf2ead8,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.whiteSugarPile)this.scene.remove(this.whiteSugarPile.mesh);
      this.whiteSugarPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("白糖泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update49(dt:number){
    this.braisePotCd=Math.max(0,this.braisePotCd-dt); this.pipeBenderCd=Math.max(0,this.pipeBenderCd-dt); this.creasingCd=Math.max(0,this.creasingCd-dt); this.silkReelerCd=Math.max(0,this.silkReelerCd-dt); this.trencherCd=Math.max(0,this.trencherCd-dt); this.thermoShakerCd=Math.max(0,this.thermoShakerCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.braisePotT,set:(v:number)=>{this.braisePotT=v;},cd:()=>{this.braisePotCd=70;},pulse:()=>this.braisePotPulse,setPulse:(v:number)=>{this.braisePotPulse=v;},x:21.0,z:6.2,ach:"electric-braise-pot",off:"她把电焖锅关掉了——更生气了，冷却70秒",end:"电焖锅停了——冷却70秒",mesh:this.braisePotMesh,baseY:0.65,shake:0.02},
      {get:()=>this.pipeBenderT,set:(v:number)=>{this.pipeBenderT=v;},cd:()=>{this.pipeBenderCd=70;},pulse:()=>this.pipeBenderPulse,setPulse:(v:number)=>{this.pipeBenderPulse=v;},x:17.0,z:1.2,ach:"pipe-bender",off:"她把电动弯管机砸坏了——更生气了，冷却70秒",end:"电动弯管机停了——冷却70秒",mesh:this.pipeBenderMesh,baseY:0.55,shake:0.02},
      {get:()=>this.creasingT,set:(v:number)=>{this.creasingT=v;},cd:()=>{this.creasingCd=70;},pulse:()=>this.creasingPulse,setPulse:(v:number)=>{this.creasingPulse=v;},x:42.0,z:10.5,ach:"creasing-machine",off:"她把电动压痕机砸坏了——更生气了，冷却70秒",end:"电动压痕机停了——冷却70秒",mesh:this.creasingMesh,baseY:0.6,shake:0.02},
      {get:()=>this.silkReelerT,set:(v:number)=>{this.silkReelerT=v;},cd:()=>{this.silkReelerCd=70;},pulse:()=>this.silkReelerPulse,setPulse:(v:number)=>{this.silkReelerPulse=v;},x:121.0,z:22.5,ach:"silk-reeler",off:"她把手摇缫丝机关掉了——更生气了，冷却70秒",end:"手摇缫丝机停了——冷却70秒",mesh:this.silkReelerMesh,baseY:0.85,shake:0.02},
      {get:()=>this.trencherT,set:(v:number)=>{this.trencherT=v;},cd:()=>{this.trencherCd=75;},pulse:()=>this.trencherPulse,setPulse:(v:number)=>{this.trencherPulse=v;},x:2.5,z:53.5,ach:"trencher",off:"她把电动开沟机关掉了——更生气了，冷却75秒",end:"电动开沟机停了——冷却75秒",mesh:this.trencherMesh,baseY:0.55,shake:0.02},
      {get:()=>this.thermoShakerT,set:(v:number)=>{this.thermoShakerT=v;},cd:()=>{this.thermoShakerCd=70;},pulse:()=>this.thermoShakerPulse,setPulse:(v:number)=>{this.thermoShakerPulse=v;},x:134.0,z:58.5,ach:"thermo-shaker",off:"她把恒温振荡器关掉了——更生气了，冷却70秒",end:"恒温振荡器停了——冷却70秒",mesh:this.thermoShakerMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.curioShelfHideT>0){ this.curioShelfHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.curioShelfHideT<=0){this.toast("博古架后面躲不住了——快走");this.pushHud(true);} }
    if(this.whiteSugarPile){ this.whiteSugarPile.t-=dt;
      if(this.whiteSugarPile.t<=0){this.scene.remove(this.whiteSugarPile.mesh);this.whiteSugarPile=null;this.toast("白糖凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.whiteSugarPile.pos)<1.6){
        this.scene.remove(this.whiteSugarPile.mesh);this.whiteSugarPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("white-sugar");
        this.toast("她踩中白糖被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣白糖的声音");this.pushHud(true); } }
  }

  private build50(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"rockSugar",name:"冰糖罐",x:64.5,y:0.4,z:1.5,color:0xf2ead8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"rockSugar",name:"冰糖罐",x:103.5,y:0.4,z:25.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups50.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.clayPotMesh=mk(21.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x6a7a8a,0.15);
    this.groovingMesh=mk(17.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a2a,0.15);
    this.bindingMesh=mk(28.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a5a7a,0.15);
    this.cottonGinMesh=mk(117.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x8a7a5a,0.15);
    this.ridgerMesh=mk(19.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a5a2a,0.15);
    this.oilBathMesh=mk(134.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xa8c8d8,0.15);
    mk(29.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a3a2a,0.12); // flower stand (behind hide)
  }
  private line50():string{ const b:string[]=[];
    if(this.clayPotT>0)b.push(`🍲电砂锅${Math.ceil(this.clayPotT)}秒`);
    if(this.groovingT>0)b.push(`🔩电动开槽机${Math.ceil(this.groovingT)}秒`);
    if(this.bindingT>0)b.push(`📄电动胶装机${Math.ceil(this.bindingT)}秒`);
    if(this.cottonGinT>0)b.push(`🧵手摇轧棉机${Math.ceil(this.cottonGinT)}秒`);
    if(this.ridgerT>0)b.push(`⛏️电动培土机${Math.ceil(this.ridgerT)}秒`);
    if(this.oilBathT>0)b.push(`🧪恒温油浴锅${Math.ceil(this.oilBathT)}秒`);
    if(this.flowerStandHideT>0)b.push(`🗄️花架躲藏${Math.ceil(this.flowerStandHideT)}秒`);
    if(this.rockSugar)b.push(`🍬冰糖${this.rockSugar}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near50Spot(){ return this.near17(23.0,6.2,1.6)||this.near17(19.0,1.2,1.6)||this.near17(30.0,10.5,1.6)||this.near17(119.0,22.5,1.6)||this.near17(20.5,53.5,1.6)||this.near17(136.0,58.5,1.6)||this.near17(30.5,13.5,1.6); }
  private prompt50():string|null{
    for(const p of this.pickups50) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(23.0,6.2,1.6)) return this.clayPotT>0?"电砂锅咕嘟响着——她会来厨房查":this.clayPotCd>0?`电砂锅冷却 ${Math.ceil(this.clayPotCd)} 秒`:"开厨房电砂锅——咕嘟声把她引来厨房";
    if(this.near17(19.0,1.2,1.6)) return this.groovingT>0?"电动开槽机滋滋响着——她会来工坊查":this.groovingCd>0?`电动开槽机冷却 ${Math.ceil(this.groovingCd)} 秒`:"开工坊电动开槽机——滋滋声把她引来工坊";
    if(this.near17(30.0,10.5,1.6)) return this.bindingT>0?"电动胶装机哒哒响着——她会来书房查":this.bindingCd>0?`电动胶装机冷却 ${Math.ceil(this.bindingCd)} 秒`:"开书房电动胶装机——哒哒声把她引来书房";
    if(this.near17(119.0,22.5,1.6)) return this.cottonGinT>0?"手摇轧棉机咯吱响着——她会来阁楼查":this.cottonGinCd>0?`手摇轧棉机冷却 ${Math.ceil(this.cottonGinCd)} 秒`:"摇阁楼手摇轧棉机——咯吱声把她引来阁楼";
    if(this.near17(20.5,53.5,1.6)) return this.ridgerT>0?"电动培土机轰鸣响着——她会来后院查":this.ridgerCd>0?`电动培土机冷却 ${Math.ceil(this.ridgerCd)} 秒`:"开后院电动培土机——轰鸣声把她引来后院";
    if(this.near17(136.0,58.5,1.6)) return this.oilBathT>0?"恒温油浴锅嗡嗡响着——她会来秘密区查":this.oilBathCd>0?`恒温油浴锅冷却 ${Math.ceil(this.oilBathCd)} 秒`:"开秘密区恒温油浴锅——嗡嗡声把她引来秘密区";
    if(this.near17(30.5,13.5,1.6)) return this.flowerStandHideT>0?"躲在花架后面——再按互动出来（最多16秒）":"钻到花架后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.rockSugar>0) return "泼冰糖——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy50(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={clayPot:[23.0,6.2,"电砂锅咕嘟响起来——她会来厨房查，快走","厨房电砂锅声"],grooving:[19.0,1.2,"电动开槽机滋滋响起来——她会来工坊查，快走","工坊电动开槽机声"],binding:[30.0,10.5,"电动胶装机哒哒响起来——她会来书房查，快走","书房电动胶装机声"],cottonGin:[119.0,22.5,"手摇轧棉机咯吱响起来——她会来阁楼查，快走","阁楼手摇轧棉机声"],ridger:[20.5,53.5,"电动培土机轰鸣响起来——她会来后院查，快走","后院电动培土机声"],oilBath:[136.0,58.5,"恒温油浴锅嗡嗡响起来——她会来秘密区查，快走","秘密区恒温油浴锅声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact50():boolean{
    for(const p of this.pickups50){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.rockSugar++;
      this.toast(`拿到冰糖罐（${this.rockSugar}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(23.0,6.2,1.6)){ if(this.clayPotT>0){this.toast("电砂锅正咕嘟响着");return true;} if(this.clayPotCd>0){this.toast(`电砂锅冷却 ${Math.ceil(this.clayPotCd)} 秒`);return true;} this.clayPotT=14;this.clayPotPulse=0;return this.startDecoy50("clayPot"); }
    if(this.near17(19.0,1.2,1.6)){ if(this.groovingT>0){this.toast("电动开槽机正滋滋响着");return true;} if(this.groovingCd>0){this.toast(`电动开槽机冷却 ${Math.ceil(this.groovingCd)} 秒`);return true;} this.groovingT=14;this.groovingPulse=0;return this.startDecoy50("grooving"); }
    if(this.near17(30.0,10.5,1.6)){ if(this.bindingT>0){this.toast("电动胶装机正哒哒响着");return true;} if(this.bindingCd>0){this.toast(`电动胶装机冷却 ${Math.ceil(this.bindingCd)} 秒`);return true;} this.bindingT=14;this.bindingPulse=0;return this.startDecoy50("binding"); }
    if(this.near17(119.0,22.5,1.6)){ if(this.cottonGinT>0){this.toast("手摇轧棉机正咯吱响着");return true;} if(this.cottonGinCd>0){this.toast(`手摇轧棉机冷却 ${Math.ceil(this.cottonGinCd)} 秒`);return true;} this.cottonGinT=16;this.cottonGinPulse=0;return this.startDecoy50("cottonGin"); }
    if(this.near17(20.5,53.5,1.6)){ if(this.ridgerT>0){this.toast("电动培土机正轰鸣响着");return true;} if(this.ridgerCd>0){this.toast(`电动培土机冷却 ${Math.ceil(this.ridgerCd)} 秒`);return true;} this.ridgerT=16;this.ridgerPulse=0;return this.startDecoy50("ridger"); }
    if(this.near17(136.0,58.5,1.6)){ if(this.oilBathT>0){this.toast("恒温油浴锅正嗡嗡响着");return true;} if(this.oilBathCd>0){this.toast(`恒温油浴锅冷却 ${Math.ceil(this.oilBathCd)} 秒`);return true;} this.oilBathT=14;this.oilBathPulse=0;return this.startDecoy50("oilBath"); }
    if(this.near17(30.5,13.5,1.6)){
      if(this.flowerStandHideT>0){this.flowerStandHideT=0;this.toast("从花架后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻花架后会被拖出来，先断视线");return true;}
      this.flowerStandHideT=16;this.audio.click();this.toast("钻到花架后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.rockSugar>0){
      this.rockSugar--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf2ead8,roughness:0.2,emissive:0xf2ead8,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.rockSugarPile)this.scene.remove(this.rockSugarPile.mesh);
      this.rockSugarPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("冰糖泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update50(dt:number){
    this.clayPotCd=Math.max(0,this.clayPotCd-dt); this.groovingCd=Math.max(0,this.groovingCd-dt); this.bindingCd=Math.max(0,this.bindingCd-dt); this.cottonGinCd=Math.max(0,this.cottonGinCd-dt); this.ridgerCd=Math.max(0,this.ridgerCd-dt); this.oilBathCd=Math.max(0,this.oilBathCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.clayPotT,set:(v:number)=>{this.clayPotT=v;},cd:()=>{this.clayPotCd=70;},pulse:()=>this.clayPotPulse,setPulse:(v:number)=>{this.clayPotPulse=v;},x:21.0,z:6.2,ach:"electric-clay-pot",off:"她把电砂锅关掉了——更生气了，冷却70秒",end:"电砂锅停了——冷却70秒",mesh:this.clayPotMesh,baseY:0.65,shake:0.02},
      {get:()=>this.groovingT,set:(v:number)=>{this.groovingT=v;},cd:()=>{this.groovingCd=70;},pulse:()=>this.groovingPulse,setPulse:(v:number)=>{this.groovingPulse=v;},x:17.0,z:1.2,ach:"grooving-machine",off:"她把电动开槽机砸坏了——更生气了，冷却70秒",end:"电动开槽机停了——冷却70秒",mesh:this.groovingMesh,baseY:0.55,shake:0.02},
      {get:()=>this.bindingT,set:(v:number)=>{this.bindingT=v;},cd:()=>{this.bindingCd=70;},pulse:()=>this.bindingPulse,setPulse:(v:number)=>{this.bindingPulse=v;},x:42.0,z:10.5,ach:"binding-machine",off:"她把电动胶装机砸坏了——更生气了，冷却70秒",end:"电动胶装机停了——冷却70秒",mesh:this.bindingMesh,baseY:0.6,shake:0.02},
      {get:()=>this.cottonGinT,set:(v:number)=>{this.cottonGinT=v;},cd:()=>{this.cottonGinCd=70;},pulse:()=>this.cottonGinPulse,setPulse:(v:number)=>{this.cottonGinPulse=v;},x:121.0,z:22.5,ach:"cotton-gin",off:"她把手摇轧棉机关掉了——更生气了，冷却70秒",end:"手摇轧棉机停了——冷却70秒",mesh:this.cottonGinMesh,baseY:0.85,shake:0.02},
      {get:()=>this.ridgerT,set:(v:number)=>{this.ridgerT=v;},cd:()=>{this.ridgerCd=75;},pulse:()=>this.ridgerPulse,setPulse:(v:number)=>{this.ridgerPulse=v;},x:2.5,z:53.5,ach:"ridger",off:"她把电动培土机关掉了——更生气了，冷却75秒",end:"电动培土机停了——冷却75秒",mesh:this.ridgerMesh,baseY:0.55,shake:0.02},
      {get:()=>this.oilBathT,set:(v:number)=>{this.oilBathT=v;},cd:()=>{this.oilBathCd=70;},pulse:()=>this.oilBathPulse,setPulse:(v:number)=>{this.oilBathPulse=v;},x:134.0,z:58.5,ach:"oil-bath",off:"她把恒温油浴锅关掉了——更生气了，冷却70秒",end:"恒温油浴锅停了——冷却70秒",mesh:this.oilBathMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.flowerStandHideT>0){ this.flowerStandHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.flowerStandHideT<=0){this.toast("花架后面躲不住了——快走");this.pushHud(true);} }
    if(this.rockSugarPile){ this.rockSugarPile.t-=dt;
      if(this.rockSugarPile.t<=0){this.scene.remove(this.rockSugarPile.mesh);this.rockSugarPile=null;this.toast("冰糖凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.rockSugarPile.pos)<1.6){
        this.scene.remove(this.rockSugarPile.mesh);this.rockSugarPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("rock-sugar");
        this.toast("她踩中冰糖被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣冰糖的声音");this.pushHud(true); } }
  }

  private build51(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"osmanthusHoney",name:"桂花蜜罐",x:66.5,y:0.4,z:1.5,color:0xf2ead8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"osmanthusHoney",name:"桂花蜜罐",x:105.5,y:0.4,z:25.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups51.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.stirFryPotMesh=mk(23.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x6a7a8a,0.15);
    this.chamferMesh=mk(19.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a2a,0.15);
    this.labelPrinterMesh=mk(30.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a5a7a,0.15);
    this.spinDryerMesh=mk(115.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x8a7a5a,0.15);
    this.transplanterMesh=mk(17.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a5a2a,0.15);
    this.sandBathMesh=mk(136.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xa8c8d8,0.15);
    mk(31.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a3a2a,0.12); // dressing table (behind hide)
  }
  private line51():string{ const b:string[]=[];
    if(this.stirFryPotT>0)b.push(`🍳电炒锅${Math.ceil(this.stirFryPotT)}秒`);
    if(this.chamferT>0)b.push(`⚙️电动倒角机${Math.ceil(this.chamferT)}秒`);
    if(this.labelPrinterT>0)b.push(`🏷️电动标签机${Math.ceil(this.labelPrinterT)}秒`);
    if(this.spinDryerT>0)b.push(`🌀手摇脱水机${Math.ceil(this.spinDryerT)}秒`);
    if(this.transplanterT>0)b.push(`🌱电动移苗机${Math.ceil(this.transplanterT)}秒`);
    if(this.sandBathT>0)b.push(`🏖️恒温沙浴锅${Math.ceil(this.sandBathT)}秒`);
    if(this.dressingHideT>0)b.push(`🗄️梳妆台躲藏${Math.ceil(this.dressingHideT)}秒`);
    if(this.osmanthusHoney)b.push(`🍯桂花蜜${this.osmanthusHoney}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near51Spot(){ return this.near17(25.0,6.2,1.6)||this.near17(21.0,1.2,1.6)||this.near17(32.0,10.5,1.6)||this.near17(117.0,22.5,1.6)||this.near17(18.5,53.5,1.6)||this.near17(138.0,58.5,1.6)||this.near17(32.5,13.5,1.6); }
  private prompt51():string|null{
    for(const p of this.pickups51) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(25.0,6.2,1.6)) return this.stirFryPotT>0?"电炒锅滋滋响着——她会来厨房查":this.stirFryPotCd>0?`电炒锅冷却 ${Math.ceil(this.stirFryPotCd)} 秒`:"开厨房电炒锅——滋滋声把她引来厨房";
    if(this.near17(21.0,1.2,1.6)) return this.chamferT>0?"电动倒角机滋滋响着——她会来工坊查":this.chamferCd>0?`电动倒角机冷却 ${Math.ceil(this.chamferCd)} 秒`:"开工坊电动倒角机——滋滋声把她引来工坊";
    if(this.near17(32.0,10.5,1.6)) return this.labelPrinterT>0?"电动标签机哒哒响着——她会来书房查":this.labelPrinterCd>0?`电动标签机冷却 ${Math.ceil(this.labelPrinterCd)} 秒`:"开书房电动标签机——哒哒声把她引来书房";
    if(this.near17(117.0,22.5,1.6)) return this.spinDryerT>0?"手摇脱水机咯吱响着——她会来阁楼查":this.spinDryerCd>0?`手摇脱水机冷却 ${Math.ceil(this.spinDryerCd)} 秒`:"摇阁楼手摇脱水机——咯吱声把她引来阁楼";
    if(this.near17(18.5,53.5,1.6)) return this.transplanterT>0?"电动移苗机轰鸣响着——她会来后院查":this.transplanterCd>0?`电动移苗机冷却 ${Math.ceil(this.transplanterCd)} 秒`:"开后院电动移苗机——轰鸣声把她引来后院";
    if(this.near17(138.0,58.5,1.6)) return this.sandBathT>0?"恒温沙浴锅嗡嗡响着——她会来秘密区查":this.sandBathCd>0?`恒温沙浴锅冷却 ${Math.ceil(this.sandBathCd)} 秒`:"开秘密区恒温沙浴锅——嗡嗡声把她引来秘密区";
    if(this.near17(32.5,13.5,1.6)) return this.dressingHideT>0?"躲在梳妆台后面——再按互动出来（最多16秒）":"钻到梳妆台后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.osmanthusHoney>0) return "泼桂花蜜——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy51(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={stirFryPot:[25.0,6.2,"电炒锅滋滋响起来——她会来厨房查，快走","厨房电炒锅声"],chamfer:[21.0,1.2,"电动倒角机滋滋响起来——她会来工坊查，快走","工坊电动倒角机声"],labelPrinter:[32.0,10.5,"电动标签机哒哒响起来——她会来书房查，快走","书房电动标签机声"],spinDryer:[117.0,22.5,"手摇脱水机咯吱响起来——她会来阁楼查，快走","阁楼手摇脱水机声"],transplanter:[18.5,53.5,"电动移苗机轰鸣响起来——她会来后院查，快走","后院电动移苗机声"],sandBath:[138.0,58.5,"恒温沙浴锅嗡嗡响起来——她会来秘密区查，快走","秘密区恒温沙浴锅声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact51():boolean{
    for(const p of this.pickups51){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.osmanthusHoney++;
      this.toast(`拿到桂花蜜罐（${this.osmanthusHoney}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(25.0,6.2,1.6)){ if(this.stirFryPotT>0){this.toast("电炒锅正滋滋响着");return true;} if(this.stirFryPotCd>0){this.toast(`电炒锅冷却 ${Math.ceil(this.stirFryPotCd)} 秒`);return true;} this.stirFryPotT=14;this.stirFryPotPulse=0;return this.startDecoy51("stirFryPot"); }
    if(this.near17(21.0,1.2,1.6)){ if(this.chamferT>0){this.toast("电动倒角机正滋滋响着");return true;} if(this.chamferCd>0){this.toast(`电动倒角机冷却 ${Math.ceil(this.chamferCd)} 秒`);return true;} this.chamferT=14;this.chamferPulse=0;return this.startDecoy51("chamfer"); }
    if(this.near17(32.0,10.5,1.6)){ if(this.labelPrinterT>0){this.toast("电动标签机正哒哒响着");return true;} if(this.labelPrinterCd>0){this.toast(`电动标签机冷却 ${Math.ceil(this.labelPrinterCd)} 秒`);return true;} this.labelPrinterT=14;this.labelPrinterPulse=0;return this.startDecoy51("labelPrinter"); }
    if(this.near17(117.0,22.5,1.6)){ if(this.spinDryerT>0){this.toast("手摇脱水机正咯吱响着");return true;} if(this.spinDryerCd>0){this.toast(`手摇脱水机冷却 ${Math.ceil(this.spinDryerCd)} 秒`);return true;} this.spinDryerT=16;this.spinDryerPulse=0;return this.startDecoy51("spinDryer"); }
    if(this.near17(18.5,53.5,1.6)){ if(this.transplanterT>0){this.toast("电动移苗机正轰鸣响着");return true;} if(this.transplanterCd>0){this.toast(`电动移苗机冷却 ${Math.ceil(this.transplanterCd)} 秒`);return true;} this.transplanterT=16;this.transplanterPulse=0;return this.startDecoy51("transplanter"); }
    if(this.near17(138.0,58.5,1.6)){ if(this.sandBathT>0){this.toast("恒温沙浴锅正嗡嗡响着");return true;} if(this.sandBathCd>0){this.toast(`恒温沙浴锅冷却 ${Math.ceil(this.sandBathCd)} 秒`);return true;} this.sandBathT=14;this.sandBathPulse=0;return this.startDecoy51("sandBath"); }
    if(this.near17(32.5,13.5,1.6)){
      if(this.dressingHideT>0){this.dressingHideT=0;this.toast("从梳妆台后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻梳妆台后会被拖出来，先断视线");return true;}
      this.dressingHideT=16;this.audio.click();this.toast("钻到梳妆台后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.osmanthusHoney>0){
      this.osmanthusHoney--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf2ead8,roughness:0.2,emissive:0xf2ead8,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.osmanthusHoneyPile)this.scene.remove(this.osmanthusHoneyPile.mesh);
      this.osmanthusHoneyPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("桂花蜜泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update51(dt:number){
    this.stirFryPotCd=Math.max(0,this.stirFryPotCd-dt); this.chamferCd=Math.max(0,this.chamferCd-dt); this.labelPrinterCd=Math.max(0,this.labelPrinterCd-dt); this.spinDryerCd=Math.max(0,this.spinDryerCd-dt); this.transplanterCd=Math.max(0,this.transplanterCd-dt); this.sandBathCd=Math.max(0,this.sandBathCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.stirFryPotT,set:(v:number)=>{this.stirFryPotT=v;},cd:()=>{this.stirFryPotCd=70;},pulse:()=>this.stirFryPotPulse,setPulse:(v:number)=>{this.stirFryPotPulse=v;},x:23.0,z:6.2,ach:"electric-stir-fry-pot",off:"她把电炒锅关掉了——更生气了，冷却70秒",end:"电炒锅停了——冷却70秒",mesh:this.stirFryPotMesh,baseY:0.65,shake:0.02},
      {get:()=>this.chamferT,set:(v:number)=>{this.chamferT=v;},cd:()=>{this.chamferCd=70;},pulse:()=>this.chamferPulse,setPulse:(v:number)=>{this.chamferPulse=v;},x:19.0,z:1.2,ach:"chamfer-machine",off:"她把电动倒角机砸坏了——更生气了，冷却70秒",end:"电动倒角机停了——冷却70秒",mesh:this.chamferMesh,baseY:0.55,shake:0.02},
      {get:()=>this.labelPrinterT,set:(v:number)=>{this.labelPrinterT=v;},cd:()=>{this.labelPrinterCd=70;},pulse:()=>this.labelPrinterPulse,setPulse:(v:number)=>{this.labelPrinterPulse=v;},x:30.0,z:10.5,ach:"label-printer",off:"她把电动标签机砸坏了——更生气了，冷却70秒",end:"电动标签机停了——冷却70秒",mesh:this.labelPrinterMesh,baseY:0.6,shake:0.02},
      {get:()=>this.spinDryerT,set:(v:number)=>{this.spinDryerT=v;},cd:()=>{this.spinDryerCd=70;},pulse:()=>this.spinDryerPulse,setPulse:(v:number)=>{this.spinDryerPulse=v;},x:115.0,z:22.5,ach:"spin-dryer",off:"她把手摇脱水机关掉了——更生气了，冷却70秒",end:"手摇脱水机停了——冷却70秒",mesh:this.spinDryerMesh,baseY:0.85,shake:0.02},
      {get:()=>this.transplanterT,set:(v:number)=>{this.transplanterT=v;},cd:()=>{this.transplanterCd=75;},pulse:()=>this.transplanterPulse,setPulse:(v:number)=>{this.transplanterPulse=v;},x:16.5,z:53.5,ach:"transplanter",off:"她把电动移苗机关掉了——更生气了，冷却75秒",end:"电动移苗机停了——冷却75秒",mesh:this.transplanterMesh,baseY:0.55,shake:0.02},
      {get:()=>this.sandBathT,set:(v:number)=>{this.sandBathT=v;},cd:()=>{this.sandBathCd=70;},pulse:()=>this.sandBathPulse,setPulse:(v:number)=>{this.sandBathPulse=v;},x:136.0,z:58.5,ach:"sand-bath",off:"她把恒温沙浴锅关掉了——更生气了，冷却70秒",end:"恒温沙浴锅停了——冷却70秒",mesh:this.sandBathMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.dressingHideT>0){ this.dressingHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.dressingHideT<=0){this.toast("梳妆台后面躲不住了——快走");this.pushHud(true);} }
    if(this.osmanthusHoneyPile){ this.osmanthusHoneyPile.t-=dt;
      if(this.osmanthusHoneyPile.t<=0){this.scene.remove(this.osmanthusHoneyPile.mesh);this.osmanthusHoneyPile=null;this.toast("桂花蜜凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.osmanthusHoneyPile.pos)<1.6){
        this.scene.remove(this.osmanthusHoneyPile.mesh);this.osmanthusHoneyPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("osmanthus-honey");
        this.toast("她踩中桂花蜜被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣桂花蜜的声音");this.pushHud(true); } }
  }

  private build52(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"loquatPaste",name:"枇杷膏罐",x:64.5,y:0.4,z:1.5,color:0xf2ead8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"loquatPaste",name:"枇杷膏罐",x:103.5,y:0.4,z:25.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups52.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.soupPotMesh=mk(25.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x6a7a8a,0.15);
    this.millingMesh=mk(21.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a2a,0.15);
    this.billCounterMesh=mk(32.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a5a7a,0.15);
    this.handGrinderMesh=mk(113.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x8a7a5a,0.15);
    this.harvesterMesh=mk(15.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a5a2a,0.15);
    this.magneticStirrerMesh=mk(138.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xa8c8d8,0.15);
    mk(33.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a3a2a,0.12); // fireplace (behind hide)
  }
  private line52():string{ const b:string[]=[];
    if(this.soupPotT>0)b.push(`🍲电汤锅${Math.ceil(this.soupPotT)}秒`);
    if(this.millingT>0)b.push(`⚙️电动铣床${Math.ceil(this.millingT)}秒`);
    if(this.billCounterT>0)b.push(`💵电动点钞机${Math.ceil(this.billCounterT)}秒`);
    if(this.handGrinderT>0)b.push(`🥩手摇绞肉机${Math.ceil(this.handGrinderT)}秒`);
    if(this.harvesterT>0)b.push(`🌾电动收割机${Math.ceil(this.harvesterT)}秒`);
    if(this.magneticStirrerT>0)b.push(`🧲恒温磁力搅拌器${Math.ceil(this.magneticStirrerT)}秒`);
    if(this.fireplaceHideT>0)b.push(`🔥壁炉躲藏${Math.ceil(this.fireplaceHideT)}秒`);
    if(this.loquatPaste)b.push(`🫙枇杷膏${this.loquatPaste}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near52Spot(){ return this.near17(27.0,6.2,1.6)||this.near17(23.0,1.2,1.6)||this.near17(34.0,10.5,1.6)||this.near17(115.0,22.5,1.6)||this.near17(16.5,53.5,1.6)||this.near17(140.0,58.5,1.6)||this.near17(34.5,13.5,1.6); }
  private prompt52():string|null{
    for(const p of this.pickups52) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(27.0,6.2,1.6)) return this.soupPotT>0?"电汤锅咕嘟响着——她会来厨房查":this.soupPotCd>0?`电汤锅冷却 ${Math.ceil(this.soupPotCd)} 秒`:"开厨房电汤锅——咕嘟声把她引来厨房";
    if(this.near17(23.0,1.2,1.6)) return this.millingT>0?"电动铣床滋滋响着——她会来工坊查":this.millingCd>0?`电动铣床冷却 ${Math.ceil(this.millingCd)} 秒`:"开工坊电动铣床——滋滋声把她引来工坊";
    if(this.near17(34.0,10.5,1.6)) return this.billCounterT>0?"电动点钞机哒哒响着——她会来书房查":this.billCounterCd>0?`电动点钞机冷却 ${Math.ceil(this.billCounterCd)} 秒`:"开书房电动点钞机——哒哒声把她引来书房";
    if(this.near17(115.0,22.5,1.6)) return this.handGrinderT>0?"手摇绞肉机咯吱响着——她会来阁楼查":this.handGrinderCd>0?`手摇绞肉机冷却 ${Math.ceil(this.handGrinderCd)} 秒`:"摇阁楼手摇绞肉机——咯吱声把她引来阁楼";
    if(this.near17(16.5,53.5,1.6)) return this.harvesterT>0?"电动收割机轰鸣响着——她会来后院查":this.harvesterCd>0?`电动收割机冷却 ${Math.ceil(this.harvesterCd)} 秒`:"开后院电动收割机——轰鸣声把她引来后院";
    if(this.near17(140.0,58.5,1.6)) return this.magneticStirrerT>0?"恒温磁力搅拌器嗡嗡响着——她会来秘密区查":this.magneticStirrerCd>0?`恒温磁力搅拌器冷却 ${Math.ceil(this.magneticStirrerCd)} 秒`:"开秘密区恒温磁力搅拌器——嗡嗡声把她引来秘密区";
    if(this.near17(34.5,13.5,1.6)) return this.fireplaceHideT>0?"躲在壁炉后面——再按互动出来（最多16秒）":"钻到壁炉后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.loquatPaste>0) return "泼枇杷膏——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy52(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={soupPot:[27.0,6.2,"电汤锅咕嘟响起来——她会来厨房查，快走","厨房电汤锅声"],milling:[23.0,1.2,"电动铣床滋滋响起来——她会来工坊查，快走","工坊电动铣床声"],billCounter:[34.0,10.5,"电动点钞机哒哒响起来——她会来书房查，快走","书房电动点钞机声"],handGrinder:[115.0,22.5,"手摇绞肉机咯吱响起来——她会来阁楼查，快走","阁楼手摇绞肉机声"],harvester:[16.5,53.5,"电动收割机轰鸣响起来——她会来后院查，快走","后院电动收割机声"],magneticStirrer:[140.0,58.5,"恒温磁力搅拌器嗡嗡响起来——她会来秘密区查，快走","秘密区恒温磁力搅拌器声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact52():boolean{
    for(const p of this.pickups52){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.loquatPaste++;
      this.toast(`拿到枇杷膏罐（${this.loquatPaste}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(27.0,6.2,1.6)){ if(this.soupPotT>0){this.toast("电汤锅正滋滋响着");return true;} if(this.soupPotCd>0){this.toast(`电汤锅冷却 ${Math.ceil(this.soupPotCd)} 秒`);return true;} this.soupPotT=14;this.soupPotPulse=0;return this.startDecoy52("soupPot"); }
    if(this.near17(23.0,1.2,1.6)){ if(this.millingT>0){this.toast("电动铣床正滋滋响着");return true;} if(this.millingCd>0){this.toast(`电动铣床冷却 ${Math.ceil(this.millingCd)} 秒`);return true;} this.millingT=14;this.millingPulse=0;return this.startDecoy52("milling"); }
    if(this.near17(34.0,10.5,1.6)){ if(this.billCounterT>0){this.toast("电动点钞机正哒哒响着");return true;} if(this.billCounterCd>0){this.toast(`电动点钞机冷却 ${Math.ceil(this.billCounterCd)} 秒`);return true;} this.billCounterT=14;this.billCounterPulse=0;return this.startDecoy52("billCounter"); }
    if(this.near17(115.0,22.5,1.6)){ if(this.handGrinderT>0){this.toast("手摇绞肉机正咯吱响着");return true;} if(this.handGrinderCd>0){this.toast(`手摇绞肉机冷却 ${Math.ceil(this.handGrinderCd)} 秒`);return true;} this.handGrinderT=16;this.handGrinderPulse=0;return this.startDecoy52("handGrinder"); }
    if(this.near17(16.5,53.5,1.6)){ if(this.harvesterT>0){this.toast("电动收割机正轰鸣响着");return true;} if(this.harvesterCd>0){this.toast(`电动收割机冷却 ${Math.ceil(this.harvesterCd)} 秒`);return true;} this.harvesterT=16;this.harvesterPulse=0;return this.startDecoy52("harvester"); }
    if(this.near17(140.0,58.5,1.6)){ if(this.magneticStirrerT>0){this.toast("恒温磁力搅拌器正嗡嗡响着");return true;} if(this.magneticStirrerCd>0){this.toast(`恒温磁力搅拌器冷却 ${Math.ceil(this.magneticStirrerCd)} 秒`);return true;} this.magneticStirrerT=14;this.magneticStirrerPulse=0;return this.startDecoy52("magneticStirrer"); }
    if(this.near17(34.5,13.5,1.6)){
      if(this.fireplaceHideT>0){this.fireplaceHideT=0;this.toast("从壁炉后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻壁炉后会被拖出来，先断视线");return true;}
      this.fireplaceHideT=16;this.audio.click();this.toast("钻到壁炉后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.loquatPaste>0){
      this.loquatPaste--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf2ead8,roughness:0.2,emissive:0xf2ead8,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.loquatPastePile)this.scene.remove(this.loquatPastePile.mesh);
      this.loquatPastePile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("枇杷膏泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update52(dt:number){
    this.soupPotCd=Math.max(0,this.soupPotCd-dt); this.millingCd=Math.max(0,this.millingCd-dt); this.billCounterCd=Math.max(0,this.billCounterCd-dt); this.handGrinderCd=Math.max(0,this.handGrinderCd-dt); this.harvesterCd=Math.max(0,this.harvesterCd-dt); this.magneticStirrerCd=Math.max(0,this.magneticStirrerCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.soupPotT,set:(v:number)=>{this.soupPotT=v;},cd:()=>{this.soupPotCd=70;},pulse:()=>this.soupPotPulse,setPulse:(v:number)=>{this.soupPotPulse=v;},x:25.0,z:6.2,ach:"electric-soup-pot",off:"她把电汤锅关掉了——更生气了，冷却70秒",end:"电汤锅停了——冷却70秒",mesh:this.soupPotMesh,baseY:0.65,shake:0.02},
      {get:()=>this.millingT,set:(v:number)=>{this.millingT=v;},cd:()=>{this.millingCd=70;},pulse:()=>this.millingPulse,setPulse:(v:number)=>{this.millingPulse=v;},x:21.0,z:1.2,ach:"milling-machine",off:"她把电动铣床砸坏了——更生气了，冷却70秒",end:"电动铣床停了——冷却70秒",mesh:this.millingMesh,baseY:0.55,shake:0.02},
      {get:()=>this.billCounterT,set:(v:number)=>{this.billCounterT=v;},cd:()=>{this.billCounterCd=70;},pulse:()=>this.billCounterPulse,setPulse:(v:number)=>{this.billCounterPulse=v;},x:32.0,z:10.5,ach:"bill-counter",off:"她把电动点钞机砸坏了——更生气了，冷却70秒",end:"电动点钞机停了——冷却70秒",mesh:this.billCounterMesh,baseY:0.6,shake:0.02},
      {get:()=>this.handGrinderT,set:(v:number)=>{this.handGrinderT=v;},cd:()=>{this.handGrinderCd=70;},pulse:()=>this.handGrinderPulse,setPulse:(v:number)=>{this.handGrinderPulse=v;},x:113.0,z:22.5,ach:"hand-grinder",off:"她把手摇绞肉机关掉了——更生气了，冷却70秒",end:"手摇绞肉机停了——冷却70秒",mesh:this.handGrinderMesh,baseY:0.85,shake:0.02},
      {get:()=>this.harvesterT,set:(v:number)=>{this.harvesterT=v;},cd:()=>{this.harvesterCd=75;},pulse:()=>this.harvesterPulse,setPulse:(v:number)=>{this.harvesterPulse=v;},x:14.5,z:53.5,ach:"harvester",off:"她把电动收割机关掉了——更生气了，冷却75秒",end:"电动收割机停了——冷却75秒",mesh:this.harvesterMesh,baseY:0.55,shake:0.02},
      {get:()=>this.magneticStirrerT,set:(v:number)=>{this.magneticStirrerT=v;},cd:()=>{this.magneticStirrerCd=70;},pulse:()=>this.magneticStirrerPulse,setPulse:(v:number)=>{this.magneticStirrerPulse=v;},x:138.0,z:58.5,ach:"magnetic-stirrer",off:"她把恒温磁力搅拌器关掉了——更生气了，冷却70秒",end:"恒温磁力搅拌器停了——冷却70秒",mesh:this.magneticStirrerMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.fireplaceHideT>0){ this.fireplaceHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.fireplaceHideT<=0){this.toast("壁炉后面躲不住了——快走");this.pushHud(true);} }
    if(this.loquatPastePile){ this.loquatPastePile.t-=dt;
      if(this.loquatPastePile.t<=0){this.scene.remove(this.loquatPastePile.mesh);this.loquatPastePile=null;this.toast("枇杷膏凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.loquatPastePile.pos)<1.6){
        this.scene.remove(this.loquatPastePile.mesh);this.loquatPastePile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("loquat-paste");
        this.toast("她踩中枇杷膏被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣枇杷膏的声音");this.pushHud(true); } }
  }
  private build53(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"apricotJam",name:"杏子酱罐",x:66.5,y:0.4,z:1.5,color:0xf2ead8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"apricotJam",name:"杏子酱罐",x:105.5,y:0.4,z:25.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups53.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.steamBoxMesh=mk(27.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x6a7a8a,0.15);
    this.sprayGunMesh=mk(23.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a2a,0.15);
    this.glueGunMesh=mk(34.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a5a7a,0.15);
    this.handWaterwheelMesh=mk(111.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x8a7a5a,0.15);
    this.weederMesh=mk(13.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a5a2a,0.15);
    this.sterilizerMesh=mk(140.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xa8c8d8,0.15);
    mk(35.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a3a2a,0.12); // cupboard (behind hide)
  }
  private line53():string{ const b:string[]=[];
    if(this.steamBoxT>0)b.push(`♨️电蒸箱${Math.ceil(this.steamBoxT)}秒`);
    if(this.sprayGunT>0)b.push(`⚙️电动喷枪${Math.ceil(this.sprayGunT)}秒`);
    if(this.glueGunT>0)b.push(`🔫电动热熔胶枪${Math.ceil(this.glueGunT)}秒`);
    if(this.handWaterwheelT>0)b.push(`🎡手摇水车${Math.ceil(this.handWaterwheelT)}秒`);
    if(this.weederT>0)b.push(`🌿电动锄草机${Math.ceil(this.weederT)}秒`);
    if(this.sterilizerT>0)b.push(`🧪恒温灭菌器${Math.ceil(this.sterilizerT)}秒`);
    if(this.cupboardHideT>0)b.push(`🗄️橱柜躲藏${Math.ceil(this.cupboardHideT)}秒`);
    if(this.apricotJam)b.push(`🫙杏子酱${this.apricotJam}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near53Spot(){ return this.near17(29.0,6.2,1.6)||this.near17(25.0,1.2,1.6)||this.near17(36.0,10.5,1.6)||this.near17(113.0,22.5,1.6)||this.near17(14.5,53.5,1.6)||this.near17(142.0,58.5,1.6)||this.near17(36.5,13.5,1.6); }
  private prompt53():string|null{
    for(const p of this.pickups53) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(29.0,6.2,1.6)) return this.steamBoxT>0?"电蒸箱滋滋响着——她会来厨房查":this.steamBoxCd>0?`电蒸箱冷却 ${Math.ceil(this.steamBoxCd)} 秒`:"开厨房电蒸箱——咕嘟声把她引来厨房";
    if(this.near17(25.0,1.2,1.6)) return this.sprayGunT>0?"电动喷枪滋滋响着——她会来工坊查":this.sprayGunCd>0?`电动喷枪冷却 ${Math.ceil(this.sprayGunCd)} 秒`:"开工坊电动喷枪——滋滋声把她引来工坊";
    if(this.near17(36.0,10.5,1.6)) return this.glueGunT>0?"电动热熔胶枪哒哒响着——她会来书房查":this.glueGunCd>0?`电动热熔胶枪冷却 ${Math.ceil(this.glueGunCd)} 秒`:"开书房电动热熔胶枪——哒哒声把她引来书房";
    if(this.near17(113.0,22.5,1.6)) return this.handWaterwheelT>0?"手摇水车咯吱响着——她会来阁楼查":this.handWaterwheelCd>0?`手摇水车冷却 ${Math.ceil(this.handWaterwheelCd)} 秒`:"摇阁楼手摇水车——咯吱声把她引来阁楼";
    if(this.near17(14.5,53.5,1.6)) return this.weederT>0?"电动锄草机轰鸣响着——她会来后院查":this.weederCd>0?`电动锄草机冷却 ${Math.ceil(this.weederCd)} 秒`:"开后院电动锄草机——轰鸣声把她引来后院";
    if(this.near17(142.0,58.5,1.6)) return this.sterilizerT>0?"恒温灭菌器嗡嗡响着——她会来秘密区查":this.sterilizerCd>0?`恒温灭菌器冷却 ${Math.ceil(this.sterilizerCd)} 秒`:"开秘密区恒温灭菌器——嗡嗡声把她引来秘密区";
    if(this.near17(36.5,13.5,1.6)) return this.cupboardHideT>0?"躲在橱柜后面——再按互动出来（最多16秒）":"钻到橱柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.apricotJam>0) return "泼杏子酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy53(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={steamBox:[29.0,6.2,"电蒸箱滋滋响起来——她会来厨房查，快走","厨房电蒸箱声"],sprayGun:[25.0,1.2,"电动喷枪滋滋响起来——她会来工坊查，快走","工坊电动喷枪声"],glueGun:[36.0,10.5,"电动热熔胶枪哒哒响起来——她会来书房查，快走","书房电动热熔胶枪声"],handWaterwheel:[113.0,22.5,"手摇水车咯吱响起来——她会来阁楼查，快走","阁楼手摇水车声"],weeder:[14.5,53.5,"电动锄草机轰鸣响起来——她会来后院查，快走","后院电动锄草机声"],sterilizer:[142.0,58.5,"恒温灭菌器嗡嗡响起来——她会来秘密区查，快走","秘密区恒温灭菌器声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact53():boolean{
    for(const p of this.pickups53){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.apricotJam++;
      this.toast(`拿到杏子酱罐（${this.apricotJam}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(29.0,6.2,1.6)){ if(this.steamBoxT>0){this.toast("电蒸箱正滋滋响着");return true;} if(this.steamBoxCd>0){this.toast(`电蒸箱冷却 ${Math.ceil(this.steamBoxCd)} 秒`);return true;} this.steamBoxT=14;this.steamBoxPulse=0;return this.startDecoy53("steamBox"); }
    if(this.near17(25.0,1.2,1.6)){ if(this.sprayGunT>0){this.toast("电动喷枪正滋滋响着");return true;} if(this.sprayGunCd>0){this.toast(`电动喷枪冷却 ${Math.ceil(this.sprayGunCd)} 秒`);return true;} this.sprayGunT=14;this.sprayGunPulse=0;return this.startDecoy53("sprayGun"); }
    if(this.near17(36.0,10.5,1.6)){ if(this.glueGunT>0){this.toast("电动热熔胶枪正哒哒响着");return true;} if(this.glueGunCd>0){this.toast(`电动热熔胶枪冷却 ${Math.ceil(this.glueGunCd)} 秒`);return true;} this.glueGunT=14;this.glueGunPulse=0;return this.startDecoy53("glueGun"); }
    if(this.near17(113.0,22.5,1.6)){ if(this.handWaterwheelT>0){this.toast("手摇水车正咯吱响着");return true;} if(this.handWaterwheelCd>0){this.toast(`手摇水车冷却 ${Math.ceil(this.handWaterwheelCd)} 秒`);return true;} this.handWaterwheelT=16;this.handWaterwheelPulse=0;return this.startDecoy53("handWaterwheel"); }
    if(this.near17(14.5,53.5,1.6)){ if(this.weederT>0){this.toast("电动锄草机正轰鸣响着");return true;} if(this.weederCd>0){this.toast(`电动锄草机冷却 ${Math.ceil(this.weederCd)} 秒`);return true;} this.weederT=16;this.weederPulse=0;return this.startDecoy53("electric-weeder"); }
    if(this.near17(142.0,58.5,1.6)){ if(this.sterilizerT>0){this.toast("恒温灭菌器正嗡嗡响着");return true;} if(this.sterilizerCd>0){this.toast(`恒温灭菌器冷却 ${Math.ceil(this.sterilizerCd)} 秒`);return true;} this.sterilizerT=14;this.sterilizerPulse=0;return this.startDecoy53("sterilizer"); }
    if(this.near17(36.5,13.5,1.6)){
      if(this.cupboardHideT>0){this.cupboardHideT=0;this.toast("从橱柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻橱柜后会被拖出来，先断视线");return true;}
      this.cupboardHideT=16;this.audio.click();this.toast("钻到橱柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.apricotJam>0){
      this.apricotJam--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf2ead8,roughness:0.2,emissive:0xf2ead8,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.apricotJamPile)this.scene.remove(this.apricotJamPile.mesh);
      this.apricotJamPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("杏子酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update53(dt:number){
    this.steamBoxCd=Math.max(0,this.steamBoxCd-dt); this.sprayGunCd=Math.max(0,this.sprayGunCd-dt); this.glueGunCd=Math.max(0,this.glueGunCd-dt); this.handWaterwheelCd=Math.max(0,this.handWaterwheelCd-dt); this.weederCd=Math.max(0,this.weederCd-dt); this.sterilizerCd=Math.max(0,this.sterilizerCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.steamBoxT,set:(v:number)=>{this.steamBoxT=v;},cd:()=>{this.steamBoxCd=70;},pulse:()=>this.steamBoxPulse,setPulse:(v:number)=>{this.steamBoxPulse=v;},x:27.0,z:6.2,ach:"electric-steam-box",off:"她把电蒸箱关掉了——更生气了，冷却70秒",end:"电蒸箱停了——冷却70秒",mesh:this.steamBoxMesh,baseY:0.65,shake:0.02},
      {get:()=>this.sprayGunT,set:(v:number)=>{this.sprayGunT=v;},cd:()=>{this.sprayGunCd=70;},pulse:()=>this.sprayGunPulse,setPulse:(v:number)=>{this.sprayGunPulse=v;},x:23.0,z:1.2,ach:"spray-gun",off:"她把电动喷枪砸坏了——更生气了，冷却70秒",end:"电动喷枪停了——冷却70秒",mesh:this.sprayGunMesh,baseY:0.55,shake:0.02},
      {get:()=>this.glueGunT,set:(v:number)=>{this.glueGunT=v;},cd:()=>{this.glueGunCd=70;},pulse:()=>this.glueGunPulse,setPulse:(v:number)=>{this.glueGunPulse=v;},x:34.0,z:10.5,ach:"glue-gun",off:"她把电动热熔胶枪砸坏了——更生气了，冷却70秒",end:"电动热熔胶枪停了——冷却70秒",mesh:this.glueGunMesh,baseY:0.6,shake:0.02},
      {get:()=>this.handWaterwheelT,set:(v:number)=>{this.handWaterwheelT=v;},cd:()=>{this.handWaterwheelCd=70;},pulse:()=>this.handWaterwheelPulse,setPulse:(v:number)=>{this.handWaterwheelPulse=v;},x:111.0,z:22.5,ach:"hand-waterwheel",off:"她把手摇水车关掉了——更生气了，冷却70秒",end:"手摇水车停了——冷却70秒",mesh:this.handWaterwheelMesh,baseY:0.85,shake:0.02},
      {get:()=>this.weederT,set:(v:number)=>{this.weederT=v;},cd:()=>{this.weederCd=75;},pulse:()=>this.weederPulse,setPulse:(v:number)=>{this.weederPulse=v;},x:12.5,z:53.5,ach:"electric-weeder",off:"她把电动锄草机关掉了——更生气了，冷却75秒",end:"电动锄草机停了——冷却75秒",mesh:this.weederMesh,baseY:0.55,shake:0.02},
      {get:()=>this.sterilizerT,set:(v:number)=>{this.sterilizerT=v;},cd:()=>{this.sterilizerCd=70;},pulse:()=>this.sterilizerPulse,setPulse:(v:number)=>{this.sterilizerPulse=v;},x:140.0,z:58.5,ach:"sterilizer",off:"她把恒温灭菌器关掉了——更生气了，冷却70秒",end:"恒温灭菌器停了——冷却70秒",mesh:this.sterilizerMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.cupboardHideT>0){ this.cupboardHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.cupboardHideT<=0){this.toast("橱柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.apricotJamPile){ this.apricotJamPile.t-=dt;
      if(this.apricotJamPile.t<=0){this.scene.remove(this.apricotJamPile.mesh);this.apricotJamPile=null;this.toast("杏子酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.apricotJamPile.pos)<1.6){
        this.scene.remove(this.apricotJamPile.mesh);this.apricotJamPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("apricot-jam");
        this.toast("她踩中杏子酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣杏子酱的声音");this.pushHud(true); } }
  }


  private build54(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"peachJam",name:"桃子酱罐",x:68.5,y:0.4,z:1.5,color:0xf2ead8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"peachJam",name:"桃子酱罐",x:107.5,y:0.4,z:25.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups54.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.fryerMesh=mk(29.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x6a7a8a,0.15);
    this.pullRivetGunMesh=mk(25.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a2a,0.15);
    this.duplicatorMesh=mk(36.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a5a7a,0.15);
    this.handBellowsMesh=mk(109.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x8a7a5a,0.15);
    this.balerMesh=mk(11.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a5a2a,0.15);
    this.heatingMantleMesh=mk(142.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xa8c8d8,0.15);
    mk(37.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a3a2a,0.12); // medicine cabinet (behind hide)
  }
  private line54():string{ const b:string[]=[];
    if(this.fryerT>0)b.push(`♨️电炸锅${Math.ceil(this.fryerT)}秒`);
    if(this.pullRivetGunT>0)b.push(`⚙️电动拉铆枪${Math.ceil(this.pullRivetGunT)}秒`);
    if(this.duplicatorT>0)b.push(`🔫电动速印机${Math.ceil(this.duplicatorT)}秒`);
    if(this.handBellowsT>0)b.push(`🎡手摇风箱${Math.ceil(this.handBellowsT)}秒`);
    if(this.balerT>0)b.push(`🌿电动打捆机${Math.ceil(this.balerT)}秒`);
    if(this.heatingMantleT>0)b.push(`🧪恒温电热套${Math.ceil(this.heatingMantleT)}秒`);
    if(this.medicineCabinetHideT>0)b.push(`🗄️药柜躲藏${Math.ceil(this.medicineCabinetHideT)}秒`);
    if(this.peachJam)b.push(`🫙桃子酱${this.peachJam}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near54Spot(){ return this.near17(31.0,6.2,1.6)||this.near17(27.0,1.2,1.6)||this.near17(38.0,10.5,1.6)||this.near17(111.0,22.5,1.6)||this.near17(12.5,53.5,1.6)||this.near17(144.0,58.5,1.6)||this.near17(38.5,13.5,1.6); }
  private prompt54():string|null{
    for(const p of this.pickups54) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(31.0,6.2,1.6)) return this.fryerT>0?"电炸锅滋滋响着——她会来厨房查":this.fryerCd>0?`电炸锅冷却 ${Math.ceil(this.fryerCd)} 秒`:"开厨房电炸锅——咕嘟声把她引来厨房";
    if(this.near17(27.0,1.2,1.6)) return this.pullRivetGunT>0?"电动拉铆枪滋滋响着——她会来工坊查":this.pullRivetGunCd>0?`电动拉铆枪冷却 ${Math.ceil(this.pullRivetGunCd)} 秒`:"开工坊电动拉铆枪——滋滋声把她引来工坊";
    if(this.near17(38.0,10.5,1.6)) return this.duplicatorT>0?"电动速印机哒哒响着——她会来书房查":this.duplicatorCd>0?`电动速印机冷却 ${Math.ceil(this.duplicatorCd)} 秒`:"开书房电动速印机——哒哒声把她引来书房";
    if(this.near17(111.0,22.5,1.6)) return this.handBellowsT>0?"手摇风箱咯吱响着——她会来阁楼查":this.handBellowsCd>0?`手摇风箱冷却 ${Math.ceil(this.handBellowsCd)} 秒`:"摇阁楼手摇风箱——咯吱声把她引来阁楼";
    if(this.near17(12.5,53.5,1.6)) return this.balerT>0?"电动打捆机轰鸣响着——她会来后院查":this.balerCd>0?`电动打捆机冷却 ${Math.ceil(this.balerCd)} 秒`:"开后院电动打捆机——轰鸣声把她引来后院";
    if(this.near17(144.0,58.5,1.6)) return this.heatingMantleT>0?"恒温电热套嗡嗡响着——她会来秘密区查":this.heatingMantleCd>0?`恒温电热套冷却 ${Math.ceil(this.heatingMantleCd)} 秒`:"开秘密区恒温电热套——嗡嗡声把她引来秘密区";
    if(this.near17(38.5,13.5,1.6)) return this.medicineCabinetHideT>0?"躲在药柜后面——再按互动出来（最多16秒）":"钻到药柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near54Spot()&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.peachJam>0) return "泼桃子酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy54(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={fryer:[31.0,6.2,"电炸锅滋滋响起来——她会来厨房查，快走","厨房电炸锅声"],pullRivetGun:[27.0,1.2,"电动拉铆枪滋滋响起来——她会来工坊查，快走","工坊电动拉铆枪声"],duplicator:[38.0,10.5,"电动速印机哒哒响起来——她会来书房查，快走","书房电动速印机声"],handBellows:[111.0,22.5,"手摇风箱咯吱响起来——她会来阁楼查，快走","阁楼手摇风箱声"],baler:[12.5,53.5,"电动打捆机轰鸣响起来——她会来后院查，快走","后院电动打捆机声"],heatingMantle:[144.0,58.5,"恒温电热套嗡嗡响起来——她会来秘密区查，快走","秘密区恒温电热套声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact54():boolean{
    for(const p of this.pickups54){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.peachJam++;
      this.toast(`拿到桃子酱罐（${this.peachJam}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(31.0,6.2,1.6)){ if(this.fryerT>0){this.toast("电炸锅正滋滋响着");return true;} if(this.fryerCd>0){this.toast(`电炸锅冷却 ${Math.ceil(this.fryerCd)} 秒`);return true;} this.fryerT=14;this.fryerPulse=0;return this.startDecoy54("fryer"); }
    if(this.near17(27.0,1.2,1.6)){ if(this.pullRivetGunT>0){this.toast("电动拉铆枪正滋滋响着");return true;} if(this.pullRivetGunCd>0){this.toast(`电动拉铆枪冷却 ${Math.ceil(this.pullRivetGunCd)} 秒`);return true;} this.pullRivetGunT=14;this.pullRivetGunPulse=0;return this.startDecoy54("pullRivetGun"); }
    if(this.near17(38.0,10.5,1.6)){ if(this.duplicatorT>0){this.toast("电动速印机正哒哒响着");return true;} if(this.duplicatorCd>0){this.toast(`电动速印机冷却 ${Math.ceil(this.duplicatorCd)} 秒`);return true;} this.duplicatorT=14;this.duplicatorPulse=0;return this.startDecoy54("duplicator"); }
    if(this.near17(111.0,22.5,1.6)){ if(this.handBellowsT>0){this.toast("手摇风箱正咯吱响着");return true;} if(this.handBellowsCd>0){this.toast(`手摇风箱冷却 ${Math.ceil(this.handBellowsCd)} 秒`);return true;} this.handBellowsT=16;this.handBellowsPulse=0;return this.startDecoy54("handBellows"); }
    if(this.near17(12.5,53.5,1.6)){ if(this.balerT>0){this.toast("电动打捆机正轰鸣响着");return true;} if(this.balerCd>0){this.toast(`电动打捆机冷却 ${Math.ceil(this.balerCd)} 秒`);return true;} this.balerT=16;this.balerPulse=0;return this.startDecoy54("baler"); }
    if(this.near17(144.0,58.5,1.6)){ if(this.heatingMantleT>0){this.toast("恒温电热套正嗡嗡响着");return true;} if(this.heatingMantleCd>0){this.toast(`恒温电热套冷却 ${Math.ceil(this.heatingMantleCd)} 秒`);return true;} this.heatingMantleT=14;this.heatingMantlePulse=0;return this.startDecoy54("heatingMantle"); }
    if(this.near17(38.5,13.5,1.6)){
      if(this.medicineCabinetHideT>0){this.medicineCabinetHideT=0;this.toast("从药柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻药柜后会被拖出来，先断视线");return true;}
      this.medicineCabinetHideT=16;this.audio.click();this.toast("钻到药柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near54Spot()&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.peachJam>0){
      this.peachJam--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf2ead8,roughness:0.2,emissive:0xf2ead8,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.peachJamPile)this.scene.remove(this.peachJamPile.mesh);
      this.peachJamPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("桃子酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update54(dt:number){
    this.fryerCd=Math.max(0,this.fryerCd-dt); this.pullRivetGunCd=Math.max(0,this.pullRivetGunCd-dt); this.duplicatorCd=Math.max(0,this.duplicatorCd-dt); this.handBellowsCd=Math.max(0,this.handBellowsCd-dt); this.balerCd=Math.max(0,this.balerCd-dt); this.heatingMantleCd=Math.max(0,this.heatingMantleCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.fryerT,set:(v:number)=>{this.fryerT=v;},cd:()=>{this.fryerCd=70;},pulse:()=>this.fryerPulse,setPulse:(v:number)=>{this.fryerPulse=v;},x:29.0,z:6.2,ach:"electric-fryer",off:"她把电炸锅关掉了——更生气了，冷却70秒",end:"电炸锅停了——冷却70秒",mesh:this.fryerMesh,baseY:0.65,shake:0.02},
      {get:()=>this.pullRivetGunT,set:(v:number)=>{this.pullRivetGunT=v;},cd:()=>{this.pullRivetGunCd=70;},pulse:()=>this.pullRivetGunPulse,setPulse:(v:number)=>{this.pullRivetGunPulse=v;},x:25.0,z:1.2,ach:"pull-rivet-gun",off:"她把电动拉铆枪砸坏了——更生气了，冷却70秒",end:"电动拉铆枪停了——冷却70秒",mesh:this.pullRivetGunMesh,baseY:0.55,shake:0.02},
      {get:()=>this.duplicatorT,set:(v:number)=>{this.duplicatorT=v;},cd:()=>{this.duplicatorCd=70;},pulse:()=>this.duplicatorPulse,setPulse:(v:number)=>{this.duplicatorPulse=v;},x:36.0,z:10.5,ach:"duplicator",off:"她把电动速印机砸坏了——更生气了，冷却70秒",end:"电动速印机停了——冷却70秒",mesh:this.duplicatorMesh,baseY:0.6,shake:0.02},
      {get:()=>this.handBellowsT,set:(v:number)=>{this.handBellowsT=v;},cd:()=>{this.handBellowsCd=70;},pulse:()=>this.handBellowsPulse,setPulse:(v:number)=>{this.handBellowsPulse=v;},x:109.0,z:22.5,ach:"hand-bellows",off:"她把手摇风箱关掉了——更生气了，冷却70秒",end:"手摇风箱停了——冷却70秒",mesh:this.handBellowsMesh,baseY:0.85,shake:0.02},
      {get:()=>this.balerT,set:(v:number)=>{this.balerT=v;},cd:()=>{this.balerCd=75;},pulse:()=>this.balerPulse,setPulse:(v:number)=>{this.balerPulse=v;},x:10.5,z:53.5,ach:"electric-baler",off:"她把电动打捆机关掉了——更生气了，冷却75秒",end:"电动打捆机停了——冷却75秒",mesh:this.balerMesh,baseY:0.55,shake:0.02},
      {get:()=>this.heatingMantleT,set:(v:number)=>{this.heatingMantleT=v;},cd:()=>{this.heatingMantleCd=70;},pulse:()=>this.heatingMantlePulse,setPulse:(v:number)=>{this.heatingMantlePulse=v;},x:142.0,z:58.5,ach:"heating-mantle",off:"她把恒温电热套关掉了——更生气了，冷却70秒",end:"恒温电热套停了——冷却70秒",mesh:this.heatingMantleMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.medicineCabinetHideT>0){ this.medicineCabinetHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.medicineCabinetHideT<=0){this.toast("药柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.peachJamPile){ this.peachJamPile.t-=dt;
      if(this.peachJamPile.t<=0){this.scene.remove(this.peachJamPile.mesh);this.peachJamPile=null;this.toast("桃子酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.peachJamPile.pos)<1.6){
        this.scene.remove(this.peachJamPile.mesh);this.peachJamPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("peach-jam");
        this.toast("她踩中桃子酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣桃子酱的声音");this.pushHud(true); } }
  }


  private build55(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"blueberryJam",name:"蓝莓酱罐",x:70.5,y:0.4,z:1.5,color:0xf2ead8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"blueberryJam",name:"蓝莓酱罐",x:109.5,y:0.4,z:25.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups55.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.stewCupMesh=mk(31.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x6a7a8a,0.15);
    this.anglePolisherMesh=mk(27.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a2a,0.15);
    this.creasing55Mesh=mk(38.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a5a7a,0.15);
    this.handGinMesh=mk(107.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x8a7a5a,0.15);
    this.hoeMesh=mk(9.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a5a2a,0.15);
    this.ultrasonicBathMesh=mk(144.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xa8c8d8,0.15);
    mk(39.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a3a2a,0.12); // wall cabinet (behind hide)
  }
  private line55():string{ const b:string[]=[];
    if(this.stewCupT>0)b.push(`♨️电炖盅${Math.ceil(this.stewCupT)}秒`);
    if(this.anglePolisherT>0)b.push(`⚙️电动磨光机${Math.ceil(this.anglePolisherT)}秒`);
    if(this.creasing55T>0)b.push(`🔫电动压线机${Math.ceil(this.creasing55T)}秒`);
    if(this.handGinT>0)b.push(`🎡手摇轧花机${Math.ceil(this.handGinT)}秒`);
    if(this.hoeT>0)b.push(`🌿电动耘锄机${Math.ceil(this.hoeT)}秒`);
    if(this.ultrasonicBathT>0)b.push(`🧪恒温超声水槽${Math.ceil(this.ultrasonicBathT)}秒`);
    if(this.wallCabinetHideT>0)b.push(`🗄️吊柜躲藏${Math.ceil(this.wallCabinetHideT)}秒`);
    if(this.blueberryJam)b.push(`🫙蓝莓酱${this.blueberryJam}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near55Spot(){ return this.near17(33.0,6.2,1.6)||this.near17(29.0,1.2,1.6)||this.near17(40.0,10.5,1.6)||this.near17(109.0,22.5,1.6)||this.near17(10.5,53.5,1.6)||this.near17(146.0,58.5,1.6)||this.near17(40.5,13.5,1.6); }
  private prompt55():string|null{
    for(const p of this.pickups55) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(33.0,6.2,1.6)) return this.stewCupT>0?"电炖盅滋滋响着——她会来厨房查":this.stewCupCd>0?`电炖盅冷却 ${Math.ceil(this.stewCupCd)} 秒`:"开厨房电炖盅——咕嘟声把她引来厨房";
    if(this.near17(29.0,1.2,1.6)) return this.anglePolisherT>0?"电动磨光机滋滋响着——她会来工坊查":this.anglePolisherCd>0?`电动磨光机冷却 ${Math.ceil(this.anglePolisherCd)} 秒`:"开工坊电动磨光机——滋滋声把她引来工坊";
    if(this.near17(40.0,10.5,1.6)) return this.creasing55T>0?"电动压线机哒哒响着——她会来书房查":this.creasing55Cd>0?`电动压线机冷却 ${Math.ceil(this.creasing55Cd)} 秒`:"开书房电动压线机——哒哒声把她引来书房";
    if(this.near17(109.0,22.5,1.6)) return this.handGinT>0?"手摇轧花机咯吱响着——她会来阁楼查":this.handGinCd>0?`手摇轧花机冷却 ${Math.ceil(this.handGinCd)} 秒`:"摇阁楼手摇轧花机——咯吱声把她引来阁楼";
    if(this.near17(10.5,53.5,1.6)) return this.hoeT>0?"电动耘锄机轰鸣响着——她会来后院查":this.hoeCd>0?`电动耘锄机冷却 ${Math.ceil(this.hoeCd)} 秒`:"开后院电动耘锄机——轰鸣声把她引来后院";
    if(this.near17(146.0,58.5,1.6)) return this.ultrasonicBathT>0?"恒温超声水槽嗡嗡响着——她会来秘密区查":this.ultrasonicBathCd>0?`恒温超声水槽冷却 ${Math.ceil(this.ultrasonicBathCd)} 秒`:"开秘密区恒温超声水槽——嗡嗡声把她引来秘密区";
    if(this.near17(40.5,13.5,1.6)) return this.wallCabinetHideT>0?"躲在吊柜后面——再按互动出来（最多16秒）":"钻到吊柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near55Spot()&&!this.near54Spot()&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.blueberryJam>0) return "泼蓝莓酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy55(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={stewCup:[33.0,6.2,"电炖盅咕嘟响起来——她会来厨房查，快走","厨房电炖盅声"],anglePolisher:[29.0,1.2,"电动磨光机滋滋响起来——她会来工坊查，快走","工坊电动磨光机声"],creasing55:[40.0,10.5,"电动压线机哒哒响起来——她会来书房查，快走","书房电动压线机声"],handGin:[109.0,22.5,"手摇轧花机咯吱响起来——她会来阁楼查，快走","阁楼手摇轧花机声"],hoe:[10.5,53.5,"电动耘锄机轰鸣响起来——她会来后院查，快走","后院电动耘锄机声"],ultrasonicBath:[146.0,58.5,"恒温超声水槽嗡嗡响起来——她会来秘密区查，快走","秘密区恒温超声水槽声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact55():boolean{
    for(const p of this.pickups55){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.blueberryJam++;
      this.toast(`拿到蓝莓酱罐（${this.blueberryJam}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(33.0,6.2,1.6)){ if(this.stewCupT>0){this.toast("电炖盅正滋滋响着");return true;} if(this.stewCupCd>0){this.toast(`电炖盅冷却 ${Math.ceil(this.stewCupCd)} 秒`);return true;} this.stewCupT=14;this.stewCupPulse=0;return this.startDecoy55("stewCup"); }
    if(this.near17(29.0,1.2,1.6)){ if(this.anglePolisherT>0){this.toast("电动磨光机正滋滋响着");return true;} if(this.anglePolisherCd>0){this.toast(`电动磨光机冷却 ${Math.ceil(this.anglePolisherCd)} 秒`);return true;} this.anglePolisherT=14;this.anglePolisherPulse=0;return this.startDecoy55("anglePolisher"); }
    if(this.near17(40.0,10.5,1.6)){ if(this.creasing55T>0){this.toast("电动压线机正哒哒响着");return true;} if(this.creasing55Cd>0){this.toast(`电动压线机冷却 ${Math.ceil(this.creasing55Cd)} 秒`);return true;} this.creasing55T=14;this.creasing55Pulse=0;return this.startDecoy55("creasing55"); }
    if(this.near17(109.0,22.5,1.6)){ if(this.handGinT>0){this.toast("手摇轧花机正咯吱响着");return true;} if(this.handGinCd>0){this.toast(`手摇轧花机冷却 ${Math.ceil(this.handGinCd)} 秒`);return true;} this.handGinT=16;this.handGinPulse=0;return this.startDecoy55("handGin"); }
    if(this.near17(10.5,53.5,1.6)){ if(this.hoeT>0){this.toast("电动耘锄机正轰鸣响着");return true;} if(this.hoeCd>0){this.toast(`电动耘锄机冷却 ${Math.ceil(this.hoeCd)} 秒`);return true;} this.hoeT=16;this.hoePulse=0;return this.startDecoy55("hoe"); }
    if(this.near17(146.0,58.5,1.6)){ if(this.ultrasonicBathT>0){this.toast("恒温超声水槽正嗡嗡响着");return true;} if(this.ultrasonicBathCd>0){this.toast(`恒温超声水槽冷却 ${Math.ceil(this.ultrasonicBathCd)} 秒`);return true;} this.ultrasonicBathT=14;this.ultrasonicBathPulse=0;return this.startDecoy55("ultrasonicBath"); }
    if(this.near17(40.5,13.5,1.6)){
      if(this.wallCabinetHideT>0){this.wallCabinetHideT=0;this.toast("从吊柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻吊柜后会被拖出来，先断视线");return true;}
      this.wallCabinetHideT=16;this.audio.click();this.toast("钻到吊柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near55Spot()&&!this.near54Spot()&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.blueberryJam>0){
      this.blueberryJam--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf2ead8,roughness:0.2,emissive:0xf2ead8,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.blueberryJamPile)this.scene.remove(this.blueberryJamPile.mesh);
      this.blueberryJamPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("蓝莓酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update55(dt:number){
    this.stewCupCd=Math.max(0,this.stewCupCd-dt); this.anglePolisherCd=Math.max(0,this.anglePolisherCd-dt); this.creasing55Cd=Math.max(0,this.creasing55Cd-dt); this.handGinCd=Math.max(0,this.handGinCd-dt); this.hoeCd=Math.max(0,this.hoeCd-dt); this.ultrasonicBathCd=Math.max(0,this.ultrasonicBathCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.stewCupT,set:(v:number)=>{this.stewCupT=v;},cd:()=>{this.stewCupCd=70;},pulse:()=>this.stewCupPulse,setPulse:(v:number)=>{this.stewCupPulse=v;},x:31.0,z:6.2,ach:"electric-stew-cup",off:"她把电炖盅关掉了——更生气了，冷却70秒",end:"电炖盅停了——冷却70秒",mesh:this.stewCupMesh,baseY:0.65,shake:0.02},
      {get:()=>this.anglePolisherT,set:(v:number)=>{this.anglePolisherT=v;},cd:()=>{this.anglePolisherCd=70;},pulse:()=>this.anglePolisherPulse,setPulse:(v:number)=>{this.anglePolisherPulse=v;},x:27.0,z:1.2,ach:"angle-grinder-polisher",off:"她把电动磨光机砸坏了——更生气了，冷却70秒",end:"电动磨光机停了——冷却70秒",mesh:this.anglePolisherMesh,baseY:0.55,shake:0.02},
      {get:()=>this.creasing55T,set:(v:number)=>{this.creasing55T=v;},cd:()=>{this.creasing55Cd=70;},pulse:()=>this.creasing55Pulse,setPulse:(v:number)=>{this.creasing55Pulse=v;},x:38.0,z:10.5,ach:"creasing-machine-55",off:"她把电动压线机砸坏了——更生气了，冷却70秒",end:"电动压线机停了——冷却70秒",mesh:this.creasing55Mesh,baseY:0.6,shake:0.02},
      {get:()=>this.handGinT,set:(v:number)=>{this.handGinT=v;},cd:()=>{this.handGinCd=70;},pulse:()=>this.handGinPulse,setPulse:(v:number)=>{this.handGinPulse=v;},x:107.0,z:22.5,ach:"hand-gin",off:"她把手摇轧花机关掉了——更生气了，冷却70秒",end:"手摇轧花机停了——冷却70秒",mesh:this.handGinMesh,baseY:0.85,shake:0.02},
      {get:()=>this.hoeT,set:(v:number)=>{this.hoeT=v;},cd:()=>{this.hoeCd=75;},pulse:()=>this.hoePulse,setPulse:(v:number)=>{this.hoePulse=v;},x:8.5,z:53.5,ach:"electric-hoe",off:"她把电动耘锄机关掉了——更生气了，冷却75秒",end:"电动耘锄机停了——冷却75秒",mesh:this.hoeMesh,baseY:0.55,shake:0.02},
      {get:()=>this.ultrasonicBathT,set:(v:number)=>{this.ultrasonicBathT=v;},cd:()=>{this.ultrasonicBathCd=70;},pulse:()=>this.ultrasonicBathPulse,setPulse:(v:number)=>{this.ultrasonicBathPulse=v;},x:144.0,z:58.5,ach:"ultrasonic-bath",off:"她把恒温超声水槽关掉了——更生气了，冷却70秒",end:"恒温超声水槽停了——冷却70秒",mesh:this.ultrasonicBathMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.wallCabinetHideT>0){ this.wallCabinetHideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.wallCabinetHideT<=0){this.toast("吊柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.blueberryJamPile){ this.blueberryJamPile.t-=dt;
      if(this.blueberryJamPile.t<=0){this.scene.remove(this.blueberryJamPile.mesh);this.blueberryJamPile=null;this.toast("蓝莓酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.blueberryJamPile.pos)<1.6){
        this.scene.remove(this.blueberryJamPile.mesh);this.blueberryJamPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("blueberry-jam");
        this.toast("她踩中蓝莓酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣蓝莓酱的声音");this.pushHud(true); } }
  }


  private build56(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"strawberryJam",name:"草莓酱罐",x:72.5,y:0.4,z:1.5,color:0xf2ead8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"strawberryJam",name:"草莓酱罐",x:111.5,y:0.4,z:25.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups56.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.slowCookerMesh=mk(33.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x6a7a8a,0.15);
    this.benchGrinderMesh=mk(29.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a2a,0.15);
    this.bindingPunchMesh=mk(40.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a5a7a,0.15);
    this.handPressMesh=mk(105.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x8a7a5a,0.15);
    this.weedCutterMesh=mk(7.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a5a2a,0.15);
    this.waterBathShakerMesh=mk(146.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xa8c8d8,0.15);
    mk(41.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a3a2a,0.12); // wall cabinet (behind hide)
  }
  private line56():string{ const b:string[]=[];
    if(this.slowCookerT>0)b.push(`♨️电慢炖锅${Math.ceil(this.slowCookerT)}秒`);
    if(this.benchGrinderT>0)b.push(`⚙️电动砂轮机${Math.ceil(this.benchGrinderT)}秒`);
    if(this.bindingPunchT>0)b.push(`🔫电动装订打孔机${Math.ceil(this.bindingPunchT)}秒`);
    if(this.handPressT>0)b.push(`🎡手摇压榨机${Math.ceil(this.handPressT)}秒`);
    if(this.weedCutterT>0)b.push(`🌿电动除草机${Math.ceil(this.weedCutterT)}秒`);
    if(this.waterBathShakerT>0)b.push(`🧪恒温水浴振荡器${Math.ceil(this.waterBathShakerT)}秒`);
    if(this.wardrobe56HideT>0)b.push(`🗄️立柜躲藏${Math.ceil(this.wardrobe56HideT)}秒`);
    if(this.strawberryJam)b.push(`🫙草莓酱${this.strawberryJam}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near56Spot(){ return this.near17(35.0,6.2,1.6)||this.near17(31.0,1.2,1.6)||this.near17(42.0,10.5,1.6)||this.near17(107.0,22.5,1.6)||this.near17(8.5,53.5,1.6)||this.near17(148.0,58.5,1.6)||this.near17(42.5,13.5,1.6); }
  private prompt56():string|null{
    for(const p of this.pickups56) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(35.0,6.2,1.6)) return this.slowCookerT>0?"电慢炖锅滋滋响着——她会来厨房查":this.slowCookerCd>0?`电慢炖锅冷却 ${Math.ceil(this.slowCookerCd)} 秒`:"开厨房电慢炖锅——咕嘟声把她引来厨房";
    if(this.near17(31.0,1.2,1.6)) return this.benchGrinderT>0?"电动砂轮机滋滋响着——她会来工坊查":this.benchGrinderCd>0?`电动砂轮机冷却 ${Math.ceil(this.benchGrinderCd)} 秒`:"开工坊电动砂轮机——滋滋声把她引来工坊";
    if(this.near17(42.0,10.5,1.6)) return this.bindingPunchT>0?"电动装订打孔机哒哒响着——她会来书房查":this.bindingPunchCd>0?`电动装订打孔机冷却 ${Math.ceil(this.bindingPunchCd)} 秒`:"开书房电动装订打孔机——哒哒声把她引来书房";
    if(this.near17(107.0,22.5,1.6)) return this.handPressT>0?"手摇压榨机咯吱响着——她会来阁楼查":this.handPressCd>0?`手摇压榨机冷却 ${Math.ceil(this.handPressCd)} 秒`:"摇阁楼手摇压榨机——咯吱声把她引来阁楼";
    if(this.near17(8.5,53.5,1.6)) return this.weedCutterT>0?"电动除草机轰鸣响着——她会来后院查":this.weedCutterCd>0?`电动除草机冷却 ${Math.ceil(this.weedCutterCd)} 秒`:"开后院电动除草机——轰鸣声把她引来后院";
    if(this.near17(148.0,58.5,1.6)) return this.waterBathShakerT>0?"恒温水浴振荡器嗡嗡响着——她会来秘密区查":this.waterBathShakerCd>0?`恒温水浴振荡器冷却 ${Math.ceil(this.waterBathShakerCd)} 秒`:"开秘密区恒温水浴振荡器——嗡嗡声把她引来秘密区";
    if(this.near17(42.5,13.5,1.6)) return this.wardrobe56HideT>0?"躲在立柜后面——再按互动出来（最多16秒）":"钻到立柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near56Spot()&&!this.near55Spot()&&!this.near54Spot()&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.strawberryJam>0) return "泼草莓酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy56(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={slowCooker:[35.0,6.2,"电慢炖锅咕嘟响起来——她会来厨房查，快走","厨房电慢炖锅声"],benchGrinder:[31.0,1.2,"电动砂轮机滋滋响起来——她会来工坊查，快走","工坊电动砂轮机声"],bindingPunch:[42.0,10.5,"电动装订打孔机哒哒响起来——她会来书房查，快走","书房电动装订打孔机声"],handPress:[107.0,22.5,"手摇压榨机咯吱响起来——她会来阁楼查，快走","阁楼手摇压榨机声"],weedCutter:[8.5,53.5,"电动除草机轰鸣响起来——她会来后院查，快走","后院电动除草机声"],waterBathShaker:[148.0,58.5,"恒温水浴振荡器嗡嗡响起来——她会来秘密区查，快走","秘密区恒温水浴振荡器声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact56():boolean{
    for(const p of this.pickups56){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.strawberryJam++;
      this.toast(`拿到草莓酱罐（${this.strawberryJam}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(35.0,6.2,1.6)){ if(this.slowCookerT>0){this.toast("电慢炖锅正滋滋响着");return true;} if(this.slowCookerCd>0){this.toast(`电慢炖锅冷却 ${Math.ceil(this.slowCookerCd)} 秒`);return true;} this.slowCookerT=14;this.slowCookerPulse=0;return this.startDecoy56("slowCooker"); }
    if(this.near17(31.0,1.2,1.6)){ if(this.benchGrinderT>0){this.toast("电动砂轮机正滋滋响着");return true;} if(this.benchGrinderCd>0){this.toast(`电动砂轮机冷却 ${Math.ceil(this.benchGrinderCd)} 秒`);return true;} this.benchGrinderT=14;this.benchGrinderPulse=0;return this.startDecoy56("benchGrinder"); }
    if(this.near17(42.0,10.5,1.6)){ if(this.bindingPunchT>0){this.toast("电动装订打孔机正哒哒响着");return true;} if(this.bindingPunchCd>0){this.toast(`电动装订打孔机冷却 ${Math.ceil(this.bindingPunchCd)} 秒`);return true;} this.bindingPunchT=14;this.bindingPunchPulse=0;return this.startDecoy56("bindingPunch"); }
    if(this.near17(107.0,22.5,1.6)){ if(this.handPressT>0){this.toast("手摇压榨机正咯吱响着");return true;} if(this.handPressCd>0){this.toast(`手摇压榨机冷却 ${Math.ceil(this.handPressCd)} 秒`);return true;} this.handPressT=16;this.handPressPulse=0;return this.startDecoy56("handPress"); }
    if(this.near17(8.5,53.5,1.6)){ if(this.weedCutterT>0){this.toast("电动除草机正轰鸣响着");return true;} if(this.weedCutterCd>0){this.toast(`电动除草机冷却 ${Math.ceil(this.weedCutterCd)} 秒`);return true;} this.weedCutterT=16;this.weedCutterPulse=0;return this.startDecoy56("weedCutter"); }
    if(this.near17(148.0,58.5,1.6)){ if(this.waterBathShakerT>0){this.toast("恒温水浴振荡器正嗡嗡响着");return true;} if(this.waterBathShakerCd>0){this.toast(`恒温水浴振荡器冷却 ${Math.ceil(this.waterBathShakerCd)} 秒`);return true;} this.waterBathShakerT=14;this.waterBathShakerPulse=0;return this.startDecoy56("waterBathShaker"); }
    if(this.near17(42.5,13.5,1.6)){
      if(this.wardrobe56HideT>0){this.wardrobe56HideT=0;this.toast("从立柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻立柜后会被拖出来，先断视线");return true;}
      this.wardrobe56HideT=16;this.audio.click();this.toast("钻到立柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near56Spot()&&!this.near55Spot()&&!this.near54Spot()&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.strawberryJam>0){
      this.strawberryJam--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf2ead8,roughness:0.2,emissive:0xf2ead8,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.strawberryJamPile)this.scene.remove(this.strawberryJamPile.mesh);
      this.strawberryJamPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("草莓酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update56(dt:number){
    this.slowCookerCd=Math.max(0,this.slowCookerCd-dt); this.benchGrinderCd=Math.max(0,this.benchGrinderCd-dt); this.bindingPunchCd=Math.max(0,this.bindingPunchCd-dt); this.handPressCd=Math.max(0,this.handPressCd-dt); this.weedCutterCd=Math.max(0,this.weedCutterCd-dt); this.waterBathShakerCd=Math.max(0,this.waterBathShakerCd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.slowCookerT,set:(v:number)=>{this.slowCookerT=v;},cd:()=>{this.slowCookerCd=70;},pulse:()=>this.slowCookerPulse,setPulse:(v:number)=>{this.slowCookerPulse=v;},x:33.0,z:6.2,ach:"electric-slow-cooker",off:"她把电慢炖锅关掉了——更生气了，冷却70秒",end:"电慢炖锅停了——冷却70秒",mesh:this.slowCookerMesh,baseY:0.65,shake:0.02},
      {get:()=>this.benchGrinderT,set:(v:number)=>{this.benchGrinderT=v;},cd:()=>{this.benchGrinderCd=70;},pulse:()=>this.benchGrinderPulse,setPulse:(v:number)=>{this.benchGrinderPulse=v;},x:29.0,z:1.2,ach:"bench-grinder",off:"她把电动砂轮机砸坏了——更生气了，冷却70秒",end:"电动砂轮机停了——冷却70秒",mesh:this.benchGrinderMesh,baseY:0.55,shake:0.02},
      {get:()=>this.bindingPunchT,set:(v:number)=>{this.bindingPunchT=v;},cd:()=>{this.bindingPunchCd=70;},pulse:()=>this.bindingPunchPulse,setPulse:(v:number)=>{this.bindingPunchPulse=v;},x:40.0,z:10.5,ach:"binding-punch",off:"她把电动装订打孔机砸坏了——更生气了，冷却70秒",end:"电动装订打孔机停了——冷却70秒",mesh:this.bindingPunchMesh,baseY:0.6,shake:0.02},
      {get:()=>this.handPressT,set:(v:number)=>{this.handPressT=v;},cd:()=>{this.handPressCd=70;},pulse:()=>this.handPressPulse,setPulse:(v:number)=>{this.handPressPulse=v;},x:105.0,z:22.5,ach:"hand-press",off:"她把手摇压榨机关掉了——更生气了，冷却70秒",end:"手摇压榨机停了——冷却70秒",mesh:this.handPressMesh,baseY:0.85,shake:0.02},
      {get:()=>this.weedCutterT,set:(v:number)=>{this.weedCutterT=v;},cd:()=>{this.weedCutterCd=75;},pulse:()=>this.weedCutterPulse,setPulse:(v:number)=>{this.weedCutterPulse=v;},x:6.5,z:53.5,ach:"weed-cutter",off:"她把电动除草机关掉了——更生气了，冷却75秒",end:"电动除草机停了——冷却75秒",mesh:this.weedCutterMesh,baseY:0.55,shake:0.02},
      {get:()=>this.waterBathShakerT,set:(v:number)=>{this.waterBathShakerT=v;},cd:()=>{this.waterBathShakerCd=70;},pulse:()=>this.waterBathShakerPulse,setPulse:(v:number)=>{this.waterBathShakerPulse=v;},x:146.0,z:58.5,ach:"water-bath-shaker",off:"她把恒温水浴振荡器关掉了——更生气了，冷却70秒",end:"恒温水浴振荡器停了——冷却70秒",mesh:this.waterBathShakerMesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.wardrobe56HideT>0){ this.wardrobe56HideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.wardrobe56HideT<=0){this.toast("立柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.strawberryJamPile){ this.strawberryJamPile.t-=dt;
      if(this.strawberryJamPile.t<=0){this.scene.remove(this.strawberryJamPile.mesh);this.strawberryJamPile=null;this.toast("草莓酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.strawberryJamPile.pos)<1.6){
        this.scene.remove(this.strawberryJamPile.mesh);this.strawberryJamPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("strawberry-jam");
        this.toast("她踩中草莓酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣草莓酱的声音");this.pushHud(true); } }
  }



  private build57(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"cherryJam",name:"樱桃酱罐",x:74.5,y:0.4,z:1.5,color:0xf2ead8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"cherryJam",name:"樱桃酱罐",x:113.5,y:0.4,z:25.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups57.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.eggSteamer57Mesh=mk(35.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x6a7a8a,0.15);
    this.shotBlaster57Mesh=mk(31.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a2a,0.15);
    this.sheetCutter57Mesh=mk(42.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a5a7a,0.15);
    this.riceHuller57Mesh=mk(103.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x8a7a5a,0.15);
    this.ridgeFormer57Mesh=mk(5.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a5a2a,0.15);
    this.hotAirBox57Mesh=mk(148.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xa8c8d8,0.15);
    mk(43.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a3a2a,0.12); // wall cabinet (behind hide)
  }
  private line57():string{ const b:string[]=[];
    if(this.eggSteamer57T>0)b.push(`♨️电蒸蛋器${Math.ceil(this.eggSteamer57T)}秒`);
    if(this.shotBlaster57T>0)b.push(`⚙️电动抛丸机${Math.ceil(this.shotBlaster57T)}秒`);
    if(this.sheetCutter57T>0)b.push(`🔫电动切纸机${Math.ceil(this.sheetCutter57T)}秒`);
    if(this.riceHuller57T>0)b.push(`🎡手摇碾米机${Math.ceil(this.riceHuller57T)}秒`);
    if(this.ridgeFormer57T>0)b.push(`🌿电动起垄机${Math.ceil(this.ridgeFormer57T)}秒`);
    if(this.hotAirBox57T>0)b.push(`🧪恒温热风循环箱${Math.ceil(this.hotAirBox57T)}秒`);
    if(this.screenCabinet57HideT>0)b.push(`🗄️屏柜躲藏${Math.ceil(this.screenCabinet57HideT)}秒`);
    if(this.cherryJam)b.push(`🫙樱桃酱${this.cherryJam}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near57Spot(){ return this.near17(37.0,6.2,1.6)||this.near17(33.0,1.2,1.6)||this.near17(44.0,10.5,1.6)||this.near17(105.0,22.5,1.6)||this.near17(6.5,53.5,1.6)||this.near17(150.0,58.5,1.6)||this.near17(44.5,13.5,1.6); }
  private prompt57():string|null{
    for(const p of this.pickups57) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(37.0,6.2,1.6)) return this.eggSteamer57T>0?"电蒸蛋器滋滋响着——她会来厨房查":this.eggSteamer57Cd>0?`电蒸蛋器冷却 ${Math.ceil(this.eggSteamer57Cd)} 秒`:"开厨房电蒸蛋器——咕嘟声把她引来厨房";
    if(this.near17(33.0,1.2,1.6)) return this.shotBlaster57T>0?"电动抛丸机滋滋响着——她会来工坊查":this.shotBlaster57Cd>0?`电动抛丸机冷却 ${Math.ceil(this.shotBlaster57Cd)} 秒`:"开工坊电动抛丸机——滋滋声把她引来工坊";
    if(this.near17(44.0,10.5,1.6)) return this.sheetCutter57T>0?"电动切纸机哒哒响着——她会来书房查":this.sheetCutter57Cd>0?`电动切纸机冷却 ${Math.ceil(this.sheetCutter57Cd)} 秒`:"开书房电动切纸机——哒哒声把她引来书房";
    if(this.near17(105.0,22.5,1.6)) return this.riceHuller57T>0?"手摇碾米机咯吱响着——她会来阁楼查":this.riceHuller57Cd>0?`手摇碾米机冷却 ${Math.ceil(this.riceHuller57Cd)} 秒`:"摇阁楼手摇碾米机——咯吱声把她引来阁楼";
    if(this.near17(6.5,53.5,1.6)) return this.ridgeFormer57T>0?"电动起垄机轰鸣响着——她会来后院查":this.ridgeFormer57Cd>0?`电动起垄机冷却 ${Math.ceil(this.ridgeFormer57Cd)} 秒`:"开后院电动起垄机——轰鸣声把她引来后院";
    if(this.near17(150.0,58.5,1.6)) return this.hotAirBox57T>0?"恒温热风循环箱嗡嗡响着——她会来秘密区查":this.hotAirBox57Cd>0?`恒温热风循环箱冷却 ${Math.ceil(this.hotAirBox57Cd)} 秒`:"开秘密区恒温热风循环箱——嗡嗡声把她引来秘密区";
    if(this.near17(44.5,13.5,1.6)) return this.screenCabinet57HideT>0?"躲在屏柜后面——再按互动出来（最多16秒）":"钻到屏柜后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near57Spot()&&!this.near56Spot()&&!this.near55Spot()&&!this.near54Spot()&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.cherryJam>0) return "泼樱桃酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy57(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={eggSteamer57:[37.0,6.2,"电蒸蛋器滋滋响起来——她会来厨房查，快走","厨房电蒸蛋器声"],shotBlaster57:[33.0,1.2,"电动抛丸机滋滋响起来——她会来工坊查，快走","工坊电动抛丸机声"],sheetCutter57:[44.0,10.5,"电动切纸机哒哒响起来——她会来书房查，快走","书房电动切纸机声"],riceHuller57:[105.0,22.5,"手摇碾米机咯吱响起来——她会来阁楼查，快走","阁楼手摇碾米机声"],ridgeFormer57:[6.5,53.5,"电动起垄机轰鸣响起来——她会来后院查，快走","后院电动起垄机声"],hotAirBox57:[150.0,58.5,"恒温热风循环箱嗡嗡响起来——她会来秘密区查，快走","秘密区恒温热风循环箱声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact57():boolean{
    for(const p of this.pickups57){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.cherryJam++;
      this.toast(`拿到樱桃酱罐（${this.cherryJam}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(37.0,6.2,1.6)){ if(this.eggSteamer57T>0){this.toast("电蒸蛋器正滋滋响着");return true;} if(this.eggSteamer57Cd>0){this.toast(`电蒸蛋器冷却 ${Math.ceil(this.eggSteamer57Cd)} 秒`);return true;} this.eggSteamer57T=14;this.eggSteamer57Pulse=0;return this.startDecoy57("eggSteamer57"); }
    if(this.near17(33.0,1.2,1.6)){ if(this.shotBlaster57T>0){this.toast("电动抛丸机正滋滋响着");return true;} if(this.shotBlaster57Cd>0){this.toast(`电动抛丸机冷却 ${Math.ceil(this.shotBlaster57Cd)} 秒`);return true;} this.shotBlaster57T=14;this.shotBlaster57Pulse=0;return this.startDecoy57("shotBlaster57"); }
    if(this.near17(44.0,10.5,1.6)){ if(this.sheetCutter57T>0){this.toast("电动切纸机正哒哒响着");return true;} if(this.sheetCutter57Cd>0){this.toast(`电动切纸机冷却 ${Math.ceil(this.sheetCutter57Cd)} 秒`);return true;} this.sheetCutter57T=14;this.sheetCutter57Pulse=0;return this.startDecoy57("sheetCutter57"); }
    if(this.near17(105.0,22.5,1.6)){ if(this.riceHuller57T>0){this.toast("手摇碾米机正咯吱响着");return true;} if(this.riceHuller57Cd>0){this.toast(`手摇碾米机冷却 ${Math.ceil(this.riceHuller57Cd)} 秒`);return true;} this.riceHuller57T=16;this.riceHuller57Pulse=0;return this.startDecoy57("riceHuller57"); }
    if(this.near17(6.5,53.5,1.6)){ if(this.ridgeFormer57T>0){this.toast("电动起垄机正轰鸣响着");return true;} if(this.ridgeFormer57Cd>0){this.toast(`电动起垄机冷却 ${Math.ceil(this.ridgeFormer57Cd)} 秒`);return true;} this.ridgeFormer57T=16;this.ridgeFormer57Pulse=0;return this.startDecoy57("ridgeFormer57"); }
    if(this.near17(150.0,58.5,1.6)){ if(this.hotAirBox57T>0){this.toast("恒温热风循环箱正嗡嗡响着");return true;} if(this.hotAirBox57Cd>0){this.toast(`恒温热风循环箱冷却 ${Math.ceil(this.hotAirBox57Cd)} 秒`);return true;} this.hotAirBox57T=14;this.hotAirBox57Pulse=0;return this.startDecoy57("hotAirBox57"); }
    if(this.near17(44.5,13.5,1.6)){
      if(this.screenCabinet57HideT>0){this.screenCabinet57HideT=0;this.toast("从屏柜后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻屏柜后会被拖出来，先断视线");return true;}
      this.screenCabinet57HideT=16;this.audio.click();this.toast("钻到屏柜后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near57Spot()&&!this.near56Spot()&&!this.near55Spot()&&!this.near54Spot()&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.cherryJam>0){
      this.cherryJam--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf2ead8,roughness:0.2,emissive:0xf2ead8,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.cherryJamPile)this.scene.remove(this.cherryJamPile.mesh);
      this.cherryJamPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("樱桃酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update57(dt:number){
    this.eggSteamer57Cd=Math.max(0,this.eggSteamer57Cd-dt); this.shotBlaster57Cd=Math.max(0,this.shotBlaster57Cd-dt); this.sheetCutter57Cd=Math.max(0,this.sheetCutter57Cd-dt); this.riceHuller57Cd=Math.max(0,this.riceHuller57Cd-dt); this.ridgeFormer57Cd=Math.max(0,this.ridgeFormer57Cd-dt); this.hotAirBox57Cd=Math.max(0,this.hotAirBox57Cd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.eggSteamer57T,set:(v:number)=>{this.eggSteamer57T=v;},cd:()=>{this.eggSteamer57Cd=70;},pulse:()=>this.eggSteamer57Pulse,setPulse:(v:number)=>{this.eggSteamer57Pulse=v;},x:35.0,z:6.2,ach:"electric-egg-steamer",off:"她把电蒸蛋器关掉了——更生气了，冷却70秒",end:"电蒸蛋器停了——冷却70秒",mesh:this.eggSteamer57Mesh,baseY:0.65,shake:0.02},
      {get:()=>this.shotBlaster57T,set:(v:number)=>{this.shotBlaster57T=v;},cd:()=>{this.shotBlaster57Cd=70;},pulse:()=>this.shotBlaster57Pulse,setPulse:(v:number)=>{this.shotBlaster57Pulse=v;},x:31.0,z:1.2,ach:"shot-blaster",off:"她把电动抛丸机砸坏了——更生气了，冷却70秒",end:"电动抛丸机停了——冷却70秒",mesh:this.shotBlaster57Mesh,baseY:0.55,shake:0.02},
      {get:()=>this.sheetCutter57T,set:(v:number)=>{this.sheetCutter57T=v;},cd:()=>{this.sheetCutter57Cd=70;},pulse:()=>this.sheetCutter57Pulse,setPulse:(v:number)=>{this.sheetCutter57Pulse=v;},x:42.0,z:10.5,ach:"sheet-cutter",off:"她把电动切纸机砸坏了——更生气了，冷却70秒",end:"电动切纸机停了——冷却70秒",mesh:this.sheetCutter57Mesh,baseY:0.6,shake:0.02},
      {get:()=>this.riceHuller57T,set:(v:number)=>{this.riceHuller57T=v;},cd:()=>{this.riceHuller57Cd=70;},pulse:()=>this.riceHuller57Pulse,setPulse:(v:number)=>{this.riceHuller57Pulse=v;},x:103.0,z:22.5,ach:"hand-rice-huller",off:"她把手摇碾米机关掉了——更生气了，冷却70秒",end:"手摇碾米机停了——冷却70秒",mesh:this.riceHuller57Mesh,baseY:0.85,shake:0.02},
      {get:()=>this.ridgeFormer57T,set:(v:number)=>{this.ridgeFormer57T=v;},cd:()=>{this.ridgeFormer57Cd=75;},pulse:()=>this.ridgeFormer57Pulse,setPulse:(v:number)=>{this.ridgeFormer57Pulse=v;},x:4.5,z:53.5,ach:"ridge-former",off:"她把电动起垄机关掉了——更生气了，冷却75秒",end:"电动起垄机停了——冷却75秒",mesh:this.ridgeFormer57Mesh,baseY:0.55,shake:0.02},
      {get:()=>this.hotAirBox57T,set:(v:number)=>{this.hotAirBox57T=v;},cd:()=>{this.hotAirBox57Cd=70;},pulse:()=>this.hotAirBox57Pulse,setPulse:(v:number)=>{this.hotAirBox57Pulse=v;},x:148.0,z:58.5,ach:"hot-air-box",off:"她把恒温热风循环箱关掉了——更生气了，冷却70秒",end:"恒温热风循环箱停了——冷却70秒",mesh:this.hotAirBox57Mesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.screenCabinet57HideT>0){ this.screenCabinet57HideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.screenCabinet57HideT<=0){this.toast("屏柜后面躲不住了——快走");this.pushHud(true);} }
    if(this.cherryJamPile){ this.cherryJamPile.t-=dt;
      if(this.cherryJamPile.t<=0){this.scene.remove(this.cherryJamPile.mesh);this.cherryJamPile=null;this.toast("樱桃酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.cherryJamPile.pos)<1.6){
        this.scene.remove(this.cherryJamPile.mesh);this.cherryJamPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("cherry-jam");
        this.toast("她踩中樱桃酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣樱桃酱的声音");this.pushHud(true); } }
  }




  private build58(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"grapeJam",name:"葡萄酱罐",x:76.5,y:0.4,z:1.5,color:0xf2ead8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"grapeJam",name:"葡萄酱罐",x:115.5,y:0.4,z:25.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups58.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.yogurtMaker58Mesh=mk(37.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x6a7a8a,0.15);
    this.sandBlaster58Mesh=mk(33.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a2a,0.15);
    this.laminator58Mesh=mk(44.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a5a7a,0.15);
    this.handJuicer58Mesh=mk(101.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x8a7a5a,0.15);
    this.fertilizerSpreader58Mesh=mk(3.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a5a2a,0.15);
    this.lowTempBox58Mesh=mk(150.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xa8c8d8,0.15);
    mk(45.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a3a2a,0.12); // wall cabinet (behind hide)
  }
  private line58():string{ const b:string[]=[];
    if(this.yogurtMaker58T>0)b.push(`♨️电酸奶机${Math.ceil(this.yogurtMaker58T)}秒`);
    if(this.sandBlaster58T>0)b.push(`⚙️电动喷砂机${Math.ceil(this.sandBlaster58T)}秒`);
    if(this.laminator58T>0)b.push(`🔫电动塑封机${Math.ceil(this.laminator58T)}秒`);
    if(this.handJuicer58T>0)b.push(`🎡手摇榨汁机${Math.ceil(this.handJuicer58T)}秒`);
    if(this.fertilizerSpreader58T>0)b.push(`🌿电动撒肥机${Math.ceil(this.fertilizerSpreader58T)}秒`);
    if(this.lowTempBox58T>0)b.push(`🧪恒温低温箱${Math.ceil(this.lowTempBox58T)}秒`);
    if(this.shelf58HideT>0)b.push(`🗄️储物架躲藏${Math.ceil(this.shelf58HideT)}秒`);
    if(this.grapeJam)b.push(`🫙葡萄酱${this.grapeJam}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near58Spot(){ return this.near17(39.0,6.2,1.6)||this.near17(35.0,1.2,1.6)||this.near17(46.0,10.5,1.6)||this.near17(103.0,22.5,1.6)||this.near17(4.5,53.5,1.6)||this.near17(152.0,58.5,1.6)||this.near17(46.5,13.5,1.6); }
  private prompt58():string|null{
    for(const p of this.pickups58) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(39.0,6.2,1.6)) return this.yogurtMaker58T>0?"电酸奶机滋滋响着——她会来厨房查":this.yogurtMaker58Cd>0?`电酸奶机冷却 ${Math.ceil(this.yogurtMaker58Cd)} 秒`:"开厨房电酸奶机——咕嘟声把她引来厨房";
    if(this.near17(35.0,1.2,1.6)) return this.sandBlaster58T>0?"电动喷砂机滋滋响着——她会来工坊查":this.sandBlaster58Cd>0?`电动喷砂机冷却 ${Math.ceil(this.sandBlaster58Cd)} 秒`:"开工坊电动喷砂机——滋滋声把她引来工坊";
    if(this.near17(46.0,10.5,1.6)) return this.laminator58T>0?"电动塑封机哒哒响着——她会来书房查":this.laminator58Cd>0?`电动塑封机冷却 ${Math.ceil(this.laminator58Cd)} 秒`:"开书房电动塑封机——哒哒声把她引来书房";
    if(this.near17(103.0,22.5,1.6)) return this.handJuicer58T>0?"手摇榨汁机咯吱响着——她会来阁楼查":this.handJuicer58Cd>0?`手摇榨汁机冷却 ${Math.ceil(this.handJuicer58Cd)} 秒`:"摇阁楼手摇榨汁机——咯吱声把她引来阁楼";
    if(this.near17(4.5,53.5,1.6)) return this.fertilizerSpreader58T>0?"电动撒肥机轰鸣响着——她会来后院查":this.fertilizerSpreader58Cd>0?`电动撒肥机冷却 ${Math.ceil(this.fertilizerSpreader58Cd)} 秒`:"开后院电动撒肥机——轰鸣声把她引来后院";
    if(this.near17(152.0,58.5,1.6)) return this.lowTempBox58T>0?"恒温低温箱嗡嗡响着——她会来秘密区查":this.lowTempBox58Cd>0?`恒温低温箱冷却 ${Math.ceil(this.lowTempBox58Cd)} 秒`:"开秘密区恒温低温箱——嗡嗡声把她引来秘密区";
    if(this.near17(46.5,13.5,1.6)) return this.shelf58HideT>0?"躲在储物架后面——再按互动出来（最多16秒）":"钻到储物架后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near58Spot()&&!this.near57Spot()&&!this.near56Spot()&&!this.near55Spot()&&!this.near54Spot()&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.grapeJam>0) return "泼葡萄酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy58(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={yogurtMaker58:[39.0,6.2,"电酸奶机滋滋响起来——她会来厨房查，快走","厨房电酸奶机声"],sandBlaster58:[35.0,1.2,"电动喷砂机滋滋响起来——她会来工坊查，快走","工坊电动喷砂机声"],laminator58:[46.0,10.5,"电动塑封机哒哒响起来——她会来书房查，快走","书房电动塑封机声"],handJuicer58:[103.0,22.5,"手摇榨汁机咯吱响起来——她会来阁楼查，快走","阁楼手摇榨汁机声"],fertilizerSpreader58:[4.5,53.5,"电动撒肥机轰鸣响起来——她会来后院查，快走","后院电动撒肥机声"],lowTempBox58:[152.0,58.5,"恒温低温箱嗡嗡响起来——她会来秘密区查，快走","秘密区恒温低温箱声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact58():boolean{
    for(const p of this.pickups58){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.grapeJam++;
      this.toast(`拿到葡萄酱罐（${this.grapeJam}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(39.0,6.2,1.6)){ if(this.yogurtMaker58T>0){this.toast("电酸奶机正滋滋响着");return true;} if(this.yogurtMaker58Cd>0){this.toast(`电酸奶机冷却 ${Math.ceil(this.yogurtMaker58Cd)} 秒`);return true;} this.yogurtMaker58T=14;this.yogurtMaker58Pulse=0;return this.startDecoy58("yogurtMaker58"); }
    if(this.near17(35.0,1.2,1.6)){ if(this.sandBlaster58T>0){this.toast("电动喷砂机正滋滋响着");return true;} if(this.sandBlaster58Cd>0){this.toast(`电动喷砂机冷却 ${Math.ceil(this.sandBlaster58Cd)} 秒`);return true;} this.sandBlaster58T=14;this.sandBlaster58Pulse=0;return this.startDecoy58("sandBlaster58"); }
    if(this.near17(46.0,10.5,1.6)){ if(this.laminator58T>0){this.toast("电动塑封机正哒哒响着");return true;} if(this.laminator58Cd>0){this.toast(`电动塑封机冷却 ${Math.ceil(this.laminator58Cd)} 秒`);return true;} this.laminator58T=14;this.laminator58Pulse=0;return this.startDecoy58("laminator58"); }
    if(this.near17(103.0,22.5,1.6)){ if(this.handJuicer58T>0){this.toast("手摇榨汁机正咯吱响着");return true;} if(this.handJuicer58Cd>0){this.toast(`手摇榨汁机冷却 ${Math.ceil(this.handJuicer58Cd)} 秒`);return true;} this.handJuicer58T=16;this.handJuicer58Pulse=0;return this.startDecoy58("handJuicer58"); }
    if(this.near17(4.5,53.5,1.6)){ if(this.fertilizerSpreader58T>0){this.toast("电动撒肥机正轰鸣响着");return true;} if(this.fertilizerSpreader58Cd>0){this.toast(`电动撒肥机冷却 ${Math.ceil(this.fertilizerSpreader58Cd)} 秒`);return true;} this.fertilizerSpreader58T=16;this.fertilizerSpreader58Pulse=0;return this.startDecoy58("fertilizerSpreader58"); }
    if(this.near17(152.0,58.5,1.6)){ if(this.lowTempBox58T>0){this.toast("恒温低温箱正嗡嗡响着");return true;} if(this.lowTempBox58Cd>0){this.toast(`恒温低温箱冷却 ${Math.ceil(this.lowTempBox58Cd)} 秒`);return true;} this.lowTempBox58T=14;this.lowTempBox58Pulse=0;return this.startDecoy58("lowTempBox58"); }
    if(this.near17(46.5,13.5,1.6)){
      if(this.shelf58HideT>0){this.shelf58HideT=0;this.toast("从储物架后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻储物架后会被拖出来，先断视线");return true;}
      this.shelf58HideT=16;this.audio.click();this.toast("钻到储物架后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near58Spot()&&!this.near57Spot()&&!this.near56Spot()&&!this.near55Spot()&&!this.near54Spot()&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.grapeJam>0){
      this.grapeJam--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf2ead8,roughness:0.2,emissive:0xf2ead8,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.grapeJamPile)this.scene.remove(this.grapeJamPile.mesh);
      this.grapeJamPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("葡萄酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update58(dt:number){
    this.yogurtMaker58Cd=Math.max(0,this.yogurtMaker58Cd-dt); this.sandBlaster58Cd=Math.max(0,this.sandBlaster58Cd-dt); this.laminator58Cd=Math.max(0,this.laminator58Cd-dt); this.handJuicer58Cd=Math.max(0,this.handJuicer58Cd-dt); this.fertilizerSpreader58Cd=Math.max(0,this.fertilizerSpreader58Cd-dt); this.lowTempBox58Cd=Math.max(0,this.lowTempBox58Cd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.yogurtMaker58T,set:(v:number)=>{this.yogurtMaker58T=v;},cd:()=>{this.yogurtMaker58Cd=70;},pulse:()=>this.yogurtMaker58Pulse,setPulse:(v:number)=>{this.yogurtMaker58Pulse=v;},x:37.0,z:6.2,ach:"electric-yogurt-maker",off:"她把电酸奶机关掉了——更生气了，冷却70秒",end:"电酸奶机停了——冷却70秒",mesh:this.yogurtMaker58Mesh,baseY:0.65,shake:0.02},
      {get:()=>this.sandBlaster58T,set:(v:number)=>{this.sandBlaster58T=v;},cd:()=>{this.sandBlaster58Cd=70;},pulse:()=>this.sandBlaster58Pulse,setPulse:(v:number)=>{this.sandBlaster58Pulse=v;},x:33.0,z:1.2,ach:"sand-blaster",off:"她把电动喷砂机砸坏了——更生气了，冷却70秒",end:"电动喷砂机停了——冷却70秒",mesh:this.sandBlaster58Mesh,baseY:0.55,shake:0.02},
      {get:()=>this.laminator58T,set:(v:number)=>{this.laminator58T=v;},cd:()=>{this.laminator58Cd=70;},pulse:()=>this.laminator58Pulse,setPulse:(v:number)=>{this.laminator58Pulse=v;},x:44.0,z:10.5,ach:"electric-sealer",off:"她把电动塑封机砸坏了——更生气了，冷却70秒",end:"电动塑封机停了——冷却70秒",mesh:this.laminator58Mesh,baseY:0.6,shake:0.02},
      {get:()=>this.handJuicer58T,set:(v:number)=>{this.handJuicer58T=v;},cd:()=>{this.handJuicer58Cd=70;},pulse:()=>this.handJuicer58Pulse,setPulse:(v:number)=>{this.handJuicer58Pulse=v;},x:101.0,z:22.5,ach:"hand-juicer",off:"她把手摇榨汁机关掉了——更生气了，冷却70秒",end:"手摇榨汁机停了——冷却70秒",mesh:this.handJuicer58Mesh,baseY:0.85,shake:0.02},
      {get:()=>this.fertilizerSpreader58T,set:(v:number)=>{this.fertilizerSpreader58T=v;},cd:()=>{this.fertilizerSpreader58Cd=75;},pulse:()=>this.fertilizerSpreader58Pulse,setPulse:(v:number)=>{this.fertilizerSpreader58Pulse=v;},x:2.5,z:53.5,ach:"fertilizer-spreader",off:"她把电动撒肥机关掉了——更生气了，冷却75秒",end:"电动撒肥机停了——冷却75秒",mesh:this.fertilizerSpreader58Mesh,baseY:0.55,shake:0.02},
      {get:()=>this.lowTempBox58T,set:(v:number)=>{this.lowTempBox58T=v;},cd:()=>{this.lowTempBox58Cd=70;},pulse:()=>this.lowTempBox58Pulse,setPulse:(v:number)=>{this.lowTempBox58Pulse=v;},x:150.0,z:58.5,ach:"low-temp-box",off:"她把恒温低温箱关掉了——更生气了，冷却70秒",end:"恒温低温箱停了——冷却70秒",mesh:this.lowTempBox58Mesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.shelf58HideT>0){ this.shelf58HideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.shelf58HideT<=0){this.toast("储物架后面躲不住了——快走");this.pushHud(true);} }
    if(this.grapeJamPile){ this.grapeJamPile.t-=dt;
      if(this.grapeJamPile.t<=0){this.scene.remove(this.grapeJamPile.mesh);this.grapeJamPile=null;this.toast("葡萄酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.grapeJamPile.pos)<1.6){
        this.scene.remove(this.grapeJamPile.mesh);this.grapeJamPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("grape-jam");
        this.toast("她踩中葡萄酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣葡萄酱的声音");this.pushHud(true); } }
  }





  private build59(){
    const mk=(hx:number,y:number,hz:number,geo:THREE.BufferGeometry,color:number,em=0.16)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:0.65,emissive:color,emissiveIntensity:em}));
      m.position.set(hxToWorld(hx),y,hzToWorld(hz)); m.castShadow=true; this.scene.add(m); return m; };
    const defs:{kind:string;name:string;x:number;y:number;z:number;color:number;geo:THREE.BufferGeometry}[]=[
      {kind:"hawthornJam",name:"山楂酱罐",x:78.5,y:0.4,z:1.5,color:0xf2ead8,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
      {kind:"hawthornJam",name:"山楂酱罐",x:117.5,y:0.4,z:25.5,color:0xe8dcc0,geo:new THREE.CylinderGeometry(0.26,0.3,0.5,14)},
    ];
    for(const d of defs){ const mesh=mk(d.x,d.y,d.z,d.geo,d.color,0.25);
      this.pickups59.push({kind:d.kind,name:d.name,pos:mesh.position.clone(),mesh,taken:false}); }
    this.milkWarmer59Mesh=mk(39.5,0.65,6.2,new THREE.CylinderGeometry(0.45,0.4,0.95,16),0x6a7a8a,0.15);
    this.riveter59Mesh=mk(35.5,0.55,1.2,new THREE.BoxGeometry(1.0,0.5,0.5),0x8a6a2a,0.15);
    this.coder59Mesh=mk(46.5,0.6,10.5,new THREE.BoxGeometry(0.6,1.0,0.8),0x5a5a7a,0.15);
    this.handChopper59Mesh=mk(99.5,0.85,22.5,new THREE.BoxGeometry(0.95,1.7,0.85),0x8a7a5a,0.15);
    this.tiller59Mesh=mk(1.0,0.55,53.5,new THREE.CylinderGeometry(0.4,0.45,1.05,14),0x7a5a2a,0.15);
    this.dryTower59Mesh=mk(152.5,0.7,58.5,new THREE.BoxGeometry(0.9,1.35,0.8),0xa8c8d8,0.15);
    mk(47.0,0.55,13.5,new THREE.BoxGeometry(2.2,1.1,0.95),0x5a3a2a,0.12); // wall cabinet (behind hide)
  }
  private line59():string{ const b:string[]=[];
    if(this.milkWarmer59T>0)b.push(`♨️电温奶器${Math.ceil(this.milkWarmer59T)}秒`);
    if(this.riveter59T>0)b.push(`⚙️电动铆接机${Math.ceil(this.riveter59T)}秒`);
    if(this.coder59T>0)b.push(`🔫电动打码机${Math.ceil(this.coder59T)}秒`);
    if(this.handChopper59T>0)b.push(`🎡手摇切菜机${Math.ceil(this.handChopper59T)}秒`);
    if(this.tiller59T>0)b.push(`🌿电动翻土机${Math.ceil(this.tiller59T)}秒`);
    if(this.dryTower59T>0)b.push(`🧪恒温干燥塔${Math.ceil(this.dryTower59T)}秒`);
    if(this.tapestry59HideT>0)b.push(`🗄️挂毯躲藏${Math.ceil(this.tapestry59HideT)}秒`);
    if(this.hawthornJam)b.push(`🫙山楂酱${this.hawthornJam}[潜行互动撒]`);
    return b.length?" · "+b.join(" "):""; }
  private near59Spot(){ return this.near17(41.0,6.2,1.6)||this.near17(37.0,1.2,1.6)||this.near17(48.0,10.5,1.6)||this.near17(101.0,22.5,1.6)||this.near17(2.5,53.5,1.6)||this.near17(154.0,58.5,1.6)||this.near17(48.5,13.5,1.6); }
  private prompt59():string|null{
    for(const p of this.pickups59) if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8) return `捡${p.name}`;
    if(this.near17(41.0,6.2,1.6)) return this.milkWarmer59T>0?"电温奶器滋滋响着——她会来厨房查":this.milkWarmer59Cd>0?`电温奶器冷却 ${Math.ceil(this.milkWarmer59Cd)} 秒`:"开厨房电温奶器——咕嘟声把她引来厨房";
    if(this.near17(37.0,1.2,1.6)) return this.riveter59T>0?"电动铆接机滋滋响着——她会来工坊查":this.riveter59Cd>0?`电动铆接机冷却 ${Math.ceil(this.riveter59Cd)} 秒`:"开工坊电动铆接机——滋滋声把她引来工坊";
    if(this.near17(48.0,10.5,1.6)) return this.coder59T>0?"电动打码机哒哒响着——她会来书房查":this.coder59Cd>0?`电动打码机冷却 ${Math.ceil(this.coder59Cd)} 秒`:"开书房电动打码机——哒哒声把她引来书房";
    if(this.near17(101.0,22.5,1.6)) return this.handChopper59T>0?"手摇切菜机咯吱响着——她会来阁楼查":this.handChopper59Cd>0?`手摇切菜机冷却 ${Math.ceil(this.handChopper59Cd)} 秒`:"摇阁楼手摇切菜机——咯吱声把她引来阁楼";
    if(this.near17(2.5,53.5,1.6)) return this.tiller59T>0?"电动翻土机轰鸣响着——她会来后院查":this.tiller59Cd>0?`电动翻土机冷却 ${Math.ceil(this.tiller59Cd)} 秒`:"开后院电动翻土机——轰鸣声把她引来后院";
    if(this.near17(154.0,58.5,1.6)) return this.dryTower59T>0?"恒温干燥塔嗡嗡响着——她会来秘密区查":this.dryTower59Cd>0?`恒温干燥塔冷却 ${Math.ceil(this.dryTower59Cd)} 秒`:"开秘密区恒温干燥塔——嗡嗡声把她引来秘密区";
    if(this.near17(48.5,13.5,1.6)) return this.tapestry59HideT>0?"躲在挂毯后面——再按互动出来（最多16秒）":"钻到挂毯后面躲藏（她很难察觉，最多16秒）";
    if(this.player.sneaking&&!this.near59Spot()&&!this.near58Spot()&&!this.near57Spot()&&!this.near56Spot()&&!this.near55Spot()&&!this.near54Spot()&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.hawthornJam>0) return "泼山楂酱——她踩中被粘住停6秒（45秒后干）";
    return null;
  }
  private startDecoy59(kind:string):boolean{
    const spots:Record<string,[number,number,string,string]>={milkWarmer59:[41.0,6.2,"电温奶器滋滋响起来——她会来厨房查，快走","厨房电温奶器声"],riveter59:[37.0,1.2,"电动铆接机滋滋响起来——她会来工坊查，快走","工坊电动铆接机声"],coder59:[48.0,10.5,"电动打码机哒哒响起来——她会来书房查，快走","书房电动打码机声"],handChopper59:[101.0,22.5,"手摇切菜机咯吱响起来——她会来阁楼查，快走","阁楼手摇切菜机声"],tiller59:[2.5,53.5,"电动翻土机轰鸣响起来——她会来后院查，快走","后院电动翻土机声"],dryTower59:[154.0,58.5,"恒温干燥塔嗡嗡响起来——她会来秘密区查，快走","秘密区恒温干燥塔声"]};
    const sp=spots[kind]; this.audio.click(); this.toast(sp[2]);
    if(this.settings.subtitles)this.showSubtitle(sp[3]); this.pushHud(true); return true;
  }
  private interact59():boolean{
    for(const p of this.pickups59){ if(!p.taken&&p.pos.distanceTo(this.player.pos)<1.8){
      p.taken=true;p.mesh.visible=false;this.audio.pickup();this.hawthornJam++;
      this.toast(`拿到山楂酱罐（${this.hawthornJam}）——潜行时按互动撒脚下，她踩中被粘住停6秒`);
      this.pushHud(true);return true; } }
    if(this.near17(41.0,6.2,1.6)){ if(this.milkWarmer59T>0){this.toast("电温奶器正滋滋响着");return true;} if(this.milkWarmer59Cd>0){this.toast(`电温奶器冷却 ${Math.ceil(this.milkWarmer59Cd)} 秒`);return true;} this.milkWarmer59T=14;this.milkWarmer59Pulse=0;return this.startDecoy59("milkWarmer59"); }
    if(this.near17(37.0,1.2,1.6)){ if(this.riveter59T>0){this.toast("电动铆接机正滋滋响着");return true;} if(this.riveter59Cd>0){this.toast(`电动铆接机冷却 ${Math.ceil(this.riveter59Cd)} 秒`);return true;} this.riveter59T=14;this.riveter59Pulse=0;return this.startDecoy59("riveter59"); }
    if(this.near17(48.0,10.5,1.6)){ if(this.coder59T>0){this.toast("电动打码机正哒哒响着");return true;} if(this.coder59Cd>0){this.toast(`电动打码机冷却 ${Math.ceil(this.coder59Cd)} 秒`);return true;} this.coder59T=14;this.coder59Pulse=0;return this.startDecoy59("coder59"); }
    if(this.near17(101.0,22.5,1.6)){ if(this.handChopper59T>0){this.toast("手摇切菜机正咯吱响着");return true;} if(this.handChopper59Cd>0){this.toast(`手摇切菜机冷却 ${Math.ceil(this.handChopper59Cd)} 秒`);return true;} this.handChopper59T=16;this.handChopper59Pulse=0;return this.startDecoy59("handChopper59"); }
    if(this.near17(2.5,53.5,1.6)){ if(this.tiller59T>0){this.toast("电动翻土机正轰鸣响着");return true;} if(this.tiller59Cd>0){this.toast(`电动翻土机冷却 ${Math.ceil(this.tiller59Cd)} 秒`);return true;} this.tiller59T=16;this.tiller59Pulse=0;return this.startDecoy59("tiller59"); }
    if(this.near17(154.0,58.5,1.6)){ if(this.dryTower59T>0){this.toast("恒温干燥塔正嗡嗡响着");return true;} if(this.dryTower59Cd>0){this.toast(`恒温干燥塔冷却 ${Math.ceil(this.dryTower59Cd)} 秒`);return true;} this.dryTower59T=14;this.dryTower59Pulse=0;return this.startDecoy59("dryTower59"); }
    if(this.near17(48.5,13.5,1.6)){
      if(this.tapestry59HideT>0){this.tapestry59HideT=0;this.toast("从挂毯后面出来了");this.pushHud(true);return true;}
      const e=this.activeEnemy;
      if(e&&e.state==="chase"&&e.pos.distanceTo(this.player.pos)<9){this.toast("她正盯着你——钻挂毯后会被拖出来，先断视线");return true;}
      this.tapestry59HideT=16;this.audio.click();this.toast("钻到挂毯后面了——她很难察觉，最多16秒");this.pushHud(true);return true; }
    if(this.player.sneaking&&!this.near59Spot()&&!this.near58Spot()&&!this.near57Spot()&&!this.near56Spot()&&!this.near55Spot()&&!this.near54Spot()&&!this.near53Spot()&&!this.near52Spot()&&!this.near51Spot()&&!this.near50Spot()&&!this.near49Spot()&&!this.near48Spot()&&!this.near47Spot()&&!this.near46Spot()&&!this.near45Spot()&&!this.near44Spot()&&!this.near43Spot()&&!this.near42Spot()&&!this.near41Spot()&&!this.near40Spot()&&this.hawthornJam>0){
      this.hawthornJam--;this.audio.click();
      const mesh=new THREE.Mesh(new THREE.CircleGeometry(0.8,16),new THREE.MeshStandardMaterial({color:0xf2ead8,roughness:0.2,emissive:0xf2ead8,emissiveIntensity:0.36}));
      mesh.rotation.x=-Math.PI/2;mesh.position.set(this.player.pos.x,0.03,this.player.pos.z);this.scene.add(mesh);
      if(this.hawthornJamPile)this.scene.remove(this.hawthornJamPile.mesh);
      this.hawthornJamPile={pos:this.player.pos.clone(),mesh,t:45};
      this.toast("山楂酱泼下了——她踩中被粘住停6秒，45秒后干");this.pushHud(true);return true; }
    return false;
  }
  private update59(dt:number){
    this.milkWarmer59Cd=Math.max(0,this.milkWarmer59Cd-dt); this.riveter59Cd=Math.max(0,this.riveter59Cd-dt); this.coder59Cd=Math.max(0,this.coder59Cd-dt); this.handChopper59Cd=Math.max(0,this.handChopper59Cd-dt); this.tiller59Cd=Math.max(0,this.tiller59Cd-dt); this.dryTower59Cd=Math.max(0,this.dryTower59Cd-dt);
    const e=this.activeEnemy; const t=performance.now()/1000;
    const decoys=[
      {get:()=>this.milkWarmer59T,set:(v:number)=>{this.milkWarmer59T=v;},cd:()=>{this.milkWarmer59Cd=70;},pulse:()=>this.milkWarmer59Pulse,setPulse:(v:number)=>{this.milkWarmer59Pulse=v;},x:39.0,z:6.2,ach:"electric-milk-warmer",off:"她把电温奶器关掉了——更生气了，冷却70秒",end:"电温奶器停了——冷却70秒",mesh:this.milkWarmer59Mesh,baseY:0.65,shake:0.02},
      {get:()=>this.riveter59T,set:(v:number)=>{this.riveter59T=v;},cd:()=>{this.riveter59Cd=70;},pulse:()=>this.riveter59Pulse,setPulse:(v:number)=>{this.riveter59Pulse=v;},x:35.0,z:1.2,ach:"electric-riveter",off:"她把电动铆接机砸坏了——更生气了，冷却70秒",end:"电动铆接机停了——冷却70秒",mesh:this.riveter59Mesh,baseY:0.55,shake:0.02},
      {get:()=>this.coder59T,set:(v:number)=>{this.coder59T=v;},cd:()=>{this.coder59Cd=70;},pulse:()=>this.coder59Pulse,setPulse:(v:number)=>{this.coder59Pulse=v;},x:46.0,z:10.5,ach:"electric-coder",off:"她把电动打码机砸坏了——更生气了，冷却70秒",end:"电动打码机停了——冷却70秒",mesh:this.coder59Mesh,baseY:0.6,shake:0.02},
      {get:()=>this.handChopper59T,set:(v:number)=>{this.handChopper59T=v;},cd:()=>{this.handChopper59Cd=70;},pulse:()=>this.handChopper59Pulse,setPulse:(v:number)=>{this.handChopper59Pulse=v;},x:99.0,z:22.5,ach:"hand-chopper",off:"她把手摇切菜机关掉了——更生气了，冷却70秒",end:"手摇切菜机停了——冷却70秒",mesh:this.handChopper59Mesh,baseY:0.85,shake:0.02},
      {get:()=>this.tiller59T,set:(v:number)=>{this.tiller59T=v;},cd:()=>{this.tiller59Cd=75;},pulse:()=>this.tiller59Pulse,setPulse:(v:number)=>{this.tiller59Pulse=v;},x:0.5,z:53.5,ach:"electric-tiller",off:"她把电动翻土机关掉了——更生气了，冷却75秒",end:"电动翻土机停了——冷却75秒",mesh:this.tiller59Mesh,baseY:0.55,shake:0.02},
      {get:()=>this.dryTower59T,set:(v:number)=>{this.dryTower59T=v;},cd:()=>{this.dryTower59Cd=70;},pulse:()=>this.dryTower59Pulse,setPulse:(v:number)=>{this.dryTower59Pulse=v;},x:152.0,z:58.5,ach:"drying-tower",off:"她把恒温干燥塔关掉了——更生气了，冷却70秒",end:"恒温干燥塔停了——冷却70秒",mesh:this.dryTower59Mesh,baseY:0.7,shake:0.02},
    ];
    for(const d of decoys){ if(d.get()<=0)continue; d.set(d.get()-dt); d.setPulse(d.pulse()-dt);
      if(d.mesh)d.mesh.position.y=d.baseY+Math.sin(t*31+d.x)*d.shake;
      const dp=new THREE.Vector3(hxToWorld(d.x),0,hzToWorld(d.z));
      if(d.pulse()<=0){d.setPulse(3);e?.hearNoise(dp,42,"decoy");}
      if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(dp)<3){
        d.set(0);d.cd();e.raiseAnger(1);this.audio.stinger(0.55);this.vibrate(60);
        this.unlockAchievement(d.ach); if(d.mesh)d.mesh.position.y=d.baseY;
        this.toast(d.off);this.pushHud(true);
      } else if(d.get()<=0){d.cd();if(d.mesh)d.mesh.position.y=d.baseY;this.toast(d.end);this.pushHud(true);} }
    if(this.tapestry59HideT>0){ this.tapestry59HideT-=dt; if(e)e.noticeMult*=0.15;
      if(this.tapestry59HideT<=0){this.toast("挂毯后面躲不住了——快走");this.pushHud(true);} }
    if(this.hawthornJamPile){ this.hawthornJamPile.t-=dt;
      if(this.hawthornJamPile.t<=0){this.scene.remove(this.hawthornJamPile.mesh);this.hawthornJamPile=null;this.toast("山楂酱凝住了");this.pushHud(true);}
      else if(e&&!e.downed&&e.state!=="dormant"&&e.pos.distanceTo(this.hawthornJamPile.pos)<1.6){
        this.scene.remove(this.hawthornJamPile.mesh);this.hawthornJamPile=null;
        e.knockDown(6);e.raiseAnger(1);this.audio.stinger(0.45);this.vibrate(50);this.unlockAchievement("hawthorn-jam");
        this.toast("她踩中山楂酱被粘住了——6秒，快跑！她更生气了");
        if(this.settings.subtitles)this.showSubtitle("她挣山楂酱的声音");this.pushHud(true); } }
  }





  private portalInReach(): { label: string; to: { x: number; z: number }; lockedTool?: string } | null {
    for (const p of PORTALS) {
      const ends: [{ x: number; z: number }, { x: number; z: number }][] = [
        [p.a, p.b],
        ...(p.oneWay ? [] : [[p.b, p.a] as [{ x: number; z: number }, { x: number; z: number }]]),
      ];
      for (const [from, to] of ends) {
        const wx = hxToWorld(from.x + 0.5), wz = hzToWorld(from.z + 0.5);
        if (Math.hypot(wx - this.player.pos.x, wz - this.player.pos.z) < 1.7) {
          return { label: p.label, to, lockedTool: p.lockedTool };
        }
      }
    }
    return null;
  }

  private drawerInReach() {
    for (const d of this.drawers) {
      if (!d.searched && Math.hypot(d.pos.x - this.player.pos.x, d.pos.z - this.player.pos.z) < 1.7) return d;
    }
    return null;
  }

  /** v0.4 second escapes: cellar pipe (crowbar+brass key), shed side door (cutters) */
  private escapeInReach(): { label: string; ok: boolean; need: string } | null {
    const spots = [
      { x: 102, z: 61, label: "钻管道逃出", tools: ["crowbar", "brass-key"], need: "需要撬棍+黄铜钥匙" },
      { x: 28, z: 57, label: "剪开棚屋侧门逃出", tools: ["bolt-cutters"], need: "需要断线钳" },
      { x: 141, z: 69, label: "钻下水道管道逃出", tools: ["crowbar", "bolt-cutters", "brass-key"], need: "管道门需要撬棍+断线钳+黄铜钥匙" },
    ];
    for (const sp of spots) {
      const wx = hxToWorld(sp.x + 0.5), wz = hzToWorld(sp.z + 0.5);
      if (Math.hypot(wx - this.player.pos.x, wz - this.player.pos.z) < 1.9) {
        return { label: sp.label, ok: sp.tools.every((t) => this.tools.has(t)), need: sp.need };
      }
    }
    return null;
  }

  private winEscape(how: string) {
    const secs = Math.floor(this.elapsed - this.startedAt);
    const route = how.includes("井口") ? "well" : how.includes("信号") ? "signal" : how.includes("下水道") ? "sewer" : how.includes("修车") ? "car" : how.includes("管道") ? "pipe" : how.includes("棚屋") ? "shed" : "front";
    how += route === "well" ? "。绞盘吱呀着把你降进井底暗道，头顶的月光缩成一个小圆。" : route === "car" ? "。车灯撕开雨幕，老屋在后视镜里越来越小。"
      : route === "sewer" ? "。你钻进管道，污水声在身后远去，蜘蛛的腿敲在石壁上。" : route === "pipe" ? "。你从管道爬进夜里，身后老屋的灯一盏盏熄了。"
      : route === "signal" ? "。信号灯在阁楼窗外一闪一闪，远处传来车声——有人看见了。"
      : route === "shed" ? "。棚屋侧门在身后合上，院子里的风把雨吹斜了。"
      : "。大门在身后关上，门厅的吊灯晃了很久。";
    this.recordRunEnd(true, route);
    try {
      const key = `laowu-best-${this.items.presetIndex + 1}`;
      const prev = Number(localStorage.getItem(key) ?? 0);
      if (!prev || secs < prev) {
        localStorage.setItem(key, String(secs));
        how += `——预设${this.items.presetIndex + 1}新纪录 ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
      }
    } catch { /* private mode */ }
    this.setState("won");
    this.audio.win();
    this.toast(how);
    this.callbacks.onStats({
      seconds: Math.floor(this.elapsed - this.startedAt),
      kills: this.kills,
      enemy: null,
    });
    document.exitPointerLock();
  }

  private tryInteract() {
    // Hidden: E is always "get out".
    if (this.hiding.active) {
      this.beginExitHiding();
      return;
    }
    const camDir = this.player.camera.getWorldDirection(this.vCamDir);
    if (this.interact59()) return;
    if (this.interact58()) return;
    if (this.interact57()) return;
    if (this.interact56()) return;
    if (this.interact55()) return;
    if (this.interact54()) return;
    if (this.interact53()) return;
    if (this.interact52()) return;
    if (this.interact51()) return;
    if (this.interact50()) return;
    if (this.interact49()) return;
    if (this.interact48()) return;
    if (this.interact47()) return;
    if (this.interact46()) return;
    if (this.interact45()) return;
    if (this.interact44()) return;
    if (this.interact43()) return;
    if (this.interact42()) return;
    if (this.interact41()) return;
    if (this.interact40()) return;
    if (this.interact39()) return;
    if (this.interact38()) return;
    if (this.interact37()) return;
    if (this.interact36()) return;
    if (this.interact35()) return;
    if (this.interact34()) return;
    if (this.interact33()) return;
    if (this.interact32()) return;
    if (this.interact31()) return;
    if (this.interact30()) return;
    if (this.interact29()) return;
    if (this.interact28()) return;
    if (this.interact27()) return;
    if (this.interact26()) return;
    if (this.interact25()) return;
    if (this.interact24()) return;
    if (this.interact23()) return;
    if (this.interact22()) return;
    if (this.interact21()) return;
    if (this.interact20()) return;
    if (this.interact19()) return;
    if (this.interact18()) return;
    if (this.interact17()) return;
    if (this.interact16()) return;
    if (this.interact15()) return;
    if (this.interact06()) return;
    // v0.3 story note first (small target), then doors, then items/hiding.
    const note = this.noteInReach(camDir);
    if (note) {
      if (!note.read) { note.read = true; this.notesFound++; }
      this.toast(note.text);
      this.audio.pickup();
      this.pushHud(true);
      return;
    }
    if (this.interactCar()) return;
    const esc = this.escapeInReach();
    if (esc) {
      if (esc.ok) { for (const t of ["crowbar", "bolt-cutters"]) if (this.tools.has(t)) this.wearTool(t); this.winEscape("你逃出去了——" + esc.label); }
      else { this.toast(esc.need); this.audio.click(); }
      this.pushHud(true);
      return;
    }
    const portal = this.portalInReach();
    if (portal) {
      if (portal.lockedTool && !this.toolUsable(portal.lockedTool)) {
        this.toast(portal.lockedTool === "brass-key" ? "活板门锁着——需要黄铜钥匙" : this.tools.has(portal.lockedTool) ? "撬棍弯了——去工作台修" : "书架推不动——需要撬棍撬开");
        this.audio.click();
        return;
      }
      if (portal.lockedTool) this.wearTool(portal.lockedTool);
      this.player.pos.set(hxToWorld(portal.to.x + 0.5), 0, hzToWorld(portal.to.z + 0.5));
      this.player.vel.set(0, 0, 0);
      this.audio.creak("wardrobe");
      this.activeEnemy?.hearNoise(this.player.pos, 9);
      const zone = this.level.zoneOfWorld(this.player.pos.x, this.player.pos.z);
      this.toast(`到了${ZONE_NAMES[zone] ?? zone}——楼梯声可能引她来`);
      this.pushHud(true);
      return;
    }
    const drawer = this.drawerInReach();
    if (drawer) {
      // v0.16 quiet search: sneaking = slow silent channel; standing = instant but loud
      if (this.player.sneaking) {
        if (!this.searchChannel) {
          this.searchChannel = { drawer, t: 2.2, total: 2.2 };
          this.toast("安静搜寻中——保持潜行别走远，2 秒无声搜完");
          this.pushHud(true);
        }
      } else {
        this.lootDrawer(drawer, false);
      }
      return;
    }
    const hit = this.items.findInteractable(this.player.camera.position, camDir);
    const door = this.level.doorInReach(this.player.camera.position, camDir);
    if (door && (!hit || hit.type !== "door")) {
      this.level.setDoorOpen(door, !door.open);
      if (door.open) this.audio.doorOpen(); else this.audio.creak("wardrobe");
      this.toast(door.open ? "门开了" : "门关上了——能拖她一会儿");
      this.pushHud(true);
      return;
    }
    if (!hit) return;

    if (hit.type === "hiding") {
      this.enterHiding(hit.index);
    } else if (hit.type === "pickup") {
      const p = this.items.takePickup(hit.index);
      this.audio.pickup();
      if (p.kind === "battery") {
        this.player.battery = 1;
        this.toast("电池换上——手电回满");
      } else if (p.kind === "tool") {
        this.tools.add(p.item);
        this.toast((Engine.CAR_PARTS as readonly string[]).includes(p.item) ? `拿到${TOOL_NAMES[p.item]}——带去地下车库装到旧车上` : `拿到${TOOL_NAMES[p.item]}——去大门开锁`);
      } else if (p.kind === "weapon") {
        const id = p.item as WeaponId;
        this.weapons.give(id);
        const slot = WEAPON_SLOTS.indexOf(id) + 1;
        this.toast(`${WEAPONS[id].name} — [${slot}] TO EQUIP, CLICK TO USE`);
      } else {
        this.weapons.addAmmo(AMMO_PER_BOX);
        this.toast(`+${AMMO_PER_BOX} 9MM ROUNDS`);
      }
      this.pushHud(true);
    } else if (hit.type === "door") {
      if (!this.items.exitUnlocked) {
        const before = this.items.locksLeft.length;
        const msg = this.items.tryUnlock(this.tools);
        if (this.items.locksLeft.length < before) {
          this.activeEnemy?.raiseAnger(1); // v0.7 she hears a lock come off
          // chain=bolt-cutters, bolt=crowbar wear on use
          if (before === 2) this.wearTool("bolt-cutters");
          if (before === 1) this.wearTool("crowbar");
        }
        this.toast(this.mode.id === "timed"
          ? `${msg}（分段 ${Math.floor((this.elapsed - this.startedAt) / 60)}:${String(Math.floor(this.elapsed - this.startedAt) % 60).padStart(2, "0")}）`
          : msg);
        this.audio.click();
        if (this.items.exitUnlocked) {
          this.exitUnlocked = true;
          this.audio.doorOpen();
        }
      } else if (!this.items.exitOpen) {
        this.items.openExit();
        this.audio.doorOpen();
        this.fearSpike = Math.min(1, this.fearSpike + 0.15);
      }
      this.pushHud(true);
    }
  }

  /* ------------------------------ hiding (P5) ------------------------------ */

  private enterHiding(index: number) {
    const spot = this.hiding.spots[index];
    if (!spot || spot.occupied || this.hiding.active) return;

    // Caught entering: anything with fresh eyes on the player KNOWS where
    // they went — it walks over, looks inside, and drags them out.
    for (const e of this.enemies) {
      if (e.dying || e.dead || e.state === "dormant") continue;
      if (e.seenAgo < CAUGHT_WINDOW) e.inspectHidingSpot(spot);
    }

    spot.occupied = true;
    this.hiding.active = spot;
    this.hiding.torchWasOn = this.player.flashlightOn;
    this.player.flashlightOn = false; // hiding in the dark is the point
    this.player.pos.set(spot.def.pos.x, 0, spot.def.pos.z);
    this.player.vel.set(0, 0, 0);
    this.player.sneaking = false;
    this.player.hidden = true;
    this.player.eyeOverride = spot.eyeY;
    this.weapons.setVisible(false);
    this.audio.creak(spot.def.kind);
    // v0.16 repeat-hiding suspicion: reusing the same spot invites a check
    const uses = (this.hideUseCount.get(index) ?? 0) + 1;
    this.hideUseCount.set(index, uses);
    if (uses >= 2) {
      const chance = Math.min(0.75, 0.25 + 0.15 * (uses - 2));
      const e = this.activeEnemy;
      if (e && !e.downed && e.state !== "dormant" && e.state !== "chase" &&
          e.seenAgo >= CAUGHT_WINDOW && e.pos.distanceTo(this.player.pos) < 26 &&
          Math.random() < chance) {
        e.inspectHidingSpot(spot);
        this.toast(`这个藏身处你用过 ${uses} 次了——她想起来了，脚步朝这边来，快换地方！`);
        if (this.settings.subtitles) this.showSubtitle("她朝这个藏身处走来");
      } else {
        this.toast(`这个藏身处你用过 ${uses} 次——她越来越容易想起，换着躲`);
      }
    }
    this.pushHud(true);
  }

  private beginExitHiding() {
    if (!this.hiding.active || this.hiding.exiting) return;
    this.hiding.beginExit(this.player.pos);
    if (this.hiding.exiting) this.audio.creak(this.hiding.active.def.kind);
  }

  /** drive the climb-out lerp; called every frame while playing */
  private updateHidingExit(dt: number) {
    const spot = this.hiding.active;
    if (!spot || !this.hiding.exiting) return;
    this.hiding.exitT -= dt;
    const k = 1 - Math.max(0, this.hiding.exitT) / HIDE_EXIT_TIME;
    const e = k * k * (3 - 2 * k);
    this.player.pos.lerpVectors(this.hiding.exitFrom, this.hiding.exitTo, e);
    this.player.eyeOverride = spot.eyeY + (EYE_HEIGHT - spot.eyeY) * e;
    if (this.hiding.exitT > 0) return;

    // Out: release the spot, pop clear of its collider, face the room.
    spot.occupied = false;
    this.hiding.active = null;
    const f = spot.facing(this.vA);
    this.level.collide(this.player.pos, 0.32);
    this.player.yaw = Math.atan2(-f.x, -f.z);
    this.player.hidden = false;
    this.player.eyeOverride = null;
    if (this.hiding.torchWasOn) this.player.flashlightOn = true;
    this.weapons.setVisible(true);
    this.pushHud(true);
  }

  /** hidden state teardown without moving the player (death) */
  private clearHiding() {
    this.hiding.clear();
    this.player.hidden = false;
    this.player.eyeOverride = null;
  }

  private onEnemyCheckSpot(e: Enemy) {
    const toEntity = this.vA.subVectors(e.pos, this.player.pos);
    const dist = toEntity.length();
    toEntity.normalize();
    const camDir = this.player.camera.getWorldDirection(this.vCamDir);
    const right = this.vB.crossVectors(camDir, UP).normalize();
    this.audio.spotCheck(dist, toEntity.dot(right), this.hiding.active?.def.kind);
    this.fearSpike = Math.min(1, this.fearSpike + 0.35);
    if (this.hiding.active) { this.toast("她在查这里——屏住呼吸！"); this.vibrate([40,30,40]); }
  }

  private onScreech() {
    this.vibrate([70, 40, 70]);
    this.audio.screech(this.activeEnemy?.cfg.slug ?? "old-lady");
    this.fearSpike = 1;
    this.glitch = Math.min(1, this.glitch + 0.8);
    this.player.shake = 1;
  }

  private onEnemyStep(e: Enemy) {
    const toEntity = this.vA.subVectors(e.pos, this.player.pos);
    const dist = toEntity.length();
    toEntity.normalize();
    const camDir = this.player.camera.getWorldDirection(this.vCamDir);
    const right = this.vB.crossVectors(camDir, UP).normalize();
    const sameZone =
      this.level.zoneOfWorld(e.pos.x, e.pos.z) ===
      this.level.zoneOfWorld(this.player.pos.x, this.player.pos.z);
    this.audio.entityStep(dist, toEntity.dot(right), e.cfg.slug, !sameZone);
  }

  private beginDeath(killer: Enemy) {
    if (this.state !== "playing") return;
    if (this.cheats.god) return; // it reaches for you and passes through
    this.killer = killer;
    this.vibrate([220, 80, 220]);
    this.setState("dying");
    this.deathT = 0;
    this.audio.death(killer.cfg.slug);
    this.glitch = 1;
    this.clearHiding(); // dragged out of wherever you were stuffed
    this.player.clearKeys();
    this.weapons.setVisible(false); // death cam shouldn't wear the viewmodel
  }

  /* ------------------------------- loop ------------------------------- */

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);

    const rawDt = this.clock.getDelta();
    const dt = Math.min(0.05, rawDt);
    this.elapsed += dt;
    const t = this.elapsed;
    // v0.10 fps meter + auto dynamic resolution (step, never jump)
    if (rawDt > 0.001 && rawDt < 0.5) {
      this.fpsEma += (1 / rawDt - this.fpsEma) * 0.05;
      this.fpsShown = Math.round(this.fpsEma);
    }
    if (this.quality.id === "auto" && this.state === "playing") {
      this.dynTimer += dt;
      if (this.dynTimer > 1.2) {
        this.dynTimer = 0;
        let next = this.dynPr;
        if (this.fpsEma < 42 && next > 0.85) next = Math.max(0.85, next - 0.15);
        else if (this.fpsEma > 57 && next < 1.5) next = Math.min(1.5, next + 0.1);
        if (next !== this.dynPr) {
          this.dynPr = next;
          this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, next));
          const w = this.container.clientWidth, h = this.container.clientHeight;
          this.renderer.setSize(w, h, false);
          this.fx.setSize(w, h, this.renderer.getPixelRatio());
        }
      }
    }
    if (this.dust && this.dust.visible) {
      this.dust.position.set(this.player.pos.x, 0.2 + Math.sin(t * 0.13) * 0.15, this.player.pos.z);
      this.dust.rotation.y = t * 0.008;
    }
    if (this.beam) {
      const on = this.player.flashlightOn && !this.hiding.active;
      this.beam.visible = on && this.quality.id !== "smooth";
      if (on) {
        this.beam.position.copy(this.player.camera.position);
        this.player.camera.getWorldDirection(this.vCamDir);
        this.vA.copy(this.player.camera.position).add(this.vCamDir);
        this.beam.lookAt(this.vA);
        (this.beam.material as THREE.MeshBasicMaterial).opacity =
          this.quality.id === "pretty" ? 0.07 : 0.045;
      }
    }

    if (this.state === "playing") {
      // Watchdog: the pointer lock died without an event (browser quirk) —
      // the cursor would drift free over the close button while the game
      // runs. Pause within half a second so it's obvious and recoverable.
      if (!this.touchPrimary && this.hasLockedOnce &&
          document.pointerLockElement !== this.canvas) {
        this.lockLossT += dt;
        if (this.lockLossT > 0.5) {
          this.lockLossT = 0;
          this.pause();
        }
      } else {
        this.lockLossT = 0;
      }

      this.player.update(dt, t);
      this.updateHidingExit(dt);

      // v0.2: she activates after the wake-up delay (also each new day).
      if (this.mode.id === "timed" && !this.timedWarned && this.elapsed - this.startedAt > Engine.TIMED_SECONDS - 60) {
        this.timedWarned = true;
        this.toast("只剩 1 分钟——快跑！");
        if (this.settings.subtitles) this.showSubtitle("计时只剩 1 分钟");
        this.vibrate([120, 60, 120]);
      }
      if (this.mode.id === "timed" && this.elapsed - this.startedAt >= Engine.TIMED_SECONDS) {
        this.recordRunEnd(false, "timeout");
        this.setState("dead");
        this.toast("时间到——老屋把你留下了");
        this.callbacks.onStats({ seconds: Engine.TIMED_SECONDS, kills: this.kills, enemy: "timeout" });
        document.exitPointerLock();
      }
      if (this.mode.id !== "practice" && this.wakeDelayT > 0) {
        this.wakeDelayT -= dt;
        if (this.wakeDelayT <= 0) {
          if (!this.activeEnemy && !this.spawning) this.spawnTier(0);
          else if (this.activeEnemy && this.activeEnemy.state === "dormant") {
            this.activeEnemy.activate(this.level.entitySpawnCell);
            this.audio.stinger(0.55);
            this.toast("屋里有动静了——她醒了");
          }
        }
      }

      const camDir = this.player.camera.getWorldDirection(this.vCamDir);
      this.updateGrass();
      this.updateCar(dt);
      for (const e of this.enemies) {
        if (this.cheats.freeze && !e.dying) continue;
        e.update(dt, {
          playerPos: this.player.pos,
          playerHead: this.player.camera.position,
          camDir,
          playerSpeed: this.player.speed,
          playerVel: this.player.vel,
          playerSprinting: this.player.sprinting,
          playerSneaking: this.player.sneaking,
          playerHidden: this.hiding.active !== null || this.inGrass,
          flashlightOn: this.player.flashlightOn,
          time: t,
        });
      }

      this.items.update(dt, t);
      this.level.updateDoors(dt);
      this.updateTrapsCreaksStone(dt);
      this.updateSewer(dt);
      this.updateMechanisms15(dt);
      this.update16(dt);
      this.update17(dt);
      this.update18(dt);
      this.update19(dt);
      this.update20(dt);
      this.update21(dt);
      this.update22(dt);
      this.update23(dt);
      this.update24(dt);
      this.update25(dt);
      this.update26(dt);
      this.update27(dt);
      this.update28(dt);
      this.update29(dt);
      this.update30(dt);
      this.update31(dt);
      this.update32(dt);
      this.update33(dt);
      this.update34(dt);
      this.update35(dt);
      this.update36(dt);
      this.update37(dt);
      this.update38(dt);
      this.update39(dt);
      this.update40(dt);
      this.update41(dt);
      this.update42(dt);
      this.update43(dt);
      this.update44(dt);
      this.update45(dt);
      this.update46(dt);
      this.update47(dt);
      this.update48(dt);
      this.update49(dt);
      this.update50(dt);
      this.update51(dt);
      this.update52(dt);
      this.update53(dt);
      this.update54(dt);
      this.update55(dt);
      this.update56(dt);
      this.update57(dt);
      this.update58(dt);
      this.update59(dt);
      // v0.4 broken attic floor: fall to foyer, loud
      this.brokenFloorCd = Math.max(0, this.brokenFloorCd - dt);
      if (this.brokenFloorCd <= 0 && !this.hiding.active) {
        const hx = hxToWorld(126.5), hz = hzToWorld(17.5);
        if (Math.hypot(hx - this.player.pos.x, hz - this.player.pos.z) < 0.75) {
          this.brokenFloorCd = 5;
          this.player.pos.set(hxToWorld(26.5), 0, hzToWorld(30.5));
          this.player.vel.set(0, 0, 0);
          this.audio.stinger(0.7);
          this.toast("阁楼地板塌了——你掉到地面层，好大一声！");
          this.activeEnemy?.hearNoise(this.player.pos, 20);
          this.pushHud(true);
        }
      }
      this.updateEnemyDoors(dt);
      this.updateBarricadeLights(dt);
      this.weapons.update(dt, t, this.enemies);
      this.updateInteractionPrompt(camDir);
      this.updateAtmosphere(dt);
      this.updateBreath(dt);

      // Walking into the light beyond the open door = escape.
      const doorDx = this.player.pos.x - this.level.exit.doorPos.x;
      const doorDz = this.player.pos.z - this.level.exit.doorPos.z;
      if (this.items.exitOpen && Math.hypot(doorDx, doorDz) < 1.05) {
        this.winEscape("你逃出去了——大门");
      }
    } else if (this.state === "dying") {
      this.updateDeath(dt);
    }

    this.updateFixtures(t, dt);
    this.updateFearAndAudio(dt);
    if (this.subtitleT > 0) {
      this.subtitleT -= dt;
      if (this.subtitleT <= 0) { this.subtitleText = null; this.pushHud(true); }
    }
    if (this.lightningLight) {
      this.lightningT = Math.max(0, this.lightningT - dt);
      const k = this.lightningT > 0
        ? Math.max(0, Math.sin(this.lightningT * 22)) * (this.lightningT / 0.55)
        : 0;
      this.lightningLight.intensity = k * 2.6;
    }
    this.hitFlashT = Math.max(0, this.hitFlashT - dt);
    this.vfx.update(dt); // ticks in every state — effects finish during death cam

    this.fx.update(t, this.fear, this.glitch, this.beat, this.deathT);
    this.fx.render();

    this.hudTimer -= dt;
    if (this.hudTimer <= 0 && (this.state === "playing" || this.state === "dying")) {
      this.hudTimer = this.cheatCfg.espLine ? 0.03 : 0.12;
      this.pushHud();
    }
  };

  private updateDeath(dt: number) {
    this.deathT = Math.min(1, this.deathT + dt * 0.55);
    // Camera wrenched around to face it.
    const head = this.killer ? this.killer.headWorldPos : this.vB.set(0, 1.5, 0);
    const cam = this.player.camera;
    const target = this.vA.subVectors(head, cam.position);
    const yaw = Math.atan2(-target.x, -target.z);
    const pitch = Math.atan2(target.y, Math.hypot(target.x, target.z));
    const k = Math.min(1, dt * 7);
    cam.rotation.y += (yaw - cam.rotation.y) * k;
    cam.rotation.x += (pitch - cam.rotation.x) * k;
    cam.position.y += (1.1 - cam.position.y) * dt * 0.7; // dragged down
    this.player.shake = 0.7;

    if (this.deathT >= 1) {
      if (this.day < 5) {
        this.nextDay(); // v0.2 five-day system
        return;
      }
      this.catches++;
      this.recordRunEnd(false, "caught");
      this.setState("dead");
      this.callbacks.onStats({
        seconds: Math.floor(this.elapsed - this.startedAt),
        kills: this.kills,
        enemy: this.killer?.cfg.slug ?? "old-lady",
      });
      document.exitPointerLock();
    }
  }

  private updateInteractionPrompt(camDir: THREE.Vector3) {
    // v0.5 fix: prompt only. v0.4 executed portals/drawers/escapes on
    // walk-near (instant stair teleport, auto-loot, locked-door toast
    // spam every frame); execution belongs to tryInteract().
    let prompt: string | null;
    if (this.hiding.active) {
      prompt = this.hiding.exiting ? null : "出来";
    } else {
      const hit = this.items.findInteractable(this.player.camera.position, camDir);
      const door = this.level.doorInReach(this.player.camera.position, camDir);
      const escP = this.escapeInReach();
      const portalP = this.portalInReach();
      if (this.prompt59()) prompt = this.prompt59();
      else if (this.prompt58()) prompt = this.prompt58();
      else if (this.prompt57()) prompt = this.prompt57();
      else if (this.prompt56()) prompt = this.prompt56();
      else if (this.prompt55()) prompt = this.prompt55();
      else if (this.prompt54()) prompt = this.prompt54();
      else if (this.prompt53()) prompt = this.prompt53();
      else if (this.prompt52()) prompt = this.prompt52();
      else if (this.prompt51()) prompt = this.prompt51();
      else if (this.prompt50()) prompt = this.prompt50();
      else if (this.prompt49()) prompt = this.prompt49();
      else if (this.prompt48()) prompt = this.prompt48();
      else if (this.prompt47()) prompt = this.prompt47();
      else if (this.prompt46()) prompt = this.prompt46();
      else if (this.prompt45()) prompt = this.prompt45();
      else if (this.prompt44()) prompt = this.prompt44();
      else if (this.prompt43()) prompt = this.prompt43();
      else if (this.prompt42()) prompt = this.prompt42();
      else if (this.prompt41()) prompt = this.prompt41();
      else if (this.prompt40()) prompt = this.prompt40();
      else if (this.prompt39()) prompt = this.prompt39();
      else if (this.prompt38()) prompt = this.prompt38();
      else if (this.prompt37()) prompt = this.prompt37();
      else if (this.prompt36()) prompt = this.prompt36();
      else if (this.prompt35()) prompt = this.prompt35();
      else if (this.prompt34()) prompt = this.prompt34();
      else if (this.prompt33()) prompt = this.prompt33();
      else if (this.prompt32()) prompt = this.prompt32();
      else if (this.prompt31()) prompt = this.prompt31();
      else if (this.prompt30()) prompt = this.prompt30();
      else if (this.prompt29()) prompt = this.prompt29();
      else if (this.prompt28()) prompt = this.prompt28();
      else if (this.prompt27()) prompt = this.prompt27();
      else if (this.prompt26()) prompt = this.prompt26();
      else if (this.prompt25()) prompt = this.prompt25();
      else if (this.prompt24()) prompt = this.prompt24();
      else if (this.prompt23()) prompt = this.prompt23();
      else if (this.prompt22()) prompt = this.prompt22();
      else if (this.prompt21()) prompt = this.prompt21();
      else if (this.prompt20()) prompt = this.prompt20();
      else if (this.prompt19()) prompt = this.prompt19();
      else if (this.prompt18()) prompt = this.prompt18();
      else if (this.prompt17()) prompt = this.prompt17();
      else if (this.prompt16()) prompt = this.prompt16();
      else if (this.prompt15()) prompt = this.prompt15();
      else if (this.carPrompt()) prompt = this.carPrompt();
      else if (escP) prompt = escP.ok ? escP.label : escP.need;
      else if (this.prompt06()) prompt = this.prompt06();
      else if (portalP) prompt = portalP.label;
      else if (this.drawerInReach()) prompt = this.player.sneaking ? "安静搜抽屉（慢但无声）" : "搜抽屉（有声·潜行可安静搜）";
      else if (this.noteInReach(camDir)) prompt = "看纸条";
      else if (door && (!hit || hit.type !== "door")) prompt = door.open ? "关门" : "开门";
      else prompt = hit ? hit.label : null;
    }
    if (prompt !== this.lastPrompt) {
      this.lastPrompt = prompt;
      this.pushHud(true);
    }
  }

  /* --------------------- v0.5 atmosphere events --------------------- */

  private updateAtmosphere(dt: number) {
    this.blackoutT = Math.max(0, this.blackoutT - dt);
    // Radio switching itself on somewhere near — she goes to check it.
    this.nextRadioEvent -= dt;
    if (this.nextRadioEvent <= 0) {
      this.nextRadioEvent = 70 + Math.random() * 80;
      if (this.activeEnemy && this.activeEnemy.state !== "chase") {
        const ang = Math.random() * Math.PI * 2;
        const d = 9 + Math.random() * 6;
        const pos = new THREE.Vector3(
          this.player.pos.x + Math.cos(ang) * d, 0,
          this.player.pos.z + Math.sin(ang) * d,
        );
        const camDir = this.player.camera.getWorldDirection(this.vCamDir);
        const right = this.vB.crossVectors(camDir, UP).normalize();
        const toRadio = this.vA.subVectors(pos, this.player.pos).normalize();
        this.audio.radioBurst(toRadio.dot(right));
        this.activeEnemy.hearNoise(pos, 26, "decoy");
      }
    }
  }

  /**
   * Breath-hold while hidden: sneak toggle = hold breath. Holding drains
   * the meter; empty = gasp (loud). Not holding while she is close lets
   * breathing give you away.
   */
  private updateBreath(dt: number) {
    this.gaspCd = Math.max(0, this.gaspCd - dt);
    const holding = !!this.hiding.active && this.player.sneaking;
    if (holding) {
      this.breath = Math.max(0, this.breath - dt / 6);
      if (this.breath <= 0 && this.gaspCd <= 0) {
        this.gaspCd = 4;
        this.player.sneaking = false;
        this.breath = 0.35;
        this.audio.gasp();
        this.fearSpike = Math.min(1, this.fearSpike + 0.3);
        this.activeEnemy?.hearNoise(this.player.pos.clone(), 13);
        this.pushHud(true);
      }
    } else {
      this.breath = Math.min(1, this.breath + dt / 3);
      // audible breathing when she is very close and you are not holding
      const e = this.activeEnemy;
      if (this.hiding.active && e && !e.downed && e.state !== "dormant" &&
          e.pos.distanceTo(this.player.pos) < 4.5 && Math.random() < dt * 0.25) {
        e.hearNoise(this.player.pos.clone(), 6);
      }
    }
  }

  /* --------------------------- light orchestra --------------------------- */

  private updateFixtures(t: number, dt: number) {
    const fixtures = this.level.fixtures;
    const playerPos = this.player.pos;
    const hunter = this.activeEnemy && !this.activeEnemy.dying ? this.activeEnemy : null;

    // Random ambient events. Two flavors:
    //  - choke: a nearby light strangles for a few seconds (scare)
    //  - flare: a DEAD light down some corridor sputters alive, then dies
    //    again (lure — something to walk toward)
    this.nextAmbientEvent -= dt;
    if (this.nextAmbientEvent <= 0 && this.state === "playing") {
      this.nextAmbientEvent = randRange(Math.random, 16, 38);
      if (this.activeEnemy?.state !== "chase") {
        const wantFlare = Math.random() < 0.45;
        const dead = wantFlare
          ? fixtures.filter((f) => {
              if (f.state !== "off") return false;
              const d = f.pos.distanceToSquared(playerPos);
              return d > 100 && d < 484; // 10-22m: visible, not adjacent
            })
          : [];
        if (dead.length > 0) {
          const f = dead[Math.floor(Math.random() * dead.length)];
          this.fixtureFlare.set(f.index, 4.5 + Math.random() * 3);
          this.audio.buzz();
        } else if (Math.random() < 0.22 && this.blackoutT <= 0) {
          // v0.5 blackout: whole house goes dark for a few seconds
          this.blackoutT = 5 + Math.random() * 4;
          this.audio.blackoutSound();
          this.fearSpike = Math.min(1, this.fearSpike + 0.25);
          this.vibrate(50);
        } else {
          const near = fixtures.filter(
            (f) => f.state === "on" && f.pos.distanceToSquared(playerPos) < 169,
          );
          if (near.length > 0) {
            const f = near[Math.floor(Math.random() * near.length)];
            this.fixtureBurst.set(f.index, 2.5 + Math.random() * 2);
            this.audio.zap();
            this.fearSpike = Math.min(1, this.fearSpike + 0.12);
          }
        }
      }
    }

    const candidates: { f: (typeof fixtures)[number]; d: number; mult: number }[] = [];
    this.nearestLitSq = Infinity;

    for (const f of fixtures) {
      const dSq = f.pos.distanceToSquared(playerPos);
      if (f.state !== "off" && dSq < this.nearestLitSq) this.nearestLitSq = dSq;
      if (dSq > 676) continue; // beyond fog (26m) — irrelevant this frame

      let mult: number;
      switch (f.state) {
        case "off":
          mult = 0.006;
          break;
        case "flicker": {
          const n = Math.sin(t * 13 + f.phase * 7) + Math.sin(t * 31 + f.phase);
          mult = n > 0.4 ? 1 : n > -0.6 ? 0.45 : 0.05;
          break;
        }
        default:
          mult = 0.97 + Math.sin(t * 40 + f.phase) * 0.03;
      }

      // Flare events: a dead panel arcs back to life, stuttering.
      const flare = this.fixtureFlare.get(f.index);
      if (flare !== undefined) {
        if (flare <= 0) this.fixtureFlare.delete(f.index);
        else {
          this.fixtureFlare.set(f.index, flare - dt);
          // bangs on like a real tube, stutters, then sputters out
          const n = Math.sin(t * 19 + f.phase) + Math.sin(t * 47 + f.phase * 3);
          const dieOff = Math.min(1, flare * 1.2);
          mult = Math.max(mult, (n > -0.3 ? 0.9 : 0.12) * dieOff);
        }
      }

      if (this.sabotagedLights.has(f.index)) mult *= 0.02; // v0.7 she turned it off
      // v0.5 blackout overrides everything lit
      if (this.blackoutT > 0) mult *= 0.03;

      // Burst events override.
      const burst = this.fixtureBurst.get(f.index);
      if (burst !== undefined) {
        if (burst <= 0) this.fixtureBurst.delete(f.index);
        else {
          this.fixtureBurst.set(f.index, burst - dt);
          mult *= Math.random() < 0.45 ? 0.08 : 0.7;
        }
      }

      // The hunter smothers light around it.
      if (hunter) {
        const dEntSq = f.pos.distanceToSquared(hunter.pos);
        if (dEntSq < 64) {
          const aura = 1 - Math.sqrt(dEntSq) / 8;
          f.aura += (aura - f.aura) * Math.min(1, dt * 6);
        } else {
          f.aura += (0 - f.aura) * Math.min(1, dt * 3);
        }
        if (f.aura > 0.01) {
          const strangle = Math.random() < f.aura * 0.7 ? 0.06 : 1 - f.aura * 0.75;
          mult *= strangle;
        }
      }

      // Update instanced panel color only when it changed noticeably.
      if (Math.abs(mult - this.fixtureMult[f.index]) > 0.025) {
        this.fixtureMult[f.index] = mult;
        this.level.setFixtureColor(
          f.index,
          f.base[0] * mult,
          f.base[1] * mult,
          f.base[2] * mult,
        );
      }

      if (mult > 0.04 && (f.state !== "off" || this.fixtureFlare.has(f.index)))
        candidates.push({ f, d: dSq, mult });
    }

    // Assign the real point lights to the nearest glowing fixtures.
    candidates.sort((a, b) => a.d - b.d);
    for (let i = 0; i < POOL_SIZE; i++) {
      const light = this.lightPool[i];
      const c = i < this.quality.lights ? candidates[i] : undefined;
      if (c) {
        light.position.set(c.f.pos.x, c.f.pos.y - 0.18, c.f.pos.z);
        light.intensity = 5.2 * c.mult * (this.powerOn ? 1.55 : 1); // v0.17 fuse restores power // v0.8 one weak light per room // tungsten lamps — dimmer than fluorescents
        // light color tracks the panel so anomaly zones wash the room
        light.color.setRGB(c.f.base[0] * 0.53, c.f.base[1] * 0.53, c.f.base[2] * 0.54);
      } else {
        light.intensity = 0;
      }
    }

    // Enemy interference with the flashlight.
    if (hunter) {
      const d = hunter.pos.distanceTo(playerPos);
      this.player.flashlightInterference = d < 9 ? (1 - d / 9) * 0.85 : 0;
    } else {
      this.player.flashlightInterference = 0;
    }
  }

  /* ----------------------------- fear/audio ----------------------------- */

  private get beat(): number {
    return Math.pow(Math.max(0, Math.sin(this.beatPhase)), 6);
  }

  private updateFearAndAudio(dt: number) {
    const playerPos = this.player.pos;

    // Darkness factor — nearest live light, computed in the fixture pass.
    const nearestLit = Math.sqrt(this.nearestLitSq);
    let dark = Math.min(1, Math.max(0, (nearestLit - 5) / 13));
    if (this.player.flashlightOn) dark = Math.min(dark, 0.55);

    // Enemy factor.
    const hunter = this.activeEnemy && !this.activeEnemy.dying ? this.activeEnemy : null;
    const eDist = hunter ? hunter.pos.distanceTo(playerPos) : Infinity;
    let entityFear = 0;
    if (hunter) {
      switch (hunter.state) {
        case "roam": entityFear = Math.max(0, 1 - eDist / 40) * 0.3; break;
        case "stalk": entityFear = 0.4 + Math.max(0, 1 - eDist / 30) * 0.3; break;
        case "search": entityFear = 0.45; break;
        case "chase": entityFear = 0.95; break;
      }
    }
    if (eDist < 8) entityFear = Math.max(entityFear, 0.8);

    this.fearSpike = Math.max(0, this.fearSpike - dt * 0.25);
    // Hidden: the heart never quite settles while you're stuffed in a box.
    const target = Math.min(1, dark * 0.35 + entityFear + this.fearSpike * 0.5 +
      (this.hiding.active ? 0.25 : 0));
    const rate = target > this.fear ? 1.6 : 0.13;
    this.fear += (target - this.fear) * Math.min(1, dt * rate);

    this.glitch = Math.max(0, this.glitch - dt * 2.2);
    if (eDist < 10) this.glitch = Math.max(this.glitch, (1 - eDist / 10) * 0.25);

    this.beatPhase += dt * Math.PI * 2 * (0.95 + this.fear * 1.25);

    if (this.audio.ready) {
      const camDir = this.player.camera.getWorldDirection(this.vCamDir);
      const toEntity = hunter
        ? this.vA.subVectors(hunter.pos, playerPos).normalize()
        : this.vA.set(0, 0, 0);
      const right = this.vB.crossVectors(camDir, UP).normalize();
      const zone = this.level.zoneOfWorld(playerPos.x, playerPos.z);
      this.audio.setParams({
        fear: this.fear,
        entityDist: eDist,
        entityPan: isFinite(eDist) ? toEntity.dot(right) : 0,
        chasing: hunter?.state === "chase",
        alertLevel: !hunter ? 0
          : hunter.state === "chase" || hunter.anger >= 3 ? 2
          : hunter.state === "stalk" || hunter.state === "search" || hunter.anger >= 1 ? 1 : 0,
        zone,
        sameZone: hunter
          ? this.level.zoneOfWorld(hunter.pos.x, hunter.pos.z) === zone
          : true,
        hidden: !!this.hiding.active,
        breathHold: !!this.hiding.active && this.player.sneaking,
      });
      this.audio.update(dt);
    }
  }

  /* ------------------------------- HUD ------------------------------- */

  private pushHud(force = false) {
    void force;
    const active: string[] = [];
    if (this.cheats.god) active.push("GOD");
    if (this.cheats.noclip) active.push("NOCLIP");
    if (this.cheats.fullbright) active.push("BRIGHT");
    if (this.cheats.freeze) active.push("FROZEN");
    const hunter = this.activeEnemy;
    const w = this.weapons.current ? WEAPONS[this.weapons.current] : null;
    // The objective line walks the player through the run: arm yourself,
    // survive the chain, then run for the door. GameShell re-banners it
    // whenever the phase (text before the dash) changes.
    const objective = this.exitUnlocked
      ? "门开了，快跑"
      : this.items.locksLeft.length < 3
        ? `还剩 ${this.items.locksLeft.length} 道锁`
        : this.tools.size > 0
          ? "去大门开锁"
          : this.mode.id === "practice" ? "练习路线——她不在家" : "找开锁工具——她在家";
    const heldTools = [...this.tools].map((t) => TOOL_NAMES[t]).join("、");
    this.callbacks.onHud({
      kills: this.kills,
      day: this.day,
      preset: this.items.presetIndex + 1,
      locks: `大门锁 ${(this.mode.id === "extra" || this.mode.id === "nightmare" ? 4 : 3) - this.items.locksLeft.length}/${this.mode.id === "extra" || this.mode.id === "nightmare" ? 4 : 3}${heldTools ? ` · 持有：${heldTools}` : ""}`,
      downedLeft: hunter ? Math.ceil(hunter.downedT) : 0,
      stamina: this.player.stamina,
      prompt: this.lastPrompt,
      objective,
      enemy: hunter ? hunter.cfg.displayName : null,
      flashlight: this.player.flashlightOn,
      sneaking: this.player.sneaking,
      cheats: active.length > 0 ? active.join(" · ") : null,
      weapon: w ? { name: w.name, ammo: w.kind === "gun" ? this.weapons.ammoFor(this.weapons.current) : null } : null,
      slots: this.weapons.owned.size > 0
        ? WEAPON_SLOTS.filter((id) => this.weapons.owned.has(id))
            .map((id) => `[${WEAPON_SLOTS.indexOf(id) + 1}] ${WEAPONS[id].name}`)
            .join("  ")
        : null,
      hitFlash: this.hitFlashT > 0,
      hidden: this.hiding.active ? this.hiding.active.def.kind : null,
      battery: this.player.battery,
      difficulty: this.difficulty.name,
      notes: `${this.notesFound}/${this.notes.length}`,
      trappedLeft: Math.ceil(this.player.trappedT),
      esp: this.espScreenPos(),
      esp2: this.esp2ScreenPos(),
      floor: `${ZONE_NAMES[this.level.zoneOfWorld(this.player.pos.x, this.player.pos.z)] ?? "地面层"}·${this.level.roomNameAtWorld(this.player.pos.x, this.player.pos.z)}${this.player.elevated ? "·夹层" : ""}`,
      subtitle: this.settings.subtitles ? this.subtitleText : null,
      breath: this.breath,
      breathHold: !!this.hiding.active && this.player.sneaking,
      pack: `⏰闹钟${this.clocks}[Q] · 🩹绷带${this.bandages}[H] · 🌶喷雾${this.sprays}[R] · 🧊冰冻${this.freezeTraps}[T] · 收藏${this.collectionsFound.size}/8 · 🚗修车${this.carInstalled.size}/3` +
        ` · 🗺地图${this.mapFrags}/3 · 🥫罐头${this.cans}[V]` +
        (this.signalBattery ? " · 🔋信号电池" : "") +
        (this.signalT >= 0 ? ` · 📡信号${Math.ceil(this.signalT)}秒` : "") +
        this.compassHint() +
        this.line17() + this.line18() + this.line19() + this.line20() + this.line21() + this.line22() + this.line23() + this.line24() + this.line25() + this.line26() + this.line27() + this.line28() + this.line29() + this.line30() + this.line31() + this.line32() + this.line33() + this.line34() + this.line35() + this.line36() + this.line37() + this.line38() + this.line39() + this.line40() + this.line41() + this.line42() + this.line43() + this.line44() + this.line45() + this.line46() + this.line47() + this.line48() + this.line49() + this.line50() + this.line51() + this.line52() + this.line53() + this.line54() + this.line55() + this.line56() + this.line57() + this.line58() + this.line59() +
        this.stagingLine() + this.routeChecklist() +
        (this.day > 1 ? ` · 📈第${this.day}天她更快听更远` : "") +
        (this.droppedTools.length ? ` · 🧲地上:${this.droppedTools.map((d) => TOOL_NAMES[d.tool]).join("、")}` : "") +
        (this.inGrass ? " · 🌿草丛隐蔽" : "") +
        (this.player.injured ? " · ⚠腿受伤" : "") +
        [...this.tools].filter((t) => this.durability[t] !== undefined)
          .map((t) => ` · ${TOOL_NAMES[t]}耐久${this.durability[t]}`).join(""),
      timer: (() => {
        const used = Math.max(0, Math.floor(this.elapsed - this.startedAt));
        const t = this.mode.id === "timed" ? Math.max(0, Engine.TIMED_SECONDS - used) : used;
        return `${this.mode.id === "timed" ? "剩" : ""}${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
      })(),
      safePad: this.safePadOpen ? this.safeEntry.padEnd(3, "·") : null,
      mood: this.mode.id === "practice" ? "练习·她不在家" : hunter ? hunter.mood : "屋里安静",
      mode: this.mode.name,
      fps: this.fpsShown,
      quality: this.quality.name,
    });
  }

  /* ---------------- v0.9 stats + achievements (local) ---------------- */
  private loadStats(): Record<string, number> {
    try { return JSON.parse(localStorage.getItem("laowu-stats") ?? "{}") as Record<string, number>; }
    catch { return {}; }
  }
  private saveStats(st: Record<string, number>) {
    try { localStorage.setItem("laowu-stats", JSON.stringify(st)); } catch { /* private */ }
  }
  private recordRunStart() {
    if (this.runRecorded) return;
    this.runRecorded = true;
    const st = this.loadStats();
    st.runs = (st.runs ?? 0) + 1;
    this.saveStats(st);
  }
  private unlockAchievement(id: string) {
    try {
      const raw = JSON.parse(localStorage.getItem("laowu-achievements") ?? "[]") as string[];
      if (raw.includes(id)) return;
      raw.push(id);
      localStorage.setItem("laowu-achievements", JSON.stringify(raw));
      const a = ACHIEVEMENTS.find((x) => x.id === id);
      if (a) setTimeout(() => this.toast(`🏆 成就解锁：${a.name}——${a.desc}`), 600);
    } catch { /* private */ }
  }
  private recordRunEnd(escaped: boolean, route: string) {
    const st = this.loadStats();
    const secs = Math.floor(this.elapsed - this.startedAt);
    if (escaped) {
      st.escapes = (st.escapes ?? 0) + 1;
      st[`route-${route}`] = (st[`route-${route}`] ?? 0) + 1;
      if (!st.fastest || secs < st.fastest) st.fastest = secs;
      this.unlockAchievement("first-escape");
      if (route === "car") this.unlockAchievement("car-escape");
      if (route === "sewer") this.unlockAchievement("sewer-escape");
      if (route === "signal") this.unlockAchievement("signal-escape");
      if (route === "well") this.unlockAchievement("well-escape");
      if (this.catches === 0 && this.mode.id !== "practice") this.unlockAchievement("no-catch");
      if (this.mode.id === "nightmare") this.unlockAchievement("nightmare-escape");
      if (this.mode.id === "timed") this.unlockAchievement("timed-escape");
      if (this.mode.id === "daily") {
        this.unlockAchievement("daily-done");
        try {
          const now = new Date();
          const key = `laowu-daily-${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
          const prev = Number(localStorage.getItem(key) ?? 0);
          if (!prev || secs < prev) localStorage.setItem(key, String(secs));
        } catch { /* private */ }
      }
    } else {
      st.failures = (st.failures ?? 0) + 1;
    }
    st.catches = (st.catches ?? 0) + this.catches;
    if (this.collectionsFound.size >= 8) this.unlockAchievement("collector");
    if (this.notesFound >= this.notes.length && this.notes.length > 0) this.unlockAchievement("notes-all");
    if (this.knockdowns >= 3) this.unlockAchievement("knock3");
    this.saveStats(st);
  }

  /* ----------------------------- teardown ----------------------------- */

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    if (this.pendingLock !== null) clearTimeout(this.pendingLock);
    this.detachInput?.();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.audio.dispose();
    this.fx.dispose();
    this.vfx.dispose(this.scene);
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          for (const key of Object.keys(m)) {
            const v = (m as unknown as Record<string, unknown>)[key];
            if (v instanceof THREE.Texture) v.dispose();
          }
          m.dispose();
        }
      }
    });
    this.renderer.dispose();
  }
}
