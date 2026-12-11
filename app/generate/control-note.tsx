import type { ReactNode } from "react";

/** One muted line under a Generate control. */
export function ControlNote({ children }: { children: ReactNode }) {
  return <p className="gen-control-note">{children}</p>;
}
