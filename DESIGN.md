# Design System

Facilix should read as a professional facility monitoring console: dense, neutral, and calm, with color reserved for status and alerts.

## Framework

- The UI uses React 19 with TanStack Router file routes in [`src/routes`](src/routes).
- Components come from shadcn/ui in the `radix-vega` style on Radix UI primitives, configured in [`components.json`](components.json). Generated primitives live in [`src/components/ui`](src/components/ui).
- Icons come from Lucide.
- Charts use Recharts through the shadcn/ui chart wrapper.
- The facility editor draws the 2D map with Konva and the 3D view with React Three Fiber and Drei. 3D facility objects live in the facility route's [`-components/objects`](<src/routes/(platform)/facility.$id/-components/objects>).
- Toasts use Sonner, and assistant messages render Markdown with Streamdown.

## Styling

- Styling uses Tailwind CSS 4 with tokens defined in [`src/styles.css`](src/styles.css). Do not add a Tailwind config file.
- Use the semantic color utilities (`bg-background`, `text-muted-foreground`, `border-border`) instead of raw palette colors. Status has its own tokens, described under [Status](#status).
- Theme switching uses `next-themes` with the `class` attribute and follows the system theme by default. The `dark` variant targets `.dark` descendants.

## Tokens

- **Colors**: The neutral shadcn/ui palette in OKLCH, with light values on `:root` and dark values on `.dark`. Tokens cover background, foreground, card, popover, primary, secondary, muted, accent, destructive, border, input, ring, five chart colors, and sidebar colors, with `ok`, `warning`, and `info` for status next to `destructive`. Every status color reads at AA contrast as text on the page, a card, and its own tint.
- **Radius**: `--radius` is `0.625rem`. The `sm` to `4xl` radius scale is derived from it by multiplication.
- **Fonts**: Geist Variable is the sans font, and Geist Mono Variable is the heading font (`font-heading`). Both are bundled through Fontsource.
- **Typography plugin**: `@tailwindcss/typography` styles long-form Markdown.

## Layout

- Authenticated pages sit under the `(platform)` route group, which requires a session.
- Dashboard pages under `(dashboard)` use `SidebarProvider` with the app sidebar and `SidebarInset` for content.
- The facility page at `facility.$id` puts resizable panels around the map: events and devices on the left, and what is selected on the right, or a summary of the facility while nothing is. In Edit mode, the same places hold the palette and the properties. On a phone, each becomes a tab, because a map between two panels leaves room for none of them.
- The map opens with the whole layout in view. Names give way when they would cover each other, starting with devices that have nothing to report.
- Pages about one facility or one device use `DetailShell`, which holds the way back, the title, the status, and the tabs. On a phone, the status moves under the title.
- Every page ends with a slim notice that the app is a concept, not for use in real situations. [`src/components/concept-notice.tsx`](src/components/concept-notice.tsx) stays fixed at the bottom of the screen, so anything pinned there or sized to the screen subtracts `--concept-notice-height`. Dialogs and sheets end above it, so it is never covered.

## Status

- Everything that shows a status takes its icon, label, and tone from [`src/components/status-indicator.tsx`](src/components/status-indicator.tsx). The icon and the label carry the meaning, and the color only repeats it, so never show a status as a colored dot or a colored number alone.
- There are five tones: `critical`, `warning`, `info`, `neutral`, and `ok`. Sort lists by `TONE_ORDER`, so what is urgent comes first.
- A device's status comes from what it last reported, through [`src/lib/monitoring/device-status.ts`](src/lib/monitoring/device-status.ts). The `status` column only holds what the editor saved, so do not show it.
- Say "Not Monitored" while monitoring is off, for the facility and for every camera and sensor, whatever they reported before. A camera without a feed is still "Offline", because its setup says so. Past alerts stay visible as counts and events.
- Say "No Data" when monitoring is on but nothing is known. Never fall back to "Online", "Normal", or a perfect score.
- Show a green all-clear for an empty list of alerts only where everything is monitored, through `NoAlerts`.
- Use `var(--destructive)` and the other tokens through `TONE_COLOR` in charts and drawings.

## Component Rules

- Prefer existing primitives in `src/components/ui` before adding new ones, and add new primitives with the shadcn CLI.
- Most panels and primitives use square corners (`rounded-none`). Keep `rounded-full` for status dots and spinners.
- Dense panels use `text-xs`. Use `text-[11px]` only inside badges and captions, and nothing smaller.
- Use `text-muted-foreground` at full strength for text; lighter shades fail AA contrast and are only for decorative icons.
- Primitives grow to 44 px on touch screens through `pointer-coarse:`, so keep new controls on them. A row in a list is one link or button at least 44 px tall.
- Ask before deleting with `ConfirmDialog`, fill a page that fails to load with `LoadFailed`, and use `StateMessage` for a list or panel that is empty.
- Use `font-mono` for identifiers, measurements, and timestamps.
- Format dates, durations, counts, and measurements with [`src/lib/format.ts`](src/lib/format.ts), so the same value reads the same everywhere and in the viewer's time zone.
