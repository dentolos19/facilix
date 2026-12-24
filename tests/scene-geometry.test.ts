import { expect, test } from "bun:test";

import type { PlacedItem } from "#/lib/placed-items";
import { buildSceneDescriptor } from "#/routes/(platform)/facility.$id/-helpers/scene-geometry";

const CANVAS_UNITS_PER_METER = 1 / Math.abs(wallsOf(1).width);

/** The scene of one square room, by the size of its zone on the map. */
function wallsOf(size: number) {
  const zone = { height: size, id: "zone", name: "Office", props: {}, type: "Zone", width: size, x: 0, y: 0 };
  const [room] = buildSceneDescriptor([zone as unknown as PlacedItem]).rooms;
  return { walls: room.walls, width: room.rect.width };
}

test("a room keeps its way out, whatever the length of its walls", () => {
  for (const meters of [1.6, 2, 3, 3.7, 4.5, 6, 12]) {
    const { walls } = wallsOf(meters * CANVAS_UNITS_PER_METER);
    const doors = walls.filter(({ type }) => type === "door");
    expect(doors).toHaveLength(1);
    expect(doors[0].end.x - doors[0].start.x).toBeCloseTo(1);
  }
});
