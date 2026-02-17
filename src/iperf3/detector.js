/**
 * iperf3 Binary Detector
 * Detects and caches the path to the iperf3 executable
 * 
 * @module src/iperf3/detector
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

/** @type {string|null} Cached path to iperf3 binary */
let cachedPath = null;

/** @type {string[]} Common locations to search for iperf3 binary */
const COMMON_LOCATIONS = [
  '/usr/bin/iperf3',
  '/usr/local/bin/iperf3',
  '/opt/homebrew/bin/iperf3',  // macOS Homebrew Apple Silicon
  '/opt/local/bin/iperf3',      // macOS MacPorts
];

/**
 * Check if a file exists and is executable
 * @param {string} filePath - Path to check
 * @returns {boolean} True if file exists and is executable
 */
function isExecutable(filePath) {
  try {
    // Check if file exists
    if (!fs.existsSync(filePath)) {
      return false;
    }
    
    // Check if file is executable (readable and executable)
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Search for iperf3 in common system locations
 * @returns {string|null} Path to iperf3 or null if not found
 */
function searchCommonLocations() {
  for (const location of COMMON_LOCATIONS) {
    if (isExecutable(location)) {
      return location;
    }
  }
  return null;
}

/**
 * Use 'which' command to find iperf3 in PATH
 * @returns {string|null} Path to iperf3 or null if not found
 */
function findInPath() {
  try {
    const result = execSync('which iperf3', { 
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'pipe']
    }).trim();
    
    if (result && isExecutable(result)) {
      return result;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Detect iperf3 binary on the system
 * 
 * Detection order:
 * 1. Check cached result (if any)
 * 2. Check IPERF3_BINARY_PATH environment variable
 * 3. Search common locations (/usr/bin, /usr/local/bin, /opt/homebrew/bin)
 * 4. Use 'which iperf3' as fallback
 * 
 * @returns {string} Path to iperf3 executable
 * @throws {Error} If iperf3 binary is not found
 * 
 * @example
 * const iperf3Path = detectIperf3();
 * console.log(`iperf3 found at: ${iperf3Path}`);
 */
function detectIperf3() {
  // Return cached result if available (MFR-001 compliance)
  if (cachedPath) {
    return cachedPath;
  }

  // Check environment variable override
  const envPath = process.env.IPERF3_BINARY_PATH;
  if (envPath) {
    if (isExecutable(envPath)) {
      cachedPath = envPath;
      return cachedPath;
    }
    throw new Error(
      `IPERF3_BINARY_PATH is set to '${envPath}' but the file is not executable or does not exist`
    );
  }

  // Search common locations
  const commonPath = searchCommonLocations();
  if (commonPath) {
    cachedPath = commonPath;
    return cachedPath;
  }

  // Use 'which' as fallback
  const whichPath = findInPath();
  if (whichPath) {
    cachedPath = whichPath;
    return cachedPath;
  }

  // Not found - throw error (MFR-001 compliance)
  throw new Error(
    'iperf3 binary not found. Please install iperf3 or set IPERF3_BINARY_PATH environment variable. ' +
    'Common locations checked: ' + COMMON_LOCATIONS.join(', ')
  );
}

/**
 * Clear the cached iperf3 path
 * Useful for testing or when the binary location may have changed
 */
function clearCache() {
  cachedPath = null;
}

/**
 * Get the cached path without triggering detection
 * @returns {string|null} Cached path or null if not detected yet
 */
function getCachedPath() {
  return cachedPath;
}

module.exports = {
  detectIperf3,
  clearCache,
  getCachedPath,
  COMMON_LOCATIONS,
};
