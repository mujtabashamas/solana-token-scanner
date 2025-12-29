/**
 * WebSocket Module Index
 * 
 * Exports all WebSocket submodules for easy import.
 * 
 * The original websocket.service.js (2600+ lines) has been split into:
 * - ws-utils.js: Utility functions
 * - ws-client-manager.js: Client connection and subscription management
 * - ws-broadcaster.js: Broadcasting functions for different update types
 * 
 * The main websocket.service.js still exists and handles:
 * - WebSocket server initialization
 * - Message handlers
 * - Event listeners
 * - Token data fetching
 * 
 * These modules can be imported independently for specific functionality.
 */

const wsUtils = require("./ws-utils");
const clientManager = require("./ws-client-manager");
const broadcaster = require("./ws-broadcaster");

module.exports = {
  // Utilities
  ...wsUtils,
  
  // Client Manager
  clientManager,
  
  // Broadcaster
  broadcaster,
};
