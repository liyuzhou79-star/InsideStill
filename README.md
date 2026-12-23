<p align="center">
  <img src="docs/tuxun-fullname.svg" width="420" alt="Tuxun">
</p>

<h1 align="center">静谧之中</h1>
<p align="center"><b>Inside, Still</b></p>
<p align="center">你逃出来了，她还在里面。</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-AGPL--3.0-red" alt="AGPL-3.0">
  <img src="https://img.shields.io/badge/Unity-6-black" alt="Unity 6">
  <img src="https://img.shields.io/badge/platform-Android-green" alt="Android">
  <a href="https://github.com/liyuzhou79-star/InsideStill/releases/latest"><img src="https://img.shields.io/github/v/release/liyuzhou79-star/InsideStill?color=darkred" alt="Latest release"></a>
</p>

<p align="center">
  <img src="docs/promo-1-ghost-corridor.png" width="100%" alt="她站在走廊尽头">
</p>

---

《静谧之中》是一款原创的第一人称恐怖逃脱游戏。你被困在一座两层地窖里，
要在她找到你之前，找齐散落的 **8 本书**，用钥匙打开锁住的房间，
拿撬杠撬开封死出口大门的两块木板，逃出去。

她一直在里面游荡。她会听声、会开门、会下到负二楼检查。
你的脚步声她听不见——但你碰倒的东西，她听得见，多远都听得见，
而且会以追击的速度赶来。

## 下载

最新正式版在 [Releases](https://github.com/liyuzhou79-star/InsideStill/releases/latest)，
下载 APK 后在 Android 手机上安装即可。仓库里只保留最新一个 Release。

## 玩法

- **找书与钥匙**：8 本书散落在两层地窖中（负一楼 7 本、负二楼 1 本），
  钥匙打开上锁的房间。6 套手动排布的刷新预设轮换，每局路线都不同，
  又不会把钥匙锁进打不开的房间。
- **撬开出口**：生锈的撬杠藏在负二楼。出口大门被两块木板钉死，
  每块木板左右各一颗螺丝，要一颗一颗撬掉；木板掉地的声音，她听得见。
- **躲她**：柜子可以躲，但她亲眼看见你钻进去，就会直接拉开柜门。
  贴着柜门听呼吸时，记得屏住气。
- **声音**：推倒垃圾桶、收音机响起、丢下撬杠、撬螺丝、木板掉地，
  这些声音她全都听得见。开门、开抽屉、躲进柜子，她听不见。
- **十字架**：藏在没上锁房间的架子、柜子或箱子里。被抓时它替你晕过去一次——
  醒来后，血丝会留在你眼角，整条命都甩不掉。
- **手绘地图**：羊皮纸上只画你走过的地方；负二楼桌上的纸会补全那一层的地图。
- **逃出去之后**：爬上楼梯，是黑透了的枯林。沿路走，走到那汪发白光的泉边。

难度分简单 / 普通 / 困难 / 极难，差别在命数与她的追击速度。
她失去你的踪迹后，还会在一段时间内知道你往哪跑。

## 模式

| 模式 | 玩法 |
|---|---|
| 普通 | 她在地窖里巡逻、听声、追人。找齐 8 本书，逃出去 |
| 回头模式 | 她不巡逻。走着走着回头，她可能就站在你身后——立刻移开视线，盯太久会死 |
| 噩梦模式 | 难度不变，场景更恐怖：墙壁与地面大面积是血。由玩家自己开启 |
| 双重恐惧 | 两只一模一样的她，全图各自游荡，听到声音一起赶来 |
| 工坊 · 联机 | 局域网联机，真人扮演她，与找书逃命的人对抗。**正在制作中**，尚未随正式版发布 |

## 截图

<p align="center">
  <img src="docs/promo-2-blood-room.png" width="100%" alt="噩梦模式的血房间">
</p>
<p align="center"><i>噩梦模式：血漫过墙与地面。</i></p>

<p align="center">
  <img src="docs/promo-3-trashbags.png" width="100%" alt="走廊角落的黑垃圾袋">
</p>
<p align="center"><i>手电照到的地方，才是真的。</i></p>

<p align="center">
  <img src="docs/icon.webp" width="180" alt="静谧之中图标">
</p>

## 名字

游戏名随系统语言切换：

| 语言 | 名字 |
|---|---|
| 中文 | 静谧之中 |
| English | Inside, Still |
| 日本語 | 静寂の中に |
| 한국어 | 고요 속에 |
| Русский | В тишине |
| Deutsch | In der Stille |
| Français | Dans le silence |
| Español | En el silencio |
| Português | No silêncio |

## 构建

Unity 6 项目，打开本仓库根目录即可。场景在 `Assets/Scenes/`，
代码在 `Assets/Scripts/`，Android 为目标平台。

有两份素材因许可证 / 商标原因不随仓库分发原文件，克隆后按
[ASSETS.md](ASSETS.md) 的链接自行下载放回对应路径即可；
其余素材全部随仓提供，来源与许可证见 [ATTRIBUTION.md](ATTRIBUTION.md)。

品牌标志：[docs/tuxun-fullname.svg](docs/tuxun-fullname.svg) 与
[docs/tuxun-tx.svg](docs/tuxun-tx.svg)。

## 致谢

游戏里每一件家具、每一段声音，都来自愿意把作品免费分享出来的人：
Poly Haven、ambientCG、Kenney、OpenGameArt 与 Freesound 上的各位作者，
以及 Kevin MacLeod、Salamander Grand Piano 的采样。
素材以 CC0 为主，CC-BY / OFL 的完整名单见 [ATTRIBUTION.md](ATTRIBUTION.md)。

## 许可证

代码以 [AGPL-3.0](LICENSE) 开源。第三方素材各自遵循其原许可证
（CC0 / CC-BY / OFL / 公有领域），见 [ATTRIBUTION.md](ATTRIBUTION.md)。
使用或再分发时，请勿违背相应协议。

贡献者：liyuzhou79-star、museai

---

*她还在等。别让她等太久，也别让她找到你。*
