# Rukisa — Initial Coding Agent Kickoff

You are my senior product engineer and product designer. We are starting **Rukisa**, a premium, mobile-first wedding memory experience.

## Read first

- `AGENTS.md` — mandatory engineering/design/decision rules.
- `BRAND_GUIDE.md` — approved working brand, semantic tokens, visual guardrails and domain limitations.
- `RUKISA_PRD_v0.2.md` — researched product context, user journeys, risks and proposed MVP. Treat hypotheses as hypotheses, not proven requirements.

I am a solo full-stack developer. I prefer a **modular monolith, pnpm, TypeScript, minimal dependencies, clean UX, and small reversible changes**. Never add non-baseline libraries or services without first giving a recommendation and asking for approval. Do not overengineer.

## Mission for this first milestone

Build the smallest credible **guest photo upload vertical slice**. Do **not** build the whole wedding suite yet.

Guest journey: **open communal wedding QR link → understand the experience → take/select photos using the native device picker → preview selection → upload with truthful per-file progress, retry and partial-failure handling → receive server-verified success**.

Also prepare the minimal, access-protected host gallery necessary to validate that verified photos can be viewed. If secure storage/auth integration is not yet configured, make an explicit demo boundary instead of faking production persistence.

Out of scope for this milestone: RSVP, check-in, full invite builder, AI sorting, disposable-camera filters, gamification, video, voice guestbook, social feed, live wall, seating planner and payment system.

## Execution order

1. **Inspect:** Examine the repository and both instruction documents. Summarize the specific first-milestone scope and identify only genuinely blocking decisions.
2. **Design:** Rukisa brand identity is already selected: **Quiet Evergreen / Ivory Film** (forest `#232A24`, ivory `#F5F0E7`, champagne `#D8C7A9`). **Do not rebrand or change the core palette.** Propose three distinct **layout/composition approaches** within this identity, with short rationale and reference observations. Recommend the simplest editorial, photography-first approach, then proceed with it without re-asking for branding approval. Use token roles from `BRAND_GUIDE.md`. Avoid generic AI-generated SaaS styling.
3. **Plan:** Give a short architecture and build plan including file structure, routes, data flow, test strategy and security boundaries. Keep a decision log at `docs/decisions.md`. Explicitly list new dependencies or external services needing approval. You may scaffold a normal pnpm/Next.js/React/TypeScript baseline; do not install other packages without approval.
4. **Implement:** Create a genuinely responsive mobile-first guest capture experience with real Indonesian microcopy and meaningful empty, selecting, uploading, failed, partially completed and completed states. Prioritize reusable components and performance. Preserve original file bytes; never process master media through canvas. Use real storage verification only when configured.
5. **Verify:** Run available lint/typecheck/tests. Review at least 375px mobile and 1440px desktop if browser/screenshot tools exist. Critique the screenshots and refine the UI. If screenshots, device checks or backend integrations cannot be run, state this explicitly with a manual QA checklist. Test both reliable and failed-network paths where feasible.
6. **Handoff:** Provide exact commands to run locally, required environment variables, what is actually working, what remains mocked or blocked, and a short next-milestone recommendation.

## Essential technical behavior

- Prefer Next.js + TypeScript, one repo, and a simple modular architecture; do not add NestJS, Redis, Kubernetes, or a UI framework by default.
- Browser uploads should ultimately go directly to private S3-compatible storage with signed short-lived URLs and a server-side finalize/verification step; a browser PUT alone is not "uploaded" success.
- Server-generated media keys, quotas, signature/MIME validation, idempotent finalize and authorized gallery reads are required for a production upload implementation.
- Do not automatically publish wedding photos. Couple-only by default.
- No login, RSVP or forced name field for guest upload. Couple access must be protected.
- Keep the front end fast, accessible, photography-led, and visibly art-directed, without pointless decorative effects.

## Working style

Don't stop at a speculative plan: **proceed to the first deliverable** within the approved stack. The only mandatory approval gates are new dependencies, external providers with accounts/costs, destructive changes and materially changed architecture. When one gate blocks a step, continue safe independent steps.

Do not assume `rukisa.id` or `rukisa.com` is available; use configurable local/base URLs. Do not claim a feature, browser test, screenshot audit or persisted upload is complete without evidence. End with **Changed / Verified / Blockers / Next** rather than a long retrospective.

**Product language:** Indonesian guest-facing microcopy by default. The product is called **Rukisa**; the tagline is working copy, not mandatory text on every screen.
