import { logOut } from "@/app/(account)/actions";
import { AuthCard, textLink } from "./AuthCard";
import { StartForm } from "./StartForm";

/** Start an exchange. Also what anyone who isn't in one yet sees instead of a dashboard. */
export function StartCard() {
  return (
    <AuthCard title="Start an exchange" seed="start" intro="One for each group chat. You get a link to share, and friends who open it can join.">
      <StartForm />
      <p className="mt-6 text-center text-lg leading-snug">Did a friend send you a link? Open it instead to join theirs.</p>
      <form action={logOut} className="mt-2 text-center text-lg">
        <button type="submit" className={`cursor-pointer ${textLink}`}>
          Log out
        </button>
      </form>
    </AuthCard>
  );
}
