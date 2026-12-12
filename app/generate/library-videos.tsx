"use client";

import { useEffect, useRef, useState } from "react";
import { GatedClip } from "./beat-queue";
import { ControlNote } from "./control-note";
import { isLtx25Recipe, ltx25AddonLabel } from "@/lib/generate-ltx25";
import {
  libraryClipOrder,
  libraryStitchPhaseLabel,
  readLibraryStitchRun,
  toggleLibraryClip,
  type LibraryClipRef,
} from "@/lib/generate-library-stitch";
import {
  libraryMediaPath,
  librarySourcePath,
  libraryStillEntries,
  libraryVideoEntries,
  type LibraryListedJob,
} from "@/lib/generate-library-view";

function ltxHint(job: LibraryListedJob): string | null {
  if (!isLtx25Recipe(job.recipe || "") || job.status !== "done") return null;
  const card = job.card;
  const addons = card && typeof card === "object" && "addons" in card ? (card as { addons?: unknown }).addons : undefined;
  return `Rendered with ${ltx25AddonLabel(addons)}.`;
}

function DeleteItemButton({
  job,
  index,
  onDelete,
  deleting,
}: {
  job: LibraryListedJob;
  index: number;
  onDelete?: (job: LibraryListedJob, index: number) => void;
  deleting?: string | null;
}) {
  const [confirming, setConfirming] = useState(false);
  if (!onDelete) return null;
  const busy = deleting === `${job.id}:${index}`;
  const total = job.output_urls?.length ?? 0;
  const wholeJob = total <= 1 || index === 0;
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
          <ControlNote>Erase this clip and its stored file.</ControlNote>
          <button
            type="button"
            className="gen-delete-cancel"
            disabled={busy}
            onClick={() => setConfirming(false)}
          >
            Cancel
          </button>
          <ControlNote>Keep this clip.</ControlNote>
        </div>
      </div>
    );
  }
  return (
    <>
      <button
        type="button"
        className="gen-delete-item"
        disabled={Boolean(deleting)}
        aria-label="Delete this item and its stored file"
        onClick={() => setConfirming(true)}
      >
        Delete
      </button>
      <ControlNote>Delete this clip and its stored file.</ControlNote>
    </>
  );
}

export function LibraryVideos({
  jobs,
  deleting,
  onDelete,
  onRefresh,
}: {
  jobs: LibraryListedJob[];
  deleting?: string | null;
  onDelete?: (job: LibraryListedJob, index: number) => void;
  onRefresh: () => void | Promise<void>;
}) {
  const videos = libraryVideoEntries(jobs);
  const [selecting, setSelecting] = useState(false);
  const [order, setOrder] = useState<LibraryClipRef[]>([]);
  const [stitching, setStitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const runJob = jobs
    .map((job) => {
      const run = readLibraryStitchRun(job);
      return run ? { id: job.id, ...run } : null;
    })
    .find((item) => item != null);
  const showProgress = stitching || Boolean(runJob);

  useEffect(() => {
    if (!showProgress) return;
    const timer = setInterval(() => {
      void refreshRef.current();
    }, 1500);
    return () => clearInterval(timer);
  }, [showProgress, runJob?.id]);

  function toggle(jobId: string, index: number) {
    if (stitching) return;
    setOrder((current) => toggleLibraryClip(current, { jobId, index }));
    setError(null);
  }

  async function stitch() {
    if (stitching || order.length < 2) return;
    setStitching(true);
    setError(null);
    try {
      const res = await fetch("/api/generate/library/stitch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clips: order }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(body.error || `Stitch failed (HTTP ${res.status}).`);
        return;
      }
      setOrder([]);
      setSelecting(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Stitch failed.");
    } finally {
      setStitching(false);
      await refreshRef.current();
    }
  }

  const count = runJob?.count || order.length;
  const phase = runJob?.phase || (stitching ? "loading" : "");
  const percent = runJob && runJob.percent > 0 ? runJob.percent : 0;
  const progressLabel = showProgress ? libraryStitchPhaseLabel(phase, count) : "";

  return (
    <div className="gen-gallery" data-testid="generate-library-videos">
      <h2>Library</h2>
      <div className="gen-library-actions">
        <button
          type="button"
          className="gen-library-cmd"
          data-testid="generate-library-select"
          aria-pressed={selecting}
          disabled={!videos.length || stitching}
          onClick={() => {
            setSelecting((on) => !on);
            setError(null);
          }}
        >
          Select
        </button>
        <ControlNote>Turn on select mode. Tap clips in the order you want them joined. Tap a numbered clip again to remove it and renumber the rest.</ControlNote>
        <button
          type="button"
          className="gen-library-cmd"
          data-testid="generate-library-stitch"
          disabled={order.length < 2 || stitching}
          onClick={() => void stitch()}
        >
          Stitch
        </button>
        <ControlNote>
          {order.length < 2
            ? "Select at least two clips, in the order you want them joined."
            : "Join the numbered clips into one video with hard cuts, keeping each clip's audio. Different sizes are scaled and padded to the first clip."}
        </ControlNote>
      </div>
      {showProgress && (
        <div className="gen-library-progress" role="status" aria-live="polite">
          <progress aria-label={progressLabel} max={100} {...(percent > 0 ? { value: percent } : {})} />
          <span>{progressLabel}</span>
        </div>
      )}
      {error && (
        <p className="gen-err" role="alert">
          {error}
        </p>
      )}
      {videos.length === 0 ? (
        <p className="gen-hint">No rendered videos in the library yet.</p>
      ) : (
        <div className="gen-gallery-grid">
          {videos.map(({ key, job, index }) => {
            const n = libraryClipOrder(order, { jobId: job.id, index });
            const selected = n != null;
            return (
              <div key={key} className={`gen-gallery-cell${selected ? " gen-library-cell-on" : ""}`}>
                <div className="gen-library-clip">
                  <GatedClip
                    src={libraryMediaPath(job.id, index, job.rev)}
                    poster={
                      index === 0 && job.output_types?.[1] === "image"
                        ? libraryMediaPath(job.id, 1, job.rev)
                        : undefined
                    }
                    label={job.recipe === "fal-wan-stitch" ? "Stitched" : undefined}
                  />
                  {selecting && (
                    <button
                      type="button"
                      className="gen-library-select-hit"
                      data-testid={`library-clip-${job.id}-${index}`}
                      aria-pressed={selected}
                      disabled={stitching}
                      title={
                        selected
                          ? `Remove clip ${n} from the stitch. Later clips renumber.`
                          : "Add this clip next in the stitch order."
                      }
                      onClick={() => toggle(job.id, index)}
                    >
                      <span className="gen-library-select-label">{selected ? `Selected ${n}` : "Select clip"}</span>
                    </button>
                  )}
                  {selected && (
                    <span className="gen-library-order" data-testid={`library-order-${job.id}-${index}`}>
                      {n}
                    </span>
                  )}
                </div>
                {ltxHint(job) && <p className="gen-hint">{ltxHint(job)}</p>}
                <DeleteItemButton job={job} index={index} onDelete={onDelete} deleting={deleting} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function LibraryStillsPicker({
  jobs,
  disabled,
  selectedUrl,
  onUse,
}: {
  jobs: LibraryListedJob[];
  disabled?: boolean;
  selectedUrl: string;
  onUse: (url: string) => void;
}) {
  const stills = libraryStillEntries(jobs);
  if (!stills.length) return null;
  return (
    <div className="gen-library-stills" role="group" aria-label="Saved stills for Image to Video">
      {stills.map(({ key, job, index }) => {
        const source = librarySourcePath(job.id, index);
        const selected = selectedUrl.trim() === source;
        return (
          <span key={key} className="gen-library-still-wrap">
            <button
              type="button"
              className="gen-library-still"
              data-testid={`library-still-${job.id}-${index}`}
              disabled={disabled}
              aria-pressed={selected}
              onClick={() => onUse(source)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={libraryMediaPath(job.id, index, job.rev)} alt="" />
            </button>
            <ControlNote>Use this saved still as the Image to Video source. It stays stored and is hidden from the video library.</ControlNote>
          </span>
        );
      })}
    </div>
  );
}
