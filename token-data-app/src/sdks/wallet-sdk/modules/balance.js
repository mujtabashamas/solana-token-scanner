const { LAMPORTS_PER_SOL, PublicKey } = require("@solana/web3.js");
const {
  getAccount,
  getAssociatedTokenAddress,
  getMint,
} = require("@solana/spl-token");
const axios = require("axios");
const { getConnection } = require("../utils/rpc");

// sol balance fetch
async function getSolBalance(walletAddress) {
  try {
    const balance = await getConnection().getBalance(
      new PublicKey(walletAddress)
    );
    return {
      data: balance / LAMPORTS_PER_SOL,
      error: false,
      message: "SOL balance fetched successfully",
    };
  } catch (error) {
    console.error("Error fetching SOL balance: ", error);
    return {
      data: 0,
      error: true,
      message: error?.message || "Error fetching SOL balance",
    };
  }
}

// SPL Token balance fetch
async function getSplBalance(walletAddress, mintAddress) {
  const associatedTokenAccount = await getAssociatedTokenAddress(
    new PublicKey(mintAddress),
    new PublicKey(walletAddress)
  );

  try {
    const accountInfo = await getAccount(
      getConnection(),
      associatedTokenAccount
    );
    const mintInfo = await getMint(getConnection(), new PublicKey(mintAddress));
    const rawAmount = accountInfo.amount.toString();
    const decimals = mintInfo.decimals;
    const tokenAmount = rawAmount / Math.pow(10, decimals);
    return {
      data: tokenAmount,
      error: false,
      message: "SPL token balance fetched successfully",
    };
  } catch (error) {
    console.error("Error fetching SPL balance: ", error);
    return {
      data: 0,
      error: true,
      message: error?.message || "Error fetching SPL balance",
    };
  }
}

async function getSolTokenPrice() {
  const solMint = "So11111111111111111111111111111111111111112";
  try {
    const response = await axios.get(
      `https://lite-api.jup.ag/price/v3?ids=${solMint}`
    );
    if (response.data && response.data[solMint] && typeof response.data[solMint].usdPrice === "number") {
      return {
        data: response.data[solMint].usdPrice,
        error: false,
        message: "SOL/USD price fetched successfully",
      };
    } else {
      return {
        data: 0,
        error: true,
        message: "Error fetching SOL/USD price",
      }
    }
  } catch (error) {
    console.error("Error fetching SOL/USD price: ", error);
    return {
      data: 0,
      error: true,
      message: error?.message || "Error fetching SOL/USD price",
    };
  }
}

async function getTokenUSDPrices(mintAddresses = ["So11111111111111111111111111111111111111112"]) {
  try {
    // Join mint addresses by comma for API query
    const ids = mintAddresses.join(",");
    const response = await axios.get(
      `https://lite-api.jup.ag/price/v3?ids=${ids}`
    );
    if (!response.data) {
      return {
        data: null,
        error: true,
        message: "Error fetching token price",
      };
    }

    // The response is a mapping from mint address to price info
    const prices = {};
    for (const [mint, info] of Object.entries(response.data)) {
      prices[mint] = info?.usdPrice || 0;
    }
    return {
      data: prices,
      error: false,
      message: "Token price(s) fetched successfully",
    };
  } catch (error) {
    console.error("Error fetching token price: ", error);
    return {
      data: null,
      error: true,
      message: error?.message || "Error fetching token price",
    };
  }
}

module.exports = {
  getSolBalance,
  getSplBalance,
  getSolTokenPrice,
  getTokenUSDPrices
};
