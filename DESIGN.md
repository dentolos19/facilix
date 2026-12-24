# Design System

Facilix should read as a professional facility monitoring console: dense, neutral, and calm, with color reserved for status and alerts.

## Framework

- Components come from shadcn/ui in the `radix-vega` style, with Lucide icons. Prefer the primitives in [`src/components/ui`](src/components/ui), and add new ones with the shadcn CLI.
- Charts use Recharts through the shadcn/ui chart wrapper, toasts use Sonner, and assistant messages render Markdown with Streamdown.
- The facility editor draws the 2D map with Konva and the 3D view with React Three Fiber. 3D objects live in the facility route's [`-components/objects`](<src/routes/(platform)/facility.$id/-components/objects>).

## Styling

- Tokens live in [`src/styles.css`](src/styles.css). Use the semantic color utilities (`bg-background`, `text-muted-foreground`, `border-border`) instead of raw palette colors. Status has its own tokens, described under [Status](#status).
- The app follows the system theme until someone picks light or dark in the settings, so check both.

## Tokens

- **Colors**: The neutral shadcn/ui palette, with `ok`, `warning`, and `info` for status next to `destructive`. Every status color reads at AA contrast as text on the page, a card, and its own tint.
- **Fonts**: Geist is the sans font, and Geist Mono is the heading font (`font-heading`). Use `font-mono` for identifiers, measurements, and timestamps.

## Layout

- The facility page at `facility.$id` leaves the screen to the map: one slim bar holds the menus and icon buttons, with words only on the main action, and a resizable panel on the left holds the event feed. What is selected slides over the right side of the map, which moves aside for it, and nothing takes that space while nothing is selected. In Edit mode, the palette and the properties stay open on both sides.
- The event feed is grouped by day, with the time beside each device. Pointing at an event marks its device on the map. On a phone, each becomes a tab, because a map between two panels leaves room for none of them.
- Name each part of these panels with `PanelHeading`, and separate the parts with lines through `DetailsSection`, not with boxes.
- The map opens with the whole layout in view. A zone carries its name inside, or above it when zoomed far out, in the nearest shade of its color that can be read, and a device is named in the card beside the pointer. The map's items are also in a list that opens over it for keyboards and screen readers.
- Pages about one facility or one device use `DetailShell`, which holds the way back, the title, the status, and the tabs. On a phone, the status moves under the title.
- The landing page opens with a made-up factory, rendered from the app's own 3D objects with low walls into `public/facility-light.webp` and `public/facility-dark.webp`. Both share one camera, so the rooms and markers in [`example-map.tsx`](<src/routes/(public)/-components/example-map.tsx>) are percentages of either picture. Choosing an event lights up its room.
- Every page ends with a slim notice that the app is a concept, not for use in real situations. [`src/components/concept-notice.tsx`](src/components/concept-notice.tsx) stays fixed at the bottom of the screen, so anything pinned there or sized to the screen subtracts `--concept-notice-height`. Dialogs and sheets end above it, so it is never covered.

## Motion

- Pages fade into each other through view transitions, while the sidebar stays still. Give the element that changes `[view-transition-name:content]`.
- The map glides when it fits, zooms, or makes room for a panel, so nothing jumps. A ring spreads only from a device in a critical state or one whose event is under the pointer.
- An event that arrives while someone is watching flashes once. Movements take at most 300 milliseconds, apart from the ring and the flash, and people who prefer reduced motion get none.

## Status

- Everything that shows a status takes its icon, label, and tone from [`src/components/status-indicator.tsx`](src/components/status-indicator.tsx). The icon and the label carry the meaning, and the color only repeats it, so never show a status as a colored dot or a colored number alone.
- There are five tones: `critical`, `warning`, `info`, `neutral`, and `ok`. Sort lists by `TONE_ORDER`, so what is urgent comes first.
- A device's status comes from what it last reported, through [`src/lib/monitoring/device-status.ts`](src/lib/monitoring/device-status.ts). The `status` column only holds what the editor saved, so do not show it.
- Say "Not Monitored" while monitoring is off, for the facility and for every camera and sensor, whatever they reported before. A camera without a feed is still "Offline", because its setup says so. Past alerts stay visible as counts and events.
- Say "No Data" when monitoring is on but nothing is known. Never fall back to "Online", "Normal", or a perfect score.
- Show a green all-clear for an empty list of alerts only where everything is monitored, through `NoAlerts`.
- Use `var(--destructive)` and the other tokens through `TONE_COLOR` in charts and drawings.

## Component Rules

- Most panels and primitives use square corners (`rounded-none`). Keep `rounded-full` for status dots and spinners.
- Dense panels use `text-xs`. Use `text-[11px]` only inside badges and captions, and nothing smaller.
- Use `text-muted-foreground` at full strength for text; lighter shades fail AA contrast and are only for decorative icons.
- Primitives grow to 44 px on touch screens through `pointer-coarse:`, so keep new controls on them. A row in a list is one link or button at least 44 px tall.
- Ask before deleting with `ConfirmDialog`, fill a page that fails to load with `LoadFailed`, and use `StateMessage` for a list or panel that is empty.
- Format dates, durations, counts, and measurements with [`src/lib/format.ts`](src/lib/format.ts), so the same value reads the same everywhere and in the viewer's time zone.
