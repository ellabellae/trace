"""Give every simulated deviation a short title for the queue.

One request to the Claude API turns each existing description into a title of
a few words. No facts are added: the title only names what the description
already says. The titles are written to a file and, with --apply, set on the
rows already in the database without reloading the site.

Reads   data/site/deviations.json
Writes  data/site/deviation_titles.json   {deviation id: title}

Usage:
  python pipeline/site/write_titles.py            write the file
  python pipeline/site/write_titles.py --apply    also set deviations.title in the database
"""

from __future__ import annotations

import json
import os
import sys

import anthropic
import psycopg

from load_site import SITE, load_env, read

MODEL = "claude-sonnet-5-5"
OUT = SITE / "deviation_titles.json"
SCHEMA = {
    "type": "object",
    "properties": {"titles": {"type": "array", "items": {
        "type": "object", "properties": {"id": {"type": "string"}, "title": {"type": "string"}},
        "required": ["id", "title"], "additionalProperties": False}}},
    "required": ["titles"], "additionalProperties": False,
}
INSTRUCTIONS = """You write short titles for deviation records at a sterile fill-finish plant, for a queue that engineers scan.

For each record, write a title of 3 to 8 words that names what was observed and where, using only what the description and the listed equipment say. Examples: "Low fill weight on filling line", "Visible particulates at inspection", "Late second-person verification, compounding".

Rules: sentence case, no full stop, no record or batch numbers, no cause, no severity words. Records describing the same kind of event may have similar titles; do not force them to differ and do not make them identical on purpose."""


def write_titles() -> dict[str, str]:
    deviations = read("deviations")
    rows = [{"id": d["id"], "description": d["description"], "equipment": d["equipment_id"], "step": d["step"]} for d in deviations]
    client = anthropic.Anthropic(max_retries=4)
    with client.beta.messages.stream(
        model=MODEL, max_tokens=32000, system=INSTRUCTIONS,
        messages=[{"role": "user", "content": "Write a title for each record.\n\n" + json.dumps(rows, ensure_ascii=False, indent=1)}],
        output_config={"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
        betas=["server-side-fallback-2026-07-01"], fallbacks="default",
    ) as stream:
        message = stream.get_final_message()
    if message.stop_reason != "end_turn":
        sys.exit(f"request stopped with {message.stop_reason}")
    text = next(b.text for b in message.content if b.type == "text")
    titles = {t["id"]: t["title"].strip() for t in json.loads(text)["titles"]}
    missing = [d["id"] for d in deviations if d["id"] not in titles]
    if missing:
        sys.exit(f"no title returned for {len(missing)} deviations: {missing[:5]}")
    cost = (message.usage.input_tokens * 2 + message.usage.output_tokens * 10) / 1_000_000
    print(f"{len(titles)} titles written, ${cost:.2f}")
    return titles


def main() -> None:
    load_env()
    if OUT.exists():
        titles = json.loads(OUT.read_text(encoding="utf-8"))
        print(f"{len(titles)} titles already in {OUT.name}")
    else:
        if not os.environ.get("ANTHROPIC_API_KEY"):
            sys.exit("ANTHROPIC_API_KEY is not set. Put it in .env at the repo root.")
        titles = write_titles()
        OUT.write_text(json.dumps(titles, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if "--apply" in sys.argv:
        with psycopg.connect(os.environ["DATABASE_URL"]) as conn, conn.cursor() as cur:
            cur.executemany("update deviations set title = %s where id = %s", [(t, i) for i, t in titles.items()])
            conn.commit()
            print("deviations with a title:", cur.execute("select count(*) from deviations where title is not null").fetchone()[0])


if __name__ == "__main__":
    main()
