---
name: ui-ux-design
description: "UI and UX design for any project: an interactive HTML prototype with a short design note, then building and reviewing screens against the approved design (responsive layout, visual hierarchy, contrast, keyboard focus, feedback states). Use when the Product Designer runs, or when a ticket adds or changes a screen. Not for backend-only work, and not for deciding product scope."
---

# UI and UX design

The project's own design system, conventions and brand rules win over this
skill. The approved spec decides what the product does; a design only shows
how it looks and behaves.

## What every screen needs

- **Task first**: the user's main task is the most prominent thing on the
  screen, with one primary action. Size, weight, spacing and position show
  what matters; colour alone never carries meaning.
- **Responsive**: usable from 320 CSS px wide to a large desktop, with no
  horizontal page scroll and no lost content or action. Text can grow to 200%.
- **Contrast** (WCAG 2.2 AA): 4.5:1 for text; 3:1 for large text, for the
  parts that identify a control, and for the focus indicator.
- **Keyboard**: everything works without a mouse, in a sensible order, with
  visible focus. After a dialog closes or an item is removed, focus goes to a
  sensible place. Use native elements before ARIA; label every control.
- **Feedback**: each action shows that it started, succeeded or failed. An
  error says what happened and what to do next, next to its cause, and keeps
  the user's input. Announce changes that a screen reader would miss.
- **States**: empty, populated, loading, success and failure, where they apply.
- **Motion**: short, with a purpose, and off under `prefers-reduced-motion`.

## Designing (Product Designer)

1. Read the draft spec and the current screens. Name the user, the main task
   and what the user must understand first. Keep an existing identity;
   redesign only what you were asked to redesign.
2. If you were given visual references (mockups, screenshots, existing screens
   or prototypes), open them before you write HTML. Note what to preserve from
   each: layout, hierarchy, typography, colour and interaction.
   - Follow a design the user chose. From inspiration, take the qualities that
     help the main task, not the whole look. If you cannot tell which it is,
     treat it as inspiration and say so.
   - Project constraints, accessibility and the draft spec win over a
     reference. A feature that only a reference shows is not in scope: leave it
     out of the prototype, and do not ask about it.
   - Rebuild the interface with real text and controls. Never put a screenshot
     in place of working UI.
   - If you cannot open a reference, list it under "Not verified". Never
     describe it as seen.
3. Without an identity or a chosen design, choose one direction that fits this
   product and its users, and say why. Make it original: do not copy another
   product or fall back on a generic template look.
4. Build one direction, not a set of variants, in
   `docs/work/<slug>/design/index.html`:
   - one self-contained file with inline CSS and JS and local sample data:
     no CDN, remote font, live API or build step, and no real personal data;
   - the main interaction works from start to end, for the mouse, keyboard
     and touch;
   - every control works on the sample data. Leave out a control that would do
     nothing. If a state cannot be reached by use, add a small switcher,
     outside the product UI, labelled as part of the prototype;
   - colour, typography and spacing are CSS custom properties.
5. Do not add features, fields or rules that the draft does not have. Ask only
   when an ambiguity materially affects an existing requirement, usability,
   accessibility or a decision you cannot reasonably make from what you were
   given.
6. Write `docs/work/<slug>/design/README.md`, about one page:

```
# Design: <title>
Revision: <0 for the first version, 1 after feedback>
Prototype: index.html (open it in a browser)

## Decisions
- <decision, and the user need behind it>

## References (leave out if there were none)
- <name>, <chosen design | inspiration>: keeps <what>; differs in <what, why>

## How it helps the main task
- Layout: <why>
- Hierarchy: <why>
- Typography: <why>
- Spacing: <why>

## Example: <one interaction>
- Desktop: <what the user sees and does>
- Narrow screen: <the same interaction, and what changes>

## Values to reuse
<colour, typography and spacing: name, value, use>

## Acceptance checks
- <AC-n>: <what a person or test can observe, at which width or state>

## Not verified
- <for example: not viewed in a browser>
```

   Tie each check to a criterion in the draft. A visual check of behaviour the
   draft already has may be marked `proposed`: the dispatcher adds it to the
   criteria before approval. Anything else with no criterion is not a new
   requirement: leave it out, or ask as step 5 allows.
7. Look at the prototype in a browser at a narrow and a wide width if you have
   a browser tool. Compare it with each reference you opened, at a size close
   to the reference's. Fix unintended differences in one pass, then record the
   meaningful ones that remain under "References". Without a browser tool, say
   so under "Not verified". Reading the code or testing the DOM is not a visual
   inspection: never report it as one.

## Building (Implementer)

- Open the design files in the ticket's `read_first`. Match the approved
  behaviour, hierarchy and states; reuse the project's components and tokens
  before adding new ones. The prototype is a reference, not production code:
  do not paste its sample data or state switcher into the product.
- Test the behaviour that a test can decide: states, messages, keyboard order
  and focus. State what you did not check visually.
- If the design conflicts with the spec or cannot be built inside the ticket,
  return QUESTION. Do not redesign it.

## Reviewing (Reviewer)

- Review only the UI that the green PR changes, against its criteria and the
  approved design. The sections above guide you; they are not extra criteria.
- BLOCK a concrete violation of an approved acceptance criterion or of a
  mandatory rule that is written down (project rule, ADR). Give the state,
  width or steps that show it. `task-review` decides about any other defect.
- Taste, polish and "could be nicer" never hold the PR: ADVISORY, or
  CREATE_ISSUE when worthwhile. A difference from the prototype that breaks no
  criterion is one of these.
- The dispatcher's `Add approved design` commit holds the approved design
  files. BLOCK a later edit to them that no user approval explains.
- Judge a visual criterion on rendered evidence: a browser view or screenshot
  at the stated width and state. Say how you checked. Without a rendered page,
  visual appearance is not verified: use the ticket's manual check if it has
  one, otherwise mark the criterion UNVERIFIED, not PASS.
