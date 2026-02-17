/**
 * iperf3 Module
 * Provides iperf3 binary detection, execution, and result parsing
 * 
 * @module src/iperf3
 * 
 * @example
 * // Basic usage
 * const { Iperf3Executor, detectIperf3 } = require('./iperf3');
 * 
 * // Detect iperf3 binary
 * const path = detectIperf3();
 * console.log(`iperf3 found at: ${path}`);
 * 
 * // Run a speed test
 * const executor = new Iperf3Executor({
 *   host: 'iperf.example.com',
 *   port: 5201,
 *   duration: 10
 * });
 * 
 * const result = await executor.execute();
 * if (result.success) {
 *   console.log(`Speed: ${result.metrics.bandwidthMbps.toFixed(2)} Mbps`);
 * }
 */

const { Iperf3Executor, logger } = require('./executor');
const { detectIperf3, clearCache, getCachedPath, COMMON_LOCATIONS } = require('./detector');
const { 
  parseIperf3Result, 
  parseBidirectionalResult, 
  safeGet, 
  validateStructure 
} = require('./parser');

module.exports = {
  // Main executor class
  Iperf3Executor,
  
  // Detector functions
  detectIperf3,
  clearCache,
  getCachedPath,
  COMMON_LOCATIONS,
  
  // Parser functions
  parseIperf3Result,
  parseBidirectionalResult,
  safeGet,
  validateStructure,
  
  // Logger instance (for external use)
  logger,
};
