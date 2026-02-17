'use strict';

/**
 * LocalSpeed Monitor - Application Orchestrator
 * 
 * This module provides the Application class that integrates all modules:
 * - iperf3 executor for speed tests
 * - MQTT publisher for Home Assistant integration
 * - Scheduler for periodic test execution
 * 
 * @module src/app
 * 
 * Implements:
 * - MFR-001: iperf3 Binary Detection
 * - MFR-006: Environment Variable Validation
 * - MFR-008: Graceful Shutdown
 */

const logger = require('./logger');
const { validateConfig, ValidationError } = require('./utils');
const { Iperf3Executor, detectIperf3 } = require('./iperf3');
const { MQTTPublisher } = require('./mqtt');
const { Scheduler } = require('./scheduler');

/**
 * @typedef {Object} ApplicationConfig
 * @property {Object} iperf3 - iperf3 configuration
 * @property {string} iperf3.host - iperf3 server hostname
 * @property {number} iperf3.port - iperf3 server port
 * @property {number} iperf3.duration - Test duration in seconds
 * @property {Object} mqtt - MQTT configuration
 * @property {string} mqtt.broker - MQTT broker URL
 * @property {string} mqtt.username - MQTT username (optional)
 * @property {string} mqtt.password - MQTT password (optional)
 * @property {string} mqtt.topicPrefix - Topic prefix for MQTT messages
 * @property {Object} homeAssistant - Home Assistant configuration
 * @property {string} homeAssistant.deviceId - Device identifier
 * @property {string} homeAssistant.deviceName - Device display name
 * @property {number} testInterval - Test interval in seconds
 * @property {string} logLevel - Log level (debug, info, warn, error)
 */

/**
 * @typedef {Object} ApplicationStatus
 * @property {boolean} initialized - Whether the app is initialized
 * @property {boolean} running - Whether the app is running
 * @property {Object|null} schedulerStatus - Current scheduler status
 * @property {string|null} lastError - Last error message (if any)
 */

/**
 * Application class
 * Main orchestrator that integrates all modules and manages the application lifecycle
 * 
 * @example
 * const app = new Application(config);
 * await app.initialize();
 * await app.start();
 * // ... application runs ...
 * await app.stop();
 */
class Application {
  /**
   * Create an Application instance
   * @param {ApplicationConfig} config - Application configuration
   */
  constructor(config) {
    this.config = config;
    
    // Module instances
    this.iperf3Executor = null;
    this.mqttPublisher = null;
    this.scheduler = null;
    
    // Application state
    this.initialized = false;
    this.running = false;
    this.lastError = null;
    this.iperf3Path = null;
    
    logger.debug('Application instance created');
  }
  
  /**
   * Initialize all application modules
   * Validates config, detects iperf3 binary, creates module instances
   * 
   * @returns {Promise<void>}
   * @throws {ValidationError} If configuration is invalid
   * @throws {Error} If iperf3 binary is not found
   */
  async initialize() {
    if (this.initialized) {
      logger.warn('Application already initialized');
      return;
    }
    
    logger.info('Initializing application...');
    
    try {
      // MFR-001: Detect iperf3 binary
      this.iperf3Path = detectIperf3();
      logger.info('iperf3 binary detected', { path: this.iperf3Path });
      
      // Create iperf3 executor instance
      this.iperf3Executor = new Iperf3Executor({
        host: this.config.iperf3.host,
        port: this.config.iperf3.port,
        duration: this.config.iperf3.duration
      });
      logger.info('iperf3 executor created');
      
      // Create MQTT publisher instance
      this.mqttPublisher = new MQTTPublisher({
        broker: this.config.mqtt.broker,
        username: this.config.mqtt.username,
        password: this.config.mqtt.password,
        topicPrefix: this.config.mqtt.topicPrefix,
        device: {
          id: this.config.homeAssistant.deviceId,
          name: this.config.homeAssistant.deviceName
        }
      });
      logger.info('MQTT publisher created');
      
      // Create scheduler instance
      this.scheduler = new Scheduler({
        intervalSeconds: this.config.testInterval,
        iperf3Executor: this.iperf3Executor,
        mqttPublisher: this.mqttPublisher,
        runOnStart: true
      });
      logger.info('Scheduler created');
      
      this.initialized = true;
      logger.info('Application initialized successfully');
      
    } catch (error) {
      this.lastError = error.message;
      logger.error('Application initialization failed', {
        error: error.message,
        stack: error.stack
      });
      throw error;
    }
  }
  
  /**
   * Start the application
   * Connects to MQTT, publishes discovery, starts the scheduler
   * 
   * @returns {Promise<void>}
   * @throws {Error} If application is not initialized or start fails
   */
  async start() {
    if (!this.initialized) {
      throw new Error('Application must be initialized before starting');
    }
    
    if (this.running) {
      logger.warn('Application is already running');
      return;
    }
    
    logger.info('Starting application...');
    
    try {
      // Connect to MQTT broker
      logger.info('Connecting to MQTT broker...', {
        broker: this.config.mqtt.broker
      });
      await this.mqttPublisher.connect();
      logger.info('Connected to MQTT broker');
      
      // Publish Home Assistant discovery messages
      logger.info('Publishing Home Assistant discovery messages...');
      await this.mqttPublisher.publishDiscovery();
      logger.info('Home Assistant discovery messages published');
      
      // Start the scheduler
      logger.info('Starting scheduler...');
      await this.scheduler.start();
      logger.info('Scheduler started');
      
      this.running = true;
      logger.info('Application started successfully', {
        testInterval: this.config.testInterval,
        iperf3Host: this.config.iperf3.host
      });
      
    } catch (error) {
      this.lastError = error.message;
      logger.error('Application start failed', {
        error: error.message,
        stack: error.stack
      });
      throw error;
    }
  }
  
  /**
   * Stop the application gracefully
   * Stops scheduler, disconnects MQTT, cleans up resources
   * MFR-008: Handle graceful shutdown
   * 
   * @returns {Promise<void>}
   */
  async stop() {
    if (!this.running) {
      logger.info('Application is not running');
      return;
    }
    
    logger.info('Stopping application...');
    
    const shutdownTimeout = setTimeout(() => {
      logger.error('Graceful shutdown timed out, forcing stop');
      this.running = false;
    }, 30000); // 30 second timeout
    
    try {
      // Stop the scheduler first (stops new tests)
      if (this.scheduler) {
        logger.info('Stopping scheduler...');
        await this.scheduler.stop();
        logger.info('Scheduler stopped');
      }
      
      // Disconnect MQTT gracefully (MFR-008)
      if (this.mqttPublisher) {
        logger.info('Disconnecting from MQTT broker...');
        await this.mqttPublisher.disconnect();
        logger.info('MQTT disconnected');
      }
      
      clearTimeout(shutdownTimeout);
      
      this.running = false;
      logger.info('Application stopped successfully');
      
    } catch (error) {
      this.lastError = error.message;
      logger.error('Error during application stop', {
        error: error.message,
        stack: error.stack
      });
      clearTimeout(shutdownTimeout);
      this.running = false;
      throw error;
    }
  }
  
  /**
   * Get the current application status
   * @returns {ApplicationStatus} Current status
   */
  getStatus() {
    return {
      initialized: this.initialized,
      running: this.running,
      schedulerStatus: this.scheduler ? this.scheduler.getStatus() : null,
      lastError: this.lastError,
      config: {
        iperf3Host: this.config.iperf3?.host,
        mqttBroker: this.config.mqtt?.broker,
        testInterval: this.config.testInterval
      }
    };
  }
  
  /**
   * Force an immediate test execution
   * Useful for manual testing or on-demand speed checks
   * 
   * @returns {Promise<Object|null>} Test result or null if not running
   */
  async runTestNow() {
    if (!this.running || !this.scheduler) {
      logger.warn('Cannot run test: application not running');
      return null;
    }
    
    logger.info('Forcing immediate test execution');
    return this.scheduler.runNow();
  }
  
  /**
   * Update the test interval
   * Restarts the scheduler with the new interval
   * 
   * @param {number} newIntervalSeconds - New interval in seconds
   * @returns {Promise<void>}
   */
  async updateTestInterval(newIntervalSeconds) {
    if (!this.scheduler) {
      throw new Error('Scheduler not initialized');
    }
    
    logger.info('Updating test interval', {
      oldInterval: this.config.testInterval,
      newInterval: newIntervalSeconds
    });
    
    await this.scheduler.updateInterval(newIntervalSeconds);
    this.config.testInterval = newIntervalSeconds;
    
    logger.info('Test interval updated successfully');
  }
  
  /**
   * Check if the application is healthy
   * @returns {boolean} True if healthy
   */
  isHealthy() {
    return this.initialized && 
           this.running && 
           this.mqttPublisher && 
           this.mqttPublisher.isConnected() &&
           this.scheduler &&
           this.scheduler.getStatus().running;
  }
}

/**
 * Create and initialize an Application instance from environment configuration
 * Convenience function for the most common use case
 * 
 * @returns {Promise<Application>} Initialized application instance
 * @throws {ValidationError} If configuration is invalid
 */
async function createApplication() {
  // Validate configuration from environment
  const config = validateConfig();
  
  // Create application instance
  const app = new Application(config);
  
  // Initialize the application
  await app.initialize();
  
  return app;
}

module.exports = {
  Application,
  createApplication
};
