import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
  type FacilityEventRow,
  type FacilityEventView,
  getAllFacilityEvents,
  getFacilityEvents,
} from "#/lib/functions/events";
import { getDeviceStatuses } from "#/lib/functions/facility";
import type { DeviceStatus } from "#/lib/monitoring/device-status";
import type { ObserverSocketMessage } from "#/lib/monitoring/types";

const REFRESH_INTERVAL_MS = 1_000;
/** A device also changes status by going quiet, which sends no event. */
const STATUS_INTERVAL_MS = 30_000;
const RECONNECT_DELAY_MS = 3_000;
const MAX_RECONNECT_DELAY_MS = 60_000;
/** The Observer closes a socket with this code when its user lost access. */
const ACCESS_REMOVED_CODE = 1008;

interface FacilityEventsOptions {
  /** Waits until the page knows that the facility can be opened. */
  isEnabled: boolean;
  onAccessRemoved: () => void;
}

/** The facility's events and device statuses, loaded again whenever the Observer reports an event. */
export function useFacilityEvents(facilityId: string, { isEnabled, onAccessRemoved }: FacilityEventsOptions) {
  /** The events that the facility settings show. */
  const [events, setEvents] = useState<FacilityEventView[]>([]);
  /** Every event, for the logs. */
  const [allEvents, setAllEvents] = useState<FacilityEventRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statuses, setStatuses] = useState<Record<string, DeviceStatus>>({});
  const refreshRef = useRef(() => {});
  const onAccessRemovedRef = useRef(onAccessRemoved);

  useEffect(() => {
    onAccessRemovedRef.current = onAccessRemoved;
  }, [onAccessRemoved]);

  useEffect(() => {
    if (!isEnabled) return;

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${protocol}//${window.location.host}/api/facility/${facilityId}/observer/ws`;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let reconnectDelay = RECONNECT_DELAY_MS;
    let isRefreshing = false;
    let isStale = false;
    let isDestroyed = false;

    // One refresh at a time: events that arrive meanwhile share the next one.
    async function refresh() {
      if (isRefreshing) {
        isStale = true;
        return;
      }
      isRefreshing = true;
      isStale = false;
      try {
        const [shown, all, current] = await Promise.all([
          getFacilityEvents({ data: { facilityId, includeGroupingContext: true, limit: 500 } }),
          getAllFacilityEvents({ data: { facilityId } }),
          getDeviceStatuses({ data: { facilityId } }),
        ]);
        if (isDestroyed) return;
        setEvents(shown);
        setAllEvents(all);
        setStatuses(current);
      } catch {
        if (!isDestroyed) toast.error("Unable to load the latest events.", { id: "facility-events" });
      }
      if (isDestroyed) return;
      setIsLoading(false);
      refreshTimer = setTimeout(() => {
        isRefreshing = false;
        if (isStale) void refresh();
      }, REFRESH_INTERVAL_MS);
    }
    refreshRef.current = () => void refresh();

    function connect() {
      socket = new WebSocket(url);
      socket.addEventListener("message", (event: MessageEvent<string>) => {
        if (isDestroyed) return;
        reconnectDelay = RECONNECT_DELAY_MS;
        try {
          const message = JSON.parse(event.data) as ObserverSocketMessage;
          if (message.type === "snapshot" || message.type === "event") void refresh();
        } catch {
          // Ignore malformed messages.
        }
      });
      // A failed connection also ends here.
      socket.addEventListener("close", (event) => {
        if (isDestroyed) return;
        if (event.code === ACCESS_REMOVED_CODE) {
          onAccessRemovedRef.current();
          return;
        }
        reconnectTimer = setTimeout(connect, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, MAX_RECONNECT_DELAY_MS);
      });
    }

    const statusTimer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const current = await getDeviceStatuses({ data: { facilityId } });
        if (!isDestroyed) setStatuses(current);
      } catch {
        // The next refresh may work.
      }
    }, STATUS_INTERVAL_MS);

    void refresh();
    connect();

    return () => {
      isDestroyed = true;
      clearInterval(statusTimer);
      clearTimeout(reconnectTimer);
      clearTimeout(refreshTimer);
      socket?.close();
    };
  }, [facilityId, isEnabled]);

  const clear = useCallback(() => {
    setEvents([]);
    setAllEvents([]);
  }, []);
  const refresh = useCallback(() => refreshRef.current(), []);

  return { allEvents, clear, events, isLoading, refresh, setStatuses, statuses };
}
