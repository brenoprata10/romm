# RomM - Repository Guide for Contributors & Agents

RomM scans and enriches a self-hosted ROM library, with a web UI and browser
player. The frontend uses `/api/*` and `/ws`; API types are generated from the
backend OpenAPI schema into `frontend/src/__generated__/`.

## Deep-dive references

- Backend: `docs/BACKEND_ARCHITECTURE.md`
- Frontend: `docs/FRONTEND_ARCHITECTURE.md`
- Setup and contribution: `DEVELOPER_SETUP.md`, `CONTRIBUTING.md`
- AI contribution rules: `AI_POLICY.md`

## Stack-specific guidance

When this repository is used as Rommate's submodule, only `frontend/` is in
scope for project tasks. Ignore all other paths unless the user explicitly
asks to work there.

Read `frontend/AGENTS.md` for frontend work and `backend/AGENTS.md` if present
for backend work. For v2 UI changes, read the matching guide in
`.claude/skills/` when using those skills.

## Repo-wide rules

Keep changes focused and safe:

- Disclose AI use in PRs (`AI_POLICY.md`); branch from `master`, link the
  related issue, and use the PR template. Never push directly to `master`.
- Run `trunk fmt && trunk check`; never bypass hooks with `--no-verify`.
- Keep API schemas backend-owned; regenerate frontend types after API changes.
- Add tests for new behavior. UI PRs include screenshots; architectural changes
  include a focused Mermaid diagram.
- Keep code and docs in English, avoid em-dashes, and keep comments short.
  Prefer mechanical checks for repeatable review findings.
- Reuse existing values and types. Put standalone Python tools in
  `backend/tools/`.
- Pin fetched tools and never pipe downloads into a shell. Never commit secrets.
- Visibility is access control: enforce ROM/platform/firmware visibility on
  single fetches, lists before limits, and socket broadcasts. Hidden resources
  must behave like missing ones; `/assets/romm/resources/` is the exception.

## Diff review

Start with `git diff --stat -- <paths>`, review relevant files with
`git diff --color=never --unified=2 -- <paths>`, and finish with
`git diff --check -- <paths>`. `git diff` omits untracked files, so check
`git status --short` and read new files directly. Avoid full lockfile or
generated-file diffs unless needed.

## Tests and setup

Never run the full backend test suite locally. Select tests matching the diff;
use `uv run pytest <file-or-test>` or `uv run pytest -n auto <affected paths>`.
CI runs the full suite. In a worktree, use its isolated `ROMM_TEST_DB_TAG`;
never stamp or downgrade the shared `romm_test` database.

Use pinned tool versions and follow `DEVELOPER_SETUP.md` for environment setup.
For frontend commands and checks, see `frontend/AGENTS.md`.
