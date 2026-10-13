"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { amOperator } from "@/lib/api/operators";

/** Shown only to the people running this deployment. */
export function OperatorLink() {
  const [isOperator, setIsOperator] = useState(false);

  useEffect(() => {
    amOperator().then(setIsOperator).catch(() => {});
  }, []);

  if (!isOperator) return null;
  return (
    <Link
      href="/operators"
      className="block rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] px-4 py-3.5 text-sm font-medium text-text-primary hover:text-primary"
    >
      Operator tools: reports &rarr;
    </Link>
  );
}
