import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { usePresence } from "../hooks/usePresence.js";
import { Icon } from "./Icon.js";

/**
 * Accessible Modal dialog with unified Escape-to-close, backdrop click,
 * and interruptible usePresence enter/exit motion.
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
  const onCloseRef = useRef(props.onClose);
  onCloseRef.current = props.onClose;
  const { mounted, state } = usePresence(props.open, 170);

  useLayoutEffect(() => {
    if (!props.open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        ev.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.open]);

  if (!mounted) return null;

  return (
    <div
      class="overlay"
      data-state={state}
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) props.onClose();
      }}
    >
      <div
        class={`modal-card ${props.wide ? "modal-card-wide" : ""}`}
        data-state={state}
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
