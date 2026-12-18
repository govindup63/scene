# Rules for anyone building Scene

Read these before writing code. They come from the project owner and the constitution
(`.specify/memory/constitution.md`).

1. Tests first. Write the test, run it, see it fail, then write the code. A task is not done while
   any of its tests fail.
2. Stay in the folders your brief gives you. Other people are working in the other folders at the
   same time. If you need a change elsewhere, say so in your final report instead of making it.
3. The contracts in `specs/001-writing-workspace/contracts/` and `data-model.md` are the agreement
   between workspaces. Implement them exactly. If one is wrong or impossible, stop and report it;
   do not quietly diverge.
4. Add dependencies with `bun add <pkg>` from inside your own workspace folder. If the install
   fails because another install is running, wait a few seconds and retry. Only add dependencies
   named in `plan.md`, or small ones with an MIT, Apache-2.0, BSD, or ISC licence that you name in
   your report. Read the installed package's own docs or types before using an API; do not rely
   on memory for library APIs.
5. TypeScript strict. No `any` unless a library forces it. Tabs for indentation, double quotes
   (Biome enforces this; run `bunx biome check --write <your folder>` before finishing).
6. Comments only where the logic is not obvious. No comments that restate the code. No
   attribution to any AI tool anywhere, in code, comments, docs, or metadata.
7. No em dashes in any prose (docs, comments, UI text). Plain language. None of these words:
   crucial, robust, seamless, comprehensive, leverage, utilize, facilitate.
8. No feature flags, no speculative abstractions, no dead code.
9. Never put secrets in code. Config comes from the environment (`.env.example` lists the names).
10. Do not run `git commit`, `git add`, or any git command that changes state.
11. Do not start Docker. The Docker daemon is not running on this machine.
12. Before you finish: run your workspace's `bun run test` and `bun run typecheck`, and
    `bunx biome check <your folder>`. Your final report must state the exact commands you ran and
    their real results, list any task you did not finish, and list anything you could not verify.
    Do not report something as working unless you ran it.
