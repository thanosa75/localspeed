'use strict';

/**
 * Utils module - exports error classes and validation utilities
 * 
 * Error Classes:
 * - Iperf3Error: iperf3 binary execution and parsing failures
 * - MQTTError: MQTT connection and publishing failures
 * - ValidationError: Configuration validation failures
 * - TimeoutError: Operation timeout failures
 * 
 * Validation Functions:
 * - validateConfig: Validates all configuration from environment
 * - validateSingle: Validates a single environment variable
 */

const {
  LocalSpeedError,
  Iperf3Error,
  MQTTError,
  ValidationError,
  TimeoutError
} = require('./errors');

const {
  validateConfig,
  validateSingle,
  isValidPort,
  isPositiveInteger,
  isValidUrl,
  isValidMqttUrl,
  isNonEmptyString
} = require('./validator');

module.exports = {
  // Error classes
  LocalSpeedError,
  Iperf3Error,
  MQTTError,
  ValidationError,
  TimeoutError,
  
  // Validation functions
  validateConfig,
  validateSingle,
  
  // Utility validators
  isValidPort,
  isPositiveInteger,
  isValidUrl,
  isValidMqttUrl,
  isNonEmptyString
};
