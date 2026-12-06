"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Calendario } from "./Calendario";
import { Fases } from "./Fases";
import { Llaves } from "./Llaves";
import { Sedes } from "./Sedes";
import { Sorteo } from "./Sorteo";
import { NeedTournament } from "@/components/NeedTournament";
import { PageHeader, RouteTabs } from "@/components/ui";

export default function Page() { return <Suspense><Fixture /></Suspense>; }

function Fixture() {
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") ?? "fases");
  return (
    <NeedTournament title="Fixture">
      {(t) => (
        <>
          <PageHeader crumbs={`${t.name} / Fixture`} title="Fixture" />
          <RouteTabs value={tab} onChange={setTab} tabs={[
            { value: "fases", label: "Fases y formato" }, { value: "sorteo", label: "Sorteo" }, { value: "calendario", label: "Calendario" },
            { value: "llaves", label: "Llaves" }, { value: "sedes", label: "Sedes y canchas" },
          ]} />
          {tab === "fases" && <Fases t={t} />}
          {tab === "sorteo" && <Sorteo t={t} />}
          {tab === "calendario" && <Calendario t={t} />}
          {tab === "llaves" && <Llaves t={t} />}
          {tab === "sedes" && <Sedes t={t} />}
        </>
      )}
    </NeedTournament>
  );
}
