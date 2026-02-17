'use strict';

const { ValidationError } = require('./errors');

/**
 * Validates that a value is a valid port number (1-65535)
 * @param {*} value - Value to validate
 * @returns {boolean} True if valid port
 */
function isValidPort(value) {
  const port = parseInt(value, 10);
  return !isNaN(port) && port >= 1 && port <= 65535;
}

/**
 * Validates that a value is a positive integer
 * @param {*} value - Value to validate
 * @returns {boolean} True if positive integer
 */
function isPositiveInteger(value) {
  const num = parseInt(value, 10);
  return !isNaN(num) && num > 0;
}

/**
 * Validates that a string is a valid URL
 * @param {string} url - URL to validate
 * @returns {boolean} True if valid URL
 */
function isValidUrl(url) {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates that a string is a valid MQTT broker URL
 * @param {string} url - MQTT broker URL to validate
 * @returns {boolean} True if valid MQTT URL
 */
function isValidMqttUrl(url) {
  if (!url || typeof url !== 'string') {
    return false;
  }
  
  // MQTT URLs should start with mqtt://, mqtts://, ws://, or wss://
  const validProtocols = ['mqtt:', 'mqtts:', 'ws:', 'wss:'];
  try {
    const parsed = new URL(url);
    return validProtocols.includes(parsed.protocol);
  } catch {
    return false;
  }
}

/**
 * Validates that a string is not empty
 * @param {*} value - Value to validate
 * @returns {boolean} True if non-empty string
 */
function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Configuration validation rules
 * Each rule has: name, required, validator, errorMessage, expectedFormat
 */
const validationRules = [
  {
    name: 'IPERF3_HOST',
    required: true,
    validator: isNonEmptyString,
    expectedFormat: 'non-empty string (hostname or IP address)'
  },
  {
    name: 'IPERF3_PORT',
    required: false,
    default: 5201,
    validator: isValidPort,
    expectedFormat: 'integer between 1 and 65535'
  },
  {
    name: 'IPERF3_DURATION',
    required: false,
    default: 10,
    validator: isPositiveInteger,
    expectedFormat: 'positive integer (seconds)'
  },
  {
    name: 'MQTT_BROKER',
    required: true,
    validator: isValidMqttUrl,
    expectedFormat: 'valid MQTT URL (mqtt://host:port, mqtts://host:port, ws://host/path, or wss://host/path)'
  },
  {
    name: 'TEST_INTERVAL',
    required: false,
    default: 3600,
    validator: (value) => isPositiveInteger(value) && parseInt(value, 10) >= 60,
    expectedFormat: 'positive integer >= 60 (seconds)'
  }
];

/**
 * Validates all configuration values from environment variables
 * Complies with MFR-006: Validate all required env vars on startup
 * 
 * @param {Object} config - Configuration object to validate (defaults to process.env)
 * @returns {Object} Validated configuration object with parsed values
 * @throws {ValidationError} If any validation fails
 */
function validateConfig(config = process.env) {
  const errors = [];
  const validatedConfig = {
    iperf3: {},
    mqtt: {},
    testInterval: 3600,
    logLevel: config.LOG_LEVEL || 'info',
    homeAssistant: {
      deviceName: config.HA_DEVICE_NAME || 'LocalSpeed Monitor',
      deviceId: config.HA_DEVICE_ID || 'localspeed_monitor'
    }
  };

  // Validate each rule
  for (const rule of validationRules) {
    const value = config[rule.name];
    
    // Check required fields
    if (rule.required && (value === undefined || value === null || value === '')) {
      errors.push({
        variable: rule.name,
        message: `Missing required environment variable: ${rule.name}`,
        expected: rule.expectedFormat
      });
      continue;
    }

    // Use default if not provided
    if (value === undefined || value === null || value === '') {
      if (rule.default !== undefined) {
        // Set default in appropriate config section
        setConfigValue(validatedConfig, rule.name, rule.default);
      }
      continue;
    }

    // Validate provided value
    if (!rule.validator(value)) {
      errors.push({
        variable: rule.name,
        message: `Invalid value for ${rule.name}: expected ${rule.expectedFormat}`,
        provided: value,
        expected: rule.expectedFormat
      });
      continue;
    }

    // Set validated value
    setConfigValue(validatedConfig, rule.name, value);
  }

  // If there are validation errors, throw with all details
  if (errors.length > 0) {
    const errorMessages = errors.map(e => e.message).join('; ');
    const error = new ValidationError(
      `Configuration validation failed: ${errorMessages}`,
      { errors }
    );
    throw error;
  }

  // Add MQTT credentials if provided
  validatedConfig.mqtt.username = config.MQTT_USERNAME || '';
  validatedConfig.mqtt.password = config.MQTT_PASSWORD || '';
  validatedConfig.mqtt.topicPrefix = config.MQTT_TOPIC_PREFIX || 'localspeed';

  return validatedConfig;
}

/**
 * Sets a configuration value in the appropriate section
 * @param {Object} config - Configuration object to modify
 * @param {string} name - Environment variable name
 * @param {*} value - Value to set
 */
function setConfigValue(config, name, value) {
  switch (name) {
    case 'IPERF3_HOST':
      config.iperf3.host = value;
      break;
    case 'IPERF3_PORT':
      config.iperf3.port = parseInt(value, 10);
      break;
    case 'IPERF3_DURATION':
      config.iperf3.duration = parseInt(value, 10);
      break;
    case 'MQTT_BROKER':
      config.mqtt.broker = value;
      break;
    case 'TEST_INTERVAL':
      config.testInterval = parseInt(value, 10);
      break;
  }
}

/**
 * Validates a single environment variable
 * Useful for incremental validation or testing
 * 
 * @param {string} name - Environment variable name
 * @param {*} value - Value to validate
 * @returns {{valid: boolean, error?: string}} Validation result
 */
function validateSingle(name, value) {
  const rule = validationRules.find(r => r.name === name);
  
  if (!rule) {
    return { valid: true, message: 'No validation rule for this variable' };
  }

  if (rule.required && (value === undefined || value === null || value === '')) {
    return { 
      valid: false, 
      error: `Missing required environment variable: ${name}` 
    };
  }

  if (value !== undefined && value !== null && value !== '' && !rule.validator(value)) {
    return { 
      valid: false, 
      error: `Invalid value for ${name}: expected ${rule.expectedFormat}` 
    };
  }

  return { valid: true };
}

module.exports = {
  validateConfig,
  validateSingle,
  isValidPort,
  isPositiveInteger,
  isValidUrl,
  isValidMqttUrl,
  isNonEmptyString
};
