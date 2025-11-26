const { PublicKey } = require("@solana/web3.js");
const { getMint, TOKEN_PROGRAM_ID } = require("@solana/spl-token");

const { getConnection } = require("../utils/rpc");

async function getAllSplTokens(walletAddress) {
  try {
    // Get all token accounts owned by the wallet
    const connection = getConnection();
    const tokenAccounts = await connection.getParsedTokenAccountsByOwner(
      new PublicKey(walletAddress),
      {
        programId: TOKEN_PROGRAM_ID,
      }
    );

    // Map token accounts to a more useful format
    const tokens = await Promise.all(
      tokenAccounts.value.map(async (tokenAccount) => {
        const accountData = tokenAccount.account.data.parsed.info;
        const mintInfo = await getMint(connection, new PublicKey(accountData.mint));

        return {
          mint: accountData.mint,
          amount: accountData.tokenAmount.uiAmount,
          decimals: mintInfo.decimals,
        };
      })
    );

    // Filter out tokens with zero balance
    const nonZeroTokens = tokens.filter(token => token.amount > 0);

    return {
      data: nonZeroTokens,
      status: true,
      message: "SPL tokens fetched successfully",
    };
  } catch (error) {
    console.error("Error fetching SPL tokens: ", error);
    return {
      data: [],
      status: false,
      message: error?.message || "Error fetching SPL tokens",
    };
  }
}

module.exports = { getAllSplTokens };
