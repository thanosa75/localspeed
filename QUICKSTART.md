# LocalSpeed Monitor - Quick Start Guide

Get your LocalSpeed monitor up and running in minutes!

## Prerequisites

Before starting, ensure you have:

1. **Node.js 20+** - [Download Node.js](https://nodejs.org/)
   ```bash
   node --version  # Should be v20.x.x or higher
   ```

2. **iperf3 Server** - A publicly accessible iperf3 server to test against
   - Public servers: [iperf.fr](https://iperf.fr/iperf-servers.php)
   - Or run your own: `iperf3 -s` on a remote server

3. **MQTT Broker** - For Home Assistant integration
   - Home Assistant has built-in MQTT broker (Mosquitto)
   - Or use any MQTT broker (e.g., Mosquitto, EMQX, VerneMQ)

4. **iperf3 Binary** (for local development)
   - Ubuntu/Debian: `sudo apt-get install iperf3`
   - macOS: `brew install iperf3`
   - Alpine: `apk add iperf3`

## Installation

### Option 1: Native Installation

1. **Clone and install dependencies:**
   ```bash
   git clone <repository-url>
   cd localspeed
   npm install
   ```

2. **Create environment file:**
   ```bash
   cp .env.example .env
   ```

3. **Edit `.env` with your configuration:**
   ```env
   # Required
   IPERF3_HOST=iperf.example.com
   MQTT_BROKER=mqtt://homeassistant.local:1883
   
   # Optional - MQTT Authentication
   MQTT_USERNAME=localspeed
   MQTT_PASSWORD=your_password
   
   # Optional - Test Configuration
   IPERF3_PORT=5201
   IPERF3_DURATION=10
   TEST_INTERVAL=3600
   
   # Optional - Home Assistant
   HA_DEVICE_NAME=LocalSpeed Monitor
   HA_DEVICE_ID=localspeed_monitor
   
   # Optional - Logging
   LOG_LEVEL=info
   ```

4. **Run the application:**
   ```bash
   npm start
   ```

### Option 2: Docker (Recommended for Production)

1. **Create environment file:**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

2. **Run with Docker Compose:**
   ```bash
   docker-compose up -d
   ```

3. **View logs:**
   ```bash
   docker-compose logs -f
   ```

4. **Stop the service:**
   ```bash
   docker-compose down
   ```

## Configuration Reference

### Required Environment Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `IPERF3_HOST` | iperf3 server hostname or IP | `iperf.example.com` |
| `MQTT_BROKER` | MQTT broker URL | `mqtt://192.168.1.100:1883` |

### Optional Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `IPERF3_PORT` | iperf3 server port | `5201` |
| `IPERF3_DURATION` | Test duration in seconds | `10` |
| `TEST_INTERVAL` | Time between tests (seconds) | `3600` (1 hour) |
| `MQTT_USERNAME` | MQTT username | (none) |
| `MQTT_PASSWORD` | MQTT password | (none) |
| `MQTT_TOPIC_PREFIX` | MQTT topic prefix | `localspeed` |
| `HA_DEVICE_NAME` | Home Assistant device name | `LocalSpeed Monitor` |
| `HA_DEVICE_ID` | Home Assistant device ID | `localspeed_monitor` |
| `LOG_LEVEL` | Log level (debug/info/warn/error) | `info` |

## Verification

### Check Application Logs

The application logs important events:

```
2026-02-17 18:00:00 [info]: Starting LocalSpeed Monitor...
2026-02-17 18:00:01 [info]: iperf3 binary detected {"path":"/usr/bin/iperf3"}
2026-02-17 18:00:02 [info]: Connected to MQTT broker
2026-02-17 18:00:03 [info]: Home Assistant discovery messages published
2026-02-17 18:00:04 [info]: Scheduler started
2026-02-17 18:00:05 [info]: iperf3 test completed: 95.42 Mbps (tcp test, 10s)
```

### Verify MQTT Messages

Use an MQTT client to verify messages are being published:

```bash
# Subscribe to all LocalSpeed topics
mosquitto_sub -h homeassistant.local -u username -P password -t "homeassistant/sensor/localspeed_monitor/#" -v

# Expected output:
homeassistant/sensor/localspeed_monitor/bandwidth/config {"unique_id":"localspeed_monitor_bandwidth",...}
homeassistant/sensor/localspeed_monitor/bandwidth/state 95.42
homeassistant/sensor/localspeed_monitor/availability online
```

## Home Assistant Integration

### Automatic Discovery

LocalSpeed uses MQTT auto-discovery. Once running, sensors appear automatically in Home Assistant:

1. Go to **Settings** > **Devices & Services** > **MQTT**
2. Look for "LocalSpeed Monitor" device
3. The following sensors should appear:
   - **Bandwidth** - Current bandwidth in Mbit/s
   - **Jitter** - Jitter in ms (UDP tests)
   - **Packets Lost** - Lost packets count (UDP tests)
   - **Bytes Transferred** - Total bytes transferred
   - **Test Duration** - Duration of last test

### Manual Configuration (Optional)

If auto-discovery doesn't work, add manually:

```yaml
# configuration.yaml
sensor:
  - platform: mqtt
    name: "Internet Bandwidth"
    state_topic: "homeassistant/sensor/localspeed_monitor/bandwidth/state"
    unit_of_measurement: "Mbit/s"
    device_class: data_rate
    icon: mdi:speedometer
```

### Example Dashboard Card

```yaml
type: entities
title: Internet Speed
entities:
  - entity: sensor.localspeed_monitor_bandwidth
    name: Bandwidth
    icon: mdi:speedometer
  - entity: sensor.localspeed_monitor_jitter
    name: Jitter
    icon: mdi:timer-outline
  - entity: sensor.localspeed_monitor_duration
    name: Test Duration
    icon: mdi:clock-outline
```

## Troubleshooting

### iperf3 Binary Not Found

**Error:** `iperf3 binary not found`

**Solution:**
- Install iperf3: `sudo apt-get install iperf3` (Ubuntu/Debian)
- Or set `IPERF3_BINARY_PATH` environment variable to the binary location

### MQTT Connection Failed

**Error:** `Failed to connect to MQTT broker`

**Solutions:**
1. Verify MQTT broker is running
2. Check broker URL format: `mqtt://host:port`
3. Verify credentials if authentication is required
4. Check firewall allows outbound connections

### iperf3 Test Failed

**Error:** `Connection refused` or `Connection timeout`

**Solutions:**
1. Verify iperf3 server is running and accessible
2. Check `IPERF3_HOST` and `IPERF3_PORT` are correct
3. Ensure firewall allows connections to iperf3 server
4. Try a different public iperf3 server

### Sensors Not Appearing in Home Assistant

**Solutions:**
1. Verify MQTT integration is configured in Home Assistant
2. Check Home Assistant MQTT logs
3. Ensure discovery prefix matches (default: `homeassistant`)
4. Restart Home Assistant or reload MQTT integration

## Development

### Run in Development Mode

```bash
# With auto-reload on file changes
npm run dev
```

### Run Tests

```bash
npm test
```

### Debug Logging

Set `LOG_LEVEL=debug` for verbose output:

```bash
LOG_LEVEL=debug npm start
```

## Architecture Overview

```
LocalSpeed Monitor
    |
    +-- iperf3 Module
    |   +-- detector.js (binary detection)
    |   +-- executor.js (test execution)
    |   +-- parser.js (JSON parsing)
    |
    +-- MQTT Module
    |   +-- publisher.js (MQTT connection)
    |   +-- homeassistant.js (discovery payloads)
    |
    +-- Scheduler Module
    |   +-- scheduler.js (periodic execution)
    |   +-- testrunner.js (test orchestration)
    |
    +-- Utils Module
        +-- validator.js (config validation)
        +-- errors.js (error classes)
```

## Support

- **Issues:** Report bugs on the project issue tracker
- **Documentation:** See `ARCHITECTURE.md` for detailed design
- **State:** See `doc/STATE.md` for project status

## License

MIT License - See LICENSE file for details.