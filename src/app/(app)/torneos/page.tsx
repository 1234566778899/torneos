"use client";

import { Button, Checkbox, Dropdown, Input, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Option } from "@fluentui/react-components";
import { MoreHorizontal20Regular, Search20Regular } from "@fluentui/react-icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useApp } from "@/components/AppContext";
import { DataTable, Info, PageHeader, Row, Section, StatusBadge, useNotify } from "@/components/ui";
import { MODALITIES, label } from "@/lib/format";
import { sb, useQuery } from "@/lib/hooks";
import { duplicateTournament } from "@/lib/tournament-actions";
import type { Tournament } from "@/lib/types";

type Row = Tournament & { categories: { name: string }[]; registrations: { status: string }[]; slots: number };

export default function TorneosPage() {
  const app = useApp();
  const router = useRouter();
  const notify = useNotify();
  const [q, setQ] = useState("");
  const [season, setSeason] = useState("Todas");
  const [status, setStatus] = useState("Todos");
  const [mod, setMod] = useState("Todas");
  const [archived, setArchived] = useState(false);

  const { data, reload } = useQuery(async () => {
    if (!app.org && app.role !== "admin") return { data: [], error: null };
    let qb = sb().from("tournaments").select("*, categories(name, slots), registrations(status)").order("created_at", { ascending: false });
    if (app.org) qb = qb.eq("org_id", app.org.id);
    return qb;
  }, [app.org?.id]);

  const rows = useMemo(() => ((data ?? []) as Row[]).filter((t) =>
    (archived || t.status !== "archivado") &&
    (!q || t.name.toLowerCase().includes(q.toLowerCase())) &&
    (season === "Todas" || String(t.season) === season) &&
    (status === "Todos" || t.status === status) &&
    (mod === "Todas" || t.modality === mod)), [data, q, season, status, mod, archived]);

  const seasons = [...new Set(((data ?? []) as Row[]).map((t) => String(t.season)))];

  const dup = async (t: Tournament) => {
    try { const c = await duplicateTournament(t); notify("Torneo duplicado como Borrador"); app.reloadTournaments(); router.push(`/torneos/${c.id}`); }
    catch (e) { notify((e as Error).message, "error"); }
  };
  const setSt = async (t: Tournament, st: string) => { await sb().from("tournaments").update({ status: st }).eq("id", t.id); reload(); app.reloadTournaments(); };

  return (
    <>
      <PageHeader crumbs="Inicio / Torneos" title="Torneos" actions={app.isOrgAdmin && <Link href="/torneos/nuevo"><Button appearance="primary">Crear torneo</Button></Link>} />
      <Section>
        <Row>
          <Input contentBefore={<Search20Regular />} placeholder="Buscar torneo…" value={q} onChange={(_, d) => setQ(d.value)} />
          <Dropdown value={`Temporada: ${season}`} onOptionSelect={(_, d) => setSeason(d.optionValue!)}>{["Todas", ...seasons].map((s) => <Option key={s} value={s}>{s}</Option>)}</Dropdown>
          <Dropdown value={`Estado: ${status === "Todos" ? "Todos" : label(status)}`} onOptionSelect={(_, d) => setStatus(d.optionValue!)}>
            {["Todos", "borrador", "publicado", "en_curso", "finalizado", "archivado", "cancelado"].map((s) => <Option key={s} value={s}>{s === "Todos" ? s : label(s)}</Option>)}
          </Dropdown>
          <Dropdown value={`Modalidad: ${mod === "Todas" ? "Todas" : MODALITIES[mod]?.label}`} onOptionSelect={(_, d) => setMod(d.optionValue!)}>
            {["Todas", ...Object.keys(MODALITIES)].map((m) => <Option key={m} value={m}>{m === "Todas" ? m : MODALITIES[m].label}</Option>)}
          </Dropdown>
          <Checkbox label="Mostrar archivados" checked={archived} onChange={(_, d) => setArchived(!!d.checked)} />
        </Row>
        <DataTable<Row> rows={data ? rows : null} empty="No hay torneos. Crea el primero."
          columns={[
            { key: "name", label: "Torneo", render: (t) => <Link href={`/torneos/${t.id}`} style={{ fontWeight: 600 }}>{t.name}</Link> },
            { key: "season", label: "Temporada" },
            { key: "m", label: "Modalidad", render: (t) => MODALITIES[t.modality]?.label ?? t.modality },
            { key: "c", label: "Categorías", render: (t) => t.categories.map((c) => c.name).join(", ") || "—" },
            { key: "e", label: "Equipos", render: (t) => `${t.registrations.filter((r) => r.status === "aprobada").length} / ${(t.categories as unknown as { slots: number }[]).reduce((a, c) => a + (c.slots ?? 0), 0)}` },
            { key: "s", label: "Estado", render: (t) => <StatusBadge status={t.status} /> },
            { key: "a", label: "Acciones", render: (t) => (
              <Row>
                <Link href={`/torneos/${t.id}`}><Button size="small">{t.status === "borrador" ? "Editar" : "Ver"}</Button></Link>
                {app.isOrgAdmin && <Button size="small" onClick={() => dup(t)}>Duplicar</Button>}
                {app.isOrgAdmin && (
                  <Menu>
                    <MenuTrigger><Button size="small" appearance="subtle" icon={<MoreHorizontal20Regular />} aria-label="Más" /></MenuTrigger>
                    <MenuPopover><MenuList>
                      {t.status === "finalizado" && <MenuItem onClick={() => setSt(t, "archivado")}>Archivar</MenuItem>}
                      {t.status === "archivado" && <MenuItem onClick={() => setSt(t, "finalizado")}>Desarchivar</MenuItem>}
                      {["borrador", "publicado", "en_curso"].includes(t.status) && <MenuItem onClick={() => setSt(t, "cancelado")}>Cancelar torneo</MenuItem>}
                      <MenuItem onClick={() => window.open(`/portal/t/${t.id}`, "_blank")}>Ver en portal</MenuItem>
                    </MenuList></MenuPopover>
                  </Menu>
                )}
              </Row>
            ) },
          ]} />
        <Info>Al duplicar un torneo se copian configuración, categorías y reglamento; nunca resultados. La copia inicia como Borrador.</Info>
      </Section>
    </>
  );
}
