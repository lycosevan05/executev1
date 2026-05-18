/**
 * stripeCreatePortal — Creates a Stripe Customer Portal session.
 * Lets Premium users manage billing, update payment, cancel, etc.
 *
 * DEVELOPER NOTES:
 * Enable the Customer Portal in Stripe Dashboard → Billing → Customer Portal.
 */

import Stripe from 'npm:stripe@14.21.0';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') || '', {
  apiVersion: '2024-04-10',
});

const APP_BASE_URL = Deno.env.get('APP_BASE_URL') || 'https://your-app.base44.app';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const subs = await base44.asServiceRole.entities.UserSubscription.filter(
      { user_id: user.email },
      '-updated_date',
      1
    ).catch(() => []);

    const customerId = subs?.[0]?.stripe_customer_id;
    if (!customerId) {
      return Response.json({ error: 'No Stripe customer found.' }, { status: 400 });
    }

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${APP_BASE_URL}/billing`,
    });

    return Response.json({ url: session.url });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});