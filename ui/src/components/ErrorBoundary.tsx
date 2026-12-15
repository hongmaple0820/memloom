import { Component, type ComponentChildren } from "preact";
import type { TranslatorFn } from "../api/client.js";
import { Icon } from "./Icon.js";

interface Props {
  resetKey: string;
  t: TranslatorFn;
  onReload?: () => Promise<void> | void;
  children: ComponentChildren;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidUpdate(prevProps: Props): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error): void {
    try {
      console.error("[Memloom Studio ErrorBoundary]", error);
    } catch {
      // ignore console issues in sandboxed hosts
    }
  }

  render() {
    if (this.state.error) {
      const { t } = this.props;
      return (
        <div class="view-shell">
          <div class="view-scroll">
            <div class="panel error-boundary-card" role="alert">
              <div class="row" style={{ gap: "10px", marginBottom: "8px" }}>
                <span class="chip chip-danger">
                  <Icon name="alert" size={14} />
                  <span>{t("errBoundaryTitle")}</span>
                </span>
              </div>
              <p style={{ margin: "0 0 12px", color: "var(--ink-2)", fontSize: "13px" }}>
                {t("errBoundarySub")}
              </p>
              <pre class="prompt-box" style={{ maxHeight: "140px", marginBottom: "14px" }}>
                {this.state.error.message || String(this.state.error)}
              </pre>
              <div class="row" style={{ gap: "8px" }}>
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  onClick={() => this.setState({ error: null })}
                >
                  <Icon name="rotateCcw" size={13} />
                  <span>{t("errBoundaryReset")}</span>
                </button>
                {this.props.onReload && (
                  <button
                    type="button"
                    class="btn btn-sm"
                    onClick={() => {
                      this.setState({ error: null });
                      void this.props.onReload?.();
                    }}
                  >
                    <Icon name="refresh" size={13} />
                    <span>{t("errBoundaryReload")}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
