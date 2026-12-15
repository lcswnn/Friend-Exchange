"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { logIn, type FormState } from "@/app/(account)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { SketchField } from "@/components/sketch/SketchField";
import { rememberPassword } from "@/lib/pending-password";
import { FormMessage, textLink } from "./AuthCard";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [state, submit, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const result = await logIn(prev, form);
    if (result.next) {
      rememberPassword(email, password);
      router.push(result.next);
    }
    return result;
  }, {});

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
      <SketchField
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={state.fields?.password}
        hint={
          <Link href="/reset" className={textLink}>
            Forgot password?
          </Link>
        }
      />
      <FormMessage error={state.error} />
      <ActionButton type="submit" size="lg" seed="login-submit" className="self-center" disabled={pending}>
        {pending ? "Logging in…" : "Log in →"}
      </ActionButton>
      <p className="mt-2 text-center text-lg">
        New here?{" "}
        <Link href="/signup" className={textLink}>
          Claim your ticker
        </Link>
      </p>
    </form>
  );
}
