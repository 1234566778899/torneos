# TorneoPro

Gestión de torneos de fútbol (Next.js 16 + Supabase + Fluent UI v9), construida a partir del diseño de Figma «FLUJO».

## Puesta en marcha

1. `npm install`
2. `.env.local` con `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SECRET_KEY` (esta última solo para scripts; nunca se envía al navegador).
3. Ejecutar en el SQL Editor de Supabase, en orden: `supabase/migrations/0001_torneopro.sql` … `0004_audit_fix.sql` (ya aplicadas en el proyecto actual).
4. Datos de demostración (opcional): `node --env-file=.env.local scripts/seed.mjs` (`--reset` para recrearlos). Las contraseñas generadas quedan en `.env.seed.local`.
5. `npm run dev`

## Notas

- Administrador de plataforma: `update profiles set is_platform_admin = true where email = '…';`
- Pagos de entradas simulados en la función `buy_tickets` hasta integrar una pasarela (D-31).
- La confirmación de correo está activa: los usuarios nuevos deben verificar su email (configura SMTP propio en Supabase para producción).
- Toda la autorización se aplica con RLS en la base de datos.
