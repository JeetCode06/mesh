import type { ReactNode } from "react";
import { RequiresAccess } from "@/components/requires-access";

export default function Layout({ children }: Readonly<{ children: ReactNode }>) {
  return <RequiresAccess level="organiser">{children}</RequiresAccess>;
}
