/**
 * Centralized logging utility
 * Provides consistent logging format across all services
 */

/**
 * Log levels
 */
const LogLevel = {
  DEBUG: "DEBUG",
  INFO: "INFO",
  WARN: "WARN",
  ERROR: "ERROR",
};

/**
 * Format log message with timestamp and service name
 * @param {string} level - Log level
 * @param {string} service - Service name
 * @param {string} message - Log message
 * @param {Object} data - Additional data to log
 * @returns {string} - Formatted log message
 */
function formatLogMessage(level, service, message, data = null) {
  const timestamp = new Date().toISOString();
  const prefix = `[${timestamp}] [${level}] [${service}]`;

  if (data) {
    return `${prefix} ${message} ${JSON.stringify(data)}`;
  }
  return `${prefix} ${message}`;
}

/**
 * Check if we're in production environment
 */
const isProduction = () => {
  const env = process.env.NODE_ENV || "";
  return env.toLowerCase().includes("prod");
};

/**
 * Create logger for a specific service
 * @param {string} serviceName - Name of the service
 * @returns {Object} - Logger object with debug, info, warn, error methods
 */
function createLogger(serviceName) {
  const isProd = isProduction();

  return {
    debug: (message, data) => {
      if (process.env.LOG_LEVEL === "DEBUG" && !isProd) {
        console.log(
          formatLogMessage(LogLevel.DEBUG, serviceName, message, data)
        );
      }
    },

    info: (message, data) => {
      // Skip info logs in production
      if (!isProd) {
        console.log(
          formatLogMessage(LogLevel.INFO, serviceName, message, data)
        );
      }
    },

    warn: (message, data) => {
      console.warn(formatLogMessage(LogLevel.WARN, serviceName, message, data));
    },

    error: (message, error, data) => {
      const errorData = {
        ...data,
        error: error?.message || error,
        stack: error?.stack,
      };
      console.error(
        formatLogMessage(LogLevel.ERROR, serviceName, message, errorData)
      );
    },
  };
}

module.exports = {
  createLogger,
  LogLevel,
};
