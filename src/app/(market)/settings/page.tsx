import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AvatarSettings } from "@/components/account/AvatarSettings";
import { DeleteAccount } from "@/components/account/DeleteAccount";
import { TickerSettings } from "@/components/account/TickerSettings";
import { getViewer } from "@/lib/account";
import { daysUntilTickerChange } from "@/lib/account-rules";

export const metadata: Metadata = { title: "Settings | Mutuals" };

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-4xl">Settings</h1>
      <Suspense>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  const { account } = await getViewer();
  if (!account) redirect("/login");
  return (
    <div className="mt-8 grid gap-x-16 gap-y-14 md:grid-cols-2">
      <AvatarSettings saved={account.avatar} ticker={account.ticker} />
      <TickerSettings current={account.ticker} daysLeft={daysUntilTickerChange(account.tickerChangedAt)} />
      <DeleteAccount ticker={account.ticker} />
    </div>
  );
}
