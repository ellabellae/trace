# Extracting findings from a warning letter

You are given FDA warning letters as JSON files in `data/fda/letters/`. Each has a `slug` and a `text` field. For each letter you are assigned, write one file `data/fda/findings/<slug>.json`. Do not edit any other file.

## What a finding is

A finding is one distinct CGMP failure FDA describes at the firm. A numbered violation in a letter often contains several findings (for example, three separate failed investigations under one 211.192 violation). Split them. Skip boilerplate: the opening paragraphs, the legal conclusion, consultant recommendations, and the closing instructions.

Skip findings that are not about drug manufacturing practice (for example unapproved-drug or misbranding charges).

## Output format

```json
{
  "slug": "<the letter's slug>",
  "findings": [
    {
      "violation_number": 1,
      "rules_cited": ["21 CFR 211.192"],
      "what_failed": "One or two sentences, in your own words, on what went wrong.",
      "firm_response": "What the firm said or did about it, or null.",
      "fda_criticism": "Why FDA judged the firm's handling or response inadequate, or null.",
      "fda_requested": "What FDA asked the firm to provide or do for this finding, or null.",
      "failure_quote": "A passage copied exactly from the letter that states the failure.",
      "criticism_quote": "A passage copied exactly from the letter that states FDA's criticism, or null."
    }
  ]
}
```

## Rules

1. **Quotes are copied, never written.** `failure_quote` and `criticism_quote` must appear in the letter's `text` character for character, including redaction marks such as `(b)(4)`. Take one or two full sentences, 60 to 400 characters. Do not join passages with an ellipsis, do not fix typos, do not change punctuation. A script checks every quote; a finding whose quote is not found is rejected.
2. **Unknown stays unknown.** If the letter does not state the firm's response or FDA's criticism for a finding, use `null`. Never infer or fill in what probably happened.
3. **Rules cited** are written as `21 CFR 211.192` or `21 CFR 211.22(d)`, taken from the violation the finding sits under. If the letter cites the statute only (for API firms, section 501(a)(2)(B)), write `FD&C Act 501(a)(2)(B)`.
4. **Summaries are plain and specific.** Name the kind of failure (media fill failure, out-of-specification result, missing cleaning validation). Do not name individual people.
5. **Same instructions for every letter.** Do not summarise a letter from memory of similar letters; read each one.
6. If a letter has no drug manufacturing findings, write `"findings": []`.

When you finish, report only: how many letters you processed, how many findings you wrote, and the slugs of any letter you could not process and why.
