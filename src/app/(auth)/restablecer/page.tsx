"use client";

import { Button, Field, Input } from "@fluentui/react-components";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthCard } from "../AuthCard";
import { Info } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function RestablecerPage() {
  const router = useRouter();
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (p1.length < 8) return setError("Mínimo 8 caracteres.");
    if (p1 !== p2) return setError("Las contraseñas no coinciden.");
    const sb = supabaseBrowser();
    const { error } = await sb.auth.updateUser({ password: p1 });
    if (error) return setError(error.message);
    await sb.auth.signOut({ scope: "others" });
    router.replace("/panel");
  };
  return (
    <AuthCard title="Restablecer contraseña" subtitle="Paso 2 de 2 · Abriste el enlace temporal enviado a tu correo.">
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Field label="Nueva contraseña" required hint="Mínimo 8 caracteres"><Input type="password" value={p1} onChange={(_, d) => setP1(d.value)} /></Field>
        <Field label="Confirmar nueva contraseña" required><Input type="password" value={p2} onChange={(_, d) => setP2(d.value)} /></Field>
        <Info>Al guardar, el enlace se invalida y se cierran las demás sesiones abiertas.</Info>
        {error && <Info intent="error">{error}</Info>}
        <Button appearance="primary" type="submit">Guardar contraseña</Button>
      </form>
    </AuthCard>
  );
}
