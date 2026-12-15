/**
 * Clean product visual: initials on a soft tinted tile.
 * Replaces the old oversized emoji-on-gradient art. Tint is derived
 * deterministically from the product name so it is stable per product.
 */
const TINTS = [
  "bg-emerald-50 text-emerald-800",
  "bg-teal-50 text-teal-800",
  "bg-sky-50 text-sky-800",
  "bg-indigo-50 text-indigo-800",
  "bg-violet-50 text-violet-800",
  "bg-rose-50 text-rose-800",
  "bg-amber-50 text-amber-800",
  "bg-lime-50 text-lime-800",
];

export function initials(name: string): string {
  const words = name.replace(/[^a-zA-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "DS";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function tintFor(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}

export default function ProductTile({
  name, size = "md", className = "",
}: { name: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const dims =
    size === "lg" ? "h-24 w-24 rounded-3xl text-4xl" :
    size === "sm" ? "h-11 w-11 rounded-xl text-sm" :
    "h-16 w-16 rounded-2xl text-xl";
  return (
    <span aria-hidden="true"
      className={`grid shrink-0 place-items-center font-bold tracking-tight ${dims} ${tintFor(name)} ${className}`}>
      {initials(name)}
    </span>
  );
}
