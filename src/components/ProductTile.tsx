/**
 * Vibrant brand tile: product initials on a rich gradient.
 * Deterministic per product name so colours stay stable.
 */
const GRADIENTS = [
  "from-orange-500 via-flame-500 to-amber-400",
  "from-rose-500 via-orange-500 to-amber-400",
  "from-violet-600 via-fuchsia-500 to-orange-400",
  "from-sky-500 via-blue-600 to-violet-600",
  "from-emerald-500 via-teal-500 to-sky-500",
  "from-fuchsia-600 via-pink-500 to-orange-400",
  "from-amber-500 via-orange-600 to-red-500",
  "from-indigo-500 via-violet-600 to-fuchsia-500",
];

export function initials(name: string): string {
  const words = name.replace(/[^a-zA-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "DS";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function gradientFor(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return GRADIENTS[h % GRADIENTS.length];
}

/** Back-compat alias (older imports). */
export const tintFor = gradientFor;

export default function ProductTile({
  name, size = "md", className = "",
}: { name: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const dims =
    size === "lg" ? "h-24 w-24 rounded-xl text-4xl" :
    size === "sm" ? "h-10 w-10 rounded-md text-[13px]" :
    "h-14 w-14 rounded-lg text-lg";
  return (
    <span aria-hidden="true"
      className={`relative grid shrink-0 place-items-center overflow-hidden bg-gradient-to-br font-extrabold tracking-tight text-white shadow-card ring-1 ring-white/20 ${dims} ${gradientFor(name)} ${className}`}>
      <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_0%,rgba(255,255,255,.35),transparent_60%)]" />
      <span className="relative">{initials(name)}</span>
    </span>
  );
}
