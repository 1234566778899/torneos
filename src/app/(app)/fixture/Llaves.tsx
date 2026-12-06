"use client";

import { Button } from "@fluentui/react-components";
import { advanceBracket } from "./Generate";
import { MATCH_SEL } from "./Calendario";
import { Bracket } from "@/components/Bracket";
import { Info, Row, Section, Stack, useNotify } from "@/components/ui";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Match, Phase, Tournament } from "@/lib/types";

export function Llaves({ t }: { t: Tournament }) {
  const notify = useNotify();
  const { data: ph } = useQuery(() => sb().from("phases").select("*").eq("tournament_id", t.id).order("ord"), [t.id]);
  const { data: ms, reload } = useQuery(() => sb().from("matches").select(MATCH_SEL).eq("tournament_id", t.id).not("bracket_slot", "is", null).order("scheduled_at"), [t.id]);
  const update = async () => { const n = await advanceBracket(t); notify(n ? `${n} cruces actualizados` : "No hay nuevos clasificados oficiales"); reload(); };
  const publish = async () => { must(await sb().from("matches").update({ published: true }).eq("tournament_id", t.id).not("bracket_slot", "is", null)); notify("Llaves publicadas"); reload(); };
  return (
    <Stack>
      <Row justify="flex-end"><Button onClick={update}>Actualizar cruces</Button><Button appearance="primary" onClick={publish}>Publicar llaves</Button></Row>
      <Section title="Cuadro final" subtitle="Generado desde clasificados oficiales">
        <Bracket phases={(ph ?? []) as Phase[]} matches={(ms ?? []) as Match[]} />
      </Section>
      <Info>Las llaves solo se alimentan con clasificados oficiales (actas validadas). Para generar los cruces de una fase usa «Generar fixture» en Fases y formato.</Info>
    </Stack>
  );
}
