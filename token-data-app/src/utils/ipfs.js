const CONFIG = require('../config');

const getTokenMetadata = async (mintAddress) => {
  const url = `${CONFIG.HELIUS_RPC_SERVER}/rpc`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'my-id',
        method: 'getAsset',
        params: {
          id: mintAddress,
          options: {
            "showUnverifiedCollections": true,
            "showCollectionMetadata": true,
            "showFungible": true,
            "showSystemMetadata": true,
          }
        },
      }),
    });

    const { result } = await response.json();
    // // console.log("Helius Metadata:", result);
    return result;
  } catch (error) {
    console.error("Error fetching from Helius:", error);
    throw error;
  }
};

const IPFS_GATEWAYS = [
  'https://pump.mypinata.cloud/ipfs/',
  'https://cloudflare-ipfs.com/ipfs/',
  'https://gateway.pinata.cloud/ipfs/',
  'https://ipfs.io/ipfs/',
  'https://infura-ipfs.io/ipfs/',
];

const getIpfsMetadata = async (ipfsHash) => {
  const cleanHash = ipfsHash.replace('ipfs://', '').replace(/https:\/\/[^/]+\/ipfs\//, '');

  for (const gateway of IPFS_GATEWAYS) {
    try {
      const url = `${gateway}${cleanHash}`;
      const res = await fetch(url, { timeout: 7000 }); // Add timeout logic if needed
      if (res.ok) return await res.json();
    } catch (err) {
      console.warn(`Failed on ${gateway}:`, err.message);
      continue;
    }
  }
  return null;
};


module.exports = {
  getTokenMetadata,
  getIpfsMetadata
};