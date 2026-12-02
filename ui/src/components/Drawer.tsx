import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import { Icon } from "./Icon.js";
import { PageTrail, type TrailCrumb } from "./PageTrail.js";

export function Drawer(props: {
  open: boolean;
  title: string;
  trail?: TrailCrumb[];
  onClose: () => void;
  children: ComponentChildren;
}) {
  useEffect(() => {
    if (!props.open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.open, props.onClose]);

  if (!props.open) return null;

  return (
    <div
      class="drawer-backdrop"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) props.onClose();
      }}
    >
      <div class="drawer-panel" role="dialog" aria-modal="true" aria-label={props.title}>
        <div class="drawer-head">
          <div style={{ minWidth: 0 }}>
            {props.trail && props.trail.length > 0 && <PageTrail items={props.trail} />}
            <h2>{props.title}</h2>
          </div>
          <button type="button" class="btn btn-sm" onClick={props.onClose} aria-label="Close">
            <Icon name="x" size={14} />
          </button>
        </div>
        <div class="drawer-body">{props.children}</div>
      </div>
    </div>
  );
}
