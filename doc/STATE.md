# localspeed State
**Last Updated:** 2026-02-17 22:26

## Overview
### Architecture & Tech Stack
- **Runtime:** Node.js v20 LTS
- **Core Dependencies:** mqtt v5.x, dotenv, winston, node-cron
- **External Tool:** iperf3 binary (system-installed)
- **Deployment:** Docker with multi-stage build, docker-compose support

### Project Purpose
LocalSpeed is a monitoring tool that periodically tests internet connectivity speed using iperf3 and reports metrics to Home Assistant via MQTT auto-discovery. It acts as a bridge between network performance testing and home automation monitoring.

### Latest Achievement
[2026-02-17 22:26] - Fixed jitter and packets_lost parsing to correctly handle TCP vs UDP tests (MFR-010)

## Must Follow Rules

### General
### Configuration & Environment
**MFR-006 (2026-02-17): Environment Variable Validation**
- _Context:_ Running with incomplete config leads to confusing errors later. Fail fast principle.
- _Scope:_ `src/utils/validator.js`, `src/index.js`
- **Rule:** ALWAYS validate required environment variables on application startup. MUST fail immediately with clear error if critical config is missing.
- **Required Variables:** `IPERF3_SERVER`, `MQTT_BROKER`, `MQTT_USERNAME` (optional if broker allows anonymous), `MQTT_PASSWORD` (optional if broker allows anonymous)

### API & Routing
**MFR-004 (2026-02-17): Home Assistant Discovery Topic Structure**
- _Context:_ Home Assistant auto-discovery requires specific topic patterns. Deviating breaks integration.
- _Scope:_ `src/mqtt/discovery.js`, `src/mqtt/publisher.js`
- **Rule:** Discovery topics MUST follow the format: `<discovery_prefix>/sensor/<device_id>/<metric>/config`. State topics MUST follow: `<discovery_prefix>/sensor/<device_id>/<metric>/state`.

### Database & Data
**MFR-002 (2026-02-17): iperf3 JSON Output Parsing**
- _Context:_ iperf3 can fail mid-test or return incomplete results. Parser must be defensive and provide graceful degradation.
- _Scope:_ `src/iperf3/executor.js`, `src/iperf3/parser.js`
- **Rule:** ALWAYS execute iperf3 with the `--json` flag. The parser MUST handle both successful and error JSON structures. NEVER assume the JSON output will contain all expected fields.

**MFR-003 (2026-02-17): MQTT Retained Messages**
- _Context:_ Home Assistant may restart or disconnect. Retained messages ensure entities show last known values rather than "unavailable."
- _Scope:_ `src/mqtt/publisher.js`
- **Rule:** ALWAYS publish sensor state updates with the `retain: true` flag. This ensures Home Assistant has the last known state after restarts.

**MFR-010 (2026-02-17): UDP-Specific Metrics Handling**
- _Context:_ Jitter and packet loss are only available in UDP tests. TCP tests do not have these metrics. Returning 0 for TCP tests caused Home Assistant to show misleading values instead of "unknown" or retaining previous values.
- _Scope:_ `src/iperf3/parser.js`, `src/mqtt/homeassistant.js`
- **Rule:** UDP-specific metrics (jitter, lostPackets, lostPercent) MUST be set to `null` for TCP tests, NOT `0`. The Home Assistant state mapper MUST NOT publish null values, allowing HA to retain previous values or show "unknown" for inapplicable metrics.

### Dependencies & Build
**MFR-001 (2026-02-17): iperf3 Binary Detection**
- _Context:_ Users may have iperf3 installed in different locations. Auto-detection provides better UX, but a missing binary should cause immediate failure rather than silent errors.
- _Scope:_ `src/iperf3/detector.js`
- **Rule:** ALWAYS attempt to detect iperf3 binary in PATH before falling back to IPERF3_BINARY_PATH. If neither is found, the application MUST log a clear error and exit with code 1.

### Testing & Debugging
**MFR-005 (2026-02-17): Test Execution Concurrency**
- _Context:_ Overlapping tests would produce invalid results and waste resources. Use a simple boolean flag or mutex.
- _Scope:_ `src/scheduler/scheduler.js`
- **Rule:** NEVER allow multiple iperf3 tests to run concurrently. The scheduler MUST check if a test is in progress before starting a new one.

**MFR-007 (2026-02-17): MQTT Connection Resilience**
- _Context:_ Network issues and broker restarts are common. The application must recover automatically.
- _Scope:_ `src/mqtt/client.js`
- **Rule:** ALWAYS implement automatic reconnection for MQTT client. Set reconnectPeriod to a reasonable value (5000ms default). NEVER let a connection failure crash the application.

**MFR-008 (2026-02-17): Graceful Shutdown**
- _Context:_ Containers and process managers send SIGTERM for clean shutdown. Proper cleanup prevents orphaned connections and ensures availability status updates.
- _Scope:_ `src/index.js`, `src/app.js`
- **Rule:** ALWAYS handle SIGTERM and SIGINT signals. On shutdown, MUST disconnect MQTT cleanly, cancel scheduled tasks, and exit with code 0.

**MFR-009 (2026-02-17): MQTT Disconnect Message Behavior**
- _Context:_ When localspeed stops, the last known speed test results should remain visible in Home Assistant. Sending tombstone/disconnect messages clears sensor state, causing gaps in statistics and losing historical data.
- _Scope:_ `src/mqtt/publisher.js` disconnect() method
- **Rule:** MUST NOT send empty/null payloads or tombstone messages for sensor state topics on disconnect. Metric values MUST persist in Home Assistant even when localspeed service is offline. The LWT "offline" message should still publish to availability_topic for unexpected disconnections, but graceful shutdown must not clear sensor values.

## Knowledge Files
- `ARCHITECTURE.md`
- `README.md`
- `QUICKSTART.md`
- `Dockerfile`
- `docker-compose.yml`

## Decisions
- **2026-02-17:** Chose Node.js v20 LTS for runtime, mqtt v5.x for MQTT client
- **2026-02-17:** Implemented custom error classes (Iperf3Error, MQTTError, ValidationError, TimeoutError) for better error handling
- **2026-02-17:** Chose node:20-alpine as Docker base image for minimal footprint
- **2026-02-17:** Implemented multi-stage Docker build for smaller production image
- **2026-02-17:** Created Application orchestrator class for clean module integration
- **2026-02-17:** Fixed MQTT disconnect behavior to preserve last metrics in Home Assistant - removed offline availability message from graceful shutdown, LWT still handles unexpected disconnections
- **2026-02-17:** Fixed jitter/packets_lost parsing - TCP tests return null (not 0) for UDP-specific metrics, Home Assistant mapper skips null values

## Current State

### Implemented Use Cases
- US-001: iperf3 binary detection with caching (MFR-001)
- US-002: iperf3 JSON output parsing with defensive validation (MFR-002)
- US-003: iperf3 executor with timeout handling and error classification
- US-004: MQTT publisher with Home Assistant auto-discovery (MFR-003, MFR-004, MFR-007)
- US-005: MQTT connection resilience with auto-reconnect (MFR-007)
- US-006: Graceful shutdown support (MFR-008)
- US-007: Scheduler module with periodic test execution and concurrency control (MFR-005)
- US-008: Configuration validation with clear error messages (MFR-006)
- US-009: Custom error classes for production-ready error handling
- US-010: Docker containerization with multi-stage build
- US-011: Docker Compose deployment configuration
- US-012: Application orchestrator class with full module integration
- US-013: Quick start documentation for users
- US-014: UDP-specific metrics (jitter, packets_lost) correctly parsed and handled (MFR-010)

### In Progress
- (none - core development complete)

### Next Steps
1. Create integration tests for end-to-end validation
2. Add Home Assistant configuration examples and dashboard cards
3. Performance optimization for resource-constrained environments
4. Create example .env file for easy configuration

### Known Issues
- (none)