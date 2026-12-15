import type { Metadata } from "next";
import { AuthCard } from "@/components/account/AuthCard";
import { SignupForm } from "@/components/account/SignupForm";

export const metadata: Metadata = { title: "Sign up · Friend Exchange" };

export default function SignupPage() {
  return (
    <AuthCard title="Sign up" seed="signup" intro="Make an account, then claim your ticker.">
      <SignupForm />
    </AuthCard>
  );
}
