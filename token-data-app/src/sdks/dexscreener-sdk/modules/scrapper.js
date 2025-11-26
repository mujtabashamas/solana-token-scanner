const CONFIG = require("../config");
const axios = require("axios");
const cheerio = require("cheerio");

async function scrapeDexscreener(tokenAddress) {
  try {
    const url = `https://dexscreener.com/solana/${tokenAddress}`;
    const { data: html } = await axios.get(url, {
      headers: {
        "User-Agent": "Mozilla/5.0", // helps avoid blocks
      },
    });

    const $ = cheerio.load(html);

    // Token basic info
    const tokenName = $("h2.chakra-heading span").first().text().trim();
    const tokenSymbol = $("h2.chakra-heading span").first().text().trim();
    const chain = $("a[href*='/solana'] img").attr("alt") || "Solana";
    const dex = $("a[href*='/raydium']").text().trim() || "Raydium";
    const poolType = $(".chakra-badge").text().trim() || "CPMM";

    // Pricing information - fixed selectors for the actual HTML structure
    const priceUSD = $("span[title*='$']").first().text().trim().replace(/\s+/g, '');
    const priceSOL = $("span[title*='SOL']").text().trim().replace(/\s+/g, '');

    // Extract liquidity, FDV, and market cap using more specific selectors
    let liquidity = "";
    let fdv = "";
    let marketCap = "";

    $("span.chakra-text").each((_, el) => {
      const text = $(el).text().trim();
      const parent = $(el).parent();
      const parentText = parent.text().toLowerCase();

      if (parentText.includes("liquidity") && text.startsWith("$")) {
        liquidity = text;
      } else if (parentText.includes("fdv") && text.startsWith("$")) {
        fdv = text;
      } else if (parentText.includes("mkt cap") && text.startsWith("$")) {
        marketCap = text;
      }
    });

    // Pool information
    const pairCreated = $("span:contains('Pair created')").parent().find(".chakra-text").last().text().trim();
    const pooledToken = $("span:contains('Pooled BORK'), span:contains('Pooled " + tokenSymbol + "')").parent().find(".chakra-text").last().text().trim();
    const pooledSOL = $("span:contains('Pooled SOL')").parent().find(".chakra-text").last().text().trim();

    // socials & websites - extract from accordion panels and fallback to main sections
    const socials = [];

    // Try accordion panels first (Community Takeover and Original Profile sections)
    $(".chakra-accordion__panel").each((_, panel) => {
      $(panel).find("button[href], a[href]").each((_, el) => {
        const href = $(el).attr("href");
        if (!href) return;

        // Skip internal URLs
        if (href.startsWith("/") || href.startsWith("#")) return;

        // Filter out unwanted platforms and services
        if (href.includes("dexscreener") ||
          href.includes("adform") ||
          href.includes("tiktok.com") ||
          href.includes("raydium.io") ||
          href.includes("solscan.io")) {
          return;
        }

        if (href.includes("twitter.com") || href.includes("x.com")) {
          // Check for duplicates
          if (!socials.find(s => s.url === href)) {
            socials.push({ platform: "twitter", url: href });
          }
        } else if (href.includes("t.me")) {
          // Check for duplicates
          if (!socials.find(s => s.url === href)) {
            socials.push({ platform: "telegram", url: href });
          }
        } else if (href.startsWith("http")) {
          // Check for duplicates
          if (!socials.find(s => s.url === href)) {
            socials.push({ platform: "website", url: href });
          }
        }
      });
    });

    // Fallback: also check main social sections if accordion is empty
    if (socials.length === 0) {
      $(".custom-vfuwc6, .chakra-stack").find("button[href], a[href]").each((_, el) => {
        const href = $(el).attr("href");
        if (!href) return;

        // Skip internal URLs
        if (href.startsWith("/") || href.startsWith("#")) return;

        // Filter out unwanted platforms and services
        if (href.includes("dexscreener") ||
          href.includes("adform") ||
          href.includes("tiktok.com") ||
          href.includes("raydium.io") ||
          href.includes("solscan.io")) {
          return;
        }

        if (href.includes("twitter.com") || href.includes("x.com")) {
          // Check for duplicates
          if (!socials.find(s => s.url === href)) {
            socials.push({ platform: "twitter", url: href });
          }
        } else if (href.includes("t.me")) {
          // Check for duplicates
          if (!socials.find(s => s.url === href)) {
            socials.push({ platform: "telegram", url: href });
          }
        } else if (href.startsWith("http")) {
          // Check for duplicates
          if (!socials.find(s => s.url === href)) {
            socials.push({ platform: "website", url: href });
          }
        }
      });
    }

    // Token logo - extract first
    let logo = null;
    const logoEl = $("img[src*='tokens'][src*='png']").not("[src*='header']").not("[src*='banner']");
    if (logoEl.length) {
      logo = logoEl.attr("src");
    }

    // banner image (if present) - construct from logo URL or use fallback
    let banner = null;

    if (logo) {
      // Construct banner URL from logo URL by replacing .png with /header.png
      const logoMatch = logo.match(/(.*\/tokens\/solana\/[^\/]+)\.png/);
      if (logoMatch && logoMatch[1]) {
        banner = `${logoMatch[1]}/header.png`;
      }
    }

    // First try img tags for banner
    if (!banner) {
      const bannerEl = $("img[src*='banner'], img[src*='header']");
      if (bannerEl.length) {
        banner = bannerEl.attr("src");
      }
    }

    // Try to extract from CSS background-image
    if (!banner) {
      const cssBannerEl = $(".custom-ci4cdj");
      if (cssBannerEl.length) {
        const style = cssBannerEl.attr("style") || "";
        const match = style.match(/background-image:[^;]*url\(['"]?(.*?)['"]?\)/);
        if (match && match[1]) {
          banner = match[1];
        }
      }
    }

    // Final fallback: construct banner URL from token address
    if (!banner) {
      banner = `https://dd.dexscreener.com/ds-data/tokens/solana/${tokenAddress}/header.png`;
    }

    // description (short bio text)
    let description = null;
    const descEl = $("meta[name='description']").attr("content");
    if (descEl) description = descEl;

    // Community takeover information - simplified as text
    const communityTakeover = $("div:contains('Community Takeover')").length > 0;
    let takeoverInfo = null;
    if (communityTakeover) {
      const takeoverText = $("div:contains('Community Takeover')").parent().text();
      const dateMatch = takeoverText.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d+\s+\d+/);
      const descMatch = $("span:contains('Bonk'), span:contains('Dev left'), span:contains('community')").text();
      takeoverInfo = `${dateMatch ? dateMatch[0] : 'Unknown date'} - ${descMatch || 'Community takeover'}`;
    }



    // Additional metadata
    const tradeUrl = $("a[href*='raydium.io/swap']").attr("href");
    const explorerUrl = $("a[href*='solscan.io']").attr("href");

    // detect community takeover flag (legacy)
    const takeover = communityTakeover;

    // detect if token is "dexpaid" based on UI indicators
    const hasBanner = banner && banner !== "";
    const hasSocials = socials.length > 0;
    const hasCommunityTakeover = takeover;

    // If banner OR socials OR "Community Takeover" badge is present → treat it as "Dex Paid visible on page"
    const isDexPaid = hasBanner || hasSocials || hasCommunityTakeover;

    return {
      message: "success",
      error: false,
      data: {
        // Basic token info
        name: tokenName,
        symbol: tokenSymbol,
        address: tokenAddress,
        chain: chain,
        dex: dex,
        poolType: poolType,

        // Pricing
        priceUSD: priceUSD,
        priceSOL: priceSOL,
        liquidity: liquidity,
        fdv: fdv,
        marketCap: marketCap,

        // Pool details
        pairCreated: pairCreated,
        pooledToken: pooledToken,
        pooledSOL: pooledSOL,

        // Visual assets
        banner: banner,
        logo: logo,

        // Social & community
        socials: socials,
        description: description,
        communityTakeover: communityTakeover,
        takeoverInfo: takeoverInfo,



        // Links
        tradeUrl: tradeUrl,
        explorerUrl: explorerUrl,

        // Legacy fields
        takeover: takeover,

        // Dex Paid Status
        isDexPaid: isDexPaid,
        dexPaidIndicators: {
          hasBanner: hasBanner,
          hasSocials: hasSocials,
          hasCommunityTakeover: hasCommunityTakeover
        },

        source: url,
      },
    };
  } catch (err) {
    return { message: err.message, error: true, data: null };
  }
}

async function scrapeDexscreenerZenRows(tokenAddress) {
  try {
    const url = `https://dexscreener.com/solana/${tokenAddress}`;

    // ZenRows configuration - optimized for speed
    const zenrowsApiKey = CONFIG.ZENROWS_API_KEY;
    const zenrowsResponse = await axios({
      url: 'https://api.zenrows.com/v1/',
      method: 'GET',
      timeout: 10000, // 8 second timeout
      params: {
        'url': url,
        'apikey': zenrowsApiKey,
        'js_render': 'true', // Disable JS rendering for speed
        'premium_proxy': 'true', // This provides stealth capabilities
        'proxy_country': 'us',
      },
    });

    const html = zenrowsResponse.data;

    const $ = cheerio.load(html);

    // Token basic info
    const tokenName = $("h2.chakra-heading span").first().text().trim();
    const tokenSymbol = $("h2.chakra-heading span").first().text().trim();
    const chain = $("a[href*='/solana'] img").attr("alt") || "Solana";
    const dex = $("a[href*='/raydium']").text().trim() || "Raydium";
    const poolType = $(".chakra-badge").text().trim() || "CPMM";

    // Pricing information - fixed selectors for the actual HTML structure
    const priceUSD = $("span[title*='$']").first().text().trim().replace(/\s+/g, '');
    const priceSOL = $("span[title*='SOL']").text().trim().replace(/\s+/g, '');

    // Extract liquidity, FDV, and market cap using more specific selectors
    let liquidity = "";
    let fdv = "";
    let marketCap = "";

    $("span.chakra-text").each((_, el) => {
      const text = $(el).text().trim();
      const parent = $(el).parent();
      const parentText = parent.text().toLowerCase();

      if (parentText.includes("liquidity") && text.startsWith("$")) {
        liquidity = text;
      } else if (parentText.includes("fdv") && text.startsWith("$")) {
        fdv = text;
      } else if (parentText.includes("mkt cap") && text.startsWith("$")) {
        marketCap = text;
      }
    });

    // Pool information
    const pairCreated = $("span:contains('Pair created')").parent().find(".chakra-text").last().text().trim();
    const pooledToken = $("span:contains('Pooled BORK'), span:contains('Pooled " + tokenSymbol + "')").parent().find(".chakra-text").last().text().trim();
    const pooledSOL = $("span:contains('Pooled SOL')").parent().find(".chakra-text").last().text().trim();

    // socials & websites - extract from accordion panels and fallback to main sections
    const socials = [];

    // Try accordion panels first (Community Takeover and Original Profile sections)
    $(".chakra-accordion__panel").each((_, panel) => {
      $(panel).find("button[href], a[href]").each((_, el) => {
        const href = $(el).attr("href");
        if (!href) return;

        // Skip internal URLs
        if (href.startsWith("/") || href.startsWith("#")) return;

        // Filter out unwanted platforms and services
        if (href.includes("dexscreener") ||
          href.includes("adform") ||
          href.includes("tiktok.com") ||
          href.includes("raydium.io") ||
          href.includes("solscan.io")) {
          return;
        }

        if (href.includes("twitter.com") || href.includes("x.com")) {
          // Check for duplicates
          if (!socials.find(s => s.url === href)) {
            socials.push({ platform: "twitter", url: href });
          }
        } else if (href.includes("t.me")) {
          // Check for duplicates
          if (!socials.find(s => s.url === href)) {
            socials.push({ platform: "telegram", url: href });
          }
        } else if (href.startsWith("http")) {
          // Check for duplicates
          if (!socials.find(s => s.url === href)) {
            socials.push({ platform: "website", url: href });
          }
        }
      });
    });

    // Fallback: also check main social sections if accordion is empty
    if (socials.length === 0) {
      $(".custom-vfuwc6, .chakra-stack").find("button[href], a[href]").each((_, el) => {
        const href = $(el).attr("href");
        if (!href) return;

        // Skip internal URLs
        if (href.startsWith("/") || href.startsWith("#")) return;

        // Filter out unwanted platforms and services
        if (href.includes("dexscreener") ||
          href.includes("adform") ||
          href.includes("tiktok.com") ||
          href.includes("raydium.io") ||
          href.includes("solscan.io")) {
          return;
        }

        if (href.includes("twitter.com") || href.includes("x.com")) {
          // Check for duplicates
          if (!socials.find(s => s.url === href)) {
            socials.push({ platform: "twitter", url: href });
          }
        } else if (href.includes("t.me")) {
          // Check for duplicates
          if (!socials.find(s => s.url === href)) {
            socials.push({ platform: "telegram", url: href });
          }
        } else if (href.startsWith("http")) {
          // Check for duplicates
          if (!socials.find(s => s.url === href)) {
            socials.push({ platform: "website", url: href });
          }
        }
      });
    }

    // Token logo - extract first
    let logo = null;
    const logoEl = $("img[src*='tokens'][src*='png']").not("[src*='header']").not("[src*='banner']");
    if (logoEl.length) {
      logo = logoEl.attr("src");
    }

    // banner image (if present) - construct from logo URL or use fallback
    let banner = null;

    if (logo) {
      // Construct banner URL from logo URL by replacing .png with /header.png
      const logoMatch = logo.match(/(.*\/tokens\/solana\/[^\/]+)\.png/);
      if (logoMatch && logoMatch[1]) {
        banner = `${logoMatch[1]}/header.png`;
      }
    }

    // First try img tags for banner
    if (!banner) {
      const bannerEl = $("img[src*='banner'], img[src*='header']");
      if (bannerEl.length) {
        banner = bannerEl.attr("src");
      }
    }

    // Try to extract from CSS background-image
    if (!banner) {
      const cssBannerEl = $(".custom-ci4cdj");
      if (cssBannerEl.length) {
        const style = cssBannerEl.attr("style") || "";
        const match = style.match(/background-image:[^;]*url\(['"]?(.*?)['"]?\)/);
        if (match && match[1]) {
          banner = match[1];
        }
      }
    }

    // Final fallback: construct banner URL from token address
    if (!banner) {
      banner = `https://dd.dexscreener.com/ds-data/tokens/solana/${tokenAddress}/header.png`;
    }

    // description (short bio text)
    let description = null;
    const descEl = $("meta[name='description']").attr("content");
    if (descEl) description = descEl;

    // Community takeover information - simplified as text
    const communityTakeover = $("div:contains('Community Takeover')").length > 0;
    let takeoverInfo = null;
    if (communityTakeover) {
      const takeoverText = $("div:contains('Community Takeover')").parent().text();
      const dateMatch = takeoverText.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d+\s+\d+/);
      const descMatch = $("span:contains('Bonk'), span:contains('Dev left'), span:contains('community')").text();
      takeoverInfo = `${dateMatch ? dateMatch[0] : 'Unknown date'} - ${descMatch || 'Community takeover'}`;
    }



    // Additional metadata
    const tradeUrl = $("a[href*='raydium.io/swap']").attr("href");
    const explorerUrl = $("a[href*='solscan.io']").attr("href");

    // detect community takeover flag (legacy)
    const takeover = communityTakeover;

    // detect if token is "dexpaid" based on UI indicators
    const hasBanner = banner && banner !== "";
    const hasSocials = socials.length > 0;
    const hasCommunityTakeover = takeover;

    // If banner OR socials OR "Community Takeover" badge is present → treat it as "Dex Paid visible on page"
    const isDexPaid = hasBanner || hasSocials || hasCommunityTakeover;

    return {
      message: "success",
      error: false,
      data: {
        // Basic token info
        name: tokenName,
        symbol: tokenSymbol,
        address: tokenAddress,
        chain: chain,
        dex: dex,
        poolType: poolType,

        // Pricing
        priceUSD: priceUSD,
        priceSOL: priceSOL,
        liquidity: liquidity,
        fdv: fdv,
        marketCap: marketCap,

        // Pool details
        pairCreated: pairCreated,
        pooledToken: pooledToken,
        pooledSOL: pooledSOL,

        // Visual assets
        banner: banner,
        logo: logo,

        // Social & community
        socials: socials,
        description: description,
        communityTakeover: communityTakeover,
        takeoverInfo: takeoverInfo,



        // Links
        tradeUrl: tradeUrl,
        explorerUrl: explorerUrl,

        // Legacy fields
        takeover: takeover,

        // Dex Paid Status
        isDexPaid: isDexPaid,
        dexPaidIndicators: {
          hasBanner: hasBanner,
          hasSocials: hasSocials,
          hasCommunityTakeover: hasCommunityTakeover
        },

        source: url,
      },
    };
  } catch (err) {
    console.error(err);
    return { message: err.message, error: true, data: null };
  }
}

module.exports = {
  scrapeDexscreener,
  scrapeDexscreenerZenRows
};