# Rukisa — Start Here

**Rukisa** is the approved working brand for a premium, mobile-first wedding memory experience. This started as a document-only starter pack; the first milestone's application code now lives in `apps/web` (see `README.md`).

## Included

| File | Purpose |
|---|---|
| `AGENTS.md` | Canonical coding-agent instructions, boundaries and working style |
| `BRAND_GUIDE.md` | Approved working brand, visual palette, copy direction and domain status |
| `RUKISA_PRD_v0.2.md` | Original competitive research and PRD, now aligned with the Rukisa brand |
| `START_PROMPT.md` | First kickoff prompt to paste into your coding agent |
| `docs/decisions.md` | Accepted project decisions and remaining approval gates |

## Start coding

1. Extract this ZIP; the repository folder will be `rukisa/`.
2. Open `rukisa/` in Codex, Cursor, Claude Code or your preferred coding tool.
3. Keep **`AGENTS.md` at the repo root**. For Claude Code, copy its contents to `CLAUDE.md` if your setup requires Claude-specific instructions.
4. Paste the entire content of `START_PROMPT.md` into the agent.
5. Let the agent scaffold the explicitly approved baseline and begin the **guest photo upload vertical slice**, not the whole PRD.
6. Approve any added library, database/storage provider, account or paid resource separately after the agent explains why.
7. Review actual mobile screenshots and upload failure states before expanding scope.

## Initial milestone

`Communal QR landing → native photo/gallery picker → preview → real per-file upload/retry → server-verified status → minimal protected host gallery (when secure backend integration is configured)`.

**Out of scope for the first milestone:** RSVP, invitation builder, usher check-in, AI curation, film effects, photo challenges, live wall, video and payments.

## Brand and legal notes

- The palette is already selected: **Forest `#232A24`**, **Ivory `#F5F0E7`**, **Champagne `#D8C7A9`**.
- `rukisa.id` and `rukisa.com` are **unverified candidates**. No public domain/registered trademark is asserted.
- Privacy by default and original-file preservation are non-negotiable. A mock/demo upload must **never** be presented as durable storage.
