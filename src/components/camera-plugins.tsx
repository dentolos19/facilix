import { severityStyle, StatusIcon } from "#/components/status-indicator";
import { describeAlertRule } from "#/lib/monitoring/alert-rules";
import { getPlugin, normalizePlugins } from "#/lib/monitoring/plugins";

/** What a camera's recordings are analyzed for, and what raises an alert. Edited on the facility map. */
export function CameraPlugins({ plugins }: { plugins: unknown }) {
  const configs = normalizePlugins(plugins);

  if (configs.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Recordings are not analyzed. Add a plugin to this camera in Edit mode.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-3 text-xs">
      {configs.map((config) => (
        <li key={config.pluginId}>
          <p className="flex items-baseline justify-between gap-3">
            <span className="font-medium">{getPlugin(config.pluginId)?.name}</span>
            <span className="text-muted-foreground">{config.enabled ? "On" : "Off"}</span>
          </p>
          {config.enabled ? (
            <ul className="mt-1.5 flex flex-col gap-1.5">
              {config.alerts
                .filter((rule) => rule.enabled)
                .map((rule, index) => {
                  const style = severityStyle(rule.severity);
                  return (
                    <li className="flex items-start gap-2 text-muted-foreground" key={index}>
                      <StatusIcon aria-label={style.label} className="mt-px size-3.5" style={style} />
                      {describeAlertRule(rule)}
                    </li>
                  );
                })}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
