import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { roleOf, type Role } from "./rules";
import { getSite } from "./site";
import type { Person } from "./site/types";

export const PERSON_COOKIE = "trace_person";

export type Session = { person: Person; role: Role };

// There are no passwords. You pick who you are on the sign-in screen and the
// choice is kept in a cookie. Each choice is a named person from the site, so
// the rules can compare people, not just roles.
export async function currentSession(): Promise<Session | null> {
  const id = (await cookies()).get(PERSON_COOKIE)?.value;
  if (!id) return null;
  const person = (await getSite()).people.find((p) => p.id === id);
  const role = person && roleOf(person);
  return person && role ? { person, role } : null;
}

// For pages and actions: whoever is signed in, or the sign-in screen.
export async function requireSession(): Promise<Session> {
  return (await currentSession()) ?? redirect("/sign-in");
}
