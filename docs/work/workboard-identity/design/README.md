# Design: Workboard visual identity and application shell
Revision: 0
Prototype: [index.html](index.html) (open it in a browser; it needs the
files in `assets/` and nothing else).

This is the prototype the user chose. It is an unchanged copy of
`design-exploration/wb4-preview/`, placed here so that it ships with the PRD.
No Product Designer ran, and nothing was redrawn.

## How to use it
- It is the source of truth for how things look: hierarchy, proportions,
  spacing, colours, type, active sheet, flat rows and dock. The values are in
  `assets/style.css`, and the logo and icons are in `assets/icons.js`.
- The [PRD](../prd.md) decides what the product does. Its table "Where the
  prototype and the product differ" lists what is drawn here but is not part
  of WB-4, such as search, statuses, the board and comments.
- People, portraits, projects and issues are sample data. They do not ship.

## References
The six PNGs in `../agentic-kit/WORKBOARD-WB4-REFERENCES/` (beside this
repository) are also the chosen design. Where an image and the prototype
differ, the prototype wins. For example, `new-issue.png` shows issue rows as
cards, and the prototype keeps them flat.

## Checked in headless Chrome
At 1440, 390 and 320 px wide: no sideways page scroll, no script error, no
request to another host, and the last project row can be scrolled clear of
the dock.

## Not verified
- Safari, Firefox, a touch device, a screen reader and text at 200%.
- The states that only the product has: loading, load failed, save failed,
  missing project, the delete confirmation, and the overview sheet without
  status totals. The prototype does not draw them.
