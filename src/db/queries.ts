import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  newsletterSubscribers,
  orderItems,
  orders,
  reviews,
} from './schema.ts';

export const ORDER_STAGES = [
  'Confirmed',
  'Packed',
  'In Transit',
  'Delivered',
] as const;

export interface CreateReviewInput {
  userId: number;
  authorName: string;
  authorRole: string;
  finish: string;
  size: string;
  rating: number;
  quote: string;
}

export interface CreateOrderItemInput {
  finish: string;
  size: string;
  unitPrice: number;
  qty: number;
}

export async function subscribeNewsletter(email: string, userId?: number) {
  try {
    const existing = await db
      .select()
      .from(newsletterSubscribers)
      .where(eq(newsletterSubscribers.email, email))
      .limit(1);

    if (existing.length > 0) {
      return { subscriber: existing[0], alreadySubscribed: true };
    }

    const inserted = await db
      .insert(newsletterSubscribers)
      .values({
        email,
        userId: userId ?? null,
      })
      .onConflictDoNothing({ target: newsletterSubscribers.email })
      .returning();

    if (inserted.length === 0) {
      const refetch = await db
        .select()
        .from(newsletterSubscribers)
        .where(eq(newsletterSubscribers.email, email))
        .limit(1);
      return { subscriber: refetch[0], alreadySubscribed: true };
    }

    return { subscriber: inserted[0], alreadySubscribed: false };
  } catch (error) {
    console.error('Newsletter subscription failed:', error);
    throw new Error('Unable to save your subscription right now. Please try again.', {
      cause: error,
    });
  }
}

export async function listReviews() {
  try {
    return await db
      .select()
      .from(reviews)
      .orderBy(desc(reviews.createdAt))
      .limit(50);
  } catch (error) {
    console.error('Failed to query reviews:', error);
    throw new Error('Unable to load customer reviews right now.', {
      cause: error,
    });
  }
}

export async function createReview(input: CreateReviewInput) {
  try {
    const inserted = await db
      .insert(reviews)
      .values({
        userId: input.userId,
        authorName: input.authorName,
        authorRole: input.authorRole,
        finish: input.finish,
        size: input.size,
        rating: input.rating,
        quote: input.quote,
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Failed to insert review:', error);
    throw new Error('Unable to publish your review right now.', {
      cause: error,
    });
  }
}

export async function createOrder(
  userId: number,
  totalPrice: number,
  items: CreateOrderItemInput[]
) {
  try {
    return await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(orders)
        .values({
          userId,
          totalPrice,
          status: 'Confirmed',
        })
        .returning();

      const insertedItems = await tx
        .insert(orderItems)
        .values(
          items.map((item) => ({
            orderId: order.id,
            finish: item.finish,
            size: item.size,
            unitPrice: item.unitPrice,
            qty: item.qty,
          }))
        )
        .returning();

      return { ...order, items: insertedItems };
    });
  } catch (error) {
    console.error('Failed to create order:', error);
    throw new Error('Unable to record your order right now.', {
      cause: error,
    });
  }
}

export async function listUserOrders(userId: number) {
  try {
    return await db.query.orders.findMany({
      where: eq(orders.userId, userId),
      with: { items: true },
      orderBy: [desc(orders.createdAt)],
      limit: 10,
    });
  } catch (error) {
    console.error('Failed to fetch user orders:', error);
    throw new Error('Unable to load your order history right now.', {
      cause: error,
    });
  }
}

export async function getLatestUserOrder(userId: number) {
  try {
    const found = await db.query.orders.findFirst({
      where: eq(orders.userId, userId),
      with: { items: true },
      orderBy: [desc(orders.createdAt), desc(orders.id)],
    });
    return found ?? null;
  } catch (error) {
    console.error('Failed to fetch latest order:', error);
    throw new Error('Unable to load live tracking right now.', {
      cause: error,
    });
  }
}

export async function advanceOrderStatus(userId: number, orderId: number) {
  try {
    const existing = await db.query.orders.findFirst({
      where: and(eq(orders.id, orderId), eq(orders.userId, userId)),
      with: { items: true },
    });

    if (!existing) {
      return null;
    }

    const idx = ORDER_STAGES.indexOf(
      existing.status as (typeof ORDER_STAGES)[number]
    );
    const nextIdx =
      idx === -1
        ? 1
        : Math.min(idx + 1, ORDER_STAGES.length - 1);
    const nextStatus = ORDER_STAGES[nextIdx];

    if (nextStatus === existing.status) {
      return existing;
    }

    await db
      .update(orders)
      .set({ status: nextStatus })
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId)));

    return {
      ...existing,
      status: nextStatus,
    };
  } catch (error) {
    console.error('Failed to advance order status:', error);
    throw new Error('Unable to update order status right now.', {
      cause: error,
    });
  }
}
