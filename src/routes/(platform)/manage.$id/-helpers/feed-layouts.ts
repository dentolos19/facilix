import type { FeedLayouts } from "#/lib/functions/facility-feed";

const COLUMNS = { lg: 12, md: 10, sm: 6 };
const CAMERA_SIZE = { h: 9, w: 6 };
const SENSOR_SIZE = { h: 5, w: 3 };

/** Places cameras first and then sensors, in rows. */
function defaultLayout(cameraIds: string[], sensorIds: string[], columns: number): FeedLayouts[string] {
  const layout: FeedLayouts[string] = [];
  let x = 0;
  let y = 0;
  let rowHeight = 0;

  const sizes = [
    // Two cameras share a row wherever there is room for them.
    ...cameraIds.map((i) => ({ ...CAMERA_SIZE, i, w: columns >= 10 ? columns / 2 : columns })),
    ...sensorIds.map((i) => ({ ...SENSOR_SIZE, i })),
  ];
  for (const { h, i, w } of sizes) {
    if (x + w > columns) {
      x = 0;
      y += rowHeight;
      rowHeight = 0;
    }
    layout.push({ h, i, minH: 2, minW: 2, w, x, y });
    x += w;
    rowHeight = Math.max(rowHeight, h);
  }
  return layout;
}

/** The saved arrangement for each screen width, with devices added since at their default place below it. */
export function feedLayouts(cameraIds: string[], sensorIds: string[], saved: FeedLayouts): FeedLayouts {
  const ids = new Set([...cameraIds, ...sensorIds]);
  return Object.fromEntries(
    Object.entries(COLUMNS).map(([breakpoint, columns]) => {
      const kept = (saved[breakpoint] ?? []).filter(({ i }) => ids.has(i));
      const keptIds = new Set(kept.map(({ i }) => i));
      const isNew = (id: string) => !keptIds.has(id);
      const bottom = Math.max(0, ...kept.map(({ h, y }) => y + h));
      const added = defaultLayout(cameraIds.filter(isNew), sensorIds.filter(isNew), columns);
      return [breakpoint, [...kept, ...added.map((item) => ({ ...item, y: item.y + bottom }))]];
    }),
  );
}
