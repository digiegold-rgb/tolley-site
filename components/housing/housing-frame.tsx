import type { ReactNode } from "react";
import Link from "next/link";
import { HM_CONTACT_PHONE } from "@/lib/homes";
import { HousingNavigation, HousingThemeSelect } from "./housing-controls";
import "./property.css";

const initialTheme = `try {
  const theme = localStorage.getItem("tolley:housing-theme");
  if (theme === "light" || theme === "dark") {
    document.getElementById("housing-frame").dataset.housingTheme = theme;
  }
} catch {}`;

const hqNavigation = [
  { href: "/hq/housing-acquisition", label: "Calls and inquiries" },
  { href: "/hq?tab=housing", label: "Housing overview" },
  { href: "/hq/foreclosure", label: "Foreclosure" },
  { href: "/hq/housing-intelligence", label: "Housing intelligence" },
  { href: "/hq/housing-workspaces", label: "Buyer workspaces" },
  { href: "/leads/tools/mls", label: "Property research" },
];

export function HousingFrame({ children, workspace }: { children: ReactNode; workspace?: string }) {
  return (
    <div id="housing-frame" className="tolley-site property-portal" data-housing-theme="system" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: initialTheme }} />
      <a href="#housing-content" className="housing-skip">Skip to housing content</a>
      <header className="housing-header">
        <div className="housing-container housing-header-inner">
          <Link href={workspace ? "/hq?tab=housing" : "/housing"} className="housing-wordmark">{workspace ? "Tolley HQ" : "Your KC Homes"}</Link>
          {workspace ? (
            <nav className="housing-nav" aria-label="HQ housing">
              {hqNavigation.map(({ href, label }) => (
                <Link key={href} href={href} aria-current={workspace === href ? "page" : undefined}>{label}</Link>
              ))}
            </nav>
          ) : <HousingNavigation />}
          <div className="housing-header-actions">
            <HousingThemeSelect />
            <a className={workspace ? "housing-secondary" : "housing-primary"} href={`tel:+1${HM_CONTACT_PHONE.replace(/\D/g, "")}`}>Call Jared</a>
          </div>
        </div>
      </header>
      <div id="housing-content" className="tolley-content" tabIndex={-1}>{children}</div>
    </div>
  );
}
