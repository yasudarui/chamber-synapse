# chamber-synapse

OpenChamber 里的会话地图。卡片是这个项目里真实的会话，线是 OpenChamber 记下的 `parentId`。点卡片打开那条会话，下面的追问发进当前会话。

会话菜单里的 **在地图上打开** 会把那条会话的消息画成回合。OpenChamber 不提供「从扩展里新开一条分叉」，所以这里没有虚线分支。

## 安装

OpenChamber → **设置 → 扩展**，填仓库地址：

```text
https://github.com/yasudarui/chamber-synapse
```

批准 **会话** 和 **发送消息**。右侧栏出现 Synapse，会话列表上方的页面菜单里也能全屏打开。需要 OpenChamber 2.8 或更新。

## 开发

```bash
npm install
npm run build:panel
```

`panel/main.js` 要提交。OpenChamber 不会在安装时编译 TypeScript。
