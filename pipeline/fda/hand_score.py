"""Hand-score the held-out test, and compare the hand scores with the model judge.

  python pipeline/fda/hand_score.py sheet
      Writes data/fda/held_out_scoring.html: one card per case showing the
      neutral account, FDA's actual criticism and the evaluator's challenges.
      The model judge's verdict is not shown. Open it in a browser, score each
      case, then press "Download my scores".

  python pipeline/fda/hand_score.py compare <path to held_out_my_scores.json>
      Prints the hand-scored result, how often the model judge agreed, and
      Cohen's kappa (agreement beyond chance; above 0.6 is usually called
      substantial). Saves the hand scores to data/fda/held_out_hand_scores.json.
"""

from __future__ import annotations

import html
import json
import sys
from collections import Counter
from pathlib import Path

FDA = Path(__file__).resolve().parents[2] / "data" / "fda"
VERDICTS = ("match", "partial", "none")

PAGE = """<!doctype html><meta charset="utf-8"><title>Held-out test: hand scoring</title>
<style>
body{font:15px/1.5 system-ui,sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem;color:#1a1a1a}
.card{border:1px solid #ccc;border-radius:8px;padding:1rem 1.2rem;margin:1.2rem 0}
.card.done{border-color:#2a7;background:#f6fbf8}
h3{margin:.2rem 0 .6rem;font-size:14px;color:#555} h4{margin:.9rem 0 .2rem;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:#666}
.fda{background:#fff7e0;padding:.5rem .7rem;border-radius:6px} ol{margin:.2rem 0;padding-left:1.3rem}
button{font:inherit;padding:.35rem .9rem;margin:.6rem .4rem 0 0;border:1px solid #888;border-radius:6px;background:#fff;cursor:pointer}
button.on{background:#1a1a1a;color:#fff} #bar{position:sticky;top:0;background:#fff;padding:.6rem 0;border-bottom:1px solid #ddd}
</style>
<h1>Held-out test: hand scoring</h1>
<p>For each case: did the evaluator, which never saw FDA's criticism, raise the gap FDA raised?</p>
<ul><li><b>Match</b>: at least one challenge makes substantially the same point as FDA's main criticism.</li>
<li><b>Partial</b>: a challenge touches the same area but misses FDA's main point.</li>
<li><b>None</b>: no challenge relates to FDA's criticism.</li></ul>
<p>Be strict: a generic challenge does not match a specific criticism. Scores are kept in this browser as you go.</p>
<div id="bar"><span id="count"></span> <button onclick="save()">Download my scores</button></div>
<div id="cases"></div>
<script>
const CASES = __CASES__;
const KEY = "held_out_scores"; let scores = JSON.parse(localStorage.getItem(KEY) || "{}");
function esc(s){const d=document.createElement("div");d.textContent=s;return d.innerHTML}
function draw(){
  document.getElementById("cases").innerHTML = CASES.map((c,i)=>`<div class="card ${scores[c.id]?"done":""}">
   <h3>Case ${i+1} of ${CASES.length} · ${esc(c.id)}</h3>
   <h4>What happened and what the firm did</h4><div>${esc(c.account)}</div>
   <h4>FDA's actual criticism (hidden from the evaluator)</h4><div class="fda">${esc(c.criticism)}${c.quote?`<br><i>"${esc(c.quote)}"</i>`:""}</div>
   <h4>The evaluator's challenges</h4>${c.challenges.length?`<ol>${c.challenges.map(g=>`<li>${esc(g)}</li>`).join("")}</ol>`:"<div>None raised.</div>"}
   ${["match","partial","none"].map(v=>`<button class="${scores[c.id]===v?"on":""}" onclick="set('${c.id}','${v}')">${v[0].toUpperCase()+v.slice(1)}</button>`).join("")}
  </div>`).join("");
  document.getElementById("count").textContent = Object.keys(scores).length + " of " + CASES.length + " scored";
}
function set(id,v){const y=scrollY;scores[id]=v;localStorage.setItem(KEY,JSON.stringify(scores));draw();scrollTo(0,y)}
function save(){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(scores,null,1)],{type:"application/json"}));a.download="held_out_my_scores.json";a.click()}
draw();
</script>
"""


def sheet() -> None:
    results = json.loads((FDA / "held_out_results.json").read_text(encoding="utf-8"))
    cases = [{"id": r["finding_id"], "account": r["account"], "criticism": r["fda_criticism"], "quote": r["criticism_quote"],
              "challenges": [c["gap"] for c in r["with_library"]["challenges"]]} for r in results]
    out = FDA / "held_out_scoring.html"
    out.write_text(PAGE.replace("__CASES__", json.dumps(cases, ensure_ascii=False).replace("</", "<\\/")), encoding="utf-8")
    print(f"{len(cases)} cases written to {out}")


def compare(path: str) -> None:
    mine = json.loads(Path(path).expanduser().read_text(encoding="utf-8"))
    judge = {r["finding_id"]: r["with_library"]["verdict"] for r in json.loads((FDA / "held_out_results.json").read_text(encoding="utf-8"))}
    scored = [i for i in judge if mine.get(i) in VERDICTS]
    if not scored:
        sys.exit("No scores found in that file.")
    (FDA / "held_out_hand_scores.json").write_text(json.dumps({i: mine[i] for i in scored}, indent=1) + "\n", encoding="utf-8")
    n = len(scored)
    hand, model = Counter(mine[i] for i in scored), Counter(judge[i] for i in scored)
    print(f"hand-scored {n} of {len(judge)} cases")
    print("by hand:     ", {v: hand[v] for v in VERDICTS})
    print("model judge: ", {v: model[v] for v in VERDICTS})
    agree = sum(mine[i] == judge[i] for i in scored) / n
    chance = sum(hand[v] * model[v] for v in VERDICTS) / n ** 2
    kappa = (agree - chance) / (1 - chance) if chance < 1 else 1.0
    print(f"same verdict: {agree:.0%}   Cohen's kappa: {kappa:.2f}")
    for i in scored:
        if mine[i] != judge[i]:
            print(f"  differs: {i}  by hand {mine[i]}, judge {judge[i]}")


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "sheet":
        sheet()
    elif len(sys.argv) == 3 and sys.argv[1] == "compare":
        compare(sys.argv[2])
    else:
        sys.exit(__doc__)
