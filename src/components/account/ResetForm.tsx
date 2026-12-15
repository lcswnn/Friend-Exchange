"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { requestReset, resetPassword, restartReset } from "@/app/(account)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { SketchField } from "@/components/sketch/SketchField";
import { PASSWORD_MIN } from "@/lib/account-rules";
import { FormMessage, textLink } from "./AuthCard";
import { CodeField } from "./CodeField";

/** Step 1: which email? */
export function RequestResetForm() {
  const [email, setEmail] = useState("");
  const [state, submit, pending] = useActionState(requestReset, {});
  return (
    <form action={submit} noValidate className="flex flex-col gap-3">
      <SketchField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={state.fields?.email}
      />
      <FormMessage error={state.error} />
      <ActionButton type="submit" size="lg" seed="reset-request" className="self-center" disabled={pending}>
        {pending ? "Sending…" : "Send me a code →"}
      </ActionButton>
      <p className="mt-2 text-center text-lg">
        <Link href="/login" className={textLink}>
          Back to log in
        </Link>
      </p>
    </form>
  );
}

/** Step 2: the code and a new password. */
export function NewPasswordForm() {
  const [password, setPassword] = useState("");
  const [state, submit, pending] = useActionState(resetPassword, {});
  return (
    <div className="flex flex-col gap-3">
      <form action={submit} noValidate className="flex flex-col gap-3">
        <CodeField error={state.fields?.code} />
        <SketchField
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={state.fields?.password}
          hint={`At least ${PASSWORD_MIN} characters.`}
        />
        <FormMessage error={state.error} />
        <ActionButton type="submit" size="lg" seed="reset-submit" className="self-center" disabled={pending}>
          {pending ? "Saving…" : "Save password →"}
        </ActionButton>
      </form>
      <form action={restartReset} className="text-center text-lg">
        <button type="submit" className={`cursor-pointer ${textLink}`}>
          Start over or send a new code
        </button>
      </form>
    </div>
  );
}
