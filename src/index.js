'use strict';

/**
 * LocalSpeed Monitor - Main Entry Point
 * 
 * This is the main entry point for the LocalSpeed application.
 * It creates the Application instance, starts it, and handles graceful shutdown.
 * 
 * @module src/index
 * 
 * Implements:
 * - MFR-006: Environment Variable Validation
 * - MFR-008: Graceful Shutdown
 */

const dotenv = require('dotenv');
const logger = require('./logger');
const { Application, createApplication } = require('./app');
const { ValidationError } = require('./utils');

// Load environment variables first
dotenv.config();

/**
 * Application state
 */
let app = null;
let isShuttingDown = false;

/**
 * Start the application
 * 
 * @returns {Promise<void>}
 */
async function startApplication() {
  logger.info('Starting LocalSpeed Monitor...', {
    version: process.env.npm_package_version || '0.1.0',
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch
  });
  
  // Create and initialize the application
  app = await createApplication();
  
  // Start the application
  await app.start();
  
  logger.info('LocalSpeed Monitor started successfully');
}

/**
 * Graceful shutdown handler
 * MFR-008: Handle SIGTERM and SIGINT signals
 * 
 * @param {string} signal - Signal that triggered shutdown
 * @returns {Promise<void>}
 */
async function gracefulShutdown(signal) {
  if (isShuttingDown) {
    logger.warn('Shutdown already in progress, ignoring additional signal');
    return;
  }
  
  isShuttingDown = true;
  logger.info(`Received ${signal}, initiating graceful shutdown...`);
  
  const shutdownTimeout = setTimeout(() => {
    logger.error('Graceful shutdown timed out, forcing exit');
    process.exit(1);
  }, 30000); // 30 second timeout
  
  try {
    // Stop the application
    if (app) {
      await app.stop();
    }
    
    clearTimeout(shutdownTimeout);
    
    logger.info('Graceful shutdown completed successfully');
    process.exit(0);
    
  } catch (error) {
    logger.error('Error during graceful shutdown', {
      error: error.message,
      stack: error.stack
    });
    
    clearTimeout(shutdownTimeout);
    process.exit(1);
  }
}

/**
 * Setup signal handlers for graceful shutdown
 * MFR-008: Handle SIGTERM and SIGINT signals
 */
function setupSignalHandlers() {
  // Handle SIGTERM (Docker, Kubernetes, PM2)
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  
  // Handle SIGINT (Ctrl+C)
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  
  // Handle uncaught exceptions
  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception', {
      error: error.message,
      stack: error.stack
    });
    gracefulShutdown('uncaughtException');
  });
  
  // Handle unhandled promise rejections
  process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled promise rejection', {
      reason: reason instanceof Error ? reason.message : String(reason),
      stack: reason instanceof Error ? reason.stack : undefined
    });
    gracefulShutdown('unhandledRejection');
  });
  
  logger.debug('Signal handlers configured');
}

/**
 * Main entry point
 */
async function main() {
  try {
    // Setup signal handlers first (MFR-008)
    setupSignalHandlers();
    
    // Start the application
    await startApplication();
    
  } catch (error) {
    // Handle startup errors
    if (error instanceof ValidationError) {
      logger.error('Configuration validation failed', {
        error: error.message,
        context: error.context
      });
    } else {
      logger.error('Failed to start application', {
        error: error.message,
        stack: error.stack
      });
    }
    
    process.exit(1);
  }
}

// Run the application
main();
