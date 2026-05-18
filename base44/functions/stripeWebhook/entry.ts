/**
 * stripeWebhook — Backend function
 *
 * Handles Stripe webhook events to keep UserSubscription in sync.
 *
 * DEVELOPER NOTES:
 * ─────────────────────────────────────────────────
 * Set these environment variables:
 *   STRIPE_SECRET_KEY       — sk_live_... or sk_test_...
 *   STRIPE_WEBHOOK_SECRET   — whsec_... (from Stripe Dashboard → Webhooks)
 *
 * Register this function's URL as a webhook endpoint in Stripe Dashboard.
 * Subscribe to these events:
 *   - checkout.session.completed
 *   - customer.subscription.created
 *   - customer.subscription.updated
 *   - customer.subscription.deleted
 *   - invoice.payment_succeeded
 *   - invoice.payment_failed
 * ─────────────────────────────────────────────────
 */

import Stripe from 'npm:stripe@14.21.0';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') || '', {
  apiVersion: '2024-04-10',
});

async function upsertSubscription(base44, userId, data) {
  const existing = await base44.asServiceRole.entities.UserSubscription.filter(
    { user_id: userId },
    '-updated_date',
    1
  ).catch(() => []);

  const payload = { ...data, user_id: userId, updated_at: new Date().toISOString() };

  if (existing?.[0]) {
    await base44.asServiceRole.entities.UserSubscription.update(existing[0].id, payload);
  } else {
    await base44.asServiceRole.entities.UserSubscription.create({
      ...payload,
      created_at: new Date().toISOString(),
    });
  }
}

Deno.serve(async (req) => {
  const body = await req.text();
  const sig = req.headers.get('stripe-signature');
  const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET');

  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, sig, webhookSecret);
  } catch (err) {
    return Response.json({ error: `Webhook signature verification failed: ${err.message}` }, { status: 400 });
  }

  const base44 = createClientFromRequest(req);

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        const userId = session.metadata?.user_id;
        if (!userId) break;

        const subscription = await stripe.subscriptions.retrieve(session.subscription);
        await upsertSubscription(base44, userId, {
          plan: 'premium',
          status: subscription.status === 'trialing' ? 'trialing' : 'active',
          stripe_customer_id: session.customer,
          stripe_subscription_id: session.subscription,
          stripe_price_id: subscription.items.data[0]?.price?.id || '',
          current_period_start: new Date(subscription.current_period_start * 1000).toISOString(),
          current_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
          cancel_at_period_end: subscription.cancel_at_period_end,
        });
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const sub = event.data.object;
        const userId = sub.metadata?.user_id;
        if (!userId) break;

        const isPremiumStatus = sub.status === 'active' || sub.status === 'trialing';
        await upsertSubscription(base44, userId, {
          plan: isPremiumStatus ? 'premium' : 'free',
          status: sub.status,
          stripe_customer_id: sub.customer,
          stripe_subscription_id: sub.id,
          stripe_price_id: sub.items.data[0]?.price?.id || '',
          current_period_start: new Date(sub.current_period_start * 1000).toISOString(),
          current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
          cancel_at_period_end: sub.cancel_at_period_end,
        });
        break;
      }

      case 'customer.subscription.deleted': {
        const sub = event.data.object;
        const userId = sub.metadata?.user_id;
        if (!userId) break;

        await upsertSubscription(base44, userId, {
          plan: 'free',
          status: 'canceled',
          stripe_subscription_id: sub.id,
          cancel_at_period_end: false,
        });
        break;
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object;
        const sub = await stripe.subscriptions.retrieve(invoice.subscription).catch(() => null);
        if (!sub) break;
        const userId = sub.metadata?.user_id;
        if (!userId) break;

        await upsertSubscription(base44, userId, {
          plan: 'premium',
          status: 'active',
          current_period_start: new Date(sub.current_period_start * 1000).toISOString(),
          current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
        });
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object;
        const sub = await stripe.subscriptions.retrieve(invoice.subscription).catch(() => null);
        if (!sub) break;
        const userId = sub.metadata?.user_id;
        if (!userId) break;

        await upsertSubscription(base44, userId, {
          status: 'past_due',
        });
        break;
      }
    }
  } catch (err) {
    console.error('[stripeWebhook] Error handling event:', err.message);
  }

  return Response.json({ received: true });
});