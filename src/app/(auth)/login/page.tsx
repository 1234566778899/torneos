"use client";

import { Button, Checkbox, Field, Input, Link as FLink, Spinner } from "@fluentui/react-components";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthCard } from "../AuthCard";
import { Info } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      setError(error.message.includes("not confirmed") ? "Tu correo aún no está verificado. Revisa tu bandeja de entrada." : "Correo o contraseña incorrectos.");
      return;
    }
    router.replace(params.get("next") || "/panel");
    router.refresh();
  };

  return (
    <AuthCard title="Iniciar sesión" subtitle="Accede a tu organización, torneos y entradas."
      footer={<>¿No tienes cuenta? <Link href="/registro"><FLink as="span">Crear cuenta</FLink></Link></>}>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Field label="Correo electrónico" required><Input type="email" value={email} onChange={(_, d) => setEmail(d.value)} placeholder="nombre@correo.com" autoComplete="email" /></Field>
        <Field label="Contraseña" required><Input type="password" value={password} onChange={(_, d) => setPassword(d.value)} autoComplete="current-password" /></Field>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Checkbox label="Mantener sesión iniciada" defaultChecked />
          <Link href="/recuperar"><FLink as="span">¿Olvidaste tu contraseña?</FLink></Link>
        </div>
        {error && <Info intent="error">{error}</Info>}
        <Button appearance="primary" type="submit" disabled={busy}>{busy ? <Spinner size="tiny" /> : "Ingresar"}</Button>
      </form>
    </AuthCard>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
