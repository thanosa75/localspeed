/**
 * Test Runner Module
 * Handles iperf3 test execution and MQTT publishing
 * 
 * @module src/scheduler/testrunner
 */

const logger = require('../logger');

/**
 * @typedef {Object} ExecutionResult
 * @property {boolean} success - Whether the test execution succeeded
 * @property {Object|null} metrics - Parsed iperf3 metrics (if successful)
 * @property {string|null} error - Error message (if failed)
 * @property {string} startTime - ISO timestamp of execution start
 * @property {string} endTime - ISO timestamp of execution end
 * @property {number} duration - Execution duration in milliseconds
 */

/**
 * Run an iperf3 test and publish results to MQTT
 * 
 * @param {Object} iperf3Executor - Instance of Iperf3Executor
 * @param {Object} mqttPublisher - Instance of MQTTPublisher
 * @param {Object} [customLogger] - Optional custom logger (defaults to winston logger)
 * @returns {Promise<ExecutionResult>} Execution result with timing information
 * 
 * @example
 * const result = await runTest(executor, publisher);
 * if (result.success) {
 *   console.log(`Test completed in ${result.duration}ms`);
 * }
 */
async function runTest(iperf3Executor, mqttPublisher, customLogger) {
  const log = customLogger || logger;
  
  const executionResult = {
    success: false,
    metrics: null,
    error: null,
    startTime: new Date().toISOString(),
    endTime: null,
    duration: 0
  };
  
  const startTimestamp = Date.now();
  
  log.info('Starting iperf3 test execution');
  
  try {
    // Execute iperf3 test
    const testResult = await iperf3Executor.execute();
    
    if (testResult.success) {
      executionResult.metrics = testResult.metrics;
      executionResult.success = true;
      
      log.info('iperf3 test completed successfully', {
        bandwidthMbps: testResult.metrics.bandwidthMbps,
        testType: testResult.metrics.testType,
        duration: testResult.metrics.duration
      });
      
      // Publish results to MQTT
      try {
        await mqttPublisher.publishMetrics(testResult.metrics);
        log.info('Test results published to MQTT successfully');
      } catch (publishError) {
        log.error('Failed to publish test results to MQTT', {
          error: publishError.message
        });
        // Don't mark execution as failed if only publishing fails
        // The test itself was successful
      }
    } else {
      executionResult.error = testResult.error;
      log.error('iperf3 test failed', {
        error: testResult.error
      });
      
      // Publish error status to MQTT
      try {
        // Publish an error state so Home Assistant shows the issue
        await publishErrorStatus(mqttPublisher, testResult.error);
      } catch (publishError) {
        log.error('Failed to publish error status to MQTT', {
          error: publishError.message
        });
      }
    }
    
  } catch (error) {
    executionResult.error = error.message;
    log.error('Unexpected error during test execution', {
      error: error.message,
      stack: error.stack
    });
    
    // Try to publish error status
    try {
      await publishErrorStatus(mqttPublisher, error.message);
    } catch (publishError) {
      log.error('Failed to publish error status to MQTT', {
        error: publishError.message
      });
    }
  } finally {
    const endTimestamp = Date.now();
    executionResult.endTime = new Date().toISOString();
    executionResult.duration = endTimestamp - startTimestamp;
    
    log.info('Test execution completed', {
      success: executionResult.success,
      durationMs: executionResult.duration
    });
  }
  
  return executionResult;
}

/**
 * Publish error status to MQTT
 * This ensures Home Assistant shows when tests are failing
 * 
 * @param {Object} mqttPublisher - Instance of MQTTPublisher
 * @param {string} errorMessage - Error message to publish
 * @returns {Promise<void>}
 */
async function publishErrorStatus(mqttPublisher, errorMessage) {
  // Create a minimal error result that can be published
  const errorMetrics = {
    error: errorMessage,
    timestamp: new Date().toISOString(),
    // Set bandwidth to 0 or null to indicate failure
    bandwidthMbps: null,
    testType: 'error'
  };
  
  // Try to publish - this may fail if MQTT is disconnected
  // but we handle that gracefully in the caller
  await mqttPublisher.publishMetrics(errorMetrics);
}

module.exports = {
  runTest
};
