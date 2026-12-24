import type { ReactNode } from "react";

export const CONTROL =
  "w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-neutral-100 outline-none focus:border-emerald-500";

export default function Campo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-neutral-400">{titulo}</span>
      {children}
    </label>
  );
}
