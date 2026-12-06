"use client";

import { Button } from "@fluentui/react-components";
import Link from "next/link";
import { useApp } from "./AppContext";
import { Info, PageHeader } from "./ui";
import type { Tournament } from "@/lib/types";

/** Renderiza children(torneo) si hay un torneo activo; si no, una invitación a crearlo. */
export function NeedTournament({ title, children }: { title: string; children: (t: Tournament) => React.ReactNode }) {
  const { tournament, isOrgAdmin, org } = useApp();
  if (!org && !tournament) {
    return (
      <>
        <PageHeader title={title} />
        <Info>Este módulo se usa dentro de una organización. Crea una o pide que te inviten.</Info>
        <div style={{ marginTop: 12 }}><Link href="/organizacion/nueva"><Button appearance="primary">Crear organización</Button></Link></div>
      </>
    );
  }
  if (!tournament) {
    return (
      <>
        <PageHeader title={title} />
        <Info>Aún no hay torneos en esta organización.</Info>
        {isOrgAdmin && <div style={{ marginTop: 12 }}><Link href="/torneos/nuevo"><Button appearance="primary">Crear torneo</Button></Link></div>}
      </>
    );
  }
  return <>{children(tournament)}</>;
}
