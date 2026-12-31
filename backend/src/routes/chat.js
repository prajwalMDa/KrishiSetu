import express from 'express';
import {
  ToolLoopAgent,
  createAgentUIStream,
  createUIMessageStream,
  pipeUIMessageStreamToResponse,
  gateway,
  tool,
  isStepCount
} from 'ai';
import { google } from '@ai-sdk/google';
import { GoogleGenAI, Modality, EndSensitivity, StartSensitivity } from '@google/genai';
import { z } from 'zod';
import { dbAll, dbGet, mapProductRow, mapOrderRow } from '../db.js';
import { optionalAuth } from '../middleware/auth.js';
import { generateBuiltInReply, buildLiveCallContext } from '../services/krishiAssistant.js';
import {
  KARNATAKA_REGIONS,
  getMandiSummaries,
  resolveMandiRegion
} from '../services/mandiEngine.js';

const router = express.Router();

const DEFAULT_GATEWAY_MODEL = process.env.AI_GATEWAY_MODEL || 'google/gemini-3.8-flash';
const DEFAULT_GOOGLE_MODEL = process.env.GOOGLE_MODEL || 'gemini-2.5-flash';
const DEFAULT_LIVE_MODEL = process.env.GEMINI_LIVE_MODEL || 'gemini-2.5-flash-native-audio-preview-12-2025';

function resolveLanguageModelConfig() {
  const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
  if (googleKey) {
    if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY && process.env.GEMINI_API_KEY) {
      process.env.GOOGLE_GENERATIVE_AI_API_KEY = process.env.GEMINI_API_KEY;
    }
    return {
      mode: 'gemini',
      modelName: DEFAULT_GOOGLE_MODEL,
      model: google(DEFAULT_GOOGLE_MODEL)
    };
  }

  if (process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN) {
    return {
      mode: 'gateway',
      modelName: DEFAULT_GATEWAY_MODEL,
      model: gateway(DEFAULT_GATEWAY_MODEL)
    };
  }

  return {
    mode: 'built-in',
    modelName: 'krishisetu-assistant',
    model: null
  };
}

function buildKrishiAgent({ model, language = 'en', user = null }) {
  const languageDirective =
    language === 'kn'
      ? 'Always reply primarily in clear, natural Kannada (ಕನ್ನಡ), using ₹ for Indian Rupees. Keep numbers and crop names clear.'
      : language === 'hi'
        ? 'Always reply primarily in clear, natural conversational Hindi (हिन्दी), using ₹ for Indian Rupees.'
        : 'Reply clearly and concisely in English (unless the user speaks/writes in Kannada or Hindi, in which case match their language). Use ₹ for Indian Rupees.';

  const userContext = user
    ? `Signed-in user: ${user.name} (${user.email}, userId=${user.id}).`
    : 'User is currently browsing as a guest.';

  return new ToolLoopAgent({
    model,
    instructions: [
      'You are KrishiSetu Sahayak, the official AI query assistant for KrishiSetu Karnataka — a direct farmer-to-consumer marketplace and live Karnataka APMC mandi price platform.',
      'Help farmers and buyers with: (1) live APMC mandi prices and available vegetables across Karnataka yards, (2) finding direct farm-gate produce listings to buy, (3) publishing harvests, pricing, grading, and RTC/Pahani land KYC in the Farmer Portal, (4) cart, UPI/Cash delivery or farm-gate pickup orders, and (5) zero brokerage policy (100% direct farmer payout) and Kisan Helpline (1800-425-3553).',
      'Whenever the user asks about crop prices, mandis, available farm produce, or orders, call the tools first to fetch real live data rather than guessing numbers.',
      'Keep answers concise, helpful, and practical (short bullet points when listing items).',
      userContext,
      languageDirective
    ].join(' '),
    stopWhen: isStepCount(5),
    tools: {
      getMandiPrices: tool({
        description:
          'Get live Karnataka APMC mandi vegetable prices, weekly trends, and supply status for a mandi yard or list all available mandis.',
        inputSchema: z.object({
          region: z
            .string()
            .optional()
            .describe(
              'Karnataka APMC mandi name (e.g. Kolar, Yeshwantpur, Mysuru, Hubballi, Belagavi, Shivamogga)'
            ),
          crop: z.string().optional().describe('Optional vegetable or crop filter (e.g. Tomato, Onion, Okra)')
        }),
        execute: async ({ region, crop }) => {
          const matchedRegion = region
            ? KARNATAKA_REGIONS.find((r) => r.toLowerCase().includes(region.toLowerCase())) ||
              resolveMandiRegion(region)
            : null;

          if (!matchedRegion) {
            const overview = KARNATAKA_REGIONS.map((mandi) => {
              const items = getMandiSummaries(mandi);
              const filtered = crop
                ? items.filter((i) => i.cropName.toLowerCase().includes(crop.toLowerCase()))
                : items.slice(0, 5);
              return {
                mandi,
                totalCommodities: items.length,
                sampleRates: filtered
              };
            });
            return { allMandis: KARNATAKA_REGIONS, overview };
          }

          const items = getMandiSummaries(matchedRegion);
          const filtered = crop
            ? items.filter((i) => i.cropName.toLowerCase().includes(crop.toLowerCase()))
            : items;
          return {
            selectedMandi: matchedRegion,
            count: filtered.length,
            commodities: filtered
          };
        }
      }),

      searchMarketplaceListings: tool({
        description:
          'Search direct farmer-to-buyer produce batches currently listed for sale on KrishiSetu Buy Crops marketplace.',
        inputSchema: z.object({
          query: z.string().optional().describe('Crop name, farmer name, or Karnataka city/region'),
          category: z
            .enum(['Vegetables', 'Fruits', 'Grains', 'Leafy Greens'])
            .optional()
            .describe('Produce category filter'),
          produceType: z.enum(['organic', 'conventional']).optional().describe('Farming practice filter'),
          maxPrice: z.number().optional().describe('Maximum price per unit in INR')
        }),
        execute: async ({ query, category, produceType, maxPrice }) => {
          const rows = await dbAll('SELECT * FROM products WHERE stock_quantity > 0 ORDER BY created_at DESC');
          let items = rows.map(mapProductRow);

          if (query) {
            const q = query.toLowerCase();
            items = items.filter(
              (p) =>
                p.cropName.toLowerCase().includes(q) ||
                p.farmerName.toLowerCase().includes(q) ||
                p.farmerLocality.toLowerCase().includes(q)
            );
          }
          if (category) {
            items = items.filter((p) => p.category === category);
          }
          if (produceType) {
            items = items.filter((p) => p.produceType === produceType);
          }
          if (typeof maxPrice === 'number') {
            items = items.filter((p) => p.pricePerUnit <= maxPrice);
          }

          return {
            totalMatches: items.length,
            listings: items.slice(0, 10).map((p) => ({
              id: p.id,
              cropName: p.cropName,
              category: p.category,
              price: `₹${p.pricePerUnit}/${p.unit}`,
              stock: `${p.stockQuantity} ${p.unit}`,
              produceType: p.produceType,
              farmerName: p.farmerName,
              locality: p.farmerLocality,
              pickupLocation: p.pickupLocation,
              deliveryAvailable: p.deliveryAvailable
            }))
          };
        }
      }),

      checkOrderStatus: tool({
        description:
          'Look up an order by Order ID (e.g. ORD-KA-9401) or inspect recent orders for the signed-in user.',
        inputSchema: z.object({
          orderId: z.string().optional().describe('Order reference ID such as ORD-KA-9401')
        }),
        execute: async ({ orderId }) => {
          if (orderId) {
            const row = await dbGet(
              'SELECT * FROM orders WHERE UPPER(order_id) = UPPER(?)',
              [orderId.trim()]
            );
            if (!row) {
              return { found: false, message: `No order found matching ${orderId}` };
            }
            const mapped = mapOrderRow(row);
            return {
              found: true,
              order: {
                orderId: mapped.orderId,
                cropName: mapped.cropName,
                quantity: `${mapped.quantity} ${mapped.unit}`,
                totalPrice: `₹${mapped.totalPrice}`,
                status: mapped.status,
                fulfillment: mapped.fulfillment,
                orderDate: mapped.orderDate
              }
            };
          }

          if (!user) {
            return {
              found: false,
              message: 'Please sign in or provide an Order ID (e.g. ORD-KA-9401) to check status.'
            };
          }

          const rows = await dbAll(
            'SELECT * FROM orders WHERE seller_id = ? OR buyer_id = ? OR buyer_email = ? ORDER BY created_at DESC LIMIT 8',
            [user.id, user.id, user.email || '']
          );
          return {
            found: rows.length > 0,
            orders: rows.map((r) => {
              const m = mapOrderRow(r);
              return {
                orderId: m.orderId,
                cropName: m.cropName,
                quantity: `${m.quantity} ${m.unit}`,
                totalPrice: `₹${m.totalPrice}`,
                status: m.status,
                fulfillment: m.fulfillment
              };
            })
          };
        }
      })
    }
  });
}

function createBuiltInTextStream(replyText) {
  const partId = `ks_txt_${Date.now()}`;
  return createUIMessageStream({
    execute: ({ writer }) => {
      writer.write({ type: 'start' });
      writer.write({ type: 'text-start', id: partId });
      writer.write({ type: 'text-delta', id: partId, delta: replyText });
      writer.write({ type: 'text-end', id: partId });
      writer.write({ type: 'finish', finishReason: 'stop' });
    }
  });
}

/**
 * Buffers initial UIMessageStream chunks until a real content or tool event arrives.
 * If the upstream LLM fails immediately (e.g., AI Gateway credit card required or missing key),
 * switches cleanly to the built-in KrishiSetu assistant stream.
 */
async function resolveStreamWithFallback({ llmStream, messages, language, user }) {
  if (!llmStream) {
    return createBuiltInTextStream(await generateBuiltInReply({ messages, language, user }));
  }

  const reader = llmStream.getReader();
  const buffered = [];

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        if (buffered.length === 0) {
          return createBuiltInTextStream(await generateBuiltInReply({ messages, language, user }));
        }
        return new ReadableStream({
          start(controller) {
            for (const chunk of buffered) controller.enqueue(chunk);
            controller.close();
          }
        });
      }

      if (value?.type === 'error') {
        await reader.cancel().catch(() => {});
        return createBuiltInTextStream(await generateBuiltInReply({ messages, language, user }));
      }

      buffered.push(value);

      if (
        value?.type === 'text-delta' ||
        value?.type === 'tool-input-start' ||
        value?.type === 'tool-input-available'
      ) {
        return new ReadableStream({
          async start(controller) {
            for (const chunk of buffered) controller.enqueue(chunk);
          },
          async pull(controller) {
            const next = await reader.read();
            if (next.done) {
              controller.close();
              return;
            }
            controller.enqueue(next.value);
          },
          cancel(reason) {
            return reader.cancel(reason);
          }
        });
      }
    }
  } catch {
    await reader.cancel().catch(() => {});
    return createBuiltInTextStream(await generateBuiltInReply({ messages, language, user }));
  }
}

router.get('/status', (_req, res) => {
  const cfg = resolveLanguageModelConfig();
  const hasGeminiLiveKey = Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY);
  res.json({
    configured: true,
    mode: cfg.mode,
    model: cfg.modelName,
    liveAudioAvailable: hasGeminiLiveKey,
    liveModel: DEFAULT_LIVE_MODEL
  });
});

/**
 * Mints a single-use ephemeral token for Gemini Multimodal Live native audio calls.
 * Falls back cleanly with { available: false } if no direct Gemini API key is configured.
 */
router.post('/live-token', optionalAuth, async (req, res) => {
  const { language = 'en' } = req.body || {};
  const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;

  if (!googleKey) {
    return res.json({
      available: false,
      reason: 'missing_gemini_key',
      model: DEFAULT_LIVE_MODEL
    });
  }

  try {
    const langInstruction =
      language === 'kn'
        ? 'Start the call warmly in Kannada (ಕನ್ನಡ), and continue in Kannada unless the caller switches to Hindi or English.'
        : language === 'hi'
          ? 'Start the call warmly in Hindi (हिन्दी), and continue in Hindi unless the caller switches to Kannada or English.'
          : 'Start the call warmly in Indian English, and fluently switch to Hindi or Kannada if the caller speaks either language.';

    const liveSnapshot = await buildLiveCallContext(req.user || null);
    const systemInstruction = [
      'You are KrishiSetu Kisan Sahayak, a warm, empathetic human-sounding customer care executive on a live voice phone call with a Karnataka farmer or buyer.',
      'Speak naturally like a helpful person in short, clear conversational sentences (avoid markdown bullets, symbols, or long lists since this is spoken audio).',
      'Help with live Karnataka APMC mandi rates, publishing harvests (Minimum Order Qty 5 units, Stock > 0, 0% brokerage), Razorpay QR/checkout & 24-hour refunds, and tracking orders.',
      'Kisan Helpdesk toll-free fallback is 1800-425-3553 and email is krishisetu.helpdesk@gmail.com.',
      langInstruction,
      liveSnapshot
    ].join(' ');

    const voiceName = process.env.GEMINI_LIVE_VOICE || 'Aoede';
    const liveConfig = {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName }
        }
      },
      thinkingConfig: {
        thinkingBudget: 0
      },
      realtimeInputConfig: {
        automaticActivityDetection: {
          startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
          endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
          prefixPaddingMs: 100,
          silenceDurationMs: 280
        }
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      systemInstruction
    };

    const ai = new GoogleGenAI({
      apiKey: googleKey,
      httpOptions: { apiVersion: 'v1alpha' }
    });

    const expireTime = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();

    const tokenRes = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: DEFAULT_LIVE_MODEL,
          config: liveConfig
        }
      }
    });

    return res.json({
      available: true,
      token: tokenRes.name,
      model: DEFAULT_LIVE_MODEL,
      voiceName,
      liveConfig
    });
  } catch (err) {
    console.error('Gemini Live token creation failed:', err?.message || err);
    return res.json({
      available: false,
      reason: err?.message || 'token_creation_failed',
      model: DEFAULT_LIVE_MODEL
    });
  }
});

router.post('/', optionalAuth, async (req, res) => {
  const { messages, language = 'en' } = req.body || {};

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'Messages array is required' });
  }

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    const cfg = resolveLanguageModelConfig();
    let llmStream = null;

    if (cfg.model) {
      try {
        const agent = buildKrishiAgent({ model: cfg.model, language, user: req.user || null });
        llmStream = await createAgentUIStream({
          agent,
          uiMessages: messages,
          abortSignal: abortController.signal
        });
      } catch {
        llmStream = null;
      }
    }

    const finalStream = await resolveStreamWithFallback({
      llmStream,
      messages,
      language,
      user: req.user || null
    });

    await pipeUIMessageStreamToResponse({
      response: res,
      stream: finalStream
    });
  } catch (err) {
    console.error('KrishiSetu /api/chat failed:', err);
    if (!res.headersSent) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to process AI chat request'
      });
    }
  }
});

export default router;
