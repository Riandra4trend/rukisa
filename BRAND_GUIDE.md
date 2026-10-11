# Rukisa — Brand Guide v0.1

**Status:** Approved **working brand and visual direction**, 10 October 2026. Do not treat name availability or trademark clearance as confirmed.

## 1. Brand essence

- **Name:** Rukisa. Creative association: *ruang + kisah*; this is the team's story for the name, **not** a dictionary etymology.
- **Why it exists:** Help hosts discover authentic, easily missed moments from the people who celebrated with them.
- **Category:** Wedding memory experience first; intentionally not locked to weddings for future events.
- **Positioning:** Premium but approachable; thoughtful rather than showy; photography-first; no-app guest contribution.
- **Primary audience:** Indonesian couples planning weddings. **Secondary interface audience:** wedding guests, including older people and those using weaker mobile connections.
- **Voice:** Warm, personal, clear, never cheesy or overly poetic when a user needs to accomplish a task.
- **Working tagline (English):** *The moments you missed. The memories they made.*
- **Working tagline (ID):** *Momen yang terlewat, kisah yang mereka simpan.*
- **Display name:** `Rukisa`; logo exploration may use lowercase `rukisa.` without making the period mandatory in filenames/domains.

## 2. Art direction: Quiet Evergreen / Ivory Film

The interface should resemble a carefully art-directed wedding journal more than a generic digital invitation template or dashboard. Use elegant negative space, quiet contrast, photographic storytelling, editorial crop, deliberate typography and easy-to-understand actions.

**Approved anchor colors:**

| Role | Hex | Intended usage |
|---|---|---|
| Forest | `#232A24` | Brand anchor, text, primary button background, selected states, dark sections |
| Ivory | `#F5F0E7` | Main guest-page background, reversed text on Forest |
| Champagne | `#D8C7A9` | Details, strokes/highlights on dark backgrounds, editorial secondary accents |

**Supporting colors / adjustable implementation suggestions:**

| Role | Hex | Intended usage |
|---|---|---|
| Parchment | `#E9E1D3` | Secondary light panels and hairlines |
| Deep ink | `#25302A` | Body copy and UI labels on light surfaces |
| Muted evergreen | `#58695B` | Secondary text on Ivory (contrast ~5.2:1) |
| Soft sage | `#A4B09A` | Decorative details against Forest, not primary text on Ivory |
| Error ink | `#9C4037` | Functional error text on Ivory; verify exact production contrast |

**Checked contrasts:** Forest on Ivory ~12.95:1; Champagne on Forest ~8.87:1; Muted Evergreen on Ivory ~5.16:1. Do not assume **all** pairings meet WCAG. Confirm foreground/background and focus states in implementation.

### Suggested CSS variables

```css
:root {
  --rukisa-forest: #232A24;
  --rukisa-ivory: #F5F0E7;
  --rukisa-champagne: #D8C7A9;
  --rukisa-parchment: #E9E1D3;
  --rukisa-ink: #25302A;
  --rukisa-muted: #58695B;
  --rukisa-sage: #A4B09A;
  --rukisa-error: #9C4037;

  --color-background: var(--rukisa-ivory);
  --color-text: var(--rukisa-ink);
  --color-text-muted: var(--rukisa-muted);
  --color-button-primary: var(--rukisa-forest);
  --color-button-primary-text: var(--rukisa-ivory);
  --color-accent: var(--rukisa-champagne);
  --color-border: #D5CEBF;

  --radius-control: 0.75rem;
  --radius-media: 0.375rem;
  --radius-surface: 1rem;
  --space-unit: 0.25rem;
}
```

These are starting tokens, not a rigid instruction to make every screen a dark panel. Keep design token naming semantic in code; retain raw brand colors for reference.

## 3. Typography and composition

- **Display:** Art-directed serif headlines for editorial atmosphere. Start with a licensed/system serif fallback (`Georgia`, `ui-serif`, serif) unless another font is approved; a distinct display face may be proposed with performance and licensing considerations.
- **Interface:** Legible sans-serif (`system-ui`, `-apple-system`, `Segoe UI`, sans-serif) to support older guests and mobile legibility. Avoid decorative serif body paragraphs or forms.
- **Hierarchy:** Consider one strong title per screen, one short supporting line, one obvious main action. 16px baseline for guest body text; mobile touch targets ~44px minimum where practical.
- **Composition:** Prefer calm margins and strong typographic rhythm over many cards; single-column guest flow; editorial asymmetry only when it improves clarity.
- **Motion:** Optional small feedback transitions; support `prefers-reduced-motion`; no parallax or slow reveal affecting photo upload.
- **Imagery:** Real candid emotions, natural light, beautiful but honest cropping. Do not auto-filter originals; preview transformations never touch master files. Demo-only placeholders must be clearly replaceable and legally usable.

## 4. Interaction patterns

- The two hero actions on communal QR landing can be **Ambil Foto** and **Pilih dari Galeri**, not competing with RSVP and guest pass actions.
- Primary button Forest with Ivory label; confirm loading/disabled/focus styles and useful error messages.
- Confirmation must only be shown after backend verification; upload progress must reflect reality, including per-file partial failures.
- No forced login/name/RSVP for guests who upload through communal QR.
- Host/admin gallery privacy and usability matter more than aesthetic effects. Use quiet branded accents with dense tools only where needed.
- Tone examples:
  - Friendly entry: **Ada momen yang mereka lewatkan?** / *Bagikan fotomu untuk mereka.*
  - Upload CTA: **Pilih dari Galeri**
  - Verified success: **3 foto berhasil disimpan**
  - Partial failure: **2 foto tersimpan. 1 belum berhasil — coba lagi.**

## 5. Avoid

- Purple-blue gradients, glassmorphism, ubiquitous cards, arbitrary pastel shapes, confetti everywhere, typewriter animations, fake polaroids on every component.
- Heavy film filters or browser re-encoding the master files.
- Flowery copy when there is an error, permission problem or a potentially lost upload.
- Creating an unrelated new logo/brand name/color scheme without user approval.

## 6. Domain, trademark, deployment — unresolved

- `rukisa.id` and `rukisa.com` are **domain candidates only**. Neither availability nor ownership is verified in this pack.
- Do a real registrar/registry lookup and Indonesian trademark (DJKI) check before committing to public brand launch, buying assets or printing QR signage.
- Until registered, use local links and an environment-driven canonical base URL. Never assume a specific live domain or pretend external services are configured.

## 7. Brand acceptance checklist

- [ ] Looks photography-led, art-directed and distinctive rather than a generic SaaS template.
- [ ] Forest/Ivory/Champagne anchor palette is present with accessible combinations.
- [ ] Guest can finish the primary task without reading a lengthy story or learning a new UI.
- [ ] Small-screen (375px) and desktop (1440px) layouts inspected when browser tooling exists.
- [ ] Indonesian microcopy feels human, useful, and clear in error states.
- [ ] No unapproved font library, design system or animation dependency.
- [ ] No implication that Rukisa domain/trademark clearance has been completed.
