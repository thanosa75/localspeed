'use strict';

/**
 * Base error class for LocalSpeed application
 * Extends the native Error class with additional context support
 */
class LocalSpeedError extends Error {
  constructor(message, context = null) {
    super(message);
    this.name = this.constructor.name;
    this.context = context;
    this.timestamp = new Date().toISOString();
    
    // Maintains proper stack trace for where error was thrown (V8 engines)
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  /**
   * Returns a JSON-serializable representation of the error
   * @returns {Object} JSON representation
   */
  toJSON() {
    return {
      name: this.name,
      message: this.message,
      context: this.context,
      timestamp: this.timestamp,
      stack: this.stack
    };
  }
}

/**
 * Error class for iperf3-related failures
 * Used when iperf3 binary execution, parsing, or connection fails
 */
class Iperf3Error extends LocalSpeedError {
  constructor(message, context = null) {
    super(message, context);
    this.name = 'Iperf3Error';
  }

  /**
   * Creates an Iperf3Error for binary not found
   * @param {string} path - Path that was searched
   * @returns {Iperf3Error}
   */
  static binaryNotFound(path) {
    return new Iperf3Error(
      'iperf3 binary not found',
      { path, suggestion: 'Install iperf3 or set IPERF3_BINARY_PATH environment variable' }
    );
  }

  /**
   * Creates an Iperf3Error for execution failure
   * @param {string} reason - Failure reason
   * @param {number} code - Exit code
   * @returns {Iperf3Error}
   */
  static executionFailed(reason, code = null) {
    return new Iperf3Error(
      `iperf3 execution failed: ${reason}`,
      { exitCode: code }
    );
  }

  /**
   * Creates an Iperf3Error for parsing failure
   * @param {string} rawOutput - Raw output that failed to parse
   * @returns {Iperf3Error}
   */
  static parseError(rawOutput) {
    return new Iperf3Error(
      'Failed to parse iperf3 output',
      { rawOutput: rawOutput?.substring(0, 500) } // Truncate for logging
    );
  }
}

/**
 * Error class for MQTT connection/publishing failures
 * Used when MQTT broker connection, subscription, or publishing fails
 */
class MQTTError extends LocalSpeedError {
  constructor(message, context = null) {
    super(message, context);
    this.name = 'MQTTError';
  }

  /**
   * Creates an MQTTError for connection failure
   * @param {string} broker - Broker URL
   * @param {string} reason - Failure reason
   * @returns {MQTTError}
   */
  static connectionFailed(broker, reason) {
    return new MQTTError(
      `Failed to connect to MQTT broker: ${reason}`,
      { broker, reason }
    );
  }

  /**
   * Creates an MQTTError for publishing failure
   * @param {string} topic - Topic that failed to publish
   * @param {string} reason - Failure reason
   * @returns {MQTTError}
   */
  static publishFailed(topic, reason) {
    return new MQTTError(
      `Failed to publish to topic: ${reason}`,
      { topic, reason }
    );
  }

  /**
   * Creates an MQTTError for authentication failure
   * @param {string} broker - Broker URL
   * @returns {MQTTError}
   */
  static authenticationFailed(broker) {
    return new MQTTError(
      'MQTT authentication failed. Check username and password',
      { broker, suggestion: 'Verify MQTT_USERNAME and MQTT_PASSWORD environment variables' }
    );
  }
}

/**
 * Error class for configuration validation failures
 * Used when environment variables or configuration values are invalid
 */
class ValidationError extends LocalSpeedError {
  constructor(message, context = null) {
    super(message, context);
    this.name = 'ValidationError';
  }

  /**
   * Creates a ValidationError for missing required variable
   * @param {string} varName - Variable name
   * @returns {ValidationError}
   */
  static missingRequired(varName) {
    return new ValidationError(
      `Missing required environment variable: ${varName}`,
      { variable: varName }
    );
  }

  /**
   * Creates a ValidationError for invalid value
   * @param {string} varName - Variable name
   * @param {*} value - Invalid value
   * @param {string} expected - Expected format/range
   * @returns {ValidationError}
   */
  static invalidValue(varName, value, expected) {
    return new ValidationError(
      `Invalid value for ${varName}: expected ${expected}`,
      { variable: varName, provided: value, expected }
    );
  }

  /**
   * Creates a ValidationError for multiple missing variables
   * @param {string[]} varNames - Array of missing variable names
   * @returns {ValidationError}
   */
  static multipleMissing(varNames) {
    return new ValidationError(
      `Missing required environment variables: ${varNames.join(', ')}`,
      { variables: varNames }
    );
  }
}

/**
 * Error class for execution timeouts
 * Used when operations exceed their allowed execution time
 */
class TimeoutError extends LocalSpeedError {
  constructor(message, context = null) {
    super(message, context);
    this.name = 'TimeoutError';
  }

  /**
   * Creates a TimeoutError for operation timeout
   * @param {string} operation - Operation that timed out
   * @param {number} timeoutMs - Timeout in milliseconds
   * @returns {TimeoutError}
   */
  static operationTimeout(operation, timeoutMs) {
    return new TimeoutError(
      `Operation timed out: ${operation}`,
      { operation, timeoutMs }
    );
  }

  /**
   * Creates a TimeoutError for iperf3 test timeout
   * @param {number} timeoutMs - Timeout in milliseconds
   * @returns {TimeoutError}
   */
  static iperf3TestTimeout(timeoutMs) {
    return new TimeoutError(
      'iperf3 test timed out',
      { timeoutMs, suggestion: 'Consider increasing IPERF3_TIMEOUT or check network connectivity' }
    );
  }
}

module.exports = {
  LocalSpeedError,
  Iperf3Error,
  MQTTError,
  ValidationError,
  TimeoutError
};
