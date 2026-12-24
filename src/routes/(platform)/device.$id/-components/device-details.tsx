import { getRouteApi } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { DetailList } from "#/components/detail-list";
import { DetailShell } from "#/components/detail-shell";
import { DeviceStatusBadge } from "#/components/status-indicator";
import type { DeviceDetail } from "#/lib/functions/facility";
import { deviceProperties } from "#/lib/monitoring/device-properties";
import { isMonitored } from "#/lib/monitoring/health";

const route = getRouteApi("/(platform)/device/$id/");

type DeviceTab = { id: string; label: string };

/** The page of one device. The first tab is the one that opens without a `tab` in the address. */
export function DeviceShell({
  children,
  device,
  tabs,
}: {
  children: ReactNode | ((activeTab: string) => ReactNode);
  device: DeviceDetail;
  tabs?: readonly DeviceTab[];
}) {
  const { tab } = route.useSearch();
  const navigate = route.useNavigate();
  const firstTab = tabs?.[0].id ?? "";
  const activeTab = tabs?.some(({ id }) => id === tab) && tab ? tab : firstTab;

  return (
    <DetailShell
      activeTab={activeTab}
      badge={isMonitored(device.type) ? <DeviceStatusBadge status={device.status} /> : null}
      contentClassName="p-4 sm:p-6"
      facilityId={device.facilityId}
      onTabChange={(id) => navigate({ replace: true, search: { tab: id === firstTab ? undefined : id } })}
      subtitle={[device.facilityName, device.zoneName].filter(Boolean).join(", ")}
      tabs={tabs}
      title={device.name || device.type}
    >
      {typeof children === "function" ? children(activeTab) : children}
    </DetailShell>
  );
}

/** What is happening on the left, and how the device is set up on the right, or below on a phone. */
export function DeviceColumns({ aside, children }: { aside: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:gap-6 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-4 sm:gap-6">{children}</div>
      <aside className="shrink-0 lg:w-80">{aside}</aside>
    </div>
  );
}

/** How the device is set up, after any sections of its own. */
export function DeviceSidebar({ children, device }: { children?: ReactNode; device: DeviceDetail }) {
  return (
    <div className="divide-y border bg-card">
      {children}
      <SidebarSection title="Setup">
        <DetailList
          rows={[
            { label: "Type", value: device.type },
            { label: "Zone", value: device.zoneName ?? "None" },
            ...deviceProperties(device.type, device.data),
            { isCode: true, label: "ID", value: device.id },
          ]}
        />
      </SidebarSection>
      {device.notes ? (
        <SidebarSection title="Notes">
          <p className="text-xs whitespace-pre-wrap">{device.notes}</p>
        </SidebarSection>
      ) : null}
    </div>
  );
}

export function SidebarSection({ children, title }: { children: ReactNode; title: string }) {
  return (
    <section className="p-4">
      <h2 className="mb-3 font-heading text-sm font-medium">{title}</h2>
      {children}
    </section>
  );
}
