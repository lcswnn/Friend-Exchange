import Link from "next/link";
import { AuthCard } from "@/components/account/AuthCard";
import { Logo } from "@/components/sketch/Logo";
import { supabaseEnv } from "@/lib/supabase/env";

/** Shared frame for sign up, log in, code, reset, and setup pages. */
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center px-4 py-8 sm:py-12">
      <Link href="/" className="mb-8 text-3xl leading-none">
        <Logo />
      </Link>
      {supabaseEnv() ? children : <AuthCard title="Not open yet" seed="closed" intro="Accounts aren't switched on here yet." />}
    </main>
  );
}
