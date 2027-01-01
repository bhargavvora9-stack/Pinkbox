import { createHash } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase-admin';

export const runtime = 'nodejs';

const hashToken = (value) => createHash('sha256').update(value).digest('hex');

async function getReviewContext(db, token, productId) {
  const cleanToken = String(token || '').trim();
  if (!/^[a-f0-9]{64}$/i.test(cleanToken)) {
    return { error: 'This review link is invalid.', status: 404 };
  }

  const { data: reviewRequest, error: requestError } = await db
    .from('website_order_review_requests')
    .select('id,company_id,order_id,product_id,expires_at,sent_at,used_at')
    .eq('token_hash', hashToken(cleanToken))
    .maybeSingle();

  if (requestError) throw requestError;
  if (!reviewRequest || !reviewRequest.sent_at) {
    return { error: 'This review link is invalid or has not been sent.', status: 404 };
  }
  if (reviewRequest.used_at) {
    return { error: 'A review has already been submitted using this link.', status: 409 };
  }
  if (new Date(reviewRequest.expires_at).getTime() <= Date.now()) {
    return { error: 'This review link has expired.', status: 410 };
  }
  if (productId && reviewRequest.product_id !== productId) {
    return { error: 'This review link is not valid for this product.', status: 404 };
  }

  const { data: order, error: orderError } = await db
    .from('website_orders')
    .select('id,company_id,order_number,customer_id,customer_name,order_status,payment_method,payment_status,is_test')
    .eq('company_id', reviewRequest.company_id)
    .eq('id', reviewRequest.order_id)
    .maybeSingle();

  if (orderError) throw orderError;
  const isCod = String(order?.payment_method || '').toUpperCase() === 'COD';
  const eligiblePayment = isCod || String(order?.payment_status || '').toLowerCase() === 'paid';
  if (!order || order.is_test || order.order_status !== 'delivered' || !eligiblePayment) {
    return {
      error: 'Reviews are available only after a genuine order is delivered and eligible payment is confirmed.',
      status: 409,
    };
  }

  const { data: product, error: productError } = await db
    .from('website_products')
    .select('id,title,slug')
    .eq('company_id', reviewRequest.company_id)
    .eq('id', reviewRequest.product_id)
    .maybeSingle();

  if (productError) throw productError;
  if (!product) return { error: 'The product for this review link could not be found.', status: 404 };

  return { reviewRequest, order, product };
}

export async function GET(request) {
  try {
    const url = new URL(request.url);
    const db = createAdminClient();
    const context = await getReviewContext(
      db,
      url.searchParams.get('token'),
      url.searchParams.get('product_id'),
    );
    if (context.error) {
      return Response.json({ error: context.error }, { status: context.status });
    }

    return Response.json({
      ok: true,
      product: {
        id: context.product.id,
        title: context.product.title,
        slug: context.product.slug,
      },
      expires_at: context.reviewRequest.expires_at,
    });
  } catch (error) {
    console.error('Verified review link lookup failed:', error);
    return Response.json({ error: 'Unable to validate this review link.' }, { status: 500 });
  }
}

export async function POST(request) {
  let claimedRequestId = null;
  let claimTime = null;

  try {
    const body = await request.json().catch(() => null);
    if (!body) return Response.json({ error: 'Invalid request.' }, { status: 400 });

    const rating = Number(body.rating);
    const title = String(body.title || '').trim().slice(0, 160);
    const reviewText = String(body.review_text || '').trim().slice(0, 3000);

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return Response.json({ error: 'Rating must be between 1 and 5.' }, { status: 400 });
    }
    if (reviewText.length < 10) {
      return Response.json({ error: 'Please write at least 10 characters about your experience.' }, { status: 400 });
    }

    const db = createAdminClient();
    const context = await getReviewContext(db, body.token, body.product_id);
    if (context.error) {
      return Response.json({ error: context.error }, { status: context.status });
    }

    claimedRequestId = context.reviewRequest.id;
    claimTime = new Date().toISOString();

    const { data: claimed, error: claimError } = await db
      .from('website_order_review_requests')
      .update({ used_at: claimTime })
      .eq('id', claimedRequestId)
      .is('used_at', null)
      .not('sent_at', 'is', null)
      .gt('expires_at', claimTime)
      .select('id')
      .maybeSingle();

    if (claimError) throw claimError;
    if (!claimed) {
      return Response.json({ error: 'This review link has already been used or has expired.' }, { status: 409 });
    }

    const { error: insertError } = await db.from('website_product_reviews').insert({
      company_id: context.reviewRequest.company_id,
      product_id: context.product.id,
      customer_id: context.order.customer_id || null,
      customer_name: context.order.customer_name || 'Verified customer',
      rating,
      title: title || null,
      review_text: reviewText,
      is_approved: false,
      is_featured: false,
      verified_order_id: context.order.id,
      is_verified_purchase: true,
    });

    if (insertError) {
      await db.from('website_order_review_requests')
        .update({ used_at: null })
        .eq('id', claimedRequestId)
        .eq('used_at', claimTime);

      if (String(insertError.code || '') === '23505') {
        return Response.json({
          error: 'A review has already been submitted for this product and order.',
        }, { status: 409 });
      }
      throw insertError;
    }

    return Response.json({
      ok: true,
      message: 'Thank you. Your verified review has been submitted and will appear after moderation.',
    });
  } catch (error) {
    console.error('Verified product review submission failed:', error);
    if (claimedRequestId && claimTime) {
      try {
        const db = createAdminClient();
        await db.from('website_order_review_requests')
          .update({ used_at: null })
          .eq('id', claimedRequestId)
          .eq('used_at', claimTime);
      } catch {}
    }
    return Response.json({ error: 'Unable to submit this review. Please try again.' }, { status: 500 });
  }
}
