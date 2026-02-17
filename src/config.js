'use strict';

const logger = require('./logger');

/**
 * Configuration object loaded from environment variables
 */
const config = {
  // iperf3 Server Configuration
  iperf3: {
    host: process.env.IPERF3_HOST || 'localhost',
    port: parseInt(process.env.IPERF3_PORT, 10) || 5201,
    duration: parseInt(process.env.IPERF3_DURATION, 10) || 10
  },

  // MQTT Broker Configuration
  mqtt: {
    broker: process.env.MQTT_BROKER || 'mqtt://localhost:1883',
    username: process.env.MQTT_USERNAME || '',
    password: process.env.MQTT_PASSWORD || '',
    topicPrefix: process.env.MQTT_TOPIC_PREFIX || 'localspeed'
  },

  // Test Schedule
  testInterval: parseInt(process.env.TEST_INTERVAL, 10) || 3600,

  // Logging
  logLevel: process.env.LOG_LEVEL || 'info',

  // Home Assistant Device Info
  homeAssistant: {
    deviceName: process.env.HA_DEVICE_NAME || 'LocalSpeed Monitor',
    deviceId: process.env.HA_DEVICE_ID || 'localspeed_monitor'
  }
};

/**
 * Required environment variables for the application to function
 */
const requiredEnvVars = [
  'IPERF3_HOST',
  'MQTT_BROKER'
];

/**
 * Validates that all required environment variables are set
 * @throws {Error} If any required environment variable is missing
 */
function validate() {
  const missing = requiredEnvVars.filter(envVar => !process.env[envVar]);
  
  if (missing.length > 0) {
    const errorMessage = `Missing required environment variables: ${missing.join(', ')}`;
    logger.error(errorMessage);
    throw new Error(errorMessage);
  }

  // Validate numeric values
  if (isNaN(config.iperf3.port) || config.iperf3.port < 1 || config.iperf3.port > 65535) {
    throw new Error('IPERF3_PORT must be a valid port number (1-65535)');
  }

  if (isNaN(config.iperf3.duration) || config.iperf3.duration < 1) {
    throw new Error('IPERF3_DURATION must be a positive integer');
  }

  if (isNaN(config.testInterval) || config.testInterval < 60) {
    throw new Error('TEST_INTERVAL must be at least 60 seconds');
  }

  logger.info('Configuration validated successfully', {
    iperf3Host: config.iperf3.host,
    iperf3Port: config.iperf3.port,
    mqttBroker: config.mqtt.broker,
    testInterval: config.testInterval
  });
}

module.exports = {
  ...config,
  validate
};
