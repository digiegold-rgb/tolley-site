"use client";

import { useContext, useState } from "react";
import { GatedClip } from "./beat-queue";
import { GenerateLibraryAccess } from "./library-gate";

type SavedClip = { id: string; job_id: string; status: string; seconds: number; last_frame_url?: string; source_image_url?: string };

export function SavedProjectClips({ clips, title, busy, onApprove }: {
  clips: SavedClip[]; title: string; busy: boolean; onApprove: (id: string) => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const access = useContext(GenerateLibraryAccess);
  const clip = clips.find(c => c.id === chosen) || clips[0];
  if (!clip) return null;
  const index = clips.indexOf(clip);
  return <section className="gen-saved-project" aria-label="Saved project clips">
    <h2>{title} · {clips.length} saved {clips.length === 1 ? "clip" : "clips"}</h2>
    <p>Your rendered clips are saved. Watch them here before approving.</p>
    <div className="gen-saved-choices" aria-label="Choose a saved clip">
      {clips.map((c, i) => <button type="button" key={c.id} aria-pressed={c.id === clip.id} onClick={() => setChosen(c.id)}>
        {access?.unlocked && (c.last_frame_url || c.source_image_url) && <img src={c.last_frame_url || c.source_image_url} alt="" onError={e => { e.currentTarget.style.display = "none"; }} />}
        <span>Clip {i + 1} · {c.seconds}s<br />{c.status === "approved" ? "Approved" : "Ready to review"}</span>
      </button>)}
    </div>
    <GatedClip src={`/api/generate/jobs/${encodeURIComponent(clip.job_id)}/image?i=0`} poster={clip.last_frame_url || clip.source_image_url} label={`Saved clip ${index + 1}`} />
    <div className="gen-beat-actions">
      <button type="button" disabled={busy || !access?.unlocked || clip.status === "approved"} onClick={() => onApprove(clip.id)}>{clip.status === "approved" ? `Clip ${index + 1} approved` : `Approve clip ${index + 1}`}</button>
      <a href="#generate-editor">Scene settings and export</a>
    </div>
  </section>;
}
