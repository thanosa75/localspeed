/**
 * Scheduler Module
 * Handles periodic execution of iperf3 tests with configurable intervals
 * 
 * @module src/scheduler/scheduler
 * 
 * Implements MFR-005: Test Execution Concurrency
 * - NEVER allow multiple iperf3 tests to run concurrently
 * - The scheduler MUST check if a test is in progress before starting a new one
 */

const cron = require('node-cron');
const logger = require('../logger');
const { runTest } = require('./testrunner');

/**
 * @typedef {Object} SchedulerStatus
 * @property {boolean} running - Whether the scheduler is actively running
 * @property {string|null} lastExecution - ISO timestamp of last execution start
 * @property {string|null} nextExecution - ISO timestamp of next scheduled execution
 * @property {boolean} testInProgress - Whether a test is currently running
 * @property {Object|null} lastResult - Result of the last test execution
 */

/**
 * @typedef {Object} SchedulerOptions
 * @property {number} intervalSeconds - Time between tests in seconds (default: 3600)
 * @property {Object} iperf3Executor - Instance of Iperf3Executor
 * @property {Object} mqttPublisher - Instance of MQTTPublisher
 * @property {boolean} runOnStart - Whether to run a test immediately on start (default: true)
 */

/**
 * Scheduler class
 * Manages periodic iperf3 test execution with concurrency control
 */
class Scheduler {
  /**
   * Create a Scheduler instance
   * @param {SchedulerOptions} options - Scheduler configuration options
   * @throws {Error} If required options are missing
   */
  constructor(options = {}) {
    if (!options.iperf3Executor) {
      throw new Error('iperf3Executor is required');
    }
    if (!options.mqttPublisher) {
      throw new Error('mqttPublisher is required');
    }
    
    this.intervalSeconds = options.intervalSeconds || 3600; // Default: 1 hour
    this.iperf3Executor = options.iperf3Executor;
    this.mqttPublisher = options.mqttPublisher;
    this.runOnStart = options.runOnStart !== false; // Default: true
    
    // Scheduler state
    this.cronJob = null;
    this.isRunning = false;
    this.testInProgress = false; // MFR-005: Execution lock
    this.lastExecutionTime = null;
    this.nextExecutionTime = null;
    this.lastResult = null;
    
    logger.info('Scheduler initialized', {
      intervalSeconds: this.intervalSeconds,
      runOnStart: this.runOnStart
    });
  }
  
  /**
   * Convert interval in seconds to cron expression
   * @param {number} seconds - Interval in seconds
   * @returns {string} Cron expression
   */
  _secondsToCron(seconds) {
    // For intervals less than 60 seconds, use every N seconds
    if (seconds < 60) {
      return `*/${seconds} * * * * *`;
    }
    
    // For intervals in minutes
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) {
      return `*/${minutes} * * * *`;
    }
    
    // For intervals in hours
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
      return `0 */${hours} * * *`;
    }
    
    // For daily or longer intervals
    const days = Math.floor(hours / 24);
    return `0 0 */${days} * *`;
  }
  
  /**
   * Execute a test with concurrency control (MFR-005)
   * @returns {Promise<Object|null>} Test result or null if skipped
   */
  async _executeTest() {
    // MFR-005: Check if a test is already in progress
    if (this.testInProgress) {
      logger.warn('Test already in progress, skipping this execution (MFR-005)');
      return null;
    }
    
    // Set execution lock
    this.testInProgress = true;
    this.lastExecutionTime = new Date().toISOString();
    
    logger.info('Starting scheduled test execution', {
      scheduledTime: this.lastExecutionTime
    });
    
    try {
      // Run the test
      const result = await runTest(
        this.iperf3Executor,
        this.mqttPublisher,
        logger
      );
      
      this.lastResult = result;
      
      logger.info('Scheduled test execution completed', {
        success: result.success,
        durationMs: result.duration
      });
      
      return result;
      
    } catch (error) {
      // This should not happen as runTest handles its own errors
      // But we catch it anyway to ensure the lock is released
      logger.error('Unexpected error in scheduled test execution', {
        error: error.message,
        stack: error.stack
      });
      
      this.lastResult = {
        success: false,
        error: error.message,
        startTime: this.lastExecutionTime,
        endTime: new Date().toISOString(),
        duration: 0
      };
      
      return this.lastResult;
      
    } finally {
      // Always release the lock (MFR-005)
      this.testInProgress = false;
    }
  }
  
  /**
   * Start the scheduler
   * Begins periodic test execution
   * @returns {Promise<void>} Resolves when scheduler is started
   */
  async start() {
    if (this.isRunning) {
      logger.warn('Scheduler is already running');
      return;
    }
    
    logger.info('Starting scheduler');
    
    // Create cron job for periodic execution
    const cronExpression = this._secondsToCron(this.intervalSeconds);
    
    logger.info('Scheduling periodic tests', {
      intervalSeconds: this.intervalSeconds,
      cronExpression
    });
    
    // Validate cron expression
    if (!cron.validate(cronExpression)) {
      throw new Error(`Invalid cron expression: ${cronExpression}`);
    }
    
    // Schedule the job
    this.cronJob = cron.schedule(
      cronExpression,
      async () => {
        await this._executeTest();
      },
      {
        scheduled: true,
        timezone: 'UTC'
      }
    );
    
    this.isRunning = true;
    
    // Calculate next execution time
    this._updateNextExecutionTime();
    
    logger.info('Scheduler started successfully', {
      nextExecution: this.nextExecutionTime
    });
    
    // Run test immediately on start if configured
    if (this.runOnStart) {
      logger.info('Running initial test on startup');
      // Use setImmediate to allow the start() method to return first
      setImmediate(async () => {
        try {
          await this._executeTest();
          this._updateNextExecutionTime();
        } catch (error) {
          logger.error('Initial test execution failed', {
            error: error.message
          });
        }
      });
    }
  }
  
  /**
   * Update the next execution time estimate
   * @private
   */
  _updateNextExecutionTime() {
    if (!this.cronJob) {
      this.nextExecutionTime = null;
      return;
    }
    
    // Calculate next execution based on interval
    const now = new Date();
    const next = new Date(now.getTime() + (this.intervalSeconds * 1000));
    this.nextExecutionTime = next.toISOString();
  }
  
  /**
   * Stop the scheduler gracefully
   * Waits for any in-progress test to complete
   * @returns {Promise<void>} Resolves when scheduler is stopped
   */
  async stop() {
    if (!this.isRunning) {
      logger.info('Scheduler is not running');
      return;
    }
    
    logger.info('Stopping scheduler');
    
    // Stop the cron job
    if (this.cronJob) {
      this.cronJob.stop();
      this.cronJob = null;
    }
    
    // Wait for any in-progress test to complete
    if (this.testInProgress) {
      logger.info('Waiting for in-progress test to complete');
      
      // Poll until test is complete (with timeout)
      const maxWaitMs = 120000; // 2 minutes max wait
      const pollIntervalMs = 1000;
      let waitedMs = 0;
      
      while (this.testInProgress && waitedMs < maxWaitMs) {
        await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
        waitedMs += pollIntervalMs;
      }
      
      if (this.testInProgress) {
        logger.warn('Test still in progress after timeout, forcing stop');
      }
    }
    
    this.isRunning = false;
    this.nextExecutionTime = null;
    
    logger.info('Scheduler stopped successfully');
  }
  
  /**
   * Get the current scheduler status
   * @returns {SchedulerStatus} Current scheduler state
   */
  getStatus() {
    return {
      running: this.isRunning,
      lastExecution: this.lastExecutionTime,
      nextExecution: this.nextExecutionTime,
      testInProgress: this.testInProgress,
      lastResult: this.lastResult ? {
        success: this.lastResult.success,
        error: this.lastResult.error,
        duration: this.lastResult.duration
      } : null
    };
  }
  
  /**
   * Force an immediate test execution
   * Respects MFR-005 concurrency control
   * @returns {Promise<Object|null>} Test result or null if skipped
   */
  async runNow() {
    if (!this.isRunning) {
      logger.warn('Scheduler is not running, cannot force execution');
      return null;
    }
    
    logger.info('Forcing immediate test execution');
    
    const result = await this._executeTest();
    
    // Update next execution time after forced run
    this._updateNextExecutionTime();
    
    return result;
  }
  
  /**
   * Update the test interval
   * Restarts the scheduler with the new interval
   * @param {number} newIntervalSeconds - New interval in seconds
   * @returns {Promise<void>}
   */
  async updateInterval(newIntervalSeconds) {
    if (newIntervalSeconds < 10) {
      throw new Error('Interval must be at least 10 seconds');
    }
    
    logger.info('Updating scheduler interval', {
      oldInterval: this.intervalSeconds,
      newInterval: newIntervalSeconds
    });
    
    this.intervalSeconds = newIntervalSeconds;
    
    // Restart scheduler with new interval if it was running
    if (this.isRunning) {
      await this.stop();
      await this.start();
    }
  }
}

module.exports = {
  Scheduler
};
