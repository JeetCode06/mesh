"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { getCategories } from "@/lib/api/categories";
import { getClubs } from "@/lib/api/clubs";
import { onboard } from "@/lib/api/users";
import { extractErrorMessage } from "@/lib/api/client";
import type { Category, Club } from "@/lib/api/types";
import { useMeta } from "@/lib/meta/meta-context";

type Step = "name" | "dept" | "categories" | "clubs" | "done";

export default function OnboardPage() {
  const { state, refreshUser } = useAuth();
  const router = useRouter();

  const [step, setStep] = useState<Step>("name");
  const [nameDraft, setName] = useState<string | null>(null);
  const [dept, setDept] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(new Set());
  const [selectedClubs, setSelectedClubs] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const meta = useMeta();
  // The department is read from the roll number when possible.
  const needsDept = state.status === "authenticated" && !state.user.department;
  const name = nameDraft ?? (state.status === "authenticated" ? state.user.name ?? "" : "");

  const onboarded = state.status === "authenticated" && state.user.onboarding_completed;
  useEffect(() => {
    if (onboarded) router.replace("/events");
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, onboarded, router]);

  // Clubs to follow come from the student's own college.
  const collegeSlug = meta?.college?.slug;
  useEffect(() => {
    if (state.status !== "authenticated") return;
    getCategories().catch(() => []).then(setCategories);
    getClubs(1, 50, collegeSlug).then((r) => setClubs(r.data)).catch(() => []);
  }, [state.status, collegeSlug]);

  if (state.status !== "authenticated") {
    return (
      <main className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </main>
    );
  }

  function toggleCategory(id: string) {
    setSelectedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    // clear club selections that no longer match when categories change
    setSelectedClubs(new Set());
  }

  function toggleClub(id: string) {
    setSelectedClubs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const clubsForSelectedCategories = clubs;

  async function handleSubmit() {
    setError(null);
    setSubmitting(true);
    try {
      await onboard({
        name: name.trim(),
        interest_category_ids: [...selectedCategories],
        club_ids_to_follow: [...selectedClubs],
        ...(needsDept ? { department: dept } : {}),
      });
      await refreshUser();
      router.replace("/events");
    } catch (err) {
      setError(extractErrorMessage(err));
      setSubmitting(false);
    }
  }

  // step flow
  const steps: Step[] = needsDept
    ? ["name", "dept", "categories", "clubs"]
    : ["name", "categories", "clubs"];
  const stepIndex = steps.indexOf(step);
  const progress = ((stepIndex + 1) / steps.length) * 100;

  function next() {
    const nextStep = steps[stepIndex + 1];
    if (nextStep) setStep(nextStep);
    else void handleSubmit();
  }

  function canProceed() {
    if (step === "name") return name.trim().length >= 2;
    if (step === "dept") return dept.length > 0;
    if (step === "categories") return true; // optional
    if (step === "clubs") return true; // optional
    return true;
  }

  return (
    <main className="flex-1 flex flex-col">
      {/* Header */}
      <div className="bg-navy px-5 pt-8 pb-6">
        <div className="mx-auto max-w-lg">
          <p className="text-sm text-white/50 font-medium">Welcome to Mesh</p>
          <h1 className="mt-1 text-[24px] font-bold text-white leading-tight">
            Let&apos;s set up your account
          </h1>
          {/* Progress bar */}
          <div className="mt-5 h-1 rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-white/40">
            Step {stepIndex + 1} of {steps.length}
          </p>
        </div>
      </div>

      <div className="flex-1 mx-auto w-full max-w-lg px-5 py-6 flex flex-col gap-4">
        {/* Step: Name */}
        {step === "name" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-semibold text-text-primary">What&apos;s your name?</h2>
              <p className="mt-1 text-sm text-text-secondary">This is how you&apos;ll appear on Mesh.</p>
            </div>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
              className="h-12 rounded-xl border border-divider bg-surface-card px-4 text-sm text-text-primary placeholder:text-text-secondary outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
            />
          </div>
        )}

        {/* Step: Department, when it could not be read from the roll number */}
        {step === "dept" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-semibold text-text-primary">Your department</h2>
              <p className="mt-1 text-sm text-text-secondary">
                Shown on your profile and on your activity points report.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(meta?.departments ?? {}).map(([d, label]) => (
                <button
                  key={d}
                  onClick={() => setDept(d)}
                  className={`px-4 py-2 rounded-full text-sm font-medium border transition ${
                    dept === d
                      ? "bg-primary text-white border-primary"
                      : "bg-surface-card text-text-primary border-divider hover:border-primary"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step: Categories (student) */}
        {step === "categories" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-semibold text-text-primary">What interests you?</h2>
              <p className="mt-1 text-sm text-text-secondary">Pick the kinds of events you&apos;d like to see. You can change this anytime.</p>
            </div>
            {categories.length === 0 ? (
              <p className="text-sm text-text-secondary">No categories found.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => toggleCategory(c.id)}
                    className={`px-4 py-2 rounded-full text-sm font-medium border transition ${
                      selectedCategories.has(c.id)
                        ? "bg-primary text-white border-primary"
                        : "bg-surface-card text-text-primary border-divider hover:border-primary"
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Step: Clubs (student) */}
        {step === "clubs" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-semibold text-text-primary">Follow some clubs</h2>
              <p className="mt-1 text-sm text-text-secondary">
                Follow clubs whose events you don&apos;t want to miss.
              </p>
            </div>
            {clubsForSelectedCategories.length === 0 ? (
              <p className="text-sm text-text-secondary">No clubs to show.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {clubsForSelectedCategories.map((club) => (
                  <button
                    key={club.id}
                    onClick={() => toggleClub(club.id)}
                    className={`flex items-center gap-3 p-3 rounded-xl border text-left transition ${
                      selectedClubs.has(club.id)
                        ? "bg-primary/5 border-primary"
                        : "bg-surface-card border-divider hover:border-primary"
                    }`}
                  >
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-sm font-bold ${
                      selectedClubs.has(club.id) ? "bg-primary text-white" : "bg-navy/10 text-navy"
                    }`}>
                      {club.name[0]}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-text-primary truncate">{club.name}</p>
                      {club.description && (
                        <p className="text-xs text-text-secondary truncate mt-0.5">{club.description}</p>
                      )}
                    </div>
                    {selectedClubs.has(club.id) && (
                      <span className="text-primary text-xs font-semibold shrink-0">Following</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {error && (
          <p className="text-sm text-red-600 text-center">{error}</p>
        )}

        <div className="flex items-center gap-3 mt-2">
          {stepIndex > 0 && (
            <button
              onClick={() => setStep(steps[stepIndex - 1])}
              className="h-12 px-5 rounded-xl border border-divider text-sm font-medium text-text-secondary hover:border-primary transition"
            >
              Back
            </button>
          )}
          <button
            onClick={next}
            disabled={!canProceed() || submitting}
            className="flex-1 h-12 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-40 transition hover:opacity-90"
          >
            {submitting
              ? "Setting up..."
              : stepIndex === steps.length - 1
                ? "Done"
                : "Continue"}
          </button>
        </div>

        {(step === "categories" || step === "clubs") && (
          <button
            onClick={next}
            className="text-center text-sm text-text-secondary hover:text-text-primary transition"
          >
            Skip for now
          </button>
        )}
      </div>
    </main>
  );
}
