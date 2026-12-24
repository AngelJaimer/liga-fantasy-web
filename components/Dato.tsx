import type { ReactNode } from "react";

export default function Dato({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-[10px] uppercase text-neutral-500">{titulo}</div>
      <div>{children}</div>
    </div>
  );
}
