# chamber-synapse

OpenChamber 用的会话地图。交互照 [dsh-synapse](https://github.com/liangmianya/dsh-synapse)：平移缩放、拖卡片并记住位置、实线追问、虚线分支、折叠、聚焦、右侧阅读栏。

这不是装进 OpenChamber 进程里的插件。OpenChamber 没有对外的会话分叉 API，所以这份代码是本地投影：示例会话写在 `src/lib/synapse/seed.ts`，你之后改的结论和坐标存在浏览器 `localStorage`（键 `chamber-synapse-v1`）。

顶栏可以切到 Cursor 那张图，方便对照。默认打开 Chamber。

## 运行

```bash
npm install
npm run dev
```

浏览器打开终端里打印的地址。

## 和 dsh-synapse 的差别

dsh-synapse 的性能在源码里，不在功能列表上：视野网格、正文 LRU、按视野拉正文、缩放时短预览。那些预算绑在 DSH Host 上。这里没有 Host，卡片是本地数据，一次渲染当前工作区里可见的回合。
