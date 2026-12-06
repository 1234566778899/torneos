"use client";

import { Button } from "@fluentui/react-components";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthCard } from "../AuthCard";
import { Info } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";

function Verify() {
  const params = useSearchParams();
  const email = params.get("email") ?? "";
  const expired = params.get("error") === "expired";
  const [msg, setMsg] = useState<string | null>(null);

  const resend = async () => {
    const { error } = await supabaseBrowser().auth.resend({ type: "signup", email, options: { emailRedirectTo: `${location.origin}/auth/callback?next=/panel` } });
    setMsg(error ? error.message : "Te enviamos un nuevo enlace.");
  };

  return (
    <AuthCard title="Revisa tu correo" subtitle={`Enviamos un enlace de verificación a ${email || "tu correo"}. Tu cuenta queda pendiente hasta que lo abras.`}>
      <Info>Estado de la cuenta: <strong>Pendiente de verificación</strong>. El enlace vence en 24 h y solo puede usarse una vez.</Info>
      {expired && <Info intent="error">Este enlace ya fue usado o expiró. Solicita uno nuevo.</Info>}
      {msg && <Info intent="success">{msg}</Info>}
      <Button appearance="primary" onClick={resend} disabled={!email}>Reenviar enlace</Button>
      <Link href="/login"><Button appearance="secondary" style={{ width: "100%" }}>Volver a iniciar sesión</Button></Link>
    </AuthCard>
  );
}

export default function Page() { return <Suspense><Verify /></Suspense>; }
