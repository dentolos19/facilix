import { useCallback } from "react";

import { EventLog } from "#/components/event-log";
import { getDeviceEvents } from "#/lib/functions/events";
import type { DeviceDetail } from "#/lib/functions/facility";

export function DeviceLogs({ device }: { device: DeviceDetail }) {
  const load = useCallback(
    () => getDeviceEvents({ data: { facilityId: device.facilityId, deviceId: device.id, limit: 200 } }),
    [device.facilityId, device.id],
  );
  return <EventLog emptyMessage="No logs for this device yet." load={load} />;
}
