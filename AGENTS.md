# Working rules

These rules are for everyone who changes Scene: people, and coding agents working for them. They
come from the constitution (`.specify/memory/constitution.md`). How to set up, open a pull
request, and get it reviewed is in [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Code

1. Tests first. Write the test, run it, and see it fail. Then write the code. A task is not done
   while any of its tests fail. A bug fix starts with a test that reproduces the bug.
2. Passing tests are not the whole check. Run the change for real, in the browser or against a
   running server, before you call it done.
3. The contracts in `specs/001-writing-workspace/contracts/` and
   `specs/001-writing-workspace/data-model.md` are the agreement between the server, the web
   client, and the packages. Implement them exactly. If one is wrong or impossible, say so and
   change the contract in the same pull request; do not quietly diverge.
4. `DESIGN.md` is the source of truth for how the interface looks and behaves. If the code and
   `DESIGN.md` disagree, one of them is a bug. Change `DESIGN.md` first, then the code.
5. TypeScript in strict mode. No `any` unless a library forces it. Tabs for indentation and
   double quotes; Biome enforces both (`bunx biome check --write <folder>`).
6. Comments only where the logic is not obvious. No comments that restate the code.
7. No feature flags, no abstractions with one caller, no dead code. Build what the spec asks for.
8. Never put secrets in code. Configuration comes from the environment; `.env.example` lists
   every name the server reads.
9. No attribution to any AI tool anywhere: not in code, comments, docs, commit messages, or
   metadata.

## Dependencies

Add a dependency with `bun add <package>` from inside the workspace that needs it (for example
`apps/web`). Every new dependency needs a reason in the pull request, and a licence that can be
combined with AGPL-3.0: MIT, Apache-2.0, BSD, ISC, and MPL-2.0 are fine. Name the licence in the
pull request. Read the installed package's own docs or types before you use its API; do not
write library calls from memory.

## Writing

This applies to docs, comments, commit messages, and text in the interface.

- Plain language. Short sentences are fine. Real commands and real output, not descriptions of
  what might happen.
- Each doc is one kind: tutorial, how-to, reference, or explanation. Do not mix them.
- No em dashes. Straight quotes. No emoji.
- None of these words: crucial, pivotal, vital, groundbreaking, comprehensive, robust, seamless,
  cutting-edge, leverage, utilize, facilitate, vibrant, stunning.
- No filler ("it is important to note that", "in order to") and no promotional tone.
- When you delete files, update the file tree in `readme.md` in the same change.

## Commits

Small commits with plain messages that say what changed. Every commit is signed off
(`git commit -s`); see [`CONTRIBUTING.md`](CONTRIBUTING.md#sign-off) for what that means.

## Before you finish

Run these from the repository root and read the output:

```bash
bun run check   # Biome lint and format check, then TypeScript in every workspace
bun run test    # Vitest in every workspace
bun run e2e     # Playwright end-to-end suite
```

Report the commands you ran and their real results. List anything you did not finish and
anything you could not verify. Do not report something as working unless you ran it.
