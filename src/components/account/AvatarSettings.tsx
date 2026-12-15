"use client";
import { useState, useTransition } from "react";
import { updateAvatar, type FormState } from "@/app/(account)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { avatarFromSeed, type AvatarOptions, type AvatarPart } from "@/lib/avatar";
import { FormMessage } from "./AuthCard";
import { AvatarEditor } from "./AvatarEditor";

/** Edit your avatar. Nothing changes for anyone until you save. */
export function AvatarSettings({ saved, ticker }: { saved: AvatarOptions; ticker: string }) {
  const [draft, setDraft] = useState(saved);
  const [result, setResult] = useState<FormState>({});
  const [pending, start] = useTransition();
  const changed = (Object.keys(saved) as AvatarPart[]).some((part) => draft[part] !== saved[part]);

  function edit(next: AvatarOptions) {
    setDraft(next);
    setResult({});
  }

  return (
    <section>
      <h2 className="mb-4 text-3xl">Your avatar</h2>
      <AvatarEditor avatar={draft} onChange={edit} onReroll={() => edit(avatarFromSeed(`${ticker}-${Math.random()}`))} />
      <div className="mt-5 flex flex-col items-center gap-3">
        <div className="flex flex-wrap items-center justify-center gap-4">
          <ActionButton seed="save-avatar" disabled={pending || !changed} onClick={() => start(async () => setResult(await updateAvatar(draft)))}>
            {pending ? "Saving…" : "Save avatar"}
          </ActionButton>
          {changed && !pending && (
            <ActionButton variant="ghost" seed="undo-avatar" onClick={() => edit(saved)}>
              Undo changes
            </ActionButton>
          )}
        </div>
        <FormMessage {...result} />
      </div>
    </section>
  );
}
