"use client";

import { Button, Checkbox, Field, Input, Link as FLink, Spinner } from "@fluentui/react-components";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthCard } from "../AuthCard";
import { Info } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function RegistroPage() {
  const router = useRouter();
  const [f, setF] = useState({ name: "", email: "", password: "", confirm: "", terms: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (_: unknown, d: { value?: string; checked?: boolean | "mixed" }) => setF({ ...f, [k]: d.value ?? !!d.checked });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (f.password.length < 8) return setError("La contraseña debe tener mínimo 8 caracteres.");
    if (f.password !== f.confirm) return setError("Las contraseñas no coinciden.");
    if (!f.terms) return setError("Debes aceptar los Términos y la Política de privacidad.");
    setBusy(true);
    const { data, error } = await supabaseBrowser().auth.signUp({
      email: f.email, password: f.password,
      options: { data: { full_name: f.name }, emailRedirectTo: `${location.origin}/auth/callback?next=/panel` },
    });
    setBusy(false);
    if (error) return setError(error.message.includes("registered") ? "Este correo ya está registrado. Inicia sesión o recupera tu contraseña." : error.message);
    if (data.user && data.user.identities?.length === 0) return setError("Este correo ya está registrado. Inicia sesión o recupera tu contraseña.");
    if (data.session) router.replace("/panel");
    else router.replace(`/verificar?email=${encodeURIComponent(f.email)}`);
  };

  return (
    <AuthCard title="Crear cuenta" subtitle="Regístrate con tu correo. Te enviaremos un enlace para verificarlo."
      footer={<>¿Ya tienes cuenta? <Link href="/login"><FLink as="span">Iniciar sesión</FLink></Link></>}>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Field label="Nombres y apellidos" required><Input value={f.name} onChange={set("name")} placeholder="Ej. Luis Rojas Quispe" /></Field>
        <Field label="Correo electrónico" required><Input type="email" value={f.email} onChange={set("email")} placeholder="nombre@correo.com" /></Field>
        <Field label="Contraseña" required hint="Mínimo 8 caracteres"><Input type="password" value={f.password} onChange={set("password")} /></Field>
        <Field label="Confirmar contraseña" required><Input type="password" value={f.confirm} onChange={set("confirm")} placeholder="Repite la contraseña" /></Field>
        <Checkbox checked={f.terms} onChange={set("terms")} label="Acepto los Términos y la Política de privacidad *" />
        {error && <Info intent="error">{error}</Info>}
        <Button appearance="primary" type="submit" disabled={busy}>{busy ? <Spinner size="tiny" /> : "Crear cuenta"}</Button>
      </form>
    </AuthCard>
  );
}
