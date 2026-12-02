export function Switch(props: {
  checked: boolean;
  disabled?: boolean;
  label?: string;
  onChange: () => void;
}) {
  return (
    <div
      class="switch-wrap"
      onClick={(ev) => {
        ev.stopPropagation();
        if (!props.disabled) props.onChange();
      }}
    >
      {props.label && <span class="mono">{props.label}</span>}
      <button
        type="button"
        role="switch"
        aria-checked={props.checked}
        disabled={props.disabled}
        class={`switch-btn ${props.checked ? "on" : ""}`}
      >
        <span class="switch-knob" />
      </button>
    </div>
  );
}
