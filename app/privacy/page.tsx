import type { Metadata } from "next";

import { LegalPageShell } from "@/components/legal/legal-page-shell";
import {
  LEGAL_BRAND,
  LEGAL_EFFECTIVE_DATE,

  LEGAL_SUPPORT_EMAIL,
} from "@/lib/legal";

export const metadata: Metadata = {
  alternates: { canonical: "https://www.tolley.io/privacy" },
  title: "Privacy Policy | T-Agent",
  description:
    "Privacy Policy for T-Agent | Real Estate Unlocked by Tolley AI, including SMS/mobile data handling and consent protections.",
};

type PrivacySection = {
  heading: string;
  items: string[];
};

const PRIVACY_SECTIONS: PrivacySection[] = [
  {
    heading: "1. Information We Collect",
    items: [
      "Contact information: name, phone number, email address, and brokerage/company name.",
      "Account information: login profile details and subscription status.",
      "Communications data: messages sent via SMS, web chat, email, and support channels.",
      "Usage data: pages visited, searches performed, clicks, device/browser details, IP address, and timestamps.",
      "Transaction data: billing status, plan details, and payment processor records (full payment card numbers are not stored by Tolley AI).",
      "User-submitted content: requests, notes, preferences, and vendor/service inquiries.",
    ],
  },
  {
    heading: "2. How We Use Information",
    items: [
      "Operate and deliver T-Agent | Real Estate Unlocked services.",
      "Send service-related communications and requested SMS messages.",
      "Respond to support requests and account questions.",
      "Improve search quality, recommendations, and product performance.",
      "Maintain security, prevent abuse, and detect fraud.",
      "Process subscriptions and administer accounts.",
      "Comply with legal obligations.",
    ],
  },
  {
    heading: "3. SMS / Mobile Information Privacy",
    items: [
      "If you opt in to SMS messages, your mobile number and consent are used to provide the messaging service you requested.",
      "No mobile information will be shared with third parties/affiliates for marketing or promotional purposes.",
      "All categories above exclude text messaging originator opt-in data and consent; this information will not be shared with any third parties.",
    ],
  },
  {
    heading: "4. How We Share Information",
    items: [
      "Information may be shared with service providers/subprocessors (hosting, analytics, messaging delivery, support), payment processors, professional advisors, legal authorities when required, and during permitted business transfers.",
      "Tolley AI does not sell personal information for third-party marketing.",
    ],
  },
  {
    heading: "5. Cookies and Analytics",
    items: [
      "Cookies and similar technologies may be used to keep you signed in, remember preferences, understand usage, and improve performance.",
      "Housing pages may suggest a city using approximate city/state information from our hosting network. This does not identify your home or use precise device location. Choosing an area saves only that city preference in a six-month cookie; you can clear it through More cities & location preferences on the housing page.",
      "When an interactive housing map becomes visible, your browser loads street tiles from OpenStreetMap. The tile service receives standard web-request information, including your IP address and the map tiles requested. Home markers use permitted listing coordinates, not your device location.",
      "You can manage cookies in your browser settings. Anonymous browser identifiers expire after 12 months; Global Privacy Control and Do Not Track disable the persistent browser identifier.",
      "We record service-page interactions, referral hosts, approved campaign tags, approximate location and device/browser details to understand inquiries. Text links may include an editable reference that connects your message to a website visit. We do not record form keystrokes or arbitrary URL query strings.",
    ],
  },
  {
    heading: "6. Data Retention",
    items: [
      "Anonymous website interaction records are retained for up to 12 months, then reduced to daily totals. Evidence saved with a customer inquiry, selected business conversations and customer-supplied photos are retained for the customer relationship and up to one year afterward, unless legal, financial or dispute requirements require longer retention. Ask us to correct or delete customer information using the contact below.",
    ],
  },
  {
    heading: "7. Data Security",
    items: [
      "Reasonable administrative, technical, and organizational safeguards are used to protect information. No transmission or storage method is 100% secure.",
    ],
  },
  {
    heading: "8. Your Choices and Rights",
    items: [
      "You may update account information, opt out of non-essential communications, and request deletion subject to legal and operational retention requirements.",
      "You may opt out of SMS at any time by replying STOP and request help by replying HELP.",
    ],
  },
  {
    heading: "9. Children's Privacy",
    items: [
      "T-Agent is intended for business use by adults in the real estate industry and is not directed to children under 13.",
    ],
  },
  {
    heading: "10. Third-Party Links and Services",
    items: [
      "The platform may link to third-party websites, vendors, or tools. Tolley AI is not responsible for their privacy practices.",
    ],
  },
  {
    heading: "11. Changes to This Privacy Policy",
    items: [
      "This policy may be updated from time to time. The latest version will be posted with an updated Last Updated date.",
    ],
  },
];

function Section({ heading, items }: PrivacySection) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-white/94 sm:text-xl">{heading}</h2>
      <ul className="space-y-2.5 text-sm leading-6 text-white/83 sm:text-[0.95rem]">
        {items.map((item) => (
          <li key={item} className="flex gap-3">
            <span className="mt-[0.6rem] h-1.5 w-1.5 shrink-0 rounded-full bg-violet-200/80" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <LegalPageShell
      title="Privacy Policy"
      subtitle="This Privacy Policy explains what Tolley AI collects, how it is used, and how your information is protected when using T-Agent."
    >
      <section id="treasure-hauls" className="space-y-3 mb-8"><h2>Treasure Hauls affiliate measurement</h2><p>Treasure Hauls uses affiliate links from Impact for Whatnot. We may receive commissions on qualifying purchases. Clicking an affiliate link sends you through Impact to Whatnot; those services process the click and attribution under their privacy policies.</p><p>Optional Impact page measurement runs on the live-show hub only after you allow it there. It can send page, browser and impression information and use cookies or similar identifiers. We do not send our drop-list emails, phone numbers, buyer details or signed-in account identity to this tag. You can turn off this optional measurement in the hub footer; this reloads the page. Existing third-party cookies can be removed in your browser settings. Affiliate links remain available with page measurement off.</p><p>Our internal reports count link clicks separately from Impact-reported conversions and commissions. <a href="https://impact.com/privacy-policy/">Impact privacy policy</a> · <a href="/live">Manage hub measurement preferences</a></p></section>
      <section className="grid gap-3 rounded-2xl border border-white/14 bg-white/[0.03] p-4 text-sm text-white/84 sm:grid-cols-2 sm:text-[0.94rem]">
        <p>
          <span className="font-semibold text-white/94">Brand: </span>
          {LEGAL_BRAND}
        </p>
        <p>
          <span className="font-semibold text-white/94">Effective Date: </span>
          {LEGAL_EFFECTIVE_DATE}
        </p>
        <p>
          <span className="font-semibold text-white/94">Last Updated: </span>
          {"October 29, 2026"}
        </p>
        <p>
          <span className="font-semibold text-white/94">Support Email: </span>
          <a
            className="underline decoration-white/35 underline-offset-4"
            href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
          >
            {LEGAL_SUPPORT_EMAIL}
          </a>
        </p>
      </section>

      <section id="sms" className="space-y-3 rounded-2xl border border-violet-200/25 bg-violet-300/[0.06] p-4 sm:p-5">
        <h2 className="text-lg font-semibold text-white/95 sm:text-xl">SMS</h2>
        <p className="text-sm leading-6 text-white/84 sm:text-[0.95rem]">
          Mobile information and SMS consent will not be shared with third parties or affiliates for marketing or promotional purposes.
        </p>
        <p className="text-sm leading-6 text-white/84 sm:text-[0.95rem]">
          Tolley Cleanouts texts are described in the{" "}
          <a
            className="underline decoration-white/35 underline-offset-4"
            href="/sms-terms"
          >
            SMS Terms
          </a>
          .
        </p>
      </section>

      {PRIVACY_SECTIONS.map((section) => (
        <Section key={section.heading} heading={section.heading} items={section.items} />
      ))}

      <section className="space-y-3 rounded-2xl border border-violet-200/25 bg-violet-300/[0.06] p-4 sm:p-5">
        <h2 className="text-lg font-semibold text-white/95 sm:text-xl">
          12. Wash &amp; Dry SMS / Mobile Information Privacy
        </h2>
        <p className="text-sm leading-6 text-white/84 sm:text-[0.95rem]">
          This section applies to the Wash &amp; Dry (Your KC Homes LLC) washer-dryer
          rental messaging program at{" "}
          <a
            className="underline decoration-white/35 underline-offset-4"
            href="https://www.tolley.io/wd"
          >
            https://www.tolley.io/wd
          </a>
          . It is in addition to the T-Agent SMS practices above and does not replace
          them.
        </p>
        <ul className="space-y-2.5 text-sm leading-6 text-white/83 sm:text-[0.95rem]">
          {[
            "If you opt in, your mobile number and consent are used only to send recurring account/service texts about your washer-dryer rental, delivery, billing, and repairs.",
            "No mobile information will be shared with third parties or affiliates for marketing or promotional purposes.",
            "Text messaging originator opt-in data and consent will not be shared with any third parties.",
            "Message frequency is up to 8 messages per month. Msg & data rates may apply.",
            "Reply STOP to cancel. Reply HELP for help. Support: jared@yourkchomes.com / 913-283-3826.",
          ].map((item) => (
            <li key={item} className="flex gap-3">
              <span className="mt-[0.6rem] h-1.5 w-1.5 shrink-0 rounded-full bg-violet-200/80" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3 border-t border-white/14 pt-5">
        <h2 className="text-lg font-semibold text-white/94 sm:text-xl">13. Contact Us</h2>
        <p className="text-sm leading-6 text-white/83 sm:text-[0.95rem]">
          {LEGAL_BRAND}
          <br />
          Email:{" "}
          <a
            className="underline decoration-white/35 underline-offset-4"
            href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
          >
            {LEGAL_SUPPORT_EMAIL}
          </a>
          <br />
          Website: https://tolley.io
          <br />
          SMS Support: Reply HELP to your T-Agent number
        </p>
      </section>
    </LegalPageShell>
  );
}
