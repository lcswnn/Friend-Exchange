import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AuthCard } from "@/components/account/AuthCard";
import { NewPasswordForm, RequestResetForm } from "@/components/account/ResetForm";
import { pendingEmail } from "@/lib/pending-email";

export const metadata: Metadata = { title: "Reset password · Friend Exchange" };

export default function ResetPage() {
  return (
    <Suspense fallback={<AuthCard title="Reset password" seed="reset" />}>
      <Reset />
    </Suspense>
  );
}

async function Reset() {
  const email = (await cookies()).get(pendingEmail.reset)?.value;
  return email ? (
    <AuthCard title="New password" seed="reset-new" intro={<>If {email} has an account, a 6-digit code is on its way.</>}>
      <NewPasswordForm />
    </AuthCard>
  ) : (
    <AuthCard title="Reset password" seed="reset" intro="We'll email you a code.">
      <RequestResetForm />
    </AuthCard>
  );
}
