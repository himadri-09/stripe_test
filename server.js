require('dotenv').config();
const express = require('express');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const cors = require('cors');

const app = express();

// Webhook needs raw body, so we apply it before other middleware
app.post('/webhook', express.raw({type: 'application/json'}), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.log('⚠️  Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Handle the event
  console.log('\n🔔 Webhook received:', event.type);
  
  switch (event.type) {
    case 'customer.subscription.created':
      const subCreated = event.data.object;
      console.log('🎉 New subscription created:', subCreated.id);
      console.log('   Customer:', subCreated.customer);
      console.log('   Status:', subCreated.status);
      break;

    case 'customer.subscription.updated':
      const subUpdated = event.data.object;
      console.log('🔄 Subscription updated:', subUpdated.id);
      console.log('   Status:', subUpdated.status);
      break;

    case 'customer.subscription.deleted':
      const subDeleted = event.data.object;
      console.log('🗑️  Subscription cancelled:', subDeleted.id);
      break;

    case 'invoice.created':
      const invoiceCreated = event.data.object;
      console.log('📄 Invoice created:', invoiceCreated.id);
      console.log('   Amount:', invoiceCreated.amount_due / 100);
      break;

    case 'invoice.paid':
      const invoicePaid = event.data.object;
      console.log('✅ Invoice paid:', invoicePaid.id);
      console.log('   Amount:', invoicePaid.amount_paid / 100);
      console.log('   Customer:', invoicePaid.customer);
      console.log('   🎊 PAYMENT SUCCESSFUL!');
      break;

    case 'invoice.payment_failed':
      const invoiceFailed = event.data.object;
      console.log('❌ Payment failed:', invoiceFailed.id);
      console.log('   Customer:', invoiceFailed.customer);
      console.log('   Amount:', invoiceFailed.amount_due / 100);
      break;

    case 'payment_intent.succeeded':
      const paymentIntent = event.data.object;
      console.log('💳 Payment succeeded:', paymentIntent.id);
      console.log('   Amount:', paymentIntent.amount / 100);
      break;

    case 'payment_intent.payment_failed':
      const paymentFailed = event.data.object;
      console.log('💔 Payment failed:', paymentFailed.id);
      break;

    default:
      console.log('ℹ️  Unhandled event type:', event.type);
  }

  res.json({received: true});
});

// Apply other middleware after webhook
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Get all prices from Stripe
app.get('/api/prices', async (req, res) => {
  try {
    console.log('📋 Fetching prices from Stripe...');
    const prices = await stripe.prices.list({
      expand: ['data.product'],
      active: true,
      limit: 10
    });
    console.log(`✅ Found ${prices.data.length} active prices`);
    res.json(prices.data);
  } catch (error) {
    console.error('❌ Error fetching prices:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Create checkout session
app.post('/api/create-checkout-session', async (req, res) => {
  try {
    const { priceId, useTestClock } = req.body;
    
    console.log('🛒 Creating checkout session for price:', priceId);

    let sessionParams = {
      payment_method_types: ['card'],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      mode: 'subscription',
      success_url: `http://localhost:3000/success.html?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `http://localhost:3000/cancel.html`,
    };

    // If test clock is enabled, create customer with test clock
    if (useTestClock && process.env.TEST_CLOCK_ID) {
      console.log('⏰ Using test clock:', process.env.TEST_CLOCK_ID);
      const customer = await stripe.customers.create({
        test_clock: process.env.TEST_CLOCK_ID,
      });
      sessionParams.customer = customer.id;
      console.log('👤 Created customer with test clock:', customer.id);
    }

    const session = await stripe.checkout.sessions.create(sessionParams);
    console.log('✅ Checkout session created:', session.id);

    res.json({ sessionId: session.id });
  } catch (error) {
    console.error('❌ Checkout error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Get subscription details
app.get('/api/subscription/:sessionId', async (req, res) => {
  try {
    const session = await stripe.checkout.sessions.retrieve(req.params.sessionId);
    if (session.subscription) {
      const subscription = await stripe.subscriptions.retrieve(session.subscription);
      res.json(subscription);
    } else {
      res.status(404).json({ error: 'No subscription found' });
    }
  } catch (error) {
    console.error('❌ Error fetching subscription:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Get all customers
app.get('/api/customers', async (req, res) => {
  try {
    const customers = await stripe.customers.list({ limit: 100 });
    res.json(customers.data);
  } catch (error) {
    console.error('❌ Error fetching customers:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Get all subscriptions
app.get('/api/subscriptions', async (req, res) => {
  try {
    const subscriptions = await stripe.subscriptions.list({
      limit: 100,
      expand: ['data.customer', 'data.plan.product']
    });
    res.json(subscriptions.data);
  } catch (error) {
    console.error('❌ Error fetching subscriptions:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Get all payments/charges
app.get('/api/payments', async (req, res) => {
  try {
    const charges = await stripe.charges.list({ limit: 100 });
    res.json(charges.data);
  } catch (error) {
    console.error('❌ Error fetching payments:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Get test clock status
app.get('/api/test-clock', async (req, res) => {
  try {
    if (!process.env.TEST_CLOCK_ID) {
      return res.json({ exists: false });
    }
    const testClock = await stripe.testHelpers.testClocks.retrieve(process.env.TEST_CLOCK_ID);
    res.json({ exists: true, testClock });
  } catch (error) {
    res.json({ exists: false, error: error.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log('\n✨ Stripe Subscription Server Started!');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`🌐 Server: http://localhost:${PORT}`);
  console.log(`📊 Dashboard: http://localhost:${PORT}/dashboard.html`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('\n📝 Configuration:');
  console.log('   ✅ Secret Key:', process.env.STRIPE_SECRET_KEY ? 'Set' : '❌ Missing');
  console.log('   ✅ Publishable Key:', process.env.STRIPE_PUBLISHABLE_KEY ? 'Set' : '❌ Missing');
  console.log('   ✅ Webhook Secret:', process.env.STRIPE_WEBHOOK_SECRET ? 'Set' : '⚠️  Not set (webhooks disabled)');
  console.log('   ✅ Test Clock:', process.env.TEST_CLOCK_ID ? `Set (${process.env.TEST_CLOCK_ID})` : '⚠️  Not set');
  console.log('\n🔔 Webhook Status:');
  if (process.env.STRIPE_WEBHOOK_SECRET) {
    console.log('   ✅ Webhooks are active and listening at /webhook');
  } else {
    console.log('   ⚠️  Run: stripe listen --forward-to localhost:3000/webhook');
  }
  console.log('\n');
});