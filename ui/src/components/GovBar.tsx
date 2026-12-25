import type { DashboardPayload } from "../../ui-helpers.js";
import type { TranslatorFn } from "../api/client.js";
import { Icon } from "./Icon.js";

export function GovBar(props: {
  data: DashboardPayload;
  t: TranslatorFn;
  connState: "live" | "reconnecting" | "offline";
  scopeName: string;
  activeSpaceName?: string;
  curPolicy: string;
  attentionCount: number;
  govBusy: string;
  onToggleNav: () => void;
  onReconnect: () => void;
  onOpenVersions: () => void;
  onOpenSync: () => void;
  onPolicyChange: (policy: string) => void;
  onRunSleep: () => void;
  onScanAntiRot: () => void;
  onRefresh: () => void;
}) {
  const { data, t, connState, govBusy } = props;
  const verSum = data.versionSummary;

  return (
    <div class="gov-bar-wrap">
      <div id="global-gov-bar" class="gov-bar">
        <div class="gov-left">
          <button
            type="button"
            class="btn btn-sm rail-mobile-toggle"
            aria-label="Toggle navigation"
            onClick={props.onToggleNav}
          >
            <Icon name="layers" size={14} />
          </button>
          <button
            type="button"
            class={`chip conn-btn ${connState === "live" ? "chip-ok" : connState === "reconnecting" ? "chip-warn" : "chip-danger"}`}
            title={t("connClickReconnect")}
            onClick={props.onReconnect}
          >
            <span class={`loop-dot ${connState === "reconnecting" ? "warn" : connState === "offline" ? "err" : ""}`} />
            <span>
              {connState === "live"
                ? t("connLive")
                : connState === "reconnecting"
                  ? t("connReconnecting")
                  : t("connOffline")}
            </span>
          </button>
          <button
            type="button"
            class={`ver-pill ${verSum?.hasAttention ? "attention" : ""}`}
            onClick={props.onOpenVersions}
          >
            <span>
              {verSum?.updateAvailable && verSum.remoteLatest
                ? `v${verSum.currentVersion} → v${verSum.remoteLatest}`
                : `v${verSum?.currentVersion || "5.1.0"}`}
            </span>
            {props.attentionCount > 0 && <span>· {props.attentionCount}</span>}
          </button>
          <button
            type="button"
            class="chip mono scope-pill"
            style={{ border: "1px solid var(--line-1)", cursor: "pointer", background: "var(--surface-1)" }}
            title={props.activeSpaceName ? `${data.storageScope?.effectiveRoot || ""} · ${props.activeSpaceName}` : data.storageScope?.effectiveRoot || ""}
            onClick={props.onOpenSync}
          >
            <span>{props.scopeName}</span>
          </button>
        </div>

        <div class="gov-right">
          <select
            class="rail-select compact"
            style={{ width: "auto" }}
            value={props.curPolicy}
            onChange={(e) => props.onPolicyChange((e.currentTarget as HTMLSelectElement).value)}
          >
            <option value="smart_gate">{t("policySmartGate")}</option>
            <option value="confirm_all">{t("policyConfirmAll")}</option>
            <option value="auto">{t("policyAuto")}</option>
            <option value="readonly">{t("policyReadonly")}</option>
          </select>
          <button type="button" class={`btn btn-soft btn-sm ${govBusy === "sleep" ? "is-loading" : ""}`} onClick={props.onRunSleep}>
            <Icon name="moon" size={13} />
            <span>{t("btnQuickSleep")}</span>
          </button>
          <button type="button" class={`btn btn-sm ${govBusy === "antirot" ? "is-loading" : ""}`} onClick={props.onScanAntiRot}>
            <Icon name="shield" size={13} />
            <span>{t("btnScanAntiRot")}</span>
          </button>
          <button
            type="button"
            class={`btn btn-sm ${govBusy === "refresh" ? "is-loading" : ""}`}
            aria-label={t("btnRefresh")}
            title={t("btnRefresh")}
            onClick={props.onRefresh}
          >
            <Icon name="refresh" size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}
