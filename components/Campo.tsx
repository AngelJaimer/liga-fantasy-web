import type { ReactNode } from "react";

export const CONTROL =
  "h-10 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2.5 text-base sm:text-sm text-neutral-100 hover:border-neutral-500";

export default function Campo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-neutral-400">{titulo}</span>
      {children}
    </label>
  );
}
