# CodeStrike Product UI Design System

## Product principles

CodeStrike should feel like a calm, credible mobile product for university students. Screens lead with the current student goal, keep business state legible, and reveal secondary explanation only when it helps a decision. Product content, prototype controls, and engineering evidence are separate layers.

## Tokens

The source of truth is `apps/student-app/src/styles/tokens.css`, which declares the palette as CSS custom properties on both `page` (the only root selector WXSS reliably supports) and `:root`. `apps/student-app/src/uni.scss` is legacy and unreferenced. The palette uses `#F5F7FA` canvas, white surfaces, `#14213D` primary text, `#667085` secondary text, `#2563EB` primary actions, and `#C9F43D` sparingly for CodeStrike identity. Semantic success, warning, and danger colors use low-saturation backgrounds and remain paired with text labels.

The product type scale is 12 px metadata, 13–14 px supporting text, 15–16 px body text, 18–20 px section headings, 22 px page-bar titles, and 26–28 px primary page goals. Sustained product copy should normally be at least 15 px. Use 4, 8, 12, 16, 20, 24, and 32 px spacing steps. Inner controls use 7–12 px radii, cards 14–18 px, and major surfaces at most 20 px.

## Translucent surfaces

The floating layer and the card shells use an iOS-style translucent glass treatment; dense surfaces stay opaque. `apps/student-app/src/styles/glass.css` exposes the treatment as custom properties (`--cs-glass-fill`, `--cs-glass-border`, `--cs-glass-highlight`, `--cs-glass-shadow`, `--cs-glass-blur`) so every surface re-skins from one place.

- **Glass**: the app bar, the floating bottom navigation, sheets and dialogs, and card shells that were plain white surfaces.
- **Opaque**: inputs and textareas, timeline rows, tab items, status badges, tables, long body text, and every semantic notice, warning and error banner.

A glass surface is a translucent fill plus a 1px light border, an inset top highlight and a soft shadow, with `backdrop-filter` layered on top. The translucent fill is the fallback: mp-weixin on Android ignores `backdrop-filter`, and `@supports` is not dependable in WXSS, so the blur is declared unconditionally and simply does nothing there. `prefers-reduced-transparency` replaces the fill, border, highlight, shadow and blur with opaque equivalents. This is a web approximation of Apple's Liquid Glass, not the platform API, and must not be described as the latter.

An ambient wash sits behind the page so the glass has something to refract. It uses two flat, low-saturation tints derived from the brand palette, never an animated mesh or a purple gradient, and it is `pointer-events: none` behind content so hit-testing is unaffected. Do not apply `backdrop-filter` to `.page-shell` itself: it would create a containing block for the fixed bottom navigation.

## Navigation and actions

The header is a compact white app bar with a 44 px back or brand target, one clear title, optional short context, and a subtle Prototype Lab entry where demo tooling is required. The bottom navigation uses labelled discover, people, calendar, and profile glyphs with a consistent stroke language, four targets above 50 px, a visible active state, and safe-area-aware content clearance. Primary actions are solid blue, secondary actions use a restrained tint or border, and destructive actions must be explicitly labelled and confirmed. Disabled actions retain readable reasons and do not rely on color alone.

## Forms, cards, and states

Inputs and pickers are at least 44 px high, show visible focus, and keep validation adjacent to the field. Cards group one coherent object; lists and spacing are preferred over nested cards. Status badges are compact, sentence-like labels used only when a state changes the student's decision. Loading, empty, error, and success states use `StatePanel` or inline feedback with a direct next step. Confirmation modals state the object and consequence.

## Accessibility

Interactive targets are at least 44 CSS px high. Text and controls require adequate contrast, readable wrapping at 320 px, non-color state labels, and active/pressed feedback. Meaningful images require alternative text. Critical actions must not sit beneath fixed navigation, and horizontal scrolling is limited to deliberate tab or demo-control rails.

## Responsive behavior

The required H5 review widths are 320, 390, 430, and 680 CSS px. Mobile product content uses a 16 px horizontal alignment line; 680 px layouts may increase this to 36-40 px or use two columns when reading order remains clear. Keep horizontal and top padding in declarations that remain valid when a legacy safe-area function is unsupported; isolate `constant()` and `env()` fallbacks to bottom-padding declarations. Long titles wrap in page content and truncate only in the compact app bar. H5 CSS and component behavior must remain compatible with mp-weixin.

## Prototype Lab boundary

Product screens do not lead with persona, scenario, Stable ID, or test-assertion text. Mock actor and scenario controls open from the compact header into a separate Prototype Lab sheet and require an explicit user click to reveal and another explicit click to change actor. Existing actor selection remains deterministic, URL parameters never grant role authority, and every privileged operation rechecks current Mock state. The interface states plainly that these controls are not real authentication or backend authorization.

## D1.1 browser acceptance

For every pilot page and required viewport, the production H5 review measures the content container padding and major element rectangles as well as the final product element against the fixed navigation rectangle after scrolling to the bottom. UI-05 additionally requires all four complete tab labels to fit and remain clickable at 320 px. Navigation acceptance checks both the visible text labels and rendered icon bounds; Prototype Lab acceptance covers open, explicit actor selection, disclaimer, and close behavior.

## D2 form and workflow consistency

Long forms use one white bordered surface, sentence-case labels, 46 px fields, short adjacent hints and a 48 px primary action. Status history uses restrained semantic labels rather than full-card status colors. Effective and draft recruitment versions use white or softly tinted surfaces with distinct left borders. Destructive membership and occurrence actions use explicit labels, separated placement and confirmation dialogs. Demo actor controls remain in the header-level Prototype Lab and do not leave persona-selection feedback on the product screen.
