/**
 * Brand tile: product initials on a quiet raised panel with a
 * deterministic accent. Premium-fintech treatment — dark surface,
 * hairline border, coloured initials only (no saturated gradient
 * blocks, no glow/blur: Chrome Android safe).
 */
const ACCENTS = [
  "text-[#F97316]",
  "text-[#F5B544]",
  "text-[#34D399]",
  "text-[#7DD3FC]",
  "text-[#C4B5FD]",
  "text-[#FDA4AF]",
  "text-[#5EEAD4]",
  "text-[#FDBA74]",
];

/** Subtle dark washes for large tile panels (product hero, card art). */
const PANELS = [
  "bg-gradient-to-br from-[#2A1A0E] via-[#1E1917] to-[#161211]",
  "bg-gradient-to-br from-[#2A2110] via-[#1E1917] to-[#161211]",
  "bg-gradient-to-br from-[#12241C] via-[#1E1917] to-[#161211]",
  "bg-gradient-to-br from-[#12202B] via-[#1E1917] to-[#161211]",
  "bg-gradient-to-br from-[#201A2E] via-[#1E1917] to-[#161211]",
  "bg-gradient-to-br from-[#2A161C] via-[#1E1917] to-[#161211]",
  "bg-gradient-to-br from-[#102422] via-[#1E1917] to-[#161211]",
  "bg-gradient-to-br from-[#2A1E12] via-[#1E1917] to-[#161211]",
];

function hash(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export function initials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "DS";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function accentFor(name: string): string {
  return ACCENTS[hash(name) % ACCENTS.length];
}

export function solidFor(name: string): string {
  return PANELS[hash(name) % PANELS.length];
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
      ? "h-24 w-24 rounded-[16px] text-4xl"
      : size === "sm"
        ? "h-10 w-10 rounded-[10px] text-[13px]"
        : "h-14 w-14 rounded-[12px] text-lg";
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center border border-[#2A2320] bg-[#1E1917] font-display font-bold tracking-tight ${accentFor(name)} ${dims} ${className}`}
    >
      <span>{initials(name)}</span>
    </span>
  );
}
