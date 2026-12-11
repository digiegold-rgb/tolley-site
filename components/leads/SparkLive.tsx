"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { isStale, type Lane, type SparkSnapshot } from "@/lib/leads/spark-live";
import styles from "./spark-live.module.css";

const lanes: { id: Lane; title: string; description: string; number: string }[] = [
  { id: "queued", title: "Waiting", description: "Ready for a worker", number: "01" },
  { id: "research", title: "Checking", description: "Sources & evidence", number: "02" },
  { id: "review", title: "Ready to review", description: "Research finished", number: "03" },
  { id: "attention", title: "Needs attention", description: "Partial or interrupted", number: "!" },
];
function age(date: string | null, now: number) {
  if (!date || !Number.isFinite(Date.parse(date))) return "No observation";
  const seconds = Math.max(0, Math.floor((now - Date.parse(date)) / 1000));
  return seconds < 60 ? `${seconds}s ago` : seconds < 3600 ? `${Math.floor(seconds / 60)}m ago` : seconds < 86400 ? `${Math.floor(seconds / 3600)}h ago` : `${Math.floor(seconds / 86400)}d ago`;
}
function metric(value: number | null | undefined, suffix = "") { return value == null ? "Unknown" : `${Math.round(value * 10) / 10}${suffix}`; }
function label(value: string) { return value.replaceAll(/[-_]/g, " "); }

export default function SparkLive() {
  const [data, setData] = useState<SparkSnapshot | null>(null);
  const [error, setError] = useState("");
  const [paused, setPaused] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [filter, setFilter] = useState<Lane | "all">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (paused) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      setLoading(true);
      try {
        const response = await fetch("/api/leads/spark-live", { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]) });
        if ([401, 403].includes(response.status)) { setData(null); throw new Error("Owner sign-in and MFA are required. Sign in again to continue."); }
        if (!response.ok) throw new Error("Activity updates are unavailable. Last recorded observations may be out of date.");
        const next = await response.json();
        if (!next || !Array.isArray(next.jobs) || !Array.isArray(next.sources) || !next.worker || !Number.isFinite(Date.parse(next.checkedAt))) throw new Error("The activity response could not be read. Try refreshing.");
        if (!controller.signal.aborted) { setData(next); setError(""); setNow(Date.now()); }
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Activity updates are unavailable.");
      } finally {
        if (!controller.signal.aborted) { setLoading(false); timer = setTimeout(load, 10_000); }
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [paused, refresh]);

  const heartbeatFresh = Boolean(data && !isStale(data.heartbeatAt, now));
  const updating = Boolean(data && !paused && !error && !isStale(data.checkedAt, now, 30_000));
  const active = data?.jobs.filter(job => job.lane === "research" && !job.stale) ?? [];
  const jobs = data?.jobs.filter(job => filter === "all" || job.lane === filter) ?? [];
  const selected = jobs.find(job => job.id === selectedId) ?? jobs.find(job => job.lane === "research") ?? jobs[0];
  const events = data?.jobs.flatMap(job => job.checks.filter(check => check.at).map(check => ({ job, check }))).sort((a, b) => b.check.at!.localeCompare(a.check.at!)).slice(0, 8) ?? [];

  return <div className={styles.root}>
    <header className={styles.header}>
      <div><Link href="/leads" className={styles.back}>← T-Agent Today</Link><p className={styles.eyebrow}>Your research operations</p><h1>Spark Live<span className={styles.sparkMark} aria-hidden="true">✳</span></h1><p className={styles.intro}>Watch the work. Follow the evidence. Know what needs you.</p></div>
      <div className={styles.controls}><span className={styles.liveBadge} data-live={updating && heartbeatFresh}><i aria-hidden="true" />{paused ? "Viewing paused" : error ? "Updates interrupted" : !data ? "Connecting…" : !updating ? "Updates stale" : heartbeatFresh ? "Monitoring" : "Heartbeat stale"}</span>
        <button onClick={() => setPaused(p => !p)}>{paused ? "Resume updates" : "Pause viewing"}</button>
        <button disabled={loading && !paused} onClick={() => { setPaused(false); setRefresh(n => n + 1); }}>Refresh</button>
      </div>
    </header>
    <p className={styles.caption}>Page refreshes every 10 seconds · Spark heartbeat every 30 seconds · Pausing this view does not pause workers.</p>
    {error && <div role="alert" className={styles.error}>{error} <Link href="/login?callbackUrl=%2Fleads%2Ftools%2Fspark">Sign in</Link></div>}
    {!data && !error && <div role="status" className={styles.empty}>Connecting to Spark’s recorded activity…</div>}
    {data && <>
      <section aria-label="Spark health" className={styles.health}>
        <div className={styles.machine}><span className={styles.chip} data-live={heartbeatFresh && updating} aria-hidden="true">S</span><div><h2>Spark / GX10</h2><p>{heartbeatFresh ? "Heartbeat received" : "No fresh heartbeat"} · {age(data.heartbeatAt, now)}</p><small>Machine load includes other work on Spark.</small></div></div>
        <div className={styles.gauge}><span>GPU use</span><strong>{metric(data.vitals?.gpu.utilPct, "%")}</strong><meter min="0" max="100" value={data.vitals?.gpu.utilPct ?? 0} aria-label="GPU utilization" /><small>{metric(data.vitals?.gpu.tempC, "°C")} · {metric(data.vitals?.gpu.powerW, " W")}</small></div>
        <div className={styles.gauge}><span>Memory</span><strong>{metric(data.vitals?.mem.usedPct, "%")}</strong><meter min="0" max="100" value={data.vitals?.mem.usedPct ?? 0} aria-label="Memory utilization" /><small>{metric(data.vitals?.mem.freeGb, " GB")} free</small></div>
        <div className={styles.gauge}><span>Research browser</span><strong>{data.worker.state === "online" ? "Connected" : data.worker.state === "unconfigured" ? "Not connected" : "Unavailable"}</strong><small>{data.worker.activeJobs == null ? "No current worker count" : `${data.worker.activeJobs} active research requests`} · checked {age(data.checkedAt, now)}</small></div>
      </section>
      {!heartbeatFresh && <p className={styles.notice}>Machine readings are historical until a fresh heartbeat arrives. A saved “running” job does not prove that Spark is still working on it.</p>}
      <section className={styles.flowSection} aria-label="Lead research flow">
        <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>From queue to review</p><h2>What’s moving through the system</h2></div><span>{active.length ? `${active.length} job${active.length === 1 ? "" : "s"} reported running` : "No recently updated jobs running"}</span></div>
        <div className={styles.flow}>{lanes.map(lane => <button key={lane.id} className={styles.lane} data-lane={lane.id} data-selected={filter === lane.id} data-moving={lane.id === "research" && active.length > 0 && updating && heartbeatFresh} aria-pressed={filter === lane.id} onClick={() => setFilter(f => f === lane.id ? "all" : lane.id)}>
          <span className={styles.stepNumber}>{lane.number}</span><strong>{data.jobs.filter(job => job.lane === lane.id).length}</strong><h3>{lane.title}</h3><p>{lane.description}</p>
        </button>)}</div>
        <p className={styles.caption}>Counts describe the {data.jobs.length} records in this view{data.limited ? "; older records are available in Dossiers and Seller Engine" : ""}. “Ready to review” means research finished, not that a lead or identity is verified.</p>
      </section>
      <div className={styles.workspace}>
        <section className={styles.queue} aria-label="Lead activity">
          <div className={styles.sectionHeading}><h2>Follow a lead</h2><button className={styles.textButton} onClick={() => setFilter("all")}>Show all</button></div>
          <p className={styles.caption}>Your inquiries, your property requests, and shared automated property research.</p>
          {!jobs.length && <div className={styles.empty}>No {filter === "all" ? "recorded" : lanes.find(l => l.id === filter)?.title.toLowerCase()} jobs here.<br />New work appears when the existing workers receive a request.</div>}
          <div className={styles.jobList}>{jobs.map(job => <button key={job.id} className={styles.job} data-selected={selected?.id === job.id} onClick={() => setSelectedId(job.id)} aria-pressed={selected?.id === job.id}>
            <span className={styles.jobTop}><span className={styles.tag} data-lane={job.lane}>{job.stale ? "No recent progress" : label(job.status)}</span><time dateTime={job.updatedAt}>{age(job.updatedAt, now)}</time></span>
            <strong>{job.title}</strong><span className={styles.jobSubtitle}>{job.kind === "property" ? "Property research" : "Inbound inquiry"}{job.subtitle ? ` · ${job.subtitle}` : ""}</span><span className={styles.jobPhase}>{label(job.phase)}</span>
          </button>)}</div>
        </section>
        <section className={styles.detail} aria-label="Selected lead checks">
          {selected ? <><p className={styles.eyebrow}>Inside the check</p><h2>{selected.title}</h2><p className={styles.detailPhase}>{label(selected.phase)}</p>
            {selected.stale && <p className={styles.notice}>This job has stopped reporting fresh progress. Review it before assuming it is still running.</p>}
            {selected.progress != null && <div className={styles.progress}><div><span>Reported progress</span><strong>{selected.progress}%</strong></div><progress max="100" value={selected.progress} aria-label="Recorded job progress" /></div>}
            <p className={styles.result}>{selected.result}</p>
            <ol className={styles.checks}>{selected.checks.map(check => <li key={check.name} data-state={check.status}><span className={styles.checkDot} aria-hidden="true">{check.status === "success" ? "✓" : check.status === "failed" ? "!" : check.status === "skipped" ? "−" : "·"}</span><div><strong>{label(check.name)}</strong><p>{check.status === "success" ? "Step completed" : label(check.status)}{check.durationMs != null ? ` · ${(check.durationMs / 1000).toFixed(1)}s` : ""}{check.at ? ` · ${age(check.at, now)}` : ""}</p></div></li>)}</ol>
            {!selected.checks.length && <p className={styles.notice}>This worker reports job status, but has not recorded individual source checks here.</p>}
            <p className={styles.caption}>A completed check can return no match or only a source link. Open the record to review the actual evidence and unknowns.</p>
            <Link className={styles.primaryLink} href={selected.href}>Open {selected.kind === "property" ? "dossier & evidence" : "lead record"} →</Link>
          </> : <div className={styles.empty}>Select a lead to see its recorded checks.</div>}
        </section>
      </div>
      <div className={styles.bottom}>
        <section className={styles.panel}><h2>Latest recorded steps</h2>{events.length ? <ul className={styles.events}>{events.map(({ job, check }) => <li key={`${job.id}:${check.name}`}><span className={styles.eventDot} data-state={check.status} /><div><strong>{label(check.name)} · {label(check.status)}</strong><button onClick={() => { setFilter("all"); setSelectedId(job.id); document.querySelector('[aria-label="Selected lead checks"]')?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>{job.title}</button></div><time dateTime={check.at!}>{age(check.at, now)}</time></li>)}</ul> : <p className={styles.empty}>No dated source steps have been recorded for these jobs yet.</p>}</section>
        <section className={styles.panel}><h2>Sources & next steps</h2>{data.sources.length ? data.sources.map(source => <div className={styles.source} key={source.label}><strong>{source.label}</strong><p>{label(source.status)} · observed {age(source.observedAt, now)}</p></div>) : <p className={styles.caption}>No MLS sweep receipt for this workspace yet.</p>}<nav className={styles.links} aria-label="Research destinations"><Link href="/leads/tools/mls">MLS source health →</Link><Link href="/leads/dossier">All property dossiers →</Link><Link href="/leads/seller-engine">Inquiry briefs & interrupted research →</Link><Link href="/leads/tools/property-intelligence/systems">Housing & service health →</Link><Link href="/leads/guide">How the daily workflow fits together →</Link></nav><p className={styles.caption}>Local AI: {data.vitals?.llm.model || "Unknown"} · {data.vitals?.llm.up ? "Reported online" : "No online report"}. This may also serve other workloads.</p></section>
      </div>
      <footer className={styles.footer}>Snapshot checked {new Date(data.checkedAt).toLocaleString()} · Read-only monitoring</footer>
    </>}
  </div>;
}
