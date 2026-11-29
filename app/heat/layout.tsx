import { nunito } from "@/lib/fonts/nunito";
import "./heat.css";
export default function HeatLayout({children}:{children:React.ReactNode}) {
  return <div className={`${nunito.variable} heat-shell`}>{children}</div>;
}
