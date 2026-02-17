/**
 * Scheduler Module
 * Exports periodic test execution functionality
 * 
 * @module src/scheduler
 * 
 * This module provides:
 * - Scheduler class for periodic iperf3 test execution
 * - Test runner for executing tests and publishing results
 * 
 * Implements MFR-005: Test Execution Concurrency
 * - Prevents concurrent test execution using internal lock mechanism
 */

const { Scheduler } = require('./scheduler');
const { runTest } = require('./testrunner');

module.exports = {
  Scheduler,
  runTest
};