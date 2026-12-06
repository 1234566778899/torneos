"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "./supabase/client";

type Res<T> = { data: T | null; error: { message: string } | null };

/** Ejecuta una consulta y expone {data, error, loading, reload}. */
export function useQuery<T>(fn: () => PromiseLike<Res<T> | null> | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const run = useCallback(async () => {
    const p = fnRef.current();
    if (!p) { setLoading(false); return; }
    setLoading(true);
    const res = await p;
    if (!res) { setData(null); setError(null); setLoading(false); return; }
    setData((res.data ?? null) as T | null);
    setError(res.error?.message ?? null);
    setLoading(false);
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, deps);
  return { data, error, loading, reload: run, setData };
}

export const sb = () => supabaseBrowser();

/** Lanza si la respuesta de Supabase trae error (para usar dentro de FormDialog.onSubmit). */
export function must<T>(r: Res<T>): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}
