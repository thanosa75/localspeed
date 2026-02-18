/**
 * Home Assistant MQTT Auto-Discovery Generator
 * Generates discovery payloads for Home Assistant MQTT auto-discovery
 * 
 * @module src/mqtt/homeassistant
 */

/**
 * @typedef {Object} DiscoveryPayload
 * @property {string} topic - MQTT topic for the discovery message
 * @property {Object} payload - Home Assistant discovery configuration object
 */

/**
 * @typedef {Object} MetricConfig
 * @property {string} id - Metric identifier (used in topic path)
 * @property {string} name - Human-readable name for the sensor
 * @property {string} unit - Unit of measurement
 * @property {string} [deviceClass] - Home Assistant device class (optional)
 * @property {string} [icon] - MDI icon for the sensor (optional)
 */

/**
 * Default metrics to expose via Home Assistant discovery
 * Each metric corresponds to a sensor entity in Home Assistant
 */
const DEFAULT_METRICS = [
  {
    id: 'bandwidth',
    name: 'Bandwidth',
    unit: 'Mbit/s',
    deviceClass: 'data_rate',
    icon: 'mdi:speedometer'
  },
  {
    id: 'jitter',
    name: 'Jitter',
    unit: 'ms',
    deviceClass: 'duration',
    icon: 'mdi:timer-outline'
  },
  {
    id: 'packets_lost',
    name: 'Packets Lost',
    unit: 'packets',
    icon: 'mdi:packet'
  },
  {
    id: 'bytes',
    name: 'Bytes Transferred',
    unit: 'bytes',
    deviceClass: 'data_size',
    icon: 'mdi:download'
  },
  {
    id: 'duration',
    name: 'Test Duration',
    unit: 's',
    deviceClass: 'duration',
    icon: 'mdi:clock-outline'
  }
];

/**
 * Generate a discovery topic for a metric
 * Follows MFR-004: Discovery topic structure
 * 
 * @param {string} discoveryPrefix - MQTT discovery prefix (e.g., 'homeassistant')
 * @param {string} deviceId - Unique device identifier
 * @param {string} metricId - Metric identifier
 * @returns {string} Full MQTT topic path for discovery
 */
function generateDiscoveryTopic(discoveryPrefix, deviceId, metricId) {
  // MFR-004: <discovery_prefix>/sensor/<device_id>/<metric>/config
  return `${discoveryPrefix}/sensor/${deviceId}/${metricId}/config`;
}

/**
 * Generate a state topic for a metric
 * Follows MFR-004: State topic structure
 * 
 * @param {string} discoveryPrefix - MQTT discovery prefix (e.g., 'homeassistant')
 * @param {string} deviceId - Unique device identifier
 * @param {string} metricId - Metric identifier
 * @returns {string} Full MQTT topic path for state updates
 */
function generateStateTopic(discoveryPrefix, deviceId, metricId) {
  // MFR-004: <discovery_prefix>/sensor/<device_id>/<metric>/state
  return `${discoveryPrefix}/sensor/${deviceId}/${metricId}/state`;
}

/**
 * Generate an availability topic for the device
 * 
 * @param {string} discoveryPrefix - MQTT discovery prefix
 * @param {string} deviceId - Unique device identifier
 * @returns {string} Full MQTT topic path for availability
 */
function generateAvailabilityTopic(discoveryPrefix, deviceId) {
  return `${discoveryPrefix}/sensor/${deviceId}/availability`;
}

/**
 * Generate a single discovery payload for a metric
 * 
 * @param {Object} options - Discovery options
 * @param {string} options.deviceId - Unique device identifier
 * @param {string} options.deviceName - Human-readable device name
 * @param {string} options.discoveryPrefix - MQTT discovery prefix
 * @param {MetricConfig} options.metric - Metric configuration
 * @returns {DiscoveryPayload} Discovery payload with topic and configuration
 */
function generateMetricDiscovery({ deviceId, deviceName, discoveryPrefix, metric }) {
  const uniqueId = `${deviceId}_${metric.id}`;
  const stateTopic = generateStateTopic(discoveryPrefix, deviceId, metric.id);
  const availabilityTopic = generateAvailabilityTopic(discoveryPrefix, deviceId);
  
  const payload = {
    unique_id: uniqueId,
    name: `${deviceName} ${metric.name}`,
    state_topic: stateTopic,
    availability_topic: availabilityTopic,
    payload_available: 'online',
    payload_not_available: 'offline',
    device: {
      identifiers: [deviceId],
      name: deviceName,
      manufacturer: 'LocalSpeed',
      model: 'Network Monitor'
    }
  };
  
  // Add optional fields
  if (metric.unit) {
    payload.unit_of_measurement = metric.unit;
  }
  
  if (metric.deviceClass) {
    payload.device_class = metric.deviceClass;
  }
  
  if (metric.icon) {
    payload.icon = metric.icon;
  }
  
  const topic = generateDiscoveryTopic(discoveryPrefix, deviceId, metric.id);
  
  return {
    topic,
    payload
  };
}

/**
 * Generate all discovery payloads for Home Assistant auto-discovery
 * Creates discovery messages for each metric (bandwidth, jitter, packets lost, etc.)
 * 
 * @param {string} deviceId - Unique device identifier
 * @param {string} deviceName - Human-readable device name
 * @param {string} [discoveryPrefix='homeassistant'] - MQTT discovery prefix
 * @param {MetricConfig[]} [customMetrics] - Optional custom metrics array
 * @returns {DiscoveryPayload[]} Array of discovery payloads with topics and configurations
 * 
 * @example
 * const payloads = generateDiscoveryPayloads('localspeed_01', 'LocalSpeed Monitor');
 * payloads.forEach(({ topic, payload }) => {
 *   mqttClient.publish(topic, JSON.stringify(payload), { retain: true });
 * });
 */
function generateDiscoveryPayloads(deviceId, deviceName, discoveryPrefix = 'homeassistant', customMetrics = null) {
  const metrics = customMetrics || DEFAULT_METRICS;
  
  return metrics.map(metric => 
    generateMetricDiscovery({
      deviceId,
      deviceName,
      discoveryPrefix,
      metric
    })
  );
}

/**
 * Map iperf3 metrics to Home Assistant state values
 * 
 * Note: jitter and packets_lost are UDP-specific metrics.
 * For TCP tests, these will be null and should not be published.
 * Home Assistant will show "unknown" for sensors that don't receive updates,
 * which is the correct behavior for inapplicable metrics.
 * 
 * @param {Object} iperf3Result - Parsed iperf3 result from parser
 * @returns {Object} Object mapping metric IDs to values
 */
function mapMetricsToStates(iperf3Result) {
  const states = {};
  
  // Bandwidth (convert to Mbps if needed)
  if (iperf3Result.bandwidthMbps !== undefined) {
    states.bandwidth = Number(iperf3Result.bandwidthMbps.toFixed(2));
  } else if (iperf3Result.bandwidth !== undefined) {
    states.bandwidth = Number((iperf3Result.bandwidth / 1_000_000).toFixed(2));
  }
  
  // Jitter (in milliseconds) - UDP only
  // Only publish if we have a valid non-null value
  if (iperf3Result.jitter !== undefined && iperf3Result.jitter !== null) {
    states.jitter = Number(iperf3Result.jitter.toFixed(3));
  }
  // If jitter is null (TCP test), don't publish - HA will retain previous value or show "unknown"
  
  // Packets lost - UDP only
  // Only publish if we have a valid non-null value
  if (iperf3Result.lostPackets !== undefined && iperf3Result.lostPackets !== null) {
    states.packets_lost = iperf3Result.lostPackets;
  }
  // If lostPackets is null (TCP test), don't publish - HA will retain previous value or show "unknown"
  
  // Bytes transferred
  if (iperf3Result.bytesTransferred !== undefined) {
    states.bytes = iperf3Result.bytesTransferred;
  }
  
  // Duration
  if (iperf3Result.duration !== undefined) {
    states.duration = Number(iperf3Result.duration.toFixed(1));
  }
  
  return states;
}

module.exports = {
  generateDiscoveryPayloads,
  generateDiscoveryTopic,
  generateStateTopic,
  generateAvailabilityTopic,
  mapMetricsToStates,
  DEFAULT_METRICS
};
