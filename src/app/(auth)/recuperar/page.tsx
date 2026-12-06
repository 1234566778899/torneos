"use client";

import { Button, Field, Input } from "@fluentui/react-components";
import Link from "next/link";
import { useState } from "react";
import { AuthCard } from "../AuthCard";
import { Info } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function RecuperarPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabaseBrowser().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/callback?next=/restablecer` });
    if (error) setError(error.message); else setSent(true);
  };
  return (
    <AuthCard title="Restablecer contraseña" subtitle="Paso 1 de 2 · Te enviaremos un enlace temporal a tu correo.">
      {sent ? (
        <Info intent="success">Si el correo está registrado, recibirás un enlace para crear una nueva contraseña.</Info>
      ) : (
        <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Field label="Correo electrónico" required><Input type="email" value={email} onChange={(_, d) => setEmail(d.value)} /></Field>
          {error && <Info intent="error">{error}</Info>}
          <Button appearance="primary" type="submit">Solicitar enlace</Button>
        </form>
      )}
      <Link href="/login"><Button appearance="secondary" style={{ width: "100%" }}>Volver a iniciar sesión</Button></Link>
    </AuthCard>
  );
}
