import type { Category } from "@/convex/lib/constants";

/** Visual identity per category: an emoji glyph and a soft tile color. */
export const CATEGORY_STYLE: Record<Category, { glyph: string; tile: string }> = {
  "power tools": { glyph: "🔌", tile: "bg-amber-100" },
  "hand tools": { glyph: "🔨", tile: "bg-orange-100" },
  garden: { glyph: "🌿", tile: "bg-lime-100" },
  kitchen: { glyph: "🥣", tile: "bg-rose-100" },
  camping: { glyph: "⛺", tile: "bg-teal-100" },
  cleaning: { glyph: "🧽", tile: "bg-sky-100" },
  sports: { glyph: "🏸", tile: "bg-violet-100" },
  other: { glyph: "📦", tile: "bg-stone-200" },
};

export function categoryStyle(category: string | undefined) {
  return CATEGORY_STYLE[(category ?? "other") as Category] ?? CATEGORY_STYLE.other;
}
