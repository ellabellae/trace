"use client";

import { useFormStatus } from "react-dom";

const STYLE = {
  primary: "bg-accent text-surface hover:bg-accent/90",
  plain: "border border-ink/30 bg-surface hover:bg-paper",
};

export function SubmitButton({ children, kind = "primary" }: { children: React.ReactNode; kind?: keyof typeof STYLE }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-60 ${STYLE[kind]}`}>
      {children}
    </button>
  );
}
