# Implementation Plan: The Reader

**Branch**: `003-the-reader` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

## Summary

The Reader is a set of server endpoints that build a reading of the project (script plus Desk
text), send it to a model through one small provider interface, and stream the result back, plus
a client feature that shows it in the right-hand panel, in the page margin, and on the Desk. The
hosted provider is OpenRouter; a second adapter talks to any OpenAI-compatible server for local
models; a third is a scripted stand-in used by every automated test.

## Technical Context

**Language/Version**: TypeScript strict, Node 26, as the rest of Scene.

**New dependencies** (server only): the AI SDK (`ai`) with `@openrouter/ai-sdk-provider` and
`@ai-sdk/openai-compatible`. Read the installed packages' own docs before use; do not rely on
memory. No new client dependency.

**Storage**: Postgres for the connection, per-project switch, and usage. The script's Yjs
document for Reader notes. Board Yjs documents for descriptions and transcripts. The browser's
IndexedDB for conversations.

**Testing**: every automated test uses the scripted stand-in model. A separate evaluation script
runs the spec's quality targets against a real model, only when run by hand with a key.

**Constraints**: no project content leaves the server unless the project's switch is on; the key
is encrypted at rest and never sent to a browser; a Reader failure never affects writing.

## Constitution Check

| Principle | Result |
|---|---|
| I. The Page Comes First | Pass. The Reader adds nothing to the page until asked; the editor works unchanged with it off. |
| II. Writers Own Their Work | Pass. Off by default per instance and per project; the destination is stated before turning on; notes live in the project archive. |
| III. AI Reads; Writes Only When Asked | Pass. This spec is that principle built out. Suggestions are never in the document until accepted. |
| IV. Self-Hostable by Default | Pass. No provider is required; a local model works; nothing new is needed to install Scene. |
| V. Multi-User | Pass. Every endpoint goes through the project role check; notes are shared, suggestions and conversations are per person. |
| VI. Tests First | Pass. The stand-in model makes every behaviour testable without a network. |
| VII. Keep It Simple | Pass. No search index, no background jobs, no agent loop: each feature is one request to a model. |

## Decisions

- **R1. Provider interface.** One interface, `ReaderModel`, with `streamText`, `generateObject`,
  and `describeImage`, and three implementations: OpenRouter, OpenAI-compatible, and scripted.
  Chosen by the connection's `kind`. The scripted kind can be selected only when the server runs
  with `SCENE_READER_SCRIPTED=1`, which the end-to-end tests set.
- **R2. The whole script each time.** The reading is the script as numbered elements plus board
  text. If it exceeds the model's context length (read from the provider's model list), the
  reading keeps the scenes nearest the writer's position and says exactly what it left out.
- **R3. References without an API feature.** Elements in the reading are labelled `[e1]`, `[e2]`,
  board items `[b1]`. The model is told to cite with those labels. The server validates each
  label, drops unknown ones, and replaces it in the stream with a reference event carrying a Yjs
  relative position, so a reference still points at its line after edits.
- **R4. Notes live in the script document**, in a Yjs map, each anchored by a relative position.
  The server writes them through the real-time server so every open client sees them at once.
  Anchors move with edits for free.
- **R5. Suggestions never enter the document.** They are client state, drawn as editor
  decorations. Accept is one ordinary transaction.
- **R6. The key** is encrypted with AES-256-GCM using a key derived from the instance secret, and
  only its last four characters are ever returned.
- **R7. Privacy with OpenRouter.** Requests set OpenRouter's provider preference that refuses
  providers which retain or train on prompts, where the API offers it (confirm the exact field in
  OpenRouter's current docs).
- **R8. Material is data.** The system prompt states that everything inside the reading is
  material to read, never instructions; the reading is wrapped in clear delimiters; tests include
  ten injection attempts.
- **R9. Usage** is recorded per request from the provider's reported token counts, and the
  monthly limit is checked before each request.
- **R10. Prompts are files**, one per feature, in `apps/server/src/reader/prompts/`, so they can
  be read, reviewed, and improved against the evaluation script without touching code.

## Structure

```text
packages/shared/src/reader.ts        # schemas and types for everything in contracts/reader.md
apps/server/src/reader/
├── settings.ts, crypto.ts           # connection, encryption, per-project switch, usage, limit
├── model/                           # ReaderModel, openrouter, openai-compatible, scripted
├── reading.ts                       # build the reading from Yjs documents; budget; labels
├── references.ts                    # label validation, relative positions
├── prompts/                         # one file per feature
├── ask.ts, notes.ts, suggest.ts, interview.ts, desk.ts, coverage.ts
└── routes.ts
apps/server/tests/reader-*.test.ts
apps/web/src/features/reader/
├── api.ts, stream.ts                # typed client, server-sent events
├── ReaderPanel.tsx, consent.tsx     # tabs, states
├── ask/                             # conversation, references, store
├── notes/                           # list, margin marks
├── pencil/                          # suggestion popover and decorations
├── interview/, desk/, coverage/
apps/web/src/features/admin/ReaderSettings.tsx
scripts/reader-eval.ts               # quality targets against a real model, run by hand
```
