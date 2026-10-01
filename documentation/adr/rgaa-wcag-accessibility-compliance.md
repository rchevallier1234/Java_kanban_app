# ADR: RGAA and WCAG Accessibility Compliance Strategy

## Status

Accepted

## Date

2026-09-29

## Context

Following the project evaluation and jury feedback, a new compliance requirement was introduced:
The web application must comply with the French RGAA (*Référentiel Général d'Amélioration de l'Accessibilité*, version 4.1), which is legally binding in France for public entities and certain private companies (under Article 47 of Law No. 2005-102 of February 11, 2005), and adheres to the international WCAG 2.1 standard (Level AA).

The legacy frontend consisted of static HTML/JS pages and a React-based Kanban client. Previous audits revealed accessibility gaps:
- Missing focus rings on interactive elements due to `outline: none` overrides.
- Missing skip links (*liens d'évitement*) to allow keyboard users to bypass repetitive header navigation.
- Unlabeled or implicitly labeled form fields lacking explicit HTML `for`/`id` bindings.
- Dynamic modal dialogues and overlays lacking ARIA accessibility roles (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`).
- Icon-only action buttons (e.g. edit, delete, drag handles) without accessible screen-reader labels (`aria-label`).
- Heading structure skipping hierarchy levels (e.g., jumping from `h2` to `h4`).
- Absence of a legal accessibility statement (*Déclaration d'accessibilité*) and footer compliance notices.

## Decision

The application will systematically implement and maintain compliance with RGAA 4.1 (WCAG 2.1 AA) across all frontend views:

1. **HTML & Page Structure Standards**:
   - Every page must declare `<html lang="fr">`.
   - Every page must feature unique and descriptive `<title>` tags.
   - Primary landmarks (`<header role="banner">`, `<main id="main-content">`, `<nav aria-label="...">`, `<footer role="contentinfo">`) are standardized across all views.
   - A visible skip link (`.skip-link`) pointing to `#main-content` is placed at the top of the body on every page.
   - Headings must follow a strict non-skipping hierarchy (`h1` -> `h2` -> `h3`).

2. **Keyboard Navigation & Focus Management**:
   - Universal `:focus-visible` styles with a high-contrast ring (at least 3:1 ratio against backgrounds) are enforced across light and dark themes.
   - Modal dialogues must capture keyboard focus, use `role="dialog"`, declare `aria-modal="true"` and `aria-labelledby`, and offer accessible dismiss mechanisms with descriptive `aria-label`.

3. **Form Accessibility & Error Handling**:
   - Every form input must have a programmatic `<label>` association using `for` and `id` (or React Bootstrap `controlId`).
   - Dynamic error messages must be linked using `aria-describedby`, convey error states with `aria-invalid="true"`, and announce updates using `role="alert"` / `aria-live`.

4. **Icons & Action Buttons**:
   - All interactive controls without visible text (icon buttons for edit, delete, refresh, close) must include descriptive `aria-label` attributes.
   - Decorative icons must be hidden from screen readers using `aria-hidden="true"`.

5. **Legal Compliance & Declaration**:
   - A dedicated accessibility statement page ([`accessibilite.html`](file:///d:/epi/tempo/G-ING-900-PAR-9-1-legacy-13/frontend/static/accessibilite.html)) is published.
   - All footers link to this statement with the mandatory legal mention: *"Accessibilité : partiellement conforme (RGAA 4.1)"*.

6. **Audit & Testing Tooling**:
   - Combine automated tools (axe DevTools, WAVE, Lighthouse Accessibility) with manual keyboard-only navigation (`Tab`, `Shift+Tab`, `Space`, `Enter`, `Escape`) and screen reader tests (NVDA/VoiceOver).

## Considered Options

### Rely solely on automated linters / tests
Automated scanners only detect ~30-40% of RGAA / WCAG issues (e.g. basic contrast and missing attributes).
*Rejected*: Jurors and end users evaluate keyboard flows, focus trap behavior, and screen reader announcements that require architectural semantics and manual validation.

### Add a third-party accessibility overlay widget
Using generic JavaScript overlays (toolbar injection) often creates a false sense of compliance while interfering with actual assistive technologies (screen readers, braille displays).
*Rejected*: Overlays do not fulfill RGAA compliance and are considered bad practice by accessibility authorities (DINUM, W3C).

### Implement native RGAA semantic refactoring (Selected)
Refactor core HTML, CSS, React templates and components directly to follow WCAG 2.1 AA and RGAA 4.1 guidelines.
*Accepted*: Produces clean, robust, compliant and maintainable code without external runtime dependencies.

## Consequences

### Positive Consequences
- Full compliance with French legal standards and WCAG 2.1 AA.
- Seamless navigation for keyboard and screen-reader users.
- Improved SEO and HTML semantics.
- Documented testing protocol ready for jury presentation.

### Negative Consequences
- Future UI components and dialogs must continuously respect accessibility guidelines (explicit labels, ARIA dialog roles, focus management).
- Requires ongoing audit vigilance when modifying frontend views or forms.
