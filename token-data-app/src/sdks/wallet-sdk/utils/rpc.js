const { Connection } = require("@solana/web3.js");
const CONFIG = require("../config");

let connection = null;

function createRPCFastConnection() {
  const headers = {};
  if (process.env.RPCFAST_X_TOKEN && process.env.RPCFAST_X_TOKEN !== 'YOUR_X_TOKEN_HERE') {
    headers['X-TOKEN'] = process.env.RPCFAST_X_TOKEN;
  }

  const rpcConfig = {
    commitment: "confirmed",
  }

  if (process.env.SOLANA_RPC_PROVIDER === "rpcfast") {
    rpcConfig.httpHeaders = headers;
  }

  return new Connection(process.env.SOLANA_RPC_URL, rpcConfig);
}

if (!connection) {
  connection = createRPCFastConnection();
}

const getConnection = () => connection;

const startConnection = () => {
  connection = createRPCFastConnection();
};

const stopConnection = () => {
  connection = null;
};

module.exports = {
  getConnection,
  startConnection,
  stopConnection,
};