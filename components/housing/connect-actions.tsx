"use client";

import { useState } from "react";
import { housingGuideLink, housingInvite, HOUSING_STARTER_PROMPT } from "@/lib/housing-connect-guide";

export function CopyHousingPrompt() {
  const [status, setStatus] = useState("");
  return <div>
    <p className="housing-muted mt-3 leading-7" id="housing-starter-prompt">{HOUSING_STARTER_PROMPT}</p>
    <button type="button" className="housing-secondary mt-4" onClick={async () => {
      try { await navigator.clipboard.writeText(HOUSING_STARTER_PROMPT); setStatus("First message copied. Paste it into your connected chat."); }
      catch { setStatus("Select the first message above and copy it."); }
    }}>Copy first message</button>
    <p role="status" className="housing-copy-status">{status}</p>
  </div>;
}

export function ShareHousingGuide({ app }: { app?: string }) {
  const [status, setStatus] = useState("");
  const [manual, setManual] = useState("");
  const message = housingInvite(app);
  const link = housingGuideLink(app);
  async function copy(value: string, success: string) {
    try { await navigator.clipboard.writeText(value); setManual(""); setStatus(success); }
    catch { setManual(value); setStatus("Select and copy the text below."); }
  }
  return <div>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="housing-primary" onClick={() => copy(link,"Setup link copied. Send it by text or email.")}>Copy setup link</button>
      <button type="button" className="housing-secondary" onClick={() => copy(message,"Invitation copied. Paste it into your message.")}>Copy invitation</button>
      <a className="housing-secondary" href={`mailto:?subject=${encodeURIComponent("Explore homes with your AI and Jared")}&body=${encodeURIComponent(message)}`}>Draft email</a>
      <a className="housing-secondary" href={`sms:?body=${encodeURIComponent(message)}`}>Draft text</a>
    </div>
    <p role="status" className="housing-copy-status">{status}</p>
    {manual && <textarea className="housing-copy-fallback" aria-label="Invitation to copy" readOnly value={manual} onFocus={event=>event.currentTarget.select()}/>}
  </div>;
}
