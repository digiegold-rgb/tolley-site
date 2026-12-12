"use client";

import {
  LTX25_IMAGE_STRENGTH_DEFAULT,
  LTX25_IMAGE_STRENGTH_MIN,
  LTX25_IMAGE_STRENGTH_STEP,
  LTX25_LORA_PRESETS,
  LTX25_LORA_STRENGTH_STEP,
  formatLtxStrength,
  snapLtxStrength,
} from "@/lib/generate-ltx25";
import { LTX25_2K_WIDE_ERROR, ltxAspectAllowed } from "@/lib/generate-ltx25-presets";
import { ControlNote } from "./control-note";

function StrengthSlider({
  label,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label className="gen-ltx-strength-slider">
      <span>
        {label} <output className="gen-ltx-strength-readout">{formatLtxStrength(value)}</output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(snapLtxStrength(Number(event.target.value), min, max, step))}
      />
    </label>
  );
}

export function LtxAspectControl({
  value,
  resolution,
  disabled,
  label = "Frame",
  portraitName = "9:16 vertical",
  wideName = "16:9 wide",
  onChange,
}: {
  value: string;
  resolution: string;
  disabled?: boolean;
  label?: string;
  portraitName?: string;
  wideName?: string;
  onChange: (aspect: "9:16" | "16:9") => void;
}) {
  const wideBlocked = !ltxAspectAllowed(resolution, "16:9");
  return (
    <div className="gen-aspect" role="group" aria-label={label}>
      <span className="gen-aspect-label" aria-hidden="true">{label}</span>
      <button type="button" aria-pressed={value === "9:16"} aria-label={portraitName} disabled={disabled} onClick={() => onChange("9:16")}>9:16</button>
      <button
        type="button"
        aria-pressed={value === "16:9" && !wideBlocked}
        aria-disabled={wideBlocked || undefined}
        aria-label={wideName}
        disabled={disabled}
        onClick={() => { if (!wideBlocked) onChange("16:9"); }}
      >16:9</button>
      <ControlNote>
        {wideBlocked ? LTX25_2K_WIDE_ERROR : "Portrait 9:16 or wide 16:9. This shape is sent with the job."}
      </ControlNote>
    </div>
  );
}

export function LtxLoraStrengthControl({
  value,
  disabled,
  onChange,
}: {
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div className="gen-ltx-strength">
      <StrengthSlider label="NSFW LoRA strength" value={value} min={0} max={1} step={LTX25_LORA_STRENGTH_STEP} disabled={disabled} onChange={onChange} />
      <div className="gen-nsfw-chips" role="group" aria-label="NSFW LoRA strength presets">
        {LTX25_LORA_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            aria-pressed={value === preset.value}
            disabled={disabled}
            onClick={() => onChange(preset.value)}
          >
            {preset.label} {formatLtxStrength(preset.value)}
          </button>
        ))}
      </div>
      <ControlNote>How strongly the NSFW add-on pushes the motion. 0.3 to 0.5 = tease, 0.7 = spicy, 1.0 = explicit.</ControlNote>
    </div>
  );
}

export function LtxImageStrengthControl({
  value,
  disabled,
  onChange,
}: {
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div className="gen-ltx-strength">
      <StrengthSlider
        label="Image strength"
        value={value}
        min={LTX25_IMAGE_STRENGTH_MIN}
        max={1}
        step={LTX25_IMAGE_STRENGTH_STEP}
        disabled={disabled}
        onChange={onChange}
      />
      <ControlNote>How closely the clip follows the starting picture. {formatLtxStrength(LTX25_IMAGE_STRENGTH_DEFAULT)} is the usual look. 1.0 sticks closer.</ControlNote>
    </div>
  );
}

export function LtxSmoothMotionControl({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div>
      <label className="gen-check">
        <input type="checkbox" checked={checked} disabled={disabled} aria-label="Smooth motion" onChange={(event) => onChange(event.target.checked)} />
        Smooth motion
      </label>
      <ControlNote>Adds slow, smooth movement and a static camera to the prompt the renderer sees, unless your text already sets the pace or camera. Your typed prompt stays unchanged.</ControlNote>
    </div>
  );
}
