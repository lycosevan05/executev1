/**
 * stripeCreateCheckout — Backend function
 *
 * Creates a Stripe Checkout Session for EvanLog Premium ($14.99/month).
 *
 * DEVELOPER NOTES:
 * ─────────────────────────────────────────────────
 * Set these environment variables in Base44 Dashboard → Settings → Environment Variables:
 *   STRIPE_SECRET_KEY          — sk_live_... or sk_test_...
 *   STRIPE_PREMIUM_PRICE_ID    — price_... (the $14.99/month Price ID from Stripe)
 *
 * The success_url and cancel_url below default to /billing?success=true and /billing.
 * Update APP_BASE_URL in the function body to match your production domain.
 * ─────────────────────────────────────────────────
 */

import Stripe from 'npm:stripe@14.21.0';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') || '', {
  apiVersion: '2024-04-10',
});

// TODO: Update this to your production app URL
const APP_BASE_URL = Deno.env.get('APP_BASE_URL') || 'https://your-app.base44.app';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const priceId = Deno.env.get('STRIPE_PREMIUM_PRICE_ID');
    if (!priceId) {
      return Response.json({
        error: 'Stripe is not configured. Please set STRIPE_PREMIUM_PRICE_ID in environment variables.',
        developer_note: 'Add STRIPE_PREMIUM_PRICE_ID to Base44 Dashboard → Settings → Environment Variables',
      }, { status: 500 });
    }

    if (!Deno.env.get('STRIPE_SECRET_KEY')) {
      return Response.json({
        error: 'Stripe is not configured. Please set STRIPE_SECRET_KEY in environment variables.',
        developer_note: 'Add STRIPE_SECRET_KEY to Base44 Dashboard → Settings → Environment Variables',
      }, { status: 500 });
    }

    // Look up or create Stripe customer
    let customerId;
    const existingSubs = await base44.asServiceRole.entities.UserSubscription.filter(
      { user_id: user.email },
      '-updated_date',
      1
    ).catch(() => []);

    if (existingSubs?.[0]?.stripe_customer_id) {
      customerId = existingSubs[0].stripe_customer_id;
    } else {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.full_name || user.email,
        metadata: { user_id: user.email, app: 'evanlog' },
      });
      customerId = customer.id;
    }

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      payment_method_types: ['card', 'apple_pay', 'google_pay', 'link'],
      success_url: `${APP_BASE_URL}/billing?success=true&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${APP_BASE_URL}/billing?canceled=true`,
      metadata: { user_id: user.email, base44_app_id: Deno.env.get('BASE44_APP_ID') || '' },
      subscription_data: {
        metadata: { user_id: user.email },
      },
      allow_promotion_codes: true,
    });

    return Response.json({ url: session.url, session_id: session.id });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});