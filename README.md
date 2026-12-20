# 老屋惊魂

免费开源的第一人称恐怖逃脱游戏。你在一栋老屋里醒来，五天时间，找齐工具、逐道打开大门的锁，在她抓住你之前逃出去。

她听得见声音：跑步、掉东西、踩响地板都会把她引来。蹲着走最安静，柜子和床底是你的藏身处——但别被她看见你躲进去。

## 玩法

- **五天制**：被抓不会立刻结束，你会在下一天醒来，已开的锁和拿到的东西都保留；第 5 天被抓就是真失败。
- **物品开锁**：大门有三道锁，分别需要黄铜钥匙、断线钳和撬棍，散落在房子各处。
- **五套固定预设**：物品位置按五套预设轮换，路线可以背、可以练。
- **击倒不击杀**：武器只能把她打倒一段时间，她爬起来还会继续追。
- **触屏操作**：左侧虚拟摇杆移动，右侧拖动转视角，按钮开火、切换武器、手电、潜行和互动。建议横屏游玩。

## 下载

安卓安装包在 [Releases](https://github.com/liyuzhou79-star/TuxunLaowu/releases) 里，下载 APK 直接安装即可。

## 自己构建

需要 Node.js：

```bash
npm install
npm run build
```

构建产物是静态网页，可以用任意静态服务器打开，也可以套一个 WebView 壳打包成安卓应用。

## 许可证

本项目的修改与新增内容以 **AGPLv3** 发布，见 [LICENSE](LICENSE)。

游戏底子来自开源项目 Horror Granny（作者 Profexor），其代码以 MIT 许可证发布，版权声明保留如下：

> MIT License — Copyright (c) 2026 Profexor. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files, to deal in the Software without restriction, subject to the condition that the copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.

游戏内家具、武器、音效等素材来自 CC0 / CC-BY 授权来源，逐项出处与署名见源码中的 `public/assets/ATTRIBUTION.md`。

本游戏为原创致敬作品，角色、房子与素材均为自有或开源授权，与任何其他恐怖游戏无关。
