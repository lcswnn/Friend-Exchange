import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/account/AuthCard";
import { InviteActions } from "@/components/account/InviteActions";
import { Face } from "@/components/market/Face";
import { getViewer } from "@/lib/account";
import { loadTeaser } from "@/lib/load-market";
import { priceRules } from "@/lib/price-rules";

export const metadata: Metadata = {
  title: "You're invited · Mutuals",
  description: "A play-money stock market where your friends are the stocks.",
  // Invite links are secret, so search engines should never list one.
  robots: { index: false },
};

// People arrive here from a chat, not from another page, so there's no instant navigation to check for.
export const instant = false;

export default function InvitePage({ params }: PageProps<"/x/[code]">) {
  return (
    <Suspense fallback={<AuthCard title="You're invited" seed="invited" />}>
      <Invited params={params} />
    </Suspense>
  );
}

async function Invited({ params }: Pick<PageProps<"/x/[code]">, "params">) {
  const { code } = await params;
  const { viewer, account } = await getViewer();
  const teaser = await loadTeaser(code);
  if (!teaser) return <AuthCard title="Wrong link" seed="invited" intro="This invite doesn't work. Ask your friend to copy the link again." />;
  if (teaser.full && !teaser.joined) return <AuthCard title="It's full" seed="invited" intro={`${teaser.name} already has ${priceRules.maxMembers} people, which is the limit.`} />;
  return (
    <AuthCard title={teaser.joined ? "You're in" : "You're invited"} seed="invited" intro={teaser.joined ? `You're already part of ${teaser.name}.` : `${teaser.name} is a stock market where you and your friends are the stocks. It's all play chips.`}>
      {teaser.members.length > 0 && (
        <ul aria-label="On this exchange" className="mb-8 flex flex-wrap justify-center gap-x-5 gap-y-4">
          {teaser.members.map((m) => (
            <li key={m.ticker} className="flex w-20 flex-col items-center">
              <Face person={m} size={60} />
              <span className="mt-1 font-mono text-sm font-bold">${m.ticker}</span>
              <span className="font-mono text-sm">${m.price.toFixed(2)}</span>
            </li>
          ))}
        </ul>
      )}
      <InviteActions code={code} viewer={viewer} ticker={account?.ticker ?? null} joined={teaser.joined} />
    </AuthCard>
  );
}
