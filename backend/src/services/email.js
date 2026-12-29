import nodemailer from 'nodemailer';

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isEmailAddress(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function getGmailCredentials() {
  const pass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  const user = (process.env.GMAIL_USER || (pass ? 'krishisetu.helpdesk@gmail.com' : '')).trim();
  return { user, pass, configured: Boolean(user && pass) };
}

/**
 * Wraps transactional email content in KrishiSetu's clean Style 1 emerald header & footer.
 */
export function wrapStyle1EmailLayout({
  preheader = '',
  headerTag = 'NOTIFICATION',
  badge = 'KRISHISETU KARNATAKA',
  badgeBg = '#dcfce7',
  badgeColor = '#166534',
  title = '',
  intro = '',
  bodyHtml = '',
  ctaLabel = 'Open KrishiSetu Orders',
  ctaUrl = 'https://krishi-setu-jet.vercel.app/orders'
}) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#142017;">
  ${
    preheader
      ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>`
      : ''
  }
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f2;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #d1e7d8;">
          <!-- Branded Emerald Header -->
          <tr>
            <td style="background-color:#14532d;background-image:linear-gradient(135deg,#0f3d21 0%,#15803d 100%);padding:22px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <table role="presentation" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="width:38px;height:38px;background-color:#ffffff;border-radius:10px;text-align:center;vertical-align:middle;font-weight:900;font-size:15px;color:#15803d;letter-spacing:-0.5px;">
                          KS
                        </td>
                        <td style="padding-left:12px;vertical-align:middle;">
                          <div style="color:#ffffff;font-size:19px;font-weight:800;letter-spacing:-0.3px;line-height:1.15;">
                            KrishiSetu
                          </div>
                          <div style="color:#bbf7d0;font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;margin-top:2px;">
                            Karnataka Agri Network
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <span style="display:inline-block;padding:4px 10px;background-color:rgba(255,255,255,0.14);border:1px solid rgba(187,247,208,0.35);border-radius:999px;color:#ecfdf5;font-size:10px;font-weight:700;letter-spacing:0.6px;">
                      ${escapeHtml(headerTag)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:26px 28px 22px;">
              <div style="display:inline-block;padding:4px 10px;background-color:${badgeBg};color:${badgeColor};border-radius:999px;font-size:11px;font-weight:700;letter-spacing:0.5px;margin-bottom:12px;">
                ${escapeHtml(badge)}
              </div>
              <h1 style="margin:0 0 10px;font-size:21px;font-weight:800;color:#0f2e1c;line-height:1.25;">
                ${escapeHtml(title)}
              </h1>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">
                ${intro}
              </p>

              ${bodyHtml}

              ${
                ctaLabel && ctaUrl
                  ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:20px;">
                      <tr>
                        <td align="center">
                          <a href="${escapeHtml(ctaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:11px 22px;background-color:#15803d;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;border-radius:9px;">
                            ${escapeHtml(ctaLabel)} &rarr;
                          </a>
                        </td>
                      </tr>
                    </table>`
                  : ''
              }
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#f8faf9;border-top:1px solid #e2ece5;padding:16px 28px;text-align:center;">
              <div style="font-size:12px;font-weight:600;color:#1e5235;margin-bottom:4px;">
                KrishiSetu Karnataka &bull; 0% Brokerage Direct Farm Market
              </div>
              <div style="font-size:11px;color:#64748b;line-height:1.5;">
                Helpdesk: <a href="mailto:krishisetu.helpdesk@gmail.com" style="color:#15803d;text-decoration:none;font-weight:600;">krishisetu.helpdesk@gmail.com</a> &bull; Toll-Free: 1800-425-3553
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Builds the Style 1 HTML & plain-text OTP email.
 */
export function buildOtpEmailTemplate({ code, purpose }) {
  const meta =
    purpose === 'signup'
      ? {
          badge: 'NEW ACCOUNT VERIFICATION',
          title: 'Verify your KrishiSetu account',
          action: 'complete your new KrishiSetu Karnataka registration',
          subject: `${code} is your KrishiSetu registration OTP`
        }
      : purpose === 'reset'
        ? {
            badge: 'PASSWORD RESET SECURITY',
            title: 'Reset your password',
            action: 'confirm your KrishiSetu password reset request',
            subject: `${code} is your KrishiSetu password reset OTP`
          }
        : {
            badge: 'ONE-TIME SIGN IN CODE',
            title: 'Sign in to KrishiSetu',
            action: 'sign in to your KrishiSetu Karnataka account',
            subject: `${code} is your KrishiSetu sign-in code`
          };

  const text = `KrishiSetu Karnataka — ${meta.title}\n\nYour 6-digit verification code to ${meta.action}: ${code}\n\nThis code expires in 5 minutes. Never share this OTP with anyone.\nHelpdesk: krishisetu.helpdesk@gmail.com | https://krishi-setu-jet.vercel.app`;

  const bodyHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f0fdf4;border:1.5px solid #86efac;border-radius:14px;margin-bottom:18px;">
      <tr>
        <td style="padding:22px 16px;text-align:center;">
          <div style="font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#15803d;margin-bottom:8px;">
            Your Verification Code
          </div>
          <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:36px;font-weight:800;letter-spacing:10px;color:#0f3d21;padding-left:10px;line-height:1.2;">
            ${escapeHtml(code)}
          </div>
          <div style="margin-top:10px;font-size:12px;color:#166534;font-weight:600;">
            Valid for 5 minutes &bull; Single-use only
          </div>
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;">
      <tr>
        <td style="padding:12px 14px;font-size:12px;line-height:1.5;color:#78350f;">
          <strong>Security notice:</strong> Never share this OTP with anyone. KrishiSetu staff will never call, SMS, or email asking for this code.
        </td>
      </tr>
    </table>`;

  const html = wrapStyle1EmailLayout({
    preheader: `Your KrishiSetu 6-digit OTP is ${code}. Valid for 5 minutes.`,
    headerTag: 'OTP SECURITY',
    badge: meta.badge,
    title: meta.title,
    intro: `Namaskara! Enter the 6-digit verification code below to ${meta.action}.`,
    bodyHtml,
    ctaLabel: 'Return to KrishiSetu Login',
    ctaUrl: 'https://krishi-setu-jet.vercel.app/login'
  });

  return { subject: meta.subject, text, html };
}

/**
 * Sends a transactional email via Gmail SMTP. Silently skips in unit tests or if credentials are absent.
 */
export async function sendKrishiSetuEmail({ to, subject, text, html, throwOnFailure = false }) {
  const recipient = String(to || '').trim();
  if (!isEmailAddress(recipient)) {
    return { sent: false, reason: 'invalid_email' };
  }

  const isTestHarness = process.env.DB_PATH === ':memory:' || process.env.NODE_ENV === 'test';
  if (isTestHarness) {
    return { sent: false, skipped: true, reason: 'test_harness' };
  }

  const { user, pass, configured } = getGmailCredentials();
  if (!configured) {
    return { sent: false, reason: 'unconfigured' };
  }

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 7000
    });

    await transporter.sendMail({
      from: `KrishiSetu Karnataka <${user}>`,
      to: recipient,
      subject,
      text,
      html
    });
    return { sent: true };
  } catch (err) {
    if (throwOnFailure) throw err;
    console.error('Email delivery failed:', err?.message || err);
    return { sent: false, error: err?.message || 'send_failed' };
  }
}

/**
 * Sends Order Confirmed email when an order is placed or confirmed by the farmer.
 */
export async function sendOrderConfirmedEmail({
  to,
  customerName,
  orders = [],
  fulfillment = 'delivery',
  customerAddress = '',
  stage = 'placed'
}) {
  if (!isEmailAddress(to) || !Array.isArray(orders) || orders.length === 0) {
    return { sent: false };
  }

  const primaryId = orders[0].orderId;
  const totalInr = orders.reduce((sum, o) => sum + Number(o.totalPrice || 0), 0);
  const deliveryFee = stage === 'placed' && fulfillment !== 'pickup' ? 50 : 0;
  const grandTotal = totalInr + deliveryFee;

  const isSellerConfirm = stage === 'confirmed';
  const subject = isSellerConfirm
    ? `Order Confirmed by Grower: ${primaryId} — KrishiSetu Karnataka`
    : `Order Confirmed: ${primaryId} (₹${grandTotal.toFixed(2)}) — KrishiSetu`;

  const rowsHtml = orders
    .map(
      (o) => `
      <tr>
        <td style="padding:9px 8px;border-bottom:1px solid #e2ece5;font-size:13px;font-weight:600;color:#0f2e1c;">${escapeHtml(o.cropName)}</td>
        <td style="padding:9px 8px;border-bottom:1px solid #e2ece5;font-size:13px;color:#475569;">${escapeHtml(o.quantity)} ${escapeHtml(o.unit)}</td>
        <td style="padding:9px 8px;border-bottom:1px solid #e2ece5;font-size:13px;font-weight:700;color:#15803d;text-align:right;">&#8377;${Number(o.totalPrice || 0).toFixed(2)}</td>
      </tr>`
    )
    .join('');

  const bodyHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8faf9;border:1px solid #d1e7d8;border-radius:12px;margin-bottom:16px;">
      <tr>
        <td style="padding:14px 16px;font-size:13px;line-height:1.6;">
          <div><strong>Order Reference:</strong> ${escapeHtml(orders.map((o) => o.orderId).join(', '))}</div>
          <div><strong>Fulfillment:</strong> ${escapeHtml(fulfillment === 'pickup' ? 'Self Farm Gate Pickup' : 'Karnataka Cluster Delivery')}</div>
          ${customerAddress ? `<div><strong>Destination:</strong> ${escapeHtml(customerAddress)}</div>` : ''}
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-bottom:14px;">
      <thead>
        <tr style="background-color:#f0fdf4;">
          <th style="padding:8px;text-align:left;font-size:11px;text-transform:uppercase;color:#166534;">Produce</th>
          <th style="padding:8px;text-align:left;font-size:11px;text-transform:uppercase;color:#166534;">Qty</th>
          <th style="padding:8px;text-align:right;font-size:11px;text-transform:uppercase;color:#166534;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        ${
          deliveryFee > 0
            ? `<tr>
                <td style="padding:8px;border-bottom:1px solid #e2ece5;font-size:13px;color:#475569;">Karnataka Cluster Delivery</td>
                <td style="padding:8px;border-bottom:1px solid #e2ece5;font-size:13px;color:#475569;">1</td>
                <td style="padding:8px;border-bottom:1px solid #e2ece5;font-size:13px;font-weight:600;color:#475569;text-align:right;">&#8377;50.00</td>
              </tr>`
            : ''
        }
      </tbody>
    </table>
    <div style="text-align:right;font-size:16px;font-weight:800;color:#15803d;">
      Total: &#8377;${grandTotal.toFixed(2)}
    </div>`;

  const text = `KrishiSetu Karnataka — ${
    isSellerConfirm ? 'Order Confirmed & Packing' : 'Order Confirmed'
  }\nOrder Ref: ${orders.map((o) => o.orderId).join(', ')}\nTotal: Rs. ${grandTotal.toFixed(
    2
  )}\nTrack orders: https://krishi-setu-jet.vercel.app/orders`;

  const html = wrapStyle1EmailLayout({
    preheader: `Order ${primaryId} confirmed (₹${grandTotal.toFixed(2)}).`,
    headerTag: 'ORDER CONFIRMED',
    badge: isSellerConfirm ? 'GROWER CONFIRMED & PACKING' : 'ORDER CONFIRMED',
    title: isSellerConfirm ? `Order ${primaryId} is being packed!` : 'Your KrishiSetu Order is Confirmed!',
    intro: `Namaskara ${escapeHtml(customerName || 'Customer')}, ${
      isSellerConfirm
        ? 'the Karnataka grower has confirmed your order and started preparing your fresh produce batch.'
        : 'thank you for ordering directly from verified Karnataka growers with 0% brokerage.'
    }`,
    bodyHtml,
    ctaLabel: 'Track Order & View Invoice',
    ctaUrl: 'https://krishi-setu-jet.vercel.app/orders'
  });

  return sendKrishiSetuEmail({ to, subject, text, html });
}

/**
 * Sends a Razorpay Payment Slip / Official Receipt email once payment is verified & captured.
 */
export async function sendPaymentSlipEmail({
  to,
  customerName,
  orders = [],
  totalPaidInr = null,
  razorpayOrderId = '',
  razorpayPaymentId = ''
}) {
  if (!isEmailAddress(to) || !Array.isArray(orders) || orders.length === 0) {
    return { sent: false };
  }

  const orderRefs = orders.map((o) => o.orderId).join(', ');
  const itemsSum = orders.reduce((sum, o) => sum + Number(o.totalPrice || 0), 0);
  const amountPaid = Number(totalPaidInr ?? itemsSum);

  const subject = `Razorpay Payment Slip: ₹${amountPaid.toFixed(2)} Paid (${orderRefs}) — KrishiSetu`;

  const rowsHtml = orders
    .map(
      (o) => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #e2ece5;font-size:13px;color:#0f2e1c;">${escapeHtml(o.cropName)} (${escapeHtml(o.quantity)} ${escapeHtml(o.unit)})</td>
        <td style="padding:8px;border-bottom:1px solid #e2ece5;font-size:13px;font-weight:700;color:#15803d;text-align:right;">&#8377;${Number(o.totalPrice || 0).toFixed(2)}</td>
      </tr>`
    )
    .join('');

  const deliveryExtra = amountPaid - itemsSum;

  const bodyHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f0fdf4;border:1.5px solid #86efac;border-radius:14px;margin-bottom:18px;">
      <tr>
        <td style="padding:18px 16px;text-align:center;">
          <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#15803d;margin-bottom:4px;">
            Amount Paid via Razorpay
          </div>
          <div style="font-size:30px;font-weight:800;color:#0f3d21;">
            &#8377;${amountPaid.toFixed(2)}
          </div>
          <div style="margin-top:4px;font-size:12px;color:#166534;font-weight:600;">
            Status: PAID &bull; Direct Farm Settlement (0% Brokerage)
          </div>
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8faf9;border:1px solid #d1e7d8;border-radius:10px;margin-bottom:16px;">
      <tr>
        <td style="padding:12px 14px;font-size:12px;line-height:1.7;color:#334155;">
          <div><strong>Order Reference:</strong> ${escapeHtml(orderRefs)}</div>
          ${razorpayPaymentId ? `<div><strong>Razorpay Payment ID:</strong> <code>${escapeHtml(razorpayPaymentId)}</code></div>` : ''}
          ${razorpayOrderId ? `<div><strong>Razorpay Order ID:</strong> <code>${escapeHtml(razorpayOrderId)}</code></div>` : ''}
          <div><strong>Paid By:</strong> ${escapeHtml(customerName || 'KrishiSetu Buyer')}</div>
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
      <tbody>
        ${rowsHtml}
        ${
          deliveryExtra > 0.5
            ? `<tr>
                <td style="padding:8px;border-bottom:1px solid #e2ece5;font-size:13px;color:#475569;">Karnataka Delivery Fee</td>
                <td style="padding:8px;border-bottom:1px solid #e2ece5;font-size:13px;font-weight:600;color:#475569;text-align:right;">&#8377;${deliveryExtra.toFixed(2)}</td>
              </tr>`
            : ''
        }
      </tbody>
    </table>`;

  const text = `KrishiSetu x Razorpay Payment Receipt\nOrder Ref: ${orderRefs}\nAmount Paid: Rs. ${amountPaid.toFixed(
    2
  )}\nRazorpay Payment ID: ${razorpayPaymentId}\nRazorpay Order ID: ${razorpayOrderId}\nView invoice: https://krishi-setu-jet.vercel.app/orders`;

  const html = wrapStyle1EmailLayout({
    preheader: `Payment receipt for ₹${amountPaid.toFixed(2)} (${razorpayPaymentId || orderRefs}).`,
    headerTag: 'PAYMENT RECEIPT',
    badge: 'RAZORPAY PAYMENT SLIP',
    title: 'Payment Received Successfully',
    intro: `Namaskara ${escapeHtml(customerName || 'Customer')}, here is your official Razorpay payment slip for your KrishiSetu order.`,
    bodyHtml,
    ctaLabel: 'Open Printable Invoice',
    ctaUrl: 'https://krishi-setu-jet.vercel.app/orders'
  });

  return sendKrishiSetuEmail({ to, subject, text, html });
}

/**
 * Sends Refund Successful email once Razorpay confirms the refund status as 'processed'.
 */
export async function sendRefundSuccessEmail({ to, order }) {
  if (!isEmailAddress(to) || !order) {
    return { sent: false };
  }

  const refundAmt = Number(order.refundAmount ?? order.totalPrice ?? 0);
  const subject = `Refund Successful: ₹${refundAmt.toFixed(2)} (${order.orderId}) — KrishiSetu`;

  const bodyHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f0fdf4;border:1.5px solid #86efac;border-radius:14px;margin-bottom:18px;">
      <tr>
        <td style="padding:18px 16px;text-align:center;">
          <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#15803d;margin-bottom:4px;">
            Refund Processed by Razorpay
          </div>
          <div style="font-size:30px;font-weight:800;color:#0f3d21;">
            &#8377;${refundAmt.toFixed(2)}
          </div>
          <div style="margin-top:6px;font-size:12px;color:#166534;font-weight:600;">
            Credited back to your original payment method
          </div>
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8faf9;border:1px solid #d1e7d8;border-radius:10px;">
      <tr>
        <td style="padding:14px 16px;font-size:13px;line-height:1.7;color:#334155;">
          <div><strong>Order Reference:</strong> ${escapeHtml(order.orderId)}</div>
          <div><strong>Produce:</strong> ${escapeHtml(order.cropName)} (${escapeHtml(order.quantity)} ${escapeHtml(order.unit)})</div>
          ${order.refundId ? `<div><strong>Razorpay Refund ID:</strong> <code>${escapeHtml(order.refundId)}</code></div>` : ''}
          ${order.razorpayPaymentId ? `<div><strong>Original Payment ID:</strong> <code>${escapeHtml(order.razorpayPaymentId)}</code></div>` : ''}
          <div><strong>Refund Status:</strong> <strong style="color:#15803d;">Processed</strong></div>
        </td>
      </tr>
    </table>`;

  const text = `KrishiSetu Karnataka — Refund Successful\nYour refund of Rs. ${refundAmt.toFixed(
    2
  )} for order ${order.orderId} has been processed by Razorpay.\nRefund ID: ${order.refundId || ''}\nOriginal Payment ID: ${
    order.razorpayPaymentId || ''
  }`;

  const html = wrapStyle1EmailLayout({
    preheader: `Your refund of ₹${refundAmt.toFixed(2)} for ${order.orderId} has been processed.`,
    headerTag: 'REFUND PROCESSED',
    badge: 'REFUND SUCCESSFUL',
    title: 'Your Refund Is Processed',
    intro: `Namaskara ${escapeHtml(order.customerName || 'Customer')}, Razorpay has completed processing the refund for your cancelled KrishiSetu order. Depending on your bank/UPI app, the balance reflects shortly.`,
    bodyHtml,
    ctaLabel: 'View Order Details',
    ctaUrl: 'https://krishi-setu-jet.vercel.app/orders'
  });

  return sendKrishiSetuEmail({ to, subject, text, html });
}
