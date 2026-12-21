# Contributing to Scene

Thanks for looking. This guide is the how-to for getting a change into Scene: set up, pick
something, make the change, and get it reviewed. The rules every change follows are in
[`AGENTS.md`](AGENTS.md); this file tells you how to meet them.

Everyone here follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Get set up

You need Bun 1.4 and Node 26. Bun installs packages and runs the scripts; Node runs the server.
No database, no Docker, no accounts.

```bash
git clone https://github.com/govindup63/scene.git
cd scene
bun install
bun run dev
```

Open http://localhost:5173 and sign up. The first account on your local instance becomes its
admin. Your local data goes to `apps/server/data/`; delete that folder to start over.

Then check that the checks pass before you change anything:

```bash
bun run check
bun run test
```

[`docs/development.md`](docs/development.md) has the details: other ports, running one test,
end-to-end tests, migrations, and the problems people run into.

## Find something to work on

- Issues labelled `good first issue` are small and self-contained, and say where in the code to
  start.
- Issues labelled `help wanted` are ones the maintainer would like someone else to take.
- [`docs/roadmap.md`](docs/roadmap.md) says what is planned next and what is known to be missing.

Comment on the issue before you start, so two people do not build the same thing. If you want to
work on something that has no issue, open one first (see below).

## How work is specified here

Scene is built with [Spec Kit](https://github.com/github/spec-kit). A feature goes through four
written steps before code:

1. The constitution, [`.specify/memory/constitution.md`](.specify/memory/constitution.md): the
   principles every change is checked against. Read it once; it is short.
2. A spec: user stories and requirements, for example
   [`specs/001-writing-workspace/spec.md`](specs/001-writing-workspace/spec.md).
3. A plan: the technical decisions and why
   ([`plan.md`](specs/001-writing-workspace/plan.md),
   [`research.md`](specs/001-writing-workspace/research.md),
   [`data-model.md`](specs/001-writing-workspace/data-model.md), and
   [`contracts/`](specs/001-writing-workspace/contracts/)).
4. Tasks: an ordered list, tests before code
   ([`tasks.md`](specs/001-writing-workspace/tasks.md)).

Anything visual also follows [`DESIGN.md`](DESIGN.md): colours, type, spacing, components, and
motion are all written down there.

### Does my change need a spec?

It needs a spec when it adds something a writer would notice as new: a new feature, a new screen,
a new kind of item on the Desk, a change to who can do what. Open a feature request first. The
maintainer decides with you whether it fits the constitution, and the spec is written and agreed
before the code. The templates are in `.specify/templates/`.

It does not need a spec when it is:

- a bug fix, where the existing spec already says what should happen;
- a change the current spec or `DESIGN.md` already describes but the code does not do yet;
- docs, tests, tooling, or a dependency update;
- a refactor with no change in behaviour.

Those go straight to a pull request. If the change makes a contract or `DESIGN.md` wrong, update
them in the same pull request.

## What a pull request needs

1. Tests written first. Write the test, run it, and see it fail before you write the code. For a
   bug, the first commit can be the failing test. Say in the pull request which tests you added
   and that you saw them fail.
2. These pass, from the repository root:

   ```bash
   bun run check   # Biome lint and format check, then TypeScript in every workspace
   bun run test    # Vitest in every workspace
   bun run e2e     # Playwright end-to-end suite in Chromium
   ```

   CI runs the same three commands on every pull request that changes code, and builds the
   Docker image when something the image is built from changes.
3. You ran the change for real, in the browser or against a running server, and say what you
   did.
4. Interface changes match `DESIGN.md`, and the pull request has before and after screenshots in
   the light and the dark theme.
5. No new dependency without a reason. Say why you need it, why something already in the
   project does not do the job, and its licence. The licence has to be one that can be combined
   with AGPL-3.0 (MIT, Apache-2.0, BSD, ISC, and MPL-2.0 are fine).
6. Every commit is signed off (see below). A CI check fails the pull request if one is not.

The pull request template has this list as checkboxes.

## Commits

Keep commits small and the messages plain: say what changed, in the imperative, and why if it is
not obvious. For example:

```text
Keep the scene list in sync after a Fountain import
```

Not "fix stuff", and not a paragraph of adjectives. Rebase on `main` rather than merging `main`
into your branch.

### Sign-off

Scene uses the [Developer Certificate of Origin](https://developercertificate.org/) (DCO), not a
contributor licence agreement. Every commit carries a line like this at the end of its message:

```text
Signed-off-by: Your Name <you@example.com>
```

`git commit -s` adds it for you, using the name and email in your git config. By signing off you
certify that you wrote the change, or otherwise have the right to submit it under the project's
open source licence, and that you understand the contribution and your sign-off are recorded in
public. You keep the copyright on what you wrote; you license it to everyone under AGPL-3.0, like
the rest of Scene. The full text is in [`DCO`](DCO).

If you forgot, sign off the commits on your branch and push again:

```bash
git rebase --signoff main
git push --force-with-lease
```

## Review

The maintainer reviews every pull request. Here is what to expect:

- A first response within a week. Scene has one maintainer right now, so it can take longer; a
  polite ping on the pull request after a week is fine.
- Review comments are about the change, against the constitution, the spec, `DESIGN.md`, and
  `AGENTS.md`. If you disagree with one, say so and say why.
- Push fixes as new commits while the review is open, so the reviewer can see what changed.
- The maintainer merges once CI passes and the review is approved.

A pull request that adds a feature with no agreed spec will be asked to start with an issue
instead. That is not a rejection of the idea.

## Report a bug

Open an issue with the "Bug report" form. It asks what happened, what you expected, the steps,
the version or commit, how Scene is hosted, and the browser. If you run Scene with Docker,
`docker compose logs app` usually shows the error.

Security problems do not go in a public issue. See [`SECURITY.md`](SECURITY.md).

## Propose a feature

Open an issue with the "Feature request" form. Start with the problem you hit while writing, not
the solution. Scene turns down features that do not make writing or rewriting a script easier
(constitution, principle I), so a clear problem is the strongest case for an idea.

Questions that are not bugs or feature requests go to
[Discussions](https://github.com/govindup63/scene/discussions).
