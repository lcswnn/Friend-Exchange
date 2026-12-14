import Link from "next/link";
import { Sketch } from "@/components/sketch/Sketch";
import { theme } from "@/lib/theme";

export function ComingSoon({ title }: { title: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <Sketch seed={`soon-${title}`} fill={theme.paper} className="max-w-md p-8 text-center">
        <h1 className="text-4xl">{title}</h1>
        <p className="mt-3 text-xl">Coming soon. The exchange isn&apos;t open yet.</p>
        <Link href="/" className="mt-6 inline-block text-xl underline underline-offset-4">
          ← Back home
        </Link>
      </Sketch>
    </main>
  );
}
