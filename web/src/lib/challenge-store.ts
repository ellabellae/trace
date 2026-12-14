import "server-only";
import { db } from "./db";

// Challenges are raised by the evaluator for the QA reviewer. 'open': one of
// the reviewer's checks. 'sent': the reviewer returned the investigation with
// it attached, so the operator sees it; the reviewer still sees both. Other statuses are from earlier
// designs and are not shown.
export type Challenge = {
  id: number;
  deviation_id: string;
  finding_id: string;
  text: string; // the site fact, then the relevance (lib/challenge-text.ts)
  status: "open" | "sent";
  created_at: Date;
};

export async function challengesFor(deviationId: string): Promise<Challenge[]> {
  return db()<Challenge[]>`
    select id::int, deviation_id, finding_id, text, status, created_at
    from challenges where deviation_id = ${deviationId} and status in ('open', 'sent')
    order by id`;
}

// A new run replaces the challenges that were never sent to the operator.
export async function replaceOpen(deviationId: string, fresh: { finding_id: string; text: string }[]): Promise<void> {
  await db().begin(async (tx) => {
    await tx`delete from challenges where deviation_id = ${deviationId} and status = 'open'`;
    for (const c of fresh) {
      await tx`
        insert into challenges (deviation_id, section, finding_id, text, status)
        values (${deviationId}, 'investigation', ${c.finding_id}, ${c.text}, 'open')`;
    }
  });
}

// On a return: the findings the reviewer ticked go to the operator. The
// others stay with the deviation: the FDA check's result is kept until the
// demo is reset.
export async function sendChallenges(deviationId: string, ids: number[]): Promise<number[]> {
  const sent = await db()<{ id: number }[]>`
    update challenges set status = 'sent'
    where deviation_id = ${deviationId} and status in ('open', 'sent') and id = any(${ids}::bigint[]) returning id::int`;
  return sent.map((r) => r.id);
}
