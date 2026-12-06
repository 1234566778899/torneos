export const TZ = "America/Lima";

export function money(n: number | string | null | undefined, cur = "S/") {
  const v = Number(n ?? 0);
  return `${cur} ${v.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtDate(d?: string | null) {
  if (!d) return "—";
  const date = d.length === 10 ? new Date(d + "T12:00:00") : new Date(d);
  return date.toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: TZ });
}

export function fmtDateTime(d?: string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
}

export function fmtShort(d?: string | null) {
  if (!d) return "Sin fecha";
  return new Date(d).toLocaleString("es-PE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
}

export function fmtTime(d?: string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
}

/** valor para <input type="datetime-local"> en hora de Lima */
export function toLocalInput(d?: string | null) {
  if (!d) return "";
  const date = new Date(new Date(d).getTime() - 5 * 3600 * 1000);
  return date.toISOString().slice(0, 16);
}
/** de <input type="datetime-local"> (hora Lima) a ISO */
export function fromLocalInput(v: string) {
  if (!v) return null;
  return new Date(v + ":00-05:00").toISOString();
}

export function age(birth?: string | null) {
  if (!birth) return null;
  const b = new Date(birth + "T12:00:00");
  const n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
}

export function maskDoc(doc?: string | null) {
  if (!doc) return "—";
  return doc.slice(0, 4) + "••••";
}

export function slugify(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export const MODALITIES: Record<string, { label: string; sub: string; players: number; min: number; periods: number; duration: number; rest: number; roster: number; subs: number; bench: number }> = {
  F5: { label: "Fútbol 5", sub: "5 vs 5", players: 5, min: 3, periods: 2, duration: 20, rest: 5, roster: 12, subs: 99, bench: 7 },
  F6: { label: "Fútbol 6", sub: "6 vs 6", players: 6, min: 4, periods: 2, duration: 25, rest: 5, roster: 14, subs: 99, bench: 8 },
  F7: { label: "Fútbol 7", sub: "7 vs 7", players: 7, min: 5, periods: 2, duration: 30, rest: 10, roster: 16, subs: 99, bench: 9 },
  F8: { label: "Fútbol 8", sub: "8 vs 8", players: 8, min: 6, periods: 2, duration: 30, rest: 10, roster: 18, subs: 7, bench: 9 },
  F9: { label: "Fútbol 9", sub: "9 vs 9", players: 9, min: 6, periods: 2, duration: 35, rest: 10, roster: 20, subs: 7, bench: 9 },
  F11: { label: "Fútbol 11", sub: "11 vs 11", players: 11, min: 7, periods: 2, duration: 45, rest: 15, roster: 25, subs: 5, bench: 9 },
  FUTSAL: { label: "Futsal", sub: "5 vs 5 · sala", players: 5, min: 3, periods: 2, duration: 20, rest: 10, roster: 14, subs: 99, bench: 9 },
};

export const TIEBREAKERS: Record<string, string> = {
  h2h_pts: "Puntos en enfrentamiento directo",
  dg: "Diferencia de goles general",
  gf: "Goles a favor",
  h2h_dg: "Diferencia de goles en enfrentamiento directo",
  fair_play: "Menor número de tarjetas (fair play)",
  sorteo: "Sorteo",
};

export const ROLE_LABEL: Record<string, string> = {
  organizador: "Organizador",
  arbitro: "Árbitro",
  delegado: "Delegado",
  controlador: "Controlador",
  tesorero: "Tesorero",
  admin: "Administrador plataforma",
  jugador: "Jugador",
  publico: "Visitante",
};

export const STATUS_LABEL: Record<string, string> = {
  borrador: "Borrador", publicado: "Publicado", en_curso: "En curso", finalizado: "Finalizado", archivado: "Archivado", cancelado: "Cancelado",
  pendiente: "Pendiente", observada: "Observada", aprobada: "Aprobada", rechazada: "Rechazada", espera: "En espera", retirada: "Retirada", descalificada: "Descalificada",
  programado: "Programado", validado: "Validado", aplazado: "Aplazado", suspendido: "Suspendido", walkover: "Walkover",
  programada: "Programada", finalizada: "Finalizada",
  activa: "Activa", suspendida: "Suspendida", activo: "Activo", invitado: "Invitación enviada",
  vigente: "Vigente", alerta: "En alerta", cumplida: "Cumplida", reemplazada: "Reemplazada",
  en_revision: "En revisión", resuelta: "Resuelta", apelacion: "Apelación",
  en_venta: "En venta", pausado: "Pausado",
  confirmado: "Confirmado", reembolsado: "Reembolsado", cortesia: "Cortesía", reservado: "Reservado", expirado: "Expirado",
  valida: "Válida", usada: "Usada", anulada: "Anulada",
  por_confirmar: "Por confirmar", pagado: "Pagado", vencido: "Vencido",
  elegible: "Elegible", no_elegible: "No elegible", sancionado: "Sancionado",
  completos: "Completos", faltan: "Faltan documentos", revision: "En revisión",
  nuevo: "Nuevo", resuelto: "Resuelto", descartado: "Descartado",
  abierto: "Abierto", en_proceso: "En proceso", cerrado: "Cerrado",
  enviada: "Enviada", completada: "Completada", autorizada: "Autorizada",
};

export function label(s?: string | null) {
  if (!s) return "—";
  return STATUS_LABEL[s] ?? s;
}
