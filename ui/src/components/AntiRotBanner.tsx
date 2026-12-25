import type { DashboardPayload } from "../../ui-helpers.js";
import { callServer, tAntiRotStatus, type TranslatorFn } from "../api/client.js";
import { Icon } from "./Icon.js";

export function AntiRotBanner(props: {
  alerts: NonNullable<DashboardPayload["antiRotAlerts"]>;
  t: TranslatorFn;
  spaceFilter: string;
  collapsed: boolean;
  govBusy: string;
  onSetBusy: (key: string) => void;
  onSetCollapsed: (next: boolean) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const { alerts, t, govBusy } = props;
  if (alerts.length === 0) return null;

  const healableCount = alerts.filter((a) => Object.keys(a.suggestedAnchors || {}).length > 0).length;
  const staleCount = alerts.filter((a) => a.rotStatus === "suspect_stale").length;

  const runBulk = async (op: "heal_all" | "ack_all") => {
    props.onSetBusy(op);
    try {
      const rep = await callServer("memloom_anti_rot", { op, spaceId: props.spaceFilter || undefined });
      props.onToast(
        op === "heal_all"
          ? t("toastHealedAll", { count: String(rep.healedCount ?? healableCount) })
          : t("toastAckedAll", { count: String(rep.acknowledgedCount ?? staleCount) }),
      );
      await props.onRefresh();
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      props.onSetBusy("");
    }
  };

  const actionButtons = (
    <div class="row">
      {healableCount > 0 && (
        <button type="button" class={`btn btn-primary btn-sm ${govBusy === "heal_all" ? "is-loading" : ""}`} onClick={() => void runBulk("heal_all")}>
          <Icon name="sparkles" size={12} />
          <span>{t("btnHealAll", { count: healableCount })}</span>
        </button>
      )}
      {staleCount > 0 && (
        <button type="button" class={`btn btn-sm ${govBusy === "ack_all" ? "is-loading" : ""}`} onClick={() => void runBulk("ack_all")}>
          <Icon name="check" size={12} />
          <span>{t("btnAckAll", { count: staleCount })}</span>
        </button>
      )}
      <button type="button" class="btn btn-sm" onClick={() => props.onSetCollapsed(!props.collapsed)}>
        {props.collapsed ? t("btnExpandAlerts", { count: alerts.length }) : t("btnCollapseAlerts")}
      </button>
    </div>
  );

  if (props.collapsed) {
    return (
      <div class="antirot-bar-wrap">
        <div class="antirot-collapsed">
          <span class="chip chip-danger">
            <Icon name="alert" size={12} />
            <span>{t("antiRotAlertTitle", { count: alerts.length })}</span>
          </span>
          {actionButtons}
        </div>
      </div>
    );
  }

  return (
    <div class="antirot-bar-wrap">
      <div class="antirot-bar">
        <div class="row" style={{ justifyContent: "space-between", marginBottom: "6px", flexWrap: "wrap", gap: "8px" }}>
          <div class="row" style={{ flexWrap: "wrap" }}>
            <span class="chip chip-danger"><Icon name="alert" size={12} /> <span>{t("antiRotAlertTitle", { count: alerts.length })}</span></span>
            <span style={{ fontSize: "12px", color: "var(--ink-2)" }}>{t("antiRotAlertDesc")}</span>
          </div>
          {actionButtons}
        </div>
        <div class="antirot-list">
          {alerts.slice(0, 6).map((a) => (
            <div key={a.id} class="antirot-item">
              <div class="row" style={{ minWidth: 0, flex: 1, overflow: "hidden" }}>
                <span class="chip chip-danger">{tAntiRotStatus(t, a.rotStatus)}</span>
                <span class="mono">{a.brokenAnchors.join(", ") || a.brokenSymbols?.join(", ") || a.id}</span>
                <span style={{ fontSize: "12px", color: "var(--ink-2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {a.rotReason || a.title}
                </span>
              </div>
              <div class="row" style={{ flexShrink: 0 }}>
                {Object.keys(a.suggestedAnchors || {}).length > 0 && (
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    onClick={async () => {
                      try {
                        await callServer("memloom_anti_rot", { op: "heal", recordKind: a.recordKind, id: a.id });
                        props.onToast(t("toastHealed"));
                        await props.onRefresh();
                      } catch (err) {
                        props.onToast(String(err), true);
                      }
                    }}
                  >
                    <Icon name="sparkles" size={12} />
                    <span>{t("btnSelfHeal")}</span>
                  </button>
                )}
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={async () => {
                    try {
                      await callServer("memloom_anti_rot", { op: "ack", recordKind: a.recordKind, id: a.id });
                      props.onToast(t("toastAcked"));
                      await props.onRefresh();
                    } catch (err) {
                      props.onToast(String(err), true);
                    }
                  }}
                >
                  <Icon name="check" size={12} />
                  <span>{t("btnAckFresh")}</span>
                </button>
              </div>
            </div>
          ))}
          {alerts.length > 6 && (
            <div class="mono" style={{ fontSize: "11px", color: "var(--ink-3)", padding: "2px 4px" }}>
              {t("antiRotMoreAlerts", { count: alerts.length - 6 })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
