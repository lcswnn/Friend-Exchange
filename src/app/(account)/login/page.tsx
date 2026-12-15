import type { Metadata } from "next";
import { AuthCard } from "@/components/account/AuthCard";
import { LoginForm } from "@/components/account/LoginForm";

export const metadata: Metadata = { title: "Log in · Friend Exchange" };

export default function LoginPage() {
  return (
    <AuthCard title="Log in" seed="login" intro="The market missed you.">
      <LoginForm />
    </AuthCard>
  );
}
