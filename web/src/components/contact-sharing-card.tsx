"use client";

import { useEffect, useState } from "react";
import { getPerson } from "@/lib/api/people";
import { updateProfile } from "@/lib/api/users";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/button";

/** Phone number and whether connections may see it. */
export function ContactSharingCard({ userId, showPhone }: { userId: string; showPhone: boolean }) {
  const { toast } = useToast();
  const [phone, setPhone] = useState("");
  const [share, setShare] = useState(showPhone);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // The signed-in user object leaves the phone out; your own profile has it.
    getPerson(userId)
      .then((me) => setPhone(me.contact?.phone ?? ""))
      .catch(() => {});
  }, [userId]);

  async function save() {
    setSaving(true);
    try {
      await updateProfile(userId, { phone: phone.trim() || null, show_phone: share });
      toast("Contact sharing saved.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-3">
      <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Contact sharing</p>
      <p className="text-xs text-text-secondary">
        People you connect with see your email. Your phone is shown to them only if you allow it.
      </p>
      <TextField
        id="phone"
        label="Phone"
        type="tel"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        placeholder="+91 98765 43210"
      />
      <label className="flex items-center gap-2 text-sm text-text-primary cursor-pointer">
        <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="h-4 w-4" />
        Show my phone to connections
      </label>
      <Button onClick={() => void save()} loading={saving} variant="outline" className="w-full">
        Save
      </Button>
    </div>
  );
}
