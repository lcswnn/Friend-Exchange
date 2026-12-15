"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { resendCode, verifyEmail, type FormState } from "@/app/(account)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { SketchField } from "@/components/sketch/SketchField";
import { recallPassword } from "@/lib/pending-password";
import { FormMessage, textLink } from "./AuthCard";
import { CodeField } from "./CodeField";

const RESEND_SECONDS = 60;

export function VerifyForm({ email }: { email: string }) {
  // Known only if they came straight from the sign-up or log-in page in this tab.
  const [remembered] = useState(() => recallPassword(email));
  const [password, setPassword] = useState(remembered ?? "");
  const [state, submit, pending] = useActionState(verifyEmail, {});
  const askPassword = remembered === null || Boolean(state.fields?.password);

  return (
    <div className="flex flex-col gap-3">
      <form action={submit} noValidate className="flex flex-col gap-3">
        <CodeField error={state.fields?.code} />
        {askPassword ? (
          <SketchField
            label="Your password"
            name="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={state.fields?.password}
            hint="Type it again. We don't store it while you wait."
          />
        ) : (
          <input type="hidden" name="password" value={password} />
        )}
        <FormMessage error={state.error} />
        <ActionButton type="submit" size="lg" seed="verify-submit" className="self-center" disabled={pending}>
          {pending ? "Checking…" : "Verify →"}
        </ActionButton>
      </form>
      <Resend />
      <p className="text-center text-lg">
        <Link href="/signup" className={textLink}>
          Wrong email?
        </Link>{" "}
        ·{" "}
        <Link href="/login" className={textLink}>
          Have an account? Log in
        </Link>
      </p>
    </div>
  );
}

function Resend() {
  const [left, setLeft] = useState(RESEND_SECONDS);
  const [state, send, pending] = useActionState(async (): Promise<FormState> => {
    const result = await resendCode();
    if (!result.error) setLeft(RESEND_SECONDS);
    return result;
  }, {});

  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  return (
    <form action={send} className="flex flex-col items-center gap-1">
      <ActionButton type="submit" variant="ghost" seed="resend" disabled={pending || left > 0}>
        Send a new code{left > 0 && <span className="font-mono text-base">({left}s)</span>}
      </ActionButton>
      <FormMessage {...state} />
    </form>
  );
}
