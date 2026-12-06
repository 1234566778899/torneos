"use client";

import { Button, Input, Text, tokens } from "@fluentui/react-components";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { sb } from "@/lib/hooks";

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<string | null | undefined>(undefined);
  const [q, setQ] = useState("");
  useEffect(() => {
    sb().auth.getUser().then((r: { data: { user: { email?: string } | null } }) => setUser(r.data.user?.email ?? null));
  }, []);
  return (
    <div style={{ minHeight: "100vh", background: tokens.colorNeutralBackground2 }}>
      <header style={{ background: "#14243B", color: "#fff", padding: "10px 24px", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <Link href="/portal" style={{ color: "#fff", textDecoration: "none", display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 18 }}>
          <span style={{ background: "#F2C94C", color: "#14243B", borderRadius: 6, width: 28, height: 28, display: "grid", placeItems: "center" }}>T</span>TorneoPro
        </Link>
        <form style={{ flex: 1, maxWidth: 420 }} onSubmit={(e) => { e.preventDefault(); router.push(`/portal?q=${encodeURIComponent(q)}`); }}>
          <Input value={q} onChange={(_, d) => setQ(d.value)} placeholder="Buscar torneos, equipos, organizaciones…" style={{ width: "100%" }} />
        </form>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
          {user ? <>
            <Link href="/portal/mis-entradas"><Button appearance="subtle" style={{ color: "#fff" }}>Mis entradas</Button></Link>
            <Link href="/panel"><Button appearance="primary">Ir a mi panel</Button></Link>
          </> : user === null && <>
            <Link href="/login"><Button appearance="subtle" style={{ color: "#fff" }}>Ingresar</Button></Link>
            <Link href="/registro"><Button appearance="primary">Crear cuenta</Button></Link>
          </>}
        </div>
      </header>
      <main style={{ maxWidth: 1200, margin: "0 auto", padding: "24px 16px" }}>{children}</main>
      <footer style={{ textAlign: "center", padding: 24 }}><Text size={200}>TorneoPro · Gestión de torneos de fútbol · <Link href="/portal">Portal público</Link></Text></footer>
    </div>
  );
}
