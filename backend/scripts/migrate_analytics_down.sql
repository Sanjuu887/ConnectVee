-- Reversible rollback migration for ConnectVee Analytics & Error Monitoring (schema version 3).
-- Only removes analytics/monitoring tables; all core application tables remain untouched.
-- Run manually only when intentionally rolling back Analytics & Monitoring.

DROP INDEX IF EXISTS idx_monitoring_errors_fingerprint;
DROP INDEX IF EXISTS idx_monitoring_errors_category;
DROP INDEX IF EXISTS idx_monitoring_errors_app;
DROP INDEX IF EXISTS idx_monitoring_errors_severity;
DROP INDEX IF EXISTS idx_monitoring_errors_created;
DROP TABLE IF EXISTS monitoring_errors;

DROP INDEX IF EXISTS idx_analytics_events_app;
DROP INDEX IF EXISTS idx_analytics_events_user;
DROP INDEX IF EXISTS idx_analytics_events_visitor;
DROP INDEX IF EXISTS idx_analytics_events_type;
DROP INDEX IF EXISTS idx_analytics_events_created;
DROP TABLE IF EXISTS analytics_events;

DROP TABLE IF EXISTS analytics_meta;

DELETE FROM schema_migrations WHERE version = 3;
