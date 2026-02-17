/**
 * MQTT Publisher Module
 * Handles MQTT broker connection, Home Assistant auto-discovery, and metric publishing
 * 
 * @module src/mqtt/publisher
 */

const mqtt = require('mqtt');
const logger = require('../logger');
const {
  generateDiscoveryPayloads,
  generateAvailabilityTopic,
  generateStateTopic,
  mapMetricsToStates
} = require('./homeassistant');

/**
 * @typedef {Object} MQTTPublisherConfig
 * @property {string} broker - MQTT broker URL (e.g., 'mqtt://localhost:1883')
 * @property {string} [username] - MQTT username (optional)
 * @property {string} [password] - MQTT password (optional)
 * @property {string} [clientId] - MQTT client ID
 * @property {string} topicPrefix - Topic prefix for all published messages
 * @property {string} discoveryPrefix - Home Assistant discovery prefix (default: 'homeassistant')
 * @property {Object} device - Device configuration
 * @property {string} device.id - Unique device identifier
 * @property {string} device.name - Human-readable device name
 */

/**
 * Default MQTT connection options
 */
const DEFAULT_OPTIONS = {
  reconnectPeriod: 5000, // MFR-007: Auto-reconnect every 5 seconds
  clean: true,
  retain: true, // MFR-003: Retain messages by default
  qos: 1
};

/**
 * Internal settings for publisher behavior
 */
const INTERNAL_SETTINGS = {
  // MFR-009: Control whether to send availability status on disconnect
  // Default: false - metrics should persist in Home Assistant when service stops
  // When false, LWT will still publish "offline" to availability_topic if connection
  // is lost unexpectedly, but graceful shutdown won't clear sensor values
  sendAvailabilityOnDisconnect: false
};

/**
 * MQTT Publisher class
 * Manages connection to MQTT broker and handles Home Assistant integration
 */
class MQTTPublisher {
  /**
   * Creates an instance of MQTTPublisher
   * @param {MQTTPublisherConfig} config - Publisher configuration
   */
  constructor(config) {
    this.config = {
      broker: config.broker,
      username: config.username,
      password: config.password,
      clientId: config.clientId || `localspeed_${Date.now()}`,
      topicPrefix: config.topicPrefix || 'localspeed',
      discoveryPrefix: config.discoveryPrefix || 'homeassistant',
      device: {
        id: config.device?.id || 'localspeed_monitor',
        name: config.device?.name || 'LocalSpeed Monitor'
      }
    };
    
    this.client = null;
    this.connected = false;
    this.lastSeen = null;
    this.availabilityTopic = generateAvailabilityTopic(
      this.config.discoveryPrefix,
      this.config.device.id
    );
    
    // Bind event handlers to preserve context
    this._handleConnect = this._handleConnect.bind(this);
    this._handleDisconnect = this._handleDisconnect.bind(this);
    this._handleError = this._handleError.bind(this);
    this._handleOffline = this._handleOffline.bind(this);
  }
  
  /**
   * Connect to the MQTT broker
   * Sets up auto-reconnection per MFR-007
   * @returns {Promise<void>} Resolves when connected
   * @throws {Error} If connection fails after timeout
   */
  connect() {
    return new Promise((resolve, reject) => {
      const options = {
        ...DEFAULT_OPTIONS,
        clientId: this.config.clientId
      };
      
      // Add credentials if provided
      if (this.config.username) {
        options.username = this.config.username;
      }
      if (this.config.password) {
        options.password = this.config.password;
      }
      
      // Set Last Will and Testament (LWT) for availability tracking
      options.will = {
        topic: this.availabilityTopic,
        payload: 'offline',
        qos: 1,
        retain: true
      };
      
      logger.info('Connecting to MQTT broker', {
        broker: this.config.broker,
        clientId: this.config.clientId
      });
      
      try {
        this.client = mqtt.connect(this.config.broker, options);
      } catch (error) {
        logger.error('Failed to initialize MQTT client', { error: error.message });
        reject(error);
        return;
      }
      
      // Set up event handlers
      this.client.on('connect', () => {
        this._handleConnect();
        resolve();
      });
      
      this.client.on('error', (error) => {
        this._handleError(error);
        // Only reject on initial connection failure
        if (!this.connected) {
          reject(error);
        }
      });
      
      this.client.on('close', this._handleDisconnect.bind(this));
      this.client.on('offline', this._handleOffline.bind(this));
      
      // Connection timeout
      const timeout = setTimeout(() => {
        if (!this.connected) {
          const error = new Error('MQTT connection timeout');
          logger.error('MQTT connection timed out');
          reject(error);
        }
      }, 30000); // 30 second timeout
      
      // Clear timeout on successful connection
      this.client.once('connect', () => {
        clearTimeout(timeout);
      });
    });
  }
  
  /**
   * Handle successful MQTT connection
   * @private
   */
  _handleConnect() {
    this.connected = true;
    this.lastSeen = new Date().toISOString();
    
    logger.info('Connected to MQTT broker', {
      clientId: this.config.clientId
    });
    
    // Publish availability online message
    this._publishAvailability('online');
  }
  
  /**
   * Handle MQTT disconnection
   * @private
   */
  _handleDisconnect() {
    this.connected = false;
    logger.warn('Disconnected from MQTT broker', {
      clientId: this.config.clientId
    });
  }
  
  /**
   * Handle MQTT offline state
   * @private
   */
  _handleOffline() {
    logger.warn('MQTT client went offline', {
      clientId: this.config.clientId
    });
  }
  
  /**
   * Handle MQTT errors
   * MFR-007: Never let connection failure crash the application
   * @private
   * @param {Error} error - MQTT error
   */
  _handleError(error) {
    logger.error('MQTT error occurred', {
      error: error.message,
      code: error.code,
      clientId: this.config.clientId
    });
    // MFR-007: Don't throw, let auto-reconnect handle it
  }
  
  /**
   * Publish availability status
   * @private
   * @param {string} status - 'online' or 'offline'
   */
  _publishAvailability(status) {
    if (!this.client || !this.connected) {
      logger.warn('Cannot publish availability: not connected');
      return;
    }
    
    this.client.publish(
      this.availabilityTopic,
      status,
      { qos: 1, retain: true },
      (error) => {
        if (error) {
          logger.error('Failed to publish availability', {
            error: error.message,
            status
          });
        } else {
          logger.debug('Published availability status', { status });
        }
      }
    );
  }
  
  /**
   * Publish Home Assistant auto-discovery configurations
   * MFR-003: Publish with retain flag
   * MFR-004: Follow discovery topic structure
   * @returns {Promise<void>} Resolves when all discovery messages are published
   */
  async publishDiscovery() {
    if (!this.client || !this.connected) {
      throw new Error('Cannot publish discovery: not connected to MQTT broker');
    }
    
    const discoveryPayloads = generateDiscoveryPayloads(
      this.config.device.id,
      this.config.device.name,
      this.config.discoveryPrefix
    );
    
    logger.info('Publishing Home Assistant discovery configurations', {
      device: this.config.device.id,
      sensorCount: discoveryPayloads.length
    });
    
    const publishPromises = discoveryPayloads.map(({ topic, payload }) => {
      return new Promise((resolve, reject) => {
        const payloadString = JSON.stringify(payload);
        
        this.client.publish(
          topic,
          payloadString,
          { qos: 1, retain: true }, // MFR-003: Retain discovery messages
          (error) => {
            if (error) {
              logger.error('Failed to publish discovery', {
                topic,
                error: error.message
              });
              reject(error);
            } else {
              logger.debug('Published discovery configuration', {
                topic,
                sensor: payload.name
              });
              resolve();
            }
          }
        );
      });
    });
    
    try {
      await Promise.all(publishPromises);
      logger.info('All discovery configurations published successfully');
    } catch (error) {
      logger.error('Some discovery publications failed', {
        error: error.message
      });
      throw error;
    }
  }
  
  /**
   * Publish metrics from iperf3 result
   * MFR-003: Publish with retain flag
   * @param {Object} iperf3Result - Parsed iperf3 result from parser
   * @returns {Promise<void>} Resolves when all metrics are published
   */
  async publishMetrics(iperf3Result) {
    if (!this.client || !this.connected) {
      throw new Error('Cannot publish metrics: not connected to MQTT broker');
    }
    
    const states = mapMetricsToStates(iperf3Result);
    this.lastSeen = new Date().toISOString();
    
    logger.info('Publishing metrics to MQTT', {
      device: this.config.device.id,
      metrics: Object.keys(states)
    });
    
    const publishPromises = Object.entries(states).map(([metricId, value]) => {
      const stateTopic = generateStateTopic(
        this.config.discoveryPrefix,
        this.config.device.id,
        metricId
      );
      
      return new Promise((resolve, reject) => {
        this.client.publish(
          stateTopic,
          String(value),
          { qos: 1, retain: true }, // MFR-003: Retain state messages
          (error) => {
            if (error) {
              logger.error('Failed to publish metric', {
                topic: stateTopic,
                metric: metricId,
                error: error.message
              });
              reject(error);
            } else {
              logger.debug('Published metric', {
                metric: metricId,
                value
              });
              resolve();
            }
          }
        );
      });
    });
    
    try {
      await Promise.all(publishPromises);
      logger.info('All metrics published successfully', {
        lastSeen: this.lastSeen
      });
    } catch (error) {
      logger.error('Some metric publications failed', {
        error: error.message
      });
      throw error;
    }
  }
  
  /**
   * Check if the client is currently connected
   * @returns {boolean} True if connected
   */
  isConnected() {
    return this.connected && this.client && this.client.connected;
  }
  
  /**
   * Get the last seen timestamp
   * @returns {string|null} ISO timestamp of last metric publication
   */
  getLastSeen() {
    return this.lastSeen;
  }
  
  /**
   * Disconnect from the MQTT broker gracefully
   * MFR-008: Handle graceful shutdown
   * MFR-009: Do NOT send offline availability or tombstone messages on disconnect
   * 
   * Why we preserve metrics:
   * - When localspeed stops, the last known speed test results should remain visible in Home Assistant
   * - This prevents gaps in Home Assistant statistics and provides accurate historical data
   * - The LWT "offline" message will still publish to availability_topic if connection is lost unexpectedly,
   *   but graceful shutdown won't clear sensor values
   * 
   * @returns {Promise<void>} Resolves when disconnected
   */
  disconnect() {
    return new Promise((resolve) => {
      if (!this.client) {
        logger.info('MQTT client not initialized, nothing to disconnect');
        resolve();
        return;
      }
      
      logger.info('Disconnecting from MQTT broker (preserving last metrics)', {
        clientId: this.config.clientId
      });
      
      // MFR-009: Do NOT publish offline status or empty payloads on disconnect
      // Last metrics should persist in Home Assistant even when service is offline
      // LWT is configured with retain=true and payload="offline" for unexpected disconnections
      
      // Set up end callback
      this.client.end(false, {}, () => {
        this.connected = false;
        this.client = null;
        logger.info('MQTT client disconnected gracefully (metrics preserved)');
        resolve();
      });
      
      // Force close after timeout if graceful close doesn't complete
      setTimeout(() => {
        if (this.client) {
          logger.warn('Forcing MQTT client close after timeout');
          this.client.end(true);
          this.connected = false;
          this.client = null;
          resolve();
        }
      }, 5000);
    });
  }
}

module.exports = {
  MQTTPublisher
};