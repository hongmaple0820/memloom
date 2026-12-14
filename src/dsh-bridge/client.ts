import { createElement, useEffect, useRef, useState } from "react";
import { createDshBridgeMessageHandler } from "./bridge-core.js";
import { DSH_MEMLOOM_CHANNEL, DSH_MEMLOOM_PANEL_ID, type ClientConnectionHandle, type DshClientContext } from "./dsh-types.js";

export const name = "dsh-memloom-client";
export const inject = ["slots", "connection", "layout"];

function MemloomSidebarIcon(props: { size?: number }) {
  const size = typeof props?.size === "number" ? props.size : 16;
  return createElement(
    "svg",
    {
      viewBox: "0 0 28 28",
      width: size,
      height: size,
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 2,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "data-dsh-plugin": "@hongmaple0820/dsh-memloom",
      "data-dsh-part": "sidebar-icon",
    },
    createElement("rect", { x: 2, y: 2, width: 24, height: 24, rx: 7, strokeWidth: 1.8 }),
    createElement("path", { d: "M6.5 9.5 C11 9.5, 11 14, 14 14 C17 14, 17 9.5, 21.5 9.5" }),
    createElement("path", { d: "M6.5 18.5 C11 18.5, 11 14, 14 14 C17 14, 17 18.5, 21.5 18.5" }),
    createElement("circle", { cx: 14, cy: 14, r: 2.4, fill: "currentColor", stroke: "none" }),
  );
}

interface HtmlState {
  loading: boolean;
  html: string;
  token: string;
  error: string;
}

function MemloomDshPanel(props: { connection: ClientConnectionHandle }) {
  const { connection } = props;
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [state, setState] = useState<HtmlState>({
    loading: true,
    html: "",
    token: "",
    error: "",
  });

  useEffect(() => {
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: "" }));
    void connection.rpc
      .call(DSH_MEMLOOM_CHANNEL, "html", {})
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          setState({ loading: false, html: "", token: "", error: res.error?.message || "Failed to load Memloom Studio" });
          return;
        }
        const val = (res.value && typeof res.value === "object" ? res.value : {}) as {
          html?: string;
          token?: string;
        };
        if (!val.html || !val.token) {
          setState({ loading: false, html: "", token: "", error: "Empty Memloom Studio payload" });
          return;
        }
        setState({ loading: false, html: val.html, token: val.token, error: "" });
      })
      .catch((err) => {
        if (!cancelled) setState({ loading: false, html: "", token: "", error: String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [connection, reloadTick]);

  useEffect(() => {
    if (!state.token) return;
    const handler = createDshBridgeMessageHandler(connection, state.token, (msg) => {
      iframeRef.current?.contentWindow?.postMessage(msg, "*");
    });
    const onMessage = (ev: MessageEvent) => {
      if (ev.source !== iframeRef.current?.contentWindow) return;
      void handler(ev.data);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [connection, state.token]);

  if (state.loading) {
    return createElement(
      "div",
      {
        style: {
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "13px",
          opacity: 0.75,
        },
      },
      "Loading Memloom Studio...",
    );
  }

  if (state.error || !state.html) {
    return createElement(
      "div",
      {
        style: {
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "10px",
          padding: "24px",
          textAlign: "center",
          fontSize: "13px",
        },
      },
      createElement("div", null, state.error || "Unable to render inline Memloom Studio."),
      createElement(
        "div",
        { style: { display: "flex", gap: "8px" } },
        createElement(
          "button",
          {
            type: "button",
            onClick: () => setReloadTick((n) => n + 1),
            style: { padding: "6px 12px", borderRadius: "6px", cursor: "pointer" },
          },
          "Retry",
        ),
        createElement(
          "button",
          {
            type: "button",
            onClick: () => {
              void connection.rpc.call(DSH_MEMLOOM_CHANNEL, "open-browser", { openBrowser: true });
            },
            style: { padding: "6px 12px", borderRadius: "6px", cursor: "pointer" },
          },
          "Open in Browser",
        ),
      ),
    );
  }

  return createElement("iframe", {
    ref: iframeRef,
    title: "Memloom Studio",
    srcDoc: state.html,
    sandbox: "allow-scripts allow-forms allow-downloads",
    "data-dsh-plugin": "@hongmaple0820/dsh-memloom",
    "data-dsh-part": "mnemon-view",
    style: { width: "100%", height: "100%", border: 0, display: "block", background: "transparent" },
  });
}

/**
 * Cordis 前端壳入口：向 DSH `sidebar.panellist` 注册侧边栏图标并在主视图区以零冗余 UI 承载 Memloom Studio。
 */
export function apply(ctx: DshClientContext): () => void {
  const stopNative = ctx.slots.inject("main", () =>
    ctx.slots.inject("sidebar.panellist", () => {
      const stopMain = ctx.slots.register(
        {
          name: "main",
          key: DSH_MEMLOOM_PANEL_ID,
          inject: () => ({ connection: ctx.connection }),
        },
        MemloomDshPanel,
      );
      let stopIcon: (() => void) | undefined;
      try {
        stopIcon = ctx.slots.register(
          {
            name: "sidebar.panellist",
            id: DSH_MEMLOOM_PANEL_ID,
            order: 31,
            label: () => "Memloom",
          },
          MemloomSidebarIcon,
        );
      } catch (err) {
        stopIcon?.();
        stopMain();
        throw err;
      }
      return () => {
        stopIcon?.();
        stopMain();
      };
    }),
  );
  return () => stopNative();
}
