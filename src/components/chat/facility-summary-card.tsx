import { ChatCard } from "#/components/chat/chat-card";
import { FACILITY_STATUS, TONE_TEXT } from "#/components/status-indicator";
import type { UiFacilitySummary } from "#/lib/chat/ui";
import { cn } from "#/lib/utils";

export function FacilitySummaryCard({ data }: { data: UiFacilitySummary }) {
  const figures = [
    {
      label: "Health",
      value:
        data.healthScore === null ? FACILITY_STATUS[data.overallStatus ?? "unknown"].label : `${data.healthScore}%`,
    },
    { label: "Zones", value: data.zoneCount },
    { label: "Devices", value: data.deviceCount },
    { label: "Reporting", value: data.onlineCount },
    { isUrgent: data.errorCount > 0, label: "Faults", value: data.errorCount },
    { isUrgent: data.offlineCount > 0, label: "Offline", value: data.offlineCount },
  ];

  return (
    <ChatCard className="p-4">
      <h3 className="text-sm font-medium">{data.facilityName}</h3>
      <dl className="mt-3 grid grid-cols-3 gap-x-4 gap-y-3 @lg/chat:grid-cols-6">
        {figures.map(({ isUrgent, label, value }) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={cn("text-base font-semibold tabular-nums", isUrgent && TONE_TEXT.critical)}>{value}</dd>
          </div>
        ))}
      </dl>
    </ChatCard>
  );
}
