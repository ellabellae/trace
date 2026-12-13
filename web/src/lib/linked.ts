// "Linked by": the strongest records two deviations share. The database
// function lists every shared record rarest first, each ending in how many
// deviations hold it ("— 12 of 150 deviations"). The rarest are the telling
// ones; a supplier most deviations share says nothing. Pure, tested.
const TAIL = / — (\d+) of (\d+) deviations$/;
const NOT_A_RECORD = /^(Raised within|Similar description|Shared words)/;

export function linkedBy(reasons: string[], most = 2): string[] {
  return reasons
    .filter((r) => !NOT_A_RECORD.test(r))
    .filter((r) => {
      const m = r.match(TAIL);
      return !m || Number(m[1]) * 2 < Number(m[2]); // held by fewer than half
    })
    .slice(0, most)
    .map((r) => r.replace(TAIL, ""));
}
