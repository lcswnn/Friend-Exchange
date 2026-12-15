"use client";
import { Avatar } from "@/components/Avatar";
import { ActionButton } from "@/components/sketch/SketchButton";
import { Sketch } from "@/components/sketch/Sketch";
import { AVATAR_PARTS, cyclePart, type AvatarOptions, type AvatarPart } from "@/lib/avatar";

const pickers: { part: AvatarPart; label: string }[] = [
  { part: "head", label: "Hair" },
  { part: "face", label: "Face" },
  { part: "facialHair", label: "Facial hair" },
  { part: "accessories", label: "Accessories" },
  { part: "skinColor", label: "Skin" },
  { part: "clothingColor", label: "Clothes" },
];

type Props = { avatar: AvatarOptions; onChange: (next: AvatarOptions) => void; onReroll: () => void };

/** Reroll the whole avatar, or step through one part at a time. */
export function AvatarEditor({ avatar, onChange, onReroll }: Props) {
  return (
    <div className="flex flex-col items-center gap-4">
      <Sketch shape="circle" seed="avatar-editor" fill="#FFFFFF" className="p-3">
        <Avatar options={avatar} size={144} />
      </Sketch>
      <ActionButton variant="ghost" seed="reroll" onClick={onReroll}>
        Reroll
      </ActionButton>
      <ul className="w-full max-w-xs">
        {pickers.map(({ part, label }) => {
          const all: readonly string[] = AVATAR_PARTS[part];
          return (
            <li key={part} className="flex items-center justify-between">
              <Step part={part} label={`Previous ${label.toLowerCase()}`} onClick={() => onChange(cyclePart(avatar, part, -1))}>
                ◀
              </Step>
              <span className="text-center text-xl leading-tight">
                {label}{" "}
                <span className="font-mono text-sm" aria-live="polite">
                  {all.indexOf(avatar[part]) + 1}/{all.length}
                </span>
              </span>
              <Step part={part} label={`Next ${label.toLowerCase()}`} onClick={() => onChange(cyclePart(avatar, part, 1))}>
                ▶
              </Step>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Step({ part, label, onClick, children }: { part: string; label: string; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="cursor-pointer rounded p-1 focus-visible:outline-2 focus-visible:outline-ink"
    >
      <Sketch as="span" seed={`step-${part}-${children}`} fill="#FFFFFF" className="flex size-10 items-center justify-center text-base">
        {children}
      </Sketch>
    </button>
  );
}
