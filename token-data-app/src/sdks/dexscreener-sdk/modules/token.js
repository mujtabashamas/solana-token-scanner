const DEXSCREENER_WRAPPER = require('../utils/wrapper');

/**
 * Check if a token is paid by DexScreener
 * @param {string} tokenAddress - The address of the token to check
 * @returns {Promise<Object>} The response from the API
 */
async function checkTokenOrders(tokenAddress) {
  try {
    const result = await DEXSCREENER_WRAPPER.request(`/orders/v1/solana/${tokenAddress}`);
    if (result.error) {
      return { message: result.error, data: null, error: result.error };
    }

    const orders = {
      isDexPaid: false,
      communityTakeover: false,
      tokenAd: false,
      trendingBarAd: false,
    };

    if (Array.isArray(result.data) && result.data.length > 0) {
      orders.isDexPaid =
        result.data.find((o) => o.type === 'tokenProfile')?.status === 'approved' || false;
      orders.communityTakeover =
        result.data.find((o) => o.type === 'communityTakeover')?.status === 'approved' || false;
      orders.tokenAd =
        result.data.find((o) => o.type === 'tokenAd')?.status === 'approved' || false;
      orders.trendingBarAd =
        result.data.find((o) => o.type === 'trendingBarAd')?.status === 'approved' || false;
    }

    return { status: true, message: 'Token orders fetched successfully', data: orders };
  } catch (error) {
    console.error(error);
    return { status: false, message: error.message, data: null };
  }
}

/**
 * Get token profile (banner/header + curated links) from DexScreener
 * Uses: GET /token-profiles/latest/v1 then filters by chainId+tokenAddress
 * @param {string} tokenAddress
 * @param {string} chainId default 'solana'
 */
async function getTokenProfile(tokenAddress, chainId = 'solana') {
  try {
    const result = await DEXSCREENER_WRAPPER.request(`/token-profiles/latest/v1`);
    if (result.error) return { message: result.error, data: null, error: result.error };

    const profile = (Array.isArray(result.data) ? result.data : []).find(
      (p) => p.chainId === chainId && p.tokenAddress === tokenAddress
    );

    if (!profile) {
      return { status: true, message: 'No token profile found', data: null };
    }

    const data = {
      icon: profile.icon || null,
      banner: profile.header || null, // header = banner image
      description: profile.description || null,
      links: Array.isArray(profile.links) ? profile.links : [],
      source: 'profile',
      raw: profile,
    };

    return { status: true, message: 'Token profile fetched', data };
  } catch (error) {
    console.error(error);
    return { status: false, message: error.message, data: null };
  }
}

/**
 * Get socials/websites (no banner) from pair info
 * Uses: GET /token-pairs/v1/{chainId}/{tokenAddress}
 * @param {string} tokenAddress
 * @param {string} chainId default 'solana'
 */
async function getTokenSocialsFromPairs(tokenAddress, chainId = 'solana') {
  try {
    const result = await DEXSCREENER_WRAPPER.request(
      `/token-pairs/v1/${chainId}/${tokenAddress}`
    );
    if (result.error) return { message: result.error, data: null, error: result.error };

    const pair = Array.isArray(result.data) ? result.data[0] : null;
    if (!pair || !pair.info) {
      return { status: true, message: 'No pair info found', data: null };
    }

    const info = pair.info;
    const data = {
      socials: Array.isArray(info.socials) ? info.socials : [],
      websites: Array.isArray(info.websites) ? info.websites : [],
      imageUrl: info.imageUrl || null,
      source: 'pairs',
      raw: info,
    };

    return { status: true, message: 'Pair socials fetched', data };
  } catch (error) {
    console.error(error);
    return { status: false, message: error.message, data: null };
  }
}

/**
 * Unified fetch: try token profile (for banner + curated links),
 * fallback to pair info (for socials/websites).
 * @param {string} tokenAddress
 * @param {string} chainId default 'solana'
 */
async function getDexscreenerSocialsAndBanner(tokenAddress, chainId = 'solana') {
  // 1) Try profile first
  const profileRes = await getTokenProfile(tokenAddress, chainId);
  if (profileRes?.status && profileRes?.data) {
    const { icon, banner, description, links } = profileRes.data;
    // Enrich with pair socials if useful
    const pairsRes = await getTokenSocialsFromPairs(tokenAddress, chainId);
    return {
      status: true,
      message: 'Profile (with optional pair socials) fetched',
      data: {
        icon,
        banner,
        description,
        links,
        socials: pairsRes?.data?.socials || [],
        websites: pairsRes?.data?.websites || [],
        imageUrl: pairsRes?.data?.imageUrl || null,
        source: 'profile',
      },
    };
  }

  // 2) Fallback to pairs
  const pairsRes = await getTokenSocialsFromPairs(tokenAddress, chainId);
  if (pairsRes?.status && pairsRes?.data) {
    return {
      status: true,
      message: 'Pair socials fetched (no profile found)',
      data: {
        icon: null,
        banner: null,
        description: null,
        links: [],
        socials: pairsRes.data.socials,
        websites: pairsRes.data.websites,
        imageUrl: pairsRes.data.imageUrl,
        source: 'pairs',
      },
    };
  }

  // 3) Nothing found
  return {
    status: false,
    message:
      profileRes?.message ||
      pairsRes?.message ||
      'No socials/profile data available for this token',
    data: null,
  };
}

module.exports = {
  checkTokenOrders,
  getTokenProfile,
  getTokenSocialsFromPairs,
  getDexscreenerSocialsAndBanner,
};
