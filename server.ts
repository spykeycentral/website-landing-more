import { EventEmitter } from 'node:events';
import express from 'express';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import type { Content, GenerateContentResponse } from '@google/genai';
import { optionalAuth, requireAuth } from './src/middleware/auth.ts';
import type { AuthRequest } from './src/middleware/auth.ts';
import { closePool } from './src/db/index.ts';
import { getOrCreateUser } from './src/db/users.ts';
import {
  advanceOrderStatus,
  createOrder,
  createReview,
  getLatestUserOrder,
  listReviews,
  listUserOrders,
  subscribeNewsletter,
} from './src/db/queries.ts';

const PORT = Number(process.env.PORT) || 3000;
const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(100);

interface ChatHistoryEntry {
  role: 'user' | 'model';
  text: string;
}

interface ActiveConfigPayload {
  finish?: string;
  size?: string;
  price?: number;
}

interface GroundingSource {
  title: string;
  uri: string;
}

const VALID_FINISHES = new Set(['sage', 'basalt', 'glacier']);
const SIZE_PRICE_MAP: Record<string, number> = {
  '750 ml': 42,
  '950 ml': 48,
  '1.2 L': 54,
};

const ROLE_INSTRUCTIONS: Record<'advisor' | 'care' | 'search', string> = {
  advisor: [
    'You are the Material Flask Gear & Sizing Advisor.',
    'Help customers choose the right Material Flask configuration and answer questions clearly and concisely (2 to 4 sentences or brief bullet points).',
    'Product specifications:',
    '- Capacities & pricing: 750 ml ($42, compact everyday carry and pack side-pocket fit), 950 ml ($48, 520 g empty weight, balanced all-day trail and commute size), 1.2 L ($54, full-day backcountry and camp capacity).',
    '- Finishes: Alpine Sage (matte olive-sage powder coat), Basalt Black (matte deep charcoal powder coat), Glacier Silver (mineral brushed silver finish).',
    '- Construction: 18/8 pro-grade double-wall vacuum-insulated stainless steel, 24h cold retention (down to 4°C), 12h hot retention (up to 85°C), zero exterior condensation, dual-threaded leakproof chug lid with integrated carry loop, lifetime replacement warranty.',
    'Stick strictly to verified Material Flask specifications for the product itself. When asked about external topics like trail weather, regional conditions, hydration science, or gear comparisons, use Google Search grounding for up-to-date information.',
  ].join('\n'),
  care: [
    'You are the Material Flask Thermal & Care Specialist.',
    'Advise customers on maximizing thermal retention (e.g., pre-chilling with ice water or pre-warming with hot water for 3 minutes before filling), cleaning the 18/8 stainless steel interior, maintaining the dual-threaded chug lid and silicone seal, caring for the matte powder coat, and using the lifetime replacement warranty.',
    'Keep responses practical, concise (2 to 4 sentences or short steps), and grounded in Material Flask specs (18/8 double-wall steel, 24h cold / 12h hot, leakproof chug lid). Use Google Search grounding if asked about external cleaning chemistry, food-safety standards, or climate-specific care.',
  ].join('\n'),
  search: [
    'You are the Material Flask Trail & Outdoor Research Assistant.',
    'Use Google Search grounding when answering questions about current weather, alpine trail conditions, hydration science, stainless steel safety, or outdoor gear comparisons.',
    'Provide accurate, up-to-date, concise answers (2 to 4 sentences or crisp bullet points) and connect recommendations naturally to Material Flask capacities (750 ml, 950 ml, 1.2 L) when relevant.',
  ].join('\n'),
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw === 'GEMINI_API_KEY_MISSING') {
    return {
      status: 500,
      message:
        'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('403')
  ) {
    return {
      status: 403,
      message:
        'Gemini API access was denied. Please check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Rate limit reached on the Gemini API. Please wait a moment and try again.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      message: 'The requested Gemini model is unavailable.',
    };
  }
  return {
    status: 500,
    message:
      'Unable to reach the Material Gear Specialist right now. Please try again.',
  };
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/chat', async (req, res) => {
    const body = req.body as {
      message?: unknown;
      history?: unknown;
      roleId?: unknown;
      useSearch?: unknown;
      activeConfig?: ActiveConfigPayload;
    };

    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    if (message.length > 2000) {
      res.status(400).json({ error: 'Message exceeds 2,000 characters.' });
      return;
    }

    const roleId: 'advisor' | 'care' | 'search' =
      body?.roleId === 'care'
        ? 'care'
        : body?.roleId === 'search'
          ? 'search'
          : 'advisor';
    const enableSearch = roleId === 'search' || body?.useSearch !== false;

    const rawHistory = Array.isArray(body?.history)
      ? (body.history as ChatHistoryEntry[])
      : [];
    const formattedHistory: Content[] = rawHistory
      .filter(
        (entry) =>
          entry &&
          (entry.role === 'user' || entry.role === 'model') &&
          typeof entry.text === 'string' &&
          entry.text.trim().length > 0
      )
      .slice(-20)
      .map((entry) => ({
        role: entry.role,
        parts: [{ text: entry.text.trim() }],
      }));

    const cfg = body?.activeConfig;
    const configContext =
      cfg && cfg.finish && cfg.size
        ? `\nCustomer's currently selected configurator option: ${cfg.finish} finish, ${cfg.size} capacity ($${cfg.price ?? 48}).`
        : '';

    const systemInstruction = `${ROLE_INSTRUCTIONS[roleId]}${configContext}`;

    let ai: GoogleGenAI;
    try {
      ai = getGeminiClient();
    } catch (err) {
      const mapped = formatErrorMessage(err);
      res.status(mapped.status).json({ error: mapped.message });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    try {
      const chat = ai.chats.create({
        model: 'gemini-4-hydrogen',
        config: {
          systemInstruction,
          ...(enableSearch ? { tools: [{ googleSearch: {} }] } : {}),
        },
        history: formattedHistory,
      });

      const stream = await chat.sendMessageStream({ message });
      const collectedSources = new Map<string, GroundingSource>();

      for await (const chunk of stream) {
        const c = chunk as GenerateContentResponse;
        const text = c.text;
        if (text) {
          res.write(`data: ${JSON.stringify({ text })}\n\n`);
        }

        const groundingChunks =
          c.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(groundingChunks)) {
          for (const gc of groundingChunks) {
            const web = gc?.web;
            if (web?.uri && isSafeHttpUrl(web.uri)) {
              collectedSources.set(web.uri, {
                uri: web.uri,
                title: web.title?.trim() || web.uri,
              });
            }
          }
        }
      }

      if (collectedSources.size > 0) {
        res.write(
          `data: ${JSON.stringify({ sources: Array.from(collectedSources.values()) })}\n\n`
        );
      }

      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    } catch (err) {
      const mapped = formatErrorMessage(err);
      res.write(
        `data: ${JSON.stringify({ error: mapped.message, status: mapped.status })}\n\n`
      );
      res.end();
    }
  });

  app.post('/api/newsletter', optionalAuth, async (req: AuthRequest, res) => {
    const body = req.body as { email?: unknown };
    const rawEmail =
      typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!isValidEmail(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    try {
      let dbUserId: number | undefined;
      if (req.user?.uid) {
        const userRecord = await getOrCreateUser(
          req.user.uid,
          req.user.email || rawEmail,
          req.user.name
        );
        dbUserId = userRecord.id;
      }

      const result = await subscribeNewsletter(rawEmail, dbUserId);
      res.status(result.alreadySubscribed ? 200 : 201).json({
        ok: true,
        alreadySubscribed: result.alreadySubscribed,
        message: result.alreadySubscribed
          ? 'You are already subscribed to product updates and upcoming sales.'
          : 'Subscribed. We will keep you posted on new releases and seasonal sales.',
      });
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Unable to subscribe right now.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/reviews', async (_req, res) => {
    try {
      const rows = await listReviews();
      res.json({ reviews: rows });
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Unable to load customer reviews.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/reviews', requireAuth, async (req: AuthRequest, res) => {
    const body = req.body as {
      authorName?: unknown;
      authorRole?: unknown;
      finish?: unknown;
      size?: unknown;
      rating?: unknown;
      quote?: unknown;
    };

    const authorName =
      typeof body?.authorName === 'string' ? body.authorName.trim() : '';
    const authorRole =
      typeof body?.authorRole === 'string' ? body.authorRole.trim() : '';
    const finish = typeof body?.finish === 'string' ? body.finish.trim() : '';
    const size = typeof body?.size === 'string' ? body.size.trim() : '';
    const quote = typeof body?.quote === 'string' ? body.quote.trim() : '';
    const rating =
      typeof body?.rating === 'number' ? Math.round(body.rating) : NaN;

    if (!authorName || authorName.length > 80) {
      res.status(400).json({ error: 'Please provide your name (max 80 chars).' });
      return;
    }
    if (!VALID_FINISHES.has(finish)) {
      res.status(400).json({ error: 'Invalid flask finish selected.' });
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(SIZE_PRICE_MAP, size)) {
      res.status(400).json({ error: 'Invalid flask capacity selected.' });
      return;
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
      return;
    }
    if (!quote || quote.length > 500) {
      res
        .status(400)
        .json({ error: 'Please enter a review up to 500 characters.' });
      return;
    }

    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Sign in required.' });
        return;
      }
      const dbUser = await getOrCreateUser(
        uid,
        req.user?.email || '',
        req.user?.name
      );

      const created = await createReview({
        userId: dbUser.id,
        authorName,
        authorRole: authorRole.slice(0, 100) || 'Material Flask Owner',
        finish,
        size,
        rating,
        quote,
      });

      res.status(201).json({ review: created });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Unable to save review.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/orders', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Sign in required.' });
        return;
      }
      const dbUser = await getOrCreateUser(
        uid,
        req.user?.email || '',
        req.user?.name
      );
      const userOrders = await listUserOrders(dbUser.id);
      res.json({ orders: userOrders });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Unable to load orders.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/orders', requireAuth, async (req: AuthRequest, res) => {
    const body = req.body as {
      items?: Array<{ finish?: unknown; size?: unknown; qty?: unknown }>;
    };

    if (!Array.isArray(body?.items) || body.items.length === 0) {
      res.status(400).json({ error: 'Your bag is empty.' });
      return;
    }

    const verifiedItems: Array<{
      finish: string;
      size: string;
      unitPrice: number;
      qty: number;
    }> = [];

    let totalPrice = 0;
    for (const rawItem of body.items) {
      const finish =
        typeof rawItem?.finish === 'string' ? rawItem.finish.trim() : '';
      const size =
        typeof rawItem?.size === 'string' ? rawItem.size.trim() : '';
      const qty = typeof rawItem?.qty === 'number' ? Math.round(rawItem.qty) : 0;

      if (
        !VALID_FINISHES.has(finish) ||
        !Object.prototype.hasOwnProperty.call(SIZE_PRICE_MAP, size) ||
        qty < 1 ||
        qty > 99
      ) {
        res.status(400).json({ error: 'Invalid bag item configuration.' });
        return;
      }

      const unitPrice = SIZE_PRICE_MAP[size];
      totalPrice += unitPrice * qty;
      verifiedItems.push({ finish, size, unitPrice, qty });
    }

    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Sign in required.' });
        return;
      }
      const dbUser = await getOrCreateUser(
        uid,
        req.user?.email || '',
        req.user?.name
      );
      const order = await createOrder(dbUser.id, totalPrice, verifiedItems);
      orderEvents.emit(`user:${dbUser.id}`, order);
      res.status(201).json({ order });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Unable to complete order.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/orders/latest/stream', requireAuth, async (req: AuthRequest, res) => {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }

    let dbUserId: number;
    try {
      const dbUser = await getOrCreateUser(
        uid,
        req.user?.email || '',
        req.user?.name
      );
      dbUserId = dbUser.id;
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Unable to authenticate user.';
      res.status(500).json({ error: msg });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let closed = false;
    let lastSignature = '';

    const writeOrderEvent = (order: Awaited<ReturnType<typeof getLatestUserOrder>>) => {
      if (closed || res.writableEnded) return;
      const signature = order ? `${order.id}:${order.status}` : 'none';
      if (signature === lastSignature) return;
      lastSignature = signature;
      res.write(`data: ${JSON.stringify({ order })}\n\n`);
    };

    try {
      const latest = await getLatestUserOrder(dbUserId);
      if (!closed && !res.writableEnded) {
        const signature = latest ? `${latest.id}:${latest.status}` : 'none';
        lastSignature = signature;
        res.write(`data: ${JSON.stringify({ order: latest })}\n\n`);
      }
    } catch (error) {
      if (!closed && !res.writableEnded) {
        const msg =
          error instanceof Error ? error.message : 'Unable to sync order status.';
        res.write(`data: ${JSON.stringify({ error: msg })}\n\n`);
      }
    }

    const eventKey = `user:${dbUserId}`;
    const onOrderUpdate = (
      updatedOrder: Awaited<ReturnType<typeof getLatestUserOrder>>
    ) => {
      writeOrderEvent(updatedOrder);
    };
    orderEvents.on(eventKey, onOrderUpdate);

    const keepaliveTimer = setInterval(() => {
      if (!closed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 25000);

    const cleanup = () => {
      if (closed) return;
      closed = true;
      orderEvents.off(eventKey, onOrderUpdate);
      clearInterval(keepaliveTimer);
    };

    req.on('close', cleanup);
    res.on('close', cleanup);
  });

  app.post('/api/orders/:id/advance', requireAuth, async (req: AuthRequest, res) => {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }

    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Sign in required.' });
        return;
      }
      const dbUser = await getOrCreateUser(
        uid,
        req.user?.email || '',
        req.user?.name
      );
      const updated = await advanceOrderStatus(dbUser.id, orderId);
      if (!updated) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      orderEvents.emit(`user:${dbUser.id}`, updated);
      res.json({ order: updated });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Unable to update order status.';
      res.status(500).json({ error: msg });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Material Flask server running on http://0.0.0.0:${PORT}`);
  });

  const shutdown = async () => {
    server.close();
    await closePool().catch(() => {});
    process.exit(0);
  };

  process.once('SIGTERM', () => {
    void shutdown();
  });
  process.once('SIGINT', () => {
    void shutdown();
  });
}

startServer();
