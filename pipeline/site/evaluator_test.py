"""Test whether the evaluator uses the site's context, and whether it can stay silent.

The evaluator (prompts/evaluator.md) tells a QA reviewer whether FDA's history
bears on a deviation, given what the site's records show. On the simulated
site the truth is known, so two things can be checked:

  should stay silent   closed one-off deviations that are the first of their
                       kind (no earlier deviation with the same recorded cause
                       at the same step and equipment)
  should speak         closed deviations that are the third or later
                       occurrence of a planted recurring problem, and one-offs
                       that repeat an earlier one (the generator reused some
                       one-off events, which makes them real repeats)

Each deviation is run twice: with the site context (related past deviations and
other batches, as they stood when it was raised) and without it. The claim
under test is that only the run with context can tell the two groups apart.

Limits: the site and its recurring problems are simulated, and the same author
wrote the generator and this test. "Spoke" means it returned at least one FDA
finding; whether that finding was the right one is not judged here.

Reads   the database, data/site/answer_key.json (for scoring only; never sent to the model)
Writes  data/site/evaluator_test.json

Usage:
  python pipeline/site/evaluator_test.py [--one-offs N]
"""

from __future__ import annotations

import argparse
import json
import os
import random
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import anthropic
import psycopg

from load_site import SITE, load_env

ROOT = Path(__file__).resolve().parents[2]
MODEL = "claude-opus-5-5"          # the model the app's evaluator uses
PRICE = (4.00, 20.00)
PRECEDENTS = 8
SEED = 20261213
OUT = SITE / "evaluator_test.json"
SCHEMA = {"type": "object", "properties": {"findings": {"type": "array", "items": {
    "type": "object", "properties": {"finding_id": {"type": "string"}, "site_fact": {"type": "string"}, "relevance": {"type": "string"}},
    "required": ["finding_id", "site_fact", "relevance"], "additionalProperties": False}}},
    "required": ["findings"], "additionalProperties": False}

client: anthropic.Anthropic
spent = 0.0


def gather(conn: psycopg.Connection, dev_id: str) -> dict:
    """Everything the evaluator is given for one deviation, as the records stood when it was raised."""
    d = conn.execute("""select id, title, description, classification, raised_at::date, batch_id, step, embedding::text,
                               sections->>'impact_and_classification', sections->>'root_cause_and_correction', sections->>'capa_decision'
                          from deviations where id = %s""", (dev_id,)).fetchone()
    search_text = " ".join(x for x in (d[2], d[9]) if x)
    precedents = conn.execute(
        """select f.id, f.what_failed, f.fda_criticism, f.failure_quote
             from precedents_for_text(%s, %s::vector, %s) p join findings f on f.id = p.finding_id order by p.score desc""",
        (search_text, d[7], PRECEDENTS)).fetchall()      # the description's embedding stands in for the full text's
    past = conn.execute(
        """select x.id, x.raised_at::date, x.title, x.classification, x.stated_root_cause_category,
                  x.sections->>'root_cause_and_correction', x.capa->>'action', x.capa#>>'{effectiveness_check,result}', r.reasons[1:3]
             from related_deviations(%s, 5, true) r join deviations x on x.id = r.id order by r.score desc""", (dev_id,)).fetchall()
    batches = conn.execute(
        """select distinct o.batch_id, b.status from batch_usage u
             join batch_usage o on o.material_lot = u.material_lot and o.step = u.step and o.batch_id <> u.batch_id
             join batch_records b on b.id = o.batch_id
            where u.batch_id = %s and u.step = %s and u.material_lot is not null order by 1""", (d[5], d[6])).fetchall() if d[5] else []
    investigation = (f"<deviation id=\"{d[0]}\" raised=\"{d[4]}\" classification=\"{d[3]}\" batch=\"{d[5]}\">\n{d[2]}\n</deviation>\n\n"
                     f"<investigation>\nImpact: {d[8]}\nRoot cause and correction: {d[9]}\nCAPA decision: {d[10]}\n</investigation>")
    past_text = "\n".join(
        f"- {p[0]}, raised {p[1]}, {p[3]}: {p[2]}. Cause recorded: {p[4] or 'none'}. {p[5] or ''} "
        f"{'CAPA: ' + p[6] + ' (effectiveness check: ' + (p[7] or 'not recorded') + ')' if p[6] else 'No CAPA.'} Linked because: {'; '.join(p[8])}."
        for p in past) or "None found."
    batch_text = ", ".join(f"{b[0]} ({b[1]})" for b in batches) or "None found."
    context = (f"<site_context>\n<related_past_deviations>\n{past_text}\n</related_past_deviations>\n"
               f"<other_batches_sharing_a_material_lot_at_this_step>\n{batch_text}\n</other_batches_sharing_a_material_lot_at_this_step>\n</site_context>")
    library = "<fda_findings>\n" + "\n".join(
        f"<finding id=\"{p[0]}\">\nWhat failed: {p[1]}\nFDA's criticism: {p[2] or 'Not stated.'}\nFDA's words: {p[3]}\n</finding>" for p in precedents) + "\n</fda_findings>"
    return {"investigation": investigation, "context": context, "library": library, "known": {p[0] for p in precedents}}


def evaluate(system: str, material: dict, with_context: bool) -> list[dict]:
    global spent
    parts = [material["investigation"]] + ([material["context"]] if with_context else []) + [material["library"]]
    with client.beta.messages.stream(
        model=MODEL, max_tokens=16000, system=system, messages=[{"role": "user", "content": "\n\n".join(parts)}],
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
        betas=["server-side-fallback-2026-07-01"], fallbacks="default",
    ) as stream:
        message = stream.get_final_message()
    if message.stop_reason != "end_turn":
        raise RuntimeError(f"request stopped with {message.stop_reason}")
    spent += (message.usage.input_tokens * PRICE[0] + message.usage.output_tokens * PRICE[1]) / 1_000_000
    found = json.loads(next(b.text for b in message.content if b.type == "text"))["findings"]
    return [f for f in found if f["finding_id"] in material["known"]][:3]


def main() -> None:
    global client
    parser = argparse.ArgumentParser()
    parser.add_argument("--one-offs", type=int, default=40)
    args = parser.parse_args()
    load_env()
    client = anthropic.Anthropic(max_retries=4)
    system = (ROOT / "prompts" / "evaluator.md").read_text(encoding="utf-8")
    key = json.loads((SITE / "answer_key.json").read_text(encoding="utf-8"))
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        closed = {r[0]: r[1] for r in conn.execute("select id, raised_at from deviations where state = 'Closed'").fetchall()}
        planted = {d for p in key["problems"] for d in p["deviations"]}
        speak = []
        for p in key["problems"]:
            in_order = sorted((d for d in p["deviations"] if d in closed), key=lambda x: closed[x])
            speak += in_order[2:]                                  # third occurrence onwards
        sampled = random.Random(SEED).sample(sorted(d for d in closed if d not in planted), args.one_offs)
        facts = {d["id"]: d for d in json.loads((SITE / "deviations.json").read_text(encoding="utf-8"))}

        def repeats_an_earlier_one(i: str) -> bool:
            x = facts[i]
            return any(y["id"] != i and y["raised_at"] < x["raised_at"] and y["step"] == x["step"] and y["equipment_id"] == x["equipment_id"]
                       and y["facts"]["stated_cause"] == x["facts"]["stated_cause"] for y in facts.values())

        speak += [d for d in sampled if repeats_an_earlier_one(d)]
        silent = [d for d in sampled if not repeats_an_earlier_one(d)]
        cases = [(d, "should speak") for d in speak] + [(d, "should stay silent") for d in silent]
        print(f"{len(speak)} should speak, {len(silent)} should stay silent")
        materials = {d: gather(conn, d) for d, _ in cases}

    def run(case):
        d, expected = case
        try:
            return {"id": d, "expected": expected,
                    "with_context": evaluate(system, materials[d], True), "without_context": evaluate(system, materials[d], False)}
        except Exception as e:
            print(f"  failed {d}: {e}")
            return None

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = [r for r in pool.map(run, cases) if r]
    OUT.write_text(json.dumps(results, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for arm in ("with_context", "without_context"):
        spoke = {e: sum(bool(r[arm]) for r in results if r["expected"] == e) for e in ("should speak", "should stay silent")}
        total = {e: sum(r["expected"] == e for r in results) for e in spoke}
        print(f"{arm:16} spoke on {spoke['should speak']} of {total['should speak']} that should speak, "
              f"and on {spoke['should stay silent']} of {total['should stay silent']} that should stay silent")
    print(f"spent ${spent:.2f}")


if __name__ == "__main__":
    main()
