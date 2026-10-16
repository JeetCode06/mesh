"use client";

import { useState, type SubmitEvent } from "react";
import { Building2 } from "lucide-react";
import { TextField } from "@/components/text-field";
import { SelectField } from "@/components/select-field";
import { Button } from "@/components/button";

import type { NewCollegeInput as NewCollege } from "@/lib/api/auth";

const STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
  "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
  "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];

/**
 * Shown when someone signs in with an email from a college Mesh doesn't know:
 * they describe it once, and everyone else from that college joins it.
 */
export function AddCollegeForm({
  domain,
  loading,
  onSubmit,
  onCancel,
}: {
  domain: string | null;
  loading: boolean;
  onSubmit: (college: NewCollege) => void;
  onCancel: () => void;
}) {
  const [college, setCollege] = useState<NewCollege>({ name: "", short_name: "", city: "", state: "" });
  const set = (key: keyof NewCollege) => (value: string) => setCollege((c) => ({ ...c, [key]: value }));

  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    onSubmit({
      name: college.name.trim(),
      short_name: college.short_name.trim(),
      city: college.city.trim(),
      state: college.state,
    });
  }

  return (
    <div>
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden>
        <Building2 size={22} />
      </span>
      <h1 className="mt-4 text-[24px] font-bold leading-tight tracking-tight text-text-primary">Add your college</h1>
      <p className="mt-1.5 text-sm text-text-secondary">
        Nobody from {domain ? <span className="font-medium text-text-primary">{domain}</span> : "your college"} is on Mesh yet.
        Tell us its name and everyone with an email there joins it automatically.
      </p>

      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        <TextField
          id="college-name"
          label="College name"
          placeholder="National Institute of Technology Calicut"
          required
          minLength={3}
          maxLength={150}
          value={college.name}
          onChange={(e) => set("name")(e.target.value)}
        />
        <TextField
          id="college-short"
          label="Short name"
          placeholder="NITC"
          required
          maxLength={20}
          value={college.short_name}
          onChange={(e) => set("short_name")(e.target.value)}
        />
        <div className="grid grid-cols-2 gap-3">
          <TextField
            id="college-city"
            label="City"
            required
            minLength={2}
            maxLength={80}
            value={college.city}
            onChange={(e) => set("city")(e.target.value)}
          />
          <SelectField id="college-state" label="State" required value={college.state} onChange={(e) => set("state")(e.target.value)}>
            <option value="" disabled>
              Choose
            </option>
            {STATES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectField>
        </div>
        <p className="text-xs text-text-secondary">
          You can fix a typo later. The people who run this Mesh check new colleges and mark them verified.
        </p>
        <div className="flex gap-3">
          <Button type="button" variant="outline" onClick={onCancel} className="flex-1">
            Back
          </Button>
          <Button type="submit" loading={loading} className="flex-1">
            Add and continue
          </Button>
        </div>
      </form>
    </div>
  );
}
