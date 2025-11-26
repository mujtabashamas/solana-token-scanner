/**
 * Shared validation utilities
 * Centralized validation logic to avoid duplication
 */

/**
 * Validate Solana address format
 * @param {string} address - Address to validate
 * @returns {boolean} - Whether address is valid
 */
function isValidSolanaAddress(address) {
  if (!address || typeof address !== "string") {
    return false;
  }
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address);
}

/**
 * Validate token address with detailed error message
 * @param {string} tokenAddress - Token address to validate
 * @returns {{valid: boolean, error: string|null}} - Validation result
 */
function validateTokenAddress(tokenAddress) {
  if (!tokenAddress) {
    return { valid: false, error: "Token address is required" };
  }

  if (tokenAddress === "undefined") {
    return { valid: false, error: "Token address cannot be 'undefined'" };
  }

  if (typeof tokenAddress !== "string") {
    return { valid: false, error: "Token address must be a string" };
  }

  if (tokenAddress.length < 32) {
    return { valid: false, error: "Token address is too short (min 32 chars)" };
  }

  if (!isValidSolanaAddress(tokenAddress)) {
    return { valid: false, error: "Invalid Solana address format" };
  }

  return { valid: true, error: null };
}

/**
 * Validate and sanitize numeric value
 * @param {any} value - Value to validate
 * @param {number} defaultValue - Default value if invalid
 * @returns {number} - Validated number
 */
function sanitizeNumber(value, defaultValue = 0) {
  if (value === null || value === undefined) {
    return defaultValue;
  }

  // Handle objects with value property
  if (typeof value === "object" && value.value !== undefined) {
    value = value.value;
  }

  const num = Number(value);
  return isNaN(num) ? defaultValue : num;
}

/**
 * Validate and sanitize integer value
 * @param {any} value - Value to validate
 * @param {number} defaultValue - Default value if invalid
 * @returns {number} - Validated integer
 */
function sanitizeInteger(value, defaultValue = 0) {
  const num = sanitizeNumber(value, defaultValue);
  return Math.floor(num);
}

module.exports = {
  isValidSolanaAddress,
  validateTokenAddress,
  sanitizeNumber,
  sanitizeInteger,
};
