"use client";

import { useState, type SubmitEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/button";

/** Anyone, signed in or not, can check a certificate code. */
export default function VerifyPage() {
  const router = useRouter();
  const [code, setCode] = useState("");

  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (code.trim()) router.push(`/verify/${encodeURIComponent(code.trim().toUpperCase())}`);
  }

  return (
    <main className="flex flex-1 items-center justify-center px-5 py-12">
      <form onSubmit={submit} className="w-full max-w-sm">
        <h1 className="text-[26px] font-bold text-text-primary">Check a certificate</h1>
        <p className="mt-1.5 text-sm text-text-secondary">Enter the code printed on the certificate.</p>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="MESH-2026-..."
          className="mt-6 h-12 w-full rounded-xl border border-divider bg-surface-card px-4 text-sm uppercase outline-none focus:border-primary"
        />
        <Button type="submit" className="mt-3 w-full">Check</Button>
      </form>
    </main>
  );
}
