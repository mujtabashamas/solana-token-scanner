/**
 * Shared formatting utilities for token data
 * Centralized to avoid code duplication
 */

/**
 * Format number with K/M/B/T suffix and subscript notation for small numbers
 * @param {number|string|Object} value - Value to format (can be number, string, or {displayValue, value} object)
 * @returns {string|number} - Formatted value
 */
function formatNumber(value) {
  // Handle null/undefined - return 0
  if (value === null || value === undefined) {
    return 0;
  }

  // Handle objects with {displayValue, value} structure
  if (typeof value === "object" && value !== null) {
    if (value.value !== undefined) {
      value = value.value;
    } else if (value.displayValue !== undefined) {
      value = value.displayValue;
    }
  }

  let num = Number(value);
  if (isNaN(num)) {
    console.warn("[FORMATTERS] Invalid number:", value);
    return 0;
  }

  // Handle zero
  if (num === 0) return 0;

  // Define thresholds for large numbers
  const thresholds = [
    { limit: 1e12, suffix: "T" }, // Trillions
    { limit: 1e9, suffix: "B" }, // Billions
    { limit: 1e6, suffix: "M" }, // Millions
    { limit: 1e3, suffix: "K" }, // Thousands
  ];

  // Format large numbers (>= 1000) with K/M/B/T suffix
  for (let { limit, suffix } of thresholds) {
    if (num >= limit) {
      const formatted = (num / limit).toFixed(1);
      return formatted.endsWith(".0")
        ? `${formatted.slice(0, -2)}${suffix}`
        : `${formatted}${suffix}`;
    }
  }

  // For numbers >= 1, show with appropriate decimal places
  if (num >= 1) {
    return num.toFixed(2).replace(/\.?0+$/, "");
  }

  // For small numbers (< 1), handle decimal formatting with subscript notation
  const str = num.toString();
  if (!str.includes(".")) return str;

  const [intPart, decPart] = str.split(".");

  // Count leading zeros after the decimal point
  let zeros = 0;
  while (decPart[zeros] === "0") zeros++;

  if (zeros === 0) {
    // No leading zeros, show up to 3 decimal places, remove trailing zeros
    const trimmedDec = decPart.slice(0, 3).replace(/0+$/, "");
    return trimmedDec ? `${intPart}.${trimmedDec}` : intPart;
  }

  // Show leading zeros with subscript notation, then up to 3 significant digits
  const significantDigits = decPart.slice(zeros, zeros + 3).replace(/0+$/, "");
  if (!significantDigits) {
    return "0";
  }

  // Format as: "0.0{zeros}{significantDigits}"
  const subscriptMap = {
    0: "₀",
    1: "₁",
    2: "₂",
    3: "₃",
    4: "₄",
    5: "₅",
    6: "₆",
    7: "₇",
    8: "₈",
    9: "₉",
  };
  const subscriptZeros = zeros
    .toString()
    .split("")
    .map((d) => subscriptMap[d])
    .join("");
  return `${intPart}.0${subscriptZeros}${significantDigits}`;
}

/**
 * Format currency value with $ prefix
 * @param {number} value - Value to format
 * @returns {string} - Formatted currency string
 */
function formatCurrency(value) {
  if (!value || value === 0) return "$0";

  const num = parseFloat(value);
  if (isNaN(num)) return "$0";

  const thresholds = [
    { limit: 1e12, suffix: "T" },
    { limit: 1e9, suffix: "B" },
    { limit: 1e6, suffix: "M" },
    { limit: 1e3, suffix: "K" },
  ];

  for (let { limit, suffix } of thresholds) {
    if (num >= limit) {
      const formatted = (num / limit).toFixed(1);
      return formatted.endsWith(".0")
        ? `$${formatted.slice(0, -2)}${suffix}`
        : `$${formatted}${suffix}`;
    }
  }

  if (num >= 1) {
    return `$${num.toFixed(2).replace(/\.?0+$/, "")}`;
  }

  // For small numbers, use subscript notation
  const str = num.toString();
  if (!str.includes(".")) return `$${str}`;

  const [intPart, decPart] = str.split(".");
  let zeros = 0;
  while (decPart[zeros] === "0") zeros++;

  if (zeros === 0) {
    const trimmedDec = decPart.slice(0, 3).replace(/0+$/, "");
    return trimmedDec ? `$${intPart}.${trimmedDec}` : `$${intPart}`;
  }

  const significantDigits = decPart.slice(zeros, zeros + 3).replace(/0+$/, "");
  if (!significantDigits) return "$0";

  const subscriptMap = {
    0: "₀",
    1: "₁",
    2: "₂",
    3: "₃",
    4: "₄",
    5: "₅",
    6: "₆",
    7: "₇",
    8: "₈",
    9: "₉",
  };
  const subscriptZeros = zeros
    .toString()
    .split("")
    .map((d) => subscriptMap[d])
    .join("");

  return `$${intPart}.0${subscriptZeros}${significantDigits}`;
}

/**
 * Format percentage value
 * @param {number} value - Percentage value
 * @returns {string} - Formatted percentage
 */
function formatPercent(value) {
  if (value === null || value === undefined) return "N/A";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

/**
 * Format percentage with 1 decimal place
 * @param {number} value - Percentage value
 * @returns {string} - Formatted percentage
 */
function formatPercent1(value) {
  if (value === null || value === undefined) return "N/A";
  return `${(Math.round(value * 10) / 10).toFixed(1)}%`;
}

module.exports = {
  formatNumber,
  formatCurrency,
  formatPercent,
  formatPercent1,
};
