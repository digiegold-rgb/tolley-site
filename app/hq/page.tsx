"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

import { HQ_OFFERS } from "@/lib/hq";
import { useToast } from "@/components/ui/Toast";
import { HqBk } from "@/components/hq/hq-bk";
import { HqVaterDue } from "@/components/hq/hq-vater-due";
import { HqStudioUsers } from "@/components/hq/hq-studio-users";
import { HqBoard } from "@/components/hq/hq-board";
import { HqLeadDrawer } from "@/components/hq/hq-lead-drawer";
import { HqApprovalQueue } from "@/components/hq/hq-approval-queue";
import {
  HqLicenseReviews,
  type HqLicenseReview,
} from "@/components/hq/hq-license-reviews";
import { HqMoney } from "@/components/hq/hq-money";
import { HqJellyPnl } from "@/components/hq/hq-jelly-pnl";
import { HqEngineStatus } from "@/components/hq/hq-engine-status";
import { HqDgxHealth } from "@/components/hq/hq-dgx-health";
import { HqAiPnl } from "@/components/hq/hq-ai-pnl";
import { HqInbound } from "@/components/hq/hq-inbound";
import { HqDnc } from "@/components/hq/hq-dnc";
import { HqStats } from "@/components/hq/hq-stats";
import { HqEsnKit } from "@/components/hq/hq-esn-kit";
import { HqEstates } from "@/components/hq/hq-estates";
import { HqBusiness } from "@/components/hq/hq-business";
import { HqHousing, HOUSING_AGENT_GUIDE, HOUSING_AGENT_PDF } from "@/components/hq/hq-housing";
import { HqEmpireMap } from "@/components/hq/hq-empire-map";
import { HqFbChats } from "@/components/hq/hq-fb-chats";
import { HqSmsInbox } from "@/components/hq/hq-sms-inbox";
import { HqHaulAppraisals } from "@/components/hq/hq-haul-appraisals";
import { HqPosts } from "@/components/hq/hq-posts";
import { HqTiktokShop } from "@/components/hq/hq-tiktok-shop";
import { HqChannelScoreboard } from "@/components/hq/hq-channel-scoreboard";
import GrowthReport from "./growth/report";
import { HqCustomers } from "@/components/hq/hq-customers";
import { HqSiteVisits } from "@/components/hq/hq-site-visits";
import {
  HqMustComplete,
  type MustCompleteItem,
} from "@/components/hq/hq-must-complete";
import { HqFable5, type Fable5Queue } from "@/components/hq/hq-fable5";
import {
  readApiError,
  type HqLead,
  type HqMoney as HqMoneyData,
  type HqQueueTouch,
  type HqInboundLead,
} from "@/components/hq/types";

type Tab = "customers" | "housing" | "growth" | "business" | "empire" | "must" | "fable5" | "pipeline" | "inbound" | "approvals" | "money" | "sms" | "dnc" | "estates" | "stats" | "site" | "chats" | "hauls" | "posts" | "tiktok" | "bk";

const TABS: readonly Tab[] = ["customers", "business", "housing", "growth", "empire", "must", "fable5", "pipeline", "inbound", "approvals", "money", "sms", "dnc", "estates", "stats", "site", "chats", "hauls", "posts", "tiktok", "bk"];

function isTab(v: string | null): v is Tab {
  return v != null && (TABS as readonly string[]).includes(v);
}

export default function HqPage() {
  // useSearchParams (for ?tab= deep links) requires a Suspense boundary at build.
  return (
    <Suspense fallback={null}>
      <HqPageInner />
    </Suspense>
  );
}

function HqPageInner() {
  const { toast } = useToast();

  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);

  const searchParams = useSearchParams();
  const urlTab = searchParams.get("tab");
  const [tab, setTab] = useState<Tab>(isTab(urlTab) ? urlTab : "business");

  // Keep the URL shareable — replaceState avoids a Next navigation/remount.
  // SMS threads deep-link as /hq?tab=sms&phone=9132833826 — don't strip phone.
  useEffect(() => {
    if (tab === "business") {
      if (window.location.pathname + window.location.search !== "/hq") window.history.replaceState(null, "", "/hq");
      return;
    }
    const phone = tab === "sms" ? searchParams.get("phone") : null;
    const qs = new URLSearchParams({ tab });
    if (phone) qs.set("phone", phone);
    if (tab === "customers" && searchParams.get("customer")) qs.set("customer", searchParams.get("customer")!);
    if (tab === "customers" && searchParams.get("q")) qs.set("q", searchParams.get("q")!);
    const nextUrl = `/hq?${qs.toString()}`;
    if (window.location.pathname + window.location.search !== nextUrl) window.history.replaceState(null, "", nextUrl);
  }, [tab, searchParams]);
  const [mustOpen, setMustOpen] = useState<MustCompleteItem[]>([]);
  const [mustDone, setMustDone] = useState<MustCompleteItem[]>([]);
  const [mustLoading, setMustLoading] = useState(false);
  const [mustBusyId, setMustBusyId] = useState<string | null>(null);
  const [leads, setLeads] = useState<HqLead[]>([]);
  const [drafts, setDrafts] = useState<HqQueueTouch[]>([]);
  const [offerFilter, setOfferFilter] = useState<string>("all");
  const [selected, setSelected] = useState<HqLead | null>(null);
  const [saving, setSaving] = useState(false);
  const [queueLoading, setQueueLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [money, setMoney] = useState<HqMoneyData | null>(null);
  const [moneyLoading, setMoneyLoading] = useState(false);
  const [inbound, setInbound] = useState<HqInboundLead[]>([]);
  const [inboundCounts, setInboundCounts] = useState<Record<string, number>>({});
  const [inboundLoading, setInboundLoading] = useState(false);
  const [inboundBusyId, setInboundBusyId] = useState<string | null>(null);
  const [licenseReviews, setLicenseReviews] = useState<HqLicenseReview[]>([]);
  const [licenseLoading, setLicenseLoading] = useState(false);
  const [licenseBusyId, setLicenseBusyId] = useState<string | null>(null);
  const [fable5, setFable5] = useState<Fable5Queue | null>(null);
  const [fable5Loading, setFable5Loading] = useState(false);
  const [smsNeedsSend, setSmsNeedsSend] = useState(0);

  // ─── Data loaders ───
  const loadLeads = useCallback(async () => {
    const r = await fetch("/api/hq/leads");
    if (!r.ok) throw new Error(await readApiError(r, "Failed to load leads"));
    const d = await r.json();
    setLeads(d.leads);
    return d.leads as HqLead[];
  }, []);

  const loadDrafts = useCallback(async () => {
    setQueueLoading(true);
    try {
      const r = await fetch("/api/hq/touches?status=draft");
      if (!r.ok) throw new Error(await readApiError(r, "Failed to load drafts"));
      const d = await r.json();
      setDrafts(d.touches);
    } catch (err) {
      toast({
        title: "Failed to load drafts",
        description: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setQueueLoading(false);
    }
  }, [toast]);

  const loadLicenseReviews = useCallback(async () => {
    setLicenseLoading(true);
    try {
      const r = await fetch("/api/hq/license-reviews");
      if (!r.ok) throw new Error(await readApiError(r, "Failed to load license reviews"));
      const d = await r.json();
      setLicenseReviews(d.reviews);
    } catch (err) {
      toast({
        title: "Failed to load license reviews",
        description: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setLicenseLoading(false);
    }
  }, [toast]);

  const loadInbound = useCallback(async () => {
    setInboundLoading(true);
    try {
      const r = await fetch("/api/hq/inbound");
      if (!r.ok) throw new Error(await readApiError(r, "Failed to load inbound"));
      const d = await r.json();
      setInbound(d.leads);
      setInboundCounts(d.counts ?? {});
    } catch (err) {
      toast({
        title: "Failed to load inbound leads",
        description: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setInboundLoading(false);
    }
  }, [toast]);

  async function advanceInbound(id: string, status: string) {
    setInboundBusyId(id);
    try {
      const r = await fetch(`/api/hq/inbound/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!r.ok) throw new Error(await readApiError(r, "Update failed"));
      await loadInbound();
    } catch (err) {
      toast({ title: "Update failed", description: err instanceof Error ? err.message : String(err), variant: "error" });
    } finally {
      setInboundBusyId(null);
    }
  }

  async function noteInbound(id: string, note: string): Promise<boolean> {
    setInboundBusyId(id);
    try {
      const r = await fetch(`/api/hq/inbound/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      if (!r.ok) throw new Error(await readApiError(r, "Save failed"));
      await loadInbound();
      return true;
    } catch (err) {
      toast({ title: "Save failed", description: err instanceof Error ? err.message : String(err), variant: "error" });
      return false;
    } finally {
      setInboundBusyId(null);
    }
  }

  async function replyInbound(id: string, subject: string, body: string): Promise<boolean> {
    setInboundBusyId(id);
    try {
      const r = await fetch(`/api/hq/inbound/${id}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, body }),
      });
      if (!r.ok) throw new Error(await readApiError(r, "Send failed"));
      const d = await r.json();
      toast({ title: "Reply sent", description: `Sent to ${d.to}` });
      await loadInbound();
      return true;
    } catch (err) {
      toast({ title: "Send failed", description: err instanceof Error ? err.message : String(err), variant: "error" });
      return false;
    } finally {
      setInboundBusyId(null);
    }
  }

  const loadMust = useCallback(async () => {
    setMustLoading(true);
    try {
      const r = await fetch("/api/hq/must-complete");
      if (!r.ok) throw new Error(await readApiError(r, "Failed to load Must Complete queue"));
      const d = await r.json();
      setMustOpen(d.open);
      setMustDone(d.done);
    } catch (err) {
      toast({
        title: "Failed to load Must Complete queue",
        description: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setMustLoading(false);
    }
  }, [toast]);

  async function setMustStatus(id: string, status: "open" | "done" | "dismissed"): Promise<boolean> {
    setMustBusyId(id);
    try {
      const r = await fetch(`/api/hq/must-complete/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!r.ok) throw new Error(await readApiError(r, "Update failed"));
      if (status === "done") toast({ title: "Checked off ✓", variant: "success" });
      await loadMust();
      return true;
    } catch (err) {
      toast({ title: "Update failed", description: err instanceof Error ? err.message : String(err), variant: "error" });
      return false;
    } finally {
      setMustBusyId(null);
    }
  }

  // Fable 5 Concierge queue — PIN cookie auth (same-origin fetch sends it).
  const loadFable5 = useCallback(async () => {
    setFable5Loading(true);
    try {
      const r = await fetch("/api/vater/concierge/queue", { credentials: "same-origin" });
      if (!r.ok) throw new Error(await readApiError(r, "Failed to load Fable 5 queue"));
      const d = (await r.json()) as Fable5Queue;
      setFable5(d);
    } catch (err) {
      toast({
        title: "Failed to load Fable 5 queue",
        description: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setFable5Loading(false);
    }
  }, [toast]);

  const loadSmsCounts = useCallback(async () => {
    try {
      const r = await fetch("/api/hq/sms");
      if (!r.ok) return;
      const d = (await r.json()) as { counts?: { needsSend?: number } };
      setSmsNeedsSend(d.counts?.needsSend ?? 0);
    } catch {
      // badge is best-effort — the tab itself surfaces errors
    }
  }, []);

  const loadMoney = useCallback(async () => {
    setMoneyLoading(true);
    try {
      const r = await fetch("/api/hq/money");
      if (!r.ok) throw new Error(await readApiError(r, "Failed to load money data"));
      const d = await r.json();
      setMoney(d);
    } catch (err) {
      toast({
        title: "Failed to load money data",
        description: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setMoneyLoading(false);
    }
  }, [toast]);

  // ─── Auth check on mount (401 = show PIN screen, anything else = error) ───
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/hq/leads");
        if (r.status === 401) return; // not logged in — expected
        if (!r.ok) throw new Error(await readApiError(r, "Failed to load leads"));
        const d = await r.json();
        setLeads(d.leads);
        setAuthed(true);
      } catch (err) {
        toast({
          title: "Growth HQ failed to load",
          description: err instanceof Error ? err.message : String(err),
          variant: "error",
        });
      } finally {
        setChecking(false);
      }
    })();
  }, [toast]);

  useEffect(() => {
    if (authed) {
      loadMust();
      loadDrafts();
      loadMoney();
      loadLicenseReviews();
      loadInbound();
      loadFable5();
      loadSmsCounts();
    }
  }, [authed, loadMust, loadDrafts, loadMoney, loadLicenseReviews, loadInbound, loadFable5, loadSmsCounts]);

  // Keep the 📜 Fable 5 pill count honest while another tab is open.
  useEffect(() => {
    if (!authed) return;
    const t = setInterval(() => {
      void loadFable5();
    }, 30_000);
    return () => clearInterval(t);
  }, [authed, loadFable5]);

  // ─── Login ───


  // ─── Logout ───
  async function handleLogout() {
    try {
      const r = await fetch("/api/hq/logout", { method: "POST" });
      if (!r.ok) throw new Error(await readApiError(r, "Sign out failed"));
    } catch (err) {
      toast({
        title: "Sign out failed",
        description: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
      return;
    }
    // Drop every loaded row with the session — the next person at this screen
    // should see the PIN prompt, not the last operator's pipeline.
    setAuthed(false);
    setLeads([]);
    setDrafts([]);
    setInbound([]);
    setMoney(null);
    setFable5(null);
    setSelected(null);
  }

  // ─── Lead save (drawer) ───
  async function saveLead(id: string, fields: Record<string, string | number | null>) {
    setSaving(true);
    try {
      const r = await fetch(`/api/hq/leads/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      if (!r.ok) throw new Error(await readApiError(r, "Save failed"));
      const d = await r.json();
      setLeads((prev) => prev.map((l) => (l.id === id ? d.lead : l)));
      toast({ title: "Lead saved", variant: "success" });
      return true;
    } catch (err) {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  // ─── License review actions ───
  async function resolveLicense(id: string, action: "approve" | "reject") {
    setLicenseBusyId(id);
    try {
      const r = await fetch(`/api/hq/license-reviews/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!r.ok) throw new Error(await readApiError(r, "Update failed"));
      toast({
        title:
          action === "approve"
            ? "License approved — digest keeps flowing"
            : "Rejected — subscription canceled",
        variant: "success",
      });
      await loadLicenseReviews();
    } catch (err) {
      toast({
        title: "License review failed",
        description: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setLicenseBusyId(null);
    }
  }

  // ─── Touch actions (approval queue) ───
  async function patchTouch(
    id: string,
    payload: Record<string, string>,
    successTitle: string
  ): Promise<boolean> {
    setBusyId(id);
    try {
      const r = await fetch(`/api/hq/touches/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error(await readApiError(r, "Update failed"));
      toast({ title: successTitle, variant: "success" });
      await loadDrafts();
      return true;
    } catch (err) {
      toast({
        title: "Update failed",
        description: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
      return false;
    } finally {
      setBusyId(null);
    }
  }

  // ─── Derived stats ───
  const dncCount = leads.filter((l) => l.stage === "do_not_contact").length;
  const moneyCount = money
    ? money.wd.pastDue.length + money.wd.pendingApproval.length + money.invoices.open.length
    : undefined;
  const boardLeads =
    offerFilter === "all" ? leads : leads.filter((l) => l.offer === offerFilter);

  // ─── Tab bar helpers ───
  // One shape for every tab pill; per-tab tints are classes in hq.css.
  function tabPill(id: Tab, label: string, count?: number, tint?: string) {
    return (
      <button
        className={`tab-btn${tint ? ` ${tint}` : ""}${tab === id ? " active" : ""}`}
        onClick={() => setTab(id)}
        aria-current={tab === id ? "true" : undefined}
      >
        {label}
        {count ? ` (${count})` : ""}
      </button>
    );
  }

  // <details> has no built-in dismiss, so a stray open Docs/Ideas menu would
  // sit over the page until re-clicked. Close on outside-click and on Escape.
  const docsRef = useRef<HTMLDetailsElement>(null);
  const ideasRef = useRef<HTMLDetailsElement>(null);
  const closeDocs = () => {
    if (docsRef.current) docsRef.current.open = false;
  };
  const closeIdeas = () => {
    if (ideasRef.current) ideasRef.current.open = false;
  };
  useEffect(() => {
    function onPointerDown(e: MouseEvent) {
      for (const el of [docsRef.current, ideasRef.current]) {
        if (el?.open && !el.contains(e.target as Node)) el.open = false;
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      for (const el of [docsRef.current, ideasRef.current]) {
        if (el?.open) el.open = false;
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // ─── Screens ───
  if (checking) {
    return (
      <div className="auth-screen">
        <div style={{ color: "#666" }}>Loading…</div>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="auth-screen">
        <div className="auth-box">
          <h2>Growth HQ</h2>
          <p>Use your owner account and authenticator to continue.</p>
          <a className="btn btn-primary" href={"/login?"+new URLSearchParams({callbackUrl: isTab(urlTab) ? `/hq?tab=${urlTab}` : "/hq"})}>Sign in securely</a>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Top bar */}
      <div className="topbar">
        <span className="title">Growth HQ</span>
        <div className="actions">
          <HqAiPnl />
          <HqEngineStatus />
          <button
            className="btn btn-sm"
            onClick={() => {
              loadLeads().catch((err) =>
                toast({
                  title: "Refresh failed",
                  description: err instanceof Error ? err.message : String(err),
                  variant: "error",
                })
              );
              loadMust();
              loadDrafts();
              loadMoney();
              loadLicenseReviews();
              loadInbound();
              loadFable5();
              loadSmsCounts();
            }}
          >
            ↻ Refresh
          </button>
          <button className="btn btn-sm" onClick={handleLogout} title="Clear the admin session on this device">
            Sign out
          </button>
        </div>
      </div>

      <div className="hq-content">
        {/* The funnel stat row (Scraped/Enriched/…/New This Week) lived here
            until 2026-08-19 — Jared never read it, so it's gone. The same
            numbers still exist inside the Pipeline board itself. */}

        {/* Live DGX vitals — pushed every 30s by dgx-health-push.sh, visible
            on every tab. Stale >2 min = the box itself is dark. */}
        <div className="dgx-health">
          <HqDgxHealth />
        </div>

        {/* Tab bar. Grouped Ops | Growth; the strip scrolls sideways
            (see hq.css) so adding a tab never widens the page. Docs and the
            offer filter sit outside the scroller — an overflow container would
            clip the open Docs menu. */}
        <div className="tab-bar">
          <div className="tab-strip">
            {/* Ops */}
            {tabPill("business", "Business")}
            {tabPill("housing", "Housing", undefined, "tab-housing")}
            {tabPill("customers", "Customers")}
            {tabPill("growth", "↗ Growth", undefined, "tab-growth")}
            {tabPill("empire", "🗺️ Empire", undefined, "tab-empire")}
            {tabPill("must", "🎯 Must Complete", mustOpen.length, "tab-must")}
            {tabPill(
              "fable5",
              "📜 Fable 5",
              (fable5?.counts.queued ?? 0) + (fable5?.counts.needs_info ?? 0),
              "tab-fable5",
            )}
            {tabPill("money", "Money", moneyCount)}
            {tabPill("sms", "💬 SMS", smsNeedsSend, "tab-sms")}
            {tabPill("site", "🌐 Site")}

            <span className="tab-sep" aria-hidden="true" />

            {/* Growth */}
            {tabPill("pipeline", "Pipeline")}
            {tabPill("inbound", "Inbox", inboundCounts.new)}
            {tabPill("posts", "📡 Posts")}
            {tabPill("bk", "⚡ BK", undefined, "tab-bk")}
          </div>

          <div className="tab-bar-end">
            {/* Everything reviewed-occasionally lives in the Ideas dropdown
                (2026-08-19): Approvals, Estates, DNC, Generate, Persona,
                Stats, Chats, Hauls, TikTok. Sits outside the scroller for the
                same clipping reason as Docs. */}
            <details className="tab-docs" ref={ideasRef}>
              <summary className="tab-btn">💡 Ideas ▾</summary>
              <div className="tab-docs-menu">
                <button onClick={() => { setTab("approvals"); closeIdeas(); }}>
                  Approvals{drafts.length + licenseReviews.length ? ` (${drafts.length + licenseReviews.length})` : ""}
                </button>
                <button onClick={() => { setTab("estates"); closeIdeas(); }}>Estates</button>
                <button onClick={() => { setTab("dnc"); closeIdeas(); }}>
                  Contacted / DNC{dncCount ? ` (${dncCount})` : ""}
                </button>
                <button onClick={() => { setTab("stats"); closeIdeas(); }}>Stats</button>
                <button onClick={() => { setTab("chats"); closeIdeas(); }}>Chats</button>
                <button onClick={() => { setTab("hauls"); closeIdeas(); }}>💎 Hauls</button>
                <button onClick={() => { setTab("tiktok"); closeIdeas(); }}>🛍 TikTok</button>
                <a href="/hq/shop-videos" onClick={closeIdeas}>Shop Video Batch</a>
                <a href="/hq/content-income" onClick={closeIdeas}>Content income</a>
                <a href="/route" onClick={closeIdeas}>Delivery history & map</a>
                <a href="/wd/activity" onClick={closeIdeas}>Washer & dryer activity</a>
                {/* Route links, not tab states. */}
                <a href="/vater" onClick={closeIdeas}>🏭 Vater owner tools</a>
                <a href="/water" onClick={closeIdeas}>💧 Pool water dashboard</a>
                <a
                  href="/stream"
                  onClick={closeIdeas}
                  title="Stream — live remote: Go Live / End / Privacy for the house OBS pipeline"
                >
                  📡 Stream
                </a>
                <a href="/stream/assistant" onClick={closeIdeas}>
                  Show Assistant
                </a>
                <a href="/stream/mac-mini" onClick={closeIdeas}>
                  Mac mini hub
                </a>
                <a
                  href="/generate"
                  onClick={closeIdeas}
                  title="Generate — Qwen 3.8 director + prompt → image / video"
                >
                  ✨ Generate
                </a>
                {/* /persona is gated by a NextAuth admin session, not the /hq
                    PIN (HQ-03) — opens in its own tab so a 401 doesn't cost
                    the HQ session. */}
                <a
                  href="/persona"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeIdeas}
                  title="Persona Editor — owner account required; opens in a new tab."
                >
                  💃 Persona <span className="doc-sub">needs site login</span>
                </a>
              </div>
            </details>

            {/* Read-once briefs live in one dropdown so the next PDF doesn't
                cost another tab's worth of bar. Static files in /public/research. */}
            <details className="tab-docs" ref={docsRef}>
              <summary className="tab-btn">📄 Docs ▾</summary>
              <div className="tab-docs-menu">
                <a href={HOUSING_AGENT_GUIDE} target="_blank" rel="noopener noreferrer" onClick={closeDocs}>
                  Your KC Homes — Agent guide
                  <span className="doc-sub">Client AI setup, home comparisons, private research and a five-minute office demo — Dec 3, 2026</span>
                </a>
                <a href={HOUSING_AGENT_PDF} target="_blank" rel="noopener noreferrer" onClick={closeDocs}>
                  Your KC Homes — Download agent guide PDF
                  <span className="doc-sub">Share or print the guide for another agent</span>
                </a>
                <a href="/stream/mac-mini" onClick={closeDocs}>
                  Mac mini — setup &amp; connections
                  <span className="doc-sub">Setup download, Screen Sharing, Spark SSH, Safari assistant and shared-file servers</span>
                </a>
                <a href="/stream/guide" onClick={closeDocs}>
                  📡 Streaming &amp; Show Assistant guide
                  <span className="doc-sub">Next-show checklist, one Show Assistant, automatic inventory updates, Windows Whatnot, and Facebook previews — Sep 30, 2026</span>
                </a>
                <a
                  href="/research/whatnot-market-study-2026-09-20.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeDocs}
                >
                  Whatnot — Market, Margins &amp; Sourcing
                  <span className="doc-sub">Four live seller case studies, five charts, product photos, real sourcing and a starter-budget test — Sep 20, 2026</span>
                </a>
                <a
                  href="/research/your-kc-homes-funding-2026-09.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeDocs}
                >
                  💵 Your KC Homes — Grants &amp; Growth Loans
                  <span className="doc-sub">Missouri and federal funding options for real estate and washer/dryer service, eligibility, lender contacts, and a 30-day plan — Sep 12, 2026</span>
                </a>
                <a
                  href="/research/jelly-ad-plan-2026-09.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeDocs}
                >
                  🎥 Jelly Ad — Lady V2, 28 segments
                  <span className="doc-sub">The feature-film ad plan: why &quot;cartoony&quot; wasn&apos;t Lady, native 1080p vs 4K pricing, the 15 features, the fit and the loft, all 28 segment lines, the cut table, and the cost — Sep 1, 2026</span>
                </a>
                <a
                  href="/research/jelly-studio-capabilities-2026-08.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeDocs}
                >
                  🎬 Jelly Studio — What a User Can Do
                  <span className="doc-sub">Every action in /animate, screen by screen, with the tier that unlocks it — 188 actions across 37 screens, the golden path, who gets what, and three honest gaps — Aug 25, 2026</span>
                </a>
                <a
                  href="/research/zernio-integration-2026-08.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeDocs}
                >
                  🔌 Zernio Integration
                  <span className="doc-sub">The one social-publishing API under tolley.io + /animate — both lanes, the 18 connected accounts, pricing, webhooks, every gotcha — Aug 19, 2026</span>
                </a>
                <a
                  href="/research/lady-video-system-v2-2026-08.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeDocs}
                >
                  🎬 Lady Video System V2
                  <span className="doc-sub">The four daily lanes + the new cinema lane (Seedance 2.0 on fal.ai) — the fal payload that worked, the boxed proof-estate-01 post-mortem ($57.39, 26 takes, the upscale + audio lessons), and the go-forward playbook — Aug 23, 2026</span>
                </a>
                <a
                  href="/research/lady-video-system-2026-08.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeDocs}
                >
                  🎬 Lady Video System <span className="doc-sub">(V1 archive)</span>
                  <span className="doc-sub">How a lady video is actually made — every stage with real frames + timestamps, all four lanes, every internet call, how the links are built, what it costs — Aug 18, 2026 · superseded by V2</span>
                </a>
                <a
                  href="/research/jelly-competitor-gaps-2026-08.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeDocs}
                >
                  🥊 Competitor Gaps
                  <span className="doc-sub">What TubeGen/Vidnoz/Argil/StoryShort/NoLang/Zebracat/Faceless.so have that Jelly doesn&apos;t — and how we add it — Aug 16, 2026</span>
                </a>
                <a
                  href="/research/jelly-beta-launch-2026-08.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeDocs}
                >
                  🚀 Jelly Beta Launch
                  <span className="doc-sub">Research swarm findings + 4-phase plan to ship /animate as an invite-only beta — Aug 15, 2026</span>
                </a>
                <a
                  href="/research/hq-animate-overhaul-2026-08.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeDocs}
                >
                  🛠 HQ + Animate Overhaul
                  <span className="doc-sub">Audit, security, dead-ends fixed; /animate made sellable — Aug 15, 2026</span>
                </a>
                <a
                  href="/research/hardware-upgrade-plan-2026-08.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeDocs}
                >
                  🔧 Hardware Plan
                  <span className="doc-sub">16TB vs 12TB settled, where to buy, second GB10 — Aug 14, 2026</span>
                </a>
                <a
                  href="/research/youtube-video-length-2026.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeDocs}
                >
                  📄 YT Length Study
                  <span className="doc-sub">What video length is actually correct for YouTube — Aug 2026</span>
                </a>
                {/* Storefront stocking worklist — parked here 2026-08-19; the
                    shelves shipped 8/13 and this is reference now. */}
                <a href="/hq/storefront" onClick={closeDocs}>
                  🛒 Storefront
                  <span className="doc-sub">Amazon storefront stocking worklist — shelves shipped Aug 13, kept for reference</span>
                </a>
              </div>
            </details>

            {tab === "pipeline" && (
              <select
                value={offerFilter}
                onChange={(e) => setOfferFilter(e.target.value)}
                aria-label="Filter pipeline by offer"
                style={{ padding: "5px 10px", border: "1px solid var(--hq-border)", borderRadius: 8, fontSize: 12, fontWeight: 600, background: "#fff" }}
              >
                <option value="all">All offers</option>
                {HQ_OFFERS.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        {tab === "housing" ? (
          <HqHousing />
        ) : tab === "growth" ? (
          <GrowthReport />
        ) : tab === "business" ? (
          <HqBusiness />
        ) : tab === "empire" ? (
          <HqEmpireMap />
        ) : tab === "must" ? (
          <>
            <HqVaterDue />
            <HqStudioUsers />
            <HqMustComplete
              open={mustOpen}
              done={mustDone}
              loading={mustLoading}
              busyId={mustBusyId}
              onRefresh={loadMust}
              onSetStatus={setMustStatus}
            />
          </>
        ) : tab === "fable5" ? (
          <HqFable5 data={fable5} loading={fable5Loading} onRefresh={loadFable5} />
        ) : tab === "pipeline" ? (
          <HqBoard leads={boardLeads} onSelect={setSelected} />
        ) : tab === "inbound" ? (
          <HqInbound
            leads={inbound}
            counts={inboundCounts}
            loading={inboundLoading}
            busyId={inboundBusyId}
            onRefresh={loadInbound}
            onAdvance={advanceInbound}
            onNote={noteInbound}
            onReply={replyInbound}
          />
        ) : tab === "money" ? (
          <>
            <HqJellyPnl />
            <HqMoney money={money} loading={moneyLoading} onRefresh={loadMoney} />
          </>
        ) : tab === "sms" ? (
          <HqSmsInbox onCounts={setSmsNeedsSend} />
        ) : tab === "estates" ? (
          <>
            <HqEsnKit />
            <HqEstates />
          </>
        ) : tab === "stats" ? (
          <>
            <HqChannelScoreboard />
            <HqStats />
          </>
        ) : tab === "customers" ? (
          <HqCustomers />
        ) : tab === "site" ? (
          <HqSiteVisits />
        ) : tab === "chats" ? (
          <HqFbChats />
        ) : tab === "hauls" ? (
          <HqHaulAppraisals />
        ) : tab === "posts" ? (
          <HqPosts />
        ) : tab === "tiktok" ? (
          <HqTiktokShop />
        ) : tab === "bk" ? (
          <HqBk />
        ) : tab === "dnc" ? (
          <HqDnc
            leads={leads}
            busy={saving}
            onMarkDnc={(id) => saveLead(id, { stage: "do_not_contact" })}
          />
        ) : (
          <>
            <HqLicenseReviews
              reviews={licenseReviews}
              loading={licenseLoading}
              busyId={licenseBusyId}
              onRefresh={loadLicenseReviews}
              onApprove={(id) => resolveLicense(id, "approve")}
              onReject={(id) => resolveLicense(id, "reject")}
            />
            <HqApprovalQueue
              touches={drafts}
              loading={queueLoading}
              busyId={busyId}
              onRefresh={loadDrafts}
              onApprove={(id) => patchTouch(id, { action: "approve" }, "Approved")}
              onDiscard={(id) => patchTouch(id, { action: "discard" }, "Draft discarded")}
              onSaveEdit={(id, subject, body) => patchTouch(id, { subject, body }, "Draft updated")}
            />
          </>
        )}
      </div>

      {selected && (
        <HqLeadDrawer
          lead={leads.find((l) => l.id === selected.id) ?? selected}
          saving={saving}
          onClose={() => setSelected(null)}
          onSave={saveLead}
        />
      )}
    </div>
  );
}
