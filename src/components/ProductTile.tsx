/**
 * Brand tile: product initials on a flat solid colour.
 * Deterministic per product name so colours stay stable.
 * Solid only (round 3): gradients were the last GPU-painted
 * surfaces left; Chrome Android gets flat tiles everywhere.
 */
const SOLIDS = [
  "bg-flame-600",
  "bg-rose-600",
  "bg-violet-700",
  "bg-blue-700",
  "bg-teal-700",
  "bg-fuchsia-700",
  "bg-amber-600",
  "bg-indigo-700",
];

export function initials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "DS";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function solidFor(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SOLIDS[h % SOLIDS.length];
}

/** Back-compat aliases (older imports). */
export const tintFor = solidFor;
export const gradientFor = solidFor;

export default function ProductTile({
  name,
  size = "md",
  className = "",
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const dims =
    size === "lg"
      ? "h-24 w-24 rounded-xl text-4xl"
      : size === "sm"
        ? "h-10 w-10 rounded-md text-[13px]"
        : "h-14 w-14 rounded-lg text-lg";
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center font-extrabold tracking-tight text-white ${dims} ${solidFor(name)} ${className}`}
    >
      <span>{initials(name)}</span>
    </span>
  );
}
