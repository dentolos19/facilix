import { useCallback } from "react";

import { EventLog } from "#/components/event-log";
import { getFacilityEvents } from "#/lib/functions/events";

export function FacilityLogsTab({ facilityId }: { facilityId: string }) {
  const load = useCallback(() => getFacilityEvents({ data: { facilityId, limit: 200 } }), [facilityId]);
  return <EventLog emptyMessage="No logs for this facility yet." load={load} />;
}
