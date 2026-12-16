import { logOut } from "@/app/(account)/actions";
import { Requests } from "@/components/market/Friends";
import type { Social } from "@/lib/market";
import { AuthCard, textLink } from "./AuthCard";
import { DeleteAccount } from "./DeleteAccount";
import { StartForm } from "./StartForm";

/**
 * Start an exchange. Also what anyone who isn't in one yet sees instead of a dashboard.
 * They can't reach Settings, so pass their `ticker` to let them delete their account here, and `social` to let them answer friends.
 */
export function StartCard({ ticker, social }: { ticker?: string; social?: Social }) {
  return (
    <AuthCard title="Start an exchange" seed="start" intro="One for each group chat. You get a link to share, and friends who open it can join.">
      {social && social.asks.length + social.invites.length > 0 && (
        <div className="mb-8 border-y border-ink/15 py-1">
          <Requests social={social} />
        </div>
      )}
      <StartForm />
      <p className="mt-6 text-center text-lg leading-snug">Did a friend send you a link? Open it instead to join theirs.</p>
      <form action={logOut} className="mt-2 text-center text-lg">
        <button type="submit" className={`cursor-pointer ${textLink}`}>
          Log out
        </button>
      </form>
      {ticker && (
        <div className="mt-2 text-center">
          <DeleteAccount ticker={ticker} quiet />
        </div>
      )}
    </AuthCard>
  );
}
