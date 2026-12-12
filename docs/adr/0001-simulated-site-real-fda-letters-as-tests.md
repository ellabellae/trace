---
status: accepted
---

# The site is fully simulated; real FDA letters are precedents and test cases, never site data

No public source contains a real plant's deviations, so the site Trace runs on has to be simulated. We decided the simulated site must be complete: mostly routine deviations that were closed properly, with a minority (about a quarter) belonging to a handful of recurring problems. Real FDA warning letters enter only as the precedent library and as held-out test cases. A site built from the events in warning letters would contain only failures FDA wrote about, which biases Trace toward treating everything as a hit and makes it impossible to show that it leaves correctly handled deviations alone.

## Considered options

- **Replay one real firm's warning letter as the site's history.** Rejected: no letter supports more than five or six events, and it builds the data and the solution around one case.
- **Seed every simulated deviation from a real finding.** Rejected for the same bias: every record would be a known failure.

## Consequences

- The site generator keeps a private answer key recording which deviations share an underlying cause. The app never reads it. It exists so retrieval can be scored across every deviation (share of related records found, share of surfaced records that are truly related), not eyeballed on the demo case.
- Site volumes follow the only public benchmarks found, which are second-hand BioPhorum figures: about 1.2 deviations per batch and roughly 72% minor.
- A simulated site can only test Trace on problems we thought to simulate. Client data is the only cure, and the pitch says so.
