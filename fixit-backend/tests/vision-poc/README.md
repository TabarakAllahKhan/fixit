# Groq Vision sticker OCR — proof of concept

Evaluation only; nothing here is imported by the application. The evaluated prompt, schema, validation and image
preparation now live in `src/services/sticker-vision.ts`, which these scripts import. `POST /ocr/sticker` uses Groq
Vision first only when `OCR_STICKER_PROVIDER=groq` (default `tesseract`); see `CONTEXT.md` §7.2. The application
is stricter than the POC validation below: it never prefills a model number.

Model: `qwen/qwen3.8-27b` (**Preview**), strict JSON Schema, one image per request, no retries, 30 s timeout.

## Run (from `fixit-backend/`)

```powershell
npx vitest run tests/vision-poc                     # offline, mocked responses
npx tsx tests/vision-poc/groq-sticker-poc.ts        # dry run, no network
```

**The budget is used up: all 9 authorized requests were sent on 2026-12-12**, one per fixture (2, then 7). The live
command (`--live --authorize-nine-total`, key from the terminal or `npx tsx --env-file=.env …`) now sends nothing.
The script never loads `.env` itself. Requests are sequential, at least 120 s apart, and stop at the first failure or
wrong value that passes validation.

State is in `results/state.json`, written before each request, so a crash counts against the budget. Do not delete it:
that resets the budget and needs new authorization. Records are `results/request-N.json` (git-ignored);
`--summary` recomputes the metrics from them.

## Live results (2026-12-12, local)

| Over 9 images | Brand (7 readable) | Model (7 readable) |
| --- | --- | --- |
| Exact, confirmed | 5 | 7 |
| Exact, unconfirmed (Kenwood) | 2 | 0 |
| Wrong or missed | 0 | 0 |

Both unreadable images returned null for both fields. No false positives. Median latency 1.05 s (0.63–2.71), 15,934
input and 620 output tokens, about $0.015 in total. Tesseract on Render (`4c51619`) read the brand on 2 of 7 and the
model on 1 of 7.

## Dataset

9 images, 7 physical stickers (Samsung, Dawlance, TCL ×3, Kenwood ×2; all but Samsung are air conditioners), 1 image
derived from the Samsung one (blur), 1 synthetic (noise). No byte duplicates, no unlabelled images. Ground truth and
its source are in `expected.json`. Images are git-ignored, so the two file checks are skipped where they are absent.

## Validation

A value is `CONFIRMED` only when it appears as a whole token in the model's quoted evidence, is marked clearly legible,
is not a specification, serial-like or generic string, and (brand) is on the reviewed list or (model) follows a model
label with no alternatives. Otherwise it is `UNCERTAIN` or `REJECTED`. Kenwood is not on the reviewed list, so its
brand can never be `CONFIRMED` here.

## Limitations

- The evidence text comes from the same model as the value. Grounding catches inconsistency, **not** a confident
  misread.
- Mocked tests prove the pipeline, not the model's accuracy. Two live requests say nothing about real-world accuracy.
- Image preparation is not Render's Tesseract pipeline; local latency is not comparable with Render latency.
- A serial-like rule (7 or more digits in a row) could reject a legitimate model.
- Groq Preview status and its data-protection terms are unresolved for production.
