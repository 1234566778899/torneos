"use client";

import {
  Badge,
  Body1,
  Button,
  Caption1,
  Card,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Spinner,
  Subtitle2,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  TabList,
  Text,
  Title2,
  Toast,
  ToastTitle,
  tokens,
  useToastController,
} from "@fluentui/react-components";
import { Dismiss24Regular } from "@fluentui/react-icons";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { TOASTER_ID } from "./Providers";
import { label } from "@/lib/format";

const useStyles = makeStyles({
  header: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "16px", marginBottom: "16px", flexWrap: "wrap" },
  crumbs: { color: tokens.colorNeutralForeground3, marginBottom: "4px", display: "block" },
  titleRow: { display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" },
  actions: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" },
  section: { padding: "16px 20px", display: "flex", flexDirection: "column", gap: "12px" },
  sectionHead: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" },
  kpi: { padding: "14px 16px", display: "flex", flexDirection: "column", gap: "2px", minWidth: "0" },
  kpiValue: { fontSize: "26px", fontWeight: 600, lineHeight: "34px" },
  grid: { display: "grid", gap: "12px" },
  tableWrap: { overflowX: "auto" },
  empty: { padding: "24px", textAlign: "center", color: tokens.colorNeutralForeground3 },
  center: { display: "flex", justifyContent: "center", padding: "48px" },
  dlgTitle: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  form: { display: "flex", flexDirection: "column", gap: "12px" },
});

export function PageHeader({
  crumbs, title, badge, actions, subtitle,
}: { crumbs?: string; title: React.ReactNode; badge?: string | null; actions?: React.ReactNode; subtitle?: React.ReactNode }) {
  const s = useStyles();
  return (
    <div className={s.header}>
      <div>
        {crumbs && <Caption1 className={s.crumbs}>{crumbs}</Caption1>}
        <div className={s.titleRow}>
          <Title2>{title}</Title2>
          {badge && <StatusBadge status={badge} />}
        </div>
        {subtitle && <Body1 style={{ color: tokens.colorNeutralForeground3 }}>{subtitle}</Body1>}
      </div>
      {actions && <div className={s.actions}>{actions}</div>}
    </div>
  );
}

export function Section({ title, actions, children, subtitle, style }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; subtitle?: string; style?: React.CSSProperties }) {
  const s = useStyles();
  return (
    <Card className={s.section} style={style}>
      {(title || actions) && (
        <div className={s.sectionHead}>
          <div>
            {title && <Subtitle2>{title}</Subtitle2>}
            {subtitle && <Caption1 block style={{ color: tokens.colorNeutralForeground3 }}>{subtitle}</Caption1>}
          </div>
          {actions && <div style={{ display: "flex", gap: 8 }}>{actions}</div>}
        </div>
      )}
      {children}
    </Card>
  );
}

export function Grid({ cols = 4, children, min = 200 }: { cols?: number; children: React.ReactNode; min?: number }) {
  const s = useStyles();
  return <div className={s.grid} style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, maxWidth: cols ? undefined : "100%" }}>{children}</div>;
}

export function Kpi({ label: l, value, hint, color }: { label: string; value: React.ReactNode; hint?: React.ReactNode; color?: string }) {
  const s = useStyles();
  return (
    <Card className={s.kpi}>
      <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>{l}</Caption1>
      <span className={s.kpiValue} style={{ color }}>{value}</span>
      {hint && <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>{hint}</Caption1>}
    </Card>
  );
}

const GREEN = ["activa", "activo", "aprobada", "validado", "confirmado", "pagado", "valida", "elegible", "completos", "vigente_reg", "en_venta", "resuelta", "resuelto", "cumplida", "finalizada", "completada", "publicado_ok", "autorizada", "Clasificado", "enviada"];
const BLUE = ["en_curso", "publicado", "programado", "programada", "en_revision", "en_proceso", "nuevo", "abierto", "invitado", "reservado", "cortesia", "usada"];
const YELLOW = ["pendiente", "observada", "por_confirmar", "espera", "alerta", "aplazado", "pausado", "revision", "faltan", "apelacion", "borrador"];
const RED = ["rechazada", "suspendida", "suspendido", "cancelado", "anulada", "vencido", "no_elegible", "sancionado", "descalificada", "walkover", "reembolsado", "expirado", "Conflicto"];

export function StatusBadge({ status, text }: { status: string; text?: string }) {
  let color: "success" | "brand" | "warning" | "danger" | "informative" = "informative";
  if (GREEN.includes(status)) color = "success";
  else if (BLUE.includes(status)) color = "brand";
  else if (YELLOW.includes(status)) color = "warning";
  else if (RED.includes(status)) color = "danger";
  if (status === "vigente") color = "danger";
  return <Badge appearance="tint" color={color} shape="rounded">{text ?? label(status)}</Badge>;
}

export type Column<T> = { key: string; label: string; render?: (row: T) => React.ReactNode; width?: string; align?: "left" | "right" | "center" };

export function DataTable<T extends Record<string, unknown>>({
  columns, rows, empty = "Sin registros", rowKey, onRowClick,
}: { columns: Column<T>[]; rows: T[] | null | undefined; empty?: string; rowKey?: (r: T) => string; onRowClick?: (r: T) => void }) {
  const s = useStyles();
  if (!rows) return <div className={s.center}><Spinner size="small" /></div>;
  return (
    <div className={s.tableWrap}>
      <Table size="small" style={{ minWidth: columns.length * 110 }}>
        <TableHeader>
          <TableRow>
            {columns.map((c) => (
              <TableHeaderCell key={c.key} style={{ width: c.width, fontSize: 12, textTransform: "uppercase", color: tokens.colorNeutralForeground3 }}>
                {c.label}
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={columns.length}><div className={s.empty}>{empty}</div></TableCell>
            </TableRow>
          )}
          {rows.map((r, i) => (
            <TableRow key={rowKey ? rowKey(r) : String(r.id ?? i)} onClick={onRowClick ? () => onRowClick(r) : undefined} style={{ cursor: onRowClick ? "pointer" : undefined }}>
              {columns.map((c) => (
                <TableCell key={c.key} style={{ textAlign: c.align }}>
                  {c.render ? c.render(r) : String(r[c.key] ?? "—")}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function Info({ children, intent = "info", title }: { children: React.ReactNode; intent?: "info" | "warning" | "error" | "success"; title?: string }) {
  return (
    <MessageBar intent={intent} layout="multiline">
      <MessageBarBody>{title && <strong>{title} </strong>}{children}</MessageBarBody>
    </MessageBar>
  );
}

export function Loading() {
  const s = useStyles();
  return <div className={s.center}><Spinner label="Cargando…" /></div>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  const s = useStyles();
  return <div className={s.empty}>{children}</div>;
}

export function RouteTabs({ tabs, value, onChange }: { tabs: { value: string; label: string; href?: string }[]; value: string; onChange?: (v: string) => void }) {
  return (
    <TabList selectedValue={value} onTabSelect={(_, d) => onChange?.(String(d.value))} style={{ marginBottom: 16, flexWrap: "wrap" }}>
      {tabs.map((t) =>
        t.href ? (
          <Link key={t.value} href={t.href}><Tab value={t.value}>{t.label}</Tab></Link>
        ) : (
          <Tab key={t.value} value={t.value}>{t.label}</Tab>
        ),
      )}
    </TabList>
  );
}

/** Diálogo con formulario: maneja carga y errores del submit */
export function FormDialog({
  open, onOpenChange, title, children, submitLabel = "Confirmar", onSubmit, danger, width = 520, secondary,
}: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; children: React.ReactNode;
  submitLabel?: string; onSubmit: () => Promise<void | string | false>; danger?: boolean; width?: number; secondary?: React.ReactNode;
}) {
  const s = useStyles();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) setErr(null); }, [open]);
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await onSubmit();
      if (typeof r === "string") setErr(r);
      else if (r !== false) onOpenChange(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(_, d) => onOpenChange(d.open)}>
      <DialogSurface style={{ maxWidth: width }}>
        <DialogBody>
          <DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} onClick={() => onOpenChange(false)} aria-label="Cerrar" />}>
            {title}
          </DialogTitle>
          <DialogContent>
            <form className={s.form} onSubmit={(e) => { e.preventDefault(); submit(); }} id="form-dialog">
              {children}
              {err && <Info intent="error">{err}</Info>}
            </form>
          </DialogContent>
          <DialogActions>
            {secondary}
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button appearance="primary" disabled={busy} onClick={submit}
              style={danger ? { background: tokens.colorPaletteRedBackground3 } : undefined}>
              {busy ? <Spinner size="tiny" /> : submitLabel}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function useNotify() {
  const { dispatchToast } = useToastController(TOASTER_ID);
  return useCallback((msg: string, intent: "success" | "error" | "info" | "warning" = "success") => {
    dispatchToast(<Toast><ToastTitle>{msg}</ToastTitle></Toast>, { intent, timeout: 3500 });
  }, [dispatchToast]);
}

export function Muted({ children }: { children: React.ReactNode }) {
  return <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>{children}</Text>;
}

export function Row({ children, gap = 8, wrap = true, align = "center", justify }: { children: React.ReactNode; gap?: number; wrap?: boolean; align?: string; justify?: string }) {
  return <div style={{ display: "flex", gap, flexWrap: wrap ? "wrap" : "nowrap", alignItems: align, justifyContent: justify }}>{children}</div>;
}

export function Stack({ children, gap = 16 }: { children: React.ReactNode; gap?: number }) {
  return <div style={{ display: "flex", flexDirection: "column", gap }}>{children}</div>;
}

export function KV({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(120px, 40%) 1fr", gap: "8px 12px" }}>
      {items.map(([k, v]) => (
        <div key={k} style={{ display: "contents" }}>
          <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>{k}</Caption1>
          <Body1>{v}</Body1>
        </div>
      ))}
    </div>
  );
}

export function ErrorText({ error }: { error?: string | null }) {
  if (!error) return null;
  return <Info intent="error">{error}</Info>;
}
