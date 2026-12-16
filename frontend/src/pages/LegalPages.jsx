import React from 'react';
import { Link } from 'react-router-dom';
import { Shield, FileText, ArrowLeft, PhoneCall, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';

const LEGAL_CONTENT = {
  en: {
    lastUpdated: 'Effective Date: December 17, 2026',
    backHome: 'Back to Home',
    supportPrompt: 'Questions regarding these policies? Email krishisetu.helpdesk@gmail.com or call 1800-425-3553.',
    privacy: {
      title: 'Privacy Policy',
      badge: 'KRISHISETU DATA & FARMER PRIVACY',
      lead: 'KrishiSetu Karnataka respects the privacy of every grower and household buyer. We collect only the minimum operational details required to execute transparent direct farm trades.',
      switchLabel: 'Read Terms & Conditions',
      switchTo: '/terms',
      sections: [
        {
          heading: '1. Information We Collect',
          points: [
            'Account Profile: Your legal name, email address or phone number, locality/taluk, and selected marketplace profile.',
            'Grower Verification: Optional Bhoomi / RTC land parcel survey identifiers submitted by farmers to verify direct producer status.',
            'Order & Fulfillment Details: Delivery recipient name, contact phone, delivery address or pickup hub selection, and cancellation audit logs.',
            'Market & Assistant Interactions: Queries submitted to KrishiSetu AI Sahayak for live mandi rate lookups and produce discovery.',
          ],
        },
        {
          heading: '2. How Your Data Is Used',
          points: [
            'Coordinating direct crop reservations, farm-gate pickups, and doorstep dispatches across Karnataka.',
            'Displaying verified grower provenance on crop listings while protecting private login credentials via salted bcrypt hashing.',
            'Maintaining accurate live stock counts during order placement and atomic stock restoration when orders are cancelled.',
            'Providing real-time order notifications and WebSocket inventory synchronization across active sessions.',
          ],
        },
        {
          heading: '3. Zero Data Resale & Minimal Sharing',
          points: [
            'KrishiSetu never sells farmer or buyer contact lists to brokers, third-party advertisers, or credit agencies.',
            'Only the contact details necessary to complete handover (pickup location or delivery recipient details) are visible between the specific buyer and seller of an active order.',
          ],
        },
        {
          heading: '4. Security & Storage',
          points: [
            'Session tokens are scoped per browser tab so switching or signing in does not leak credentials across separate sessions.',
            'Passwords are stored exclusively as cryptographic hashes, and all transactional stock updates execute within atomic SQLite transactions.',
          ],
        },
        {
          heading: '5. Your Rights & Account Control',
          points: [
            'You may archive your crop listings, cancel open pre-dispatch orders, or request account updates or removal by writing to krishisetu.helpdesk@gmail.com.',
          ],
        },
      ],
    },
    terms: {
      title: 'Terms & Conditions',
      badge: 'DIRECT AGRI-TRADING TERMS',
      lead: 'By registering or placing direct harvest orders on KrishiSetu Karnataka, growers and buyers agree to these fair-trade terms designed to protect agricultural producers and consumers alike.',
      switchLabel: 'Read Privacy Policy',
      switchTo: '/privacy',
      sections: [
        {
          heading: '1. Platform Purpose & Zero Commission',
          points: [
            'KrishiSetu operates as a direct digital bridge connecting Karnataka growers with households and commercial buyers.',
            'There is ₹0 auction brokerage or intermediary deduction on listed crop prices — 100% of produce proceeds belong to the grower.',
          ],
        },
        {
          heading: '2. Grower Listings & Harvest Accuracy',
          points: [
            'Producers must list genuine harvest batches with truthful crop varieties, farming practice (Organic / Conventional), unit weights, harvest dates, and live available stock.',
            'Accounts may buy crops from other producers and publish their own harvests, but users cannot purchase their own listed harvest batch.',
          ],
        },
        {
          heading: '3. Orders, Dispatch & Cancellation Policy',
          points: [
            'Placed orders start in Pending state until confirmed by the grower for packing and dispatch.',
            'Either the buyer or seller may cancel an order while it is Pending or Confirmed & Packing by selecting a cancellation reason; reserved stock is immediately restored to the listing.',
            'Once an order is marked Dispatched / Completed, cancellation is locked to preserve completed fulfillment records.',
          ],
        },
        {
          heading: '4. Direct Settlement & APMC Reference',
          points: [
            'Settlement occurs via direct UPI QR or Cash upon handover (or pickup at the grower gate) as selected during checkout.',
            'Live Mandi Radar rates reflect regional Karnataka APMC benchmark telemetry for informational reference and fair price discovery.',
          ],
        },
        {
          heading: '5. Acceptable Use',
          points: [
            'Users must not post misleading produce listings, falsified RTC details, abusive content, or automated scraping/tampering against API endpoints.',
          ],
        },
      ],
    },
  },
  kn: {
    lastUpdated: 'ಜಾರಿಯಾದ ದಿನಾಂಕ: ಡಿಸೆಂಬರ್ 17, 2026',
    backHome: 'ಮುಖಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ',
    supportPrompt: 'ಈ ನೀತಿಗಳ ಕುರಿತು ಪ್ರಶ್ನೆಗಳಿವೆಯೇ? krishisetu.helpdesk@gmail.com ಗೆ ಇಮೇಲ್ ಮಾಡಿ.',
    privacy: {
      title: 'ಗೌಪ್ಯತಾ ನೀತಿ (Privacy Policy)',
      badge: 'ಕೃಷಿಸೇತು ಡೇಟಾ ಮತ್ತು ರೈತರ ಗೌಪ್ಯತೆ',
      lead: 'ಕೃಷಿಸೇತು ಕರ್ನಾಟಕವು ಪ್ರತಿಯೊಬ್ಬ ರೈತ ಮತ್ತು ಗ್ರಾಹಕರ ಖಾಸಗಿ ಮಾಹಿತಿಯನ್ನು ಗೌರವಿಸುತ್ತದೆ. ನೇರ ಕೃಷಿ ವ್ಯಾಪಾರವನ್ನು ಪಾರದರ್ಶಕವಾಗಿ ನಿರ್ವಹಿಸಲು ಅಗತ್ಯವಿರುವ ಕನಿಷ್ಠ ಮಾಹಿತಿಯನ್ನು ಮಾತ್ರ ಸಂಗ್ರಹಿಸಲಾಗುತ್ತದೆ.',
      switchLabel: 'ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳನ್ನು ಓದಿ',
      switchTo: '/terms',
      sections: [
        {
          heading: '೧. ನಾವು ಸಂಗ್ರಹಿಸುವ ಮಾಹಿತಿ',
          points: [
            'ಖಾತೆ ವಿವರಗಳು: ನಿಮ್ಮ ಹೆಸರು, ಇಮೇಲ್ ಅಥವಾ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಮತ್ತು ತಾಲೂಕು / ಪ್ರದೇಶ.',
            'ರೈತರ ಪರಿಶೀಲನೆ: ನೈಜ ಬೆಳೆಗಾರರನ್ನು ದೃಢೀಕರಿಸಲು ರೈತರು ನೀಡುವ ಐಚ್ಛಿಕ ಭೂಮಿ / ಆರ್.ಟಿ.ಸಿ (RTC) ಸರ್ವೆ ಸಂಖ್ಯೆ.',
            'ಆರ್ಡರ್ ಮತ್ತು ಸಾಗಣೆ ವಿವರಗಳು: ಪಡೆಯುವವರ ಹೆಸರು, ಸಂಪರ್ಕ ಫೋನ್ ಸಂಖ್ಯೆ, ಸಾಗಣೆ ವಿಳಾಸ ಮತ್ತು ಆರ್ಡರ್ ರದ್ದತಿ ಕಾರಣಗಳು.',
            'ಸಹಾಯಕ ಪ್ರಶ್ನೆಗಳು: ಮಂಡಿ ದರಗಳು ಮತ್ತು ಬೆಳೆಗಳ ಮಾಹಿತಿಗಾಗಿ ಕೃಷಿಸೇತು AI ಸಹಾಯಕಕ್ಕೆ ಕೇಳುವ ಪ್ರಶ್ನೆಗಳು.',
          ],
        },
        {
          heading: '೨. ಮಾಹಿತಿಯ ಬಳಕೆ',
          points: [
            'ಕರ್ನಾಟಕದಾದ್ಯಂತ ನೇರ ಬೆಳೆ ಕಾಯ್ದಿರಿಸುವಿಕೆ, ತೋಟದಿಂದ ಸಂಗ್ರಹ ಮತ್ತು ಮನೆ ಬಾಗಿಲಿಗೆ ಸಾಗಣೆ ಸಂಯೋಜನೆ.',
            'ಬೆಳೆ ಪಟ್ಟಿಗಳಲ್ಲಿ ದೃಢೀಕೃತ ರೈತರ ವಿವರ ತೋರಿಸುವುದು ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಸುರಕ್ಷಿತ ಎನ್‌ಕ್ರಿಪ್ಶನ್ ಮೂಲಕ ರಕ್ಷಿಸುವುದು.',
            'ಆರ್ಡರ್ ರದ್ದುಗೊಳಿಸಿದ ತಕ್ಷಣ ಕಾಯ್ದಿರಿಸಿದ ಬೆಳೆಯ ದಾಸ್ತಾನನ್ನು ರೈತರ ಲಭ್ಯ ದಾಸ್ತಾನಿಗೆ ಮರುಹೊಂದಿಸುವುದು.',
          ],
        },
        {
          heading: '೩. ಶೂನ್ಯ ಡೇಟಾ ಮಾರಾಟ',
          points: [
            'ಕೃಷಿಸೇತು ರೈತರ ಅಥವಾ ಗ್ರಾಹಕರ ಸಂಪರ್ಕ ಮಾಹಿತಿಯನ್ನು ಯಾವುದೇ ದಲ್ಲಾಳಿಗಳಿಗೆ ಅಥವಾ ಜಾಹೀರಾತು ಸಂಸ್ಥೆಗಳಿಗೆ ಮಾರಾಟ ಮಾಡುವುದಿಲ್ಲ.',
            'ಸಕ್ರಿಯ ಆರ್ಡರ್ ಪೂರೈಸಲು ಅಗತ್ಯವಿರುವ ಸಂಪರ್ಕ ಮತ್ತು ವಿಳಾಸ ಮಾಹಿತಿಯನ್ನು ಮಾತ್ರ ಸಂಬಂಧಿತ ಖರೀದಿದಾರ ಮತ್ತು ಮಾರಾಟಗಾರರ ನಡುವೆ ಹಂಚಿಕೊಳ್ಳಲಾಗುತ್ತದೆ.',
          ],
        },
        {
          heading: '೪. ಸುರಕ್ಷತೆ ಮತ್ತು ಹಕ್ಕುಗಳು',
          points: [
            'ನಿಮ್ಮ ಬೆಳೆ ಪಟ್ಟಿಗಳನ್ನು ಯಾವುದೇ ಸಮಯದಲ್ಲಿ ನಿರ್ವಹಿಸಬಹುದು ಅಥವಾ ಅಳಿಸಬಹುದು. ಸಹಾಯಕ್ಕಾಗಿ krishisetu.helpdesk@gmail.com ಸಂಪರ್ಕಿಸಿ.',
          ],
        },
      ],
    },
    terms: {
      title: 'ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳು (Terms & Conditions)',
      badge: 'ನೇರ ಕೃಷಿ ವ್ಯಾಪಾರ ನಿಯಮಗಳು',
      lead: 'ಕೃಷಿಸೇತು ಕರ್ನಾಟಕದಲ್ಲಿ ನೋಂದಾಯಿಸುವ ಅಥವಾ ನೇರ ಬೆಳೆ ಆರ್ಡರ್ ಮಾಡುವ ಮೂಲಕ, ರೈತರು ಮತ್ತು ಗ್ರಾಹಕರು ಈ ನ್ಯಾಯಯುತ ವ್ಯಾಪಾರ ನಿಯಮಗಳಿಗೆ ಒಪ್ಪುತ್ತಾರೆ.',
      switchLabel: 'ಗೌಪ್ಯತಾ ನೀತಿಯನ್ನು ಓದಿ',
      switchTo: '/privacy',
      sections: [
        {
          heading: '೧. ವೇದಿಕೆಯ ಉದ್ದೇಶ ಮತ್ತು ಶೂನ್ಯ ಕಮಿಷನ್',
          points: [
            'ಕೃಷಿಸೇತು ಕರ್ನಾಟಕದ ರೈತರನ್ನು ನೇರವಾಗಿ ಗ್ರಾಹಕರು ಮತ್ತು ವ್ಯಾಪಾರಿಗಳೊಂದಿಗೆ ಸಂಪರ್ಕಿಸುವ ಡಿಜಿಟಲ್ ವೇದಿಕೆಯಾಗಿದೆ.',
            'ಪಟ್ಟಿ ಮಾಡಿದ ಬೆಳೆ ದರದ ಮೇಲೆ ಯಾವುದೇ ಮಧ್ಯವರ್ತಿ ದಲ್ಲಾಳಿ ಕಮಿಷನ್ (₹0) ಇರುವುದಿಲ್ಲ.',
          ],
        },
        {
          heading: '೨. ಬೆಳೆ ಪಟ್ಟಿ ಮತ್ತು ಗುಣಮಟ್ಟದ ನಿಖರತೆ',
          points: [
            'ರೈತರು ತಾಜಾ ಬೆಳೆಯ ಹೆಸರು, ಕೃಷಿ ವಿಧಾನ (ಸಾವಯವ / ಸಾಮಾನ್ಯ), ದರ, ಕೊಯ್ಲು ದಿನಾಂಕ ಮತ್ತು ಲಭ್ಯ ದಾಸ್ತಾನನ್ನು ನಿಖರವಾಗಿ ನಮೂದಿಸಬೇಕು.',
            'ಬಳಕೆದಾರರು ಇತರ ರೈತರಿಂದ ಬೆಳೆ ಖರೀದಿಸಬಹುದು ಮತ್ತು ತಮ್ಮ ಬೆಳೆ ಮಾರಾಟ ಮಾಡಬಹುದು; ಆದರೆ ಸ್ವಂತ ಪಟ್ಟಿ ಮಾಡಿದ ಬೆಳೆಯನ್ನು ತಾವೇ ಖರೀದಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.',
          ],
        },
        {
          heading: '೩. ಆರ್ಡರ್ ದೃಢೀಕರಣ ಮತ್ತು ರದ್ದತಿ ನೀತಿ',
          points: [
            'ಆರ್ಡರ್‌ಗಳು ರೈತರು ದೃಢೀಕರಿಸುವವರೆಗೆ "ಬಾಕಿ ಇದೆ (Pending)" ಸ್ಥಿತಿಯಲ್ಲಿರುತ್ತವೆ.',
            'ಆರ್ಡರ್ ಬಾಕಿ ಇರುವಾಗ ಅಥವಾ ದೃಢಪಟ್ಟ ಹಂತದಲ್ಲಿ ಖರೀದಿದಾರರು ಅಥವಾ ಮಾರಾಟಗಾರರು ಕಾರಣ ನೀಡಿ ರದ್ದುಗೊಳಿಸಬಹುದು; ಆಗ ದಾಸ್ತಾನು ತಕ್ಷಣ ರೈತರ ಪಟ್ಟಿಗೆ ಮರಳುತ್ತದೆ.',
            'ಒಮ್ಮೆ ಆರ್ಡರ್ "ರವಾನಿಸಲಾಗಿದೆ (Dispatched)" ಎಂದು ಗುರುತಿಸಿದ ನಂತರ ರದ್ದುಗೊಳಿಸಲು ಸಾಧ್ಯವಿರುವುದಿಲ್ಲ.',
          ],
        },
        {
          heading: '೪. ನೇರ ಪಾವತಿ ಮತ್ತು ಎಪಿಎಂಸಿ ಮಾರ್ಗದರ್ಶಿ',
          points: [
            'ಹಸ್ತಾಂತರದ ಸಮಯದಲ್ಲಿ ನೇರ ಯುಪಿಐ (UPI QR) ಅಥವಾ ನಗದು ಮೂಲಕ ಪಾವತಿ ಮಾಡಲಾಗುತ್ತದೆ.',
            'ನೇರ ಮಂಡಿ ರೇಡಾರ್ ದರಗಳು ನ್ಯಾಯಯುತ ಬೆಲೆ ಮಾಹಿತಿಗಾಗಿ ಕರ್ನಾಟಕ ಎಪಿಎಂಸಿ ಪ್ರಾಂಗಣಗಳ ದರಗಳನ್ನು ತೋರಿಸುತ್ತವೆ.',
          ],
        },
      ],
    },
  },
};

const LegalDocumentView = ({ type }) => {
  const { language } = useApp();
  const locale = LEGAL_CONTENT[language] || LEGAL_CONTENT.en;
  const doc = locale[type];
  const Icon = type === 'privacy' ? Shield : FileText;

  return (
    <div className="container py-4 py-md-5">
      <div className="glass-panel p-4 p-md-5 mx-auto shadow-lg" style={{ maxWidth: '860px' }}>
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <span className="badge rounded-pill px-3 py-2 text-success bg-success bg-opacity-10 border border-success border-opacity-25 small fw-bold">
            {doc.badge}
          </span>
          <span className="small text-muted">{locale.lastUpdated}</span>
        </div>

        <h1 className="h2 fw-bold mb-2 d-flex align-items-center gap-2" style={{ color: 'var(--color-primary-dark)' }}>
          <Icon size={26} className="text-success flex-shrink-0" />
          <span>{doc.title}</span>
        </h1>
        <p className="lead text-secondary mb-4" style={{ fontSize: '1.02rem', lineHeight: '1.65' }}>
          {doc.lead}
        </p>

        <div className="d-flex flex-column gap-3 mb-4">
          {doc.sections.map((section) => (
            <section key={section.heading} className="glass-card p-3 p-md-4 border">
              <h2 className="h6 fw-bold mb-2" style={{ color: 'var(--color-primary-dark)' }}>
                {section.heading}
              </h2>
              <ul className="list-unstyled mb-0 d-flex flex-column gap-2 small text-secondary">
                {section.points.map((point) => (
                  <li key={point} className="d-flex align-items-start gap-2">
                    <CheckCircle2 size={15} className="text-success flex-shrink-0 mt-1" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="p-3 rounded-3 border bg-success bg-opacity-10 d-flex flex-wrap align-items-center justify-content-between gap-3 small">
          <div className="d-flex align-items-center gap-2 fw-semibold" style={{ color: 'var(--color-primary-dark)' }}>
            <PhoneCall size={16} className="text-success flex-shrink-0" />
            <span>{locale.supportPrompt}</span>
          </div>
          <div className="d-flex flex-wrap gap-2">
            <Link to={doc.switchTo} className="btn btn-sm btn-glass-outline">
              {doc.switchLabel}
            </Link>
            <Link to="/" className="btn btn-sm btn-glass-primary d-inline-flex align-items-center gap-1">
              <ArrowLeft size={14} /> {locale.backHome}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PrivacyPolicyPage = () => <LegalDocumentView type="privacy" />;
export const TermsPage = () => <LegalDocumentView type="terms" />;
