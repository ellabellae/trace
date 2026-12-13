import { switchSeat } from "@/app/actions";
import { SEAT_LABEL, type Seat } from "@/lib/rules";
import type { Person } from "@/lib/site/types";

// Two seats, no login. Each button is its own form so switching works
// without any client-side JavaScript.
export function SeatSwitcher({ seat, people }: { seat: Seat; people: Record<Seat, Person> }) {
  return (
    <div className="flex items-center gap-2" role="group" aria-label="Seat">
      <span className="hidden text-xs text-muted sm:inline">Seat</span>
      <div className="flex rounded-lg border border-line bg-paper p-0.5">
        {(["investigator", "qa"] as const).map((s) => (
          <form key={s} action={switchSeat}>
            <input type="hidden" name="seat" value={s} />
            <button
              type="submit"
              aria-pressed={seat === s}
              className={`rounded-md px-3 py-1 text-left leading-tight transition-colors ${
                seat === s ? "bg-surface shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              <span className="block text-sm font-medium">{SEAT_LABEL[s]}</span>
              <span className="block text-xs text-muted">{people[s].name}</span>
            </button>
          </form>
        ))}
      </div>
    </div>
  );
}
