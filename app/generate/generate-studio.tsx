"use client";
import { LTX25_RESOLUTIONS, LTX25_DURATION_OPTIONS, ltxResolutionLabel, ltxProfile, type Ltx25Resolution } from "@/lib/generate-ltx25-presets";
import { LTX25_ADDON_OPTIONS, LTX25_IMAGE_STRENGTH_DEFAULT, LTX25_LORA_STRENGTH_DEFAULT, LTX25_SEED_DEFAULT, isLtx25Recipe, ltx25AddonLabel, ltx25SeedInput, ltx25SubmitCard, ltxAddonMode, ltxAddonUsesLora, type Ltx25AddonMode } from "@/lib/generate-ltx25";
import { useLtx25Capabilities } from "./use-ltx25-ready";
import { LtxImageStrengthControl, LtxLoraStrengthControl, LtxSmoothMotionControl } from "./ltx-controls";
import { ControlNote } from "./control-note";
import { isRunActive, remainingRenderEstimate, type LongformRunView } from "@/lib/generate-longform-run-state";


// /generate — Jelly Studio director + Modal stills, Motion, and fal engines.
// Chat writes Inference + Description on the fal tabs. Confirm/Go POSTs
// /api/generate/jobs (HQ-gated). T2I/T2V/I2V use fal (FAL_KEY), not Spark
// quickgen / Gemini keyframes. Do not change /animate, billing, or auth.
import { useEffect, useRef, useState } from "react";
import { composeEnginePrompt } from "@/lib/generate-director";
import {
  GENERATE_PRESETS,
  applyAllowNsfw,
  applyBlockNsfw,
  applyPreset,
  defaultJobCard,
  formatJobCardJson,
  formatPipeOverridesJson,
  formatSigmasText,
  nsfwChipState,
  parseJobCardJson,
  parsePipeOverridesJson,
  parseSigmasText,
  randomSeed,
  sanitizePipeOverrides,
  type GenerateJobCard,
} from "@/lib/generate-job-card";
import {
  applyCamera,
  applyHair,
  applyLocation,
  CAMERA_CHIPS,
  HAIR_CHIPS,
  LOCATION_CHIPS,
  promptChipId,
  type PromptChipOption,
} from "@/lib/generate-prompt-chips";
import {
  ENGINE_RECIPE_T2I,
  ENGINE_RECIPE_T2V,
} from "@/lib/generate-engine-card";
import {
  BEAT_PATCH_DEBOUNCE_MS,
  BEATS_RECIPE,
  STITCH_RECIPE,
  applyLocalBeatPatch,
  createBeatSaveGate,
  emptyBeat,
  emptyBeatQueue,
  parseBeatQueue,
  type BeatQueue,
} from "@/lib/generate-beats";
import {
  emptyMotionCard,
  formatMotionCardJson,
  isAllowedMotionStillUrl,
  parseMotionCardJson,
  type GenerateMotionCard,
} from "@/lib/generate-motion-card";
import {
  copyBeatAsNewDraft,
  motionCardFromBeat1,
  motionCardMatchesBeat1,
  writeMotionCardToBeat1,
} from "@/lib/generate-studio-motion-sync";
import { BeatQueuePanel, GatedClip, SlowMoChip } from "./beat-queue";
import { parseScenePlan, type ScenePlan } from "@/lib/generate-scene-plan";
import { SavedProjectClips } from "./saved-project-clips";
import { GenerateLibraryAccess, GenerateLibraryGate } from "./library-gate";
import { CinemaPanel } from "./cinema-queue";
import { LongformPanel } from "./longform-queue";
import {
  applyLady2CinemaPack,
  applyLocalCinemaBeatPatch,
  bindCinemaQueueToJobs,
  cinemaGenerateClientError,
  cinemaGenerateLocked,
  cinemaPrimaryBusy,
  cinemaRunningNotice,
  emptyCinemaQueue,
  estimateCinema,
  failedHoldCinemaBeats,
  formatCinemaFalError,
  inFlightCinemaBeats,
  loadEstateProofTemplate,
  nextGeneratableCinemaBeat,
  parseCinemaQueue,
  withCinemaModel,
  type CinemaEstimate,
  type CinemaQueue,
} from "@/lib/generate-cinema";
import { CINEMA_RECIPE } from "@/lib/generate-cinema";
import {
  LONGFORM_QUEUE_PARAM,
  LONGFORM_QUEUE_STORAGE_KEY,
  CINEMA_QUEUE_PARAM,
  CINEMA_QUEUE_STORAGE_KEY,
  persistBoundQueueId,
  queueGetUrl,
  readBoundQueueId,
} from "@/lib/generate-queue-binding";
import {
  LONGFORM_RECIPE,
  applyLady2LongformStill,
  applyLocalLongformBeatPatch,
  applyLongformSettings,
  reconcileSceneEdits,
  bindLongformQueueToJobs,
  emptyLongformQueue,
  estimateLongformQueue,
  failedHoldLongformBeats,
  formatLongformFalError,
  inFlightLongformBeats,
  longformAlreadyRunningReason,
  longformGenerateClientError,
  longformRunningNotice,
  longformSceneNeedsAction,
  longformPlanTarget,
  longformShortPromptWarning,
  motion2GenerateLocked,
  motion2PrimaryBusy,
  nextGeneratableLongformBeat,
  parseLongformQueue,
  type LongformEstimate,
  type LongformQueue,
} from "@/lib/generate-longform";

async function readJson(r: Response): Promise<Record<string, unknown>> {
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`server sent ${r.status} ${r.statusText || ""}: ${text.slice(0, 160) || "(empty)"}`);
  }
}

const MODES = [
  { id: "modal", label: "Modal stills" },
  { id: "motion", label: "Motion" },
  { id: "motion2", label: "Motion 2 · Longform" },
  { id: "cinema", label: "Cinema" },
  { id: "t2i", label: "Text → Image" },
  { id: "t2v", label: "Text → Video" },
  { id: "i2v", label: "Image → Video" },
  { id: "v2v", label: "Video → Video" },
] as const;
type Mode = (typeof MODES)[number]["id"];

const MODE_PICKER: { id: Mode; label: string }[] = [
  { id: "modal", label: "Stills" },
  { id: "t2i", label: "Text to Image" },
  { id: "t2v", label: "Text to Video" },
  { id: "i2v", label: "Image to Video" },
  { id: "motion2", label: "Long form" },
  { id: "cinema", label: "Cinema" },
];

type ModalJob = {
  id: string;
  status: string;
  recipe?: string;
  card?: GenerateJobCard | GenerateMotionCard | Record<string, unknown>;
  output_urls?: string[];
  output_types?: ("image" | "video")[];
  error?: string | null;
  modal_call_id?: string | null;
  createdAt?: string;
  /** Client-only: bumps after a gallery delete so shifted cells refetch. */
  rev?: number;
};

function isMotionJob(job: ModalJob): boolean {
  return job.recipe === "fal-wan-i2v" || job.recipe === "fal-wan-flf2v" || job.recipe === "modal-wan-i2v" || job.recipe === "spark-wan-i2v" || job.recipe === "fal-seedance-ref" || job.recipe === "fal-kling-elements";
}

function isVideoOutput(job: ModalJob, index: number): boolean {
  return job.output_types?.[index] === "video" || (!job.output_types && index === 0 && isEngineVideoJob(job));
}

function isStitchJob(job: ModalJob): boolean {
  return job.recipe === STITCH_RECIPE;
}

function isBeatQueueJob(job: ModalJob): boolean {
  return job.recipe === BEATS_RECIPE;
}

function isLongformQueueJob(job: ModalJob): boolean {
  return job.recipe === LONGFORM_RECIPE;
}

function isCinemaQueueJob(job: ModalJob): boolean {
  return job.recipe === CINEMA_RECIPE;
}

function isEngineJob(job: ModalJob): boolean {
  if (isLtx25Recipe(job.recipe || "")) return true;
  return job.recipe === ENGINE_RECIPE_T2I || job.recipe === ENGINE_RECIPE_T2V || isMotionJob(job) || isStitchJob(job);
}

function isEngineVideoJob(job: ModalJob): boolean {
  if (isLtx25Recipe(job.recipe || "")) return true;
  return job.recipe === ENGINE_RECIPE_T2V || isMotionJob(job) || isStitchJob(job);
}

function ltxStatusLabel(addons: unknown) {
  return ltxAddonMode(addons) === "off" ? "Spark · LTX-2.5" : `Spark · LTX-2.5 · ${ltx25AddonLabel(addons)}`;
}

function ltxSetupSentence(job: ModalJob): string | null {
  if (!isLtx25Recipe(job.recipe || "")) return null;
  const card = job.card;
  const addons = card && typeof card === "object" && "addons" in card ? (card as { addons?: unknown }).addons : undefined;
  const label = ltx25AddonLabel(addons);
  if (job.status === "done") return `Rendered with ${label}.`;
  if (job.status === "failed") return `Submitted with ${label}.`;
  return `This job will use ${label}.`;
}

function isFalJob(job: ModalJob): boolean {
  if (isLtx25Recipe(job.recipe || "")) return false;
  return isEngineJob(job) || isMotionJob(job);
}

function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov)(\?|$)/i.test(url);
}

type ChatMsg = { id: string; role: "user" | "assistant"; content: string };

function PromptChipRow({
  label,
  ariaLabel,
  chips,
  activeId,
  disabled,
  onPick,
}: {
  label: string;
  ariaLabel: string;
  chips: PromptChipOption[];
  activeId: string;
  disabled: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <div className="gen-prompt-chip-row">
      <span className="gen-prompt-chip-label">{label}</span>
      <div className="gen-nsfw-chips" role="group" aria-label={ariaLabel}>
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={`gen-nsfw-chip${activeId === chip.id ? " gen-nsfw-chip-on" : ""}`}
            disabled={disabled}
            aria-pressed={activeId === chip.id}
            onClick={() => onPick(chip.id)}
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function mid() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** HQ-gated still. Never use a raw public Blob CDN URL as img/src. */
function stillSrc(jobId: string, index: number, rev?: number): string {
  return `/api/generate/jobs/${encodeURIComponent(jobId)}/image?i=${index}${rev ? `&v=${rev}` : ""}`;
}

type GalleryDelete = {
  onDelete?: (job: ModalJob, index: number) => void;
  deleting?: string | null;
};

function galleryKey(job: ModalJob, index: number): string {
  return `${job.id}-${job.rev ?? 0}-${index}`;
}

function DeleteItemButton({ job, index, onDelete, deleting }: GalleryDelete & { job: ModalJob; index: number }) {
  const [confirming, setConfirming] = useState(false);
  if (!onDelete) return null;
  const busy = deleting === `${job.id}:${index}`;
  const total = job.output_urls?.length ?? 0;
  // Matches the server plan: last output or a clip's main video removes the whole job.
  const wholeJob = total <= 1 || (index === 0 && isVideoOutput(job, 0));
  if (confirming || busy) {
    return (
      <div className="gen-delete-confirm" role="alertdialog" aria-label="Confirm delete">
        <p>
          Delete this item? This also erases its stored files on the Spark and can&apos;t be undone.
          {wholeJob ? " Everything kept for this job goes: poster, working files and logs." : ""}
        </p>
        <div className="gen-delete-confirm-actions">
          <button
            type="button"
            className="gen-delete-item gen-delete-yes"
            disabled={Boolean(deleting)}
            onClick={() => {
              onDelete(job, index);
              setConfirming(false);
            }}
          >
            {busy ? "Deleting…" : "Yes, delete"}
          </button>
          <button type="button" className="gen-delete-cancel" disabled={busy} onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      </div>
    );
  }
  return (
    <button
      type="button"
      className="gen-delete-item"
      disabled={Boolean(deleting)}
      aria-label="Delete this item and its stored file"
      onClick={() => setConfirming(true)}
    >
      Delete
    </button>
  );
}

function EngineGallery({
  jobs,
  onUseStill,
  onDelete,
  deleting,
}: {
  jobs: ModalJob[];
  onUseStill?: (url: string) => void;
} & GalleryDelete) {
  const items = jobs.filter((j) => isEngineJob(j) && j.status === "done" && (j.output_urls?.length ?? 0) > 0);
  if (!items.length) return null;
  return (
    <div className="gen-gallery">
      <h2>Generate gallery</h2>
      <div className="gen-gallery-grid">
        {items.map((j) =>
          (j.output_urls ?? []).map((_, i) => (
            <div key={galleryKey(j, i)} className="gen-gallery-cell">
              {isVideoOutput(j, i) ? (
                <GatedClip src={stillSrc(j.id, i, j.rev)} poster={i === 0 && j.output_types?.[1] === "image" ? stillSrc(j.id, 1, j.rev) : undefined} />
              ) : (
                <a href={stillSrc(j.id, i, j.rev)} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={stillSrc(j.id, i, j.rev)} alt="Generate result" loading="lazy" />
                </a>
              )}
              {onUseStill && !isVideoOutput(j, i) && (
                <button type="button" className="gen-use-still" onClick={() => onUseStill(stillSrc(j.id, i))}>
                  Use as source
                </button>
              )}
              {isLtx25Recipe(j.recipe || "") && <p className="gen-hint">{ltxSetupSentence(j)}</p>}
              <DeleteItemButton job={j} index={i} onDelete={onDelete} deleting={deleting} />
            </div>
          )),
        )}
      </div>
    </div>
  );
}

function ModalGallery({
  jobs,
  onUseStill,
  onDelete,
  deleting,
}: {
  jobs: ModalJob[];
  onUseStill?: (url: string) => void;
} & GalleryDelete) {
  const stills = jobs.filter(
    (j) =>
      !isEngineVideoJob(j) &&
      !isBeatQueueJob(j) &&
      !isLongformQueueJob(j) &&
      !isCinemaQueueJob(j) &&
      j.status === "done" &&
      (j.output_urls?.length ?? 0) > 0,
  );
  if (!stills.length) return null;
  return (
    <div className="gen-gallery">
      <h2>Modal stills</h2>
      <div className="gen-gallery-grid">
        {stills.map((j) =>
          (j.output_urls ?? []).map((_, i) => (
            <div key={galleryKey(j, i)} className="gen-gallery-cell">
              {isVideoOutput(j, i) ? <GatedClip src={stillSrc(j.id, i, j.rev)} /> : <a href={stillSrc(j.id, i, j.rev)} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={stillSrc(j.id, i, j.rev)} alt="Modal still" loading="lazy" />
              </a>}
              {onUseStill && !isVideoOutput(j, i) && (
                <button type="button" className="gen-use-still" onClick={() => onUseStill(stillSrc(j.id, i))}>
                  Use as source
                </button>
              )}
              <DeleteItemButton job={j} index={i} onDelete={onDelete} deleting={deleting} />
            </div>
          )),
        )}
      </div>
    </div>
  );
}

function MotionGallery({ jobs, onDelete, deleting }: { jobs: ModalJob[] } & GalleryDelete) {
  const clips = jobs.filter(
    (j) => (isMotionJob(j) || isStitchJob(j)) && j.status === "done" && (j.output_urls?.length ?? 0) > 0,
  );
  if (!clips.length) return null;
  return (
    <div className="gen-gallery">
      <h2>Motion clips</h2>
      <div className="gen-gallery-grid">
        {clips.map((j) =>
          (j.output_urls ?? []).map((_, i) => isVideoOutput(j, i) ? (
            <div key={galleryKey(j, i)} className="gen-gallery-cell">
              <GatedClip
                src={stillSrc(j.id, i, j.rev)}
                poster={j.output_types?.[1] === "image" ? stillSrc(j.id, 1, j.rev) : undefined}
                label={isStitchJob(j) ? "Stitched" : undefined}
              />
              <DeleteItemButton job={j} index={i} onDelete={onDelete} deleting={deleting} />
            </div>
          ) : null),
        )}
      </div>
    </div>
  );
}

export default function GenerateStudio() {
  const {ready:ltxReady,profiles:ltxProfiles,addons:ltxAddonReady} = useLtx25Capabilities();
  const [ltxResolution,setLtxResolution] = useState<Ltx25Resolution>("720p");
  const [ltxSelected, setLtxSelected] = useState(false);
  const [ltxAudio, setLtxAudio] = useState(false);
  const [ltxAddons, setLtxAddons] = useState<Ltx25AddonMode>("off");
  const [ltxLoraStrength, setLtxLoraStrength] = useState(LTX25_LORA_STRENGTH_DEFAULT);
  const [ltxImageStrength, setLtxImageStrength] = useState(LTX25_IMAGE_STRENGTH_DEFAULT);
  const [ltxSmoothMotion, setLtxSmoothMotion] = useState(true);
  const [ltxSeed, setLtxSeed] = useState(LTX25_SEED_DEFAULT);
  const ltxRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const [mode, setMode] = useState<Mode>("modal");
  const [inference, setInference] = useState("");
  const [description, setDescription] = useState("");
  const [aspect, setAspect] = useState("9:16");
  const [seconds, setSeconds] = useState(5);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [i2vSourceUrl, setI2vSourceUrl] = useState("");
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultIsVideo, setResultIsVideo] = useState(false);

  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [qwenStatus, setQwenStatus] = useState<{ configured: boolean; model: string | null } | null>(null);
  const [card, setCard] = useState<GenerateJobCard>(() => defaultJobCard());
  const [jsonDraft, setJsonDraft] = useState(() => formatJobCardJson(defaultJobCard()));
  const [sigmasDraft, setSigmasDraft] = useState(() => formatSigmasText(defaultJobCard().sigmas));
  const [overridesDraft, setOverridesDraft] = useState(() =>
    formatPipeOverridesJson(defaultJobCard().pipe_overrides),
  );
  const [attentionDraft, setAttentionDraft] = useState("");
  const [overridesError, setOverridesError] = useState<string | null>(null);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [dryRun, setDryRun] = useState(false);
  const [modalStatus, setModalStatus] = useState<{ configured: boolean } | null>(null);
  const [falStatus, setFalStatus] = useState<{ configured: boolean } | null>(null);
  const [modalJobs, setModalJobs] = useState<ModalJob[]>([]);
  const [galleryDeleting, setGalleryDeleting] = useState<string | null>(null);
  const [galleryDeleteError, setGalleryDeleteError] = useState<string | null>(null);
  const [modalAuthed, setModalAuthed] = useState<boolean | null>(null);
  const [libraryUnlocked, setLibraryUnlocked] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [motionCard, setMotionCard] = useState(() => emptyMotionCard());
  const [motionJsonDraft, setMotionJsonDraft] = useState(() => formatMotionCardJson(emptyMotionCard()));
  const [motionJsonError, setMotionJsonError] = useState<string | null>(null);
  const [uploadingStill, setUploadingStill] = useState<"source" | "end" | null>(null);
  const [beatQueue, setBeatQueue] = useState<BeatQueue>(() =>
    writeMotionCardToBeat1(emptyBeatQueue(), emptyMotionCard()),
  );
  const [beatQueueJobId, setBeatQueueJobId] = useState<string | null>(null);
  const [selectedBeatId, setSelectedBeatId] = useState<string | null>(null);
  const [i2vSlowMo, setI2vSlowMo] = useState(false);
  const [longformQueue, setLongformQueue] = useState<LongformQueue>(() => emptyLongformQueue());
  const [longformJobId, setLongformJobId] = useState<string | null>(null);
  const [backgroundRun, setBackgroundRun] = useState<LongformRunView | null>(null);
  const backgroundRunRef = useRef<LongformRunView | null>(null);
  const [backgroundWorkerOnline, setBackgroundWorkerOnline] = useState(false);
  const [longformLoaded, setLongformLoaded] = useState(false);
  const [longformEstimate, setLongformEstimate] = useState<LongformEstimate | null>(null);
  const [longformRipple, setLongformRipple] = useState(false);
  const [selectedLongformBeatId, setSelectedLongformBeatId] = useState<string | null>(null);
  const [uploadingLongformStill, setUploadingLongformStill] = useState(false);
  const [motion2Notice, setMotion2Notice] = useState<string | null>(null);
  const [manualPlanPending, setManualPlanPending] = useState(false);
  const [cinemaQueue, setCinemaQueue] = useState<CinemaQueue>(() => emptyCinemaQueue());
  const [cinemaJobId, setCinemaJobId] = useState<string | null>(null);
  const [cinemaEstimate, setCinemaEstimate] = useState<CinemaEstimate | null>(null);
  const [selectedCinemaBeatId, setSelectedCinemaBeatId] = useState<string | null>(null);
  const [cinemaNotice, setCinemaNotice] = useState<string | null>(null);

  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const chatEnd = useRef<HTMLDivElement | null>(null);
  const chatBox = useRef<HTMLTextAreaElement | null>(null);
  const beatQueueRef = useRef(beatQueue);
  const beatQueueJobIdRef = useRef(beatQueueJobId);
  const motionCardRef = useRef(motionCard);
  const beatSaveGate = useRef(createBeatSaveGate());
  const beatPatchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longformQueueRef = useRef(longformQueue);
  const longformJobIdRef = useRef(longformJobId);
  const longformRippleRef = useRef(longformRipple);
  const longformPollJobIdRef = useRef<string | null>(null);
  const longformWaiters = useRef(new Map<string, Promise<ModalJob>>());
  const cinemaQueueRef = useRef(cinemaQueue);
  const cinemaJobIdRef = useRef(cinemaJobId);
  const cinemaWaiters = useRef(new Map<string, Promise<ModalJob>>());
  const cinemaPollJobIdRef = useRef<string | null>(null);

  useEffect(() => {
    beatQueueRef.current = beatQueue;
  }, [beatQueue]);
  useEffect(() => {
    beatQueueJobIdRef.current = beatQueueJobId;
  }, [beatQueueJobId]);
  useEffect(() => {
    motionCardRef.current = motionCard;
  }, [motionCard]);
  useEffect(() => {
    longformQueueRef.current = longformQueue;
  }, [longformQueue]);
  useEffect(() => {
    longformJobIdRef.current = longformJobId;
  }, [longformJobId]);
  useEffect(() => {
    longformRippleRef.current = longformRipple;
  }, [longformRipple]);
  useEffect(() => {
    cinemaQueueRef.current = cinemaQueue;
  }, [cinemaQueue]);
  useEffect(() => {
    cinemaJobIdRef.current = cinemaJobId;
  }, [cinemaJobId]);

  function bindLongformId(id: string | null | undefined) {
    const next = (id || "").trim();
    if (!next) return;
    longformJobIdRef.current = next;
    setLongformJobId(next);
    persistBoundQueueId({
      id: next,
      storageKey: LONGFORM_QUEUE_STORAGE_KEY,
      param: LONGFORM_QUEUE_PARAM,
      storage: typeof window !== "undefined" ? window.localStorage : null,
      history: typeof window !== "undefined" ? window.history : null,
      search: typeof window !== "undefined" ? window.location.search : "",
      pathname: typeof window !== "undefined" ? window.location.pathname : "/generate",
    });
  }

  function bindCinemaId(id: string | null | undefined) {
    const next = (id || "").trim();
    if (!next) return;
    cinemaJobIdRef.current = next;
    setCinemaJobId(next);
    persistBoundQueueId({
      id: next,
      storageKey: CINEMA_QUEUE_STORAGE_KEY,
      param: CINEMA_QUEUE_PARAM,
      storage: typeof window !== "undefined" ? window.localStorage : null,
      history: typeof window !== "undefined" ? window.history : null,
      search: typeof window !== "undefined" ? window.location.search : "",
      pathname: typeof window !== "undefined" ? window.location.pathname : "/generate",
    });
  }

  useEffect(
    () => () => {
      if (poll.current) clearInterval(poll.current);
      if (beatPatchTimer.current) {
        clearTimeout(beatPatchTimer.current);
        beatPatchTimer.current = null;
        const queue = beatQueueRef.current;
        const queueId = beatQueueJobIdRef.current;
        if (queue.beats.length) {
          void fetch("/api/generate/beats", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "save", queueId, queue }),
            keepalive: true,
          }).catch(() => {});
        }
      }
    },
    [],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("mode");
    if (requested && requested !== "v2v" && MODES.some(m => m.id === requested)) setMode(requested as Mode);
    else if (params.has("queue")) setMode("motion2");
    else if (params.has("cinema")) setMode("cinema");
    fetch("/api/generate/chat", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j && typeof j.configured === "boolean") {
          setQwenStatus({ configured: j.configured, model: j.model ?? null });
        }
      })
      .catch(() => {});
    const boundLongform = readBoundQueueId({
      search: window.location.search,
      storage: window.localStorage,
      storageKey: LONGFORM_QUEUE_STORAGE_KEY,
      param: LONGFORM_QUEUE_PARAM,
    });
    const boundCinema = readBoundQueueId({
      search: window.location.search,
      storage: window.localStorage,
      storageKey: CINEMA_QUEUE_STORAGE_KEY,
      param: CINEMA_QUEUE_PARAM,
    });
    if (boundLongform) bindLongformId(boundLongform);
    if (boundCinema) bindCinemaId(boundCinema);
    const jobsQs = new URLSearchParams();
    if (boundLongform) jobsQs.set("queue", boundLongform);
    if (boundCinema) jobsQs.set("cinema", boundCinema);
    fetch(jobsQs.toString() ? `/api/generate/jobs?${jobsQs}` : "/api/generate/jobs", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) {
          setModalAuthed(false);
          return null;
        }
        setModalAuthed(r.ok);
        return r.ok ? r.json() : null;
      })
      .then((j) => {
        if (!j) return;
        if (j.modal && typeof j.modal.configured === "boolean") {
          setModalStatus({ configured: j.modal.configured });
        }
        if (j.fal && typeof j.fal.configured === "boolean") {
          setFalStatus({ configured: j.fal.configured });
        }
        if (j.defaults && typeof j.defaults.prompt === "string") {
          const next = j.defaults as GenerateJobCard;
          setCard(next);
          setJsonDraft(formatJobCardJson(next));
          setSigmasDraft(formatSigmasText(next.sigmas));
          setOverridesDraft(formatPipeOverridesJson(next.pipe_overrides));
          setAttentionDraft(
            next.attention_kwargs && Object.keys(next.attention_kwargs).length
              ? JSON.stringify(next.attention_kwargs, null, 2)
              : "",
          );
          setOverridesError(null);
          setJsonError(null);
        }
        const unlocked =
          Boolean(j.library && typeof j.library === "object" && (j.library as { unlocked?: unknown }).unlocked === true);
        setLibraryUnlocked(unlocked);
        if (unlocked && Array.isArray(j.jobs)) setModalJobs(j.jobs as ModalJob[]);
        else setModalJobs([]);
        if (j.beat_queue) {
          try {
            const loaded = parseBeatQueue(j.beat_queue);
            if (loaded.beats.length && beatSaveGate.current.current() === 0) {
              applyLoadedBeatQueue(loaded);
            }
          } catch {
            /* keep seeded Beat 1 */
          }
        }
        if (j.beat_queue_job && typeof j.beat_queue_job === "object" && j.beat_queue_job.id) {
          setBeatQueueJobId(String(j.beat_queue_job.id));
        }
        if (j.longform_queue && longformEditRevision.current === 0) {
          try {
            let loaded = parseLongformQueue(j.longform_queue);
            const parentId =
              j.longform_queue_job && typeof j.longform_queue_job === "object" && j.longform_queue_job.id
                ? String(j.longform_queue_job.id)
                : null;
            if (Array.isArray(j.jobs)) {
              loaded = bindLongformQueueToJobs(loaded, j.jobs as ModalJob[], parentId);
            }
            setLongformQueue(loaded);
            longformQueueRef.current = loaded;
            setLongformEstimate(estimateLongformQueue(loaded));
            const live = inFlightLongformBeats(loaded)[0];
            const hold = failedHoldLongformBeats(loaded)[0];
            if (live) setSelectedLongformBeatId(live.id);
            else if (hold) {
              setSelectedLongformBeatId(hold.id);
              const msg = formatLongformFalError(hold.error);
              setError(msg);
              setMotion2Notice(msg);
            } else if (loaded.beats[0]) setSelectedLongformBeatId(loaded.beats[0].id);
          } catch {
            /* keep empty plan */
          }
        }
        if (longformEditRevision.current === 0 && j.longform_queue_job && typeof j.longform_queue_job === "object" && j.longform_queue_job.id) {
          bindLongformId(String(j.longform_queue_job.id));
        }
        if (j.cinema_queue) {
          try {
            let loaded = parseCinemaQueue(j.cinema_queue);
            const parentId =
              j.cinema_queue_job && typeof j.cinema_queue_job === "object" && j.cinema_queue_job.id
                ? String(j.cinema_queue_job.id)
                : null;
            if (Array.isArray(j.jobs)) {
              loaded = bindCinemaQueueToJobs(loaded, j.jobs as ModalJob[], parentId);
            }
            setCinemaQueue(loaded);
            cinemaQueueRef.current = loaded;
            setCinemaEstimate(estimateCinema(loaded));
            const live = inFlightCinemaBeats(loaded)[0];
            const hold = failedHoldCinemaBeats(loaded)[0];
            if (live) setSelectedCinemaBeatId(live.id);
            else if (hold) {
              setSelectedCinemaBeatId(hold.id);
              const msg = formatCinemaFalError(hold.error);
              setError(msg);
              setCinemaNotice(msg);
            } else if (loaded.beats[0]) setSelectedCinemaBeatId(loaded.beats[0].id);
          } catch {
            /* keep empty cinema plan */
          }
        }
        if (j.cinema_queue_job && typeof j.cinema_queue_job === "object" && j.cinema_queue_job.id) {
          bindCinemaId(String(j.cinema_queue_job.id));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const log = chatEnd.current?.parentElement;
    if (log && (messages.length || chatBusy)) log.scrollTo({ top: log.scrollHeight, behavior: "smooth" });
  }, [messages, chatBusy]);

  /** Delete ONE gallery item (job output) after the inline confirm; erases its stored file server-side. */
  async function deleteGalleryItem(job: ModalJob, index: number) {
    if (galleryDeleting) return;
    const total = job.output_urls?.length ?? 0;
    setGalleryDeleting(`${job.id}:${index}`);
    setGalleryDeleteError(null);
    try {
      const res = await fetch(
        `/api/generate/jobs/${encodeURIComponent(job.id)}/outputs/${index}?total=${total}`,
        { method: "DELETE", credentials: "include", cache: "no-store" },
      );
      const body = (await res.json().catch(() => ({}))) as { deleted?: "job" | "output"; error?: string };
      if (res.status === 404) {
        // Already gone (another tab?) — drop it locally too.
        await reloadLibraryJobs();
        return;
      }
      if (!res.ok) {
        if (body.error === "LIBRARY_LOCKED") setLibraryUnlocked(false);
        setGalleryDeleteError(body.error || `Delete failed (HTTP ${res.status}).`);
        return;
      }
      setModalJobs((prev) =>
        prev.flatMap((j) => {
          if (j.id !== job.id) return [j];
          if (body.deleted === "job") return [];
          const urls = (j.output_urls ?? []).filter((_, i) => i !== index);
          return [{
            ...j,
            output_urls: urls.map((_, i) => stillSrc(j.id, i)),
            output_types: j.output_types?.filter((_, i) => i !== index),
            rev: (j.rev ?? 0) + 1,
          }];
        }),
      );
    } catch (err) {
      setGalleryDeleteError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setGalleryDeleting(null);
    }
  }

  async function reloadLibraryJobs() {
    const boundLongform = readBoundQueueId({
      search: window.location.search,
      storage: window.localStorage,
      storageKey: LONGFORM_QUEUE_STORAGE_KEY,
      param: LONGFORM_QUEUE_PARAM,
    });
    const boundCinema = readBoundQueueId({
      search: window.location.search,
      storage: window.localStorage,
      storageKey: CINEMA_QUEUE_STORAGE_KEY,
      param: CINEMA_QUEUE_PARAM,
    });
    const jobsQs = new URLSearchParams();
    if (boundLongform) jobsQs.set("queue", boundLongform);
    if (boundCinema) jobsQs.set("cinema", boundCinema);
    const r = await fetch(jobsQs.toString() ? `/api/generate/jobs?${jobsQs}` : "/api/generate/jobs", {
      cache: "no-store",
    });
    if (r.status === 401 || r.status === 403) {
      setModalAuthed(false);
      setLibraryUnlocked(false);
      setModalJobs([]);
      return;
    }
    if (!r.ok) return;
    const j = (await r.json()) as { jobs?: ModalJob[]; library?: { unlocked?: unknown } };
    const unlocked = j.library?.unlocked === true;
    setLibraryUnlocked(unlocked);
    setModalJobs(unlocked && Array.isArray(j.jobs) ? j.jobs : []);
  }

  function commitCard(next: GenerateJobCard) {
    setCard(next);
    setJsonDraft(formatJobCardJson(next));
    setSigmasDraft(formatSigmasText(next.sigmas));
    setOverridesDraft(formatPipeOverridesJson(next.pipe_overrides));
    setAttentionDraft(
      next.attention_kwargs && Object.keys(next.attention_kwargs).length
        ? JSON.stringify(next.attention_kwargs, null, 2)
        : "",
    );
    setOverridesError(null);
    setJsonError(null);
  }

  function patchCard(partial: Partial<GenerateJobCard>) {
    setCard((c) => {
      const next = { ...c, ...partial };
      setJsonDraft(formatJobCardJson(next));
      setJsonError(null);
      return next;
    });
  }

  function applyJsonDraft() {
    try {
      commitCard(parseJobCardJson(jsonDraft));
    } catch (e) {
      setJsonError(e instanceof Error ? e.message : String(e));
    }
  }

  function applyMotionCardState(next: GenerateMotionCard | ReturnType<typeof emptyMotionCard>) {
    motionCardRef.current = next;
    setMotionCard(next);
    setMotionJsonDraft(formatMotionCardJson(next));
    setMotionJsonError(null);
  }

  function commitMotion(next: GenerateMotionCard | ReturnType<typeof emptyMotionCard>) {
    applyMotionCardState(next);
    writeBeat1FromCard(next);
  }

  function patchMotion(partial: Partial<GenerateMotionCard>) {
    const next = { ...motionCardRef.current, ...partial };
    applyMotionCardState(next);
    writeBeat1FromCard(next);
  }

  function writeBeat1FromCard(card: GenerateMotionCard | ReturnType<typeof emptyMotionCard>) {
    const q = writeMotionCardToBeat1(beatQueueRef.current, card);
    beatSaveGate.current.bump();
    commitBeatQueue(q, { syncCard: false });
    scheduleBeatPatchPersist();
    if (q.beats[0]) setSelectedBeatId(q.beats[0].id);
  }

  function applyMotionJsonDraft() {
    try {
      commitMotion(parseMotionCardJson(motionJsonDraft));
    } catch (e) {
      setMotionJsonError(e instanceof Error ? e.message : String(e));
    }
  }

  async function uploadGenerateStill(file: File, field: "source" | "end") {
    setUploadingStill(field);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/generate/upload", { method: "POST", body: fd });
      if (r.status === 401 || r.status === 403) {
        throw new Error("Not authorized — log in at /hq first, then come back.");
      }
      const j = (await readJson(r)) as { url?: string; error?: string };
      if (!r.ok || !j.url) throw new Error(j.error || "upload failed");
      if (field === "source") patchMotion({ source_image_url: j.url });
      else patchMotion({ end_image_url: j.url });
    } finally {
      setUploadingStill(null);
    }
  }

  function commitBeatQueue(next: BeatQueue, opts?: { syncCard?: boolean }) {
    beatQueueRef.current = next;
    setBeatQueue(next);
    if (opts?.syncCard) {
      const card = motionCardFromBeat1(next);
      if (!motionCardMatchesBeat1(motionCardRef.current, next)) {
        applyMotionCardState(card);
      }
    }
  }

  function applyLoadedBeatQueue(queue: BeatQueue) {
    commitBeatQueue(queue, { syncCard: true });
    if (queue.beats[0]) setSelectedBeatId(queue.beats[0].id);
  }

  function applyAuthoritativeQueue(raw: unknown) {
    beatSaveGate.current.bump();
    let next = parseBeatQueue(raw);
    if (!next.beats.length) {
      next = writeMotionCardToBeat1(next, motionCardRef.current);
      scheduleBeatPatchPersist();
    }
    commitBeatQueue(next, { syncCard: true });
  }

  async function beatAction(
    action: string,
    extra?: Record<string, unknown>,
    opts?: { requestSeq?: number; authoritative?: boolean },
  ): Promise<{ queue?: BeatQueue; job?: ModalJob; child?: ModalJob; stitch?: ModalJob; error?: string }> {
    const r = await fetch("/api/generate/beats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        queueId: beatQueueJobIdRef.current,
        queue: beatQueueRef.current,
        ...extra,
      }),
    });
    if (r.status === 401 || r.status === 403) {
      throw new Error("Not authorized — log in at /hq first, then come back.");
    }
    const j = (await readJson(r)) as {
      queue?: BeatQueue;
      job?: ModalJob;
      child?: ModalJob;
      stitch?: ModalJob;
      error?: string;
    };
    if (j.queue) {
      const seq = opts?.requestSeq;
      const apply =
        opts?.authoritative === true ||
        seq == null ||
        beatSaveGate.current.shouldApply(seq);
      if (apply) {
        if (opts?.authoritative) applyAuthoritativeQueue(j.queue);
        else commitBeatQueue(parseBeatQueue(j.queue));
      }
    }
    if (j.job?.id) {
      beatQueueJobIdRef.current = j.job.id;
      setBeatQueueJobId(j.job.id);
      setModalJobs((list) => [j.job as ModalJob, ...list.filter((x) => x.id !== j.job!.id)]);
    }
    if (j.child?.id) {
      setModalJobs((list) => [j.child as ModalJob, ...list.filter((x) => x.id !== j.child!.id)]);
    }
    if (j.stitch?.id) {
      setModalJobs((list) => [j.stitch as ModalJob, ...list.filter((x) => x.id !== j.stitch!.id)]);
      setResultIsVideo(true);
      setResultUrl(stillSrc(j.stitch.id, 0));
    }
    if (!r.ok) throw new Error(j.error || "Beat queue update failed");
    return j;
  }

  function scheduleBeatPatchPersist() {
    if (beatPatchTimer.current) clearTimeout(beatPatchTimer.current);
    beatPatchTimer.current = setTimeout(() => {
      beatPatchTimer.current = null;
      const seq = beatSaveGate.current.current();
      beatAction("save", undefined, { requestSeq: seq }).catch((err) =>
        setError(err instanceof Error ? err.message : String(err)),
      );
    }, BEAT_PATCH_DEBOUNCE_MS);
  }

  async function flushBeatPatchPersist() {
    if (beatPatchTimer.current) {
      clearTimeout(beatPatchTimer.current);
      beatPatchTimer.current = null;
    }
    const seq = beatSaveGate.current.current();
    await beatAction("save", undefined, { requestSeq: seq });
  }

  async function longformAction(
    action: string,
    extra?: Record<string, unknown>,
  ): Promise<{
    run?: LongformRunView | null;
    workerOnline?: boolean;
    queue?: LongformQueue;
    job?: ModalJob;
    child?: ModalJob;
    stitch?: ModalJob;
    estimate?: LongformEstimate;
    error?: string;
    dryRun?: boolean;
    note?: string;
    already_running?: boolean;
    previousProjectId?: string;
  }> {
    if (longformDirty.current && !["save", "plan", "plan-scenes", "estimate", "pause-background"].includes(action)) await longformAction("save");
    const editRevision = longformEditRevision.current;
    const r = await fetch("/api/generate/longform", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        queueId: longformJobIdRef.current,
        queue: longformQueueRef.current,
        ripple: longformRippleRef.current,
        ...extra,
      }),
    });
    if (r.status === 401 || r.status === 403) {
      throw new Error("Not authorized — log in at /hq first, then come back.");
    }
    const j = (await readJson(r)) as {
      run?: LongformRunView | null;
      workerOnline?: boolean;
      queue?: LongformQueue;
      job?: ModalJob;
      child?: ModalJob;
      stitch?: ModalJob;
      estimate?: LongformEstimate;
      error?: string;
      dryRun?: boolean;
      note?: string;
      refused?: boolean;
      already_running?: boolean;
      previousProjectId?: string;
      reply?: string;
    };
    if ("run" in j) { setBackgroundRun(j.run || null); backgroundRunRef.current = j.run || null; }
    if (typeof j.workerOnline === "boolean") setBackgroundWorkerOnline(j.workerOnline);
    if (j.queue && editRevision === longformEditRevision.current) {
      longformDirty.current = false;
      const next = parseLongformQueue(j.queue);
      longformQueueRef.current = next;
      setLongformQueue(next);
    }
    if (j.estimate) setLongformEstimate(j.estimate);
    if (j.job?.id) {
      bindLongformId(j.job.id);
      setModalJobs((list) => [j.job as ModalJob, ...list.filter((x) => x.id !== j.job!.id)]);
    }
    if (j.child?.id) {
      setModalJobs((list) => [j.child as ModalJob, ...list.filter((x) => x.id !== j.child!.id)]);
    }
    if (j.stitch?.id) {
      setModalJobs((list) => [j.stitch as ModalJob, ...list.filter((x) => x.id !== j.stitch!.id)]);
      setResultIsVideo(true);
      setResultUrl(stillSrc(j.stitch.id, 0));
    }
    if (j.refused) throw new Error(j.reply || "Motion 2 refused this prompt.");
    if (r.status === 402 && (j as { needs_confirm?: boolean }).needs_confirm) {
      const msg = j.error || j.estimate?.note || "Confirm Motion 2 spend.";
      if (!window.confirm(msg)) throw new Error("Spend cancelled.");
      return longformAction(action, { ...extra, confirmSpend: true });
    }
    if (!r.ok) throw new Error(j.error || j.reply || "Longform update failed");
    return j;
  }

  const longformDirty = useRef(false);
  const longformEditRevision = useRef(0);
  const longformRefreshing = useRef(false);
  function commitLongformLocal(next: LongformQueue) {
    longformEditRevision.current++;
    longformDirty.current = true;
    const selectedIndex = longformQueueRef.current.beats.findIndex(b => b.id === selectedLongformBeatId);
    next = reconcileSceneEdits(longformQueueRef.current, applyLongformSettings(longformQueueRef.current, next));
    if (selectedIndex >= 0) setSelectedLongformBeatId(next.beats[selectedIndex]?.id || next.beats[0]?.id || null);
    longformQueueRef.current = next;
    setLongformQueue(next);
    setLongformEstimate(estimateLongformQueue(next));
  }

  function patchLongformBeatLocal(id: string, patch: Partial<LongformQueue["beats"][number]>) {
    commitLongformLocal(applyLocalLongformBeatPatch(longformQueueRef.current, id, patch));
  }

  async function refreshLongformQueue() {
    if (longformRefreshing.current || longformDirty.current) return;
    longformRefreshing.current = true;
    const revision = longformEditRevision.current;
    const requestedId = longformJobIdRef.current;
    try {
    const q = await fetch(queueGetUrl("/api/generate/longform", longformJobIdRef.current), {
      cache: "no-store",
    });
    if (!q.ok) return;
    const data = (await readJson(q)) as {
      run?: LongformRunView | null;
      workerOnline?: boolean;
      queue?: LongformQueue;
      job?: ModalJob;
      children?: ModalJob[];
      estimate?: LongformEstimate;
    };
    if (revision !== longformEditRevision.current || requestedId !== longformJobIdRef.current) return;
    setBackgroundRun(data.run || null);
    backgroundRunRef.current = data.run || null;
    setBackgroundWorkerOnline(data.workerOnline === true);
    if (data.queue) {
      let next = parseLongformQueue(data.queue);
      if (Array.isArray(data.children)) {
        next = bindLongformQueueToJobs(next, data.children, data.job?.id);
      }
      if (next.beats.length || !longformQueueRef.current.beats.length) {
        longformQueueRef.current = next;
        setLongformQueue(next);
      }
    }
    if (data.estimate) setLongformEstimate(data.estimate);
    if (data.job?.id) bindLongformId(data.job.id);
    setLongformLoaded(true);
    } finally { longformRefreshing.current = false; }
  }

  async function generateLongformClip(id: string, opts?: { retry?: boolean }) {
    setError(null);
    if (manualPlanPending) throw new Error("Create review clips from the edited scene plan before generating.");
    const already = longformAlreadyRunningReason(longformQueueRef.current, id);
    if (already) {
      setMotion2Notice(already);
      await resumeMotion2InFlight();
      return;
    }
    const beat = longformQueueRef.current.beats.find((b) => b.id === id);
    if (beat && !beat.prompt.trim()) {
      const index = longformQueueRef.current.beats.findIndex((b) => b.id === id);
      const msg = `Scene ${index + 1} needs an action.`;
      setError(msg);
      setMotion2Notice(msg);
      setStage(null);
      return;
    }
    if (beat?.status === "rejected" && beat.error.trim() && !opts?.retry) {
      const msg = formatLongformFalError(beat.error);
      setError(msg);
      setMotion2Notice(msg);
      return;
    }
    setStage("Submitting scene…");
    const j = await longformAction("generate", {
      beatId: id,
      dryRun,
      ripple: longformRippleRef.current,
      retry: opts?.retry === true,
    });
    if (j.dryRun) {
      const note = j.note || j.estimate?.note || "Dry run — no rendering charge. Untick Dry run and hit Go.";
      setStage(null);
      setMotion2Notice(note);
      setMessages((m) => [...m, { id: mid(), role: "assistant", content: note }]);
      return;
    }
    const spawnErr = longformGenerateClientError(j);
    if (spawnErr) throw new Error(spawnErr);
    setActiveJobId(j.child!.id);
    setMotion2Notice(
      j.already_running ? `Already running… beat ${j.child!.id}` : `Rendering… beat ${j.child!.id}`,
    );
    setStage(`Rendering… beat ${j.child!.id}`);
    try {
      await waitForLongformChild(j.child!.id);
    } catch (err) {
      await refreshLongformQueue();
      const held = longformQueueRef.current.beats.find((b) => b.job_id === j.child!.id);
      throw new Error(formatLongformFalError(held?.error || (err instanceof Error ? err.message : String(err))));
    }
    await refreshLongformQueue();
  }

  function showReviewClips() {
    requestAnimationFrame(() => document.getElementById("generate-review-clips")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function applyPlannedScenes(plan: ScenePlan, audio: boolean) {
    setError(null);
    setStage("Saving scene cards for review…");
    try {
      const result = await longformAction("plan-scenes", { scenePlan: plan, audio });
      setManualPlanPending(false);
      setSelectedLongformBeatId(result.queue?.beats[0]?.id || null);
      setBackgroundRun(null);
      backgroundRunRef.current = null;
      setMotion2Notice(`${result.queue?.beats.length || plan.scenes.length} scenes saved in Review clips. Review them, then approve the estimate to generate.`);
      showReviewClips();
    } finally { setStage(null); }
  }

  async function generateLongformRemaining() {
    setError(null);
    const queue = longformQueueRef.current;
    if (manualPlanPending || !queue.beats.length) throw new Error("Create review clips from your plan before approving generation.");
    if (!nextGeneratableLongformBeat(queue)) {
      throw new Error(longformSceneNeedsAction(queue) || "No filled-in scene is ready to render.");
    }
    if (dryRun) {
      const next = nextGeneratableLongformBeat(queue);
      if (next) await longformAction("generate-next", { dryRun: true });
      setStage(null);
      setMotion2Notice("Preview complete. No paid generation was started.");
      return;
    }
    const estimate = remainingRenderEstimate(queue);
    if (!window.confirm(queue.provider === "spark" ? "Render these clips on your Spark? Cloud render fee: $0. This uses your local GPU and electricity. Existing clips are kept." : `Start background rendering? ${queue.provider === "modal" ? "Modal GPU planning allowance" : "Estimated fal generation"}: $${estimate.toFixed(2)} for remaining clips. Actual cost can vary. Saved scenes are kept; retries need a new approval.`)) return;
    setStage("Saving background run…");
    try {
      if (!backgroundRunRef.current || !isRunActive(backgroundRunRef.current.status)) await longformAction("save");
      await longformAction("start-background", { confirmSpend: true, budgetUsd: estimate });
      setMotion2Notice("Rendering in the background. You can close this page and return to review your clips.");
    } finally { setStage(null); }
  }

  async function uploadLongformStill(file: File) {
    setUploadingLongformStill(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/generate/upload", { method: "POST", body: fd });
      if (r.status === 401 || r.status === 403) {
        throw new Error("Not authorized — log in at /hq first, then come back.");
      }
      const j = (await readJson(r)) as { url?: string; error?: string };
      if (!r.ok || !j.url) throw new Error(j.error || "upload failed");
      commitLongformLocal({ ...longformQueueRef.current, source_image_url: j.url });
    } finally {
      setUploadingLongformStill(false);
    }
  }

  async function loadLady2Refs(target: "cinema" | "motion2") {
    const r = await fetch("/api/generate/refs/lady2");
    const j = (await readJson(r)) as {
      configured?: boolean;
      missing?: string[];
      invalid?: string[];
      image_urls?: string[];
      still_url?: string;
      help?: string;
      error?: string;
    };
    if (r.status === 401 || r.status === 403) {
      throw new Error(
        j.error === "LIBRARY_LOCKED"
          ? "Unlock the generate library, then load Lady 2 refs."
          : "Not authorized — log in at /hq first, then come back.",
      );
    }
    if (!r.ok) throw new Error(j.error || "Lady 2 refs unavailable");
    const notice = (msg: string) => {
      if (target === "cinema") setCinemaNotice(msg);
      else setMotion2Notice(msg);
    };
    if (!j.configured || !j.image_urls?.length) {
      const why = [...(j.missing || []), ...(j.invalid || [])].join(", ");
      const msg = why
        ? `Lady 2 refs are not ready (${why}). ${j.help || ""}`.trim()
        : j.help || "Lady 2 refs are not configured on the server.";
      notice(msg);
      setError(msg);
      return;
    }
    if (target === "cinema") {
      const next = applyLady2CinemaPack(cinemaQueueRef.current, j.image_urls);
      commitCinemaLocal(next);
      notice(
        "Loaded Lady 2 refs (estate front, bust, identity front) through the owner route. Identity rules are in each beat prompt.",
      );
      if (next.beats[0]) setSelectedCinemaBeatId(next.beats[0].id);
      return;
    }
    if (!j.still_url) throw new Error("Lady 2 estate-front still was not returned.");
    const next = applyLady2LongformStill(longformQueueRef.current, j.still_url);
    commitLongformLocal(next);
    notice(
      "Loaded the Lady 2 estate-front still through the owner route. Bust and identity front stay on Cinema. Identity rules are in the script note.",
    );
  }

  function commitCinemaLocal(next: CinemaQueue) {
    cinemaQueueRef.current = next;
    setCinemaQueue(next);
    setCinemaEstimate(estimateCinema(next));
  }

  async function cinemaAction(
    action: string,
    extra?: Record<string, unknown>,
  ): Promise<{
    queue?: CinemaQueue;
    job?: ModalJob;
    child?: ModalJob;
    stitch?: ModalJob;
    estimate?: CinemaEstimate;
    error?: string;
    dryRun?: boolean;
    note?: string;
    already_running?: boolean;
  }> {
    const r = await fetch("/api/generate/cinema", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        queueId: cinemaJobIdRef.current,
        queue: cinemaQueueRef.current,
        ...extra,
      }),
    });
    if (r.status === 401 || r.status === 403) {
      throw new Error("Not authorized — log in at /hq first, then come back.");
    }
    const j = (await readJson(r)) as {
      queue?: CinemaQueue;
      job?: ModalJob;
      child?: ModalJob;
      stitch?: ModalJob;
      estimate?: CinemaEstimate;
      error?: string;
      dryRun?: boolean;
      note?: string;
      refused?: boolean;
      already_running?: boolean;
      reply?: string;
      needs_confirm?: boolean;
    };
    if (j.queue) {
      const next = parseCinemaQueue(j.queue);
      cinemaQueueRef.current = next;
      setCinemaQueue(next);
    }
    if (j.estimate) setCinemaEstimate(j.estimate);
    if (j.job?.id) {
      bindCinemaId(j.job.id);
      setModalJobs((list) => [j.job as ModalJob, ...list.filter((x) => x.id !== j.job!.id)]);
    }
    if (j.child?.id) {
      setModalJobs((list) => [j.child as ModalJob, ...list.filter((x) => x.id !== j.child!.id)]);
    }
    if (j.stitch?.id) {
      setModalJobs((list) => [j.stitch as ModalJob, ...list.filter((x) => x.id !== j.stitch!.id)]);
      setResultIsVideo(true);
      setResultUrl(stillSrc(j.stitch.id, 0));
    }
    if (j.refused) throw new Error(j.reply || "Cinema refused this prompt.");
    if (r.status === 402 && j.needs_confirm) {
      const msg = j.error || j.estimate?.note || "Confirm Cinema spend.";
      if (!window.confirm(msg)) throw new Error("Spend cancelled.");
      return cinemaAction(action, { ...extra, confirmSpend: true });
    }
    if (!r.ok) throw new Error(j.error || j.reply || "Cinema update failed");
    return j;
  }

  async function refreshCinemaQueue() {
    const q = await fetch(queueGetUrl("/api/generate/cinema", cinemaJobIdRef.current), {
      cache: "no-store",
    });
    if (!q.ok) return;
    const data = (await readJson(q)) as {
      queue?: CinemaQueue;
      job?: ModalJob;
      children?: ModalJob[];
      estimate?: CinemaEstimate;
    };
    if (data.queue) {
      let next = parseCinemaQueue(data.queue);
      if (Array.isArray(data.children)) {
        next = bindCinemaQueueToJobs(next, data.children, data.job?.id);
      }
      if (next.beats.length || !cinemaQueueRef.current.beats.length) {
        cinemaQueueRef.current = next;
        setCinemaQueue(next);
      }
    }
    if (data.estimate) setCinemaEstimate(data.estimate);
    if (data.job?.id) bindCinemaId(data.job.id);
  }

  function waitForCinemaChild(jobId: string): Promise<ModalJob> {
    const existing = cinemaWaiters.current.get(jobId);
    if (existing) return existing;
    const pending = new Promise<ModalJob>((resolve, reject) => {
      if (poll.current) clearInterval(poll.current);
      cinemaPollJobIdRef.current = jobId;
      let tickBusy = false;
      const tick = async () => {
        if (tickBusy) return;
        tickBusy = true;
        try {
          const s = await fetch(`/api/generate/jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" });
          if (s.status === 401 || s.status === 403) {
            if (poll.current) clearInterval(poll.current);
            reject(new Error("Not authorized — log in at /hq first, then come back."));
            return;
          }
          let sj: { job?: ModalJob; error?: string };
          try {
            sj = (await readJson(s)) as typeof sj;
          } catch {
            setStage(`fal running… beat ${jobId}`);
            setCinemaNotice(`fal running… beat ${jobId}`);
            return;
          }
          const job = sj.job;
          if (!job) {
            setStage(sj.error || `fal running… beat ${jobId}`);
            return;
          }
          setModalJobs((list) => [job, ...list.filter((x) => x.id !== job.id)]);
          if (job.status === "done") {
            if (poll.current) clearInterval(poll.current);
            setResultIsVideo(true);
            setResultUrl(job.output_urls?.length ? stillSrc(job.id, 0) : null);
            resolve(job);
          } else if (job.status === "failed") {
            if (poll.current) clearInterval(poll.current);
            reject(new Error(job.error || "generation failed"));
          } else {
            setActiveJobId(job.id);
            setStage(
              job.status === "queued" ? `queued on fal… beat ${jobId}` : `fal running… beat ${jobId}`,
            );
            setCinemaNotice(`fal running… beat ${jobId}`);
            void refreshCinemaQueue();
          }
        } finally {
          tickBusy = false;
        }
      };
      void tick();
      poll.current = setInterval(() => {
        void tick();
      }, 4000);
    }).finally(() => {
      cinemaWaiters.current.delete(jobId);
      if (cinemaPollJobIdRef.current === jobId) cinemaPollJobIdRef.current = null;
    });
    cinemaWaiters.current.set(jobId, pending);
    return pending;
  }

  async function generateCinemaClip(id: string, opts?: { retry?: boolean }) {
    setError(null);
    setStage("cinema beat → fal…");
    const j = await cinemaAction("generate", {
      beatId: id,
      dryRun,
      retry: opts?.retry === true,
    });
    if (j.dryRun) {
      const note = j.note || j.estimate?.note || "Dry run — no fal spend. Untick Dry run and hit Go.";
      setStage(null);
      setCinemaNotice(note);
      setMessages((m) => [...m, { id: mid(), role: "assistant", content: note }]);
      return;
    }
    const spawnErr = cinemaGenerateClientError(j);
    if (spawnErr) throw new Error(spawnErr);
    setActiveJobId(j.child!.id);
    setCinemaNotice(`fal running… beat ${j.child!.id}`);
    setStage(`fal running… beat ${j.child!.id}`);
    try {
      await waitForCinemaChild(j.child!.id);
    } catch (err) {
      await refreshCinemaQueue();
      const held = cinemaQueueRef.current.beats.find((b) => b.job_id === j.child!.id);
      throw new Error(formatCinemaFalError(held?.error || (err instanceof Error ? err.message : String(err))));
    }
    await refreshCinemaQueue();
    if (cinemaQueueRef.current.auto_advance && nextGeneratableCinemaBeat(cinemaQueueRef.current)) {
      await generateCinemaRemaining();
    }
  }

  async function generateCinemaRemaining() {
    setError(null);
    setResultUrl(null);
    setCinemaNotice(null);
    const current = cinemaQueueRef.current;
    if (!current.beats.length) {
      throw new Error("Plan beats first — Cinema will not generate until you have a queue.");
    }
    if (inFlightCinemaBeats(current).length) {
      setCinemaNotice("Already running. Waiting for the in-flight beat.");
      await resumeCinemaInFlight();
      return;
    }
    const hold = failedHoldCinemaBeats(current)[0];
    if (hold) {
      const msg = formatCinemaFalError(hold.error);
      setError(msg);
      setCinemaNotice(msg);
      setSelectedCinemaBeatId(hold.id);
      return;
    }
    const nextBeat = nextGeneratableCinemaBeat(current);
    if (!nextBeat) {
      throw new Error("No remaining beat is ready to generate. Plan a new take or generate the previous beat first.");
    }
    setStage(dryRun ? "dry run…" : "Cinema → fal…");
    if (dryRun) {
      await generateCinemaClip(nextBeat.id);
      return;
    }
    let started = 0;
    for (;;) {
      let j: Awaited<ReturnType<typeof cinemaAction>>;
      try {
        j = await cinemaAction("run-remaining", { dryRun, confirmSpend: true });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (started && /No remaining beat|previous beat/i.test(msg)) {
          setStage(null);
          return;
        }
        throw err;
      }
      if (j.dryRun) {
        const note = j.note || j.estimate?.note || "Dry run — no fal spend.";
        setStage(null);
        setCinemaNotice(note);
        return;
      }
      const spawnErr = cinemaGenerateClientError(j);
      if (spawnErr) throw new Error(spawnErr);
      started += 1;
      setActiveJobId(j.child!.id);
      setCinemaNotice(`fal running… beat ${j.child!.id}`);
      setStage(`fal running… beat ${j.child!.id}`);
      try {
        await waitForCinemaChild(j.child!.id);
      } catch (err) {
        await refreshCinemaQueue();
        const held = cinemaQueueRef.current.beats.find((b) => b.job_id === j.child!.id);
        throw new Error(
          formatCinemaFalError(held?.error || (err instanceof Error ? err.message : String(err))),
        );
      }
      await refreshCinemaQueue();
      if (!nextGeneratableCinemaBeat(cinemaQueueRef.current)) break;
    }
    setStage(null);
    setCinemaNotice("Queue finished. Review below, or Run remaining.");
  }

  async function resumeCinemaInFlight() {
    await refreshCinemaQueue();
    const live = inFlightCinemaBeats(cinemaQueueRef.current).find((b) => b.job_id);
    const jobId = live?.job_id;
    if (!jobId) return;
    setActiveJobId(jobId);
    setSelectedCinemaBeatId(live.id);
    setCinemaNotice(`fal running… beat ${jobId}`);
    setStage(`fal running… beat ${jobId}`);
    try {
      await waitForCinemaChild(jobId);
      await refreshCinemaQueue();
      if (cinemaQueueRef.current.auto_advance && nextGeneratableCinemaBeat(cinemaQueueRef.current)) {
        await generateCinemaRemaining();
      }
    } catch (err) {
      await refreshCinemaQueue();
      const raw = err instanceof Error ? err.message : String(err);
      const held = cinemaQueueRef.current.beats.find((b) => b.job_id === jobId);
      const msg = formatCinemaFalError(held?.error || raw);
      setError(msg);
      setCinemaNotice(msg);
    } finally {
      if (!inFlightCinemaBeats(cinemaQueueRef.current).length) setStage(null);
    }
  }

  function patchBeatLocal(id: string, patch: Parameters<typeof applyLocalBeatPatch>[2]) {
    beatSaveGate.current.bump();
    const next = applyLocalBeatPatch(beatQueueRef.current, id, patch);
    commitBeatQueue(next, { syncCard: next.beats[0]?.id === id });
    scheduleBeatPatchPersist();
  }

  async function sendChat() {
    const text = chatInput.trim();
    if (!text || chatBusy) return;
    const userMsg: ChatMsg = { id: mid(), role: "user", content: text };
    const history = [...messages, userMsg];
    setMessages(history);
    setChatInput("");
    setChatError(null);
    setChatBusy(true);
    try {
      if (mode === "cinema") {
        const res = await fetch("/api/generate/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            history: messages.map((m) => ({ role: m.role, content: m.content })),
            inference: cinemaQueueRef.current.script,
            description: cinemaQueueRef.current.image_urls.join("\n"),
            mode: "cinema",
          }),
        });
        const data = (await readJson(res)) as {
          reply?: string;
          inference?: string;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || "Chat failed.");
        if (data.reply) {
          setMessages((m) => [...m, { id: mid(), role: "assistant", content: data.reply as string }]);
        }
        if (typeof data.inference === "string" && data.inference.trim()) {
          commitCinemaLocal({ ...cinemaQueueRef.current, script: data.inference });
        }
      } else if (mode === "motion2") {
        if (isRunActive(backgroundRunRef.current?.status) || inFlightLongformBeats(longformQueueRef.current).length) throw new Error("Pause the active run before drafting new scenes.");
        if (!isAllowedMotionStillUrl(longformQueueRef.current.source_image_url)) throw new Error("Choose a starting image before drafting scenes.");
        const revision = longformEditRevision.current;
        const snapshot = longformQueueRef.current;
        const res = await fetch("/api/generate/chat", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scenePlan: true, message: text,
            history: messages.map(m => ({ role: m.role, content: m.content })),
            inference: snapshot.script, mode: "motion2", provider: snapshot.provider, videoModel:snapshot.video_model, beatSeconds:snapshot.beat_seconds, targetSeconds: longformPlanTarget(snapshot) }),
        });
        const data = await readJson(res) as { scenePlan?: unknown; error?: string; refused?: boolean; reply?: string; targetSeconds?: number };
        if (!res.ok || data.refused) throw new Error(data.error || data.reply || "Planning failed.");
        if (revision !== longformEditRevision.current || JSON.stringify(snapshot) !== JSON.stringify(longformQueueRef.current)) throw new Error("The project changed while planning. Send your request again using the current settings.");
        const plan = parseScenePlan(data.scenePlan, Number(data.targetSeconds) || longformPlanTarget(snapshot));
        setMessages(m => [...m, { id: mid(), role: "assistant", content: `Drafted ${plan.scenes.length} timed scenes. Saving them to Review clips; no video generation has started.` }]);
        await applyPlannedScenes(plan, snapshot.beats[0]?.audio ?? false);
      } else if (mode === "modal" || mode === "motion") {
        const res = await fetch("/api/generate/jobs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            mode === "motion"
              ? { kind: "motion", message: text, currentCard: motionCard }
              : { message: text, currentCard: card },
          ),
        });
        if (res.status === 401 || res.status === 403) {
          throw new Error("Not authorized — log in at /hq first, then come back.");
        }
        const data = (await readJson(res)) as {
          reply?: string;
          card?: GenerateJobCard | GenerateMotionCard;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || "Chat failed.");
        if (data.reply) {
          setMessages((m) => [...m, { id: mid(), role: "assistant", content: data.reply as string }]);
        }
        if (data.card && mode === "motion") {
          commitMotion(data.card as GenerateMotionCard);
        } else if (data.card) {
          commitCard(data.card as GenerateJobCard);
        }
      } else {
        const res = await fetch("/api/generate/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            history: messages.map((m) => ({ role: m.role, content: m.content })),
            inference,
            description,
            mode,
          }),
        });
        const data = (await readJson(res)) as {
          reply?: string;
          inference?: string;
          description?: string;
          error?: string;
          refused?: boolean;
        };
        if (!res.ok) throw new Error(data.error || "Chat failed.");
        if (data.reply) {
          setMessages((m) => [...m, { id: mid(), role: "assistant", content: data.reply as string }]);
        }
        if (typeof data.inference === "string" && data.inference.trim()) setInference(data.inference);
        if (typeof data.description === "string" && data.description.trim()) setDescription(data.description);
      }
    } catch (e) {
      setChatError(e instanceof Error ? e.message : String(e));
    } finally {
      setChatBusy(false);
      chatBox.current?.focus({ preventScroll: true });
    }
  }

  function waitForLongformChild(jobId: string): Promise<ModalJob> {
    const existing = longformWaiters.current.get(jobId);
    if (existing) return existing;
    const pending = new Promise<ModalJob>((resolve, reject) => {
      if (poll.current) clearInterval(poll.current);
      longformPollJobIdRef.current = jobId;
      let tickBusy = false;
      const tick = async () => {
        if (tickBusy) return;
        tickBusy = true;
        try {
          const s = await fetch(`/api/generate/jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" });
          if (s.status === 401 || s.status === 403) {
            if (poll.current) clearInterval(poll.current);
            reject(new Error("Not authorized — log in at /hq first, then come back."));
            return;
          }
          let sj: { job?: ModalJob; error?: string };
          try {
            sj = (await readJson(s)) as typeof sj;
          } catch {
            setStage(`Rendering… beat ${jobId}`);
            setMotion2Notice(`Rendering… beat ${jobId}`);
            return;
          }
          const job = sj.job;
          if (!job) {
            setStage(sj.error || `Rendering… beat ${jobId}`);
            return;
          }
          setModalJobs((list) => [job, ...list.filter((x) => x.id !== job.id)]);
          if (job.status === "done") {
            if (poll.current) clearInterval(poll.current);
            setResultIsVideo(isEngineVideoJob(job) || isStitchJob(job) || isVideoUrl(job.output_urls?.[0] ?? ""));
            setResultUrl(job.output_urls?.length ? stillSrc(job.id, 0) : null);
            resolve(job);
          } else if (job.status === "failed") {
            if (poll.current) clearInterval(poll.current);
            reject(new Error(job.error || "generation failed"));
          } else {
            setActiveJobId(job.id);
            setStage(
              job.status === "queued" ? `Queued… beat ${jobId}` : `Rendering… beat ${jobId}`,
            );
            setMotion2Notice(`Rendering… beat ${jobId}`);
            void refreshLongformQueue();
          }
        } finally {
          tickBusy = false;
        }
      };
      void tick();
      poll.current = setInterval(() => {
        void tick();
      }, 4000);
    }).finally(() => {
      longformWaiters.current.delete(jobId);
      if (longformPollJobIdRef.current === jobId) longformPollJobIdRef.current = null;
    });
    longformWaiters.current.set(jobId, pending);
    return pending;
  }

  async function resumeMotion2InFlight() {
    if (backgroundRunRef.current) return;
    await refreshLongformQueue();
    if (backgroundRunRef.current) return;
    const live = inFlightLongformBeats(longformQueueRef.current).find((b) => b.job_id);
    const jobId = live?.job_id;
    if (!jobId) return;
    setActiveJobId(jobId);
    setSelectedLongformBeatId(live.id);
    setMotion2Notice(`fal running… beat ${jobId}`);
    setStage(`fal running… beat ${jobId}`);
    try {
      await waitForLongformChild(jobId);
      await refreshLongformQueue();
      const done = longformQueueRef.current.beats.find((b) => b.job_id === jobId);
      if (done && (done.status === "ready" || done.status === "approved")) {
        setResultIsVideo(true);
        setResultUrl(stillSrc(jobId, 0));
        setMotion2Notice("Scene finished. Review it below. Nothing else starts unless you ask.");
      }
    } catch (err) {
      await refreshLongformQueue();
      const raw = err instanceof Error ? err.message : String(err);
      const held = longformQueueRef.current.beats.find((b) => b.job_id === jobId);
      const msg = formatLongformFalError(held?.error || raw);
      setError(msg);
      setMotion2Notice(msg);
      if (held) setSelectedLongformBeatId(held.id);
    } finally {
      if (!inFlightLongformBeats(longformQueueRef.current).length) setStage(null);
    }
  }

  async function pollModalJob(jobId: string) {
    poll.current = setInterval(async () => {
      const s = await fetch(`/api/generate/jobs/${jobId}`, { cache: "no-store" });
      if (s.status === 401 || s.status === 403) {
        if (poll.current) clearInterval(poll.current);
        setStage(null);
        setError("Not authorized — log in at /hq first, then come back.");
        return;
      }
      let sj: { job?: ModalJob; error?: string };
      try {
        sj = (await readJson(s)) as typeof sj;
      } catch (pe) {
        if (poll.current) clearInterval(poll.current);
        setStage(null);
        setError(pe instanceof Error ? pe.message : String(pe));
        return;
      }
      const job = sj.job;
      if (!job) {
        setStage(sj.error || "working…");
        return;
      }
      if (job.status === "done") {
        if (poll.current) clearInterval(poll.current);
        setStage(null);
        setResultIsVideo(isEngineVideoJob(job) || isStitchJob(job) || isVideoUrl(job.output_urls?.[0] ?? ""));
        setResultUrl(job.output_urls?.length ? stillSrc(job.id, 0) : null);
        setModalJobs((list) => [job, ...list.filter((x) => x.id !== job.id)]);
      } else if (job.status === "failed") {
        if (poll.current) clearInterval(poll.current);
        setStage(null);
        setError(job.error || "generation failed");
        setModalJobs((list) => [job, ...list.filter((x) => x.id !== job.id)]);
      } else {
        setStage(
          isLtx25Recipe(job.recipe || "") ? `${job.status === "queued" ? "queued on Spark" : "LTX-2.5 rendering on Spark"} · ${ltx25AddonLabel((job.card as { addons?: unknown } | undefined)?.addons)}…` :
          isFalJob(job) || mode === "motion" || mode === "motion2" || mode === "t2i" || mode === "t2v" || mode === "i2v"
            ? job.status === "queued"
              ? "queued on fal…"
              : "fal running…"
            : job.status === "queued"
              ? "queued on Modal…"
              : "Modal running…",
        );
      }
    }, 4000);
  }

  async function goModal() {
    setError(null);
    setResultUrl(null);
    setStage(dryRun ? "dry run…" : "submitting…");
    const r = await fetch("/api/generate/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ card, start: !dryRun, dryRun }),
    });
    if (r.status === 401 || r.status === 403) {
      throw new Error("Not authorized — log in at /hq first, then come back.");
    }
    const j = (await readJson(r)) as {
      job?: ModalJob;
      error?: string;
      dryRun?: boolean;
      modal_kwargs?: unknown;
    };
    if (!r.ok && !j.job) throw new Error(j.error || "submit failed");
    if (j.job) setModalJobs((list) => [j.job as ModalJob, ...list.filter((x) => x.id !== j.job!.id)]);
    if (dryRun || j.dryRun) {
      setStage(null);
      setMessages((m) => [
        ...m,
        {
          id: mid(),
          role: "assistant",
          content: `Dry run queued (${j.job?.id || "no id"}). Kwargs ready — untick Dry run and hit Go to spend the A100.`,
        },
      ]);
      return;
    }
    if (!j.job?.id) throw new Error(j.error || "submit failed");
    setActiveJobId(j.job.id);
    setStage("queued on Modal…");
    await pollModalJob(j.job.id);
  }

  async function generateBeatClip(id: string) {
    setError(null);
    setStage("beat → fal…");
    const seqAtStart = beatSaveGate.current.current();
    await flushBeatPatchPersist();
    const j = await beatAction("generate", { beatId: id }, { authoritative: true });
    if (j.child?.id) {
      setActiveJobId(j.child.id);
      await pollModalJob(j.child.id);
      const q = await fetch("/api/generate/beats", { cache: "no-store" });
      if (q.ok) {
        const data = (await readJson(q)) as { queue?: BeatQueue; job?: ModalJob };
        if (data.queue && beatSaveGate.current.current() === seqAtStart) {
          applyAuthoritativeQueue(data.queue);
        }
        if (data.job?.id) {
          beatQueueJobIdRef.current = data.job.id;
          setBeatQueueJobId(data.job.id);
        }
      }
    }
  }

  async function goMotion() {
    setError(null);
    setResultUrl(null);
    if (!motionCardRef.current.prompt.trim()) {
      setError("Add an action before generating.");
      return;
    }
    const q = writeMotionCardToBeat1(beatQueueRef.current, motionCardRef.current);
    if (q !== beatQueueRef.current) {
      beatSaveGate.current.bump();
      commitBeatQueue(q, { syncCard: false });
    }
    const beat1 = q.beats[0];
    if (!beat1) throw new Error("Beat 1 is missing");
    setSelectedBeatId(beat1.id);

    if (dryRun) {
      setStage("dry run…");
      const card = motionCardFromBeat1(q);
      const r = await fetch("/api/generate/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "motion", card, start: false, dryRun: true }),
      });
      if (r.status === 401 || r.status === 403) {
        throw new Error("Not authorized — log in at /hq first, then come back.");
      }
      const j = (await readJson(r)) as {
        job?: ModalJob;
        error?: string;
        dryRun?: boolean;
      };
      if (!r.ok && !j.job) throw new Error(j.error || "submit failed");
      if (j.job) setModalJobs((list) => [j.job as ModalJob, ...list.filter((x) => x.id !== j.job!.id)]);
      setStage(null);
      setMessages((m) => [
        ...m,
        {
          id: mid(),
          role: "assistant",
          content: `Dry run queued (${j.job?.id || "no id"}). fal kwargs ready — untick Dry run and hit Go to generate Beat 1.`,
        },
      ]);
      return;
    }

    await generateBeatClip(beat1.id);
  }

  async function submitLtx(source = "") {
    const built = ltx25SubmitCard({ prompt: composeEnginePrompt(inference, description), aspect, seconds, resolution:ltxResolution,
      source_image_url: source, audio: ltxAudio, slow_mo: i2vSlowMo, addons: ltxAddons, seed: ltxSeed,
      smooth_motion: ltxSmoothMotion,
      ...(ltxAddonUsesLora(ltxAddons) ? { lora_strength: ltxLoraStrength } : {}),
      ...(source ? { image_strength: ltxImageStrength } : {}),
    });
    if (!built.card) throw new Error(built.error || "Invalid LTX settings");
    setError(null); setResultUrl(null); setStage(dryRun ? "checking settings…" : "queueing on Spark…");
    const card = built.card;
    const fingerprint = JSON.stringify(card);
    if (ltxRequest.current?.fingerprint !== fingerprint) ltxRequest.current = { fingerprint, id: crypto.randomUUID() };
    const r = await fetch("/api/generate/ltx25", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: source ? "i2v" : "t2v", card, requestId: ltxRequest.current.id, start: !dryRun, dryRun }) });
    const j = await readJson(r) as { job?: ModalJob; error?: string; dryRun?: boolean };
    if (!r.ok) throw new Error(j.error || "LTX submission failed");
    if (j.dryRun) { setStage(null); setMessages(m => [...m, { id: mid(), role: "assistant", content: "LTX settings validated. No render started." }]); return; }
    if (!j.job) throw new Error("LTX returned no job receipt");
    ltxRequest.current = null;
    setModalJobs(list => [j.job!, ...list.filter(x => x.id !== j.job!.id)]);
    setActiveJobId(j.job.id); setStage("queued on Spark…");
    await pollModalJob(j.job.id);
  }

  async function goEngine() {
    if (mode === "t2v" && ltxSelected) return submitLtx();
    if (mode === "v2v") {
      throw new Error(
        "Video → Video is not wired on fal. Use Motion or Image → Video with a still.",
      );
    }
    setError(null);
    setResultUrl(null);
    setStage(dryRun ? "dry run…" : "submitting…");
    const prompt = composeEnginePrompt(inference, description);
    if (mode === "i2v") {
      let source = i2vSourceUrl.trim();
      if (imageFile) {
        setStage("uploading…");
        const fd = new FormData();
        fd.append("file", imageFile);
        const up = await fetch("/api/generate/upload", { method: "POST", body: fd });
        if (up.status === 401 || up.status === 403) {
          throw new Error("Not authorized — log in at /hq first, then come back.");
        }
        const uj = (await readJson(up)) as { url?: string; error?: string };
        if (!up.ok || !uj.url) throw new Error(uj.error || "upload failed");
        source = uj.url;
        setI2vSourceUrl(source);
      }
      if (!source) throw new Error("Pick an image first, or Use as source from a still.");
      if (ltxSelected) return submitLtx(source);
      setStage(dryRun ? "dry run…" : "submitting…");
      const r = await fetch("/api/generate/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "i2v",
          card: {
            prompt,
            source_image_url: source,
            aspect,
            seconds,
            slow_mo: i2vSlowMo,
          },
          start: !dryRun,
          dryRun,
        }),
      });
      if (r.status === 401 || r.status === 403) {
        throw new Error("Not authorized — log in at /hq first, then come back.");
      }
      const j = (await readJson(r)) as { job?: ModalJob; error?: string; dryRun?: boolean };
      if (!r.ok && !j.job) throw new Error(j.error || "submit failed");
      if (j.job) setModalJobs((list) => [j.job as ModalJob, ...list.filter((x) => x.id !== j.job!.id)]);
      if (dryRun || j.dryRun) {
        setStage(null);
        setMessages((m) => [
          ...m,
          {
            id: mid(),
            role: "assistant",
            content: `Dry run queued (${j.job?.id || "no id"}). fal Wan I2V kwargs ready — untick Dry run and hit Go.`,
          },
        ]);
        return;
      }
      if (!j.job?.id) throw new Error(j.error || "submit failed");
      setActiveJobId(j.job.id);
      setStage("queued on fal…");
      await pollModalJob(j.job.id);
      return;
    }

    const r = await fetch("/api/generate/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: mode === "t2v" ? "t2v" : "t2i",
        prompt,
        aspect,
        seconds,
        card: mode === "t2v" ? { slow_mo: i2vSlowMo } : undefined,
        start: !dryRun,
        dryRun,
      }),
    });
    if (r.status === 401 || r.status === 403) {
      throw new Error("Not authorized — log in at /hq first, then come back.");
    }
    const j = (await readJson(r)) as { job?: ModalJob; error?: string; dryRun?: boolean };
    if (!r.ok && !j.job) throw new Error(j.error || "submit failed");
    if (j.job) setModalJobs((list) => [j.job as ModalJob, ...list.filter((x) => x.id !== j.job!.id)]);
    if (dryRun || j.dryRun) {
      setStage(null);
      setMessages((m) => [
        ...m,
        {
          id: mid(),
          role: "assistant",
          content: `Dry run queued (${j.job?.id || "no id"}). fal kwargs ready — untick Dry run and hit Go.`,
        },
      ]);
      return;
    }
    if (!j.job?.id) throw new Error(j.error || "submit failed");
    setActiveJobId(j.job.id);
    setStage("queued on fal…");
    await pollModalJob(j.job.id);
  }

  async function go() {
    setError(null);
    setResultUrl(null);
    try {
      if (mode === "motion") await goMotion();
      else if (mode === "motion2") await generateLongformRemaining();
      else if (mode === "cinema") await generateCinemaRemaining();
      else if (mode === "modal") await goModal();
      else await goEngine();
    } catch (e) {
      if (
        (mode !== "motion2" || !inFlightLongformBeats(longformQueueRef.current).length) &&
        (mode !== "cinema" || !inFlightCinemaBeats(cinemaQueueRef.current).length)
      ) {
        setStage(null);
      }
      const raw = e instanceof Error ? e.message : String(e);
      const msg =
        mode === "motion2"
          ? formatLongformFalError(raw)
          : mode === "cinema"
            ? formatCinemaFalError(raw)
            : raw;
      setError(msg);
      if (mode === "motion2") setMotion2Notice(msg);
      if (mode === "cinema") setCinemaNotice(msg);
    }
  }

  useEffect(() => {
    if (mode !== "motion2") return;
    void refreshLongformQueue();
    const timer = setInterval(() => { if (isRunActive(backgroundRunRef.current?.status)) void refreshLongformQueue(); }, 6000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, longformJobId]);

  const motion2InFlightKey = longformQueue.beats
    .filter((b) => b.status === "generating" && b.job_id)
    .map((b) => b.job_id)
    .join(",");
  const cinemaInFlightKey = cinemaQueue.beats
    .filter((b) => b.status === "generating" && b.job_id)
    .map((b) => b.job_id)
    .join(",");
  const motion2Stage = mode === "motion2" ? stage || longformRunningNotice(longformQueue) : stage;
  const cinemaStage = mode === "cinema" ? stage || cinemaRunningNotice(cinemaQueue) : stage;
  const busy =
    mode === "motion2"
      ? motion2PrimaryBusy(stage, longformQueue)
      : mode === "cinema"
        ? cinemaPrimaryBusy(stage, cinemaQueue)
        : stage !== null;

  useEffect(() => {
    if (!motion2InFlightKey || backgroundRunRef.current) return;
    void resumeMotion2InFlight();
    // resumeMotion2InFlight is stable enough: single-flight waiter per child id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion2InFlightKey]);

  useEffect(() => {
    if (!cinemaInFlightKey) return;
    void resumeCinemaInFlight();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cinemaInFlightKey]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      if (inFlightLongformBeats(longformQueueRef.current).length) void resumeMotion2InFlight();
      if (inFlightCinemaBeats(cinemaQueueRef.current).length) void resumeCinemaInFlight();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const needImage = mode === "i2v";
  const i2vReady =
    !!imageFile ||
    /^https:\/\//i.test(i2vSourceUrl.trim()) ||
    /^\/api\/generate\/jobs\/[^/]+\/image\?i=\d+$/.test(i2vSourceUrl.trim());
  const promptReady =
    mode === "modal"
      ? card.prompt.trim().length > 0
      : mode === "motion"
        ? motionCard.prompt.trim().length > 0 && isAllowedMotionStillUrl(motionCard.source_image_url)
        : mode === "motion2"
          ? isAllowedMotionStillUrl(longformQueue.source_image_url) &&
            Boolean(nextGeneratableLongformBeat(longformQueue))
        : mode === "cinema"
          ? cinemaQueue.image_urls.length > 0 && Boolean(nextGeneratableCinemaBeat(cinemaQueue))
        : composeEnginePrompt(inference, description).length > 0;
  const canGo =
    !busy &&
    !(mode === "motion2" && motion2GenerateLocked(longformQueue)) &&
    !(mode === "cinema" && cinemaGenerateLocked(cinemaQueue)) &&
    mode !== "v2v" &&
    promptReady &&
    (!needImage || i2vReady);
  const ltxControlsValid = !((mode === "t2v" || mode === "i2v") && ltxSelected) || (ltxProfiles.includes(ltxProfile(ltxResolution,seconds)) && composeEnginePrompt(inference,description).length<=8000);
  const nsfwState = nsfwChipState(card);

  const previousLongformId = longformQueue.previous_project_id;
  const savedLongformClips = longformQueue.beats.filter(b => b.job_id && ["ready", "approved"].includes(b.status));
  const savedCinemaClips = cinemaQueue.beats.filter(b => b.job_id && ["ready", "approved"].includes(b.status));
  const libraryAccess = { authed: modalAuthed, unlocked: libraryUnlocked, onUnlocked: () => { void reloadLibraryJobs(); }, onLocked: () => { setLibraryUnlocked(false); setModalJobs([]); } };
  function chooseMode(next: Mode) {
    if (next === "v2v") return;
    if (next !== mode) {
      setError(null);
      setStage(null);
      setResultUrl(null);
      setMotion2Notice(null);
      setCinemaNotice(null);
    }
    setMode(next);
    const url = new URL(window.location.href);
    url.searchParams.set("mode", next);
    window.history.replaceState(null, "", url);
  }

  const activeLtxJob = modalJobs.find((job) => job.id === activeJobId);
  const activeLtxSentence = mode !== "motion2" && activeLtxJob ? ltxSetupSentence(activeLtxJob) : null;

  return (
    <GenerateLibraryAccess.Provider value={libraryAccess}>
    <main className="gen-page">
      <header className="gen-top">
        <div>
          <p className="gen-micro">Jelly Studio · Tolley.io</p>
          <h1 className="gen-title">
            Generate <em>Directed by you.</em>
          </h1>
          <p className="gen-lede">
            Create stills, animate a starting image, or plan a longer video. Longer clips can render on the Spark with LTX-2.5. Motion 2 also offers Modal Wan 2.2 and fal Wan 3.0 with last-frame continuity. Cinema uses Seedance or Kling on fal. Saved scenes stay available for review and export.
          </p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
          <nav className="gen-nav">
            <a href="/animate">Studio</a>
            <a href="/persona">Persona</a>
            <a href="/hq">HQ</a>
          </nav>
          <span className="gen-status-pill">
            {mode === "modal"
              ? modalStatus?.configured
                ? "Modal · Qwen-Image-Edit-2511"
                : "Modal · set MODAL_TOKEN_ID"
              : mode === "motion"
                ? falStatus?.configured
                  ? "fal · Wan 3.0 I2V"
                  : "fal · set FAL_KEY"
                : mode === "motion2"
                  ? longformQueue.provider === "spark" ? (longformQueue.video_model === "ltx-2.5-distilled" ? ltxStatusLabel(longformQueue.ltx_addons) : "Spark · local Wan 2.2") : longformQueue.provider === "modal"
                    ? modalStatus?.configured ? "Modal · Wan 2.2 · H100" : "Modal video unavailable"
                    : falStatus?.configured
                    ? "fal · Wan 3.0 longform"
                    : "fal · set FAL_KEY"
                : mode === "cinema"
                  ? falStatus?.configured
                    ? "fal · Seedance / Kling cinema"
                    : "fal · set FAL_KEY"
                : mode === "t2i"
                  ? falStatus?.configured
                    ? "fal · FLUX.1 [dev]"
                    : "fal · set FAL_KEY"
                  : mode === "t2v"
                    ? ltxSelected ? ltxStatusLabel(ltxAddons) : falStatus?.configured
                      ? "fal · Wan T2V"
                      : "fal · set FAL_KEY"
                    : mode === "i2v"
                      ? ltxSelected ? ltxStatusLabel(ltxAddons) : falStatus?.configured
                        ? "fal · Wan I2V"
                        : "fal · set FAL_KEY"
                      : "V2V · not wired"}
          </span>
        </div>
      </header>

      {modalAuthed === null && <p role="status">Loading saved projects…</p>}
      {modalAuthed === false && <p className="gen-banner"><a href="/hq">Sign in to view your saved projects</a>, then return to this link.</p>}
      {modalAuthed && (savedLongformClips.length > 0 || savedCinemaClips.length > 0) && <nav className="gen-saved-project-tabs" aria-label="Saved video projects">
        {savedLongformClips.length > 0 && <button type="button" disabled={busy} aria-pressed={mode === "motion2"} onClick={() => chooseMode("motion2")}>Motion 2 · {savedLongformClips.length} saved clips</button>}
        {savedCinemaClips.length > 0 && <button type="button" disabled={busy} aria-pressed={mode === "cinema"} onClick={() => chooseMode("cinema")}>Cinema · {savedCinemaClips.length} saved clips</button>}
      </nav>}
      {modalAuthed && mode === "motion2" && <SavedProjectClips key={`longform-${longformJobId}`} clips={savedLongformClips} title="Motion 2" busy={busy || !longformLoaded || isRunActive(backgroundRun?.status)} onApprove={id => { longformAction("approve", { beatId: id }).catch(err => setError(String(err))); }} />}
      {modalAuthed && mode === "cinema" && <SavedProjectClips key={`cinema-${cinemaJobId}`} clips={savedCinemaClips} title="Cinema" busy={busy} onApprove={id => { cinemaAction("approve", { beatId: id }).catch(err => setError(String(err))); }} />}
      {previousLongformId && <p className="gen-banner">Your previously rendered project is preserved. <a href={`/generate?mode=motion2&queue=${encodeURIComponent(previousLongformId)}`}>Open previous saved clips</a></p>}
      <div id="generate-editor" className="gen-studio">
        <div className="gen-mode-picker" role="group" aria-label="Generator">
          {MODE_PICKER.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`gen-tab ${mode === m.id ? "gen-tab-on" : ""}`}
              aria-pressed={mode === m.id}
              onClick={() => chooseMode(m.id)}
              disabled={busy}
            >
              {m.label}
            </button>
          ))}
        </div>
        <ControlNote>Pick a working generator. The highlighted one is the one you are editing.</ControlNote>
        <details className="gen-chat-drawer">
          <summary>Director chat</summary>
          <ControlNote>Opens a chat that can fill the prompt. It does not start a render.</ControlNote>
        <section className="gen-panel gen-chat" aria-label="Director chat">
          <div className="gen-panel-head">
            <p className="gen-label">Chat · director</p>
            <p className="gen-hint">
              {mode === "modal"
                ? "Chat fills the Modal job card (JSON kwargs). Edit the card, then Confirm/Go."
                : mode === "motion"
                  ? "Chat fills the motion card. Source still + motion prompt → 5s Wan I2V. Optional last-frame still = FLF2V."
                  : mode === "motion2"
                    ? "Chat writes one prompt per scene. Spark LTX-2.5, Modal Wan 2.2, or fal Wan 3.0 can render it. Nothing starts until you press Generate this scene or Render the filled-in scenes."
                  : mode === "cinema"
                    ? "Chat writes cinema beats (one VO / shot line per beat). Seedance 2.0 refs + native audio. Kling is the face-filter fallback."
                  : mode === "v2v"
                    ? "Video → Video is not wired. Use Motion or Image → Video."
                    : "Chat writes Inference + Description. Generate hits fal (FLUX / Wan), HQ-gated."}
            </p>
          </div>
          <div className="gen-chat-log">
            {messages.length === 0 && !chatBusy && (
              <div className="gen-empty">
                <strong>Talk to Generate</strong>
                Ask for a still, a wardrobe change, or an identity-locked clip. Modal stills and Motion fill a job card — you hit Go.
              </div>
            )}
            {messages.map((m) => (
              <div
                key={m.id}
                className={`gen-bubble ${m.role === "user" ? "gen-bubble-user" : "gen-bubble-assistant"}`}
              >
                {m.content}
              </div>
            ))}
            {chatBusy && (
              <div className="gen-typing" aria-label="Director is thinking">
                <span /><span /><span />
              </div>
            )}
            {chatError && <p className="gen-err">{chatError}</p>}
            <div ref={chatEnd} />
          </div>
          <div className="gen-chat-compose">
            <textarea
              ref={chatBox}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendChat();
                }
              }}
              rows={2}
              placeholder="Direct the still or clip… (Enter to send)"
            />
            <button className="gen-send" type="button" onClick={sendChat} disabled={chatBusy || !chatInput.trim()}>
              Send
            </button>
            <ControlNote>Sends this note to the director. Enter sends it too. Shift+Enter adds a line.</ControlNote>
          </div>
        </section>
        </details>

        <section className="gen-panel gen-right" aria-label="Inference, description, and engines">
          {mode !== "modal" && mode !== "v2v" && modalAuthed === false && (
            <p className="gen-banner gen-banner-warn">
              Generate jobs are Jared/admin gated. Log in at /hq (or shop dashboard), then come back.
            </p>
          )}
          {mode === "modal" && modalStatus && !modalStatus.configured && modalAuthed && (
            <p className="gen-banner gen-banner-warn">
              Modal tokens are not set. Add MODAL_TOKEN_ID + MODAL_TOKEN_SECRET (see docs/generate-modal.md). Dry run still works.
            </p>
          )}
          {(mode === "motion" || mode === "motion2" || mode === "cinema" || mode === "t2i" || mode === "t2v" || mode === "i2v") &&
            falStatus &&
            !falStatus.configured &&
            modalAuthed && (
            <p className="gen-banner gen-banner-warn">
              FAL_KEY is not set. Add it on Vercel (see docs/generate-engines.md). Dry run still works.
            </p>
          )}
          {mode === "v2v" && (
            <p className="gen-banner gen-banner-warn">
              Video → Video is not wired on fal. There is no Wan V2V / Animate path in this repo. Use <b>Motion</b> or <b>Image → Video</b> with a still.
            </p>
          )}
          {(mode === "t2i" || mode === "t2v" || mode === "i2v" || mode === "v2v") &&
            qwenStatus &&
            !qwenStatus.configured && (
            <p className="gen-banner gen-banner-warn">
              Chat needs Spark vLLM. Set QWEN_VLLM_BASE_URL + QWEN_VLLM_MODEL (see docs/generate-qwen-vllm.md). You can still edit the boxes and Generate if HQ is signed in.
            </p>
          )}

          {mode === "modal" ? (
            <>
              <p className="gen-hint">
                Headless Modal kwargs — edit anything. Recipe: Qwen-Image-Edit-2511 BF16, three identity refs. Confirm/Go
                {dryRun ? " dry-runs the card." : " spends an A100."}
              </p>
              <div className="gen-field gen-field-wide">
                Identity refs (HTTPS — front / left / right)
                <div className="gen-refs">
                  {[0, 1, 2].map((i) => (
                    <input
                      key={i}
                      value={card.identity_ref_urls[i] || ""}
                      disabled={busy}
                      placeholder={i === 0 ? "front.jpg URL" : i === 1 ? "profile-left.jpg URL" : "profile-right.jpg URL"}
                      onChange={(e) => {
                        const next = [...card.identity_ref_urls];
                        next[i] = e.target.value;
                        patchCard({ identity_ref_urls: next });
                      }}
                    />
                  ))}
                </div>
                <ControlNote>The face references this still should follow. Front, left, then right.</ControlNote>
              </div>
              <div className="gen-field gen-field-wide">
                Extra image URLs (HTTPS, 1–3) — optional body/wardrobe keep-still
                <p className="gen-hint gen-nsfw-hint">
                  First extra URL can be a lingerie/nude body keep-still. Clothed grey-shirt identity refs alone will keep covering.
                </p>
                <div className="gen-refs">
                  {[0, 1, 2].map((i) => (
                    <input
                      key={`extra-${i}`}
                      value={(card.extra_image_urls ?? [])[i] || ""}
                      disabled={busy}
                      placeholder={
                        i === 0
                          ? "https://…/body-or-wardrobe.jpg"
                          : i === 1
                            ? "extra ref 2 URL"
                            : "extra ref 3 URL"
                      }
                      onChange={(e) => {
                        const next = [...(card.extra_image_urls ?? [])];
                        next[i] = e.target.value;
                        patchCard({ extra_image_urls: next });
                      }}
                    />
                  ))}
                </div>
                <ControlNote>Optional extra pictures, such as a wardrobe the identity photos do not show.</ControlNote>
              </div>
              <label className="gen-field">
                Preset
                <select
                  value={card.preset || ""}
                  disabled={busy}
                  onChange={(e) => {
                    const id = e.target.value;
                    setCard((c) => {
                      const next = id ? applyPreset(c, id) : { ...c, preset: id };
                      setJsonDraft(formatJobCardJson(next));
                      setJsonError(null);
                      return next;
                    });
                  }}
                >
                  {GENERATE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <ControlNote>A saved starting recipe. Picking one fills the prompt and settings below.</ControlNote>
              </label>
              <div>
                <p className="gen-label gen-label-live">Prompt</p>
                <textarea
                  className="gen-box gen-box-inference"
                  value={card.prompt}
                  onChange={(e) => patchCard({ prompt: e.target.value })}
                  disabled={busy}
                  placeholder="Identity lock + wardrobe + camera…"
                />
                <ControlNote>The still prompt. Location, hair, and camera chips below rewrite parts of this text.</ControlNote>
              </div>
              <div className="gen-prompt-chips">
                <PromptChipRow
                  label="Location"
                  ariaLabel="Location"
                  chips={LOCATION_CHIPS}
                  activeId={promptChipId(card.prompt, "location")}
                  disabled={busy}
                  onPick={(id) => commitCard(applyLocation(card, id))}
                />
                <PromptChipRow
                  label="Hair"
                  ariaLabel="Hair"
                  chips={HAIR_CHIPS}
                  activeId={promptChipId(card.prompt, "hair")}
                  disabled={busy}
                  onPick={(id) => commitCard(applyHair(card, id))}
                />
                <PromptChipRow
                  label="Camera"
                  ariaLabel="Camera"
                  chips={CAMERA_CHIPS}
                  activeId={promptChipId(card.prompt, "camera")}
                  disabled={busy}
                  onPick={(id) => commitCard(applyCamera(card, id))}
                />
                <p className="gen-hint gen-nsfw-hint">
                  Chips rewrite Location / Hair / Camera in the prompt. Identity refs still win on face; Extra #1 still needed for wardrobe.
                </p>
              </div>
              <div>
                <div className="gen-neg-head">
                  <p className="gen-label">Negative prompt</p>
                  <div className="gen-nsfw-chips" role="group" aria-label="NSFW wardrobe and negative">
                    <button
                      type="button"
                      className={`gen-nsfw-chip${nsfwState === "blocked" ? " gen-nsfw-chip-on" : ""}`}
                      disabled={busy}
                      aria-pressed={nsfwState === "blocked"}
                      onClick={() => commitCard(applyBlockNsfw(card))}
                    >
                      Block NSFW
                    </button>
                    <button
                      type="button"
                      className={`gen-nsfw-chip${nsfwState === "allowed" ? " gen-nsfw-chip-on" : ""}`}
                      disabled={busy}
                      aria-pressed={nsfwState === "allowed"}
                      onClick={() => commitCard(applyAllowNsfw(card))}
                    >
                      Allow NSFW
                    </button>
                  </div>
                </div>
                <p className="gen-hint gen-nsfw-hint">
                  Allow rewrites prompt wardrobe (not only the negative). Grey-shirt identity refs lock clothes unless this override is on, or you add a lingerie/nude body keep-still as an extra image URL.
                </p>
                <textarea
                  className="gen-box gen-box-description"
                  value={card.negative_prompt}
                  onChange={(e) => patchCard({ negative_prompt: e.target.value })}
                  disabled={busy}
                />
                <ControlNote>What the still should avoid. Allow NSFW removes adult blocks. Block NSFW puts them back. Child and minor terms stay.</ControlNote>
              </div>
              <div className="gen-card-grid">
                <label className="gen-seed-field">
                  Seed
                  <div className="gen-seed-row">
                    <input
                      type="number"
                      value={card.seed}
                      disabled={busy}
                      onChange={(e) => patchCard({ seed: Number(e.target.value) || 0 })}
                    />
                    <button
                      type="button"
                      className="gen-seed-random"
                      disabled={busy}
                      onClick={() => patchCard({ seed: randomSeed() })}
                    >
                      Random seed
                    </button>
                  </div>
                  <ControlNote>Repeats the same still. Random seed picks a new number.</ControlNote>
                </label>
                <label>
                  Steps
                  <input
                    type="number"
                    value={card.num_inference_steps}
                    disabled={busy}
                    onChange={(e) => patchCard({ num_inference_steps: Number(e.target.value) || 40 })}
                  />
                  <ControlNote>How many denoising steps. More steps are slower and usually sharper.</ControlNote>
                </label>
                <label>
                  Width
                  <input
                    type="number"
                    value={card.width}
                    disabled={busy}
                    onChange={(e) => patchCard({ width: Number(e.target.value) || 928 })}
                  />
                  <ControlNote>Still width in pixels.</ControlNote>
                </label>
                <label>
                  Height
                  <input
                    type="number"
                    value={card.height}
                    disabled={busy}
                    onChange={(e) => patchCard({ height: Number(e.target.value) || 1664 })}
                  />
                  <ControlNote>Still height in pixels.</ControlNote>
                </label>
                <label>
                  CFG (true_cfg_scale)
                  <span className="gen-field-hint">How hard the prompt is followed. Higher is stricter and can look harsher.</span>
                  <input
                    type="number"
                    step="0.1"
                    value={card.true_cfg_scale}
                    disabled={busy}
                    onChange={(e) => patchCard({ true_cfg_scale: Number(e.target.value) || 4 })}
                  />
                </label>
                <label>
                  guidance_scale
                  <span className="gen-field-hint">Leave this at 1. This recipe barely uses it.</span>
                  <input
                    type="number"
                    step="0.1"
                    value={card.guidance_scale}
                    disabled={busy}
                    onChange={(e) => patchCard({ guidance_scale: Number(e.target.value) || 1 })}
                  />
                </label>
                <label>
                  max_sequence_length
                  <input
                    type="number"
                    min={64}
                    max={2048}
                    value={card.max_sequence_length}
                    disabled={busy}
                    onChange={(e) => patchCard({ max_sequence_length: Number(e.target.value) || 512 })}
                  />
                  <ControlNote>How much of the prompt the model reads, in tokens.</ControlNote>
                </label>
                <label>
                  Images
                  <input
                    type="number"
                    min={1}
                    max={4}
                    value={card.num_images}
                    disabled={busy}
                    onChange={(e) => patchCard({ num_images: Number(e.target.value) || 1 })}
                  />
                  <ControlNote>How many stills to make from this card, up to 4.</ControlNote>
                </label>
              </div>
              <p className="gen-hint">
                No denoise/strength on this recipe — use steps + CFG + negative.
              </p>
              <details className="gen-advanced-json">
                <summary>Advanced JSON</summary>
                <label className="gen-field">
                  sigmas (optional, comma-separated floats)
                  <textarea
                    className="gen-box gen-box-sigmas"
                    value={sigmasDraft}
                    disabled={busy}
                    spellCheck={false}
                    placeholder="omit when empty — e.g. 1.0, 0.8, 0.6"
                    onChange={(e) => {
                      const raw = e.target.value;
                      setSigmasDraft(raw);
                      try {
                        patchCard({ sigmas: parseSigmasText(raw) });
                      } catch {
                        /* keep typing until the list is valid numbers */
                      }
                    }}
                  />
                </label>
                <label className="gen-field">
                  attention_kwargs (optional JSON object)
                  <textarea
                    className="gen-box gen-box-sigmas"
                    value={attentionDraft}
                    disabled={busy}
                    spellCheck={false}
                    placeholder='omit when empty — e.g. {"scale": 1.0}'
                    onChange={(e) => {
                      const raw = e.target.value;
                      setAttentionDraft(raw);
                      const trimmed = raw.trim();
                      if (!trimmed) {
                        patchCard({ attention_kwargs: null });
                        return;
                      }
                      try {
                        const parsed = JSON.parse(trimmed) as unknown;
                        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                          const clean = sanitizePipeOverrides(parsed);
                          patchCard({
                            attention_kwargs: Object.keys(clean).length ? clean : null,
                          });
                        }
                      } catch {
                        /* keep typing until JSON is valid */
                      }
                    }}
                  />
                </label>
                <label className="gen-field">
                  pipe_overrides JSON
                  <span className="gen-field-hint">rare Diffusers pipe() kwargs — empty object if unused</span>
                  <textarea
                    className="gen-box gen-box-overrides"
                    value={overridesDraft}
                    disabled={busy}
                    spellCheck={false}
                    placeholder={'{\n  "guidance_rescale": 0\n}'}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setOverridesDraft(raw);
                      try {
                        patchCard({ pipe_overrides: parsePipeOverridesJson(raw) });
                        setOverridesError(null);
                      } catch (err) {
                        setOverridesError(err instanceof Error ? err.message : String(err));
                      }
                    }}
                  />
                </label>
                {overridesError && <p className="gen-err">{overridesError}</p>}
                <p className="gen-hint">
                  Full GenerateJobCard — paste or edit any field (seed, steps, width, height, true_cfg_scale,
                  guidance_scale, max_sequence_length, num_images, negative_prompt, identity_ref_urls,
                  extra_image_urls, sigmas, attention_kwargs, pipe_overrides / modal_kwargs, prompt), then Apply.
                  pipe_overrides is the free-form Diffusers escape hatch (no secrets, no Spark paths).
                  No denoise/strength on this recipe.
                </p>
                <textarea
                  className="gen-box gen-box-json"
                  value={jsonDraft}
                  disabled={busy}
                  spellCheck={false}
                  onChange={(e) => {
                    setJsonDraft(e.target.value);
                    setJsonError(null);
                  }}
                />
                {jsonError && <p className="gen-err">{jsonError}</p>}
                <button
                  type="button"
                  className="gen-json-apply"
                  disabled={busy}
                  onClick={applyJsonDraft}
                >
                  Apply JSON
                </button>
              </details>
              <div className="gen-row">
                <label className="gen-check">
                  <input type="checkbox" checked={dryRun} disabled={busy} onChange={(e) => setDryRun(e.target.checked)} />
                  Dry run (no GPU)
                </label>
                <button className="gen-go" type="button" onClick={go} disabled={!canGo || !ltxControlsValid} style={{ marginLeft: "auto" }}>
                  {busy ? "Working…" : dryRun ? "Dry run" : "Go"}
                </button>
              </div>
            </>
          ) : mode === "motion" ? (
            <>
              <p className="gen-hint">
                Identity-locked I2V on fal.ai{" "}
                {motionCard.end_image_url?.trim() ? "Wan FLF2V (first + last still)" : "Wan I2V (keyframe)"}. 5s @
                720p per clip. This form is <strong>Beat 1</strong>. Go generates Beat 1. Longer pieces =
                Beat 2+ on the filmstrip, then stitch. No LatentSync. No skeleton video.
              </p>
              <div
                className="gen-beat1-block"
                data-testid="motion-beat-1"
                onFocusCapture={() => {
                  const id = beatQueue.beats[0]?.id;
                  if (id) setSelectedBeatId(id);
                }}
              >
              <p className="gen-label gen-label-live">Beat 1</p>
              <label className="gen-field gen-field-wide">
                Source still (gallery still, HTTPS URL, or upload)
                <input
                  value={motionCard.source_image_url}
                  disabled={busy}
                  placeholder="Use as source on a Modal still, or paste https://…"
                  onChange={(e) => patchMotion({ source_image_url: e.target.value })}
                />
                <span className="gen-file">
                  Upload still:{" "}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy || uploadingStill !== null}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadGenerateStill(f, "source").catch((err) => setError(err instanceof Error ? err.message : String(err)));
                    }}
                  />
                  {uploadingStill === "source" && <span> uploading…</span>}
                </span>
                <ControlNote>The picture this clip starts from. Paste a link or upload a still.</ControlNote>
              </label>
              {motionCard.source_image_url &&
                (/^https:\/\//i.test(motionCard.source_image_url) ||
                  motionCard.source_image_url.startsWith("/api/generate/jobs/")) && (
                <div className="gen-still-preview">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={motionCard.source_image_url}
                    alt="Source still"
                    onError={(e) => {
                      (e.currentTarget.parentElement as HTMLElement | null)?.setAttribute("hidden", "");
                    }}
                    onLoad={(e) => {
                      (e.currentTarget.parentElement as HTMLElement | null)?.removeAttribute("hidden");
                    }}
                  />
                </div>
              )}
              <div>
                <p className="gen-label gen-label-live">Beat 1 prompt</p>
                <textarea
                  data-testid="beat-1-prompt"
                  name="beat-1-prompt"
                  className="gen-box gen-box-inference"
                  value={motionCard.prompt}
                  onChange={(e) => patchMotion({ prompt: e.target.value })}
                  disabled={busy}
                  placeholder="Same face. Soft smile, hair and fabric move…"
                />
                <ControlNote>How the person should move. The face stays tied to the source still.</ControlNote>
              </div>
              <div>
                <p className="gen-label">Negative prompt</p>
                <textarea
                  className="gen-box gen-box-description"
                  value={motionCard.negative_prompt}
                  onChange={(e) => patchMotion({ negative_prompt: e.target.value })}
                  disabled={busy}
                />
                <ControlNote>Motion to avoid, such as blur or extra limbs.</ControlNote>
              </div>
              <label className="gen-field gen-field-wide">
                Last-frame / pose still (optional — HTTPS image only)
                <input
                  value={motionCard.end_image_url || ""}
                  disabled={busy}
                  placeholder="Optional end pose still. Not a skeleton video."
                  onChange={(e) => patchMotion({ end_image_url: e.target.value })}
                />
                <span className="gen-file">
                  Upload pose still:{" "}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy || uploadingStill !== null}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadGenerateStill(f, "end").catch((err) => setError(err instanceof Error ? err.message : String(err)));
                    }}
                  />
                  {uploadingStill === "end" && <span> uploading…</span>}
                </span>
                <ControlNote>Optional picture the clip should land on. Empty means the clip only starts from the source still.</ControlNote>
              </label>
              <div className="gen-card-grid">
                <label>
                  Aspect
                  <select
                    value={motionCard.aspect}
                    disabled={busy}
                    onChange={(e) => patchMotion({ aspect: e.target.value as GenerateMotionCard["aspect"] })}
                  >
                    <option value="9:16">9:16 vertical</option>
                    <option value="16:9">16:9 wide</option>
                    <option value="1:1">1:1 square</option>
                    <option value="auto">auto from still</option>
                  </select>
                  <ControlNote>Vertical, wide, square, or match the still.</ControlNote>
                </label>
                <label className="gen-seed-field">
                  Seed
                  <div className="gen-seed-row">
                    <input
                      type="number"
                      value={motionCard.seed}
                      disabled={busy}
                      onChange={(e) => patchMotion({ seed: Number(e.target.value) || 0 })}
                    />
                    <button
                      type="button"
                      className="gen-seed-random"
                      disabled={busy}
                      onClick={() => patchMotion({ seed: randomSeed() })}
                    >
                      Random seed
                    </button>
                  </div>
                  <ControlNote>Repeats this clip. Random seed picks a new composition.</ControlNote>
                </label>
                <label>
                  Duration
                  <input type="text" value="5s (Wan cap)" disabled />
                  <ControlNote>Wan clips here are 5 seconds. Longer videos are built in Motion 2.</ControlNote>
                </label>
              </div>
              <SlowMoChip
                on={motionCard.slow_mo === true}
                disabled={busy}
                onToggle={() => patchMotion({ slow_mo: !motionCard.slow_mo })}
              />
              </div>
              <details className="gen-advanced-json">
                <summary>Advanced JSON</summary>
                <p className="gen-hint">
                  Full motion card — source_image_url, optional end_image_url (last-frame still), prompt, aspect, seed.
                </p>
                <textarea
                  className="gen-box gen-box-json"
                  value={motionJsonDraft}
                  disabled={busy}
                  spellCheck={false}
                  onChange={(e) => {
                    setMotionJsonDraft(e.target.value);
                    setMotionJsonError(null);
                  }}
                />
                {motionJsonError && <p className="gen-err">{motionJsonError}</p>}
                <button type="button" className="gen-json-apply" disabled={busy} onClick={applyMotionJsonDraft}>
                  Apply JSON
                </button>
              </details>
              <div className="gen-row">
                <label className="gen-check">
                  <input type="checkbox" checked={dryRun} disabled={busy} onChange={(e) => setDryRun(e.target.checked)} />
                  Dry run (no GPU)
                </label>
                <button className="gen-go" type="button" onClick={go} disabled={!canGo || !ltxControlsValid} style={{ marginLeft: "auto" }}>
                  {busy ? "Working…" : dryRun ? "Dry run" : "Go"}
                </button>
              </div>
              <BeatQueuePanel
                queue={beatQueue}
                busy={busy}
                selectedId={selectedBeatId}
                onSelect={setSelectedBeatId}
                addFromLabel={`Copy Beat ${
                  Math.max(0, beatQueue.beats.findIndex((b) => b.id === selectedBeatId)) + 1
                } as next`}
                onAddFromCard={() => {
                  const src =
                    beatQueue.beats.find((b) => b.id === selectedBeatId) ?? beatQueue.beats[0];
                  if (!src) return;
                  flushBeatPatchPersist()
                    .then(() =>
                      beatAction("add", { beat: copyBeatAsNewDraft(src) }, { authoritative: true }),
                    )
                    .catch((err) => setError(err instanceof Error ? err.message : String(err)));
                }}
                onAddEmpty={() => {
                  flushBeatPatchPersist()
                    .then(() => beatAction("add", { beat: emptyBeat() }, { authoritative: true }))
                    .catch((err) => setError(err instanceof Error ? err.message : String(err)));
                }}
                onRemove={(id) => {
                  flushBeatPatchPersist()
                    .then(() => beatAction("remove", { beatId: id }, { authoritative: true }))
                    .catch((err) => setError(err instanceof Error ? err.message : String(err)));
                }}
                onMove={(id, delta) => {
                  flushBeatPatchPersist()
                    .then(() => beatAction("move", { beatId: id, delta }, { authoritative: true }))
                    .catch((err) => setError(err instanceof Error ? err.message : String(err)));
                }}
                onPatch={(id, patch) => {
                  patchBeatLocal(id, patch);
                }}
                onGenerate={async (id) => {
                  try {
                    await generateBeatClip(id);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setStage(null);
                  }
                }}
                onApprove={(id) => {
                  flushBeatPatchPersist()
                    .then(() => beatAction("approve", { beatId: id }, { authoritative: true }))
                    .catch((err) => setError(err instanceof Error ? err.message : String(err)));
                }}
                onReject={(id) => {
                  flushBeatPatchPersist()
                    .then(() => beatAction("reject", { beatId: id }, { authoritative: true }))
                    .catch((err) => setError(err instanceof Error ? err.message : String(err)));
                }}
                onReset={(id) => {
                  flushBeatPatchPersist()
                    .then(() => beatAction("reset", { beatId: id }, { authoritative: true }))
                    .catch((err) => setError(err instanceof Error ? err.message : String(err)));
                }}
                onStitch={async () => {
                  setError(null);
                  setStage("stitching approved beats…");
                  try {
                    await flushBeatPatchPersist();
                    await beatAction("stitch", undefined, { authoritative: true });
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setStage(null);
                  }
                }}
              />
            </>
          ) : mode === "motion2" ? (
            <LongformPanel
              onDraftPlan={applyPlannedScenes}
              manualPlanPending={manualPlanPending}
              onReplace={async (next) => {
                const previous = longformQueueRef.current;
                const providerChanged = next.provider !== previous.provider || next.video_model !== previous.video_model;
                commitLongformLocal(next);
                {
                  setStage(providerChanged ? "Saving renderer…" : "Saving scene settings…");
                  try { await longformAction("save"); }
                  catch (error) { commitLongformLocal(previous); throw error; }
                  finally { setStage(null); }
                }
              }}
              queue={longformQueue}
              run={backgroundRun}
              workerOnline={backgroundWorkerOnline}
              onPause={() => { longformAction("pause-background").catch(err => setError(String(err))); }}
              estimate={longformEstimate}
              busy={busy || !longformLoaded || isRunActive(backgroundRun?.status)}
              selectedId={selectedLongformBeatId}
              dryRun={dryRun}
              ripple={longformRipple}
              uploadingStill={uploadingLongformStill}
              onSelect={setSelectedLongformBeatId}
              onSourceChange={(url) => commitLongformLocal({ ...longformQueueRef.current, source_image_url: url })}
              onUploadStill={(file) => {
                uploadLongformStill(file).catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
              onTargetSeconds={(seconds) => {
                const current = longformQueueRef.current;
                commitLongformLocal({ ...current, target_seconds: longformPlanTarget({ ...current, target_seconds: seconds }) });
              }}
              onBeatSeconds={(seconds) => {
                const current = { ...longformQueueRef.current, beat_seconds: seconds };
                commitLongformLocal({ ...current, target_seconds: longformPlanTarget(current) });
              }}
              onScript={(script) => { setManualPlanPending(true); commitLongformLocal({ ...longformQueueRef.current, script }); }}
              onEndStill={(url) => commitLongformLocal({ ...longformQueueRef.current, end_image_url: url })}
              onDryRun={setDryRun}
              onRipple={setLongformRipple}
              notice={motion2Notice}
              stage={motion2Stage}
              onLoadLady2={() => {
                setError(null);
                loadLady2Refs("motion2").catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
              onPlan={async () => {
                setError(null);
                setMotion2Notice(null);
                if (!isAllowedMotionStillUrl(longformQueueRef.current.source_image_url)) {
                  throw new Error("Choose a starting image before building the scene plan.");
                }
                setStage("Building review clips…");
                try {
                  const j = await longformAction("plan", {
                    sourceImageUrl: longformQueueRef.current.source_image_url,
                    script: longformQueueRef.current.script,
                    beatSeconds: longformQueueRef.current.beat_seconds,
                    endImageUrl: longformQueueRef.current.end_image_url,
                    aspect: longformQueueRef.current.aspect,
                  });
                  const n = j.queue?.beats.length || longformQueueRef.current.beats.length;
                  setManualPlanPending(false);
                  setSelectedLongformBeatId(j.queue?.beats[0]?.id || null);
                  setMotion2Notice(`${n} scenes saved in Review clips. Target updated to ${j.queue?.target_seconds || longformQueueRef.current.target_seconds}s. Review them before approving generation.`);
                  showReviewClips();
                } finally { setStage(null); }
              }}
              onPatch={patchLongformBeatLocal}
              onGenerate={(id) => {
                generateLongformClip(id)
                  .catch((err) => {
                    const msg = formatLongformFalError(err instanceof Error ? err.message : String(err));
                    setError(msg);
                    setMotion2Notice(msg);
                  })
                  .finally(() => {
                    if (!inFlightLongformBeats(longformQueueRef.current).length) setStage(null);
                  });
              }}
              onDismiss={(id) => {
                longformAction("reset", { beatId: id })
                  .then(() => {
                    setError(null);
                    setMotion2Notice(null);
                  })
                  .catch((err) => setError(err instanceof Error ? err.message : String(err)));
              }}
              onRetry={(id) => {
                generateLongformClip(id, { retry: true })
                  .catch((err) => {
                    const msg = formatLongformFalError(err instanceof Error ? err.message : String(err));
                    setError(msg);
                    setMotion2Notice(msg);
                  })
                  .finally(() => {
                    if (!inFlightLongformBeats(longformQueueRef.current).length) setStage(null);
                  });
              }}
              canGo={canGo}
              onGo={() => {
                void go();
              }}
              onRunRemaining={() => {
                void go();
              }}
              onApprove={(id) => {
                longformAction("approve", { beatId: id }).catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
              onReject={(id) => {
                longformAction("reject", { beatId: id }).catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
              onReset={(id) => {
                longformAction("reset", { beatId: id }).catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
              onStitch={() => {
                setError(null);
                setStage("stitching longform…");
                longformAction("export-background")
                  .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                  .finally(() => setStage(null));
              }}
            />
          ) : mode === "cinema" ? (
            <CinemaPanel
              queue={cinemaQueue}
              estimate={cinemaEstimate}
              busy={busy}
              selectedId={selectedCinemaBeatId}
              dryRun={dryRun}
              onSelect={setSelectedCinemaBeatId}
              onImageUrls={(urls) => commitCinemaLocal({ ...cinemaQueueRef.current, image_urls: urls })}
              onAudioUrl={(url) => commitCinemaLocal({ ...cinemaQueueRef.current, audio_url: url })}
              onPriorVideo={(url) => commitCinemaLocal({ ...cinemaQueueRef.current, prior_video_url: url })}
              onScript={(script) => commitCinemaLocal({ ...cinemaQueueRef.current, script })}
              onModel={(model) => commitCinemaLocal(withCinemaModel(cinemaQueueRef.current, model))}
              onGenerateAudio={(on) =>
                commitCinemaLocal({
                  ...cinemaQueueRef.current,
                  generate_audio: on,
                  beats: cinemaQueueRef.current.beats.map((b) => ({ ...b, generate_audio: on })),
                })
              }
              onPassPrevVideo={(on) => commitCinemaLocal({ ...cinemaQueueRef.current, pass_prev_video: on })}
              onAutoAdvance={(on) => commitCinemaLocal({ ...cinemaQueueRef.current, auto_advance: on })}
              onDryRun={setDryRun}
              notice={cinemaNotice}
              stage={cinemaStage}
              canGo={canGo}
              onPlan={() => {
                setError(null);
                setCinemaNotice(null);
                setStage("planning Cinema beats…");
                let shotlist: unknown;
                const raw = cinemaQueueRef.current.script.trim();
                if (raw.startsWith("{")) {
                  try {
                    shotlist = JSON.parse(raw);
                  } catch {
                    shotlist = undefined;
                  }
                }
                cinemaAction("plan", {
                  script: cinemaQueueRef.current.script,
                  shotlist,
                  imageUrls: cinemaQueueRef.current.image_urls,
                  audioUrl: cinemaQueueRef.current.audio_url,
                  priorVideoUrl: cinemaQueueRef.current.prior_video_url,
                  model: cinemaQueueRef.current.model,
                  generateAudio: cinemaQueueRef.current.generate_audio,
                  passPrevVideo: cinemaQueueRef.current.pass_prev_video,
                })
                  .then((j) => {
                    const n = j.queue?.beats.length || cinemaQueueRef.current.beats.length;
                    const msg = `Planned ${n} cinema beats. Review, then Go / Run remaining.`;
                    setCinemaNotice(msg);
                    setMessages((m) => [...m, { id: mid(), role: "assistant", content: msg }]);
                  })
                  .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                  .finally(() => setStage(null));
              }}
              onLoadLady2={() => {
                setError(null);
                loadLady2Refs("cinema").catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
              onLoadEstate={() => {
                const next = loadEstateProofTemplate({
                  imageUrls: cinemaQueueRef.current.image_urls,
                  audioUrl: cinemaQueueRef.current.audio_url,
                  priorVideoUrl: cinemaQueueRef.current.prior_video_url,
                });
                commitCinemaLocal(next);
                setCinemaNotice(
                  "Loaded proof-estate-01 (c01–c08). Paste Spark-gated estate-a / identity URLs, then Plan or Go.",
                );
                if (next.beats[0]) setSelectedCinemaBeatId(next.beats[0].id);
              }}
              onPatch={(id, patch) => commitCinemaLocal(applyLocalCinemaBeatPatch(cinemaQueueRef.current, id, patch))}
              onGenerate={(id) => {
                generateCinemaClip(id)
                  .catch((err) => {
                    const msg = formatCinemaFalError(err instanceof Error ? err.message : String(err));
                    setError(msg);
                    setCinemaNotice(msg);
                  })
                  .finally(() => {
                    if (!inFlightCinemaBeats(cinemaQueueRef.current).length) setStage(null);
                  });
              }}
              onGo={() => {
                void go();
              }}
              onRunRemaining={() => {
                void go();
              }}
              onDismiss={(id) => {
                cinemaAction("reset", { beatId: id })
                  .then(() => {
                    setError(null);
                    setCinemaNotice(null);
                  })
                  .catch((err) => setError(err instanceof Error ? err.message : String(err)));
              }}
              onRetry={(id) => {
                generateCinemaClip(id, { retry: true })
                  .catch((err) => {
                    const msg = formatCinemaFalError(err instanceof Error ? err.message : String(err));
                    setError(msg);
                    setCinemaNotice(msg);
                  })
                  .finally(() => {
                    if (!inFlightCinemaBeats(cinemaQueueRef.current).length) setStage(null);
                  });
              }}
              onApprove={(id) => {
                cinemaAction("approve", { beatId: id }).catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
              onReject={(id) => {
                cinemaAction("reject", { beatId: id }).catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
              onReset={(id) => {
                cinemaAction("reset", { beatId: id }).catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
              onStitch={() => {
                setError(null);
                setStage("stitching cinema…");
                cinemaAction("stitch")
                  .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                  .finally(() => setStage(null));
              }}
            />
          ) : (
            <>
              {mode === "i2v" && (
                <>
                <label className="gen-file">
                  Image to animate:{" "}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={busy}
                    onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
                  />
                  {(imageFile || i2vSourceUrl) && (
                    <span>
                      {" "}
                      {imageFile ? imageFile.name : "gallery still selected"}
                    </span>
                  )}
                </label>
                <ControlNote>The still this clip starts from. The motion follows this picture.</ControlNote>
                </>
              )}

              <div>
                <p className="gen-label gen-label-live">Prompt</p>
                <ControlNote>The words sent to the model. Chat can fill this, and you can edit it before generating.</ControlNote>
                <textarea
                  className="gen-box gen-box-inference"
                  value={inference}
                  onChange={(e) => setInference(e.target.value)}
                  disabled={busy}
                  placeholder={
                    mode === "t2i"
                      ? "photoreal identity still, locked face, cinematic 85mm…"
                      : mode === "t2v"
                        ? "she turns toward camera, hair in the wind, 4s…"
                        : mode === "i2v"
                          ? "Motion for your image: she waves and smiles…"
                          : "Optional: character/style — or upload an identity image"
                  }
                />
                {ltxSelected && (mode === "t2v" || mode === "i2v") && longformShortPromptWarning({ prompt: composeEnginePrompt(inference, description), hasImage: mode === "i2v", imageStrength: ltxImageStrength }) && (
                  <p className="gen-control-note gen-warn-note">{longformShortPromptWarning({ prompt: composeEnginePrompt(inference, description), hasImage: mode === "i2v", imageStrength: ltxImageStrength })}</p>
                )}
              </div>

              <p className="gen-hint">
                {mode === "t2i" && "Prompt → fal FLUX.1 [dev] still. Safety checker off. Identity-locked Lady2 stills stay on Modal stills."}
                {mode === "t2v" && !ltxSelected && "True text → video on fal Wan T2V. No Gemini keyframe. ≤5s, 9:16 default. Optional 0.5× remux after fal."}
                {mode === "i2v" && !ltxSelected && "Your image + a motion prompt → ≤5s fal Wan I2V clip. The image IS the first frame (same as Motion). Optional 0.5× remux."}
                {mode === "v2v" && "Not wired — no fal / Animate V2V path in this repo."}
              </p>

              {(mode === "i2v" || mode === "t2v") && <>
                <label>Video model <select value={ltxSelected ? "ltx" : "wan"} disabled={busy} onChange={e => { setLtxSelected(e.target.value === "ltx"); setSeconds(5); setI2vSlowMo(false); if (aspect !== "9:16" && aspect !== "16:9") setAspect("9:16"); }}>
                  <option value="wan">Wan · fal</option>
                  <option value="ltx" disabled={!ltxReady}>LTX-2.5 · Spark{!ltxReady ? " · unavailable" : ""}</option>
                </select></label>
                <ControlNote>Wan renders in the cloud. LTX-2.5 renders on your Spark and can use the local NSFW add-ons.</ControlNote>
                {ltxSelected && <><p className="gen-hint">Local portrait or landscape clips. Higher resolution and longer clips take more time and memory. Unavailable settings have not passed validation on this Spark.</p>
                  <fieldset disabled={busy}><legend>LTX resolution</legend><div className="gen-row" style={{flexWrap:"wrap"}}>
                    {LTX25_RESOLUTIONS.map(res=><button key={res} type="button" aria-pressed={ltxResolution===res} disabled={!ltxProfiles.some(p=>p.startsWith(res+":"))} onClick={()=>{setLtxResolution(res);setSeconds(5);}}>{ltxResolutionLabel(res)}</button>)}
                  </div></fieldset>
                  <ControlNote>Picture size. Greyed-out sizes have not passed a real render on this Spark.</ControlNote>
                  <fieldset disabled={busy}><legend>Clip length</legend><div className="gen-row" style={{flexWrap:"wrap"}}>
                    {LTX25_DURATION_OPTIONS.map(n=><button key={n} type="button" aria-pressed={seconds===n} disabled={!ltxProfiles.includes(ltxProfile(ltxResolution,n))} onClick={()=>setSeconds(n)}>{n} seconds</button>)}
                  </div></fieldset>
                  <ControlNote>How long the clip is. Longer clips need a size that has been tested for that length.</ControlNote>
                  <p className="gen-hint">{ltxResolution === "4k-upscaled" ? "Renders at 1080p, then resizes to 3840×2160 (portrait: 2160×3840). Upscaling does not create native 4K detail." : `${ltxResolutionLabel(ltxResolution)} · ${seconds} seconds · 24 fps.`} For multiple scenes, open Motion 2.</p>
                  {!ltxProfiles.some(p=>p.startsWith("4k:")) && <p className="gen-hint">Native 4K needs more free GPU memory than this shared setup currently provides. Use the 4K upscale option for a 4K file.</p>}
                  <details><summary>How much detail can I describe?</summary><p>Use 4–8 concrete sentences: character appearance and clothing, one main action, location, light, camera movement, and sound. Use a reference image to help preserve a person&apos;s appearance; consistency is not guaranteed across scenes.</p><p>{composeEnginePrompt(inference,description).length.toLocaleString()} / 8,000 characters. The model reads at most 1,024 tokens (word pieces); oversized prompts are rejected before GPU rendering, rather than silently shortened. Put the most important details first.</p></details>
                  <details className="gen-advanced">
                  <summary>Advanced</summary>
                  <ControlNote>LoRA strength, image lock, smooth motion, seed, and audio. Closed uses the defaults.</ControlNote>
                  <label>LTX add-ons <select aria-label="LTX add-ons" value={ltxAddons} disabled={busy} onChange={e => setLtxAddons(e.target.value as Ltx25AddonMode)}>
                    {LTX25_ADDON_OPTIONS.map((option) => <option key={option.value} value={option.value} disabled={option.value !== "off" && !ltxAddonReady}>{option.label}{option.value !== "off" && !ltxAddonReady ? " · needs worker update" : ""}</option>)}
                  </select></label>
                  <ControlNote>Which local encoder and NSFW LoRA this job uses. Stock is the normal model. A missing add-on file fails the job.</ControlNote>
                  {ltxAddonUsesLora(ltxAddons) && <LtxLoraStrengthControl value={ltxLoraStrength} disabled={busy} onChange={setLtxLoraStrength} />}
                  {mode === "i2v" && <LtxImageStrengthControl value={ltxImageStrength} disabled={busy} onChange={setLtxImageStrength} />}
                  <LtxSmoothMotionControl checked={ltxSmoothMotion} disabled={busy} onChange={setLtxSmoothMotion} />
                  <label className="gen-check"><input type="checkbox" checked={ltxAudio} disabled={busy} onChange={e => setLtxAudio(e.target.checked)} /> Generate audio</label>
                  <ControlNote>Asks LTX to create sound with the picture. Off keeps the clip silent.</ControlNote>
                  <label className="gen-seed-field">
                    Seed
                    <div className="gen-seed-row">
                      <input
                        type="number"
                        min={0}
                        max={2147483647}
                        step={1}
                        inputMode="numeric"
                        aria-label="LTX seed"
                        value={ltxSeed}
                        disabled={busy}
                        onChange={(e) => {
                          const next = ltx25SeedInput(e.target.value);
                          if (next !== null) setLtxSeed(next);
                        }}
                      />
                      <button
                        type="button"
                        className="gen-seed-random"
                        disabled={busy}
                        onClick={() => setLtxSeed(randomSeed())}
                      >
                        Random seed
                      </button>
                    </div>
                  </label>
                  <ControlNote>The number that repeats a composition. Random seed picks a new one. Default is 42.</ControlNote>
                  </details></>}
              </>}
              <details className="gen-advanced">
                <summary>Advanced</summary>
                <ControlNote>Extra prompt notes, and Wan slow motion when you are not on LTX. Closed keeps the current values.</ControlNote>
                <div>
                  <p className="gen-label">Extra notes</p>
                  <ControlNote>Extra notes for identity, outfit, camera, and limits. Generate reads this together with the prompt.</ControlNote>
                  <textarea
                    className="gen-box gen-box-description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    disabled={busy}
                    placeholder="Identity, outfit, camera, constraints…"
                  />
                </div>
                {(mode === "i2v" || mode === "t2v") && !ltxSelected && (
                  <SlowMoChip on={i2vSlowMo} disabled={busy} onToggle={() => setI2vSlowMo((v) => !v)} />
                )}
              </details>

              {mode === "v2v" ? (
                <p className="gen-hint">
                  Switch to <b>Image → Video</b> or <b>Motion</b>. Generate is disabled on this tab.
                </p>
              ) : (
                <div className="gen-row">
                  <label>Frame shape
                  <select className="gen-select" aria-label="Frame shape" value={aspect} onChange={(e) => setAspect(e.target.value)} disabled={busy}>
                    <option value="9:16">9:16 vertical</option>
                    <option value="16:9">16:9 wide</option>
                    <option value="1:1" disabled={ltxSelected && (mode === "t2v" || mode === "i2v")}>1:1 square</option>
                  </select>
                  </label>
                  <ControlNote>Vertical, wide, or square. LTX only does vertical or wide.</ControlNote>
                  {mode !== "t2i" && !((mode === "t2v" || mode === "i2v") && ltxSelected) && (
                    <label className="gen-ltx-strength" style={{ fontSize: 13, color: "var(--gen-muted)" }}>
                      Clip length
                      <input
                        type="range"
                        min={2}
                        max={5}
                        step={0.5}
                        aria-label="Clip length"
                        value={seconds}
                        disabled={busy}
                        onChange={(e) => setSeconds(+e.target.value)}
                      />
                      <output>{seconds}s</output>
                      <ControlNote>Wan clip length, from 2 to 5 seconds.</ControlNote>
                    </label>
                  )}
                  <div>
                    <label className="gen-check">
                      <input type="checkbox" checked={dryRun} disabled={busy} onChange={(e) => setDryRun(e.target.checked)} />
                      Dry run (no GPU)
                    </label>
                    <ControlNote>Checks the settings and does not start a render.</ControlNote>
                  </div>
                  <div>
                    <button className="gen-go" type="button" onClick={go} disabled={!canGo || !ltxControlsValid} style={{ marginLeft: "auto" }}>
                      {busy ? "Working…" : dryRun ? "Dry run" : "Generate"}
                    </button>
                    <ControlNote>Starts the render with the settings on this page.</ControlNote>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
        <section className="gen-results" aria-label="Results" key={mode}>
          {((mode === "motion2" ? motion2Stage : mode === "cinema" ? cinemaStage : stage)) && (
            <p className="gen-stage" data-testid={mode === "motion2" ? "motion2-fal-stage" : mode === "cinema" ? "cinema-fal-stage" : undefined}>
              ⏳ {mode === "motion2" ? motion2Stage : mode === "cinema" ? cinemaStage : stage}
              {activeJobId ? ` · ${activeJobId}` : ""}
            </p>
          )}
          {activeLtxSentence && <p className="gen-hint">{activeLtxSentence}</p>}
          {error && <p className="gen-err">{error}</p>}
          {resultUrl && libraryUnlocked && mode !== "motion2" && (
            <div className="gen-result">
              {resultIsVideo ? (
                <GatedClip
                  src={resultUrl}
                  playbackRate={
                    (mode === "motion" && motionCard.slow_mo) || ((mode === "i2v" || mode === "t2v") && i2vSlowMo)
                      ? 0.5
                      : 1
                  }
                  label={
                    (mode === "motion" && motionCard.slow_mo) || ((mode === "i2v" || mode === "t2v") && i2vSlowMo)
                      ? "0.5× slow-mo — remuxed export when ffmpeg ran; otherwise labeled playbackRate"
                      : undefined
                  }
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={resultUrl} alt="result" />
              )}
              <a href={resultUrl} download={resultIsVideo ? "generate-motion.mp4" : "generate.png"}>
                Download
              </a>
            </div>
          )}
          {resultUrl && modalAuthed && !libraryUnlocked && (
            <p className="gen-hint gen-library-hint">Unlock the library to view this still or clip.</p>
          )}
          {mode !== "v2v" && (
            <GenerateLibraryGate
              authed={modalAuthed}
              unlocked={libraryUnlocked}
              onUnlocked={() => void reloadLibraryJobs()}
              onLocked={() => {
                setLibraryUnlocked(false);
                setModalJobs([]);
              }}
            >
              {galleryDeleteError && (
                <p className="gen-err gen-delete-error" role="alert">
                  {galleryDeleteError}
                </p>
              )}
              <div className="gen-gallery">
                <h2>Results</h2>
                <ControlNote>Saved results for this generator. Switching generators clears the progress above and shows this generator’s results.</ControlNote>
                {mode === "modal" && (
                  <ModalGallery jobs={modalJobs} onDelete={deleteGalleryItem} deleting={galleryDeleting} />
                )}
                {(mode === "t2i" || mode === "t2v" || mode === "i2v") && (
                  <EngineGallery
                    jobs={modalJobs}
                    onUseStill={mode === "i2v" ? (url) => setI2vSourceUrl(url) : undefined}
                    onDelete={deleteGalleryItem}
                    deleting={galleryDeleting}
                  />
                )}
                {(mode === "motion" || mode === "motion2" || mode === "cinema") && (
                  <MotionGallery jobs={modalJobs} onDelete={deleteGalleryItem} deleting={galleryDeleting} />
                )}
              </div>
            </GenerateLibraryGate>
          )}
        </section>
      </div>
    </main>
    </GenerateLibraryAccess.Provider>
  );
}
