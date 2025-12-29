/**
 * Middleware Index
 * 
 * Exports all middleware modules for easy import.
 */

const {
  asyncHandler,
  ApiError,
  notFoundHandler,
  errorHandler,
  requestLogger,
} = require("./error-handler");

module.exports = {
  asyncHandler,
  ApiError,
  notFoundHandler,
  errorHandler,
  requestLogger,
};
