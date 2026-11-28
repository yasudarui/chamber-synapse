import { Panel, Plugin, type PanelTab } from "@opencode/plugin/gui";
import { onCleanup, onMount } from "solid-js";
import { mountMap } from "./panel-map";

const tab: PanelTab = {
  id: "map",
  title: "Synapse",
  pinned: true,
  closable: false,
  fallback: true,
};

function MapView() {
  let host: HTMLDivElement | undefined;
  onMount(() => {
    if (!host) return;
    const stop = mountMap(host);
    onCleanup(stop);
  });
  return <div ref={host} style={{ height: "100%", "min-height": "0" }} />;
}

export default Plugin.define({
  i18n: {
    en: { "panel.title": "Synapse" },
    "zh-CN": { "panel.title": "会话地图" },
  },
  setup(ctx) {
    ctx.add(Panel, {
      id: "map",
      region: "side",
      width: 440,
      mobile: {
        title: "Synapse",
        order: 40,
        kind: "tab",
        icon: "branch",
      },
      list: () => [tab],
      render: () => <MapView />,
    });
  },
});
