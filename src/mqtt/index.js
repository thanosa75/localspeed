/**
 * MQTT Module Entry Point
 * Exports MQTTPublisher class and Home Assistant helper functions
 * 
 * @module src/mqtt
 */

const { MQTTPublisher } = require('./publisher');
const {
  generateDiscoveryPayloads,
  generateDiscoveryTopic,
  generateStateTopic,
  generateAvailabilityTopic,
  mapMetricsToStates,
  DEFAULT_METRICS
} = require('./homeassistant');

module.exports = {
  // Main publisher class
  MQTTPublisher,
  
  // Home Assistant discovery helpers
  generateDiscoveryPayloads,
  generateDiscoveryTopic,
  generateStateTopic,
  generateAvailabilityTopic,
  mapMetricsToStates,
  
  // Constants
  DEFAULT_METRICS
};
