import { Link } from "@tanstack/react-router";
import { ChevronRightIcon, CpuIcon } from "lucide-react";

import { ChatCardEmpty, ChatCardList } from "#/components/chat/chat-card";
import { DeviceStatusBadge, deviceStatusStyle, TONE_ORDER } from "#/components/status-indicator";
import type { UiDeviceEntry } from "#/lib/chat/ui";
import { formatMeasurement } from "#/lib/format";
import { isMonitored } from "#/lib/monitoring/health";

const LIMIT = 6;

export function DeviceListCard({ data }: { data: UiDeviceEntry[] }) {
  if (data.length === 0) return <ChatCardEmpty icon={CpuIcon}>This facility has no devices yet.</ChatCardEmpty>;

  const devices = [...data].sort(
    (a, b) => TONE_ORDER[deviceStatusStyle(a.status).tone] - TONE_ORDER[deviceStatusStyle(b.status).tone],
  );

  return (
    <ChatCardList
      items={devices}
      limit={LIMIT}
      renderItem={(device) => (
        <Link
          className="group flex min-h-12 items-center gap-3 px-4 py-2 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          params={{ id: device.id }}
          to="/device/$id"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{device.name}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {[device.type, device.zoneName].filter(Boolean).join(", ")}
            </span>
          </span>
          {device.latestReading ? (
            <span className="text-sm font-medium tabular-nums">
              {formatMeasurement(device.latestReading.value, device.latestReading.unit)}
            </span>
          ) : null}
          {isMonitored(device.type) ? <DeviceStatusBadge status={device.status} /> : null}
          <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
        </Link>
      )}
    />
  );
}
