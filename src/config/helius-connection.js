const { Connection } = require("@solana/web3.js");
const CONFIG = require("./index");

let heliusConnection = null;

function createHeliusConnection() {
  if (heliusConnection) return heliusConnection;
  if (!CONFIG.HELIUS_RPC_URL) return null; // no API key provided
  heliusConnection = new Connection(CONFIG.HELIUS_RPC_URL, {
    commitment: "confirmed",
  });
  return heliusConnection;
}

function getHeliusConnection() {
  if (!heliusConnection) return createHeliusConnection();
  return heliusConnection;
}

function resetHeliusConnection() {
  heliusConnection = null;
}

module.exports = {
  createHeliusConnection,
  getHeliusConnection,
  resetHeliusConnection,
};
