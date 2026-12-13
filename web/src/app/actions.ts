"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { SEAT_COOKIE } from "@/lib/seat";

export async function switchSeat(formData: FormData) {
  const seat = formData.get("seat") === "qa" ? "qa" : "investigator";
  (await cookies()).set(SEAT_COOKIE, seat, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 30 });
  revalidatePath("/", "layout");
}
