import { relations } from 'drizzle-orm';
import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const newsletterSubscribers = pgTable('newsletter_subscribers', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  userId: integer('user_id').references(() => users.id),
  subscribedAt: timestamp('subscribed_at').defaultNow().notNull(),
});

export const reviews = pgTable('reviews', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  authorName: text('author_name').notNull(),
  authorRole: text('author_role').notNull(),
  finish: text('finish').notNull(),
  size: text('size').notNull(),
  rating: integer('rating').notNull(),
  quote: text('quote').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  totalPrice: integer('total_price').notNull(),
  status: text('status').notNull().default('Confirmed'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  finish: text('finish').notNull(),
  size: text('size').notNull(),
  unitPrice: integer('unit_price').notNull(),
  qty: integer('qty').notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  reviews: many(reviews),
  orders: many(orders),
  subscriptions: many(newsletterSubscribers),
}));

export const newsletterSubscribersRelations = relations(
  newsletterSubscribers,
  ({ one }) => ({
    user: one(users, {
      fields: [newsletterSubscribers.userId],
      references: [users.id],
    }),
  })
);

export const reviewsRelations = relations(reviews, ({ one }) => ({
  author: one(users, {
    fields: [reviews.userId],
    references: [users.id],
  }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
}));
