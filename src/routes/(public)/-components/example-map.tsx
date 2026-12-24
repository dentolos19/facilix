import { CarIcon, ThermometerIcon, UserIcon } from "lucide-react";
import { useState } from "react";

import { severityStyle, StatusIcon, TONE_COLOR } from "#/components/status-indicator";
import { cn } from "#/lib/utils";

/** What Facilix raises, each in the room where it happened. Positions are percentages of the picture. */
const EVENTS = [
  {
    device: "Cold Room Temperature",
    finding: "5.4°C",
    icon: ThermometerIcon,
    message: "Temperature is 5.4°C, above the limit of 4°C",
    room: "2.71,39.17 16.05,51.33 27.84,38.92 14.57,27.69",
    severity: "warn",
    x: 15.3,
    y: 39.4,
  },
  {
    device: "Dry Storage Camera",
    finding: "Person",
    icon: UserIcon,
    message: "Someone entered a restricted area",
    room: "16.05,51.33 30.51,64.51 42.18,51.06 27.84,38.92",
    severity: "error",
    x: 29.1,
    y: 51.5,
  },
  {
    device: "Loading Bay Camera",
    finding: "4 Vehicles",
    icon: CarIcon,
    message: "4 vehicles are waiting at the same time",
    room: "51.72,83.85 63.17,94.28 88.68,58.01 77.69,49.57",
    severity: "warn",
    x: 70.9,
    y: 70.8,
  },
] as const;

const THEMES = [
  { className: "dark:hidden", name: "light" },
  { className: "hidden dark:block", name: "dark" },
];

/** A made-up facility that shows how an event leads to its place on the map. */
export function ExampleMap({ children }: { children: React.ReactNode }) {
  const [selected, setSelected] = useState(1);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <div className="grid items-center gap-y-8 pt-12 sm:pt-16 lg:grid-cols-[27rem_minmax(0,1fr)] lg:pt-14">
        <div className="relative z-10">{children}</div>
        <div className="relative aspect-[1920/1221] sm:max-lg:mx-auto sm:max-lg:w-5/6 lg:-mr-[22%]">
          {THEMES.map(({ className, name }) => (
            <img
              alt="A factory in 3D, with its rooms, machines, storage racks, and loading bay."
              className={cn("absolute inset-0 size-full", className)}
              height={1221}
              key={name}
              // The browser skips the picture of the theme that is not shown.
              loading="lazy"
              sizes="(min-width: 1024px) 56rem, 100vw"
              src={`/facility-${name}.webp`}
              srcSet={`/facility-${name}-small.webp 960w, /facility-${name}.webp 1920w`}
              width={1920}
            />
          ))}
          <svg
            aria-hidden
            className="absolute inset-0 size-full overflow-visible"
            preserveAspectRatio="none"
            viewBox="0 0 100 100"
          >
            {EVENTS.map(({ device, room, severity }, index) => (
              <polygon
                className={cn("transition-opacity duration-300", index !== selected && "opacity-0")}
                fill={TONE_COLOR[severityStyle(severity).tone]}
                fillOpacity="0.3"
                key={device}
                points={room}
                stroke={TONE_COLOR[severityStyle(severity).tone]}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {EVENTS.map(({ device, finding, icon: Icon, severity, x, y }, index) => {
            const color = TONE_COLOR[severityStyle(severity).tone];
            const isSelected = index === selected;
            return (
              // The list below holds the same choices for keyboards and screen readers.
              <button
                aria-hidden
                className={cn(
                  "group absolute flex -translate-x-1/2 -translate-y-full cursor-pointer flex-col items-center",
                  isSelected && "z-10",
                )}
                key={device}
                onClick={() => setSelected(index)}
                style={{ left: `${x}%`, top: `${y}%` }}
                tabIndex={-1}
                type="button"
              >
                <span
                  className="flex animate-in flex-col items-center duration-300 fill-mode-both fade-in slide-in-from-top-4"
                  style={{ animationDelay: `${200 + index * 100}ms` }}
                >
                  <span
                    className="flex h-8 items-center gap-1.5 border-2 px-2 font-mono text-sm font-medium whitespace-nowrap transition-colors duration-200"
                    style={{
                      backgroundColor: isSelected ? color : "var(--card)",
                      borderColor: color,
                      color: isSelected ? "var(--background)" : "var(--foreground)",
                    }}
                  >
                    <Icon className="size-4" style={isSelected ? undefined : { color }} />
                    <span className="max-sm:hidden">{finding}</span>
                  </span>
                  <span className="h-5 w-0.5 sm:h-8" style={{ backgroundColor: color }} />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <figure className="mt-8 pb-12 lg:mt-6 lg:pb-16">
        <ul className="grid border md:grid-cols-3">
          {EVENTS.map(({ device, message, severity }, index) => {
            const style = severityStyle(severity);
            const isSelected = index === selected;
            return (
              <li className="border-b last:border-b-0 md:border-r md:border-b-0 md:last:border-r-0" key={device}>
                <button
                  aria-pressed={isSelected}
                  className={cn(
                    "relative flex size-full min-h-14 cursor-pointer items-start gap-3 bg-background px-4 py-3.5 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    isSelected && "bg-muted hover:bg-muted",
                  )}
                  onClick={() => setSelected(index)}
                  type="button"
                >
                  <StatusIcon aria-label={style.label} className="mt-0.5" style={style} />
                  <span className="min-w-0">
                    <span className="block text-sm leading-snug font-medium">{message}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">{device}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <figcaption className="mt-3 text-xs text-muted-foreground">
          A made-up facility. Choose an event to find it on the map.
        </figcaption>
      </figure>
    </div>
  );
}
