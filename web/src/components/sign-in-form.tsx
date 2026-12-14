"use client";

import { useState } from "react";
import { signIn } from "@/app/actions";

type RoleOption = { key: string; label: string; people: { id: string; name: string }[] };

const FIELD = "mt-1 block w-full rounded border border-line bg-surface px-2.5 py-1.5 font-normal";

// Two controls: Role, then Name from the people in that role.
export function SignInForm({ roles }: { roles: RoleOption[] }) {
  const [role, setRole] = useState(roles[0].key);
  const people = roles.find((r) => r.key === role)?.people ?? [];
  return (
    <form action={signIn} className="space-y-4">
      <label className="block text-sm font-medium">
        Role
        <select value={role} onChange={(e) => setRole(e.target.value)} className={FIELD}>
          {roles.map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium">
        Name
        <select key={role} name="person_id" required className={FIELD}>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="w-full rounded bg-accent px-3 py-1.5 text-sm font-medium text-surface hover:bg-accent/90">
        Sign in
      </button>
    </form>
  );
}
