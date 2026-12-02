import { ICON_PATHS, type IconName } from "../../ui-helpers.js";

export function Icon(props: { name: IconName; size?: number; className?: string }) {
  const size = props.size ?? 14;
  return (
    <svg
      class={`ml-ico ${props.className || ""}`.trim()}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICON_PATHS[props.name] }}
    />
  );
}
