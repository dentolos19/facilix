import { useState } from "react";

import { CameraPlugins } from "#/components/camera-plugins";
import { Switch } from "#/components/ui/switch";
import type { DeviceDetail } from "#/lib/functions/facility";
import { getSimulationStream } from "#/lib/simulation/cctv";
import { CctvPlayer } from "#/routes/(platform)/facility.$id/-components/cctv-player";

import { CctvDetectionsTab } from "./cctv-detections";
import { CctvPlaybackTab } from "./cctv-playback";
import { DeviceColumns, DeviceShell, DeviceSidebar, SidebarSection } from "./device-details";
import { DeviceLogs } from "./device-logs";

const TABS = [
  { id: "live", label: "Live" },
  { id: "playback", label: "Playback" },
  { id: "detections", label: "Detections" },
  { id: "logs", label: "Logs" },
] as const;

export function CctvDeviceDetail({ device }: { device: DeviceDetail }) {
  return (
    <DeviceShell device={device} tabs={TABS}>
      {(activeTab) => {
        if (activeTab === "logs") return <DeviceLogs device={device} />;
        if (activeTab === "playback") return <CctvPlaybackTab device={device} />;
        if (activeTab === "detections") return <CctvDetectionsTab device={device} />;
        return <CctvLive device={device} />;
      }}
    </DeviceShell>
  );
}

function CctvLive({ device }: { device: DeviceDetail }) {
  const stream = getSimulationStream(device.data.simulationStream);
  const [isDetecting, setIsDetecting] = useState(false);

  return (
    <DeviceColumns
      aside={
        <DeviceSidebar device={device}>
          <SidebarSection title="Intelligence Plugins">
            <CameraPlugins plugins={device.data.plugins} />
          </SidebarSection>
        </DeviceSidebar>
      }
    >
      <div className="border bg-card">
        <CctvPlayer
          className="max-h-[calc(100dvh-14rem)] min-h-48 border-0"
          isDetecting={isDetecting}
          name={device.name || device.type}
          periodSec={stream?.periodSec}
          src={stream?.url}
          variant="full"
        />
        {stream ? (
          <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 border-t px-4 py-2">
            <span>
              <span className="block text-sm font-medium">Mark Objects</span>
              <span className="block text-xs text-muted-foreground">
                Outlines what your browser recognizes in the picture. Nothing is saved.
              </span>
            </span>
            <Switch checked={isDetecting} onCheckedChange={setIsDetecting} />
          </label>
        ) : null}
      </div>
    </DeviceColumns>
  );
}
