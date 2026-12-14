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

## Versioning

Versions are `MAJOR.MINOR.PATCH[-hotfix[-N]]`, and the commit subject is the
same version string.

- **`MINOR` — the middle number** is for large changes, such as moving the
  database or changing hosts. Example: `1.5.x` → `1.6.0`.
- **`PATCH` — the third number** is for small feature updates and non-critical
  fixes, including styling and client behaviour. Example: `1.6.0` → `1.6.1`.
- **`-hotfix`** is only for a patch that must go out immediately. Add it to the
  end and push. If another urgent patch is needed before the next normal
  version, increment it: `-hotfix-2`, `-hotfix-3`.
- Every push that changes what users run must bump the version. Never reuse a
  version for a different commit; the WebUI and `/health` show it, so two
  different builds would look identical and make debugging harder.
