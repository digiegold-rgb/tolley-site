"use client";

import { useLtx25Capabilities } from "./use-ltx25-ready";
import { LTX25_RESOLUTIONS, LTX25_DURATION_OPTIONS, ltxDurationAllowed, ltxResolutionLabel, ltxSceneCard, ltxProfile, type Ltx25Resolution } from "@/lib/generate-ltx25-presets";
import { LTX25_ADDON_OPTIONS, LTX25_MODEL, formatLtxStrength, ltx25AddonLabel, ltx25SeedInput, ltx25Validation, ltxAddonMode, ltxAddonUsesLora, ltxImageStrengthForScene, ltxLoraStrengthForScene, ltxSceneHasImage, ltxSmoothMotionForScene } from "@/lib/generate-ltx25";
import { LtxImageStrengthControl, LtxLoraStrengthControl, LtxSmoothMotionControl } from "./ltx-controls";
import { ControlNote } from "./control-note";
import { LtxTestResults } from "./ltx-test-results";
import { randomSeed } from "@/lib/generate-job-card";
import type { ScenePlan } from "@/lib/generate-scene-plan";
import { GuidedScenes } from "./guided-scenes";
import { LONGFORM_MAX_SCENES, LONGFORM_TARGET_MAX, applyLongformEffectsToRemaining, longformPlanClipSeconds, longformShortPromptWarning, newLongformScene, snapLongformPlanTarget, undoLongformEffectApply, type LongformEffectApplyMode } from "@/lib/generate-longform";
import { useEffect, useRef, useState } from "react";
import { videoProviderLabel, modalVideoValidation, sparkVideoValidation, type GenerateVideoProvider } from "@/lib/generate-video-provider";
import { isRunActive, type LongformRunView } from "@/lib/generate-longform-run-state";

import {
  canStitchLongform,
  estimateLongformQueue,
  failedHoldLongformBeats,
  formatLongformFalError,
  inFlightLongformBeats,
  longformProgress,
  longformStitchBlockers,
  motion2GenerateLocked,
  type LongformBeat,
  type LongformEstimate,
  type LongformQueue,
} from "@/lib/generate-longform";
import { lady2SlotFromPath } from "@/lib/generate-lady2-refs";
import { DurationChips, GatedClip, wan30PriceHint } from "./beat-queue";

function mediaSrc(jobId: string, index = 0): string {
  return `/api/generate/jobs/${encodeURIComponent(jobId)}/image?i=${index}`;
}

function applyEffectTip(last: boolean, mode: "copy" | "ramp" | "undo"): string {
  if (mode === "undo") return "Puts these effect settings back to what they were before the apply.";
  if (last) return "This is the last scene, so there is nothing after it to update.";
  if (mode === "ramp") return "Copies those same settings, then raises LoRA and image strength by 10% on each later scene from the one before it. 0.40 becomes 0.44, then 0.484. Each value stops at its maximum, and LoRA strength stops at 1.00.";
  return "Copies this scene’s LoRA strength, image strength, smooth motion, slow motion, audio, length, and picture size onto every scene after it. Prompts, reference images, and seeds stay on their scenes.";
}

function stillLooksUsable(url: string): boolean {
  const u = url.trim();
  return /^https:\/\//i.test(u) || /^\/api\/generate\/jobs\/[^/]+\/image\?i=\d+$/.test(u) || Boolean(lady2SlotFromPath(u));
}

export function LongformPanel({
  queue,
  onReplace,
  onDraftPlan,
  manualPlanPending,
  run,
  workerOnline,
  onPause,
  estimate,
  busy,
  selectedId,
  dryRun,
  ripple,
  uploadingStill,
  onSelect,
  onSourceChange,
  onUploadStill,
  onTargetSeconds,
  onBeatSeconds,
  onScript,
  onEndStill,
  onDryRun,
  onRipple,
  onPlan,
  onLoadLady2,
  onPatch,
  onGenerate,
  onGo,
  onRunRemaining,
  canGo,
  notice,
  stage,
  onApprove,
  onReject,
  onReset,
  onDismiss,
  onRetry,
  onStitch,
}: {
  queue: LongformQueue;
  onReplace: (queue: LongformQueue) => void | Promise<void>;
  onDraftPlan: (plan: ScenePlan, audio: boolean) => Promise<void>;
  manualPlanPending: boolean;
  run: LongformRunView | null;
  workerOnline: boolean;
  onPause: () => void;
  estimate?: LongformEstimate | null;
  busy: boolean;
  selectedId?: string | null;
  dryRun: boolean;
  ripple: boolean;
  uploadingStill?: boolean;
  onSelect: (id: string) => void;
  onSourceChange: (url: string) => void;
  onUploadStill: (file: File) => void;
  onTargetSeconds: (seconds: number) => void;
  onBeatSeconds: (seconds: number) => void;
  onScript: (script: string) => void;
  onEndStill: (url: string) => void;
  onDryRun: (on: boolean) => void;
  onRipple: (on: boolean) => void;
  onPlan: () => Promise<void>;
  onLoadLady2: () => void;
  onPatch: (id: string, patch: Partial<LongformBeat>) => void;
  onGenerate: (id: string) => void;
  onGo: () => void;
  onRunRemaining: () => void;
  canGo: boolean;
  notice?: string | null;
  stage?: string | null;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onReset: (id: string) => void;
  onDismiss: (id: string) => void;
  onRetry: (id: string) => void;
  onStitch: () => void;
}) {
  const {ready:ltxReady,profiles:ltxProfiles,addons:ltxAddonReady} = useLtx25Capabilities();
  const isLtx = queue.provider === "spark" && queue.video_model === LTX25_MODEL;
  const totalSeconds = queue.beats.reduce((n,b)=>n+b.seconds,0);
  function appendScenes(count:number) {
    if (queue.beats.length+count>LONGFORM_MAX_SCENES || totalSeconds+count*queue.beat_seconds>LONGFORM_TARGET_MAX) return;
    const added = Array.from({length:count},(_,i)=>newLongformScene(queue, queue.beats.length+i));
    void saveScenes({...queue,beats:[...queue.beats,...added],target_seconds:totalSeconds+count*queue.beat_seconds});
  }
  const [planError, setPlanError] = useState<string | null>(null);
  const planErrorElement = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!planError) return;
    planErrorElement.current?.scrollIntoView({ block: "center", behavior: "instant" });
    planErrorElement.current?.focus({ preventScroll: true });
  }, [planError]);
  async function buildManualPlan() {
    setPlanError(null);
    try { await onPlan(); }
    catch (err) { setPlanError(err instanceof Error ? err.message : String(err)); }
  }
  const [showExport, setShowExport] = useState(false);
  const player = useRef<HTMLDivElement>(null);
  const watch = (id: string) => {
    setShowExport(false);
    onSelect(id);
    requestAnimationFrame(() => player.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };
  const liveEstimate = estimateLongformQueue(queue);
  const planClip = longformPlanClipSeconds({ provider: queue.provider, videoModel: queue.video_model, beatSeconds: queue.beat_seconds });
  const planTarget = planClip ? snapLongformPlanTarget(queue.target_seconds, planClip) : queue.target_seconds;
  const [rendererSaving, setRendererSaving] = useState(false);
  const [rendererError, setRendererError] = useState("");
  const savingScenes = useRef(false);
  async function saveScenes(next:LongformQueue): Promise<boolean> {
    if (savingScenes.current) return false;
    savingScenes.current = true;
    setRendererError(""); setRendererSaving(true);
    try { await onReplace(next); return true; }
    catch(error) {setRendererError(error instanceof Error?error.message:String(error)); return false;}
    finally { savingScenes.current = false; setRendererSaving(false); }
  }
  const [effectNote, setEffectNote] = useState<{ sceneId: string; summary: string; undo: LongformQueue | null } | null>(null);
  async function applyEffects(sceneId: string, mode: LongformEffectApplyMode) {
    const result = applyLongformEffectsToRemaining(queue, sceneId, mode);
    if (result.changed === 0) {
      setEffectNote({ sceneId, summary: result.summary, undo: null });
      return;
    }
    setEffectNote({ sceneId, summary: "Saving effect settings…", undo: null });
    const saved = await saveScenes(result.queue);
    setEffectNote(saved
      ? { sceneId, summary: result.summary, undo: queue }
      : { sceneId, summary: "Could not save those effect settings.", undo: null });
  }
  async function undoEffects() {
    if (!effectNote?.undo) return;
    const restored = undoLongformEffectApply(queue, effectNote.undo, effectNote.sceneId);
    const sceneId = effectNote.sceneId;
    setEffectNote({ sceneId, summary: "Restoring the previous effect settings…", undo: null });
    const saved = await saveScenes(restored);
    setEffectNote(saved
      ? { sceneId, summary: "Restored the previous effect settings.", undo: null }
      : { sceneId, summary: "Could not restore those effect settings.", undo: effectNote.undo });
  }
  async function selectRenderer(provider: GenerateVideoProvider) {
    setRendererError(""); setRendererSaving(true);
    try { await onReplace({ ...queue, provider, beat_seconds: provider === "fal" ? queue.beat_seconds : 5 }); }
    catch (error) { setRendererError(error instanceof Error ? error.message : String(error)); }
    finally { setRendererSaving(false); }
  }
  async function selectLocalModel(value: string) {
    setRendererError(""); setRendererSaving(true);
    try { await onReplace({ ...queue, video_model: value === LTX25_MODEL ? LTX25_MODEL : "wan" }); }
    catch (error) { setRendererError(error instanceof Error ? error.message : String(error)); }
    finally { setRendererSaving(false); }
  }
  const rendererIssue = queue.provider === "fal" ? null : queue.beats.filter(b => b.status === "draft").map(queue.provider === "spark" ? (queue.video_model === LTX25_MODEL ? (b:LongformBeat) => ltx25Validation(ltxSceneCard(b)) : sparkVideoValidation) : modalVideoValidation).find(Boolean);
  const progress = longformProgress(queue);
  const stitchOk = canStitchLongform(queue);
  const selected = queue.beats.find((b) => b.id === selectedId) || queue.beats[0] || null;
  const selectedIndex = selected ? queue.beats.findIndex((b) => b.id === selected.id) : -1;
  const inFlight = inFlightLongformBeats(queue);
  const inFlightIds = new Set(inFlight.map((b) => b.id));
  const failedHold = failedHoldLongformBeats(queue);
  const failedHoldIds = new Set(failedHold.map((b) => b.id));
  const generateLocked = motion2GenerateLocked(queue);
  const needsManualPlan = manualPlanPending || (!queue.beats.length && Boolean(queue.script.trim()));
  const primaryBusy = busy || rendererSaving || inFlight.length > 0;
  const failBanner = failedHold[0]
    ? formatLongformFalError(failedHold[0].error) +
      (failedHold[0].job_id ? ` · beat ${failedHold[0].job_id}` : "")
    : null;

  return (
    <div className="gen-longform" data-testid="motion2-longform">
      <div className="gen-video-heading">
        <h2>Build a longer video</h2>
        <p>Plan your scenes, generate connected clips, then review and export one video.</p>
      </div>
      <ol className="gen-video-steps" aria-label="Video workflow">
        {["Plan", "Generate", "Review", "Export"].map((label, i) => <li key={label}
          aria-current={(queue.stitch_job_id ? i === 3 : isRunActive(run?.status) ? i === 1 : progress.ready + progress.approved > 0 ? i === 2 : i === 0) ? "step" : undefined}>{label}</li>)}
      </ol>
      <p className="gen-hint">Animate the person in your starting image. This generates new motion; it is not face replacement or 4K upscaling. Review each clip for identity drift before continuing.</p>
      <div className="gen-video-status" role="status">
        <strong>{isRunActive(run?.status) ? (run?.mode === "export" ? "Exporting on Spark" : "Generating clips · saving and preparing scene continuity") : run?.status === "paused" ? "Rendering paused" : run?.status === "review" ? "Your clips are ready to review" : run?.status === "failed" ? "This run needs attention" : queue.stitch_job_id ? "Video ready" : "Ready to plan"}</strong>
        <p>{isRunActive(run?.status) ? "You can close this page. Return here to review the results." : "Each clip starts from the previous clip’s last frame. Check every join before exporting."}</p>
        {queue.beats.length > 0 && <><progress max={queue.beats.length} value={queue.beats.filter(b => ["ready", "approved"].includes(b.status)).length} />
          <span>{queue.beats.filter(b => ["ready", "approved"].includes(b.status)).length} of {queue.beats.length} clips ready · {progress.approved} approved</span></>}
        <p>{workerOnline ? "Background worker connected" : "Background worker unavailable or sign-in required"}</p>
        {run && <p>Estimated generation reserved this run: ${run.reservedUsd.toFixed(2)} / ${run.budgetUsd.toFixed(2)}. This is not an invoice.</p>}
        {run?.error && <p className="gen-err">{run.error}</p>}
        {isRunActive(run?.status) && <><button type="button" className="gen-seed-random" onClick={onPause}>Pause rendering</button><ControlNote>Stops the next clip. A clip already sent can still finish.</ControlNote></>}
        {run?.status === "paused" && <><p>A submitted clip may finish at the provider. Resume to collect it and continue.</p><button type="button" className="gen-go" onClick={onRunRemaining}>Resume rendering</button><ControlNote>Continues the remaining scenes from where this run stopped.</ControlNote></>}
      </div>
      <fieldset className="gen-renderers" disabled={primaryBusy || isRunActive(run?.status)}>
        <legend>Choose how to generate new clips</legend>
        <div role="radiogroup" aria-label="Video renderer" className="gen-renderer-options">
          {([
            ["spark", "Spark · local", "Wan 2.2 · $0 cloud render fee"],
            ["modal", "Modal · cloud", "Wan 2.2 · H100 · GPU time billed"],
            ["fal", "fal · cloud", "Wan 3.0 · paid per clip"],
          ] as const).map(([provider, label, detail]) => <button type="button" role="radio" aria-checked={queue.provider === provider}
            key={provider} data-testid={`renderer-${provider}`} onClick={() => void selectRenderer(provider)}>
            <strong>{label}</strong><span>{detail}</span>{queue.provider === provider && <span>Selected</span>}
          </button>)}
        </div>
        <ControlNote>Where new clips render. Spark is your machine. Modal and fal are paid cloud.</ControlNote>
        <p role="status">{rendererSaving ? "Saving renderer…" : `New clips will use ${videoProviderLabel(queue.provider)}.`} Saved clips and approvals stay intact.</p>
        {queue.provider === "spark" && <><label>Local model <select aria-label="Local model" disabled={rendererSaving} value={queue.video_model || "wan"} onChange={e => void selectLocalModel(e.target.value)}>
          <option value="wan">Wan 2.2</option><option value={LTX25_MODEL} disabled={!ltxReady}>LTX-2.5{!ltxReady ? " · unavailable" : ""}</option>
        </select></label><ControlNote>Wan 2.2 or LTX-2.5 on the Spark. Saved clips keep the model they used.</ControlNote></>}
        {queue.provider === "spark" && queue.video_model === LTX25_MODEL && <>
          <label>LTX add-ons <select aria-label="LTX add-ons" disabled={rendererSaving} value={queue.ltx_addons || "off"} onChange={e => void saveScenes({ ...queue, ltx_addons: ltxAddonMode(e.target.value) })}>
            {LTX25_ADDON_OPTIONS.map((option) => <option key={option.value} value={option.value} disabled={option.value !== "off" && !ltxAddonReady}>{option.label}{option.value !== "off" && !ltxAddonReady ? " · needs worker update" : ""}</option>)}
          </select></label>
          <ControlNote>Which local encoder and NSFW LoRA new clips use. Each clip keeps the setup it starts with.</ControlNote>
          <LtxTestResults />
          <p className="gen-hint">LTX-2.5 supports portrait or landscape clips with optional audio. Only locally validated resolution and duration combinations can render. A missing add-on file fails that clip.</p>
        </>}
        <p className="gen-hint">Wan on Spark and Modal supports 5-second, 720p silent clips from a starting image. Spark uses your local machine and electricity. Chained scenes render in order.</p>
        {rendererIssue && <div className="gen-renderer-warning" role="status">
          <p>{rendererIssue}</p>
          <button type="button" onClick={() => { const beats = queue.beats.map(b => b.status === "draft" && !b.job_id ? { ...b, seconds: 5, resolution: "720p" as const, audio: false, end_image_url: "" } : b); void saveScenes({ ...queue, beats, target_seconds: beats.reduce((sum,b) => sum + b.seconds, 0) }); }}>Set unrendered clips to 5s · 720p · silent</button>
          <ControlNote>Makes unrendered scenes match what Wan on Spark and Modal can render.</ControlNote>
        </div>}
        {rendererError && <p className="gen-err" role="alert">{rendererError}</p>}
      </fieldset>
      <fieldset disabled={primaryBusy || isRunActive(run?.status)}><legend>Scene count and final length</legend>
        <p>{queue.beats.length} scenes · {Math.floor(totalSeconds/60)}m {totalSeconds%60}s when stitched. Up to {LONGFORM_MAX_SCENES} scenes and 20 minutes per project, subject to storage and export capacity.</p>
        <div className="gen-row" style={{flexWrap:"wrap"}}>{[1,5,10].map(n=><button type="button" key={n} disabled={queue.beats.length+n>LONGFORM_MAX_SCENES || totalSeconds+n*queue.beat_seconds>LONGFORM_TARGET_MAX} onClick={()=>appendScenes(n)}>Add {n} {n===1?"scene":"scenes"}</button>)}</div>
        <ControlNote>Adds empty scenes. They do not render until you generate them.</ControlNote>
        <p className="gen-hint">Scenes render one at a time and are joined after approval. Longer projects take more render time; character and motion continuity can drift. Continue in a new project when this one reaches its limit.</p>
        {isLtx && <><label>Resolution for new LTX scenes <select aria-label="New LTX scene resolution" value={queue.ltx_resolution || "720p"} onChange={e=>void saveScenes({...queue,ltx_resolution:e.target.value as Ltx25Resolution,beat_seconds:5})}>
          {LTX25_RESOLUTIONS.map(res=><option key={res} value={res} disabled={!ltxProfiles.some(p=>p.startsWith(res+":"))}>{ltxResolutionLabel(res)}{!ltxProfiles.some(p=>p.startsWith(res+":"))?" · unavailable":""}</option>)}
        </select></label>
        <ControlNote>Size used for scenes you add after this. Each scene card has its own size.</ControlNote>
        <p className="gen-hint">Each scene has its own seed. New scenes start at 0. Change a scene seed to render a different composition.</p>
        <p className="gen-hint">2K is 1440×2560 after a crop from 1472×2560. Mixed-resolution exports use the largest clip size, resizing smaller clips to fit.</p></>}
      </fieldset>
      <button
        type="button"
        className="gen-seed-random"
        data-testid="motion2-load-lady2"
        disabled={primaryBusy}
        onClick={onLoadLady2}
      >
        Load Lady 2 still
      </button>
      <ControlNote>Fills the starting image with the saved Lady 2 still.</ControlNote>

      <label className="gen-field gen-field-wide">
        Starting image
        <input
          value={queue.source_image_url}
          disabled={busy}
          placeholder="Use as source on a Modal still, or paste https://…"
          onChange={(e) => onSourceChange(e.target.value)}
        />
        <span className="gen-file">
          Upload still:{" "}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy || uploadingStill}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadStill(f);
            }}
          />
          {uploadingStill && <span> uploading…</span>}
        </span>
      </label>
      <ControlNote>The picture scene 1 starts from. Later scenes can continue from the previous clip’s last frame.</ControlNote>
      {stillLooksUsable(queue.source_image_url) && (
        <div className="gen-still-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={queue.source_image_url} alt="Starting image" />
        </div>
      )}

      <div className="gen-card-grid">
        <label>
          Default segment length for new scenes
          <input aria-label="Default segment seconds" type="number" min={2} max={30} value={queue.beat_seconds} disabled={busy || isLtx} onChange={e=>onBeatSeconds(Number(e.target.value))}/>
          {isLtx && <div className="gen-row">{LTX25_DURATION_OPTIONS.map(n=><button type="button" key={n} aria-pressed={queue.beat_seconds===n} disabled={busy || !ltxDurationAllowed(queue.ltx_resolution || "720p", n) || !ltxProfiles.includes(ltxProfile(queue.ltx_resolution || "720p",n))} onClick={()=>onBeatSeconds(n)}>{n}s</button>)}</div>}
          <ControlNote>Default length for new scenes. Each scene card has its own length.</ControlNote>
          <span className="gen-hint">{queue.provider === "spark" ? (queue.video_model === LTX25_MODEL ? "LTX-2.5 · optional audio · $0 cloud render fee" : "Spark: 5s · 720p · silent · $0 cloud render fee") : queue.provider === "modal" ? "Modal: 5s · 720p · silent · ~$0.80 planning allowance per scene" : `${wan30PriceHint(queue.beat_seconds)} per beat`}</span>
        </label>
        <label>
          Planner length cap
          <input
            type="range"
            min={planClip || 5}
            max={Math.min(LONGFORM_TARGET_MAX,LONGFORM_MAX_SCENES*(planClip || queue.beat_seconds))}
            step={planClip || 5}
            value={planTarget}
            disabled={busy}
            onChange={(e) => onTargetSeconds(snapLongformPlanTarget(Number(e.target.value), planClip || 5))}
          />
          <span className="gen-hint">{planTarget}s planner cap{planTarget !== queue.target_seconds ? ` · rounded from ${queue.target_seconds}s` : ""}</span>
          <ControlNote>{planClip ? `${queue.provider === "spark" ? "Spark" : "Modal"} scenes are ${planClip}s, so this cap moves in ${planClip}s steps. Changing it does not add or remove scenes.` : "Caps how long a drafted plan can be. Changing this does not add or remove scenes."}</ControlNote>
        </label>
        <label className="gen-field gen-field-wide">
          Optional end image (used for each clip)
          <input
            value={queue.end_image_url}
            disabled={busy}
            placeholder="Optional pose still. Leave empty for I2V + last-frame chain."
            onChange={(e) => onEndStill(e.target.value)}
          />
          <ControlNote>Optional last frame for every clip. Leave it empty to chain from each clip’s own last frame.</ControlNote>
        </label>
      </div>

      <GuidedScenes queue={queue} busy={primaryBusy} onPlan={onDraftPlan}/>
      <div>
        <p className="gen-label gen-label-live">Scene plan (one scene per line)</p>
        <p className="gen-hint">
          Optional manual entry. Guided planning and director chat fill Review clips automatically. For manual text, use one line per shot and click Build manual scene plan. Each line becomes one clip at the default segment length; the target duration updates automatically.
        </p>
        <textarea
          data-testid="motion2-script"
          className="gen-box gen-box-inference"
          value={queue.script}
          disabled={busy}
          rows={6}
          placeholder={"she turns toward camera, hair moves\nshe walks to the stairs\nshe looks back and smiles"}
          onChange={(e) => onScript(e.target.value)}
        />
        <ControlNote>One line is one scene. Building the plan does not start a video render.</ControlNote>
      </div>

      <div className="gen-longform-estimate" data-testid="motion2-estimate">
        <p>
          <strong>Generation estimate:</strong> {liveEstimate.beat_count} clips · {liveEstimate.planned_seconds}s total · ${liveEstimate.usd_720p.toFixed(2)} {queue.provider === "spark" ? "cloud render fee. Uses local electricity and machine time." : "at selected resolutions. Estimate only, not a verified charge."}
        </p>
        <p>{queue.provider === "spark" ? "New clips render on your Spark. No fal or Modal render charge and no automatic paid fallback." : queue.provider === "modal" ? "Modal bills GPU time, including startup and the brief warm period. This planning allowance is not a guaranteed price; eligible Modal credits apply." : "These new scenes use fal. Modal credits do not cover fal jobs."} {queue.provider !== "spark" && "Regenerating clips costs extra."} Watching or approving a saved clip does not render it again.</p>
      </div>

      <div className="gen-row">
        <label className="gen-check">
          <input
            type="checkbox"
            checked={dryRun}
            disabled={busy}
            onChange={(e) => onDryRun(e.target.checked)}
          />
          Dry run (no GPU)
        </label>
        <ControlNote>Checks the plan and does not start a render.</ControlNote>
        <label className="gen-check">
          <input
            type="checkbox"
            checked={ripple}
            disabled={busy}
            onChange={(e) => onRipple(e.target.checked)}
          />
          Ripple continuity on regenerate
        </label>
        <ControlNote>When a scene is redone, later scenes that depend on its last frame are detached too.</ControlNote>
        <button type="button" className="gen-seed-random" disabled={primaryBusy} onClick={() => void buildManualPlan()}>
          Build manual scene plan
        </button>
        <ControlNote>Turns each script line into a scene card. No video is rendered yet.</ControlNote>
        <button
          type="button"
          className="gen-go"
          data-testid="motion2-go"
          disabled={primaryBusy || (!needsManualPlan && (generateLocked || (!canGo && !inFlight.length)))}
          onClick={needsManualPlan ? () => void buildManualPlan() : onGo}
          style={{ marginLeft: "auto" }}
        >
          {primaryBusy ? "Working…" : needsManualPlan ? "Create review clips — no video charge" : dryRun ? "Preview plan" : "Render the filled-in scenes"}
        </button>
        <ControlNote>Starts only the scenes that already have an action. Blank scenes stay unqueued.</ControlNote>
      </div>
      {planError && <p ref={planErrorElement} tabIndex={-1} className="gen-err" role="alert" data-testid="motion2-plan-error">{planError}</p>}
      <p className="gen-hint">
        Drafting fills Review clips without starting video generation. Check those scene cards, then approve the estimate to render them. Failed or uncertain submissions stop for review.
      </p>
      {!queue.beats.length ? (
        <p className="gen-hint" data-testid="motion2-plan-first">
          Plan your clips first, then start background rendering.
        </p>
      ) : failedHold.length ? (
        <p className="gen-hint">
          Generate stays off until you dismiss, retry, or continue the queue after a stuck/failed beat.
        </p>
      ) : !canGo && !primaryBusy ? (
        <p className="gen-hint">No beat is ready to generate. Plan a new take, or wait for the last frame.</p>
      ) : null}
      {stage ? (
        <p className="gen-stage" data-testid="motion2-stage">
          ⏳ {stage}
        </p>
      ) : null}
      {failBanner ? (
        <div className="gen-longform-fail" data-testid="motion2-fail" role="alert">
          <p>{failBanner}</p>
          <button
            type="button"
            className="gen-seed-random"
            data-testid="motion2-continue-queue"
            disabled={primaryBusy}
            onClick={onRunRemaining}
          >
            Continue queue
          </button>
        </div>
      ) : null}
      {notice ? <p className="gen-library-status" data-testid="motion2-notice">{notice}</p> : null}

      {queue.continuity_error ? <p className="gen-err">{queue.continuity_error}</p> : null}

      {queue.beats.length > 0 && (
        <div id="generate-review-clips" className="gen-longform-review" tabIndex={-1}>
          <div className="gen-longform-head">
            <p className="gen-label">Review clips</p>
            <p className="gen-hint">
              {progress.ready}/{progress.total} ready · {progress.approved} approved
              {progress.generating ? " · generating" : ""}
            </p>
          </div>
          <ol className="gen-longform-list" aria-label="Longform beat review">
            {queue.beats.map((beat, i) => (
              <li
                key={i}
                className={`gen-longform-beat${selected?.id === beat.id ? " gen-longform-beat-on" : ""}`}
              >
                <button
                  type="button"
                  className="gen-longform-select"
                  onClick={() => { setShowExport(false); onSelect(beat.id); }}
                >
                  <span className="gen-longform-num">Clip {i + 1}</span>
                  <span className={`gen-beat-status gen-beat-status-${beat.status}`}>
                    {failedHoldIds.has(beat.id) ? "failed" : beat.status}
                  </span>
                  <span className="gen-longform-meta">
                    {i === 0
                      ? "keep still"
                      : beat.from_prev_last
                        ? "last frame of previous"
                        : "custom still"}
                    {beat.last_frame_url ? " · last frame extracted" : ""}
                  </span>
                </button>
                <textarea
                  className="gen-longform-prompt"
                  aria-label={`Scene ${i+1} description`}
                  maxLength={5000}
                  value={beat.prompt}
                  disabled={primaryBusy || beat.status === "generating"}
                  onChange={(e) => onPatch(beat.id, { prompt: e.target.value })}
                  onFocus={() => onSelect(beat.id)}
                />
                {isLtx && <p className="gen-hint">{beat.prompt.length} / 5,000 characters. Aim for 4–8 detailed sentences. Model limit: 1,024 tokens; oversized prompts fail before rendering.</p>}
                {longformShortPromptWarning({ prompt: beat.prompt, hasImage: isLtx && ltxSceneHasImage(beat, i), imageStrength: ltxImageStrengthForScene(beat) }) && <p className="gen-control-note gen-warn-note">{longformShortPromptWarning({ prompt: beat.prompt, hasImage: isLtx && ltxSceneHasImage(beat, i), imageStrength: ltxImageStrengthForScene(beat) })}</p>}
                <div className="gen-scene-controls">
                  <label>Seconds <input aria-label={`Clip ${i+1} seconds`} type="number" min={2} max={30} step={1} value={beat.seconds} disabled={primaryBusy || isLtx} onChange={e=>onPatch(beat.id,{seconds:Number(e.target.value)})}/></label>
                  <ControlNote>Length of this scene. LTX uses the buttons, not the number box.</ControlNote>
                  {(isLtx ? LTX25_DURATION_OPTIONS : [2,3,5,10,15,30]).map(n=><button type="button" key={n} aria-pressed={beat.seconds===n} disabled={primaryBusy || (isLtx && (!ltxDurationAllowed(ltxSceneCard(beat).resolution, n) || !ltxProfiles.includes(ltxProfile(ltxSceneCard(beat).resolution,n))))} onClick={()=>onPatch(beat.id,{seconds:n})}>{n}s</button>)}
                  <ControlNote>Pick a tested length. Greyed-out lengths are not available for this size.</ControlNote>
                  {isLtx ? <label>Resolution <select aria-label={`Clip ${i+1} LTX resolution`} disabled={primaryBusy} value={ltxSceneCard(beat).resolution} onChange={e=>{ const resolution=e.target.value as Ltx25Resolution; onPatch(beat.id,{ltx_resolution:resolution, seconds: ltxDurationAllowed(resolution, beat.seconds) ? beat.seconds : 5}); }}>{LTX25_RESOLUTIONS.map(res=><option key={res} value={res} disabled={!ltxProfiles.some(p=>p.startsWith(res+":"))}>{ltxResolutionLabel(res)}</option>)}</select></label> : <label>Resolution <select disabled={primaryBusy} value={beat.resolution} onChange={e=>onPatch(beat.id,{resolution:e.target.value as LongformBeat['resolution']})}><option>720p</option><option>1080p</option></select></label>}
                  <ControlNote>Picture size for this scene. Larger sizes take longer and more memory.</ControlNote>
                  <details className="gen-advanced">
                    <summary>Advanced</summary>
                    <ControlNote>Audio, seed, LoRA strength, image lock, and smooth motion for this scene. Closed uses the current values.</ControlNote>
                  <label>Audio <select aria-label={`Clip ${i+1} audio`} disabled={primaryBusy} value={beat.audio?'on':'off'} onChange={e=>onPatch(beat.id,{audio:e.target.value==='on'})}><option value="off">Silent</option><option value="on">Generate audio</option></select></label>
                  <ControlNote>Silent, or ask the model to create sound with the picture.</ControlNote>
                  {isLtx && <label className="gen-seed-field">
                    Seed
                    <div className="gen-seed-row">
                      <input
                        type="number"
                        min={0}
                        max={2147483647}
                        step={1}
                        inputMode="numeric"
                        aria-label={`Clip ${i + 1} seed`}
                        value={beat.seed}
                        disabled={primaryBusy || beat.status === "generating"}
                        onChange={(e) => {
                          const next = ltx25SeedInput(e.target.value);
                          if (next !== null) onPatch(beat.id, { seed: next });
                        }}
                      />
                      <button
                        type="button"
                        className="gen-seed-random"
                        aria-label={`Random seed for clip ${i + 1}`}
                        disabled={primaryBusy || beat.status === "generating"}
                        onClick={() => onPatch(beat.id, { seed: randomSeed() })}
                      >
                        Random seed
                      </button>
                    </div>
                    <ControlNote>Repeats this scene’s composition. Random seed picks a new number. New scenes start at 0.</ControlNote>
                  </label>}
                  {isLtx && ltxAddonUsesLora(queue.ltx_addons) && (
                    <LtxLoraStrengthControl
                      value={ltxLoraStrengthForScene(beat)}
                      disabled={primaryBusy || beat.status === "generating"}
                      onChange={(value) => onPatch(beat.id, { ltx_lora_strength: value })}
                    />
                  )}
                  {isLtx && ltxSceneHasImage(beat, i) && (
                    <LtxImageStrengthControl
                      value={ltxImageStrengthForScene(beat)}
                      disabled={primaryBusy || beat.status === "generating"}
                      onChange={(value) => onPatch(beat.id, { ltx_image_strength: value })}
                    />
                  )}
                  {isLtx && (
                    <LtxSmoothMotionControl
                      checked={ltxSmoothMotionForScene(beat)}
                      disabled={primaryBusy || beat.status === "generating"}
                      onChange={(checked) => onPatch(beat.id, { ltx_smooth_motion: checked })}
                    />
                  )}
                  </details>
                  <div className="gen-apply-effects">
                    <button
                      type="button"
                      data-testid={`apply-effects-${i + 1}`}
                      disabled={primaryBusy || i === queue.beats.length - 1}
                      onClick={() => { void applyEffects(beat.id, "copy"); }}
                    >
                      Apply to remaining scenes
                    </button>
                    <ControlNote>{applyEffectTip(i === queue.beats.length - 1, "copy")}</ControlNote>
                    <button
                      type="button"
                      data-testid={`apply-effects-ramp-${i + 1}`}
                      disabled={primaryBusy || i === queue.beats.length - 1}
                      onClick={() => { void applyEffects(beat.id, "ramp"); }}
                    >
                      Apply to remaining, +10% each scene
                    </button>
                    <ControlNote>{applyEffectTip(i === queue.beats.length - 1, "ramp")}</ControlNote>
                  </div>
                  {effectNote?.sceneId === beat.id && (
                    <div className="gen-apply-note" role="status" data-testid={`apply-effects-note-${i + 1}`}>
                      <p>{effectNote.summary}</p>
                      {effectNote.undo && (
                        <>
                          <button type="button" data-testid={`apply-effects-undo-${i + 1}`} disabled={primaryBusy} onClick={() => { void undoEffects(); }}>
                            Undo
                          </button>
                          <ControlNote>{applyEffectTip(false, "undo")}</ControlNote>
                        </>
                      )}
                    </div>
                  )}
                  {!beat.audio && /\b(says?|speaks?|dialogue|whispers?)\b/i.test(beat.prompt) && <p>Dialogue is requested, but this scene is silent. Enable audio if you want speech.</p>}
                  <button type="button" disabled={primaryBusy||i===0} onClick={()=>{const beats=queue.beats.slice();[beats[i-1],beats[i]]=[beats[i],beats[i-1]];saveScenes({...queue,beats});}}>Move earlier</button>
                  <ControlNote>Swaps this scene with the one before it.</ControlNote>
                  <button type="button" disabled={primaryBusy||i===queue.beats.length-1} onClick={()=>{const beats=queue.beats.slice();[beats[i+1],beats[i]]=[beats[i],beats[i+1]];saveScenes({...queue,beats});}}>Move later</button>
                  <ControlNote>Swaps this scene with the one after it.</ControlNote>
                  <button type="button" disabled={primaryBusy} onClick={()=>saveScenes({...queue,beats:queue.beats.filter(b=>b.id!==beat.id)})}>Remove scene</button>
                  <ControlNote>Deletes this scene from the plan. A saved clip stays in the library.</ControlNote>
                </div>
                {isLtx && beat.ltx_addons && <p className="gen-hint">This clip uses {ltx25AddonLabel(beat.ltx_addons)}{ltxAddonUsesLora(beat.ltx_addons) && typeof beat.ltx_lora_strength === "number" ? ` at strength ${formatLtxStrength(beat.ltx_lora_strength)}` : ""}.</p>}
                {beat.error ? (
                  <p className="gen-err" data-testid={`motion2-beat-error-${i + 1}`}>
                    {formatLongformFalError(beat.error)}
                  </p>
                ) : !beat.prompt.trim() ? (
                  <p className="gen-err" data-testid={`motion2-beat-needs-action-${i + 1}`}>
                    Scene {i + 1} needs an action.
                  </p>
                ) : null}
                {beat.job_id && (beat.status === "ready" || beat.status === "approved") ? (
                  <button type="button" className="gen-clip-thumbnail" onClick={() => watch(beat.id)}><img src={beat.last_frame_url || beat.source_image_url} alt={`Preview clip ${i + 1}`} loading="lazy" onError={e => { e.currentTarget.style.display = "none"; }} />Watch saved clip {i + 1} · {beat.seconds}s</button>
                ) : null}
                <div className="gen-beat-actions">
                  {failedHoldIds.has(beat.id) ? (
                    <>
                      <button
                        type="button"
                        className="gen-seed-random"
                        data-testid={`motion2-beat-dismiss-${i + 1}`}
                        disabled={primaryBusy}
                        onClick={() => onDismiss(beat.id)}
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        className="gen-seed-random"
                        data-testid={`motion2-beat-retry-${i + 1}`}
                        disabled={primaryBusy || needsManualPlan}
                        onClick={() => onRetry(beat.id)}
                      >
                        Retry
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="gen-seed-random"
                      data-testid={`motion2-beat-generate-${i + 1}`}
                      disabled={primaryBusy || needsManualPlan || generateLocked || inFlightIds.has(beat.id)}
                      onClick={() => onGenerate(beat.id)}
                    >
                      {inFlightIds.has(beat.id)
                        ? beat.job_id
                          ? `Generating… ${beat.job_id}`
                          : "Generating…"
                        : beat.status === "draft"
                          ? "Generate this scene"
                          : "Regenerate"}
                    </button>
                  )}
                  <ControlNote>Renders only this scene. A blank action is not queued.</ControlNote>
                  {beat.status === "ready" || (beat.status === "rejected" && !beat.error) ? (
                    <button
                      type="button"
                      className="gen-seed-random"
                      disabled={busy}
                      onClick={() => onApprove(beat.id)}
                    >
                      Approve
                    </button>
                  ) : null}
                  {beat.status === "ready" || beat.status === "approved" ? (
                    <button
                      type="button"
                      className="gen-seed-random"
                      disabled={busy}
                      onClick={() => onReject(beat.id)}
                    >
                      Reject
                    </button>
                  ) : null}
                  {beat.status === "approved" ? (
                    <button
                      type="button"
                      className="gen-seed-random"
                      disabled={busy}
                      onClick={() => onReset(beat.id)}
                    >
                      Unapprove
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {selected && selectedIndex > 0 && stillLooksUsable(selected.source_image_url) && (
        <div className="gen-still-preview">
          <p className="gen-hint">Beat {selectedIndex + 1} source (last frame of previous when chained)</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={selected.source_image_url} alt="Continuity still" />
        </div>
      )}

      {(showExport && queue.stitch_job_id || selected?.job_id && ["ready", "approved"].includes(selected.status)) && <div className="gen-main-player" ref={player}>
        <GatedClip src={mediaSrc(showExport && queue.stitch_job_id ? queue.stitch_job_id : selected!.job_id)} poster={showExport ? undefined : selected?.source_image_url} label={showExport ? "Final export" : `Clip ${selectedIndex + 1}`} />
      </div>}
      <div className="gen-longform-stitch">
        {stitchOk.ok ? (
          <button type="button" className="gen-go" disabled={busy} onClick={onStitch}>
            {queue.stitch_job_id ? "Check / reuse export" : "Export approved clips"}
          </button>
        ) : (
          <p className="gen-hint">
            Stitch waits until every beat is approved.
            {longformStitchBlockers(queue)[0] ? ` ${longformStitchBlockers(queue)[0]}.` : ""}

          </p>
        )}
        {queue.stitch_error ? <p className="gen-err">{queue.stitch_error}</p> : null}
        {queue.stitch_job_id ? (
          <div className="gen-beats-stitch-result">
            <button type="button" className="gen-seed-random" onClick={() => setShowExport(true)}>Watch final export</button>
            <a className="gen-go gen-download" href={`${mediaSrc(queue.stitch_job_id, 0)}&download=1`} download="tolley-video.mp4">Download MP4</a>
          </div>
        ) : null}
      </div>
    </div>
  );
}
