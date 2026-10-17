"use client";

import { useState } from "react";
import { apiClient, extractErrorMessage } from "@/lib/api/client";
import type { ApiEnvelope, FormAnswers, FormQuestion } from "@/lib/api/types";

/** Renders a form's questions and collects answers keyed by question id. */
export function FormFields({
  questions,
  value,
  onChange,
}: {
  questions: FormQuestion[];
  value: FormAnswers;
  onChange: (answers: FormAnswers) => void;
}) {
  const set = (id: string, v: string | string[]) => onChange({ ...value, [id]: v });
  const field =
    "w-full rounded-xl border border-divider bg-surface-card px-3 py-2.5 text-sm text-text-primary outline-none focus:border-primary";

  return (
    <div className="flex flex-col gap-4">
      {questions.map((q) => {
        const id = `answer-${q.id}`;
        return (
          <div key={q.id} className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-sm font-medium text-text-primary">
              {q.label}
              {q.required && <span className="text-red-500"> *</span>}
            </label>
            {q.help && <p className="text-xs text-text-secondary">{q.help}</p>}

            {q.type === "short_text" && (
              <input id={id} className={field} maxLength={200} value={(value[q.id] as string) ?? ""} onChange={(e) => set(q.id, e.target.value)} />
            )}
            {q.type === "long_text" && (
              <textarea id={id} className={field} rows={3} maxLength={5000} value={(value[q.id] as string) ?? ""} onChange={(e) => set(q.id, e.target.value)} />
            )}
            {q.type === "single_choice" && (
              <div className="flex flex-col gap-1.5">
                {q.options?.map((o) => (
                  <label key={o} className="flex items-center gap-2 text-sm text-text-primary cursor-pointer">
                    <input type="radio" name={id} checked={value[q.id] === o} onChange={() => set(q.id, o)} />
                    {o}
                  </label>
                ))}
              </div>
            )}
            {q.type === "multiple_choice" && (
              <div className="flex flex-col gap-1.5">
                {q.options?.map((o) => {
                  const picked = (value[q.id] as string[] | undefined) ?? [];
                  return (
                    <label key={o} className="flex items-center gap-2 text-sm text-text-primary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={picked.includes(o)}
                        onChange={(e) => set(q.id, e.target.checked ? [...picked, o] : picked.filter((p) => p !== o))}
                      />
                      {o}
                    </label>
                  );
                })}
              </div>
            )}
            {q.type === "file" && (
              <FileAnswer id={id} url={(value[q.id] as string) ?? ""} onUploaded={(url) => set(q.id, url)} />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Uploads privately; only signed-in people with the link can open it. */
export function FileAnswer({ id, url, onUploaded }: { id: string; url: string; onUploaded: (url: string) => void }) {
  const [state, setState] = useState<"idle" | "uploading" | string>("idle");

  async function upload(file: File) {
    if (file.size > 10 * 1024 * 1024) { setState("Files can be up to 10 MB."); return; }
    setState("uploading");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiClient.post<ApiEnvelope<{ url: string }>>("/upload/document", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      onUploaded(res.data.data.url);
      setState("idle");
    } catch (err) {
      setState(extractErrorMessage(err));
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <input id={id} type="file" accept="application/pdf,image/*" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} className="text-sm" />
      {state === "uploading" && <p className="text-xs text-text-secondary">Uploading...</p>}
      {state !== "idle" && state !== "uploading" && <p className="text-xs text-red-600">{state}</p>}
      {url && state === "idle" && <p className="text-xs text-emerald-700">Uploaded.</p>}
    </div>
  );
}

/** The first required question left unanswered, if any. */
export function firstMissing(questions: FormQuestion[], answers: FormAnswers): FormQuestion | undefined {
  return questions.find((q) => {
    if (!q.required) return false;
    const v = answers[q.id];
    return v === undefined || (typeof v === "string" ? v.trim() === "" : v.length === 0);
  });
}
