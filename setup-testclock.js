require('dotenv').config();
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const fs = require('fs');
const path = require('path');

async function setupTestClock() {
  try {
    console.log('🚀 Setting up Test Clock for Stripe Subscriptions...\n');

    // Create a test clock
    console.log('📅 Creating test clock...');
    const testClock = await stripe.testHelpers.testClocks.create({
      frozen_time: Math.floor(Date.now() / 1000),
      name: 'Subscription Testing Clock',
    });
    console.log('✅ Test clock created successfully!');
    console.log('   ID:', testClock.id);
    console.log('   Name:', testClock.name);
    console.log('   Current time:', new Date(testClock.frozen_time * 1000).toISOString());

    // Update .env file
    console.log('\n📝 Updating .env file...');
    const envPath = path.join(__dirname, '.env');
    let envContent = fs.readFileSync(envPath, 'utf8');
    
    if (envContent.includes('TEST_CLOCK_ID=')) {
      envContent = envContent.replace(/TEST_CLOCK_ID=.*/g, `TEST_CLOCK_ID=${testClock.id}`);
    } else {
      envContent += `\nTEST_CLOCK_ID=${testClock.id}`;
    }
    
    fs.writeFileSync(envPath, envContent);
    console.log('✅ .env file updated with TEST_CLOCK_ID');

    console.log('\n🎉 Setup Complete!');
    console.log('\n📋 Next Steps:');
    console.log('1. Restart your server: node server.js');
    console.log('2. Go to: http://localhost:3000');
    console.log('3. Subscribe to a plan');
    console.log('4. To test monthly billing:');
    console.log('   a) Go to: https://dashboard.stripe.com/test/billing/subscriptions/test-clocks');
    console.log('   b) Click on your test clock:', testClock.id);
    console.log('   c) Click "Advance time" → "1 month"');
    console.log('   d) Watch your terminal for webhook events!');
    console.log('5. Check payments: https://dashboard.stripe.com/test/payments');
    
    console.log('\n✨ All subscriptions created will now use this test clock!\n');

  } catch (error) {
    console.error('\n❌ Error:', error.message);
    process.exit(1);
  }
}

setupTestClock();