"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Membership, Org, Tournament } from "@/lib/types";

export type Profile = {
  id: string; full_name: string; email: string | null; phone: string | null; doc_type: string | null; doc_number: string | null;
  birth_date: string | null; locale: string | null; timezone: string | null; notify_prefs: Record<string, boolean>; is_platform_admin: boolean;
};

/** Un "contexto" = organización + rol con el que se trabaja (selector del encabezado). */
export type WorkContext =
  | { kind: "member"; key: string; role: string; org: Org; membership: Membership }
  | { kind: "admin"; key: "admin"; role: "admin"; org: null }
  | { kind: "personal"; key: "personal"; role: "delegado"; org: null };

type Ctx = {
  ready: boolean;
  userId: string | null;
  profile: Profile | null;
  contexts: WorkContext[];
  ctx: WorkContext | null;
  setCtxKey: (k: string) => void;
  role: string;
  org: Org | null;
  isOrgAdmin: boolean;
  tournaments: Tournament[];
  tournament: Tournament | null;
  setTournamentId: (id: string) => void;
  myTeamIds: string[];
  reload: () => Promise<void>;
  reloadTournaments: () => Promise<void>;
};

const AppCtx = createContext<Ctx | null>(null);

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp fuera de AppProvider");
  return c;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const supabase = supabaseBrowser();
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [ctxKey, setCtxKeyState] = useState<string | null>(null);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [tournamentId, setTournamentIdState] = useState<string | null>(null);
  const [myTeamIds, setMyTeamIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth.user?.id ?? null;
    setUserId(uid);
    if (!uid) { setReady(true); return; }
    await supabase.rpc("accept_invitations");
    const [{ data: p }, { data: ms }, { data: teams }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", uid).single(),
      supabase.from("memberships").select("*, organizations(*)").eq("user_id", uid).eq("status", "activo"),
      supabase.from("teams").select("id").eq("delegate_id", uid),
    ]);
    setProfile(p as Profile);
    setMemberships((ms ?? []) as Membership[]);
    setMyTeamIds((teams ?? []).map((t: { id: string }) => t.id));
    setReady(true);
  }, [supabase]);

  useEffect(() => {
    load();
    setCtxKeyState(localStorage.getItem("tp.ctx"));
    setTournamentIdState(localStorage.getItem("tp.tournament"));
  }, [load]);

  const contexts = useMemo<WorkContext[]>(() => {
    const list: WorkContext[] = memberships
      .filter((m) => m.organizations)
      .map((m) => ({ kind: "member" as const, key: m.id, role: m.role, org: m.organizations as Org, membership: m }));
    if (profile?.is_platform_admin) list.push({ kind: "admin", key: "admin", role: "admin", org: null });
    list.push({ kind: "personal", key: "personal", role: "delegado", org: null });
    return list;
  }, [memberships, profile]);

  const ctx = useMemo(() => contexts.find((c) => c.key === ctxKey) ?? contexts[0] ?? null, [contexts, ctxKey]);
  const org = ctx?.org ?? null;

  const loadTournaments = useCallback(async () => {
    if (!org) {
      if (ctx?.kind === "admin") {
        const { data } = await supabase.from("tournaments").select("*").order("created_at", { ascending: false }).limit(100);
        setTournaments((data ?? []) as Tournament[]);
      } else setTournaments([]);
      return;
    }
    const { data } = await supabase.from("tournaments").select("*").eq("org_id", org.id).order("created_at", { ascending: false });
    setTournaments((data ?? []) as Tournament[]);
  }, [org, ctx, supabase]);

  useEffect(() => { loadTournaments(); }, [loadTournaments]);

  const tournament = useMemo(() => {
    const active = tournaments.filter((t) => t.status !== "archivado");
    return tournaments.find((t) => t.id === tournamentId) ?? active[0] ?? tournaments[0] ?? null;
  }, [tournaments, tournamentId]);

  const value: Ctx = {
    ready, userId, profile, contexts, ctx,
    setCtxKey: (k) => { localStorage.setItem("tp.ctx", k); setCtxKeyState(k); },
    role: ctx?.role ?? "delegado",
    org,
    isOrgAdmin: ctx?.role === "organizador" || ctx?.role === "admin",
    tournaments, tournament,
    setTournamentId: (id) => { localStorage.setItem("tp.tournament", id); setTournamentIdState(id); },
    myTeamIds,
    reload: load,
    reloadTournaments: loadTournaments,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
