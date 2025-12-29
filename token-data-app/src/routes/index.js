/**
 * Routes Index
 * 
 * Exports all route modules for easy import in index.js
 */

const healthRoutes = require("./health.routes");
const chartRoutes = require("./chart.routes");
const scannerRoutes = require("./scanner.routes");
const tokenRoutes = require("./token.routes");

module.exports = {
  healthRoutes,
  chartRoutes,
  scannerRoutes,
  tokenRoutes,
};
