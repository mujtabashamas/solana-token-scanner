/**
 * Error Handling Middleware
 * 
 * Centralized error handling for Express routes.
 * Reduces boilerplate try-catch in every route handler.
 */

const { createLogger } = require("../utils/logger");

const logger = createLogger("ERROR-HANDLER");

/**
 * Async route handler wrapper
 * Automatically catches errors and passes them to Express error handler
 * 
 * @param {Function} fn - Async route handler function
 * @returns {Function} - Wrapped handler
 * 
 * @example
 * router.get('/path', asyncHandler(async (req, res) => {
 *   const data = await someAsyncOperation();
 *   res.json({ status: true, data });
 * }));
 */
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

/**
 * API Error class for consistent error responses
 */
class ApiError extends Error {
  constructor(statusCode, message, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.isApiError = true;
  }

  static badRequest(message, details = null) {
    return new ApiError(400, message, details);
  }

  static notFound(message = "Resource not found", details = null) {
    return new ApiError(404, message, details);
  }

  static internal(message = "Internal server error", details = null) {
    return new ApiError(500, message, details);
  }
}

/**
 * Not found handler middleware
 * Handles 404 for undefined routes
 */
const notFoundHandler = (req, res, next) => {
  res.status(404).json({
    status: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
    error: "NOT_FOUND",
  });
};

/**
 * Global error handler middleware
 * Must be registered last in the middleware chain
 */
const errorHandler = (err, req, res, next) => {
  // Log the error
  logger.error(`[${req.method}] ${req.originalUrl}`, err);

  // Handle known API errors
  if (err.isApiError) {
    return res.status(err.statusCode).json({
      status: false,
      message: err.message,
      error: err.details || err.message,
    });
  }

  // Handle validation errors (e.g., from express-validator)
  if (err.name === "ValidationError") {
    return res.status(400).json({
      status: false,
      message: "Validation error",
      error: err.message,
      details: err.details,
    });
  }

  // Handle JSON parse errors
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      status: false,
      message: "Invalid JSON in request body",
      error: "INVALID_JSON",
    });
  }

  // Default to 500 internal server error
  const statusCode = err.statusCode || 500;
  const message = err.message || "Internal server error";

  res.status(statusCode).json({
    status: false,
    message: statusCode === 500 ? "Internal server error" : message,
    error: process.env.NODE_ENV === "development" ? err.message : "SERVER_ERROR",
  });
};

/**
 * Request logger middleware (optional)
 */
const requestLogger = (req, res, next) => {
  const start = Date.now();
  
  res.on("finish", () => {
    const duration = Date.now() - start;
    const level = res.statusCode >= 400 ? "warn" : "debug";
    
    logger[level](`${req.method} ${req.originalUrl} - ${res.statusCode} (${duration}ms)`);
  });
  
  next();
};

module.exports = {
  asyncHandler,
  ApiError,
  notFoundHandler,
  errorHandler,
  requestLogger,
};
