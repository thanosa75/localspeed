/**
 * iperf3 JSON Output Parser
 * Parses and extracts metrics from iperf3 JSON output
 * 
 * @module src/iperf3/parser
 */

/**
 * @typedef {Object} Iperf3Metrics
 * @property {number} bandwidth - Bandwidth in bits per second
 * @property {number} bandwidthMbps - Bandwidth in megabits per second
 * @property {number} bytesTransferred - Total bytes transferred
 * @property {number} duration - Test duration in seconds
 * @property {number} lostPackets - Number of lost packets (UDP tests)
 * @property {number} lostPercent - Packet loss percentage (UDP tests)
 * @property {number} jitter - Jitter in milliseconds (UDP tests)
 * @property {number} retransmits - Number of retransmits (TCP tests)
 * @property {string} testType - Type of test performed ('tcp' or 'udp')
 * @property {string} timestamp - ISO timestamp of when results were parsed
 */

/**
 * Safely access nested object properties
 * @param {Object} obj - Object to access
 * @param {string} path - Dot-notation path (e.g., 'end.sum_received.bits_per_second')
 * @param {*} defaultValue - Default value if path not found
 * @returns {*} Value at path or default value
 */
function safeGet(obj, path, defaultValue = 0) {
  const keys = path.split('.');
  let current = obj;
  
  for (const key of keys) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return defaultValue;
    }
    current = current[key];
  }
  
  return current !== undefined && current !== null ? current : defaultValue;
}

/**
 * Safely access nested object properties, returning null if not found
 * Used for optional metrics that may not exist in all test types
 * @param {Object} obj - Object to access
 * @param {string} path - Dot-notation path
 * @returns {*} Value at path or null if not found
 */
function safeGetNullable(obj, path) {
  const keys = path.split('.');
  let current = obj;
  
  for (const key of keys) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return null;
    }
    current = current[key];
  }
  
  return current !== undefined && current !== null ? current : null;
}

/**
 * Validate that the parsed JSON has the minimum required structure
 * @param {Object} data - Parsed JSON data
 * @returns {boolean} True if structure is valid
 */
function validateStructure(data) {
  if (!data || typeof data !== 'object') {
    return false;
  }
  
  // At minimum, we need either an 'end' object (success) or an 'error' field
  return data.end || data.error;
}

/**
 * Determine if the result indicates an error
 * @param {Object} data - Parsed JSON data
 * @returns {boolean} True if result contains an error
 */
function hasError(data) {
  return data && data.error;
}

/**
 * Extract error message from iperf3 error result
 * @param {Object} data - Parsed JSON data with error
 * @returns {string} Error message
 */
function extractError(data) {
  if (typeof data.error === 'string') {
    return data.error;
  }
  if (data.error && typeof data.error === 'object') {
    return data.error.message || JSON.stringify(data.error);
  }
  return 'Unknown iperf3 error';
}

/**
 * Detect the type of test from the JSON structure
 * @param {Object} data - Parsed JSON data
 * @returns {string} 'udp' or 'tcp'
 */
function detectTestType(data) {
  // UDP tests have 'sum' in the end object, TCP has 'sum_sent' and 'sum_received'
  if (safeGet(data, 'end.sum', null) !== null) {
    return 'udp';
  }
  return 'tcp';
}

/**
 * Parse TCP test results
 * 
 * TCP tests do NOT have jitter or packet loss metrics.
 * These metrics will be explicitly set to null to indicate they are not applicable.
 * 
 * iperf3 TCP JSON structure:
 * - end.sum_sent.bits_per_second - upload bandwidth
 * - end.sum_received.bits_per_second - download bandwidth
 * - end.sum_sent.retransmits - TCP retransmits (TCP-specific)
 * 
 * @param {Object} data - Parsed JSON data
 * @returns {Partial<Iperf3Metrics>} TCP metrics
 */
function parseTcpResults(data) {
  const sumSent = safeGet(data, 'end.sum_sent', {});
  const sumReceived = safeGet(data, 'end.sum_received', {});
  
  // Prefer received metrics (download) over sent (upload) for primary bandwidth
  const bandwidth = safeGet(sumReceived, 'bits_per_second', 0);
  const bytesTransferred = safeGet(sumReceived, 'bytes', 0);
  const duration = safeGet(sumReceived, 'seconds', 0);
  const retransmits = safeGet(sumSent, 'retransmits', 0);
  
  return {
    bandwidth,
    bandwidthMbps: bandwidth / 1_000_000,
    bytesTransferred,
    duration,
    retransmits,
    // TCP does not have jitter or packet loss - explicitly set to null
    jitter: null,
    lostPackets: null,
    lostPercent: null,
    testType: 'tcp',
  };
}

/**
 * Parse UDP test results
 * 
 * UDP-specific metrics (jitter, lost_packets) are extracted from end.sum.
 * These metrics are only available in UDP tests and will be null for TCP.
 * 
 * iperf3 UDP JSON structure:
 * - end.sum.bits_per_second - bandwidth
 * - end.sum.jitter_ms - jitter in milliseconds (note: key is 'jitter_ms', not 'jitter')
 * - end.sum.lost_packets - number of lost packets
 * - end.sum.lost_percent - packet loss percentage
 * - end.sum.packets - total packets sent
 * 
 * @param {Object} data - Parsed JSON data
 * @returns {Partial<Iperf3Metrics>} UDP metrics
 */
function parseUdpResults(data) {
  const sum = safeGet(data, 'end.sum', {});
  
  const bandwidth = safeGet(sum, 'bits_per_second', 0);
  const bytesTransferred = safeGet(sum, 'bytes', 0);
  const duration = safeGet(sum, 'seconds', 0);
  
  // UDP-specific metrics - use safeGetNullable to return null if not present
  // These may be null if the UDP test was incomplete or malformed
  const jitter = safeGetNullable(sum, 'jitter_ms');
  const lostPackets = safeGetNullable(sum, 'lost_packets');
  const lostPercent = safeGetNullable(sum, 'lost_percent');
  
  return {
    bandwidth,
    bandwidthMbps: bandwidth / 1_000_000,
    bytesTransferred,
    duration,
    // UDP-specific metrics - null if not available (not 0)
    jitter: jitter !== null ? jitter : null,
    lostPackets: lostPackets !== null ? lostPackets : null,
    lostPercent: lostPercent !== null ? lostPercent : null,
    testType: 'udp',
  };
}

/**
 * Parse iperf3 JSON output and extract metrics
 * 
 * Handles both TCP and UDP test results with defensive parsing.
 * Never assumes all fields will be present (MFR-002 compliance).
 * 
 * @param {string} jsonString - Raw JSON output from iperf3
 * @returns {Iperf3Metrics} Extracted metrics
 * @throws {Error} If JSON is invalid or structure is malformed
 * 
 * @example
 * const result = parseIperf3Result(jsonOutput);
 * console.log(`Bandwidth: ${result.bandwidthMbps.toFixed(2)} Mbps`);
 */
function parseIperf3Result(jsonString) {
  // Validate input
  if (!jsonString || typeof jsonString !== 'string') {
    throw new Error('Invalid input: expected JSON string');
  }
  
  // Parse JSON with error handling (MFR-002 compliance)
  let data;
  try {
    data = JSON.parse(jsonString);
  } catch (parseError) {
    throw new Error(
      `Failed to parse iperf3 JSON output: ${parseError.message}. ` +
      `Output preview: ${jsonString.substring(0, 200)}...`
    );
  }
  
  // Validate structure (MFR-002 compliance)
  if (!validateStructure(data)) {
    throw new Error(
      'Invalid iperf3 result structure: missing required "end" or "error" field. ' +
      'Ensure iperf3 was executed with -J/--json flag.'
    );
  }
  
  // Check for error response
  if (hasError(data)) {
    throw new Error(`iperf3 test failed: ${extractError(data)}`);
  }
  
  // Detect test type and parse accordingly
  const testType = detectTestType(data);
  const metrics = testType === 'udp' ? parseUdpResults(data) : parseTcpResults(data);
  
  // Add timestamp
  metrics.timestamp = new Date().toISOString();
  
  // Add raw data reference for debugging (optional)
  metrics._raw = {
    start: {
      timestamp: safeGet(data, 'start.timestamp.time', null),
    },
  };
  
  return metrics;
}

/**
 * Parse iperf3 output that may contain both sent and received metrics
 * Useful for bidirectional tests
 * 
 * @param {string} jsonString - Raw JSON output from iperf3
 * @returns {Object} Object with separate upload and download metrics
 */
function parseBidirectionalResult(jsonString) {
  // Validate input
  if (!jsonString || typeof jsonString !== 'string') {
    throw new Error('Invalid input: expected JSON string');
  }
  
  let data;
  try {
    data = JSON.parse(jsonString);
  } catch (parseError) {
    throw new Error(`Failed to parse iperf3 JSON output: ${parseError.message}`);
  }
  
  if (!validateStructure(data)) {
    throw new Error('Invalid iperf3 result structure');
  }
  
  if (hasError(data)) {
    throw new Error(`iperf3 test failed: ${extractError(data)}`);
  }
  
  const sumSent = safeGet(data, 'end.sum_sent', {});
  const sumReceived = safeGet(data, 'end.sum_received', {});
  
  return {
    upload: {
      bandwidth: safeGet(sumSent, 'bits_per_second', 0),
      bandwidthMbps: safeGet(sumSent, 'bits_per_second', 0) / 1_000_000,
      bytesTransferred: safeGet(sumSent, 'bytes', 0),
      retransmits: safeGet(sumSent, 'retransmits', 0),
    },
    download: {
      bandwidth: safeGet(sumReceived, 'bits_per_second', 0),
      bandwidthMbps: safeGet(sumReceived, 'bits_per_second', 0) / 1_000_000,
      bytesTransferred: safeGet(sumReceived, 'bytes', 0),
    },
    duration: safeGet(sumReceived, 'seconds', 0) || safeGet(sumSent, 'seconds', 0),
    timestamp: new Date().toISOString(),
  };
}

module.exports = {
  parseIperf3Result,
  parseBidirectionalResult,
  safeGet,
  safeGetNullable,
  validateStructure,
};
