/**
 * iperf3 Executor
 * Executes iperf3 tests and returns parsed results
 * 
 * @module src/iperf3/executor
 */

const { exec } = require('child_process');
const { detectIperf3 } = require('./detector');
const { parseIperf3Result } = require('./parser');

/**
 * Simple logger implementation
 * Can be replaced with winston logger from src/utils/logger.js
 */
const logger = {
  info: (message, ...args) => console.log(`[INFO] ${new Date().toISOString()} - ${message}`, ...args),
  debug: (message, ...args) => {
    if (process.env.LOG_LEVEL === 'debug') {
      console.debug(`[DEBUG] ${new Date().toISOString()} - ${message}`, ...args);
    }
  },
  error: (message, ...args) => console.error(`[ERROR] ${new Date().toISOString()} - ${message}`, ...args),
  warn: (message, ...args) => console.warn(`[WARN] ${new Date().toISOString()} - ${message}`, ...args),
};

/**
 * @typedef {Object} Iperf3Config
 * @property {string} host - iperf3 server hostname or IP
 * @property {number} [port=5201] - iperf3 server port
 * @property {number} [duration=10] - Test duration in seconds
 * @property {number} [timeout=30] - Execution timeout in seconds
 * @property {boolean} [udp=false] - Use UDP instead of TCP
 * @property {number} [bandwidth] - Target bandwidth for UDP tests (e.g., '10M')
 * @property {boolean} [reverse=false] - Run in reverse mode (server sends)
 * @property {boolean} [bidirectional=false] - Run bidirectional test
 */

/**
 * @typedef {Object} Iperf3Result
 * @property {boolean} success - Whether the test succeeded
 * @property {Object} metrics - Parsed metrics (if successful)
 * @property {string} error - Error message (if failed)
 * @property {string} timestamp - ISO timestamp of test completion
 * @property {string} command - The command that was executed
 * @property {number} executionTime - Time taken to execute in milliseconds
 */

/**
 * Iperf3Executor class
 * Handles iperf3 binary detection, execution, and result parsing
 */
class Iperf3Executor {
  /**
   * Create an Iperf3Executor instance
   * @param {Iperf3Config} config - Configuration options
   * @throws {Error} If required config (host) is missing
   */
  constructor(config) {
    if (!config || !config.host) {
      throw new Error('Configuration error: "host" is required');
    }
    
    this.config = {
      host: config.host,
      port: config.port || 5201,
      duration: config.duration || 10,
      timeout: config.timeout || 30,
      udp: config.udp || false,
      bandwidth: config.bandwidth || null,
      reverse: config.reverse || false,
      bidirectional: config.bidirectional || false,
    };
    
    /** @type {string|null} Path to iperf3 binary (cached after detection) */
    this.iperf3Path = null;
    
    logger.debug('Iperf3Executor initialized with config:', this.config);
  }
  
  /**
   * Detect and cache the iperf3 binary path
   * @returns {Promise<string>} Path to iperf3 binary
   * @throws {Error} If iperf3 is not found
   */
  async detectBinary() {
    if (this.iperf3Path) {
      return this.iperf3Path;
    }
    
    try {
      this.iperf3Path = detectIperf3();
      logger.info(`iperf3 binary detected at: ${this.iperf3Path}`);
      return this.iperf3Path;
    } catch (error) {
      logger.error('iperf3 binary detection failed:', error.message);
      throw error;
    }
  }
  
  /**
   * Build the iperf3 command arguments
   * @returns {string[]} Array of command arguments
   */
  buildArgs() {
    const args = [
      '-c', this.config.host,      // Client mode, connect to host
      '-p', String(this.config.port), // Server port
      '-t', String(this.config.duration), // Test duration
      '-J',                         // JSON output (MFR-002 compliance)
    ];
    
    // UDP mode
    if (this.config.udp) {
      args.push('-u');
      if (this.config.bandwidth) {
        args.push('-b', String(this.config.bandwidth));
      }
    }
    
    // Reverse mode (server sends data)
    if (this.config.reverse) {
      args.push('-R');
    }
    
    // Bidirectional test
    if (this.config.bidirectional) {
      args.push('--bidir');
    }
    
    return args;
  }
  
  /**
   * Build the full command string for logging
   * @param {string} binaryPath - Path to iperf3 binary
   * @param {string[]} args - Command arguments
   * @returns {string} Full command string
   */
  buildCommandString(binaryPath, args) {
    return `${binaryPath} ${args.join(' ')}`;
  }
  
  /**
   * Execute an iperf3 test
   * @returns {Promise<Iperf3Result>} Test result with metrics or error
   * 
   * @example
   * const executor = new Iperf3Executor({ host: 'iperf.example.com' });
   * const result = await executor.execute();
   * if (result.success) {
   *   console.log(`Speed: ${result.metrics.bandwidthMbps} Mbps`);
   * }
   */
  async execute() {
    const startTime = Date.now();
    const result = {
      success: false,
      metrics: null,
      error: null,
      timestamp: new Date().toISOString(),
      command: null,
      executionTime: 0,
    };
    
    try {
      // Detect binary
      const binaryPath = await this.detectBinary();
      const args = this.buildArgs();
      result.command = this.buildCommandString(binaryPath, args);
      
      logger.info(`Executing iperf3 test: ${result.command}`);
      
      // Execute iperf3
      const stdout = await this.executeCommand(binaryPath, args);
      
      // Parse results
      result.metrics = parseIperf3Result(stdout);
      result.success = true;
      
      logger.info(
        `iperf3 test completed: ${result.metrics.bandwidthMbps.toFixed(2)} Mbps ` +
        `(${result.metrics.testType} test, ${result.metrics.duration}s)`
      );
      
    } catch (error) {
      result.error = error.message;
      logger.error(`iperf3 test failed: ${error.message}`);
      
      // Classify common errors for better error messages
      if (error.message.includes('connection refused') || error.message.includes('unable to connect')) {
        result.error = `Connection refused: Unable to connect to iperf3 server at ${this.config.host}:${this.config.port}`;
      } else if (error.message.includes('timeout') || error.message.includes('ETIMEDOUT')) {
        result.error = `Connection timeout: iperf3 server at ${this.config.host}:${this.config.port} did not respond`;
      } else if (error.message.includes('not found') || error.message.includes('no such file')) {
        result.error = `iperf3 binary not found. Please install iperf3 or set IPERF3_BINARY_PATH`;
      }
    } finally {
      result.executionTime = Date.now() - startTime;
    }
    
    return result;
  }
  
  /**
   * Execute the iperf3 command using child_process.exec
   * @param {string} binaryPath - Path to iperf3 binary
   * @param {string[]} args - Command arguments
   * @returns {Promise<string>} stdout from command
   * @throws {Error} If command fails or times out
   */
  executeCommand(binaryPath, args) {
    return new Promise((resolve, reject) => {
      const command = `${binaryPath} ${args.join(' ')}`;
      const timeoutMs = (this.config.timeout + 5) * 1000; // Add buffer to timeout
      
      logger.debug(`Spawning command with ${timeoutMs}ms timeout: ${command}`);
      
      exec(
        command,
        {
          timeout: timeoutMs,
          maxBuffer: 1024 * 1024 * 10, // 10MB buffer for large JSON outputs
          windowsHide: true,
        },
        (error, stdout, stderr) => {
          if (error) {
            // Include stderr in error if available
            const errorDetails = stderr ? ` ${stderr.trim()}` : '';
            
            // Handle specific error codes
            if (error.killed) {
              reject(new Error(`iperf3 test timed out after ${this.config.timeout} seconds`));
            } else if (error.code === 1) {
              // iperf3 returned error - stdout may contain error JSON
              if (stdout) {
                try {
                  const errorJson = JSON.parse(stdout);
                  if (errorJson.error) {
                    reject(new Error(`iperf3 error: ${errorJson.error}`));
                    return;
                  }
                } catch {
                  // Not JSON, fall through to generic error
                }
              }
              reject(new Error(`iperf3 failed:${errorDetails}`));
            } else {
              reject(new Error(`iperf3 execution failed (code ${error.code}):${errorDetails}`));
            }
            return;
          }
          
          // Log stderr warnings but don't fail
          if (stderr) {
            logger.warn(`iperf3 stderr: ${stderr.trim()}`);
          }
          
          resolve(stdout);
        }
      );
    });
  }
  
  /**
   * Update executor configuration
   * @param {Partial<Iperf3Config>} newConfig - New configuration options
   */
  updateConfig(newConfig) {
    if (newConfig.host) {
      this.config.host = newConfig.host;
    }
    if (newConfig.port !== undefined) {
      this.config.port = newConfig.port;
    }
    if (newConfig.duration !== undefined) {
      this.config.duration = newConfig.duration;
    }
    if (newConfig.timeout !== undefined) {
      this.config.timeout = newConfig.timeout;
    }
    if (newConfig.udp !== undefined) {
      this.config.udp = newConfig.udp;
    }
    if (newConfig.bandwidth !== undefined) {
      this.config.bandwidth = newConfig.bandwidth;
    }
    if (newConfig.reverse !== undefined) {
      this.config.reverse = newConfig.reverse;
    }
    if (newConfig.bidirectional !== undefined) {
      this.config.bidirectional = newConfig.bidirectional;
    }
    
    logger.debug('Iperf3Executor config updated:', this.config);
  }
  
  /**
   * Get current configuration
   * @returns {Iperf3Config} Current configuration
   */
  getConfig() {
    return { ...this.config };
  }
}

module.exports = {
  Iperf3Executor,
  logger,
};
