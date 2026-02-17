# LocalSpeed Architecture

**Last Updated:** 2026-02-17 17:47  
**Version:** 1.0

## Overview

LocalSpeed is a Node.js-based monitoring tool that periodically tests internet connectivity speed using iperf3 and reports metrics to Home Assistant via MQTT auto-discovery. The tool acts as a bridge between network performance testing and home automation monitoring.

### System Purpose

- **Primary Goal:** Continuously monitor network performance using iperf3 bandwidth testing
- **Secondary Goal:** Provide real-time network metrics to Home Assistant for monitoring and automation
- **Use Case:** Home network monitoring, ISP performance tracking, network diagnostics

### Key Capabilities

1. Automatic detection and execution of local iperf3 binary
2. Configurable periodic speed testing (default interval via environment variables)
3. JSON output parsing from iperf3 results
4. MQTT publishing with Home Assistant auto-discovery protocol
5. Error handling with graceful degradation
6. Configurable server endpoints and test parameters

## Architecture Overview

### High-Level Design

```
┌─────────────────────────────────────────────────────────────┐
│                      LocalSpeed Process                      │
│                                                               │
│  ┌──────────────┐      ┌──────────────┐      ┌───────────┐ │
│  │   Scheduler  │─────▶│ iperf3 Exec  │─────▶│  Parser   │ │
│  │   (Cron)     │      │   (Spawn)    │      │  (JSON)   │ │
│  └──────────────┘      └──────────────┘      └─────┬─────┘ │
│         │                                            │       │
│         │                                            ▼       │
│         │                                     ┌──────────┐   │
│         └────────────────────────────────────▶│  MQTT    │   │
│                    (Reconnect)                │ Client   │   │
│                                               └────┬─────┘   │
└────────────────────────────────────────────────────┼─────────┘
                                                     │
                                                     ▼
                                            ┌────────────────┐
                                            │ MQTT Broker    │
                                            │ (Home Asst)    │
                                            └────────────────┘
```

### Component Breakdown

#### 1. **Configuration Manager**
- **Responsibility:** Load and validate environment variables
- **Outputs:** Configuration object for all modules
- **Key Settings:**
  - iperf3 server host and port
  - MQTT broker connection details
  - Test interval (periodicity)
  - iperf3 binary path (optional override)
  - Test duration and parameters

#### 2. **iperf3 Executor**
- **Responsibility:** Locate and execute iperf3 binary
- **Key Functions:**
  - Binary detection (check PATH or configurable location)
  - Process spawning with correct parameters
  - Output capture (JSON format)
  - Error detection and logging
- **Inputs:** Server configuration, test parameters
- **Outputs:** Raw JSON output or error details

#### 3. **Result Parser**
- **Responsibility:** Parse and extract metrics from iperf3 JSON output
- **Key Metrics:**
  - Download speed (bits/sec)
  - Upload speed (bits/sec)
  - Jitter (ms)
  - Packet loss (%)
  - Latency/RTT (ms, if available)
- **Inputs:** iperf3 JSON output
- **Outputs:** Normalized metric object

#### 4. **MQTT Publisher**
- **Responsibility:** Connect to broker and publish metrics
- **Key Functions:**
  - Establish persistent MQTT connection
  - Publish Home Assistant auto-discovery configs
  - Publish state updates with metrics
  - Handle connection failures and reconnection
- **Inputs:** Parsed metrics, broker config
- **Outputs:** MQTT messages to broker

#### 5. **Scheduler**
- **Responsibility:** Trigger tests at configured intervals
- **Key Functions:**
  - Initialize on startup
  - Execute test cycle at intervals
  - Handle overlapping tests (prevent concurrent runs)
- **Inputs:** Interval configuration
- **Outputs:** Test execution triggers

#### 6. **Logger**
- **Responsibility:** Centralized logging for debugging and monitoring
- **Key Functions:**
  - Timestamped log entries
  - Different log levels (info, warn, error)
  - Structured output for errors
- **Outputs:** Console logs (container-friendly)

## Data Flow

### 1. Initialization Flow
```
Start Application
       │
       ▼
Load Configuration (env vars)
       │
       ▼
Detect iperf3 Binary
       │
       ▼
Connect to MQTT Broker
       │
       ▼
Publish HA Auto-Discovery Configs
       │
       ▼
Start Scheduler
```

### 2. Test Execution Flow
```
Scheduler Trigger
       │
       ▼
Check if previous test running (skip if yes)
       │
       ▼
Spawn iperf3 Process
  ├─ --client <server>
  ├─ --port <port>
  ├─ --json
  └─ --time <duration>
       │
       ▼
Capture JSON Output
       │
       ▼
Parse Metrics
  ├─ Download speed
  ├─ Upload speed
  ├─ Jitter
  └─ Packet loss
       │
       ▼
Publish to MQTT
  ├─ stat/<device>/download_speed
  ├─ stat/<device>/upload_speed
  ├─ stat/<device>/jitter
  └─ stat/<device>/packet_loss
       │
       ▼
Log Results
```

### 3. Error Handling Flow
```
Error Detected
       │
       ├─ iperf3 not found
       │    └─▶ Log error, exit with code 1
       │
       ├─ iperf3 execution failed
       │    └─▶ Log error, wait for next cycle
       │
       ├─ MQTT connection lost
       │    └─▶ Log warn, attempt reconnection
       │
       └─ Parse error
            └─▶ Log error, skip this result
```

## Technology Stack

### Runtime
- **Node.js:** v20 LTS (20.x)
  - Rationale: Long-term support, stable, excellent process management

### Core Dependencies

#### Production Dependencies
1. **iperf3** (npm package or system binary)
   - Version: System iperf3 binary (3.x)
   - Purpose: Bandwidth testing tool
   - Note: Must be pre-installed on system

2. **mqtt** (npm)
   - Version: ^5.x
   - Purpose: MQTT client library
   - Rationale: Mature, well-maintained, supports MQTT 3.1.1 and 5.0

3. **dotenv** (npm)
   - Version: ^16.x
   - Purpose: Load environment variables from .env file
   - Rationale: Standard for Node.js configuration

4. **winston** (npm)
   - Version: ^3.x
   - Purpose: Flexible logging library
   - Rationale: Structured logging, multiple transports, configurable levels

5. **node-cron** (npm)
   - Version: ^3.x
   - Purpose: Task scheduling with cron syntax
   - Rationale: Simple, reliable, no external dependencies

#### Development Dependencies
1. **eslint** (^8.x)
   - Purpose: Code linting and style enforcement

2. **jest** (^29.x)
   - Purpose: Unit testing framework

3. **nodemon** (^3.x)
   - Purpose: Auto-restart during development

### Configuration Approach

**Environment Variables** (via `.env` or container environment):

```env
# iperf3 Configuration
IPERF3_SERVER=iperf.example.com
IPERF3_PORT=5201
IPERF3_DURATION=10
IPERF3_BINARY_PATH=/usr/bin/iperf3  # Optional override

# MQTT Configuration
MQTT_BROKER=mqtt://homeassistant.local
MQTT_PORT=1883
MQTT_USERNAME=localspeed
MQTT_PASSWORD=secret
MQTT_CLIENT_ID=localspeed

# Home Assistant Configuration
HA_DISCOVERY_PREFIX=homeassistant
HA_DEVICE_NAME=LocalSpeed
HA_DEVICE_ID=localspeed_01

# Scheduling Configuration
TEST_INTERVAL_MINUTES=30
TEST_INTERVAL_CRON=*/30 * * * *  # Alternative cron format

# Logging Configuration
LOG_LEVEL=info  # debug, info, warn, error
```

## Project Structure

```
localspeed/
├── src/
│   ├── index.js              # Application entry point
│   ├── config/
│   │   └── config.js         # Configuration loader and validator
│   ├── iperf3/
│   │   ├── executor.js       # iperf3 execution logic
│   │   ├── parser.js         # JSON output parser
│   │   └── detector.js       # Binary detection utility
│   ├── mqtt/
│   │   ├── client.js         # MQTT connection manager
│   │   ├── publisher.js      # Message publishing logic
│   │   └── discovery.js      # Home Assistant auto-discovery
│   ├── scheduler/
│   │   └── scheduler.js      # Periodic test execution
│   └── utils/
│       ├── logger.js         # Winston logger setup
│       └── constants.js      # Application constants
├── tests/
│   ├── unit/
│   │   ├── parser.test.js
│   │   ├── executor.test.js
│   │   └── discovery.test.js
│   └── integration/
│       └── e2e.test.js
├── .env.example              # Example environment configuration
├── .eslintrc.js              # ESLint configuration
├── .gitignore
├── package.json
├── README.md
├── ARCHITECTURE.md           # This document
└── Dockerfile                # Container build instructions
```

## Core Features (Priority Order)

### Priority 1: iperf3 Integration
1. **Detect iperf3 executable**
   - Check PATH for `iperf3` binary
   - Support IPERF3_BINARY_PATH override
   - Validate binary exists and is executable
   - Log detection results

2. **Execute iperf3 with parameters**
   - Spawn child process with `child_process.spawn`
   - Pass parameters: `--client`, `--port`, `--json`, `--time`
   - Capture stdout and stderr
   - Handle process exit codes

3. **Parse iperf3 JSON output**
   - Parse JSON from stdout
   - Extract key metrics from `end.sum_sent` and `end.sum_received`
   - Handle both TCP and UDP test outputs
   - Provide fallback for parsing errors

### Priority 2: MQTT Integration
4. **Connect to MQTT broker**
   - Establish connection with credentials
   - Handle connection events (connect, disconnect, error)
   - Implement auto-reconnection logic
   - Set Last Will and Testament (LWT) for availability

5. **Home Assistant auto-discovery**
   - Publish discovery configs for each sensor
   - Topics: `<discovery_prefix>/sensor/<device_id>/<sensor>/config`
   - Include device info, unique IDs, state topics
   - Support sensor types: download speed, upload speed, jitter, packet loss

6. **Publish metric state updates**
   - Topics: `homeassistant/sensor/<device_id>/<metric>/state`
   - JSON payloads with values and units
   - Retain flag for last known state
   - Timestamp each measurement

### Priority 3: Scheduling & Configuration
7. **Implement periodic execution**
   - Use node-cron for scheduling
   - Support both minute intervals and cron expressions
   - Prevent overlapping test executions
   - Log each test cycle

8. **Configuration management**
   - Load and validate all env vars on startup
   - Provide sensible defaults
   - Fail fast on missing critical config
   - Support .env file for local development

### Priority 4: Reliability & Observability
9. **Error handling**
   - Graceful degradation (skip failed tests, continue)
   - Retry logic for MQTT disconnections
   - Timeout handling for iperf3 execution
   - Exit cleanly on SIGTERM/SIGINT

10. **Logging enhancements**
    - Structured logging with context
    - Log levels via configuration
    - Include timing information
    - Log MQTT connection state changes

## Implementation Strategy

### Phase 1: Core iperf3 Execution (Foundation)
**Goal:** Get iperf3 running and parse output

**Tasks:**
1. Set up Node.js project structure with package.json
2. Implement configuration loader with dotenv
3. Create iperf3 detector utility
4. Build iperf3 executor with child_process.spawn
5. Implement JSON parser for iperf3 output
6. Add basic winston logger
7. Create simple test script to validate end-to-end execution

**Validation:**
- Can detect iperf3 binary on system
- Can execute test against public iperf3 server
- Can parse and extract download/upload speeds

**Deliverables:**
- Working `src/iperf3/` module
- Unit tests for parser
- Basic logging output

---

### Phase 2: MQTT Integration with Home Assistant
**Goal:** Publish results to MQTT with HA auto-discovery

**Tasks:**
1. Integrate mqtt npm package
2. Build MQTT client connection manager
3. Implement Home Assistant discovery config generator
4. Create publisher for metric state updates
5. Add availability tracking (LWT)
6. Test against local MQTT broker (Mosquitto)
7. Verify sensors appear in Home Assistant

**Validation:**
- MQTT connection establishes successfully
- Discovery configs appear in HA
- Sensors show up in HA UI
- State updates reflect iperf3 results

**Deliverables:**
- Working `src/mqtt/` module
- HA sensor entities for all metrics
- Connection retry logic

---

### Phase 3: Periodic Scheduling & Configuration
**Goal:** Automate testing on schedule

**Tasks:**
1. Integrate node-cron for scheduling
2. Implement scheduler module
3. Add concurrency control (prevent overlapping tests)
4. Support both interval and cron-style config
5. Add configuration validation on startup
6. Create .env.example with all options
7. Test scheduling over extended period

**Validation:**
- Tests execute at configured intervals
- No test overlap occurs
- Configuration loads correctly from env vars
- Scheduling handles errors gracefully

**Deliverables:**
- Working `src/scheduler/` module
- Complete configuration documentation
- .env.example file

---

### Phase 4: Error Handling & Production Readiness
**Goal:** Robust error handling and observability

**Tasks:**
1. Add comprehensive error handling to all modules
2. Implement graceful shutdown (SIGTERM/SIGINT)
3. Add timeout handling for iperf3 tests
4. Enhance logging with structured context
5. Create Dockerfile for containerization
6. Add health check endpoint (optional)
7. Document deployment scenarios
8. Create integration tests

**Validation:**
- Application recovers from transient failures
- Clean shutdown on signals
- Logs provide sufficient debugging info
- Container builds and runs successfully

**Deliverables:**
- Production-ready error handling
- Dockerfile
- Deployment documentation
- Integration test suite

## Must Follow Rules (MFRs)

### MFR-001 (2026-02-17): iperf3 Binary Detection
**Rule:** ALWAYS attempt to detect iperf3 binary in PATH before falling back to IPERF3_BINARY_PATH. If neither is found, the application MUST log a clear error and exit with code 1.

**Context:** Users may have iperf3 installed in different locations. Auto-detection provides better UX, but a missing binary should cause immediate failure rather than silent errors.

**Scope:** `src/iperf3/detector.js`

---

### MFR-002 (2026-02-17): iperf3 JSON Output Parsing
**Rule:** ALWAYS execute iperf3 with the `--json` flag. The parser MUST handle both successful and error JSON structures. NEVER assume the JSON output will contain all expected fields.

**Context:** iperf3 can fail mid-test or return incomplete results. Parser must be defensive and provide graceful degradation.

**Scope:** `src/iperf3/executor.js`, `src/iperf3/parser.js`

**Safe Access Pattern:**
```javascript
const downloadSpeed = results?.end?.sum_received?.bits_per_second || 0;
```

---

### MFR-003 (2026-02-17): MQTT Retained Messages
**Rule:** ALWAYS publish sensor state updates with the `retain: true` flag. This ensures Home Assistant has the last known state after restarts.

**Context:** Home Assistant may restart or disconnect. Retained messages ensure entities show last known values rather than "unavailable."

**Scope:** `src/mqtt/publisher.js`

---

### MFR-004 (2026-02-17): Home Assistant Discovery Topic Structure
**Rule:** Discovery topics MUST follow the format: `<discovery_prefix>/sensor/<device_id>/<metric>/config`. State topics MUST follow: `<discovery_prefix>/sensor/<device_id>/<metric>/state`.

**Context:** Home Assistant auto-discovery requires specific topic patterns. Deviating breaks integration.

**Scope:** `src/mqtt/discovery.js`, `src/mqtt/publisher.js`

**Reference:** [Home Assistant MQTT Discovery](https://www.home-assistant.io/integrations/mqtt/#mqtt-discovery)

---

### MFR-005 (2026-02-17): Test Execution Concurrency
**Rule:** NEVER allow multiple iperf3 tests to run concurrently. The scheduler MUST check if a test is in progress before starting a new one.

**Context:** Overlapping tests would produce invalid results and waste resources. Use a simple boolean flag or mutex.

**Scope:** `src/scheduler/scheduler.js`

**Implementation:**
```javascript
let testInProgress = false;

async function runTest() {
  if (testInProgress) {
    logger.warn('Previous test still running, skipping cycle');
    return;
  }
  testInProgress = true;
  try {
    // ... execute test
  } finally {
    testInProgress = false;
  }
}
```

---

### MFR-006 (2026-02-17): Environment Variable Validation
**Rule:** ALWAYS validate required environment variables on application startup. MUST fail immediately with clear error if critical config is missing.

**Context:** Running with incomplete config leads to confusing errors later. Fail fast principle.

**Scope:** `src/config/config.js`

**Required Variables:**
- `IPERF3_SERVER`
- `MQTT_BROKER`
- `MQTT_USERNAME` (optional if broker allows anonymous)
- `MQTT_PASSWORD` (optional if broker allows anonymous)

---

### MFR-007 (2026-02-17): MQTT Connection Resilience
**Rule:** ALWAYS implement automatic reconnection for MQTT client. Set reconnectPeriod to a reasonable value (5000ms default). NEVER let a connection failure crash the application.

**Context:** Network issues and broker restarts are common. The application must recover automatically.

**Scope:** `src/mqtt/client.js`

**Configuration:**
```javascript
const client = mqtt.connect(brokerUrl, {
  reconnectPeriod: 5000,
  clean: true,
  clientId: config.mqtt.clientId
});
```

---

### MFR-008 (2026-02-17): Graceful Shutdown
**Rule:** ALWAYS handle SIGTERM and SIGINT signals. On shutdown, MUST disconnect MQTT cleanly, cancel scheduled tasks, and exit with code 0.

**Context:** Containers and process managers send SIGTERM for clean shutdown. Proper cleanup prevents orphaned connections and ensures availability status updates.

**Scope:** `src/index.js`

**Implementation:**
```javascript
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down gracefully');
  scheduler.stop();
  await mqttClient.end();
  process.exit(0);
});
```

## Testing Strategy

### Unit Tests
- **iperf3 Parser:** Test with various JSON outputs (success, failure, partial)
- **Discovery Config Generator:** Validate topic structure and payload format
- **Configuration Loader:** Test validation logic with missing/invalid env vars

### Integration Tests
- **End-to-End:** Execute real iperf3 test → parse → publish to test MQTT broker
- **MQTT Flow:** Verify discovery and state topics are published correctly
- **Scheduler:** Validate periodic execution over short intervals

### Manual Testing Checklist
- [ ] Deploy to Docker container
- [ ] Verify sensors appear in Home Assistant
- [ ] Confirm metrics update on schedule
- [ ] Test MQTT broker disconnection/reconnection
- [ ] Validate behavior with invalid iperf3 server
- [ ] Check logs for clarity and completeness

## Deployment Considerations

### Docker Deployment (Recommended)
- Base image: `node:20-alpine`
- Install iperf3 system package
- Copy application code
- Set environment variables
- Run as non-root user

### Environment Variables
All configuration via environment variables (12-factor app principle)

### Networking
- Requires outbound access to iperf3 server
- Requires access to MQTT broker
- Consider firewall rules for iperf3 port (default 5201)

### Resource Requirements
- **CPU:** Minimal (< 5% during idle, spikes during test)
- **Memory:** ~50-100 MB
- **Network:** Depends on iperf3 duration and interval

### Monitoring
- Check MQTT connection status
- Monitor test execution frequency
- Alert on consecutive test failures

## Future Enhancements (Post-MVP)

1. **Web Dashboard:** Simple HTTP endpoint for status and last test results
2. **Multiple Servers:** Support testing against multiple iperf3 servers
3. **Historical Metrics:** Store results in local database for trending
4. **Prometheus Exporter:** Alternative to MQTT for Prometheus-based monitoring
5. **UDP Testing:** Support UDP mode for packet loss testing
6. **Bidirectional Tests:** Run download and upload tests sequentially
7. **Alert Thresholds:** Trigger notifications for degraded performance

## References

- [iperf3 Documentation](https://iperf.fr/iperf-doc.php)
- [Home Assistant MQTT Discovery](https://www.home-assistant.io/integrations/mqtt/)
- [MQTT.js Documentation](https://github.com/mqttjs/MQTT.js)
- [Node-cron Documentation](https://github.com/node-cron/node-cron)

---

**Document Status:** Initial Draft  
**Next Review:** After Phase 1 Implementation  
**Maintainer:** Development Team
