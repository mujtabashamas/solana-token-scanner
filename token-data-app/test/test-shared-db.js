/**
 * Shared Database Service Test
 * Run: node test/test-shared-db.js
 */

require('dotenv').config();
const SharedDB = require('../src/services/shared-db.service');

async function testSharedDBService() {
  console.log('\n🧪 Testing Shared Database Service\n');

  try {
    const databases = SharedDB.getConfiguredDatabases();

    if (databases.length === 0) {
      console.log('⚠️  No shared databases configured');
      console.log('   Add to .env: POSTGRES_SHARED_DB=wallet_prod,game_prod');
      return;
    }

    console.log(`✅ Found ${databases.length} configured database(s):`);
    databases.forEach(db => console.log(`   • ${db}`));
    console.log('');

    // Test connections
    for (const dbName of databases) {
      console.log(`🔌 Testing: ${dbName}`);
      try {
        const db = await SharedDB.get(dbName);
        const result = await db.query('SELECT NOW() as time');
        console.log(`   ✅ Connected - ${new Date(result[0].time).toISOString()}\n`);
      } catch (error) {
        console.log(`   ❌ Failed: ${error.message}\n`);
      }
    }

    // Test security
    console.log('🚫 Testing invalid database access:');
    try {
      await SharedDB.get('invalid_database');
      console.log('   ❌ Should have rejected!\n');
    } catch (error) {
      console.log('   ✅ Correctly rejected\n');
    }

    console.log('🎉 Tests completed!\n');

  } catch (error) {
    console.error('❌ Test failed:', error.message);
  } finally {
    await SharedDB.closeAll();
    process.exit(0);
  }
}

testSharedDBService();

