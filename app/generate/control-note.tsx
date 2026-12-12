import type { ReactNode } from "react";

/**
 * Explanation for the control just before this note.
 * It stays out of the layout and shows on hover, keyboard focus, or a tap.
 */
export function ControlNote({ children }: { children: ReactNode }) {
  return (
    <span className="gen-tip">
      <span className="gen-tip-bubble" role="tooltip">{children}</span>
    </span>
  );
}
