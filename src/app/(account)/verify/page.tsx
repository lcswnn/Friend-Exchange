import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthCard } from "@/components/account/AuthCard";
import { VerifyForm } from "@/components/account/VerifyForm";
import { pendingEmail } from "@/lib/pending-email";

export const metadata: Metadata = { title: "Check your email · Friend Exchange" };

export default function VerifyPage() {
  return (
    <Suspense fallback={<AuthCard title="Check your email" seed="verify" />}>
      <Verify />
    </Suspense>
  );
}

async function Verify() {
  const email = (await cookies()).get(pendingEmail.verify)?.value;
  if (!email) redirect("/signup");
  return (
    <AuthCard title="Check your email" seed="verify" intro={<>We sent a 6-digit code to {email}.</>}>
      <VerifyForm email={email} />
    </AuthCard>
  );
}
