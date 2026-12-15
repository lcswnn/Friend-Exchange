import type { Metadata } from "next";
import { Profile } from "@/components/market/Profile";

export const metadata: Metadata = { title: "Your profile | Backed" };

export default function ProfilePage() {
  return <Profile />;
}
