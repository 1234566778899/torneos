"use client";

import {
  Avatar,
  Button,
  Caption1,
  Divider,
  Dropdown,
  Input,
  makeStyles,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Option,
  Spinner,
  Text,
  tokens,
} from "@fluentui/react-components";
import {
  Alert20Regular, Building20Regular, CalendarLtr20Regular, ChevronDown20Regular, ClipboardTask20Regular, DataBarVertical20Regular,
  DocumentData20Regular, Gavel20Regular, Globe20Regular, Home20Regular, Megaphone20Regular, Money20Regular, Navigation20Regular,
  PeopleTeam20Regular, Person20Regular, QrCode20Regular, Search20Regular, Settings20Regular, ShieldPerson20Regular, SignOut20Regular,
  SportSoccer20Regular, TicketDiagonal20Regular, Trophy20Regular,
} from "@fluentui/react-icons";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "./AppContext";
import { ROLE_LABEL } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/client";

type NavItem = { href: string; label: string; icon: React.ReactElement; roles: string[] };

const ORG = ["organizador", "admin"];
const NAV: NavItem[] = [
  { href: "/panel", label: "Panel", icon: <Home20Regular />, roles: [...ORG, "tesorero", "arbitro", "controlador", "delegado"] },
  { href: "/torneos", label: "Torneos", icon: <Trophy20Regular />, roles: ORG },
  { href: "/inscripciones", label: "Inscripciones", icon: <ClipboardTask20Regular />, roles: ORG },
  { href: "/equipos", label: "Mis equipos", icon: <PeopleTeam20Regular />, roles: ["delegado"] },
  { href: "/fixture", label: "Fixture", icon: <CalendarLtr20Regular />, roles: ORG },
  { href: "/partidos", label: "Partidos", icon: <SportSoccer20Regular />, roles: [...ORG, "arbitro", "delegado"] },
  { href: "/clasificacion", label: "Clasificación", icon: <DataBarVertical20Regular />, roles: [...ORG, "arbitro"] },
  { href: "/disciplina", label: "Disciplina", icon: <Gavel20Regular />, roles: ORG },
  { href: "/disciplina/reclamaciones/nueva", label: "Reclamaciones", icon: <Gavel20Regular />, roles: ["delegado"] },
  { href: "/entradas", label: "Entradas", icon: <TicketDiagonal20Regular />, roles: [...ORG, "tesorero"] },
  { href: "/entradas/control", label: "Control de acceso", icon: <QrCode20Regular />, roles: [...ORG, "controlador"] },
  { href: "/finanzas", label: "Finanzas", icon: <Money20Regular />, roles: [...ORG, "tesorero"] },
  { href: "/comunicados", label: "Comunicados", icon: <Megaphone20Regular />, roles: ORG },
  { href: "/reportes", label: "Reportes", icon: <DocumentData20Regular />, roles: [...ORG, "tesorero"] },
  { href: "/organizacion", label: "Organización", icon: <Building20Regular />, roles: ["organizador"] },
  { href: "/historial", label: "Mi historial", icon: <Person20Regular />, roles: ["delegado"] },
  { href: "/admin", label: "Administración", icon: <ShieldPerson20Regular />, roles: ["admin"] },
  { href: "/portal", label: "Portal público", icon: <Globe20Regular />, roles: [...ORG, "tesorero", "arbitro", "controlador", "delegado"] },
];

const useStyles = makeStyles({
  root: { display: "grid", gridTemplateColumns: "232px 1fr", minHeight: "100vh", "@media (max-width: 860px)": { gridTemplateColumns: "1fr" } },
  side: {
    background: "#14243B", color: "#E8EEF7", display: "flex", flexDirection: "column", padding: "14px 10px", gap: "2px",
    position: "sticky", top: 0, height: "100vh", overflowY: "auto",
    "@media (max-width: 860px)": { position: "fixed", zIndex: 100, width: "260px", left: 0, transform: "translateX(-100%)", transition: "transform .2s" },
  },
  sideOpen: { "@media (max-width: 860px)": { transform: "translateX(0)" } },
  brand: { display: "flex", alignItems: "center", gap: "10px", padding: "4px 10px 14px", fontWeight: 700, fontSize: "18px", color: "#fff" },
  logo: { width: "30px", height: "30px", borderRadius: "8px", background: "#F2C94C", color: "#14243B", display: "grid", placeItems: "center", fontWeight: 800 },
  modLabel: { fontSize: "11px", letterSpacing: ".08em", color: "#8FA3C0", padding: "10px 10px 6px" },
  item: {
    display: "flex", alignItems: "center", gap: "10px", padding: "8px 10px", borderRadius: "6px", color: "#C9D5E6", fontSize: "14px",
    ":hover": { background: "rgba(255,255,255,.07)", color: "#fff" },
  },
  active: { background: "rgba(255,255,255,.12)", color: "#fff", fontWeight: 600, boxShadow: "inset 3px 0 0 #F2C94C" },
  top: {
    height: "56px", background: "#fff", borderBottom: `1px solid ${tokens.colorNeutralStroke2}`, display: "flex", alignItems: "center",
    gap: "12px", padding: "0 20px", position: "sticky", top: 0, zIndex: 50,
  },
  main: { padding: "24px 28px 48px", maxWidth: "1400px", width: "100%", "@media (max-width: 860px)": { padding: "16px" } },
  burger: { display: "none", "@media (max-width: 860px)": { display: "inline-flex" } },
  search: { flex: 1, maxWidth: "420px", "@media (max-width: 860px)": { display: "none" } },
});

export function Shell({ children }: { children: React.ReactNode }) {
  const s = useStyles();
  const app = useApp();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  if (!app.ready) return <div style={{ display: "grid", placeItems: "center", height: "100vh" }}><Spinner label="Cargando TorneoPro…" /></div>;

  const items = NAV.filter((n) => n.roles.includes(app.role));
  const ctxLabel = (c: (typeof app.contexts)[number]) =>
    c.kind === "member" ? `${c.org.name} · ${ROLE_LABEL[c.role]}` : c.kind === "admin" ? "TorneoPro (global) · Administrador plataforma" : "Mi cuenta · Delegado / Jugador";
  const activeHref = items.filter((i) => path === i.href || path.startsWith(i.href + "/")).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const isActive = (href: string) => href === activeHref;

  const logout = async () => {
    await supabaseBrowser().auth.signOut();
    router.replace("/login");
  };

  return (
    <div className={s.root}>
      <aside className={`${s.side} ${open ? s.sideOpen : ""}`}>
        <Link href="/panel" className={s.brand}><span className={s.logo}>T</span>TorneoPro</Link>
        <div className={s.modLabel}>MÓDULOS</div>
        {items.map((n) => (
          <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className={`${s.item} ${isActive(n.href) ? s.active : ""}`}>
            {n.icon}{n.label}
          </Link>
        ))}
        <div style={{ flex: 1 }} />
        <Divider style={{ opacity: 0.2, margin: "8px 0" }} />
        <Link href="/notificaciones" className={`${s.item} ${path === "/notificaciones" ? s.active : ""}`}><Alert20Regular />Notificaciones</Link>
        <Link href="/cuenta" className={`${s.item} ${path.startsWith("/cuenta") ? s.active : ""}`}><Settings20Regular />Mi cuenta</Link>
      </aside>

      <div style={{ minWidth: 0 }}>
        <header className={s.top}>
          <Button className={s.burger} appearance="subtle" icon={<Navigation20Regular />} onClick={() => setOpen(!open)} aria-label="Menú" />
          <Menu>
            <MenuTrigger disableButtonEnhancement>
              <Button appearance="subtle" icon={<ChevronDown20Regular />} iconPosition="after" style={{ maxWidth: 360 }}>
                <Text truncate wrap={false}>{app.ctx ? ctxLabel(app.ctx) : "—"}</Text>
              </Button>
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                {app.contexts.map((c) => (
                  <MenuItem key={c.key} onClick={() => { app.setCtxKey(c.key); router.push("/panel"); }}>{ctxLabel(c)}</MenuItem>
                ))}
                <Divider />
                <MenuItem onClick={() => router.push("/organizacion/nueva")}>+ Crear organización</MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>

          <form className={s.search} onSubmit={(e) => { e.preventDefault(); router.push(`/portal?q=${encodeURIComponent(q)}`); }}>
            <Input contentBefore={<Search20Regular />} placeholder="Buscar torneos, equipos, jugadores…" value={q} onChange={(_, d) => setQ(d.value)} style={{ width: "100%" }} />
          </form>
          <div style={{ flex: 1 }} />

          {app.tournaments.length > 0 && (
            <Dropdown
              value={app.tournament?.name ?? ""}
              selectedOptions={app.tournament ? [app.tournament.id] : []}
              onOptionSelect={(_, d) => d.optionValue && app.setTournamentId(d.optionValue)}
              style={{ minWidth: 220 }}
              aria-label="Torneo activo"
            >
              {app.tournaments.map((t) => <Option key={t.id} value={t.id}>{t.name}</Option>)}
            </Dropdown>
          )}

          <Menu>
            <MenuTrigger disableButtonEnhancement>
              <Button appearance="subtle" style={{ gap: 8 }}>
                <Avatar name={app.profile?.full_name || "Usuario"} size={28} color="colorful" />
                <span style={{ textAlign: "left", lineHeight: 1.1 }}>
                  <Text block size={300} weight="semibold">{app.profile?.full_name || app.profile?.email}</Text>
                  <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>{ROLE_LABEL[app.role]}</Caption1>
                </span>
              </Button>
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                <MenuItem icon={<Person20Regular />} onClick={() => router.push("/cuenta")}>Mi cuenta</MenuItem>
                <MenuItem icon={<TicketDiagonal20Regular />} onClick={() => router.push("/portal/mis-entradas")}>Mis entradas</MenuItem>
                <MenuItem icon={<SignOut20Regular />} onClick={logout}>Cerrar sesión</MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>
        </header>
        <main className={s.main}>{children}</main>
      </div>
    </div>
  );
}

/** Para páginas que requieren un torneo activo */
export function useTournamentOrNull() {
  return useApp().tournament;
}
