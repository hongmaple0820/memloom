import { useEffect, useState } from "preact/hooks";
import type { TranslatorFn } from "../api/client.js";
import { Icon } from "./Icon.js";

export function ConfirmButton(props: {
  label: string;
  t: TranslatorFn;
  busy?: boolean;
  className?: string;
  onConfirm: () => Promise<void> | void;
}) {
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), 3500);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  return (
    <button
      type="button"
      disabled={props.busy}
      class={`btn btn-danger btn-sm ${confirming ? "confirming" : ""} ${props.busy ? "is-loading" : ""} ${props.className || ""}`.trim()}
      onClick={() => {
        if (!confirming) {
          setConfirming(true);
          return;
        }
        setConfirming(false);
        void props.onConfirm();
      }}
    >
      <Icon name={confirming ? "alert" : "trash"} size={12} />
      <span>{confirming ? props.t("btnConfirmDelete") : props.label}</span>
    </button>
  );
}
