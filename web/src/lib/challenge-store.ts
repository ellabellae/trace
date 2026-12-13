import "server-only";
import { db } from "./db";
import type { SectionKey } from "./site/types";

export type Challenge = {
  id: number;
  deviation_id: string;
  section: SectionKey;
  finding_id: string;
  text: string; // the gap, then what would answer it
  answer: string | null;
  answer_type: "evidence" | "disagreement" | null;
  status: "open" | "answered" | "collapsed"; // collapsed: less serious, need not be answered
  created_at: Date;
};

export async function challengesFor(deviationId: string): Promise<Challenge[]> {
  return db()<Challenge[]>`
    select id::int, deviation_id, section, finding_id, text, answer, answer_type, status, created_at
    from challenges where deviation_id = ${deviationId}
    order by (status = 'collapsed'), id`;
}

// A new run replaces the challenges nobody has answered and keeps the rest.
export async function replaceUnanswered(
  deviationId: string,
  fresh: { section: SectionKey; finding_id: string; text: string; status: "open" | "collapsed" }[],
): Promise<void> {
  const sql = db();
  await sql.begin(async (tx) => {
    await tx`delete from challenges where deviation_id = ${deviationId} and answer is null`;
    const kept = await tx<{ finding_id: string }[]>`select finding_id from challenges where deviation_id = ${deviationId}`;
    const answered = new Set(kept.map((k) => k.finding_id));
    for (const c of fresh.filter((c) => !answered.has(c.finding_id))) {
      await tx`
        insert into challenges (deviation_id, section, finding_id, text, status)
        values (${deviationId}, ${c.section}, ${c.finding_id}, ${c.text}, ${c.status})`;
    }
  });
}

export async function answerChallenge(id: number, deviationId: string, answer: string, type: "evidence" | "disagreement") {
  await db()`
    update challenges set answer = ${answer}, answer_type = ${type}, status = 'answered'
    where id = ${id} and deviation_id = ${deviationId}`;
}

// The gate: an investigation can be submitted once Challenge has run and
// every challenge that is not collapsed has an answer.
export function gateBlock(challengeHasRun: boolean, challenges: Challenge[]): string | null {
  if (!challengeHasRun) return "Challenge the draft first.";
  const open = challenges.filter((c) => c.status === "open").length;
  if (open) return `${open} ${open === 1 ? "challenge needs" : "challenges need"} evidence or a recorded disagreement.`;
  return null;
}
