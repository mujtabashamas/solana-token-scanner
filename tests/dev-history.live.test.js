const { getDevHistory, getDevStats } = require("../src");
require("dotenv").config();

const assert = (cond, msg) => {
	if (!cond) throw new Error(msg);
};

(async () => {
	if (!process.env.SOL_TRACKER_API_KEY) {
		console.log("[LIVE TEST] Skipping Dev History: SOL_TRACKER_API_KEY not set.");
		process.exit(0);
	}

	const devAddress = '11111111111111111111111111111111'; // example developer address
	if (!devAddress) {
		console.log("[LIVE TEST] Skipping Dev History: TEST_DEV_ADDRESS not set.");
		process.exit(0);
	}

	const currentToken = process.env.TEST_CURRENT_TOKEN || null;
	const limit = parseInt(process.env.TEST_DEV_HISTORY_LIMIT || "25", 10);

	console.log(
		`[LIVE TEST] Fetching dev history for ${devAddress} (limit=${limit})...`
	);

	const result = await getDevHistory(devAddress, currentToken, limit);

	// Validate new return shape
	assert(result && typeof result === "object", "result should be an object");
	assert(Array.isArray(result.tokens), "result.tokens should be an array");
	assert(result.analytics && typeof result.analytics === "object", "result.analytics should be an object");
	assert(result.analyzed_at, "result.analyzed_at should be present");

	if (result.tokens.length === 0) {
		console.log("[LIVE TEST] Skipping assertions: no dev history returned by API.");
		process.exit(0);
	}

	const t = result.tokens[0];
	assert(typeof t.id === "string" && t.id.length > 20, "token.id invalid");
	assert(typeof t.name === "string", "token.name invalid");
	assert(typeof t.symbol === "string", "token.symbol invalid");
	assert(typeof t.age === "string", "token.age invalid");
	assert(typeof t.ageInMs === "number", "token.ageInMs invalid");
	assert(typeof t.migrated === "boolean", "token.migrated invalid");
	assert(typeof t.marketCapUsd === "number", "token.marketCapUsd invalid");
	assert(typeof t.liquidityUsd === "number", "token.liquidityUsd invalid");
	assert(typeof t.volume24hUsd === "number", "token.volume24hUsd invalid");
	assert(t.creation && typeof t.creation === "object", "token.creation missing");
	assert(typeof t.currentPrice === "number" || t.currentPrice === 0, "token.currentPrice should be number");
	assert(typeof t.holders === "number" || t.holders === 0, "token.holders should be number");

	const recomputed = getDevStats(result.tokens);
	console.log("[LIVE TEST] Sample tokens:", result.tokens.slice(0, Math.min(5, result.tokens.length)));
	console.log("[LIVE TEST] Analytics (module):", result.analytics);
	console.log("[LIVE TEST] Analytics (recomputed):", recomputed);

	console.log("Dev History live integration test: PASS");
})().catch((e) => {
	console.error("Dev History live integration test: FAIL");
	console.error(e);
	process.exit(1);
});

