import { db, mapProductRow, mapOrderRow } from '../db.js';
import { KARNATAKA_REGIONS, MANDI_CATALOG, getMandiSummaries } from './mandiEngine.js';

function extractLastUserText(messages = []) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg?.role !== 'user') continue;
    if (Array.isArray(msg.parts)) {
      const text = msg.parts
        .filter((p) => p?.type === 'text' && typeof p.text === 'string')
        .map((p) => p.text)
        .join(' ')
        .trim();
      if (text) return text;
    }
    if (typeof msg.content === 'string' && msg.content.trim()) {
      return msg.content.trim();
    }
  }
  return '';
}

function findMentionedMandi(q) {
  const regionKeywords = [
    { match: /kolar|ಕೋಲಾರ/i, region: KARNATAKA_REGIONS[0] },
    { match: /yeshwantpur|bengaluru|bangalore|ಯಶವಂತಪುರ|ಬೆಂಗಳೂರು/i, region: KARNATAKA_REGIONS[1] },
    { match: /mysuru|mysore|bandipalya|ಮೈಸೂರು|ಬಂಡಿಪಾಳ್ಯ/i, region: KARNATAKA_REGIONS[2] },
    { match: /hubballi|hubli|dharwad|ಹುಬ್ಬಳ್ಳಿ|ಧಾರವಾಡ/i, region: KARNATAKA_REGIONS[3] },
    { match: /belagavi|belgaum|ಬೆಳಗಾವಿ/i, region: KARNATAKA_REGIONS[4] },
    { match: /shivamogga|shimoga|malnad|ಶಿವಮೊಗ್ಗ|ಮಲೆನಾಡು/i, region: KARNATAKA_REGIONS[5] }
  ];
  for (const entry of regionKeywords) {
    if (entry.match.test(q)) return entry.region;
  }
  return null;
}

function findMentionedCrops(q) {
  const allCrops = Array.from(
    new Set(
      Object.values(MANDI_CATALOG)
        .flat()
        .map((item) => item.cropName)
    )
  );
  const knAliases = {
    Tomato: ['ಟೊಮೇಟೊ'],
    Onion: ['ಈರುಳ್ಳಿ'],
    Rice: ['ಅಕ್ಕಿ'],
    Potato: ['ಆಲೂಗಡ್ಡೆ'],
    'Byadagi Chilli': ['ಬ್ಯಾಡಗಿ', 'ಮೆಣಸಿನಕಾಯಿ'],
    Capsicum: ['ದೊಣ್ಣೆ ಮೆಣಸಿನಕಾಯಿ'],
    Beans: ['ಹುರುಳಿಕಾಯಿ'],
    Cabbage: ['ಎಲೆಕೋಸು'],
    Cauliflower: ['ಹೂಕೋಸು'],
    Carrot: ['ಕ್ಯಾರೆಟ್'],
    Beetroot: ['ಬೀಟ್'],
    Brinjal: ['ಬದನೆಕಾಯಿ'],
    Okra: ['ಬೆಂಡೆಕಾಯಿ', 'bhindi', 'ladyfinger'],
    Garlic: ['ಬೆಳ್ಳುಳ್ಳಿ'],
    Ginger: ['ಶುಂಠಿ'],
    Spinach: ['ಪಾಲಕ್']
  };
  return allCrops.filter((crop) => {
    if (q.toLowerCase().includes(crop.toLowerCase())) return true;
    const aliases = knAliases[crop] || [];
    return aliases.some((a) => q.toLowerCase().includes(a.toLowerCase()));
  });
}

export function generateBuiltInReply({ messages = [], language = 'en', user = null }) {
  const rawQuery = extractLastUserText(messages);
  const q = rawQuery.toLowerCase();
  const isKn = language === 'kn' || /[\u0C80-\u0CFF]/.test(rawQuery);

  // 1. Order status queries
  const orderIdMatch = rawQuery.match(/ORD-[A-Z0-9-]+/i);
  if (orderIdMatch || /\b(order|orders|track|tracking|status|dispatch|delivery|pickup)\b|ಆರ್ಡರ್|ಸ್ಥಿತಿ/i.test(q)) {
    if (orderIdMatch) {
      const row = db
        .prepare('SELECT * FROM orders WHERE UPPER(order_id) = UPPER(?)')
        .get(orderIdMatch[0].trim());
      if (row) {
        const o = mapOrderRow(row);
        return isKn
          ? `ಆರ್ಡರ್ ${o.orderId} ವಿವರಗಳು:\n• ಬೆಳೆ: ${o.cropName} (${o.quantity} ${o.unit})\n• ಒಟ್ಟು ಮೊತ್ತ: ₹${o.totalPrice}\n• ಪೂರೈಕೆ ವಿಧಾನ: ${o.fulfillment}\n• ಪ್ರಸ್ತುತ ಸ್ಥಿತಿ: ${o.status.toUpperCase()}`
          : `Order ${o.orderId} details:\n• Crop: ${o.cropName} (${o.quantity} ${o.unit})\n• Total: ₹${o.totalPrice}\n• Fulfillment: ${o.fulfillment}\n• Current Status: ${o.status.toUpperCase()}`;
      }
      return isKn
        ? `${orderIdMatch[0]} ಸಂಖ್ಯೆಯ ಆರ್ಡರ್ ಕಂಡುಬಂದಿಲ್ಲ.`
        : `No order found with reference ${orderIdMatch[0]}.`;
    }

    if (user) {
      const rows = db
        .prepare(
          'SELECT * FROM orders WHERE seller_id = ? OR buyer_id = ? OR buyer_email = ? ORDER BY created_at DESC LIMIT 5'
        )
        .all(user.id, user.id, user.email || '');
      if (rows.length > 0) {
        const lines = rows.map((r) => {
          const o = mapOrderRow(r);
          return `• ${o.orderId}: ${o.cropName} (${o.quantity} ${o.unit}) — ₹${o.totalPrice} [${o.status}]`;
        });
        return isKn
          ? `${user.name} ಅವರ ಇತ್ತೀಚಿನ ಆರ್ಡರ್‌ಗಳು:\n${lines.join('\n')}\n\nಹೆಚ್ಚಿನ ವಿವರಗಳಿಗಾಗಿ Farmer Portal → Orders ನೋಡಿ.`
          : `Recent orders for ${user.name}:\n${lines.join('\n')}\n\nYou can manage or dispatch orders in Farmer Portal → Orders.`;
      }
      return isKn
        ? `${user.name} ಅವರಿಗೆ ಯಾವುದೇ ಸಕ್ರಿಯ ಆರ್ಡರ್‌ಗಳು ಕಂಡುಬಂದಿಲ್ಲ. ಖರೀದಿಸಲು "Buy Crops" ಪುಟಕ್ಕೆ ಭೇಟಿ ನೀಡಿ.`
        : `No active orders found yet for ${user.name}. Visit Buy Crops to place a direct farm order.`;
    }

    return isKn
      ? 'ನಿಮ್ಮ ಆರ್ಡರ್‌ಗಳನ್ನು ನೋಡಲು ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಮಾಡಿ ಅಥವಾ ORD-KA-9401 ನಂತಹ ಆರ್ಡರ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
      : 'Please sign in to view your recent orders, or share an Order ID such as ORD-KA-9401.';
  }

  // 2. Farmer Portal / Selling / Land KYC / Account Help
  if (
    /\b(publish|sell|seller|farmer portal|kyc|rtc|pahani|bhoomi|add harvest|upload|commission|broker|fee|helpline|support|account|signup|sign in)\b|ಮಾರಾಟ|ರೈತ|ದಲ್ಲಾಳಿ|ಸಹಾಯವಾಣಿ/i.test(
      q
    ) &&
    !/\b(price|rate|mandi|cost)\b|ಬೆಲೆ|ದರ/i.test(q)
  ) {
    return isKn
      ? 'ಕೃಷಿಸೇತು ರೈತರ ಪೋರ್ಟಲ್ ಮಾರ್ಗದರ್ಶಿ:\n• ಬೆಳೆ ಪ್ರಕಟಿಸಲು: Farmer Portal (/sell) → "+ Add Harvest" ಕ್ಲಿಕ್ ಮಾಡಿ, ಬೆಳೆ ಹೆಸರು, ಬೆಲೆ, ದಾಸ್ತಾನು ಮತ್ತು ಫೋಟೋ ಸೇರಿಸಿ ಪ್ರಕಟಿಸಿ.\n• ಶೂನ್ಯ ದಲ್ಲಾಳಿ: ಶೇ.೧೦೦ ರಷ್ಟು ಬೆಲೆ ನೇರವಾಗಿ ರೈತರಿಗೆ ತಲುಪುತ್ತದೆ.\n• ಭೂಮಿ RTC / KYC: "Land KYC" ಟ್ಯಾಬ್‌ನಲ್ಲಿ ನಿಮ್ಮ RTC ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಬಹುದು.\n• ಕಿಸಾನ್ ಸಹಾಯವಾಣಿ: 1800-425-3553.'
      : 'KrishiSetu Farmer & Platform Guide:\n• Publish Produce: Open Farmer Portal (/sell) → "+ Add Harvest", enter crop details/price/stock, upload a photo, and publish.\n• Dual Trade Account: Any signed-in account can both buy crops and sell harvests with isolated inventory and orders.\n• Zero Brokerage: 100% of the listed price goes directly to the farmer (Cash/UPI on handover).\n• Kisan Helpdesk: 1800-425-3553 (helpdesk@krishisetu.karnataka.gov.in).';
  }

  // 3. Buy Marketplace Produce / Organic Listings
  if (/\b(buy|marketplace|organic|available to buy|listings|farmers selling|stock|shop|produce)\b|ಖರೀದ|ಸಾವಯವ/i.test(q) && !/\bmandi\b|ಮಂಡಿ/i.test(q)) {
    const rows = db.prepare('SELECT * FROM products WHERE stock_quantity > 0 ORDER BY created_at DESC').all();
    let items = rows.map(mapProductRow);
    const mentionedCrops = findMentionedCrops(q);

    if (/\borganic\b|ಸಾವಯವ/i.test(q)) {
      items = items.filter((p) => p.produceType === 'organic');
    }
    if (mentionedCrops.length > 0) {
      const matched = items.filter((p) =>
        mentionedCrops.some((c) => p.cropName.toLowerCase().includes(c.toLowerCase()))
      );
      if (matched.length > 0) items = matched;
    }

    const lines = items.slice(0, 6).map(
      (p) =>
        `• ${p.cropName} (${p.produceType}) — ₹${p.pricePerUnit}/${p.unit} • ${p.stockQuantity} ${p.unit} left (${p.farmerName}, ${p.farmerLocality})`
    );
    return isKn
      ? `ಪ್ರಸ್ತುತ ಖರೀದಿಗೆ ಲಭ್ಯವಿರುವ ತಾಜಾ ಬೆಳೆಗಳು (${items.length}):\n${lines.join('\n')}\n\n"Buy Crops" ಪುಟದಲ್ಲಿ ನೇರವಾಗಿ ಆರ್ಡರ್ ಮಾಡಿ.`
      : `Available direct farm listings (${items.length} matching):\n${lines.join('\n')}\n\nOpen "Buy Crops" to add batches to your cart or Instant Buy.`;
  }

  // 4. Mandi Rates & Vegetables
  const mentionedMandi = findMentionedMandi(q);
  const mentionedCrops = findMentionedCrops(q);
  if (
    mentionedMandi ||
    mentionedCrops.length > 0 ||
    /\b(mandi|apmc|price|prices|rate|rates|vegetable|vegetables|benchmark|trend|market)\b|ಮಂಡಿ|ದರ|ಬೆಲೆ|ತರಕಾರಿ/i.test(q)
  ) {
    if (mentionedMandi) {
      let items = getMandiSummaries(mentionedMandi);
      if (mentionedCrops.length > 0) {
        const filtered = items.filter((i) =>
          mentionedCrops.some((c) => i.cropName.toLowerCase() === c.toLowerCase())
        );
        if (filtered.length > 0) items = filtered;
      }
      const lines = items.map(
        (i) =>
          `• ${i.cropName}: ₹${i.currentAvgPrice}/${i.unit} (${i.weeklyTrendPercent >= 0 ? `+${i.weeklyTrendPercent}` : i.weeklyTrendPercent}%, ${i.demandStatus})`
      );
      return isKn
        ? `${mentionedMandi} — ಲಭ್ಯವಿರುವ ದರಗಳು (${items.length}):\n${lines.join('\n')}\n\nಲೈವ್ ಕ್ಯಾಂಡಲ್ ಚಾರ್ಟ್ ನೋಡಲು "Live Market Radar" ತೆರೆಯಿರಿ.`
        : `${mentionedMandi} — Live Rates (${items.length} commodities):\n${lines.join('\n')}\n\nView interactive candlestick & line charts on Live Market Radar.`;
    }

    if (mentionedCrops.length > 0) {
      const targetCrop = mentionedCrops[0];
      const matches = KARNATAKA_REGIONS.map((region) => {
        const found = getMandiSummaries(region).find(
          (i) => i.cropName.toLowerCase() === targetCrop.toLowerCase()
        );
        return found ? `• ${region}: ₹${found.currentAvgPrice}/${found.unit} (${found.demandStatus})` : null;
      }).filter(Boolean);

      if (matches.length > 0) {
        return isKn
          ? `ಕರ್ನಾಟಕ ಎಪಿಎಂಸಿ ಮಂಡಿಗಳಲ್ಲಿ ${targetCrop} ದರಗಳು:\n${matches.join('\n')}`
          : `${targetCrop} rates across Karnataka APMC Mandis:\n${matches.join('\n')}`;
      }
    }

    const kolarTop = getMandiSummaries(KARNATAKA_REGIONS[0]).slice(0, 6);
    const lines = kolarTop.map((i) => `• ${i.cropName}: ₹${i.currentAvgPrice}/${i.unit} (${i.demandStatus})`);
    return isKn
      ? `ಕರ್ನಾಟಕದ ೬ ಪ್ರಮುಖ ಮಂಡಿಗಳು ಲೈವ್ ಆಗಿವೆ. ಕೋಲಾರ ಎಪಿಎಂಸಿ ಪ್ರಮುಖ ದರಗಳು:\n${lines.join('\n')}\n\nಉಳಿದ ಮಂಡಿಗಳ ದರಕ್ಕೆ ಮಂಡಿಯ ಹೆಸರನ್ನು ಕೇಳಿ (ಉದಾ: ಯಶವಂತಪುರ, ಮೈಸೂರು, ಹುಬ್ಬಳ್ಳಿ, ಬೆಳಗಾವಿ, ಶಿವಮೊಗ್ಗ).`
      : `All 6 Karnataka APMC Mandis are streaming live. Sample rates at Kolar APMC Mandi:\n${lines.join('\n')}\n\nAsk about a specific mandi (Kolar, Yeshwantpur, Mysuru, Hubballi, Belagavi, Shivamogga) or vegetable for full rates.`;
  }

  // 5. Default Helpful Greeting / Overview
  return isKn
    ? 'ನಮಸ್ಕಾರ! ನಾನು ಕೃಷಿಸೇತು ಸಹಾಯಕ. ನಾನು ನಿಮಗೆ ಈ ವಿಷಯಗಳಲ್ಲಿ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ:\n• ಕರ್ನಾಟಕದ ೬ ಎಪಿಎಂಸಿ ಮಂಡಿಗಳ ಲೈವ್ ತರಕಾರಿ ದರಗಳು (ಉದಾ: "ಕೋಲಾರ ಮಂಡಿ ದರ")\n• ಖರೀದಿಗೆ ಲಭ್ಯವಿರುವ ಸಾವಯವ ಮತ್ತು ತಾಜಾ ಬೆಳೆಗಳು\n• ನಿಮ್ಮ ಆರ್ಡರ್ ಸ್ಥಿತಿ (ಉದಾ: ORD-KA-9401)\n• ರೈತರ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಬೆಳೆ ಪ್ರಕಟಣೆ ಮತ್ತು RTC KYC ಮಾಹಿತಿ'
    : 'Namaskara! I am KrishiSetu Sahayak. I can help you right away with:\n• Live APMC vegetable prices across Kolar, Yeshwantpur, Mysuru, Hubballi, Belagavi & Shivamogga\n• Searching available organic & conventional farm listings\n• Checking order status (e.g. "Check ORD-KA-9401")\n• Farmer Portal listing, RTC KYC, and zero-brokerage dispatch help';
}
