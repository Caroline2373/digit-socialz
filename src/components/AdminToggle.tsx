"use client";
export default function AdminToggle({ checked, onChange, label, help, disabled }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; help?: string; disabled?: boolean;
}) {
  return (
    <div className="admin-toggle-row">
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold text-cream">{label}</span>
        {help && <span className="admin-help block">{help}</span>}
      </span>
      <span className={`admin-toggle-state ${checked ? "is-on" : ""}`}>{checked ? "ON" : "OFF"}</span>
      <button type="button" role="switch" aria-checked={checked} aria-label={`${label}: ${checked ? "on" : "off"}`}
        disabled={disabled} onClick={() => onChange(!checked)} className={`admin-switch ${checked ? "is-on" : ""}`}>
        <span />
      </button>
    </div>
  );
}
