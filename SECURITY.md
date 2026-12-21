# Security policy

## Supported versions

Scene is early (0.x) and has one maintainer. Security fixes go into `main` and into the next
release. Older releases do not get backported fixes; the fix for a self-hosted instance is to
upgrade (see [`docs/self-hosting.md`](docs/self-hosting.md#upgrade)).

| Version            | Gets security fixes |
| ------------------ | ------------------- |
| `main`             | yes                 |
| The latest release | yes                 |
| Anything older     | no                  |

## Report a vulnerability

Please do not open a public issue, pull request, or discussion for a security problem.

Report it privately on GitHub:

1. Go to the repository's Security tab.
2. Choose "Report a vulnerability".
3. Fill in the form. Only the maintainers can see it.

The form is also at <https://github.com/govindup63/scene/security/advisories/new>.

GitHub's own guide to the form is
[here](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability).

## What to include

- What an attacker can do, and what they need first (an account? a project membership? network
  access to the instance?).
- Steps to reproduce, from a fresh instance if you can. A `curl` command or a short script is
  ideal.
- The commit or release you tested, and how Scene was run (Docker Compose, or from source).
- Whether you have told anyone else.

## What happens next

- Within 7 days: a reply saying the report was received, and whether it reproduces.
- Within 30 days: a fix, or a plan with a date if the fix is larger.
- When the fix is released, a GitHub security advisory describes the problem and credits you,
  unless you would rather not be named.

Scene has no bug bounty. There is no payment for reports.

## Scope

Scene is self-hosted, so the people who run an instance control much of its security. In scope
is anything in this repository's code or default setup, for example:

- someone reading or changing a project they are not a member of, or doing more than their role
  allows (viewer, editor, owner), over HTTP or over the `/collab` WebSocket;
- getting past sign-in, invite-only sign-up, or the admin's controls;
- password reset links or invitation links that can be guessed, reused, or used by the wrong
  person;
- cross-site scripting through script text, board items, file names, or uploads;
- reading or writing files outside `DATA_DIR` through uploads or the archive export;
- the server making outbound requests that the admin did not configure;
- the Docker image or `docker-compose.yml` defaults exposing something they should not (for
  example the database port).

Out of scope:

- problems that need an admin account, or access to the server, its environment variables, or
  its data volumes, to begin with;
- running an instance over plain HTTP on a public network, or with `TRUST_PROXY=true` and no
  proxy in front (the docs tell people not to);
- denial of service by sending large amounts of traffic;
- vulnerabilities in dependencies that Scene cannot reach (report those upstream; if Scene does
  reach the vulnerable code, it is in scope);
- reports from automated scanners with no demonstrated impact.
