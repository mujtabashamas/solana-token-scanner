/**
 * RPC Connection Utility
 *
 * Creates and manages Solana RPC connections with optional authentication
 */

const { Connection } = require("@solana/web3.js");
const CONFIG = require("./index");

let connection = null;

/**
 * Creates a Solana RPC connection with optional RPCFast authentication
 * @returns {Connection} Solana web3 connection instance
 */
function createRPCConnection() {
  if (connection) {
    return connection;
  }

  const headers = {};

  // Add RPCFast authentication token if available
  if (
    CONFIG.RPCFAST_X_TOKEN &&
    CONFIG.RPCFAST_X_TOKEN !== "YOUR_X_TOKEN_HERE"
  ) {
    headers["X-TOKEN"] = CONFIG.RPCFAST_X_TOKEN;
  }

  connection = new Connection(CONFIG.SOLANA_RPC_URL, {
    commitment: "confirmed",
    httpHeaders: headers,
  });

  return connection;
}

/**
 * Gets the existing connection or creates a new one
 * @returns {Connection} Solana web3 connection instance
 */
function getConnection() {
  if (!connection) {
    return createRPCConnection();
  }
  return connection;
}

/**
 * Resets the connection (useful for reconnecting with new credentials)
 */
function resetConnection() {
  connection = null;
}

module.exports = {
  createRPCConnection,
  getConnection,
  resetConnection,
};
