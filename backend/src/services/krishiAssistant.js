import { dbAll, dbGet, mapProductRow, mapOrderRow } from '../db.js';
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

function detectLang(rawQuery = '', language = 'en') {
  if (language === 'kn' || /[\u0C80-\u0CFF]/.test(rawQuery)) return 'kn';
  if (language === 'hi' || /[\u0900-\u097F]/.test(rawQuery)) return 'hi';
  return 'en';
}

export async function buildLiveCallContext(user = null) {
  const [productRows, orderRows] = await Promise.all([
    dbAll('SELECT * FROM products WHERE stock_quantity > 0 ORDER BY created_at DESC LIMIT 10'),
    user
      ? dbAll(
          'SELECT * FROM orders WHERE seller_id = ? OR buyer_id = ? OR buyer_email = ? ORDER BY created_at DESC LIMIT 5',
          [user.id, user.id, user.email || '']
        )
      : Promise.resolve([])
  ]);

  const kolarRates = getMandiSummaries(KARNATAKA_REGIONS[0])
    .slice(0, 6)
    .map((m) => `${m.cropName}: ₹${m.currentAvgPrice}/${m.unit} (${m.demandStatus})`)
    .join('; ');

  const liveProducts = productRows
    .map(mapProductRow)
    .map((p) => `${p.cropName} (${p.produceType}) ₹${p.pricePerUnit}/${p.unit}, stock ${p.stockQuantity}, min order ${p.minOrderQty}, farmer ${p.farmerName} (${p.farmerLocality})`)
    .join('; ');

  const recentOrders = orderRows
    .map(mapOrderRow)
    .map((o) => `${o.orderId}: ${o.cropName} ${o.quantity} ${o.unit}, ₹${o.totalPrice}, status=${o.status}, payment=${o.paymentStatus}${o.refundStatus ? `, refund=${o.refundStatus}` : ''}`)
    .join('; ');

  return [
    `Live Kolar APMC Mandi Benchmarks: ${kolarRates}.`,
    liveProducts ? `Active Farm Produce Listings: ${liveProducts}.` : '',
    user
      ? `Caller is signed in as ${user.name} (${user.email}).${recentOrders ? ` Recent orders: ${recentOrders}.` : ' No orders placed yet.'}`
      : 'Caller is browsing as a guest (ask them to sign in or share an Order ID like ORD-KA-9401 if tracking an order).'
  ]
    .filter(Boolean)
    .join(' ');
}

export async function generateBuiltInReply({ messages = [], language = 'en', user = null }) {
  const rawQuery = extractLastUserText(messages);
  const q = rawQuery.toLowerCase();
  const lang = detectLang(rawQuery, language);
  const isKn = lang === 'kn';
  const isHi = lang === 'hi';

  // 1. Order status queries
  const orderIdMatch = rawQuery.match(/ORD-[A-Z0-9-]+/i);
  if (orderIdMatch || /\b(order|orders|track|tracking|status|dispatch|delivery|pickup)\b|ಆರ್ಡರ್|ಸ್ಥಿತಿ|ऑर्डर|स्थिति/i.test(q)) {
    if (orderIdMatch) {
      const row = await dbGet(
        'SELECT * FROM orders WHERE UPPER(order_id) = UPPER(?)',
        [orderIdMatch[0].trim()]
      );
      if (row) {
        const o = mapOrderRow(row);
        if (isKn) {
          return `ಆರ್ಡರ್ ${o.orderId} ವಿವರಗಳು:\n• ಬೆಳೆ: ${o.cropName} (${o.quantity} ${o.unit})\n• ಒಟ್ಟು ಮೊತ್ತ: ₹${o.totalPrice}\n• ಪೂರೈಕೆ ವಿಧಾನ: ${o.fulfillment}\n• ಪ್ರಸ್ತುತ ಸ್ಥಿತಿ: ${o.status.toUpperCase()}`;
        }
        if (isHi) {
          return `ऑर्डर ${o.orderId} का विवरण:\n• फसल: ${o.cropName} (${o.quantity} ${o.unit})\n• कुल राशि: ₹${o.totalPrice}\n• डिलीवरी माध्यम: ${o.fulfillment}\n• वर्तमान स्थिति: ${o.status.toUpperCase()}`;
        }
        return `Order ${o.orderId} details:\n• Crop: ${o.cropName} (${o.quantity} ${o.unit})\n• Total: ₹${o.totalPrice}\n• Fulfillment: ${o.fulfillment}\n• Current Status: ${o.status.toUpperCase()}`;
      }
      if (isKn) return `${orderIdMatch[0]} ಸಂಖ್ಯೆಯ ಆರ್ಡರ್ ಕಂಡುಬಂದಿಲ್ಲ.`;
      if (isHi) return `ऑर्डर संख्या ${orderIdMatch[0]} नहीं मिला।`;
      return `No order found with reference ${orderIdMatch[0]}.`;
    }

    if (user) {
      const rows = await dbAll(
        'SELECT * FROM orders WHERE seller_id = ? OR buyer_id = ? OR buyer_email = ? ORDER BY created_at DESC LIMIT 5',
        [user.id, user.id, user.email || '']
      );
      if (rows.length > 0) {
        const lines = rows.map((r) => {
          const o = mapOrderRow(r);
          return `• ${o.orderId}: ${o.cropName} (${o.quantity} ${o.unit}) — ₹${o.totalPrice} [${o.status}]`;
        });
        if (isKn) return `${user.name} ಅವರ ಇತ್ತೀಚಿನ ಆರ್ಡರ್‌ಗಳು:\n${lines.join('\n')}\n\nಹೆಚ್ಚಿನ ವಿವರಗಳಿಗಾಗಿ Farmer Portal → Orders ನೋಡಿ.`;
        if (isHi) return `${user.name} के हाल के ऑर्डर:\n${lines.join('\n')}\n\nअधिक जानकारी के लिए Orders पेज देखें।`;
        return `Recent orders for ${user.name}:\n${lines.join('\n')}\n\nYou can manage or dispatch orders in Farmer Portal → Orders.`;
      }
      if (isKn) return `${user.name} ಅವರಿಗೆ ಯಾವುದೇ ಸಕ್ರಿಯ ಆರ್ಡರ್‌ಗಳು ಕಂಡುಬಂದಿಲ್ಲ. ಖರೀದಿಸಲು "Buy Crops" ಪುಟಕ್ಕೆ ಭೇಟಿ ನೀಡಿ.`;
      if (isHi) return `${user.name} के लिए कोई सक्रिय ऑर्डर नहीं मिला। खरीदने के लिए "Buy Crops" पेज देखें।`;
      return `No active orders found yet for ${user.name}. Visit Buy Crops to place a direct farm order.`;
    }

    if (isKn) return 'ನಿಮ್ಮ ಆರ್ಡರ್‌ಗಳನ್ನು ನೋಡಲು ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಮಾಡಿ ಅಥವಾ ORD-KA-9401 ನಂತಹ ಆರ್ಡರ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.';
    if (isHi) return 'अपने ऑर्डर देखने के लिए कृपया साइन इन करें या ORD-KA-9401 जैसा ऑर्डर नंबर बताएं।';
    return 'Please sign in to view your recent orders, or share an Order ID such as ORD-KA-9401.';
  }

  // 2. Farmer Portal / Selling / Land KYC / Account Help
  if (
    /\b(publish|sell|seller|farmer portal|kyc|rtc|pahani|bhoomi|add harvest|upload|commission|broker|fee|helpline|support|account|signup|sign in)\b|ಮಾರಾಟ|ರೈತ|ದಲ್ಲಾಳಿ|ಸಹಾಯವಾಣಿ|बेच|किसान|फसल|हेल्पलाइन/i.test(
      q
    ) &&
    !/\b(price|rate|mandi|cost)\b|ಬೆಲೆ|ದರ|भाव|कीमत/i.test(q)
  ) {
    if (isKn) {
      return 'ಕೃಷಿಸೇತು ರೈತರ ಪೋರ್ಟಲ್ ಮಾರ್ಗದರ್ಶಿ:\n• ಬೆಳೆ ಪ್ರಕಟಿಸಲು: Farmer Portal (/sell) → "+ Add Harvest" ಕ್ಲಿಕ್ ಮಾಡಿ, ಬೆಳೆ ಹೆಸರು, ಬೆಲೆ, ದಾಸ್ತಾನು ಮತ್ತು ಫೋಟೋ ಸೇರಿಸಿ ಪ್ರಕಟಿಸಿ.\n• ಶೂನ್ಯ ದಲ್ಲಾಳಿ: ಶೇ.೧೦೦ ರಷ್ಟು ಬೆಲೆ ನೇರವಾಗಿ ರೈತರಿಗೆ ತಲುಪುತ್ತದೆ.\n• ಭೂಮಿ RTC / KYC: "Land KYC" ಟ್ಯಾಬ್‌ನಲ್ಲಿ ನಿಮ್ಮ RTC ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಬಹುದು.\n• ಕಿಸಾನ್ ಸಹಾಯವಾಣಿ: 1800-425-3553.';
    }
    if (isHi) {
      return 'कृषिसेतु किसान पोर्टल सहायता:\n• फसल जोड़ने के लिए: Farmer Portal (/sell) → "+ Add Harvest" पर जाएं, फसल का नाम, कीमत, स्टॉक (न्यूनतम ऑर्डर 5) और फोटो अपलोड करें।\n• 0% ब्रोकरेज: पूरी राशि सीधे किसान को मिलती है।\n• किसान हेल्पलाइन: 1800-425-3553 (krishisetu.helpdesk@gmail.com)।';
    }
    return 'KrishiSetu Farmer & Platform Guide:\n• Publish Produce: Open Farmer Portal (/sell) → "+ Add Harvest", enter crop details/price/stock, upload a photo, and publish.\n• Dual Trade Account: Any signed-in account can both buy crops and sell harvests with isolated inventory and orders.\n• Zero Brokerage: 100% of the listed price goes directly to the farmer (Cash/UPI/Razorpay).\n• Kisan Helpdesk: 1800-425-3553 (krishisetu.helpdesk@gmail.com).';
  }

  // 3. Buy Marketplace Produce / Organic Listings
  if (/\b(buy|marketplace|organic|available to buy|listings|farmers selling|stock|shop|produce)\b|ಖರೀದ|ಸಾವಯವ|खरीद|जैविक/i.test(q) && !/\bmandi\b|ಮಂಡಿ|मंडी/i.test(q)) {
    const rows = await dbAll('SELECT * FROM products WHERE stock_quantity > 0 ORDER BY created_at DESC');
    let items = rows.map(mapProductRow);
    const mentionedCrops = findMentionedCrops(q);

    if (/\borganic\b|ಸಾವಯವ|जैविक/i.test(q)) {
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
    if (isKn) return `ಪ್ರಸ್ತುತ ಖರೀದಿಗೆ ಲಭ್ಯವಿರುವ ತಾಜಾ ಬೆಳೆಗಳು (${items.length}):\n${lines.join('\n')}\n\n"Buy Crops" ಪುಟದಲ್ಲಿ ನೇರವಾಗಿ ಆರ್ಡರ್ ಮಾಡಿ.`;
    if (isHi) return `खरीदने के लिए उपलब्ध ताज़ा फसलें (${items.length}):\n${lines.join('\n')}\n\nसीधे ऑर्डर करने के लिए "Buy Crops" पेज खोलें।`;
    return `Available direct farm listings (${items.length} matching):\n${lines.join('\n')}\n\nOpen "Buy Crops" to add batches to your cart or Instant Buy.`;
  }

  // 4. Mandi Rates & Vegetables
  const mentionedMandi = findMentionedMandi(q);
  const mentionedCrops = findMentionedCrops(q);
  if (
    mentionedMandi ||
    mentionedCrops.length > 0 ||
    /\b(mandi|apmc|price|prices|rate|rates|vegetable|vegetables|benchmark|trend|market)\b|ಮಂಡಿ|ದರ|ಬೆಲೆ|ತರಕಾರಿ|मंडी|भाव|कीमत|सब्जी/i.test(q)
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
      if (isKn) return `${mentionedMandi} — ಲಭ್ಯವಿರುವ ದರಗಳು (${items.length}):\n${lines.join('\n')}\n\nಲೈವ್ ಕ್ಯಾಂಡಲ್ ಚಾರ್ಟ್ ನೋಡಲು "Live Market Radar" ತೆರೆಯಿರಿ.`;
      if (isHi) return `${mentionedMandi} — ताज़ा मंडी भाव (${items.length} फसलें):\n${lines.join('\n')}\n\nलाइव चार्ट देखने के लिए "Live Market Radar" खोलें।`;
      return `${mentionedMandi} — Live Rates (${items.length} commodities):\n${lines.join('\n')}\n\nView interactive candlestick & line charts on Live Market Radar.`;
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
        if (isKn) return `ಕರ್ನಾಟಕ ಎಪಿಎಂಸಿ ಮಂಡಿಗಳಲ್ಲಿ ${targetCrop} ದರಗಳು:\n${matches.join('\n')}`;
        if (isHi) return `कर्नाटक एपीएमसी मंडियों में ${targetCrop} के भाव:\n${matches.join('\n')}`;
        return `${targetCrop} rates across Karnataka APMC Mandis:\n${matches.join('\n')}`;
      }
    }

    const kolarTop = getMandiSummaries(KARNATAKA_REGIONS[0]).slice(0, 6);
    const lines = kolarTop.map((i) => `• ${i.cropName}: ₹${i.currentAvgPrice}/${i.unit} (${i.demandStatus})`);
    if (isKn) return `ಕರ್ನಾಟಕದ ೬ ಪ್ರಮುಖ ಮಂಡಿಗಳು ಲೈವ್ ಆಗಿವೆ. ಕೋಲಾರ ಎಪಿಎಂಸಿ ಪ್ರಮುಖ ದರಗಳು:\n${lines.join('\n')}\n\nಉಳಿದ ಮಂಡಿಗಳ ದರಕ್ಕೆ ಮಂಡಿಯ ಹೆಸರನ್ನು ಕೇಳಿ (ಉದಾ: ಯಶವಂತಪುರ, ಮೈಸೂರು, ಹುಬ್ಬಳ್ಳಿ, ಬೆಳಗಾವಿ, ಶಿವಮೊಗ್ಗ).`;
    if (isHi) return `कर्नाटक की 6 प्रमुख मंडियां लाइव हैं। कोलार एपीएमसी के मुख्य भाव:\n${lines.join('\n')}\n\nकिसी अन्य मंडी (यशवंतपुर, मैसूरु, हुबली, बेलगावी, शिवमोग्गा) का भाव पूछें।`;
    return `All 6 Karnataka APMC Mandis are streaming live. Sample rates at Kolar APMC Mandi:\n${lines.join('\n')}\n\nAsk about a specific mandi (Kolar, Yeshwantpur, Mysuru, Hubballi, Belagavi, Shivamogga) or vegetable for full rates.`;
  }

  // 5. Default Helpful Greeting / Overview
  if (isKn) {
    return 'ನಮಸ್ಕಾರ! ನಾನು ಕೃಷಿಸೇತು ಸಹಾಯಕ. ನಾನು ನಿಮಗೆ ಈ ವಿಷಯಗಳಲ್ಲಿ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ:\n• ಕರ್ನಾಟಕದ ೬ ಎಪಿಎಂಸಿ ಮಂಡಿಗಳ ಲೈವ್ ತರಕಾರಿ ದರಗಳು (ಉದಾ: "ಕೋಲಾರ ಮಂಡಿ ದರ")\n• ಖರೀದಿಗೆ ಲಭ್ಯವಿರುವ ಸಾವಯವ ಮತ್ತು ತಾಜಾ ಬೆಳೆಗಳು\n• ನಿಮ್ಮ ಆರ್ಡರ್ ಸ್ಥಿತಿ (ಉದಾ: ORD-KA-9401)\n• ರೈತರ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಬೆಳೆ ಪ್ರಕಟಣೆ ಮತ್ತು RTC KYC ಮಾಹಿತಿ';
  }
  if (isHi) {
    return 'नमस्कार! मैं कृषिसेतु सहायक हूं। मैं आपकी मदद कर सकता हूं:\n• कर्नाटक की 6 एपीएमसी मंडियों के लाइव भाव\n• सीधे खेत से उपलब्ध ताज़ा और ऑर्गेनिक फसलें\n• आपके ऑर्डर की स्थिति (जैसे ORD-KA-9401)\n• किसान पोर्टल पर फसल जोड़ने और ज़ीरो ब्रोकरेज जानकारी';
  }
  return 'Namaskara! I am KrishiSetu Sahayak. I can help you right away with:\n• Live APMC vegetable prices across Kolar, Yeshwantpur, Mysuru, Hubballi, Belagavi & Shivamogga\n• Searching available organic & conventional farm listings\n• Checking order status (e.g. "Check ORD-KA-9401")\n• Farmer Portal listing, RTC KYC, and zero-brokerage dispatch help';
}
