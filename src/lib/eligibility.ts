import { age } from "./format";
import type { Category, Player } from "./types";

export const DOC_KEYS: { key: string; label: string; minorOnly?: boolean }[] = [
  { key: "dni", label: "DNI (anverso y reverso)" },
  { key: "foto", label: "Foto tamaño carné" },
  { key: "autorizacion", label: "Autorización firmada del responsable", minorOnly: true },
];

export function requiredDocs(p: Pick<Player, "birth_date">) {
  const a = age(p.birth_date);
  return DOC_KEYS.filter((d) => !d.minorOnly || (a !== null && a < 18));
}

export function docsStatus(p: Pick<Player, "birth_date" | "docs">): "completos" | "faltan" {
  return requiredDocs(p).every((d) => p.docs?.[d.key]) ? "completos" : "faltan";
}

export function missingDocs(p: Pick<Player, "birth_date" | "docs">) {
  return requiredDocs(p).filter((d) => !p.docs?.[d.key]).map((d) => d.label);
}

/** Elegibilidad de un jugador para una categoría (RF-04-07). */
export function eligibility(p: Player, cat?: Category | null, duplicateIn?: string | null): { status: string; reason?: string } {
  if (p.eligibility === "sancionado") return { status: "sancionado", reason: "Sanción vigente" };
  if (duplicateIn) return { status: "no_elegible", reason: `Duplicado (${duplicateIn})` };
  if (cat?.born_from && p.birth_date && p.birth_date < cat.born_from) return { status: "no_elegible", reason: "Fuera de la edad de la categoría" };
  if (cat?.born_to && p.birth_date && p.birth_date > cat.born_to) return { status: "no_elegible", reason: "Fuera de la edad de la categoría" };
  const a = age(p.birth_date);
  if (a !== null && a < 18 && !p.docs?.autorizacion) return { status: "no_elegible", reason: "Falta autorización · menor" };
  const miss = missingDocs(p);
  if (miss.length) return { status: "pendiente", reason: `Falta ${miss[0].split(" ")[0]}` };
  return { status: "elegible" };
}
