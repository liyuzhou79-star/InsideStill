# 素材审计与缺失素材说明

本仓库的素材逐项核对过来源与许可证，完整名单见
[ATTRIBUTION.md](ATTRIBUTION.md)。结论分三类：

## 随仓库分发

- **CC0**：Poly Haven 全部模型与贴图（家具、酒桶、木箱、垃圾桶、
  收音机、撬杠、酒瓶、吊灯、垃圾袋、轮椅、油灯、货架、烛台等）、
  ambientCG 木板贴图、Kenney 十字架与音效、OpenGameArt 的
  Death Book / Set of Stairs / 羊皮纸 / 浓雾 / 烟雾粒子 / 鬼呼吸 /
  恐怖惊吓音、Freesound 的尖叫 / 喘气 / 心跳 / 垃圾桶声 / 滴水声、
  Wikimedia 婴儿哭声。CC0 可自由再分发。
- **CC-BY**（署名在 ATTRIBUTION.md）：Old Key（Meerschaum Digital）、
  血迹贴花 splat_1..7（johndh，CC-BY 3.0）、BGM 钢琴采样
  Salamander Grand Piano（CC-BY 3.0）、环境音乐 Darkest Child
  （Kevin MacLeod，CC-BY 4.0）。CC-BY 允许再分发，须保留署名。
- **SIL OFL 1.1**：标题字体香萃潮汐宋（子集化），OFL 允许随软件分发。
- **公有领域**：1938 年广播剧片段（收音机事件）。
- **原创**：全部代码、地图与关卡排布、开场血字图层、游戏图标。

## 不随仓库分发（自行下载放回）

以下两份原文件不进仓库，克隆后请自行取得并放回对应路径，
否则对应画面会缺失：

| 素材 | 放回路径 | 取得方式 | 原因 |
|---|---|---|---|
| 女鬼模型 Ghost Woman in White Dress | `Assets/Models/GhostWoman/scene.glb` | https://mint.gg/free-3d-models/ghost-woman-in-white-dress | 来源页标注 CC0，但出处无法独立核实，谨慎起见不二次分发原文件 |
| Unity 官方图标 | `Assets/Resources/Intro/unity-icon.png` | Unity 编辑器安装目录自带图标文件 | 商标素材，不随开源仓库分发 |

## 说明

- 仓库不含任何签名密钥、密码或令牌；构建 Android 包请使用自己的签名。
- `Library/`、`Temp/`、`Logs/`、`UserSettings/` 等 Unity 生成目录
  不进仓库，见 `.gitignore`。
