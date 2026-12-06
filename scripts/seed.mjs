// Datos de demostración. Uso: node --env-file=.env.local scripts/seed.mjs
// Usa la clave secreta SOLO en el servidor/local. Las credenciales generadas se guardan en .env.seed.local (ignorado por git).
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { writeFileSync, existsSync, readFileSync } from "node:fs";

const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };
const CRED = ".env.seed.local";
const creds = existsSync(CRED) ? Object.fromEntries(readFileSync(CRED, "utf8").split("\n").filter(Boolean).map((l) => l.split("="))) : {};

async function user(email, full_name, key) {
  const password = creds[key] ?? randomBytes(9).toString("base64url");
  creds[key] = password;
  const list = must(await s.auth.admin.listUsers({ perPage: 1000 }), "listUsers");
  let u = list.users.find((x) => x.email === email);
  if (!u) u = must(await s.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name } }), "createUser").user;
  else await s.auth.admin.updateUserById(u.id, { password });
  await s.from("profiles").upsert({ id: u.id, email, full_name });
  return u.id;
}

const org_ = await s.from("organizations").select("id").eq("slug", "liga-lurin").maybeSingle();
if (org_.data && process.argv.includes("--reset")) { must(await s.from("organizations").delete().eq("id", org_.data.id), "reset"); await s.from("teams").delete().is("org_id", null); }
else if (org_.data) { console.log("Ya existe la organización demo. Usa --reset para recrearla."); process.exit(0); }

const orgUser = await user("organizador@torneopro.test", "Rosa Quispe", "ORGANIZADOR_PASSWORD");
const refUser = await user("arbitro@torneopro.test", "Jorge Salas", "ARBITRO_PASSWORD");
const delUser = await user("delegado@torneopro.test", "Luis Huamán", "DELEGADO_PASSWORD");
await s.from("profiles").update({ is_platform_admin: true }).eq("id", orgUser);
writeFileSync(CRED, Object.entries({ ORGANIZADOR_EMAIL: "organizador@torneopro.test", ARBITRO_EMAIL: "arbitro@torneopro.test", DELEGADO_EMAIL: "delegado@torneopro.test", ...creds }).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");

const org = must(await s.from("organizations").insert({ name: "Liga Distrital de Lurín", slug: "liga-lurin", plan_id: "pro", created_by: orgUser }).select().single(), "org");
must(await s.from("memberships").insert([
  { org_id: org.id, user_id: orgUser, email: "organizador@torneopro.test", display_name: "Rosa Quispe", role: "organizador", status: "activo" },
  { org_id: org.id, user_id: refUser, email: "arbitro@torneopro.test", display_name: "Jorge Salas", role: "arbitro", referee_category: "Distrital", status: "activo" },
  { org_id: org.id, user_id: delUser, email: "delegado@torneopro.test", display_name: "Luis Huamán", role: "delegado", status: "activo" },
]), "memberships");
const venue = must(await s.from("venues").insert({ org_id: org.id, name: "Estadio Municipal de Lurín", address: "Av. San Pedro 120", fields: 2, capacity: 1200 }).select().single(), "venue");
const venue2 = must(await s.from("venues").insert({ org_id: org.id, name: "Complejo Julio C. Tello", fields: 1, capacity: 400 }).select().single(), "venue2");
const year = new Date().getFullYear();
const t = must(await s.from("tournaments").insert({ org_id: org.id, name: `Copa Lurín ${year}`, season: year, modality: "F11", status: "en_curso", start_date: new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10), end_date: new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10), description: "Torneo distrital de fútbol 11", published_at: new Date().toISOString(),
  config: { players_on_field: 11, min_players: 7, max_roster: 25, max_subs: 5, period_minutes: 45, periods: 2 } }).select().single(), "tournament");
const cat = must(await s.from("categories").insert({ tournament_id: t.id, name: "Libre", criterion: "Libre", slots: 8, fee: 300, fee_deadline: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10) }).select().single(), "category");
must(await s.from("regulations").insert({ tournament_id: t.id, version: 1, content: "Art. 1 · El torneo se juega en fase de grupos y eliminación directa.\nArt. 2 · Victoria 3 puntos, empate 1.\nArt. 34 · La alineación indebida se sanciona con la pérdida del partido 0-3.", changes: "Versión inicial" }), "regulation");
must(await s.from("discipline_rules").insert([{ tournament_id: t.id, condition: "3 amarillas acumuladas", consequence: "1 fecha de suspensión", yellow_threshold: 3, suspension_matches: 1 }, { tournament_id: t.id, condition: "Roja directa", consequence: "1 fecha de suspensión", suspension_matches: 1 }]), "rules");

const names = [["Defensor Lurín", "Lurín"], ["Sport Pachacámac", "Pachacámac"], ["Juventud Julio C. Tello", "Lurín"], ["Atlético San Bartolo", "San Bartolo"], ["Deportivo Villa Alejandro", "Lurín"], ["Unión Punta Hermosa", "Punta Hermosa"], ["Real Mamacona", "Lurín"], ["Club Las Palmas", "Lurín"]];
const teams = must(await s.from("teams").insert(names.map(([name, district], i) => ({ org_id: org.id, name, district, delegate_id: i === 0 ? delUser : null, contact_name: i === 0 ? "Luis Huamán" : null }))).select(), "teams");
must(await s.from("registrations").insert(teams.map((tm, i) => ({ tournament_id: t.id, category_id: cat.id, team_id: tm.id, status: "aprobada", fee_amount: 300, fee_status: i < 5 ? "pagado" : i === 5 ? "por_confirmar" : "pendiente", payment_ref: i === 5 ? "OP-88231" : null, payment_method: i === 5 ? "Yape / Plin" : null }))), "registrations");
const FIRST = ["Carlos", "Miguel", "José", "Luis", "Jorge", "Pedro", "Diego", "Renzo", "Kevin", "Bryan", "André"];
const LAST = ["Quispe", "Huamán", "Flores", "Rojas", "Torres", "Mendoza", "Chávez", "Vargas", "Ramos", "Castillo", "Paredes"];
const players = [];
teams.forEach((tm, ti) => FIRST.forEach((f, i) => players.push({ team_id: tm.id, doc_number: String(70000000 + ti * 100 + i), first_name: f, last_name: LAST[(i + ti) % LAST.length], birth_date: `${1995 + (i % 8)}-0${1 + (i % 9)}-15`, number: i + 1, position: i === 0 ? "Arquero" : i < 5 ? "Defensa" : i < 8 ? "Volante" : "Delantero", docs_status: "completos", eligibility: "elegible", docs: { dni: "demo", foto: "demo" } })));
const pl = must(await s.from("players").insert(players).select("id, team_id, number"), "players");

const phase = must(await s.from("phases").insert({ tournament_id: t.id, ord: 1, name: "Fase de grupos", format: "grupos", groups_count: 2, advance_per_group: 2, status: "en_curso" }).select().single(), "phase");
must(await s.from("phases").insert([{ tournament_id: t.id, ord: 2, name: "Semifinales", format: "eliminacion", penalties: true, extra_time: false }, { tournament_id: t.id, ord: 3, name: "Final", format: "final", penalties: true, extra_time: true }]), "ko phases");
const groups = { A: teams.slice(0, 4), B: teams.slice(4) };
must(await s.from("phase_teams").insert(Object.entries(groups).flatMap(([g, ts]) => ts.map((tm, i) => ({ phase_id: phase.id, team_id: tm.id, group_name: g, seed: i + 1 })))), "phase_teams");
const pairs = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];
const scores = [[2, 1], [0, 0], [3, 1], [1, 2], [1, 1], [0, 2], [2, 0], [1, 3]];
const matches = []; let n = 1, k = 0;
const day0 = Date.now() - 14 * 864e5;
for (let r = 0; r < 3; r++) for (const [g, ts] of Object.entries(groups)) for (const [a, b] of pairs[r]) {
  const when = new Date(day0 + r * 7 * 864e5); when.setUTCHours(20 + (n % 3), 0, 0, 0);
  const played = r < 2; const sc = scores[k++ % scores.length];
  matches.push({ tournament_id: t.id, phase_id: phase.id, code: `P-${String(n++).padStart(3, "0")}`, group_name: g, round: r + 1, home_team_id: ts[a].id, away_team_id: ts[b].id, scheduled_at: when.toISOString(), venue_id: n % 2 ? venue.id : venue2.id, field: "Cancha 1",
    referee_user_id: refUser, referee_name: "Jorge Salas", status: played ? "validado" : "programado", home_score: played ? sc[0] : null, away_score: played ? sc[1] : null, validated_at: played ? when.toISOString() : null });
}
const ms = must(await s.from("matches").insert(matches).select(), "matches");
// goles de los partidos jugados
const ev = [];
for (const m of ms.filter((x) => x.status === "validado")) {
  for (const [team, goals] of [[m.home_team_id, m.home_score], [m.away_team_id, m.away_score]]) {
    const tp = pl.filter((p) => p.team_id === team && p.number >= 8);
    for (let i = 0; i < goals; i++) ev.push({ match_id: m.id, team_id: team, player_id: tp[i % tp.length].id, assist_player_id: tp[(i + 1) % tp.length].id, type: "gol", minute: 10 + i * 23, period: i % 2 ? "2T" : "1T" });
  }
  const df = pl.find((p) => p.team_id === m.away_team_id && p.number === 3);
  ev.push({ match_id: m.id, team_id: m.away_team_id, player_id: df.id, type: "amarilla", minute: 55, period: "2T" });
}
must(await s.from("match_events").insert(ev), "events");
// partido de la 3.ª fecha en vivo (hoy)
const live = ms.find((m) => m.round === 3);
await s.from("matches").update({ scheduled_at: new Date().toISOString(), status: "en_curso", period: "1T", clock_started_at: new Date(Date.now() - 23 * 60000).toISOString(), home_score: 1, away_score: 0 }).eq("id", live.id);
await s.from("match_events").insert({ match_id: live.id, team_id: live.home_team_id, player_id: pl.find((p) => p.team_id === live.home_team_id && p.number === 9).id, type: "gol", minute: 17, period: "1T" });
// las demás de la 3.ª fecha en los próximos días
let d = 1; for (const m of ms.filter((x) => x.round === 3 && x.id !== live.id)) await s.from("matches").update({ scheduled_at: new Date(Date.now() + d++ * 864e5).toISOString() }).eq("id", m.id);

const next = ms.find((m) => m.round === 3 && m.id !== live.id);
const evt = must(await s.from("ticket_events").insert({ tournament_id: t.id, match_id: next.id, name: `${next.code} · ${teams.find((x) => x.id === next.home_team_id).name} vs ${teams.find((x) => x.id === next.away_team_id).name}`, capacity: 1200, status: "en_venta", sale_start: new Date().toISOString(), sale_end: new Date(Date.now() + 3 * 864e5).toISOString() }).select().single(), "ticket event");
must(await s.from("ticket_sectors").insert([{ event_id: evt.id, name: "Occidente", prefix: "OCC", price: 25, quota: 360, gate: "Puerta 2" }, { event_id: evt.id, name: "Oriente", prefix: "ORI", price: 15, quota: 480, gate: "Puerta 3" }, { event_id: evt.id, name: "Norte (popular)", prefix: "NOR", price: 10, quota: 360, gate: "Puerta 4" }]), "sectors");
must(await s.from("finance_movements").insert([
  ...teams.slice(0, 5).map((tm) => ({ org_id: org.id, tournament_id: t.id, date: new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10), concept: `Cuota inscripción · ${tm.name}`, type: "ingreso", category: "Inscripciones", amount: 300 })),
  { org_id: org.id, tournament_id: t.id, date: new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10), concept: "Arbitraje · fechas 1 y 2", type: "egreso", category: "Arbitraje", amount: 640 },
  { org_id: org.id, tournament_id: t.id, date: new Date(Date.now() - 9 * 864e5).toISOString().slice(0, 10), concept: "Alquiler de canchas", type: "egreso", category: "Canchas", amount: 400 },
]), "finance");
must(await s.from("announcements").insert({ org_id: org.id, tournament_id: t.id, title: "Bienvenidos a la Copa Lurín", body: "Se publicó el calendario de la fase de grupos. ¡Éxitos a todos los equipos!", audience: ["Público"], channels: ["Portal"], status: "publicado", published_at: new Date().toISOString() }), "announcement");
console.log("Listo. Credenciales en", CRED);
