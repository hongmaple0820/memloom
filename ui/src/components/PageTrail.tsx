import { Icon } from "./Icon.js";

export interface TrailCrumb {
  label: string;
  onClick?: () => void;
}

export function PageTrail(props: { items: TrailCrumb[] }) {
  if (!props.items.length) return null;
  return (
    <nav class="page-trail" aria-label="Breadcrumb">
      {props.items.map((item, idx) => (
        <span key={`${item.label}-${idx}`} class="row" style={{ gap: "4px" }}>
          {idx > 0 && <Icon name="chevronRight" size={11} />}
          {item.onClick ? (
            <button type="button" onClick={item.onClick}>
              {item.label}
            </button>
          ) : (
            <span>{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
