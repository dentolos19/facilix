import { ChevronDownIcon, ChevronUpIcon, PlusIcon, ShieldAlertIcon, Trash2, XIcon } from "lucide-react";
import { useEffect } from "react";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "#/components/ui/accordion";
import { Button } from "#/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "#/components/ui/collapsible";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { ScrollArea } from "#/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "#/components/ui/select";
import { Switch } from "#/components/ui/switch";
import {
  type ComparisonOperator,
  type CountThresholdAlertRule,
  createPluginConfig,
  DEFAULT_COUNTING_OPERATOR,
  DEFAULT_COUNTING_THRESHOLD,
  DEFAULT_PLUGIN_CONFIDENCE,
  type DetectionAlertRule,
  type DevicePluginConfig,
  getPlugin,
  normalizePlugins,
  type Plugin,
  PLUGINS,
  type SceneAlertRule,
  type SceneMatchAlertRule,
  type SegmentAnalysisDeviceConfig,
  type ThresholdMode,
  type WorkflowObjectDetectionDeviceConfig,
} from "#/lib/monitoring/plugins";
import { getSimulationStream, listSimulationStreams, SEGMENT_SEC } from "#/lib/simulation/cctv";
import { listSimulationSensors } from "#/lib/simulation/sensors";
import type { PropertiesPanelProps } from "#/routes/(platform)/facility.$id/-helpers/types";
import { DEFAULT_ICON_SHAPES, ICON_SHAPE_OPTIONS } from "#/routes/(platform)/facility.$id/-helpers/types";
import { ZONE_TYPE_CONFIGS } from "#/routes/(platform)/facility.$id/-helpers/zone-types";

/** Right-side properties panel. Shows selected item details in edit mode. */
export function PropertiesPanel({
  editMode,
  placedItems,
  selectedItemId,
  onUpdateItem,
  onUpdateLayout,
  onDeleteItem,
}: PropertiesPanelProps) {
  const selected = placedItems.find((i) => i.id === selectedItemId) ?? null;
  const isReadOnly = editMode === "monitoring";

  const allStreams = listSimulationStreams();
  const allSensorDevices = listSimulationSensors();

  // Auto-select first available stream if current selection is empty
  useEffect(() => {
    if (!selected || selected.type !== "CCTV" || isReadOnly) return;
    if (!getSimulationStream(selected.props.simulationStream) && allStreams.length > 0) {
      onUpdateItem(selected.id, {
        props: { videoSource: "simulation", simulationStream: allStreams[0].name },
      });
    }
  }, [selected?.id, isReadOnly, selected, onUpdateItem, allStreams]);

  return (
    <ScrollArea className="h-full w-full">
      <div className="flex min-h-full w-full flex-col p-4">
        {/* ── Header with title and delete button ── */}
        <div className="mb-3 flex shrink-0 items-center justify-between">
          <h3 className="font-heading text-xs font-medium tracking-wider text-muted-foreground uppercase">
            Properties
          </h3>
          {selected && editMode === "edit" && (
            <Button
              aria-label="Delete component"
              className="text-destructive hover:text-destructive/80"
              onClick={() => onDeleteItem(selected.id)}
              size="icon-sm"
              variant="ghost"
            >
              <Trash2 className="size-4" />
            </Button>
          )}
        </div>

        {!selected && (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 px-2 text-center">
            <span className="text-[11px] text-muted-foreground">
              {editMode === "monitoring"
                ? "Switch to Edit mode to select components."
                : "Click a component on the canvas to view its properties."}
            </span>
          </div>
        )}

        {selected && (
          <Accordion defaultValue={["basic-info", "data-source"]} type="multiple">
            {/* ── Section 1: Basic Information (all types) ── */}
            <AccordionItem value="basic-info">
              <AccordionTrigger>Basic Information</AccordionTrigger>
              <AccordionContent>
                <div className="flex flex-col gap-2">
                  {isReadOnly && (
                    <p className="rounded-none bg-muted px-2 py-1 text-[11px] text-muted-foreground">
                      Read-only — switch to Edit to modify
                    </p>
                  )}

                  <Field label="Name">
                    <Input
                      className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                      onChange={(e) => onUpdateItem(selected.id, { name: e.target.value })}
                      readOnly={isReadOnly}
                      value={selected.name}
                    />
                  </Field>

                  <Field label="Type">
                    <div className="flex h-8 items-center rounded-none border border-input bg-muted/30 px-2.5 text-xs text-muted-foreground">
                      {selected.type}
                    </div>
                  </Field>

                  {selected.type !== "Zone" && (
                    <Field label="Zone">
                      <div className="flex h-8 items-center rounded-none border border-input bg-muted/30 px-2.5 text-xs text-muted-foreground">
                        {placedItems.find((i) => i.type === "Zone" && i.id === selected.zoneId)?.name ?? "Unassigned"}
                      </div>
                    </Field>
                  )}

                  <Field label="Position">
                    <div className="flex gap-2">
                      <Input
                        className="pointer-events-none w-1/2 opacity-60"
                        readOnly
                        tabIndex={-1}
                        value={Math.round(selected.x)}
                      />
                      <Input
                        className="pointer-events-none w-1/2 opacity-60"
                        readOnly
                        tabIndex={-1}
                        value={Math.round(selected.y)}
                      />
                    </div>
                  </Field>

                  {selected.type === "Zone" && (
                    <Field label="Size">
                      <div className="flex gap-2">
                        <Input
                          className={isReadOnly ? "pointer-events-none w-1/2 opacity-60" : "w-1/2"}
                          onChange={(e) => onUpdateLayout(selected.id, { width: Math.max(10, Number(e.target.value)) })}
                          readOnly={isReadOnly}
                          type="number"
                          value={selected.width}
                        />
                        <Input
                          className={isReadOnly ? "pointer-events-none w-1/2 opacity-60" : "w-1/2"}
                          onChange={(e) =>
                            onUpdateLayout(selected.id, { height: Math.max(10, Number(e.target.value)) })
                          }
                          readOnly={isReadOnly}
                          type="number"
                          value={selected.height}
                        />
                      </div>
                    </Field>
                  )}

                  {selected.type === "Zone" && (
                    <Field label="Zone Type">
                      <Select
                        disabled={isReadOnly}
                        onValueChange={(value) => onUpdateItem(selected.id, { props: { zoneType: value } })}
                        value={String(selected.props.zoneType ?? "generic")}
                      >
                        <SelectTrigger className={`w-full ${isReadOnly ? "pointer-events-none opacity-60" : ""}`}>
                          <SelectValue placeholder="Select zone type" />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.values(ZONE_TYPE_CONFIGS).map((cfg) => (
                            <SelectItem key={cfg.value} value={cfg.value}>
                              {cfg.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <span className="text-[9px] text-muted-foreground">
                        Determines auto-generated furniture in 3D view.
                      </span>
                    </Field>
                  )}

                  <Field label="Notes">
                    <textarea
                      className={`h-16 w-full min-w-0 resize-none rounded-none border border-input bg-transparent px-2.5 py-1 text-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-xs dark:bg-input/30 dark:disabled:bg-input/80 ${isReadOnly ? "pointer-events-none opacity-60" : ""}`}
                      onChange={(e) => onUpdateItem(selected.id, { notes: e.target.value })}
                      readOnly={isReadOnly}
                      rows={3}
                      value={selected.notes}
                    />
                  </Field>

                  <Field label="Icon Color">
                    <div className="flex gap-2">
                      <input
                        className="h-8 w-10 cursor-pointer rounded-none border border-input bg-transparent p-0.5 disabled:pointer-events-none disabled:opacity-60"
                        disabled={isReadOnly}
                        onChange={(e) => onUpdateItem(selected.id, { props: { iconColor: e.target.value } })}
                        type="color"
                        value={String(selected.props.iconColor ?? "#3b82f6")}
                      />
                      <Input
                        aria-label="Icon color code"
                        className={isReadOnly ? "pointer-events-none flex-1 opacity-60" : "flex-1"}
                        onChange={(e) => onUpdateItem(selected.id, { props: { iconColor: e.target.value } })}
                        readOnly={isReadOnly}
                        value={String(selected.props.iconColor ?? "")}
                      />
                    </div>
                  </Field>

                  {selected.type !== "Zone" && ICON_SHAPE_OPTIONS[selected.type] && (
                    <Field label="Icon Shape">
                      <Select
                        disabled={isReadOnly}
                        onValueChange={(value) => onUpdateItem(selected.id, { props: { iconShape: value } })}
                        value={String(selected.props.iconShape ?? DEFAULT_ICON_SHAPES[selected.type])}
                      >
                        <SelectTrigger className={`w-full ${isReadOnly ? "pointer-events-none opacity-60" : ""}`}>
                          <SelectValue placeholder="Select icon" />
                        </SelectTrigger>
                        <SelectContent>
                          {ICON_SHAPE_OPTIONS[selected.type].map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* ── Section 2: Data Source (varies by component type) ── */}
            {selected.type === "CCTV" && (
              <AccordionItem value="data-source">
                <AccordionTrigger>Data Source</AccordionTrigger>
                <AccordionContent>
                  <div className="flex flex-col gap-2">
                    <Field label="Simulation Stream">
                      <Select
                        disabled={isReadOnly || allStreams.length === 0}
                        onValueChange={(value) =>
                          onUpdateItem(selected.id, { props: { videoSource: "simulation", simulationStream: value } })
                        }
                        value={getSimulationStream(selected.props.simulationStream)?.name ?? ""}
                      >
                        <SelectTrigger
                          className={`w-full ${isReadOnly || allStreams.length === 0 ? "pointer-events-none opacity-60" : ""}`}
                        >
                          <SelectValue
                            placeholder={allStreams.length === 0 ? "No simulation streams available" : "Select a feed"}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {allStreams.map((stream) => (
                            <SelectItem key={stream.name} value={stream.name}>
                              {stream.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-[10px] text-muted-foreground">
                        Feeds loop sample footage in sync with the clock. Recordings are {SEGMENT_SEC} s clips.
                      </p>
                    </Field>
                  </div>
                </AccordionContent>
              </AccordionItem>
            )}

            {selected.type === "CCTV" && (
              <AccordionItem value="plugins">
                <AccordionTrigger>Intelligence Plugins</AccordionTrigger>
                <AccordionContent>
                  <CctvPluginsSection
                    configs={normalizePlugins(selected.props.plugins)}
                    isReadOnly={isReadOnly}
                    onChange={(next) =>
                      onUpdateItem(selected.id, {
                        props: { plugins: next as unknown as import("../-helpers/types").JsonValue },
                      })
                    }
                  />
                </AccordionContent>
              </AccordionItem>
            )}

            {selected.type === "Sensor" && (
              <AccordionItem value="data-source">
                <AccordionTrigger>Data Source</AccordionTrigger>
                <AccordionContent>
                  <div className="flex flex-col gap-2">
                    <Field label="Data Source">
                      <Select
                        disabled={isReadOnly}
                        onValueChange={(value) => onUpdateItem(selected.id, { props: { sensorDataSource: value } })}
                        value={String(selected.props.sensorDataSource ?? "simulation")}
                      >
                        <SelectTrigger className={`w-full ${isReadOnly ? "pointer-events-none opacity-60" : ""}`}>
                          <SelectValue placeholder="Select data source" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="simulation">Simulation</SelectItem>
                          <SelectItem value="http-pull">HTTP Pull</SelectItem>
                          <SelectItem value="http-push">HTTP Push / Ingest</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>

                    {String(selected.props.sensorDataSource ?? "simulation") === "simulation" ? (
                      <>
                        <Field label="Simulation Device">
                          <Select
                            disabled={isReadOnly}
                            onValueChange={(value) => {
                              const device = allSensorDevices.find((s) => s.deviceId === value);
                              onUpdateItem(selected.id, {
                                props: {
                                  simulationDeviceId: value,
                                  sensorType: device?.sensorType ?? "",
                                },
                              });
                            }}
                            value={
                              allSensorDevices.some((device) => device.deviceId === selected.props.simulationDeviceId)
                                ? String(selected.props.simulationDeviceId)
                                : ""
                            }
                          >
                            <SelectTrigger className={`w-full ${isReadOnly ? "pointer-events-none opacity-60" : ""}`}>
                              <SelectValue placeholder="Select a sensor device" />
                            </SelectTrigger>
                            <SelectContent>
                              {allSensorDevices.map((s) => (
                                <SelectItem key={s.deviceId} value={s.deviceId}>
                                  {s.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Poll Interval (s)">
                          <Input
                            className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                            onChange={(e) =>
                              onUpdateItem(selected.id, { props: { pollInterval: Number(e.target.value) } })
                            }
                            placeholder="e.g. 30"
                            readOnly={isReadOnly}
                            type="number"
                            value={String(selected.props.pollInterval ?? "")}
                          />
                        </Field>
                      </>
                    ) : String(selected.props.sensorDataSource ?? "") === "http-pull" ? (
                      <>
                        <Field label="Pull URL">
                          <Input
                            className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                            onChange={(e) => onUpdateItem(selected.id, { props: { pullUrl: e.target.value } })}
                            placeholder="http://device-ip:8080/sensor/reading"
                            readOnly={isReadOnly}
                            value={String(selected.props.pullUrl ?? "")}
                          />
                        </Field>
                        <Field label="Sensor Type">
                          <Select
                            disabled={isReadOnly}
                            onValueChange={(value) => onUpdateItem(selected.id, { props: { sensorType: value } })}
                            value={String(selected.props.sensorType ?? "")}
                          >
                            <SelectTrigger className={isReadOnly ? "pointer-events-none opacity-60" : ""}>
                              <SelectValue placeholder="Select sensor type" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="temperature">Temperature</SelectItem>
                              <SelectItem value="humidity">Humidity</SelectItem>
                              <SelectItem value="pressure">Pressure</SelectItem>
                              <SelectItem value="air_quality">Air Quality</SelectItem>
                              <SelectItem value="vibration">Vibration</SelectItem>
                              <SelectItem value="motion">Motion</SelectItem>
                              <SelectItem value="leak">Leak</SelectItem>
                              <SelectItem value="light">Light</SelectItem>
                              <SelectItem value="door_contact">Door Contact</SelectItem>
                              <SelectItem value="battery">Battery</SelectItem>
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Unit">
                          <Input
                            className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                            onChange={(e) => onUpdateItem(selected.id, { props: { unit: e.target.value } })}
                            placeholder="e.g. °C, %, ppm"
                            readOnly={isReadOnly}
                            value={String(selected.props.unit ?? "")}
                          />
                        </Field>
                        <Field label="Alert Threshold">
                          <Input
                            className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                            onChange={(e) =>
                              onUpdateItem(selected.id, { props: { threshold: Number(e.target.value) } })
                            }
                            placeholder="e.g. 50"
                            readOnly={isReadOnly}
                            type="number"
                            value={String(selected.props.threshold ?? "")}
                          />
                        </Field>
                        <Field label="Payload Format">
                          <Select
                            disabled={isReadOnly}
                            onValueChange={(value) => onUpdateItem(selected.id, { props: { payloadFormat: value } })}
                            value={String(selected.props.payloadFormat ?? "facilix")}
                          >
                            <SelectTrigger className={isReadOnly ? "pointer-events-none opacity-60" : ""}>
                              <SelectValue placeholder="Select format" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="facilix">Facilix</SelectItem>
                              <SelectItem value="thingsboard">ThingsBoard</SelectItem>
                              <SelectItem value="senml">SenML (RFC 8428)</SelectItem>
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Poll Interval (s)">
                          <Input
                            className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                            onChange={(e) =>
                              onUpdateItem(selected.id, { props: { pollInterval: Number(e.target.value) } })
                            }
                            placeholder="e.g. 30"
                            readOnly={isReadOnly}
                            type="number"
                            value={String(selected.props.pollInterval ?? "")}
                          />
                        </Field>
                      </>
                    ) : (
                      <>
                        <Field label="Ingest Endpoint">
                          <Input
                            className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                            placeholder="POST /api/sensors/ingest/{device_id}"
                            readOnly
                            value={`/api/sensors/ingest/${selected.id}`}
                          />
                        </Field>
                        <Field label="Payload Format">
                          <Select
                            disabled={isReadOnly}
                            onValueChange={(value) => onUpdateItem(selected.id, { props: { payloadFormat: value } })}
                            value={String(selected.props.payloadFormat ?? "facilix")}
                          >
                            <SelectTrigger className={isReadOnly ? "pointer-events-none opacity-60" : ""}>
                              <SelectValue placeholder="Select format" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="facilix">Facilix</SelectItem>
                              <SelectItem value="thingsboard">ThingsBoard</SelectItem>
                              <SelectItem value="senml">SenML (RFC 8428)</SelectItem>
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Sensor Type">
                          <Select
                            disabled={isReadOnly}
                            onValueChange={(value) => onUpdateItem(selected.id, { props: { sensorType: value } })}
                            value={String(selected.props.sensorType ?? "")}
                          >
                            <SelectTrigger className={isReadOnly ? "pointer-events-none opacity-60" : ""}>
                              <SelectValue placeholder="Select sensor type" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="temperature">Temperature</SelectItem>
                              <SelectItem value="humidity">Humidity</SelectItem>
                              <SelectItem value="pressure">Pressure</SelectItem>
                              <SelectItem value="air_quality">Air Quality</SelectItem>
                              <SelectItem value="vibration">Vibration</SelectItem>
                              <SelectItem value="motion">Motion</SelectItem>
                              <SelectItem value="leak">Leak</SelectItem>
                              <SelectItem value="light">Light</SelectItem>
                              <SelectItem value="door_contact">Door Contact</SelectItem>
                              <SelectItem value="battery">Battery</SelectItem>
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Unit">
                          <Input
                            className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                            onChange={(e) => onUpdateItem(selected.id, { props: { unit: e.target.value } })}
                            placeholder="e.g. °C, %, ppm"
                            readOnly={isReadOnly}
                            value={String(selected.props.unit ?? "")}
                          />
                        </Field>
                        <Field label="Alert Threshold">
                          <Input
                            className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                            onChange={(e) =>
                              onUpdateItem(selected.id, { props: { threshold: Number(e.target.value) } })
                            }
                            placeholder="e.g. 50"
                            readOnly={isReadOnly}
                            type="number"
                            value={String(selected.props.threshold ?? "")}
                          />
                        </Field>
                      </>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            )}

            {selected.type === "Signal" && (
              <AccordionItem value="data-source">
                <AccordionTrigger>Data Source</AccordionTrigger>
                <AccordionContent>
                  <div className="flex flex-col gap-2">
                    <Field label="Device ID">
                      <Input
                        className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                        onChange={(e) => onUpdateItem(selected.id, { props: { deviceId: e.target.value } })}
                        placeholder="e.g. gw-delta-03"
                        readOnly={isReadOnly}
                        value={String(selected.props.deviceId ?? "")}
                      />
                    </Field>
                    <Field label="Signal Strength">
                      <Input
                        className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                        onChange={(e) => onUpdateItem(selected.id, { props: { strength: Number(e.target.value) } })}
                        placeholder="0–100 %"
                        readOnly={isReadOnly}
                        type="number"
                        value={String(selected.props.strength ?? "")}
                      />
                    </Field>
                    <Field label="Frequency (MHz)">
                      <Input
                        className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                        onChange={(e) => onUpdateItem(selected.id, { props: { frequency: Number(e.target.value) } })}
                        placeholder="e.g. 2400"
                        readOnly={isReadOnly}
                        type="number"
                        value={String(selected.props.frequency ?? "")}
                      />
                    </Field>
                    <Field label="Protocol">
                      <Select
                        disabled={isReadOnly}
                        onValueChange={(value) => onUpdateItem(selected.id, { props: { protocol: value } })}
                        value={String(selected.props.protocol ?? "")}
                      >
                        <SelectTrigger className={isReadOnly ? "pointer-events-none opacity-60" : ""}>
                          <SelectValue placeholder="Select protocol" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="wifi">Wi-Fi</SelectItem>
                          <SelectItem value="zigbee">Zigbee</SelectItem>
                          <SelectItem value="zwave">Z-Wave</SelectItem>
                          <SelectItem value="lorawan">LoRaWAN</SelectItem>
                          <SelectItem value="bluetooth">Bluetooth</SelectItem>
                          <SelectItem value="cellular">Cellular</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field label="Host">
                      <Input
                        className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                        onChange={(e) => onUpdateItem(selected.id, { props: { host: e.target.value } })}
                        placeholder="e.g. 192.168.1.1"
                        readOnly={isReadOnly}
                        value={String(selected.props.host ?? "")}
                      />
                    </Field>
                    <Field label="Port">
                      <Input
                        className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                        onChange={(e) => onUpdateItem(selected.id, { props: { port: Number(e.target.value) } })}
                        placeholder="e.g. 8080"
                        readOnly={isReadOnly}
                        type="number"
                        value={String(selected.props.port ?? "")}
                      />
                    </Field>
                  </div>
                </AccordionContent>
              </AccordionItem>
            )}
          </Accordion>
        )}
      </div>
    </ScrollArea>
  );
}

/** Small wrapper for a labelled field row. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Label className="flex-col items-stretch gap-1 leading-normal">
      <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
      {children}
    </Label>
  );
}

// ─── Intelligence Plugins section (CCTV) ───────────────────────────────────

/** Replace or remove a plugin entry inside the stored array. */
function updatePlugin(
  configs: DevicePluginConfig[],
  pluginId: string,
  patch: (current: DevicePluginConfig) => DevicePluginConfig,
): DevicePluginConfig[] {
  const idx = configs.findIndex((c) => c.pluginId === pluginId);
  if (idx === -1) return configs;
  return configs.map((c, i) => (i === idx ? patch(c) : c));
}

function removePlugin(configs: DevicePluginConfig[], pluginId: string): DevicePluginConfig[] {
  return configs.filter((c) => c.pluginId !== pluginId);
}

function addPlugin(configs: DevicePluginConfig[], plugin: Plugin): DevicePluginConfig[] {
  if (configs.some((c) => c.pluginId === plugin.id)) return configs;
  return [...configs, createPluginConfig(plugin)];
}

function CctvPluginsSection({
  configs,
  isReadOnly,
  onChange,
}: {
  configs: DevicePluginConfig[];
  isReadOnly: boolean;
  onChange: (next: DevicePluginConfig[]) => void;
}) {
  const installedIds = new Set(configs.map((c) => c.pluginId));
  const available = PLUGINS.filter((p) => !installedIds.has(p.id));

  return (
    <div className="flex flex-col gap-3">
      {isReadOnly && (
        <p className="rounded-none bg-muted px-2 py-1 text-[11px] text-muted-foreground">
          Read-only — switch to Edit to modify
        </p>
      )}

      {configs.length === 0 && (
        <div className="flex flex-col items-start gap-1 rounded-none border border-dashed border-border bg-muted/20 p-3 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-1.5 font-medium text-foreground/70">
            <ShieldAlertIcon className="size-3.5" />
            No intelligence plugins installed
          </div>
          <p className="text-[10px] leading-snug text-muted-foreground">
            Add an operational plugin to protect an area, enforce compliance, monitor a loading bay, or spot safety
            risks.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        {configs.map((config) => {
          const plugin = getPlugin(config.pluginId);
          if (!plugin) return null;
          return (
            <PluginCard
              config={config}
              isReadOnly={isReadOnly}
              key={config.pluginId}
              onChange={(patch) => onChange(updatePlugin(configs, config.pluginId, patch))}
              onRemove={() => onChange(removePlugin(configs, config.pluginId))}
              plugin={plugin}
            />
          );
        })}
      </div>

      {!isReadOnly && available.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-border pt-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-muted-foreground">Add Operational Plugin</span>
            <span className="font-mono text-[9px] text-muted-foreground uppercase">Outcome Catalog</span>
          </div>
          <div className="flex flex-col gap-1">
            {available.map((plugin) => (
              <Button
                className="h-auto justify-between rounded-none px-2 py-1.5 text-left"
                key={plugin.id}
                onClick={() => onChange(addPlugin(configs, plugin))}
                size="sm"
                variant="outline"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-foreground/80">{plugin.name}</span>
                    <span className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[8px] text-muted-foreground uppercase">
                      {plugin.category}
                    </span>
                  </span>
                  <span className="text-[10px] font-normal text-muted-foreground">{plugin.description}</span>
                  <span className="truncate text-[9px] font-normal text-muted-foreground">
                    Best for: {plugin.recommendedFor.join(" · ")}
                  </span>
                </span>
                <PlusIcon className="size-3.5 text-muted-foreground" />
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function PluginCard({
  plugin,
  config,
  isReadOnly,
  onChange,
  onRemove,
}: {
  plugin: Plugin;
  config: DevicePluginConfig;
  isReadOnly: boolean;
  onChange: (patch: (current: DevicePluginConfig) => DevicePluginConfig) => void;
  onRemove: () => void;
}) {
  return (
    <Collapsible className="flex flex-col rounded-none border border-border bg-muted/10">
      <div className="flex items-center justify-between border-b border-border bg-muted/30 px-2 py-1 font-mono text-[8px] tracking-wider text-muted-foreground uppercase">
        <span>{plugin.category}</span>
        <span>{plugin.kind === "segment-understanding" ? "vision + scene review" : "vision model"}</span>
      </div>
      <CollapsibleTrigger className="group/collapsible flex w-full items-start justify-between gap-2 p-2 text-left">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <ChevronDownIcon className="hidden size-3 shrink-0 text-muted-foreground group-data-[state=closed]/collapsible:inline" />
            <ChevronUpIcon className="hidden size-3 shrink-0 text-muted-foreground group-data-[state=open]/collapsible:inline" />
            <ShieldAlertIcon className="size-3.5 shrink-0 text-foreground/70" />
            <p className="truncate text-[11px] font-medium text-foreground/90">{plugin.name}</p>
          </div>
          <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">{plugin.description}</p>
        </div>
        <div className="flex items-center gap-1">
          {!isReadOnly && (
            <Button
              aria-label={`Remove ${plugin.name}`}
              className="text-muted-foreground hover:text-destructive"
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              size="icon-xs"
              variant="ghost"
            >
              <XIcon className="size-3.5" />
            </Button>
          )}
        </div>
      </CollapsibleTrigger>

      <CollapsibleContent>
        <div className="flex flex-col gap-2 p-2 pt-0">
          <div className="grid grid-cols-2 gap-2 border-y py-2">
            <div className="min-w-0">
              <p className="font-mono text-[8px] tracking-wider text-muted-foreground uppercase">Watches</p>
              <p className="mt-0.5 text-[9px] leading-snug text-foreground/70">{plugin.watchFor.join(" · ")}</p>
            </div>
            <div className="min-w-0 border-l pl-2">
              <p className="font-mono text-[8px] tracking-wider text-muted-foreground uppercase">Alerts when</p>
              <p className="mt-0.5 text-[9px] leading-snug text-foreground/70">{plugin.alertsWhen.join(" · ")}</p>
            </div>
          </div>

          {/* Enable switch */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-foreground/80">Enabled</p>
              <p className="text-[10px] text-muted-foreground">Run analysis and raise alerts.</p>
            </div>
            <Switch
              aria-label={`Enable ${plugin.name}`}
              checked={config.enabled}
              disabled={isReadOnly}
              onCheckedChange={(checked) => onChange((c) => ({ ...c, enabled: checked }))}
              size="sm"
            />
          </div>

          <WorkflowInputConfig config={config} isReadOnly={isReadOnly} onChange={onChange} plugin={plugin} />

          {plugin.kind === "segment-understanding" && config.kind === "segment-understanding" && (
            <SegmentAnalysisConfig config={config} isReadOnly={isReadOnly} onChange={onChange} />
          )}

          {plugin.kind === "workflow-object-detection" && config.kind === "workflow-object-detection" && (
            <DetectionPluginConfig config={config} isReadOnly={isReadOnly} onChange={onChange} />
          )}

          <div className="flex flex-col gap-2 border-t border-border pt-2">
            <div>
              <p className="text-[11px] font-medium text-foreground/80">Event evidence</p>
              <p className="text-[10px] text-muted-foreground">
                Attach reviewable evidence when this plugin raises an alert.
              </p>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-muted-foreground">Source video clip</span>
              <Switch
                aria-label={`Attach video for ${plugin.name}`}
                checked={config.evidence.attachVideo}
                disabled={isReadOnly}
                onCheckedChange={(checked) =>
                  onChange((current) => ({
                    ...current,
                    evidence: { ...current.evidence, attachVideo: checked },
                  }))
                }
                size="sm"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-muted-foreground">Annotated frames</span>
              <Switch
                aria-label={`Attach annotated frames for ${plugin.name}`}
                checked={config.evidence.attachAnnotatedFrames}
                disabled={isReadOnly}
                onCheckedChange={(checked) =>
                  onChange((current) => ({
                    ...current,
                    evidence: { ...current.evidence, attachAnnotatedFrames: checked },
                  }))
                }
                size="sm"
              />
            </div>
            {config.evidence.attachAnnotatedFrames && (
              <Field label="Maximum Annotated Images">
                <Input
                  className={isReadOnly ? "pointer-events-none opacity-60" : ""}
                  max={3}
                  min={1}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    onChange((current) => ({
                      ...current,
                      evidence: {
                        ...current.evidence,
                        maxAnnotatedFrames: Number.isFinite(value) ? Math.max(1, Math.min(3, value)) : 3,
                      },
                    }));
                  }}
                  readOnly={isReadOnly}
                  type="number"
                  value={String(config.evidence.maxAnnotatedFrames)}
                />
              </Field>
            )}
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function WorkflowInputConfig({
  plugin,
  config,
  isReadOnly,
  onChange,
}: {
  plugin: Plugin;
  config: DevicePluginConfig;
  isReadOnly: boolean;
  onChange: (patch: (current: DevicePluginConfig) => DevicePluginConfig) => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-2">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Model">
          <Input className="font-mono text-[10px]" readOnly value={plugin.workflow.workflowId} />
        </Field>
        <Field label="Detection Confidence">
          <Input
            className={isReadOnly ? "pointer-events-none opacity-60" : ""}
            max={1}
            min={0}
            onChange={(event) => {
              const value = Number(event.target.value);
              onChange((current) => ({
                ...current,
                minConfidence: Number.isFinite(value) && value >= 0 && value <= 1 ? value : DEFAULT_PLUGIN_CONFIDENCE,
              }));
            }}
            readOnly={isReadOnly}
            step={0.05}
            type="number"
            value={String(config.minConfidence)}
          />
        </Field>
      </div>
      <Field label="Objects to Monitor">
        {/* Saved on blur: parsing each keystroke would drop the comma before the next label. */}
        <Input
          className={isReadOnly ? "pointer-events-none opacity-60" : ""}
          defaultValue={config.classes?.join(", ") ?? ""}
          key={config.classes?.join(", ") ?? ""}
          onBlur={(event) => {
            const value = event.target.value.trim();
            if (value === (config.classes?.join(", ") ?? "")) return;
            const classes = value
              ? value
                  .split(",")
                  .map((entry) => entry.trim())
                  .filter(Boolean)
              : undefined;
            onChange((current) => ({ ...current, classes }));
          }}
          placeholder="All workflow labels"
          readOnly={isReadOnly}
        />
      </Field>
      <p className="text-[10px] text-muted-foreground">
        Plugins sharing this workflow reuse one inference pass. Results are filtered per plugin afterward.
      </p>
    </div>
  );
}

// ── Segment-Analysis Config Form ──────────────────────────────────────

function SegmentAnalysisConfig({
  config,
  isReadOnly,
  onChange,
}: {
  config: SegmentAnalysisDeviceConfig;
  isReadOnly: boolean;
  onChange: (patch: (current: DevicePluginConfig) => DevicePluginConfig) => void;
}) {
  const alerts = config.alerts ?? [];

  function updateAlert(index: number, patch: (alert: SceneAlertRule) => SceneAlertRule) {
    onChange((c) => {
      const curr = c as SegmentAnalysisDeviceConfig;
      const newAlerts = curr.alerts.map((a, i) => (i === index ? patch(a) : a));
      return { ...curr, alerts: newAlerts };
    });
  }

  function removeAlert(index: number) {
    onChange((c) => {
      const curr = c as SegmentAnalysisDeviceConfig;
      return { ...curr, alerts: curr.alerts.filter((_, i) => i !== index) };
    });
  }

  function addAlert() {
    onChange((c) => {
      const curr = c as SegmentAnalysisDeviceConfig;
      const newAlert: SceneMatchAlertRule = {
        kind: "scene-match",
        enabled: true,
        description: "",
        severity: "warn",
      };
      return { ...curr, alerts: [...curr.alerts, newAlert] };
    });
  }

  return (
    <>
      {/* Legacy Prompt */}
      <div className="flex flex-col gap-1.5 border-t border-border pt-2">
        <span className="text-[11px] font-medium text-muted-foreground">Review Guidance</span>
        <textarea
          aria-label="Review guidance"
          className={`h-20 w-full min-w-0 resize-none rounded-none border border-input bg-transparent px-2.5 py-1 text-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-xs dark:bg-input/30 dark:disabled:bg-input/80 ${
            isReadOnly ? "pointer-events-none opacity-60" : ""
          }`}
          disabled={isReadOnly}
          onChange={(e) =>
            onChange((c) => ({
              ...(c as SegmentAnalysisDeviceConfig),
              prompt: e.target.value,
            }))
          }
          placeholder="Describe what anomalies to look for in this CCTV feed…"
          value={config.prompt}
        />
        <p className="text-[10px] text-muted-foreground">Guidance used when reviewing each recorded segment.</p>
      </div>

      {/* Scene Alert Rules */}
      <div className="flex flex-col gap-2 border-t border-border pt-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-muted-foreground">Operational Rules</span>
          {!isReadOnly && (
            <Button className="h-5 px-1.5 text-[10px]" onClick={addAlert} size="sm" variant="outline">
              <PlusIcon className="mr-0.5 size-2.5" />
              Add rule
            </Button>
          )}
        </div>

        {alerts.length === 0 && <p className="text-[10px] text-muted-foreground">No operational rules configured.</p>}

        {alerts.map((alert, index) => (
          <div className="flex flex-col gap-1.5 rounded-none border bg-muted/20 p-2" key={index}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Switch
                  aria-label={`Enable scene alert ${index + 1}`}
                  checked={alert.enabled}
                  disabled={isReadOnly}
                  onCheckedChange={(checked) => updateAlert(index, (a) => ({ ...a, enabled: checked }))}
                  size="sm"
                />
                <span className="text-[10px] font-medium text-foreground/80">Risk Condition</span>
              </div>
              {!isReadOnly && (
                <Button
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => removeAlert(index)}
                  size="icon-xs"
                  variant="ghost"
                >
                  <Trash2 className="size-3" />
                </Button>
              )}
            </div>

            <textarea
              aria-label="Risk condition"
              className={`h-16 w-full min-w-0 resize-none rounded-none border border-input bg-transparent px-2 py-1 text-[10px] transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 dark:bg-input/30 dark:disabled:bg-input/80 ${
                isReadOnly ? "pointer-events-none opacity-60" : ""
              }`}
              disabled={isReadOnly}
              onChange={(e) => updateAlert(index, (a) => ({ ...a, description: e.target.value }))}
              placeholder="Describe a visible condition that should trigger an alert…"
              value={alert.kind === "scene-match" ? alert.description : ""}
            />

            <div className="flex items-center gap-2">
              <select
                aria-label="Severity"
                className="h-6 flex-1 rounded-none border border-input bg-muted/30 px-1.5 text-[10px] text-foreground/80 disabled:opacity-60"
                disabled={isReadOnly}
                onChange={(e) =>
                  updateAlert(index, (a) => ({
                    ...a,
                    severity: e.target.value as import("#/lib/monitoring/plugins").AlertSeverity,
                  }))
                }
                value={alert.severity}
              >
                <option value="info">Info</option>
                <option value="warn">Warning</option>
                <option value="error">Error</option>
              </select>
            </div>
          </div>
        ))}
      </div>

      {/* Legacy Severity */}
      <div className="flex flex-col gap-1.5 border-t border-border pt-2">
        <span className="text-[11px] font-medium text-muted-foreground">Default Severity</span>
        <select
          aria-label="Severity"
          className="h-8 rounded-none border border-input bg-muted/30 px-2 text-xs text-foreground/80 disabled:opacity-60"
          disabled={isReadOnly}
          onChange={(e) =>
            onChange((c) => ({
              ...(c as SegmentAnalysisDeviceConfig),
              severity: e.target.value as SegmentAnalysisDeviceConfig["severity"],
            }))
          }
          value={config.severity}
        >
          <option value="info">Info</option>
          <option value="warn">Warning</option>
          <option value="error">Error</option>
        </select>
      </div>
    </>
  );
}

// ── Workflow Object Detection Config Form ──────────────────────────────

function DetectionPluginConfig({
  config,
  isReadOnly,
  onChange,
}: {
  config: WorkflowObjectDetectionDeviceConfig;
  isReadOnly: boolean;
  onChange: (patch: (current: DevicePluginConfig) => DevicePluginConfig) => void;
}) {
  const alerts = config.alerts ?? [];

  function updateAlert(index: number, patch: (alert: DetectionAlertRule) => DetectionAlertRule) {
    onChange((c) => {
      const curr = c as WorkflowObjectDetectionDeviceConfig;
      const newAlerts = curr.alerts.map((a, i) => (i === index ? patch(a) : a));
      return { ...curr, alerts: newAlerts };
    });
  }

  function removeAlert(index: number) {
    onChange((c) => {
      const curr = c as WorkflowObjectDetectionDeviceConfig;
      return { ...curr, alerts: curr.alerts.filter((_, i) => i !== index) };
    });
  }

  function addAlert(kind: "count-threshold" | "object-enters" | "object-leaves") {
    onChange((c) => {
      const curr = c as WorkflowObjectDetectionDeviceConfig;
      let newAlert: DetectionAlertRule;
      if (kind === "count-threshold") {
        newAlert = {
          kind: "count-threshold",
          enabled: true,
          threshold: DEFAULT_COUNTING_THRESHOLD,
          operator: DEFAULT_COUNTING_OPERATOR,
          thresholdMode: "max-per-frame",
          severity: "warn",
        };
      } else if (kind === "object-enters") {
        newAlert = { kind: "object-enters", enabled: true, severity: "warn" };
      } else {
        newAlert = { kind: "object-leaves", enabled: true, severity: "warn" };
      }
      return { ...curr, alerts: [...curr.alerts, newAlert] };
    });
  }

  return (
    <>
      {/* Alert Rules */}
      <div className="flex flex-col gap-2 border-t border-border pt-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-muted-foreground">Operational Rules</span>
          {!isReadOnly && (
            <div className="flex gap-1">
              <Button
                className="h-5 px-1.5 text-[10px]"
                onClick={() => addAlert("count-threshold")}
                size="sm"
                variant="outline"
              >
                <PlusIcon className="mr-0.5 size-2.5" />
                Limit
              </Button>
              <Button
                className="h-5 px-1.5 text-[10px]"
                onClick={() => addAlert("object-enters")}
                size="sm"
                variant="outline"
              >
                <PlusIcon className="mr-0.5 size-2.5" />
                Arrives
              </Button>
              <Button
                className="h-5 px-1.5 text-[10px]"
                onClick={() => addAlert("object-leaves")}
                size="sm"
                variant="outline"
              >
                <PlusIcon className="mr-0.5 size-2.5" />
                Leaves
              </Button>
            </div>
          )}
        </div>

        {alerts.length === 0 && <p className="text-[10px] text-muted-foreground">No operational rules configured.</p>}

        {alerts.map((alert, index) => (
          <div className="flex flex-col gap-1.5 rounded-none border bg-muted/20 p-2" key={index}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Switch
                  aria-label={`Enable alert ${index + 1}`}
                  checked={alert.enabled}
                  disabled={isReadOnly}
                  onCheckedChange={(checked) => updateAlert(index, (a) => ({ ...a, enabled: checked }))}
                  size="sm"
                />
                <span className="text-[10px] font-medium text-foreground/80">
                  {alert.kind === "count-threshold" && "Occupancy limit"}
                  {alert.kind === "object-enters" && "Arrival or entry"}
                  {alert.kind === "object-leaves" && "Departure or exit"}
                </span>
              </div>
              {!isReadOnly && (
                <Button
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => removeAlert(index)}
                  size="icon-xs"
                  variant="ghost"
                >
                  <Trash2 className="size-3" />
                </Button>
              )}
            </div>

            {alert.kind === "count-threshold" && (
              <CountThresholdAlertFields
                alert={alert}
                isReadOnly={isReadOnly}
                onChange={(patch) => updateAlert(index, (a) => patch(a as DetectionAlertRule))}
              />
            )}

            {(alert.kind === "object-enters" || alert.kind === "object-leaves") && (
              <TransitionAlertFields
                alert={alert}
                isReadOnly={isReadOnly}
                onChange={(patch) => updateAlert(index, (a) => patch(a as DetectionAlertRule))}
              />
            )}
          </div>
        ))}
      </div>

      {/* Cooldown */}
      <div className="flex flex-col gap-1 border-t border-border pt-2">
        <span className="text-[11px] font-medium text-muted-foreground">Cooldown (Seconds)</span>
        <Input
          aria-label="Cooldown in seconds"
          className={isReadOnly ? "pointer-events-none opacity-60" : ""}
          max={3600}
          min={0}
          onChange={(e) => {
            const v = Number(e.target.value);
            onChange((c) => ({
              ...(c as WorkflowObjectDetectionDeviceConfig),
              cooldownSec: Number.isFinite(v) && v >= 0 ? v : undefined,
            }));
          }}
          readOnly={isReadOnly}
          type="number"
          value={String(config.cooldownSec ?? "")}
        />
        <p className="text-[10px] text-muted-foreground">
          Minimum seconds between alerts for this plugin. Leave empty for no cooldown.
        </p>
      </div>
    </>
  );
}

function CountThresholdAlertFields({
  alert,
  isReadOnly,
  onChange,
}: {
  alert: CountThresholdAlertRule;
  isReadOnly: boolean;
  onChange: (patch: (alert: DetectionAlertRule) => DetectionAlertRule) => void;
}) {
  return (
    <>
      <div className="flex items-center gap-2">
        <select
          aria-label="Comparison"
          className="h-7 rounded-none border border-input bg-muted/30 px-1.5 text-[10px] text-foreground/80 disabled:opacity-60"
          disabled={isReadOnly}
          onChange={(e) =>
            onChange((a) => ({
              ...a,
              operator: e.target.value as ComparisonOperator,
            }))
          }
          value={alert.operator}
        >
          <option value="gt">&gt;</option>
          <option value="gte">&ge;</option>
          <option value="lt">&lt;</option>
          <option value="lte">&le;</option>
          <option value="eq">=</option>
        </select>
        <Input
          aria-label="Threshold"
          className={isReadOnly ? "pointer-events-none flex-1 opacity-60" : "flex-1"}
          max={10000}
          min={0}
          onChange={(e) => {
            const v = Number(e.target.value);
            onChange((a) => ({
              ...a,
              threshold: Number.isFinite(v) ? v : DEFAULT_COUNTING_THRESHOLD,
            }));
          }}
          readOnly={isReadOnly}
          type="number"
          value={String(alert.threshold)}
        />
      </div>
      <div className="flex items-center gap-2">
        <select
          aria-label="Counting mode"
          className="h-7 flex-1 rounded-none border border-input bg-muted/30 px-1.5 text-[10px] text-foreground/80 disabled:opacity-60"
          disabled={isReadOnly}
          onChange={(e) =>
            onChange((a) => ({
              ...a,
              thresholdMode: e.target.value as ThresholdMode,
            }))
          }
          value={alert.thresholdMode}
        >
          <option value="max-per-frame">Max per Frame</option>
          <option value="total-detections">Total Detections</option>
          <option value="unique-tracks">Unique Tracks</option>
        </select>
        <select
          aria-label="Severity"
          className="h-7 rounded-none border border-input bg-muted/30 px-1.5 text-[10px] text-foreground/80 disabled:opacity-60"
          disabled={isReadOnly}
          onChange={(e) =>
            onChange((a) => ({
              ...a,
              severity: e.target.value as import("#/lib/monitoring/plugins").AlertSeverity,
            }))
          }
          value={alert.severity}
        >
          <option value="info">Info</option>
          <option value="warn">Warn</option>
          <option value="error">Error</option>
        </select>
      </div>
    </>
  );
}

function TransitionAlertFields({
  alert,
  isReadOnly,
  onChange,
}: {
  alert: DetectionAlertRule;
  isReadOnly: boolean;
  onChange: (patch: (alert: DetectionAlertRule) => DetectionAlertRule) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Input
        className={isReadOnly ? "pointer-events-none flex-1 opacity-60" : "flex-1"}
        onChange={(e) => {
          const val = e.target.value.trim();
          const labels =
            val.length > 0
              ? val
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean)
              : undefined;
          onChange((a) => ({
            ...a,
            labels,
          }));
        }}
        readOnly={isReadOnly}
        placeholder="Labels (optional, comma-separated)"
        value={"labels" in alert && alert.labels ? alert.labels.join(", ") : ""}
      />
      <select
        aria-label="Severity"
        className="h-7 rounded-none border border-input bg-muted/30 px-1.5 text-[10px] text-foreground/80 disabled:opacity-60"
        disabled={isReadOnly}
        onChange={(e) =>
          onChange((a) => ({
            ...a,
            severity: e.target.value as import("#/lib/monitoring/plugins").AlertSeverity,
          }))
        }
        value={alert.severity}
      >
        <option value="info">Info</option>
        <option value="warn">Warn</option>
        <option value="error">Error</option>
      </select>
    </div>
  );
}
