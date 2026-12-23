import { MousePointerClickIcon, Trash2Icon } from "lucide-react";
import { useId } from "react";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "#/components/ui/accordion";
import { Button } from "#/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty";
import { Field, FieldLabel } from "#/components/ui/field";
import { Input } from "#/components/ui/input";
import { ScrollArea } from "#/components/ui/scroll-area";
import { normalizePlugins } from "#/lib/monitoring/plugins";
import { getSimulationStream, listSimulationStreams, SEGMENT_SEC } from "#/lib/simulation/cctv";
import { listSimulationSensors } from "#/lib/simulation/sensors";
import type {
  JsonObject,
  JsonValue,
  PlacedItem,
  PropertiesPanelProps,
} from "#/routes/(platform)/facility.$id/-helpers/types";
import { DEFAULT_ICON_SHAPES, ICON_SHAPE_OPTIONS } from "#/routes/(platform)/facility.$id/-helpers/types";
import { ZONE_TYPE_CONFIGS } from "#/routes/(platform)/facility.$id/-helpers/zone-types";

import { PluginSettings } from "./plugin-settings";
import { NumberField, SelectField, TextAreaField, TextField } from "./property-fields";

const PAYLOAD_FORMATS = [
  { label: "Facilix", value: "facilix" },
  { label: "ThingsBoard", value: "thingsboard" },
  { label: "SenML (RFC 8428)", value: "senml" },
];

const SENSOR_TYPES = [
  { label: "Temperature", value: "temperature" },
  { label: "Humidity", value: "humidity" },
  { label: "Pressure", value: "pressure" },
  { label: "Air Quality", value: "air_quality" },
  { label: "Vibration", value: "vibration" },
  { label: "Motion", value: "motion" },
  { label: "Leak", value: "leak" },
  { label: "Light", value: "light" },
  { label: "Door Contact", value: "door_contact" },
  { label: "Battery", value: "battery" },
];

const SIGNAL_PROTOCOLS = [
  { label: "Wi-Fi", value: "wifi" },
  { label: "Zigbee", value: "zigbee" },
  { label: "Z-Wave", value: "zwave" },
  { label: "LoRaWAN", value: "lorawan" },
  { label: "Bluetooth", value: "bluetooth" },
  { label: "Cellular", value: "cellular" },
];

interface SectionProps {
  item: PlacedItem;
  onChange: (props: JsonObject) => void;
}

function text(value: JsonValue | undefined, fallback = ""): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function number(value: JsonValue | undefined): number | null {
  return value === undefined || value === null || value === "" ? null : Number(value);
}

/** Settings of the item selected in Edit mode. */
export function PropertiesPanel({
  placedItems,
  selectedItemId,
  onUpdateItem,
  onUpdateLayout,
  onDeleteItem,
}: PropertiesPanelProps) {
  const item = placedItems.find((placed) => placed.id === selectedItemId);

  if (!item) {
    return (
      <Empty className="h-full border-0">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <MousePointerClickIcon />
          </EmptyMedia>
          <EmptyTitle>Nothing Selected</EmptyTitle>
          <EmptyDescription>Select a zone or device on the map to change its settings.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const updateProps = (props: JsonObject) => onUpdateItem(item.id, { props });

  return (
    <ScrollArea className="h-full">
      {/* The key drops what was typed for one item before another is shown. */}
      <div className="flex flex-col gap-2 p-4" key={item.id}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate font-heading text-sm font-medium">{item.name || item.type}</h2>
            <p className="text-xs text-muted-foreground">{describeItem(item, placedItems)}</p>
          </div>
          <Button
            aria-label={`Delete ${item.name || item.type}`}
            className="text-destructive"
            onClick={() => onDeleteItem(item.id)}
            size="icon-sm"
            variant="ghost"
          >
            <Trash2Icon />
          </Button>
        </div>

        <Accordion defaultValue={["basic-info", "data-source"]} type="multiple">
          <AccordionItem value="basic-info">
            <AccordionTrigger className="items-center">Basic Information</AccordionTrigger>
            <AccordionContent className="flex flex-col gap-4 pb-4">
              <NameField item={item} onChange={(name) => onUpdateItem(item.id, { name })} />
              <div className="grid grid-cols-2 gap-2">
                <NumberField label="Left" onChange={(x) => onUpdateLayout(item.id, { x })} value={Math.round(item.x)} />
                <NumberField label="Top" onChange={(y) => onUpdateLayout(item.id, { y })} value={Math.round(item.y)} />
              </div>
              {item.type === "Zone" ? (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <NumberField
                      label="Width"
                      min={20}
                      onChange={(width) => onUpdateLayout(item.id, { width })}
                      value={item.width}
                    />
                    <NumberField
                      label="Height"
                      min={20}
                      onChange={(height) => onUpdateLayout(item.id, { height })}
                      value={item.height}
                    />
                  </div>
                  <SelectField
                    description="Decides which furniture the 3D view shows."
                    label="Zone Type"
                    onChange={(zoneType) => updateProps({ zoneType })}
                    options={Object.values(ZONE_TYPE_CONFIGS)}
                    value={text(item.props.zoneType, "generic")}
                  />
                </>
              ) : (
                <SelectField
                  label="Icon"
                  onChange={(iconShape) => updateProps({ iconShape })}
                  options={ICON_SHAPE_OPTIONS[item.type]}
                  value={text(item.props.iconShape, DEFAULT_ICON_SHAPES[item.type])}
                />
              )}
              <ColorField item={item} onChange={updateProps} />
              <TextAreaField label="Notes" onChange={(notes) => onUpdateItem(item.id, { notes })} value={item.notes} />
            </AccordionContent>
          </AccordionItem>

          {item.type !== "Zone" ? (
            <AccordionItem value="data-source">
              <AccordionTrigger className="items-center">Data Source</AccordionTrigger>
              <AccordionContent className="flex flex-col gap-4 pb-4">
                {item.type === "CCTV" ? <CameraSource item={item} onChange={updateProps} /> : null}
                {item.type === "Sensor" ? <SensorSource item={item} onChange={updateProps} /> : null}
                {item.type === "Signal" ? <SignalSource item={item} onChange={updateProps} /> : null}
              </AccordionContent>
            </AccordionItem>
          ) : null}

          {item.type === "CCTV" ? (
            <AccordionItem value="plugins">
              <AccordionTrigger className="items-center">Intelligence Plugins</AccordionTrigger>
              <AccordionContent className="pb-4">
                <PluginSettings
                  configs={normalizePlugins(item.props.plugins)}
                  onChange={(plugins) => updateProps({ plugins: plugins as unknown as JsonValue })}
                />
              </AccordionContent>
            </AccordionItem>
          ) : null}
        </Accordion>
      </div>
    </ScrollArea>
  );
}

function describeItem(item: PlacedItem, items: PlacedItem[]): string {
  if (item.type === "Zone") return "Zone";
  const zone = items.find((placed) => placed.id === item.zoneId);
  return zone ? `${item.type} in ${zone.name}` : `${item.type}, outside every zone`;
}

/** Saved while typing, so the map shows the new name at once. */
function NameField({ item, onChange }: { item: PlacedItem; onChange: (name: string) => void }) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>Name</FieldLabel>
      <Input id={id} onChange={(event) => onChange(event.target.value)} value={item.name} />
    </Field>
  );
}

function ColorField({ item, onChange }: SectionProps) {
  const id = useId();
  const color = text(item.props.iconColor, "#3b82f6");
  return (
    <div className="flex items-end gap-2">
      <Field className="w-12 shrink-0">
        <FieldLabel htmlFor={id}>Color</FieldLabel>
        <input
          className="h-8 w-full cursor-pointer border border-input bg-transparent p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
          id={id}
          onChange={(event) => onChange({ iconColor: event.target.value })}
          type="color"
          value={color}
        />
      </Field>
      <TextField
        label="Color Code"
        onChange={(iconColor) => onChange({ iconColor })}
        // The map mixes this color, which only works with all six digits.
        parse={(value) => (/^#[\da-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : null)}
        value={color}
      />
    </div>
  );
}

function CameraSource({ item, onChange }: SectionProps) {
  const streams = listSimulationStreams();
  return (
    <SelectField
      description={`Feeds loop sample footage in step with the clock. Each recording is ${SEGMENT_SEC} seconds long.`}
      label="Simulation Feed"
      onChange={(simulationStream) => onChange({ simulationStream, videoSource: "simulation" })}
      options={streams.map(({ label, name }) => ({ label, value: name }))}
      placeholder="Select a feed"
      value={getSimulationStream(item.props.simulationStream)?.name ?? ""}
    />
  );
}

function SensorSource({ item, onChange }: SectionProps) {
  const source = text(item.props.sensorDataSource, "simulation");
  const simulated = listSimulationSensors();
  const device = simulated.find(({ deviceId }) => deviceId === item.props.simulationDeviceId);
  const unit = text(item.props.unit);

  return (
    <>
      <SelectField
        description={
          source === "http-push"
            ? "Facilix cannot receive pushed readings yet, so this sensor has no data. Choose another source to monitor it."
            : undefined
        }
        label="Source"
        onChange={(sensorDataSource) => onChange({ sensorDataSource })}
        options={[
          { label: "Simulation", value: "simulation" },
          { label: "HTTP Pull", value: "http-pull" },
          { disabled: true, label: "HTTP Push (not available yet)", value: "http-push" },
        ]}
        value={source}
      />

      {source === "simulation" ? (
        <SelectField
          label="Simulated Sensor"
          onChange={(simulationDeviceId) => {
            const next = simulated.find(({ deviceId }) => deviceId === simulationDeviceId);
            if (!next) return;
            const isSameType = next.sensorType === item.props.sensorType;
            onChange({
              sensorType: next.sensorType,
              simulationDeviceId,
              unit: next.measurementRange.unit,
              // A limit in degrees means nothing to a humidity sensor.
              ...(isSameType ? {} : { threshold: 0 }),
            });
          }}
          options={simulated.map(({ deviceId, label }) => ({ label, value: deviceId }))}
          placeholder="Select a sensor"
          value={device?.deviceId ?? ""}
        />
      ) : (
        <>
          {source === "http-pull" ? (
            <TextField
              description="Facilix reads the value from the JSON at this address."
              label="Address"
              onChange={(pullUrl) => onChange({ pullUrl })}
              placeholder="https://sensor.example.com/reading"
              value={text(item.props.pullUrl)}
            />
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <SelectField
              label="Sensor Type"
              onChange={(sensorType) => onChange({ sensorType })}
              options={SENSOR_TYPES}
              placeholder="Select a type"
              value={text(item.props.sensorType)}
            />
            <TextField label="Unit" onChange={(next) => onChange({ unit: next })} placeholder="°C" value={unit} />
          </div>
          <SelectField
            label="Payload Format"
            onChange={(payloadFormat) => onChange({ payloadFormat })}
            options={PAYLOAD_FORMATS}
            value={text(item.props.payloadFormat, "facilix")}
          />
        </>
      )}

      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label={unit ? `Alert Above (${unit})` : "Alert Above"}
          min={0}
          onChange={(threshold) => onChange({ threshold })}
          value={number(item.props.threshold)}
        />
        <NumberField
          label="Check Every (sec)"
          max={3600}
          min={5}
          onChange={(pollInterval) => onChange({ pollInterval })}
          value={number(item.props.pollInterval)}
        />
      </div>
      <p className="text-muted-foreground">
        {source === "simulation" && device
          ? `This sensor reads from ${device.measurementRange.min} to ${device.measurementRange.max}. Use 0 for no alert.`
          : "Use 0 for no alert."}
      </p>
    </>
  );
}

function SignalSource({ item, onChange }: SectionProps) {
  return (
    <>
      <TextField
        label="Device ID"
        onChange={(deviceId) => onChange({ deviceId })}
        placeholder="gw-delta-03"
        value={text(item.props.deviceId)}
      />
      <SelectField
        label="Protocol"
        onChange={(protocol) => onChange({ protocol })}
        options={SIGNAL_PROTOCOLS}
        placeholder="Select a protocol"
        value={text(item.props.protocol)}
      />
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label="Strength (%)"
          max={100}
          min={0}
          onChange={(strength) => onChange({ strength })}
          value={number(item.props.strength)}
        />
        <NumberField
          label="Frequency (MHz)"
          min={0}
          onChange={(frequency) => onChange({ frequency })}
          value={number(item.props.frequency)}
        />
        <TextField
          label="Host"
          onChange={(host) => onChange({ host })}
          placeholder="192.168.1.1"
          value={text(item.props.host)}
        />
        <NumberField
          label="Port"
          max={65_535}
          min={1}
          onChange={(port) => onChange({ port })}
          value={number(item.props.port)}
        />
      </div>
      <p className="text-muted-foreground">These details are a record of the device. Facilix does not check it.</p>
    </>
  );
}
