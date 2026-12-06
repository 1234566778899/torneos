"use client";

import { Caption1, Card, makeStyles, Text, Title2, tokens } from "@fluentui/react-components";
import Link from "next/link";

const useStyles = makeStyles({
  wrap: { minHeight: "100vh", display: "grid", placeItems: "center", padding: "24px", background: "linear-gradient(160deg, #14243B 0%, #1F3A5F 55%, #F5F5F5 55%)" },
  card: { width: "100%", maxWidth: "440px", padding: "32px", display: "flex", flexDirection: "column", gap: "14px" },
  brand: { display: "flex", alignItems: "center", gap: "10px", fontWeight: 700, fontSize: "18px", marginBottom: "6px" },
});

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const s = useStyles();
  return (
    <div className={s.wrap}>
      <Card className={s.card}>
        <Link href="/portal" className={s.brand} aria-label="TorneoPro"><img src="/brand/logo.png" alt="TorneoPro" style={{ height: 40, width: "auto", display: "block" }} /></Link>
        <Title2>{title}</Title2>
        {subtitle && <Text style={{ color: tokens.colorNeutralForeground3 }}>{subtitle}</Text>}
        {children}
        {footer && <Caption1 style={{ textAlign: "center", marginTop: 8 }}>{footer}</Caption1>}
      </Card>
    </div>
  );
}
