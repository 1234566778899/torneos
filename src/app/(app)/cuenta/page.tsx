"use client";

import { Avatar, Button, Dropdown, Field, Input, Option, Switch, Text } from "@fluentui/react-components";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp, type Profile } from "@/components/AppContext";
import { DataTable, FormDialog, Info, PageHeader, RouteTabs, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";

export default function Cuenta() {
  const app = useApp();
  const router = useRouter();
  const notify = useNotify();
  const [tab, setTab] = useState("perfil");
  const [p, setP] = useState<Partial<Profile>>({});
  useEffect(() => { if (app.profile) setP(app.profile); }, [app.profile]);
  const { data: reqs, reload } = useQuery(() => sb().from("privacy_requests").select("*").eq("user_id", app.userId).order("created_at", { ascending: false }), [app.userId]);
  const [pw, setPw] = useState(false);
  const [np, setNp] = useState("");
  const prefs = (p.notify_prefs ?? {}) as Record<string, boolean>;

  const save = async () => {
    const { error } = await sb().from("profiles").update({ full_name: p.full_name, phone: p.phone, doc_type: p.doc_type, doc_number: p.doc_number, birth_date: p.birth_date || null, locale: p.locale, timezone: p.timezone, notify_prefs: p.notify_prefs }).eq("id", app.userId);
    if (error) return notify(error.message, "error");
    notify("Cambios guardados"); app.reload();
  };
  const logout = async (scope: "local" | "others" | "global") => {
    await sb().auth.signOut({ scope });
    if (scope === "others") notify("Se cerraron las demás sesiones"); else router.replace("/login");
  };
  const request = async (type: string) => {
    const { error } = await sb().from("privacy_requests").insert({ type });
    if (error) return notify(error.message, "error");
    notify("Solicitud registrada"); reload();
  };
  const download = async () => {
    const s = sb();
    const [profile, memberships, teams, orders] = await Promise.all([s.from("profiles").select("*").eq("id", app.userId).single(), s.from("memberships").select("*").eq("user_id", app.userId), s.from("teams").select("*").eq("delegate_id", app.userId), s.from("orders").select("*, tickets(*)").eq("buyer_id", app.userId)]);
    const blob = new Blob([JSON.stringify({ profile: profile.data, memberships: memberships.data, teams: teams.data, orders: orders.data }, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "mis-datos-torneopro.json"; a.click();
  };

  return (
    <>
      <PageHeader crumbs="Inicio / Mi cuenta" title="Mi cuenta" actions={<><Button onClick={() => logout("local")}>Cerrar sesión</Button>{tab === "perfil" && <Button appearance="primary" onClick={save}>Guardar cambios</Button>}</>} />
      <RouteTabs value={tab} onChange={setTab} tabs={[{ value: "perfil", label: "Perfil" }, { value: "sesiones", label: "Sesiones" }, { value: "privacidad", label: "Privacidad y datos" }]} />
      {tab === "perfil" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(340px,1fr))", gap: 16 }}>
          <Section title="Datos personales">
            <Row><Avatar name={p.full_name ?? ""} size={56} color="colorful" /><Text>{p.email}</Text></Row>
            <Field label="Nombres y apellidos" required><Input value={p.full_name ?? ""} onChange={(_, d) => setP({ ...p, full_name: d.value })} /></Field>
            <Field label="Correo"><Input value={p.email ?? ""} disabled /></Field>
            <Field label="Teléfono"><Input value={p.phone ?? ""} onChange={(_, d) => setP({ ...p, phone: d.value })} placeholder="+51 987 654 321" /></Field>
            <Row><Field label="Documento"><Dropdown value={p.doc_type ?? "DNI"} onOptionSelect={(_, d) => setP({ ...p, doc_type: d.optionValue })}>{["DNI", "CE", "Pasaporte"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown></Field>
              <Field label="N.º" style={{ flex: 1 }}><Input value={p.doc_number ?? ""} onChange={(_, d) => setP({ ...p, doc_number: d.value })} /></Field></Row>
            <Field label="Fecha de nacimiento"><Input type="date" value={p.birth_date ?? ""} onChange={(_, d) => setP({ ...p, birth_date: d.value })} /></Field>
          </Section>
          <Section title="Preferencias">
            <Field label="Idioma"><Dropdown value="Español (Perú)"><Option>Español (Perú)</Option></Dropdown></Field>
            <Field label="Zona horaria"><Dropdown value={p.timezone ?? "America/Lima"} onOptionSelect={(_, d) => setP({ ...p, timezone: d.optionValue })}>{["America/Lima", "America/Bogota", "America/Santiago"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown></Field>
            <Switch checked={prefs.partidos !== false} onChange={(_, d) => setP({ ...p, notify_prefs: { ...prefs, partidos: d.checked } })} label="Correo: cambios de partidos" />
            <Switch checked={prefs.inscripciones !== false} onChange={(_, d) => setP({ ...p, notify_prefs: { ...prefs, inscripciones: d.checked } })} label="Correo: inscripciones" />
            <Switch checked={!!prefs.push_resultados} onChange={(_, d) => setP({ ...p, notify_prefs: { ...prefs, push_resultados: d.checked } })} label="Push: resultados en vivo" />
            <Text size={200}>Los avisos operativos (seguridad, compras) se envían siempre.</Text>
            <Button onClick={() => setPw(true)}>Cambiar contraseña</Button>
          </Section>
        </div>
      )}
      {tab === "sesiones" && (
        <Section title="Sesiones activas" actions={<Button onClick={() => logout("others")}>Cerrar las demás sesiones</Button>}>
          <DataTable rows={[{ id: "1", d: navigator.userAgent.includes("Mac") ? "Navegador · macOS" : "Navegador", u: "—", a: "Ahora", s: "Esta sesión" }]} columns={[
            { key: "d", label: "Dispositivo" }, { key: "a", label: "Última actividad" }, { key: "s", label: "Estado", render: (r) => <StatusBadge status="activo" text={r.s} /> },
          ]} />
          <Info>Por seguridad, Supabase Auth no expone la lista de dispositivos al cliente. «Cerrar las demás sesiones» revoca todos los tokens excepto el actual.</Info>
          <Button onClick={() => logout("global")}>Cerrar sesión en todos los dispositivos</Button>
        </Section>
      )}
      {tab === "privacidad" && (
        <Stack>
          <Section title="Privacidad y datos personales" actions={<><Button onClick={download}>Descargar mis datos</Button><Button onClick={() => request("exportacion")}>Solicitar exportación</Button><Button appearance="subtle" onClick={() => request("eliminacion")}>Solicitar eliminación de cuenta</Button></>}>
            <Text>Puedes solicitar una copia de tus datos o su eliminación. Algunos registros (actas, pagos, auditoría) se conservan por obligación legal y se anonimizan.</Text>
            <DataTable rows={(reqs ?? []) as { id: string; code: string; type: string; created_at: string; status: string }[]} empty="Sin solicitudes." columns={[
              { key: "code", label: "N.º solicitud" }, { key: "t", label: "Tipo", render: (r) => r.type === "exportacion" ? "Exportación de datos" : "Eliminación de cuenta" },
              { key: "f", label: "Fecha", render: (r) => fmtDate(r.created_at) }, { key: "s", label: "Estado", render: (r) => <StatusBadge status={r.status} /> },
            ]} />
          </Section>
        </Stack>
      )}
      <FormDialog open={pw} onOpenChange={setPw} title="Cambiar contraseña" submitLabel="Guardar"
        onSubmit={async () => { if (np.length < 8) return "Mínimo 8 caracteres"; must(await sb().auth.updateUser({ password: np })); notify("Contraseña actualizada"); }}>
        <Field label="Nueva contraseña" required><Input type="password" value={np} onChange={(_, d) => setNp(d.value)} /></Field>
      </FormDialog>
    </>
  );
}
