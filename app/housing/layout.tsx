import type { ReactNode } from "react";
import Link from "next/link";
import { HM_CONTACT_PHONE } from "@/lib/homes";
import { HousingNavigation, HousingThemeSelect } from "@/components/housing/housing-controls";
import "@/components/housing/property.css";

const initialTheme = `try {
  const theme = localStorage.getItem("tolley:housing-theme");
  if (theme === "light" || theme === "dark") {
    document.getElementById("housing-frame").dataset.housingTheme = theme;
  }
} catch {}`;

export default function HousingLayout({ children }: { children: ReactNode }) {
  return (
    <div id="housing-frame" className="tolley-site property-portal" data-housing-theme="system" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: initialTheme }} />
      <a href="#housing-content" className="housing-skip">Skip to housing content</a>
      <header className="housing-header">
        <div className="housing-container housing-header-inner">
          <Link href="/housing" className="housing-wordmark">Your KC Homes</Link>
          <HousingNavigation />
          <div className="housing-header-actions">
            <HousingThemeSelect />
            <a className="housing-primary" href={`tel:+1${HM_CONTACT_PHONE.replace(/\D/g, "")}`}>Call Jared</a>
          </div>
        </div>
      </header>
      <div id="housing-content" className="tolley-content" tabIndex={-1}>{children}</div>
    </div>
  );
}
