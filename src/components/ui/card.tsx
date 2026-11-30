import type { ReactNode } from "react";

/** Superfície clara sobre o creme, com borda discreta e cantos arredondados. */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-sepia bg-papel p-6 shadow-cartao ${className}`.trim()}>
      {children}
    </div>
  );
}
