const { Keypair } = require("@solana/web3.js");
const bs58 = require("bs58");

// create a new wallet
function createWallet() {
  try {
    const wallet = Keypair.generate();
    const privateKey = bs58.default.encode(wallet.secretKey);
    const address = wallet.publicKey.toBase58();
    return {
      data: { privateKey, address },
      status: true,
      message: "Wallet created successfully",
    };
  } catch (error) {
    console.error("Error creating wallet: ", error);
    return {
      data: null,
      status: false,
      message: error?.message || "Error creating wallet",
    };
  }
}

// import wallet from a privateKey
function importWallet(privateKey) {
  try {
    const wallet = Keypair.fromSecretKey(bs58.default.decode(privateKey));
    return {
      data: wallet,
      status: true,
      message: "Wallet imported successfully",
    };
  } catch (error) {
    console.error("Error importing wallet: ", error);
    return {
      data: null,
      status: false,
      message: error?.message || "Error importing wallet",
    };
  }
}

module.exports = { createWallet, importWallet };
