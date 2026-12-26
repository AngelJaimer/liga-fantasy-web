import type { ReactNode } from "react";

export default function Dato({ titulo, children }: { titulo: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-xs text-neutral-400">{titulo}</div>
      <div>{children}</div>
    </div>
  );
}
