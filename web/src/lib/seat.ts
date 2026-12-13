import "server-only";
import { cookies } from "next/headers";
import type { Seat } from "./rules";
import { getSite, SEAT_PEOPLE } from "./site";
import type { Person } from "./site/types";

export const SEAT_COOKIE = "trace_seat";

// There is no login. The seat is a cookie, and each seat is one named
// person from the site, so the rules can compare people, not just roles.
export async function currentSeat(): Promise<{ seat: Seat; person: Person }> {
  const value = (await cookies()).get(SEAT_COOKIE)?.value;
  const seat: Seat = value === "qa" ? "qa" : "investigator";
  return { seat, person: await seatPerson(seat) };
}

export async function seatPerson(seat: Seat): Promise<Person> {
  const site = await getSite();
  const person = site.people.find((p) => p.id === SEAT_PEOPLE[seat]);
  if (!person) throw new Error(`No person for the ${seat} seat`);
  return person;
}
