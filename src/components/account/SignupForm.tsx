"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { signUp, type FormState } from "@/app/(account)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { SketchField } from "@/components/sketch/SketchField";
import { PASSWORD_MIN } from "@/lib/account-rules";
import { rememberPassword } from "@/lib/pending-password";
import { FormMessage, textLink } from "./AuthCard";

export function SignupForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [state, submit, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const result = await signUp(prev, form);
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
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={state.fields?.password}
        hint={`At least ${PASSWORD_MIN} characters.`}
      />
      <FormMessage error={state.error} />
      <ActionButton type="submit" size="lg" seed="signup-submit" className="self-center" disabled={pending}>
        {pending ? "Sending your code…" : "Sign up →"}
      </ActionButton>
      <p className="mt-2 text-center text-lg">
        Have an account?{" "}
        <Link href="/login" className={textLink}>
          Log in
        </Link>
      </p>
    </form>
  );
}
