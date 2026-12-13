import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { role } = await requireSession();
  redirect(role === "manager" ? "/capa" : "/deviations");
}
