import type { ReactNode } from "react";

export default function Dato({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-neutral-400">{titulo}</div>
      <div>{children}</div>
    </div>
  );
}
