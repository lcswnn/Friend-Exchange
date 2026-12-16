"use client";
import { useActionState } from "react";
import { createExchange } from "@/app/(market)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { SketchField } from "@/components/sketch/SketchField";
import { EXCHANGE_NAME_MAX } from "@/lib/exchange-rules";
import { FormMessage } from "./AuthCard";

export function StartForm() {
  const [state, submit, pending] = useActionState(createExchange, {});
  return (
    <form
      action={(form) => {
        // Decides when a day starts and ends here.
        form.set("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone);
        submit(form);
      }}
      noValidate
      className="flex flex-col gap-3"
    >
      <SketchField label="Name" name="name" autoComplete="off" maxLength={EXCHANGE_NAME_MAX} placeholder="Your group chat's name" error={state.fields?.name} />
      <FormMessage error={state.error} />
      <ActionButton type="submit" size="lg" seed="start-submit" className="self-center" disabled={pending}>
        {pending ? "Opening…" : "Open the exchange →"}
      </ActionButton>
    </form>
  );
}
