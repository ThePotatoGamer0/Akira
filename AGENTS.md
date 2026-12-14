# Akira

Rules for anyone (human or agent) committing to this repository.

## Never commit

- **`assets/`** — this is only the *cache* of generated card art. The source of
  every card is `input/`, which **is committed** — that is the project's asset
  generation. Cards and shelves are rendered live from `input/`, and
  `assets/` is filled in as that happens. It is rebuilt on each deployment and
  must not be pushed in the image. If it shows as changed, leave it alone; do
  not stage, restore, or "clean it up" in a commit, and never treat it as art
  that was deleted from the project.
- **`.cursor/`** — editor and agent settings for one machine.
- **The dev database** — `prisma/akira.db` and any `*.db` copy or backup beside
  it (for example `prisma/akira.db.pre-refactor`). It is local working data.
- **`docs/.astro/settings.json`** — Astro writes this per machine.

Both the `assets/` and `docs/.astro/settings.json` rules are also enforced in
`.gitignore`. The database rule is enforced by `*.db`, but a backup with another
suffix (`.pre-refactor`, `.bak`, `.old`) is not matched, so check by name.

## Committing

- Stage the files the work touched, not `git add -A`.
- Keep unrelated in-progress work out of a commit; say what was left out.
- Never push unless asked.

## Versions

- Every push that changes what users run must bump the version in all
  `package.json` files and lockfiles, even for a one-line fix.
- Continue the suffix for small fixes: `1.6.0-hotfix`, `1.6.0-hotfix2`,
  `1.6.0-hotfix3`, and so on.
- Never push two different commits under the same version. The WebUI and
  `/health` display it, so reusing a version makes two different builds look
  identical and makes debugging harder.
