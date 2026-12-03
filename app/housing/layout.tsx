import type { ReactNode } from "react";
import { HousingFrame } from "@/components/housing/housing-frame";

export default function HousingLayout({ children }: { children: ReactNode }) {
  return <HousingFrame>{children}</HousingFrame>;
}
