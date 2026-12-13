import "server-only";
import { buildPlaceholderSite, PLACEHOLDER_SEATS } from "./placeholder-fixture";
import type { Deviation, Site } from "./types";

// The one place the app gets site data from. Today that is the placeholder
// fixture, held in memory so edits survive between requests (they are lost
// when the server restarts). When the simulated site is loaded in Supabase,
// replace the body of getSite and updateDeviation with queries; nothing else
// in the app reads the fixture.
const store = globalThis as unknown as { traceSite?: Site };

export async function getSite(): Promise<Site> {
  store.traceSite ??= buildPlaceholderSite();
  return store.traceSite;
}

export async function updateDeviation(id: string, change: (d: Deviation) => void): Promise<void> {
  const site = await getSite();
  const deviation = site.deviations.find((d) => d.id === id);
  if (!deviation) throw new Error(`No deviation ${id}`);
  change(deviation);
}

// The person in each seat. The real site will need to name these two people.
export const SEAT_PEOPLE: Record<"investigator" | "qa", string> = PLACEHOLDER_SEATS;

// "Today" for the 30-day clock. The fixture's dates are relative to the real
// date. The generated site covers a fixed 24 months, so it will need to say
// what its own "today" is.
export function siteToday(): Date {
  return new Date();
}
