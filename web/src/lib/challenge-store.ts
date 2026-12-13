import "server-only";
import { db } from "./db";

export type Challenge = {
  id: number;
  deviation_id: string;
  section: string; // the step it is about (older rows: a section key)
  finding_id: string;
  text: string; // the gap, then what would answer it
  answer: string | null;
  answer_type: "evidence" | "disagreement" | null;
  status: "open" | "answered" | "collapsed"; // collapsed: from the earlier design, not shown
  created_at: Date;
};

export async function challengesFor(deviationId: string): Promise<Challenge[]> {
  return db()<Challenge[]>`
    select id::int, deviation_id, section, finding_id, text, answer, answer_type, status, created_at
    from challenges where deviation_id = ${deviationId} and status <> 'collapsed'
    order by id`;
}

// A new run replaces the challenges nobody has answered and keeps the rest.
export async function replaceUnanswered(
  deviationId: string,
  fresh: { section: string; finding_id: string; text: string }[],
): Promise<void> {
  const sql = db();
  await sql.begin(async (tx) => {
    await tx`delete from challenges where deviation_id = ${deviationId} and answer is null`;
    const kept = await tx<{ finding_id: string }[]>`select finding_id from challenges where deviation_id = ${deviationId}`;
    const answered = new Set(kept.map((k) => k.finding_id));
    for (const c of fresh.filter((c) => !answered.has(c.finding_id))) {
      await tx`
        insert into challenges (deviation_id, section, finding_id, text, status)
        values (${deviationId}, ${c.section}, ${c.finding_id}, ${c.text}, 'open')`;
    }
  });
}

export async function answerChallenge(id: number, deviationId: string, answer: string, type: "evidence" | "disagreement") {
  await db()`
    update challenges set answer = ${answer}, answer_type = ${type}, status = 'answered'
    where id = ${id} and deviation_id = ${deviationId}`;
}

// The gate: an investigation can go to QA approval once every challenge has
// an answer. A High priority deviation must also have been through the
// Evaluator; for the others it runs on request.
export function gateBlock(mustRun: boolean, hasRun: boolean, challenges: Challenge[]): string | null {
  if (mustRun && !hasRun) return "This deviation is High priority, so the Evaluator must run before QA approval.";
  const open = challenges.filter((c) => c.status === "open").length;
  if (open) return `${open} ${open === 1 ? "challenge needs" : "challenges need"} evidence or a recorded disagreement.`;
  return null;
}
