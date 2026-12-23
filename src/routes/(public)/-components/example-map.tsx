import { ThermometerIcon, VideoIcon } from "lucide-react";
import { useState } from "react";

import { severityStyle, StatusIcon, TONE_COLOR } from "#/components/status-indicator";
import { cn } from "#/lib/utils";

interface Room {
  height: number;
  name: string;
  width: number;
  x: number;
  y: number;
}

const ROOMS: Room[] = [
  { height: 100, name: "Admin", width: 150, x: 130, y: 40 },
  { height: 100, name: "Dry Storage", width: 100, x: 280, y: 40 },
  { height: 100, name: "Cold Room", width: 100, x: 380, y: 40 },
  { height: 190, name: "Production", width: 350, x: 130, y: 140 },
  { height: 130, name: "Loading Bay", width: 104, x: 480, y: 120 },
];

/** Things Facilix raises, each at the device that saw it. */
const EVENTS = [
  {
    device: "Cold Room Temperature",
    icon: ThermometerIcon,
    message: "Temperature is 5.4°C, above the limit of 4°C",
    room: "Cold Room",
    severity: "warn",
    x: 430,
    y: 80,
  },
  {
    device: "Dry Storage Camera",
    icon: VideoIcon,
    message: "Restricted Area Protection: person entered the monitored area",
    room: "Dry Storage",
    severity: "error",
    x: 330,
    y: 80,
  },
  {
    device: "Loading Bay Camera",
    icon: VideoIcon,
    message: "Loading Bay Operations: 2 vehicles detected, which may be congestion",
    room: "Loading Bay",
    severity: "warn",
    x: 532,
    y: 175,
  },
] as const;

/** Devices with nothing to report. */
const QUIET_DEVICES = [
  { icon: VideoIcon, x: 205, y: 80 },
  { icon: VideoIcon, x: 200, y: 260 },
  { icon: ThermometerIcon, x: 410, y: 260 },
];

/** A made-up facility that shows how an event leads to its place on the map. */
export function ExampleMap() {
  const [selected, setSelected] = useState(0);
  const current = EVENTS[selected];

  return (
    <figure className="border bg-card">
      <svg
        aria-label={`Example floor plan with ${current.device} marked in the ${current.room}.`}
        className="block w-full border-b"
        role="img"
        viewBox="0 0 600 360"
      >
        <defs>
          <pattern height="20" id="plan-grid" patternUnits="userSpaceOnUse" width="20">
            <path className="stroke-border" d="M20 0H0V20" fill="none" strokeWidth="0.75" />
          </pattern>
        </defs>
        <rect fill="url(#plan-grid)" height="360" width="600" />
        <g className="stroke-muted-foreground/60" fill="none" strokeWidth="1.5">
          <path d="M90 60V320M30 60V320" />
          {Array.from({ length: 9 }, (_, index) => (
            <path d={`M30 ${76 + index * 30}H90`} key={index} />
          ))}
        </g>
        {ROOMS.map(({ height, name, width, x, y }) => {
          const isCurrent = name === current.room;
          return (
            <g key={name}>
              <rect
                className={isCurrent ? "" : "fill-card stroke-foreground"}
                height={height}
                style={
                  isCurrent
                    ? {
                        fill: `color-mix(in oklab, ${TONE_COLOR[severityStyle(current.severity).tone]} 14%, var(--card))`,
                        stroke: "var(--foreground)",
                      }
                    : undefined
                }
                strokeWidth="3"
                width={width}
                x={x}
                y={y}
              />
              <text
                className="fill-foreground font-heading"
                fontSize="12.5"
                textAnchor="middle"
                x={x + width / 2}
                y={y + height - 14}
              >
                {name}
              </text>
            </g>
          );
        })}
        {QUIET_DEVICES.map(({ icon: Icon, x, y }) => (
          <g key={`${x}-${y}`}>
            <circle className="fill-card stroke-muted-foreground" cx={x} cy={y} r="13" strokeWidth="1.5" />
            <Icon className="text-muted-foreground" height="14" width="14" x={x - 7} y={y - 7} />
          </g>
        ))}
        {EVENTS.map(({ device, icon: Icon, severity, x, y }, index) => {
          const color = TONE_COLOR[severityStyle(severity).tone];
          return (
            <g key={device}>
              {index === selected ? (
                <circle cx={x} cy={y} fill="none" r="21" stroke={color} strokeDasharray="4 3" strokeWidth="2" />
              ) : null}
              <circle cx={x} cy={y} fill={color} r="14" />
              <Icon color="var(--card)" height="15" width="15" x={x - 7.5} y={y - 7.5} />
            </g>
          );
        })}
      </svg>
      <ul className="divide-y">
        {EVENTS.map(({ device, message, severity }, index) => {
          const style = severityStyle(severity);
          return (
            <li key={device}>
              <button
                aria-pressed={index === selected}
                className={cn(
                  "flex min-h-14 w-full items-start gap-3 px-4 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  index === selected && "bg-muted",
                )}
                onClick={() => setSelected(index)}
                type="button"
              >
                <StatusIcon aria-label={style.label} className="mt-0.5" style={style} />
                <span className="min-w-0">
                  <span className="block text-sm leading-snug font-medium">{message}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{device}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <figcaption className="border-t px-4 py-2.5 text-xs text-muted-foreground">
        A made-up facility. Choose an event to find it on the map.
      </figcaption>
    </figure>
  );
}
