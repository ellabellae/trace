"""Test the evaluator on real FDA letters it has never seen.

Twenty warning letters citing 21 CFR 211.192 were held out of the findings
library. Each of their findings records what happened, how the firm responded,
and what FDA said was wrong with that response. The test asks: given only what
happened and what the firm did, does the evaluator raise the gap FDA raised?

Four steps per held-out finding:
  1. Neutral account. The extracted "what failed" text already states FDA's
     criticism, so a model rewrites it and the firm's response as the firm's
     own account: the event, the cause the firm gave, what it did. Anything FDA
     said was missing is removed.
  2. Retrieve. precedents_for_text returns the closest findings from the
     library (which excludes all held-out letters).
  3. Evaluate, twice: once with those precedents, once with none (Claude alone),
     to show what the library adds.
  4. Judge. A model compares each set of challenges with FDA's actual
     criticism: match, partial or none. It is not told which run it is judging.

Limits: the account in step 1 is written by a model that saw FDA's criticism,
so some leakage may remain; the firm's response is FDA's summary of it, not the
firm's own document; the judge is a model, so read the saved cases yourself.

Reads   data/fda/held_out.json, data/fda/findings_verified.jsonl, the database
Writes  data/fda/held_out_results.json and the table held_out_results

Usage:
  python pipeline/fda/held_out_test.py [--limit N]
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import anthropic
import psycopg
import requests
from psycopg.types.json import Jsonb

from load_supabase import load_env

ROOT = Path(__file__).resolve().parents[2]
FDA = ROOT / "data" / "fda"
OUT = FDA / "held_out_results.json"
EVALUATOR = "claude-opus-5-5"     # the model the app's evaluator uses
HELPER = "claude-sonnet-5-5"      # neutral account and judging
PRICES = {EVALUATOR: (4.00, 20.00), HELPER: (2.00, 10.00)}
PRECEDENTS = 8
MOST = 3
EMBED_FUNCTION = "bright-task"

NEUTRAL = """You are preparing a blind test. Below are two notes taken from an FDA warning letter: what failed at a drug manufacturer, and how the firm responded. The first note is written from FDA's point of view and says what the firm failed to do.

Rewrite them as the firm's own short investigation summary, as its investigator would have written it before FDA commented: what happened, the cause the firm identified if any, and what the firm did about it. 2 to 5 sentences.

Remove every statement of what was missing, inadequate, not done, not explained or not evaluated, and every judgement. Keep only events, the firm's stated conclusions and the firm's actions. Do not add facts. Refer to "the site", not the firm's name."""

EVALUATE = """You review a deviation investigation summary from a pharmaceutical manufacturing site before it goes to the quality unit for approval. Find where it has a weakness of the kind FDA criticises in investigations, so the investigator can close the gap now.

{precedent_rules}
- Be concrete about what in this summary makes the gap real. Do not invent facts.
- Raise at most {most} challenges, most serious first, each in one or two plain sentences. Raise none if the summary holds up."""
WITH = """You are given the summary and a small set of precedents. Each precedent is a finding from a real FDA warning letter to a different firm.
- Raise a challenge only where FDA's criticism of that firm would also apply to something specific in this summary. Each challenge must rest on exactly one precedent; give its id.
- A precedent is never evidence about this site. It can only prompt a question."""
WITHOUT = """You are given only the summary. Use your own knowledge of what FDA expects of an investigation under 21 CFR 211.192. Leave finding_id empty."""

JUDGE = """You are scoring a blind test. FDA criticised a firm's investigation; the criticism is given. A reviewer who had not seen that criticism raised some challenges about the same investigation.

Decide whether the reviewer raised the gap FDA raised:
- match: at least one challenge makes substantially the same point as FDA's main criticism.
- partial: a challenge touches the same area but misses FDA's main point, or covers only a minor part of it.
- none: no challenge relates to FDA's criticism, or there are no challenges.

Be strict. A generic challenge ("the root cause is not well supported") does not match a specific criticism unless it names the same gap."""

CHALLENGES = {"type": "object", "properties": {"challenges": {"type": "array", "items": {
    "type": "object", "properties": {"finding_id": {"type": "string"}, "gap": {"type": "string"}},
    "required": ["finding_id", "gap"], "additionalProperties": False}}},
    "required": ["challenges"], "additionalProperties": False}
VERDICT = {"type": "object", "properties": {"verdict": {"type": "string", "enum": ["match", "partial", "none"]},
                                             "reason": {"type": "string"}},
           "required": ["verdict", "reason"], "additionalProperties": False}

client: anthropic.Anthropic
spent = 0.0


def ask(model: str, system: str, user: str, schema: dict | None = None):
    global spent
    config: dict = {"effort": "medium"}
    if schema:
        config["format"] = {"type": "json_schema", "schema": schema}
    with client.beta.messages.stream(
        model=model, max_tokens=16000, system=system, messages=[{"role": "user", "content": user}],
        output_config=config, betas=["server-side-fallback-2026-07-01"], fallbacks="default",
    ) as stream:
        message = stream.get_final_message()
    if message.stop_reason != "end_turn":
        raise RuntimeError(f"request stopped with {message.stop_reason}")
    price = PRICES[model]
    spent += (message.usage.input_tokens * price[0] + message.usage.output_tokens * price[1]) / 1_000_000
    text = next(b.text for b in message.content if b.type == "text")
    return json.loads(text) if schema else text.strip()


def embed(text: str) -> list[float]:
    url = os.environ["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/") + f"/functions/v1/{EMBED_FUNCTION}"
    key = os.environ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]
    r = requests.post(url, json={"input": text}, headers={"Authorization": f"Bearer {key}", "apikey": key}, timeout=60)
    r.raise_for_status()
    return r.json()["embeddings"][0]


def precedents_for(account: str) -> list[dict]:
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        rows = conn.execute(
            """select f.id, l.firm, f.what_failed, f.fda_criticism, f.failure_quote
                 from precedents_for_text(%s, %s::vector, %s) p join findings f on f.id = p.finding_id
                 join letters l on l.id = f.letter_id order by p.score desc""",
            (account, str(embed(account)), PRECEDENTS)).fetchall()
    return [dict(zip(("id", "firm", "what_failed", "fda_criticism", "quote"), r)) for r in rows]


def judge(criticism: str, challenges: list[dict]) -> dict:
    if not challenges:
        return {"verdict": "none", "reason": "No challenges were raised."}
    listed = "\n".join(f"{i}. {c['gap']}" for i, c in enumerate(challenges, 1))
    return ask(HELPER, JUDGE, f"<fda_criticism>\n{criticism}\n</fda_criticism>\n\n<challenges>\n{listed}\n</challenges>", VERDICT)


def run(finding: dict) -> dict:
    account = ask(HELPER, NEUTRAL, f"<what_failed>\n{finding['what_failed']}\n</what_failed>\n\n<firm_response>\n{finding['firm_response']}\n</firm_response>")
    precedents = precedents_for(account)
    library = "\n".join(f"<precedent id=\"{p['id']}\">\nWhat failed: {p['what_failed']}\nFDA's criticism: {p['fda_criticism'] or 'Not stated.'}\nFDA's words: {p['quote']}\n</precedent>" for p in precedents)
    summary = f"<investigation_summary>\n{account}\n</investigation_summary>"
    known = {p["id"] for p in precedents}
    with_lib = ask(EVALUATOR, EVALUATE.format(precedent_rules=WITH, most=MOST),
                   f"{summary}\n\n<precedents>\n{library}\n</precedents>", CHALLENGES)["challenges"]
    with_lib = [c for c in with_lib if c["finding_id"] in known][:MOST]      # no precedent behind it: dropped
    alone = ask(EVALUATOR, EVALUATE.format(precedent_rules=WITHOUT, most=MOST), summary, CHALLENGES)["challenges"][:MOST]
    return {
        "finding_id": finding["id"], "letter_id": finding["slug"], "account": account,
        "fda_criticism": finding["fda_criticism"], "criticism_quote": finding.get("criticism_quote"),
        "precedents": [p["id"] for p in precedents],
        "with_library": {"challenges": with_lib, **judge(finding["fda_criticism"], with_lib)},
        "claude_alone": {"challenges": alone, **judge(finding["fda_criticism"], alone)},
    }


def main() -> None:
    global client
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int)
    args = parser.parse_args()
    load_env()
    client = anthropic.Anthropic(max_retries=4)
    held = set(json.loads((FDA / "held_out.json").read_text())["slugs"])
    findings = [json.loads(line) for line in (FDA / "findings_verified.jsonl").read_text().splitlines()]
    cases = [f for f in findings if f["slug"] in held and any("211.192" in r for r in f["rules_cited"])
             and f["firm_response"] and f["fda_criticism"]]
    done = {r["finding_id"]: r for r in json.loads(OUT.read_text())} if OUT.exists() else {}
    todo = [f for f in cases if f["id"] not in done][: args.limit]
    print(f"{len(cases)} held-out findings with a firm response and FDA criticism; {len(todo)} to run")

    def safe(f):
        try:
            return run(f)
        except Exception as e:      # one failed case must not lose the rest
            print(f"  failed {f['id']}: {e}")
            return None

    with ThreadPoolExecutor(max_workers=4) as pool:
        for i, result in enumerate(pool.map(safe, todo), 1):
            if result:
                done[result["finding_id"]] = result
                OUT.write_text(json.dumps(list(done.values()), ensure_ascii=False, indent=1) + "\n")
            print(f"  {i}/{len(todo)}  ${spent:.2f}")

    results = list(done.values())
    for arm in ("with_library", "claude_alone"):
        counts = {v: sum(r[arm]["verdict"] == v for r in results) for v in ("match", "partial", "none")}
        print(f"{arm:13} of {len(results)}: {counts}")
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        conn.execute("""create table if not exists held_out_results (
            finding_id text primary key, letter_id text not null, account text not null, fda_criticism text not null,
            criticism_quote text, precedents text[] not null, with_library jsonb not null, claude_alone jsonb not null,
            run_at timestamptz not null default now())""")
        conn.execute("alter table held_out_results enable row level security")
        conn.execute('drop policy if exists "read held-out results" on held_out_results')
        conn.execute('create policy "read held-out results" on held_out_results for select using (true)')
        conn.cursor().executemany(
            """insert into held_out_results (finding_id, letter_id, account, fda_criticism, criticism_quote, precedents, with_library, claude_alone)
               values (%s,%s,%s,%s,%s,%s,%s,%s) on conflict (finding_id) do update set account = excluded.account,
               precedents = excluded.precedents, with_library = excluded.with_library, claude_alone = excluded.claude_alone, run_at = now()""",
            [(r["finding_id"], r["letter_id"], r["account"], r["fda_criticism"], r["criticism_quote"], r["precedents"],
              Jsonb(r["with_library"]), Jsonb(r["claude_alone"])) for r in results])
        conn.commit()
    print(f"saved {len(results)} results; spent ${spent:.2f}")


if __name__ == "__main__":
    main()
