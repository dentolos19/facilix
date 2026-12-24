import { ChevronDownIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "#/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "#/components/ui/collapsible";
import { Field, FieldLabel } from "#/components/ui/field";
import { Textarea } from "#/components/ui/textarea";
import {
  type AlertSeverity,
  type ComparisonOperator,
  createPluginConfig,
  DEFAULT_COUNTING_OPERATOR,
  DEFAULT_COUNTING_THRESHOLD,
  type DetectionAlertRule,
  type DevicePluginConfig,
  getPlugin,
  type Plugin,
  PLUGINS,
  type SceneMatchAlertRule,
  type SegmentAnalysisDeviceConfig,
  type ThresholdMode,
  type WorkflowObjectDetectionDeviceConfig,
} from "#/lib/monitoring/plugins";

import { NumberField, SelectField, SwitchField, TextAreaField, TextField } from "./property-fields";

const SEVERITIES = [
  { label: "Info", value: "info" },
  { label: "Warning", value: "warn" },
  { label: "Critical", value: "error" },
];

const OPERATORS = [
  { label: "More than", value: "gt" },
  { label: "At least", value: "gte" },
  { label: "Fewer than", value: "lt" },
  { label: "At most", value: "lte" },
  { label: "Exactly", value: "eq" },
];

const COUNTING_MODES = [
  { label: "Most in One Frame", value: "max-per-frame" },
  { label: "All Detections", value: "total-detections" },
  { label: "Different Objects", value: "unique-tracks" },
];

const DETECTION_RULES: { kind: DetectionAlertRule["kind"]; label: string }[] = [
  { kind: "count-threshold", label: "Count" },
  { kind: "object-enters", label: "Arrival" },
  { kind: "object-leaves", label: "Departure" },
];

function createDetectionRule(kind: DetectionAlertRule["kind"]): DetectionAlertRule {
  if (kind !== "count-threshold") return { enabled: true, kind, severity: "warn" };
  return {
    enabled: true,
    kind,
    operator: DEFAULT_COUNTING_OPERATOR,
    severity: "warn",
    threshold: DEFAULT_COUNTING_THRESHOLD,
    thresholdMode: "max-per-frame",
  };
}

function parseLabels(value: string): string[] | undefined {
  const labels = value
    .split(",")
    .map((label) => label.trim())
    .filter(Boolean);
  return labels.length > 0 ? labels : undefined;
}

/** The video analysis a camera runs, and what each one raises an alert for. */
export function PluginSettings({
  configs,
  onChange,
}: {
  configs: DevicePluginConfig[];
  onChange: (next: DevicePluginConfig[]) => void;
}) {
  const available = PLUGINS.filter((plugin) => !configs.some(({ pluginId }) => pluginId === plugin.id));

  return (
    <div className="flex flex-col gap-3">
      {configs.length === 0 ? (
        <p className="text-muted-foreground">This camera records video but does not analyze it. Add a plugin below.</p>
      ) : null}

      {configs.map((config) => {
        const plugin = getPlugin(config.pluginId);
        if (!plugin) return null;
        return (
          <PluginCard
            config={config}
            key={config.pluginId}
            onChange={(next) => onChange(configs.map((entry) => (entry === config ? next : entry)))}
            onRemove={() => onChange(configs.filter((entry) => entry !== config))}
            plugin={plugin}
          />
        );
      })}

      {available.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <h3 className="font-medium">Add a Plugin</h3>
          {available.map((plugin) => (
            <button
              className="flex items-start gap-2 border px-2.5 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
              key={plugin.id}
              onClick={() => onChange([...configs, createPluginConfig(plugin)])}
              type="button"
            >
              <PlusIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                <span className="block font-medium">{plugin.name}</span>
                <span className="mt-0.5 block text-muted-foreground">{plugin.description}</span>
                <span className="mt-0.5 block text-muted-foreground">
                  Best for {plugin.recommendedFor.join(", ").toLowerCase()}.
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function PluginCard({
  config,
  onChange,
  onRemove,
  plugin,
}: {
  config: DevicePluginConfig;
  onChange: (next: DevicePluginConfig) => void;
  onRemove: () => void;
  plugin: Plugin;
}) {
  return (
    <Collapsible className="border">
      <div className="flex items-center gap-1 pr-1">
        <CollapsibleTrigger className="group/plugin flex min-h-10 min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">
          <ChevronDownIcon
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/plugin:rotate-180"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{plugin.name}</span>
            <span className="block text-muted-foreground">{config.enabled ? "On" : "Off"}</span>
          </span>
        </CollapsibleTrigger>
        <Button aria-label={`Remove ${plugin.name}`} onClick={onRemove} size="icon-sm" variant="ghost">
          <Trash2Icon />
        </Button>
      </div>

      <CollapsibleContent className="flex flex-col gap-4 border-t p-2.5">
        <p className="text-muted-foreground">{plugin.description}</p>
        <dl className="flex flex-col gap-2">
          <div>
            <dt className="font-medium">Watches For</dt>
            <dd className="text-muted-foreground">{plugin.watchFor.join(", ")}</dd>
          </div>
          <div>
            <dt className="font-medium">Alerts When</dt>
            <dd className="text-muted-foreground">{plugin.alertsWhen.join(", ")}</dd>
          </div>
          <div>
            <dt className="font-medium">Model</dt>
            <dd className="font-mono break-all text-muted-foreground">{plugin.workflow.workflowId}</dd>
          </div>
        </dl>

        <SwitchField
          checked={config.enabled}
          description="Analyze recordings and raise alerts."
          label="Enabled"
          onChange={(enabled) => onChange({ ...config, enabled })}
        />
        <NumberField
          description="From 0 to 1. Lower values find more, and make more mistakes."
          label="Minimum Confidence"
          max={1}
          min={0}
          onChange={(minConfidence) => onChange({ ...config, minConfidence })}
          step={0.05}
          value={config.minConfidence}
        />
        <TextField
          description="Separate labels with commas. An empty field goes back to the plugin's own list."
          label="Objects to Look For"
          onChange={(value) => onChange({ ...config, classes: parseLabels(value) })}
          placeholder="Everything the model knows"
          value={config.classes?.join(", ") ?? ""}
        />
        <NumberField
          description="Use 0 to raise every alert."
          label="Seconds Between Alerts"
          max={3600}
          min={0}
          onChange={(cooldownSec) => onChange({ ...config, cooldownSec })}
          value={config.cooldownSec ?? 0}
        />

        {config.kind === "segment-understanding" ? (
          <SceneRules config={config} onChange={onChange} />
        ) : (
          <DetectionRules config={config} onChange={onChange} />
        )}

        <div className="flex flex-col gap-1">
          <h4 className="font-medium">Evidence</h4>
          <SwitchField
            checked={config.evidence.attachVideo}
            label="Attach the Video Clip"
            onChange={(attachVideo) => onChange({ ...config, evidence: { ...config.evidence, attachVideo } })}
          />
          <SwitchField
            checked={config.evidence.attachAnnotatedFrames}
            label="Attach Marked Images"
            onChange={(attachAnnotatedFrames) =>
              onChange({ ...config, evidence: { ...config.evidence, attachAnnotatedFrames } })
            }
          />
          {config.evidence.attachAnnotatedFrames ? (
            <NumberField
              label="Most Images per Alert"
              max={3}
              min={1}
              onChange={(count) =>
                onChange({ ...config, evidence: { ...config.evidence, maxAnnotatedFrames: Math.round(count) } })
              }
              value={config.evidence.maxAnnotatedFrames}
            />
          ) : null}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function RuleCard({
  children,
  enabled,
  isOnlyRule,
  onEnabledChange,
  onRemove,
  title,
}: {
  children: React.ReactNode;
  enabled: boolean;
  isOnlyRule: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onRemove: () => void;
  title: string;
}) {
  return (
    <div className="flex flex-col gap-3 border bg-muted/30 p-2.5">
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <SwitchField checked={enabled} label={title} onChange={onEnabledChange} />
        </div>
        <Button
          aria-label={`Remove ${title.toLowerCase()} rule`}
          // The last rule comes back on its own, because a plugin without rules has nothing to do.
          disabled={isOnlyRule}
          onClick={onRemove}
          size="icon-sm"
          variant="ghost"
        >
          <Trash2Icon />
        </Button>
      </div>
      {children}
    </div>
  );
}

function SeverityField({ onChange, value }: { onChange: (value: AlertSeverity) => void; value: AlertSeverity }) {
  return (
    <SelectField
      label="Severity"
      onChange={(next) => onChange(next as AlertSeverity)}
      options={SEVERITIES}
      value={value}
    />
  );
}

function SceneRules({
  config,
  onChange,
}: {
  config: SegmentAnalysisDeviceConfig;
  onChange: (next: DevicePluginConfig) => void;
}) {
  const [isAdding, setIsAdding] = useState(false);
  const update = (index: number, patch: Partial<SceneMatchAlertRule>) =>
    onChange({ ...config, alerts: config.alerts.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)) });

  return (
    <>
      <TextAreaField
        description="Tells the model how to look at each recording."
        label="Review Guidance"
        maxLength={4000}
        onChange={(prompt) => onChange({ ...config, prompt })}
        value={config.prompt}
      />
      <div className="flex flex-col gap-2">
        <h4 className="font-medium">Rules</h4>
        {config.alerts.map((rule, index) => (
          <RuleCard
            enabled={rule.enabled}
            isOnlyRule={config.alerts.length === 1}
            key={index}
            onEnabledChange={(enabled) => update(index, { enabled })}
            onRemove={() => onChange({ ...config, alerts: config.alerts.filter((_, i) => i !== index) })}
            title={`Condition ${index + 1}`}
          >
            <TextAreaField
              label="What It Looks Like"
              maxLength={500}
              onChange={(description) => update(index, { description })}
              // A rule without a description has nothing to look for.
              parse={(value) => value.trim() || null}
              value={rule.description}
            />
            <SeverityField onChange={(severity) => update(index, { severity })} value={rule.severity} />
          </RuleCard>
        ))}
        {isAdding ? (
          <NewSceneRule
            onAdd={(description) => {
              onChange({
                ...config,
                alerts: [...config.alerts, { description, enabled: true, kind: "scene-match", severity: "warn" }],
              });
              setIsAdding(false);
            }}
            onCancel={() => setIsAdding(false)}
          />
        ) : (
          <Button className="self-start" onClick={() => setIsAdding(true)} size="sm" variant="outline">
            <PlusIcon data-icon="inline-start" />
            Add a Rule
          </Button>
        )}
      </div>
    </>
  );
}

function NewSceneRule({ onAdd, onCancel }: { onAdd: (description: string) => void; onCancel: () => void }) {
  const id = useId();
  const [description, setDescription] = useState("");
  return (
    <div className="flex flex-col gap-3 border bg-muted/30 p-2.5">
      <Field>
        <FieldLabel htmlFor={id}>What It Looks Like</FieldLabel>
        <Textarea
          autoFocus
          className="text-xs md:text-xs"
          id={id}
          maxLength={500}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="A person is climbing the fence."
          value={description}
        />
      </Field>
      <div className="flex gap-2">
        <Button disabled={!description.trim()} onClick={() => onAdd(description.trim())} size="sm">
          Add Rule
        </Button>
        <Button onClick={onCancel} size="sm" variant="outline">
          Cancel
        </Button>
      </div>
    </div>
  );
}

function DetectionRules({
  config,
  onChange,
}: {
  config: WorkflowObjectDetectionDeviceConfig;
  onChange: (next: DevicePluginConfig) => void;
}) {
  const replace = (index: number, next: DetectionAlertRule) =>
    onChange({ ...config, alerts: config.alerts.map((rule, i) => (i === index ? next : rule)) });

  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-medium">Rules</h4>
      {config.alerts.map((rule, index) => (
        <RuleCard
          enabled={rule.enabled}
          isOnlyRule={config.alerts.length === 1}
          key={index}
          onEnabledChange={(enabled) => replace(index, { ...rule, enabled })}
          onRemove={() => onChange({ ...config, alerts: config.alerts.filter((_, i) => i !== index) })}
          title={DETECTION_RULES.find(({ kind }) => kind === rule.kind)?.label ?? "Rule"}
        >
          {rule.kind === "count-threshold" ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <SelectField
                  label="Alert On"
                  onChange={(operator) => replace(index, { ...rule, operator: operator as ComparisonOperator })}
                  options={OPERATORS}
                  value={rule.operator}
                />
                <NumberField
                  label="Objects"
                  max={10_000}
                  min={0}
                  onChange={(threshold) => replace(index, { ...rule, threshold })}
                  value={rule.threshold}
                />
              </div>
              <SelectField
                label="Count"
                onChange={(mode) => replace(index, { ...rule, thresholdMode: mode as ThresholdMode })}
                options={COUNTING_MODES}
                value={rule.thresholdMode}
              />
            </>
          ) : (
            <TextField
              description="Separate labels with commas."
              label="Only These Objects"
              onChange={(value) => replace(index, { ...rule, labels: parseLabels(value) })}
              placeholder="Any object"
              value={rule.labels?.join(", ") ?? ""}
            />
          )}
          <SeverityField onChange={(severity) => replace(index, { ...rule, severity })} value={rule.severity} />
        </RuleCard>
      ))}
      <div className="flex flex-wrap gap-2">
        {DETECTION_RULES.map(({ kind, label }) => (
          <Button
            key={kind}
            onClick={() => onChange({ ...config, alerts: [...config.alerts, createDetectionRule(kind)] })}
            size="sm"
            variant="outline"
          >
            <PlusIcon data-icon="inline-start" />
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}
