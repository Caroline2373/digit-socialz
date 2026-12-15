/**
 * Brand tile: product initials on a rich two-stop gradient.
 * Deterministic per product name so colours stay stable.
 * Small static gradients are safe on Chrome Android; the ghosting
 * culprits were viewport-size glow stacks and whole-page layers.
 */
const GRADIENTS = [
  "bg-gradient-to-br from-flame-500 to-flame-700",
  "bg-gradient-to-br from-rose-500 to-rose-700",
  "bg-gradient-to-br from-violet-500 to-violet-800",
  "bg-gradient-to-br from-blue-500 to-blue-800",
  "bg-gradient-to-br from-teal-500 to-teal-700",
  "bg-gradient-to-br from-fuchsia-500 to-fuchsia-800",
  "bg-gradient-to-br from-amber-500 to-amber-700",
  "bg-gradient-to-br from-indigo-500 to-indigo-800",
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
  return GRADIENTS[h % GRADIENTS.length];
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
      className={`grid shrink-0 place-items-center font-extrabold tracking-tight text-white shadow-card ${dims} ${solidFor(name)} ${className}`}
    >
      <span>{initials(name)}</span>
    </span>
  );
}
