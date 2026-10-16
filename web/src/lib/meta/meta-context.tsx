"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { getMeta, type Meta } from "@/lib/api/meta";
import { useAuth } from "@/lib/auth/auth-context";

const MetaContext = createContext<Meta | null>(null);

/**
 * Loads how this Mesh signs people in and the college to show (the viewer's
 * own once signed in), and shares it. Loads again when someone signs in or out.
 */
export function MetaProvider({ children }: { children: React.ReactNode }) {
  const { state } = useAuth();
  const userId = state.status === "authenticated" ? state.user.id : null;
  const [meta, setMeta] = useState<Meta | null>(null);

  useEffect(() => {
    getMeta().then(setMeta).catch(() => {});
  }, [userId]);

  return <MetaContext.Provider value={meta}>{children}</MetaContext.Provider>;
}

/** The deployment's public config, or null while it loads. */
export function useMeta(): Meta | null {
  return useContext(MetaContext);
}

/** Display name for a department code, falling back to the code itself. */
export function departmentLabel(meta: Meta | null, code: string | null | undefined): string {
  if (!code) return "-";
  return meta?.departments[code.toUpperCase()] ?? code;
}

/** Display name for a programme code, falling back to the code itself. */
export function programmeLabel(meta: Meta | null, code: string | null | undefined): string {
  if (!code) return "-";
  return meta?.programmes[code.toUpperCase()] ?? code;
}
