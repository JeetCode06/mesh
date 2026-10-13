"use client";

import type { FormQuestion, QuestionType } from "@/lib/api/types";

const TYPES: Array<{ value: QuestionType; label: string }> = [
  { value: "short_text", label: "Short answer" },
  { value: "long_text", label: "Paragraph" },
  { value: "single_choice", label: "One choice" },
  { value: "multiple_choice", label: "Several choices" },
  { value: "file", label: "File upload" },
];

const MAX_QUESTIONS = 30;

const isChoice = (t: QuestionType) => t === "single_choice" || t === "multiple_choice";

/** Short random ids keep answers tied to a question even if it is reworded. */
const newId = () => `q${Math.random().toString(36).slice(2, 8)}`;

/**
 * Builds the questions people answer when they register (or apply).
 * Changes after people have answered do not affect their earlier answers.
 */
export function FormBuilder({
  value,
  onChange,
}: {
  value: FormQuestion[];
  onChange: (questions: FormQuestion[]) => void;
}) {
  function update(i: number, patch: Partial<FormQuestion>) {
    onChange(value.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  }

  function move(i: number, by: number) {
    const j = i + by;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }

  function add() {
    onChange([...value, { id: newId(), label: "", type: "short_text", required: false }]);
  }

  return (
    <div className="flex flex-col gap-3">
      {value.map((q, i) => (
        <div key={q.id} className="rounded-xl border border-divider p-3 flex flex-col gap-2">
          <div className="flex gap-2">
            <input
              value={q.label}
              onChange={(e) => update(i, { label: e.target.value })}
              placeholder={`Question ${i + 1}`}
              maxLength={200}
              className="h-10 flex-1 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary"
            />
            <select
              value={q.type}
              onChange={(e) => {
                const type = e.target.value as QuestionType;
                update(i, { type, options: isChoice(type) ? (q.options?.length ? q.options : ["", ""]) : undefined });
              }}
              className="h-10 rounded-lg border border-divider bg-surface-card px-2 text-sm outline-none focus:border-primary"
            >
              {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>

          {isChoice(q.type) && (
            <textarea
              value={(q.options ?? []).join("\n")}
              onChange={(e) => update(i, { options: e.target.value.split("\n") })}
              placeholder={"One choice per line"}
              rows={Math.max(2, (q.options ?? []).length)}
              className="rounded-lg border border-divider bg-surface-card px-3 py-2 text-sm outline-none focus:border-primary"
            />
          )}

          <div className="flex items-center justify-between text-xs">
            <label className="flex items-center gap-2 text-text-secondary cursor-pointer">
              <input type="checkbox" checked={q.required} onChange={(e) => update(i, { required: e.target.checked })} />
              Required
            </label>
            <div className="flex gap-3 text-text-secondary">
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="disabled:opacity-30">Up</button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === value.length - 1} className="disabled:opacity-30">Down</button>
              <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="hover:text-red-600">Remove</button>
            </div>
          </div>
        </div>
      ))}
      {value.length < MAX_QUESTIONS && (
        <button type="button" onClick={add} className="self-start text-sm font-semibold text-primary">
          + Add question
        </button>
      )}
    </div>
  );
}

/** Drops empty questions and blank choices before saving. */
export function cleanForm(questions: FormQuestion[]): FormQuestion[] {
  return questions
    .filter((q) => q.label.trim())
    .map((q) => ({
      ...q,
      label: q.label.trim(),
      options: isChoice(q.type) ? (q.options ?? []).map((o) => o.trim()).filter(Boolean) : undefined,
    }));
}
