# Product Specifications

## Purpose

Facilix is a smart facility monitoring and operations platform for a modern food factory. It is a concept for Harrison Food Factory, which is expected to be ready in 2027, and shows how AI can help run one.

Security and facility staff watch entry points, restricted zones, food areas, and loading bays by hand. They cannot look everywhere at once, so incidents and hygiene problems are found late, and loading bays congest at peak hours. Facilix puts cameras and sensors on one map, checks the footage, and shows staff what happened, where, and the evidence for it.

The targets for a factory that uses it are:

- 50–70% less manual monitoring, and about 40% fewer people needed for routine monitoring.
- About 50% less manual environmental, hygiene, and compliance checking.
- 20–30% better use of loading bays and parking.

## Users

- **Facility Managers**: Need an overview of security, compliance, loading bays, and daily operations.
- **Security Staff**: Watch entry points and restricted zones and respond to incidents, often while walking around.
- **Tenants and Drivers**: Do not sign in, but gain from fewer delays at the 2 loading bays and safer facilities.

## Core Features

- **Accounts**: Anyone can sign up with email and password. People see only the facilities they are a member of, and administrators can open all of them. Members can add and remove each other, and a facility always keeps at least one.
- **Facility Map**: Members draw zones and place cameras, sensors, and signals on a 2D map, then look around in 3D. AI can draft the layout from a picture of the floor plan. The map shows where alerts are happening and opens zones and devices.
- **Cameras**: Members watch live feeds, play back recordings with what was detected in them, and review the detections of one plugin at a time.
- **CCTV Intelligence**: Plugins check the recordings of each camera. See [CCTV Plugins](#cctv-plugins).
- **Sensors**: Readings are followed live and over the last day. A reading above the sensor's limit raises an event.
- **Incidents**: Repeats of the same event are grouped into one incident. It shows what happened, where, when, how serious it is, what to do, and the evidence: the video clip, marked images, and the measured values and rule behind it.
- **Dashboards**: Overview shows what needs attention across facilities, Security shows alerts and cameras that are not watching, and Workflows shows how each recording was analyzed. Each facility also has its own dashboard, camera wall, and logs.
- **Assistant**: Members ask an AI assistant about a facility's devices, events, readings, and footage.

### Events and Devices

Selecting an event in the facility's list shows only that event's evidence and details. Selecting its device shows the device and all of its events. A double-click on an event is the shortcut to its device.

### CCTV Plugins

A plugin does a job that staff recognize, and never exposes a bare AI capability such as person or object detection. A camera can use several:

- **Restricted Area Protection**: People who enter or stay in a sensitive area.
- **PPE Compliance**: Missing or incorrectly worn protective equipment.
- **Loading Bay Operations**: Vehicle arrivals, departures, occupancy, and congestion.
- **Hygiene & Pest Watch**: Pests, spills, standing water, and waste.
- **Workplace Safety**: Falls, blocked access, and people too close to vehicles.

Each one starts with practical defaults. For each camera, staff can turn it on or off and change its alert rules, severity, minimum confidence, evidence, and the time between alerts.

Plugins that use the same vision model share one pass over a recording, so nothing is paid for twice. Plugins that also use a language model give it the original frame and the marked one. The original is the source of truth, and the marks are only hints.

## Scope

- Every camera plays a simulated stream from a sample video. Sensors are simulated too, unless one is connected that answers over HTTP.
- Events, readings, and recordings are kept for 30 days.
- Each account can make 200 AI requests a day. See [0006](docs/decisions/0006-daily-ai-limit.md).

### Out of Scope

- **Real RTSP or RTMP Cameras**: They would push to a Cloudflare Stream live input or an on-site recorder, and the processor would read each segment's frames from it. See [0003](docs/decisions/0003-cloudflare-media-services.md).
- **HTTP Push for Sensors**: No route accepts pushed readings. The editor lists it as not available yet, and the monitor reports a sensor saved with it earlier as `push_only`.

### Not Built Yet

These were part of the original idea, and nothing in the app does them:

- Following a person between zones, recording access, and noticing tailgating or suspicious movement.
- Locking down a zone, or giving a zone its own status, such as under warning or breached.
- Marking an incident as acknowledged, in progress, or resolved, and following up on it.
- Showing drivers and tenants which loading bay is free, or when one will be.
- Dashboards for hygiene and loading bays, and reports on compliance and loading bay usage.
