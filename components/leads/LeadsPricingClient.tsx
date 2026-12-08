"use client";

import { useState } from "react";
import { LEADS_TIERS } from "@/lib/leads-subscription";
import LeadsPricingActions from "./LeadsPricingActions";

type Props = {
  selectedTier?: string | null;
  initialInterval?: "monthly" | "annual";
  isLoggedIn: boolean;
  currentTier: string | null;
  annualPrices: Partial<Record<"starter" | "pro" | "team", number>>;
};

export default function LeadsPricingClient({ isLoggedIn, currentTier, annualPrices, selectedTier, initialInterval = "monthly" }: Props) {
  const [interval, setInterval] = useState<"monthly" | "annual">(initialInterval);
  const annualAvailable = LEADS_TIERS.every(tier => typeof annualPrices[tier.id] === "number");
  const isAnnual = annualAvailable && interval === "annual";

  return (
    <>
      {initialInterval === "annual" && !annualAvailable && <p role="status">Annual billing is unavailable. Monthly prices are shown.</p>}
      {/* Billing toggle */}
      {annualAvailable && <div className="flex items-center justify-center gap-3 mb-10">
        <span
          className={`text-sm font-medium transition-colors ${
            !isAnnual ? "text-white" : "text-white/40"
          }`}
        >
          Monthly
        </span>
        <button
          onClick={() => setInterval(isAnnual ? "monthly" : "annual")}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
            isAnnual ? "bg-purple-500" : "bg-white/20"
          }`}
          role="switch"
          aria-checked={isAnnual}
          aria-label="Annual billing"
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
              isAnnual ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
        <span
          className={`text-sm font-medium transition-colors flex items-center gap-2 ${
            isAnnual ? "text-white" : "text-white/40"
          }`}
        >
          Annual

        </span>
      </div>}

      {/* Pricing cards */}
      <div className="grid sm:grid-cols-3 gap-6 mb-16">
        {LEADS_TIERS.map((tier) => {
          const annualTotal = annualPrices[tier.id];
          const displayPrice = isAnnual ? ((annualTotal ?? 0) / 12).toFixed(2) : tier.price;

          return (
            <div
              key={tier.id}
              aria-label={selectedTier === tier.id ? `${tier.name}, selected plan` : tier.name}
              style={selectedTier === tier.id ? {outline: "2px solid #5eead4", outlineOffset: 4} : undefined}
              className={`relative rounded-2xl border p-6 ${
                tier.popular
                  ? "border-purple-500/50 bg-purple-900/10"
                  : "border-white/10 bg-white/[0.02]"
              }`}
            >
              {tier.popular && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <span className="rounded-full bg-purple-500 px-3 py-0.5 text-[0.65rem] font-bold text-white uppercase tracking-wider">
                    Most Popular
                  </span>
                </div>
              )}

              <div className="mb-4">
                <h3 className="text-lg font-semibold text-white">{tier.name}</h3>
                <div className="mt-2 flex items-baseline gap-1">
                  <span className="text-3xl font-bold text-white">${displayPrice}</span>
                  <span className="text-white/40 text-sm">/month</span>
                </div>
                {isAnnual && (
                  <p className="text-xs text-white/40 mt-1">
                    ${annualTotal?.toFixed(2)} billed yearly
                  </p>
                )}
              </div>

              <ul className="space-y-2 mb-6">
                {tier.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-white/60">
                    <span className="text-green-400 mt-0.5 shrink-0">✓</span>
                    {f}
                  </li>
                ))}
              </ul>

              <LeadsPricingActions
                tierId={tier.id}
                interval={isAnnual ? "annual" : "monthly"}
                isLoggedIn={isLoggedIn}
                isCurrent={currentTier === tier.id}
              />
            </div>
          );
        })}
      </div>
    </>
  );
}
