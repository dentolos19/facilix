CREATE INDEX `facility_events_created_at_idx` ON `facility_events` (`created_at`);--> statement-breakpoint
CREATE INDEX `idempotency_keys_created_at_idx` ON `idempotency_keys` (`created_at`);--> statement-breakpoint
CREATE INDEX `sensor_readings_timestamp_idx` ON `sensor_readings` (`timestamp`);--> statement-breakpoint
CREATE INDEX `video_segments_created_at_idx` ON `video_segments` (`created_at`);