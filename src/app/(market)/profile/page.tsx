import type { Metadata } from "next";
import { Profile } from "@/components/market/Profile";

export const metadata: Metadata = { title: "Your profile | Mutuals" };

export default function ProfilePage() {
  return <Profile />;
}
