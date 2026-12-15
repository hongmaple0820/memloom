import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import { Icon } from "./Icon.js";

/**
 * Accessible Modal dialog with unified Escape-to-close and backdrop click handling.
 */
export function Modal(props: {
  open: boolean;
  title: string;
  wide?: boolean;
  onClose: () => void;
  headerRight?: ComponentChildren;
  footer?: ComponentChildren;
  children: ComponentChildren;
}) {
  useEffect(() => {
    if (!props.open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        props.onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.open, props.onClose]);

  if (!props.open) return null;

  return (
    <div
      class="overlay"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) props.onClose();
      }}
    >
      <div
        class={`modal-card ${props.wide ? "modal-card-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
      >
        <div class="modal-head">
          <h2>{props.title}</h2>
          <div class="row">
            {props.headerRight}
            <button type="button" class="btn btn-sm" onClick={props.onClose} aria-label="Close">
              <Icon name="x" size={14} />
            </button>
          </div>
        </div>
        {props.children}
        {props.footer && <div class="modal-foot">{props.footer}</div>}
      </div>
    </div>
  );
}
