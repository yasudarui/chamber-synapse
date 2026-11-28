# chamber-synapse

OpenCode Desktop 的会话地图侧栏。装上之后，会话旁边多一个 **Synapse** 页，可以平移、缩放、拖卡片、追问（实线）和开分支（虚线）。

这是 OpenCode 的 GUI 插件（`./gui-experimental`），不是独立网页。OpenChamber 桌面如果加载同一份 OpenCode 插件，也会带上这个面板。

## 安装

```bash
opencode plugin add github:yasudarui/chamber-synapse
```

然后重启 OpenCode Desktop。打开一个会话，侧栏里点 Synapse。

本地目录也可以写进 `~/.config/opencode/opencode.json`：

```json
{
  "plugins": ["github:yasudarui/chamber-synapse"]
}
```

## 它存什么

卡片位置和你写下的结论在这台机器的 `localStorage`（键 `chamber-synapse-v1`）。它不改 OpenCode 的会话正文。

## 开发

```bash
npm install
npm run build
```

`npm run build` 用 `@opencode/plugin/gui` 打出 `dist/gui-experimental.cjs`。这个文件要在仓库里，`opencode plugin add` 才会加载。
