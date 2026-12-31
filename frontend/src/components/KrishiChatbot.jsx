import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { MessageSquare, X, Send, Square, Sparkles, RotateCcw, AlertTriangle, CheckCircle2, Phone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api/client';
import { LiveCallModal } from './LiveCallModal';

const API_BASE = import.meta.env.VITE_API_URL || '';

export const KrishiChatbot = () => {
  const { language, theme, t } = useApp();
  const [isOpen, setIsOpen] = useState(false);
  const [callOpen, setCallOpen] = useState(false);
  const [input, setInput] = useState('');
  const [gatewayConfigured, setGatewayConfigured] = useState(true);
  const prefetchedLiveTokenRef = useRef(null);
  const prefetchPromiseRef = useRef(null);
  const messagesEndRef = useRef(null);
  const languageRef = useRef(language);
  languageRef.current = language;

  const warmLiveToken = (langOverride) => {
    const langCode = langOverride || (languageRef.current === 'kn' || languageRef.current === 'hi' ? languageRef.current : 'en');
    const cached = prefetchedLiveTokenRef.current;
    if (cached && cached.lang === langCode && Date.now() - cached.ts < 80_000) {
      return prefetchPromiseRef.current || Promise.resolve(cached.data);
    }
    if (prefetchPromiseRef.current) return prefetchPromiseRef.current;

    const p = api
      .createLiveCallToken(langCode)
      .then((data) => {
        if (data?.available && data?.token) {
          prefetchedLiveTokenRef.current = { lang: langCode, ts: Date.now(), data };
        }
        return data;
      })
      .catch(() => null)
      .finally(() => {
        prefetchPromiseRef.current = null;
      });
    prefetchPromiseRef.current = p;
    return p;
  };

  const consumePrefetchedToken = (langCode) => {
    const cached = prefetchedLiveTokenRef.current;
    if (cached && cached.lang === langCode && Date.now() - cached.ts < 80_000) {
      prefetchedLiveTokenRef.current = null;
      return cached.data;
    }
    return null;
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      warmLiveToken();
    }, 1200);
    return () => clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: `${API_BASE}/api/chat`,
        headers: () => {
          const token = sessionStorage.getItem('lfmis_ka_token');
          return token ? { Authorization: `Bearer ${token}` } : {};
        },
        body: () => ({
          language: languageRef.current,
        }),
      }),
    []
  );

  const { messages, sendMessage, status, error, stop, setMessages } = useChat({
    transport,
  });

  const isBusy = status === 'streaming' || status === 'submitted';

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    api.chatStatus()
      .then((res) => {
        if (active && typeof res.configured === 'boolean') {
          setGatewayConfigured(res.configured);
        }
      })
      .catch(() => {
        // Ignore transient status check errors
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, status]);

  const handleFormSubmit = (e) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isBusy) return;
    sendMessage({ text: trimmed });
    setInput('');
  };

  const handleQuickPrompt = (promptText) => {
    if (isBusy) return;
    sendMessage({ text: promptText });
  };

  const getToolLabel = (partType) => {
    if (partType === 'tool-getMandiPrices') return t.chatToolMandi;
    if (partType === 'tool-searchMarketplaceListings') return t.chatToolProducts;
    if (partType === 'tool-checkOrderStatus') return t.chatToolOrders;
    return null;
  };

  const quickPrompts = [t.chatPrompt1, t.chatPrompt2, t.chatPrompt3, t.chatPrompt4];

  return (
    <div className="position-fixed bottom-0 end-0 p-3 p-md-4" style={{ zIndex: 1080 }}>
      {isOpen && (
        <div
          className="glass-panel shadow-lg d-flex flex-column mb-3 overflow-hidden"
          style={{
            width: 'min(380px, calc(100vw - 2rem))',
            height: 'min(520px, calc(100vh - 6.5rem))',
            borderRadius: '18px',
            backdropFilter: 'blur(22px)',
            WebkitBackdropFilter: 'blur(22px)',
          }}
          role="dialog"
          aria-label={t.chatTitle}
        >
          {/* Chat Header */}
          <div
            className="p-3 d-flex align-items-center justify-content-between border-bottom"
            style={{
              background:
                theme === 'dark'
                  ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.22), rgba(15, 23, 42, 0.9))'
                  : 'linear-gradient(135deg, rgba(30, 82, 53, 0.95), rgba(22, 64, 40, 0.95))',
              color: '#ffffff',
              borderColor: 'rgba(255, 255, 255, 0.14)',
            }}
          >
            <div className="d-flex align-items-center gap-2 overflow-hidden">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                style={{
                  width: 34,
                  height: 34,
                  background: 'rgba(255, 255, 255, 0.16)',
                }}
              >
                <Sparkles size={17} className="text-warning" />
              </div>
              <div className="overflow-hidden">
                <div className="fw-bold text-truncate" style={{ fontSize: '0.94rem' }}>
                  {t.chatTitle}
                </div>
                <div className="text-white-50 text-truncate" style={{ fontSize: '0.73rem' }}>
                  {t.chatSubtitle}
                </div>
              </div>
            </div>

            <div className="d-flex align-items-center gap-1 flex-shrink-0">
              <button
                type="button"
                className="btn btn-sm rounded-pill d-inline-flex align-items-center gap-1 px-2 py-1 fw-semibold border-0"
                style={{ backgroundColor: '#10b981', color: '#042312', fontSize: '0.75rem' }}
                title="Start Live Voice Call"
                onClick={() => {
                  setIsOpen(false);
                  setCallOpen(true);
                }}
              >
                <Phone size={13} />
                <span>Call</span>
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm p-1 text-white-50 border-0 bg-transparent"
                  title={t.chatClearBtn}
                  onClick={() => setMessages([])}
                >
                  <RotateCcw size={16} />
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm p-1 text-white border-0 bg-transparent"
                aria-label="Close chatbot"
                onClick={() => setIsOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-grow-1 p-3 overflow-auto d-flex flex-column gap-2" style={{ fontSize: '0.88rem' }}>
            {!gatewayConfigured && (
              <div
                className="p-2 rounded-3 small d-flex align-items-start gap-2"
                style={{
                  background: 'rgba(245, 158, 11, 0.16)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                }}
              >
                <AlertTriangle size={16} className="text-warning flex-shrink-0 mt-1" />
                <span>{t.chatMissingKeyNotice}</span>
              </div>
            )}

            {messages.length === 0 ? (
              <div className="d-flex flex-column gap-2 my-auto">
                <div className="glass-card p-3 small" style={{ lineHeight: 1.5 }}>
                  {t.chatWelcome}
                </div>
                <div className="d-flex flex-column gap-1 mt-1">
                  {quickPrompts.map((promptText) => (
                    <button
                      key={promptText}
                      type="button"
                      className="btn btn-sm btn-glass-outline text-start py-2 px-3"
                      style={{ fontSize: '0.8rem' }}
                      onClick={() => handleQuickPrompt(promptText)}
                    >
                      {promptText}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) => {
                const isUser = message.role === 'user';
                const parts = Array.isArray(message.parts) ? message.parts : [];
                return (
                  <div
                    key={message.id}
                    className={`d-flex flex-column ${isUser ? 'align-items-end' : 'align-items-start'}`}
                  >
                    <div
                      className={`px-3 py-2 rounded-3 ${isUser ? 'text-white' : 'glass-card'}`}
                      style={{
                        maxWidth: '88%',
                        whiteSpace: 'pre-wrap',
                        lineHeight: 1.48,
                        background: isUser
                          ? 'linear-gradient(135deg, #1e5235, #164028)'
                          : undefined,
                      }}
                    >
                      {parts.map((part, idx) => {
                        if (part.type === 'text') {
                          return <span key={idx}>{part.text}</span>;
                        }
                        if (typeof part.type === 'string' && part.type.startsWith('tool-')) {
                          const label = getToolLabel(part.type);
                          if (!label) return null;
                          return (
                            <div
                              key={idx}
                              className="d-flex align-items-center gap-1 small text-success fw-semibold mb-1"
                              style={{ fontSize: '0.74rem' }}
                            >
                              <CheckCircle2 size={12} />
                              <span>{label}</span>
                            </div>
                          );
                        }
                        return null;
                      })}
                    </div>
                  </div>
                );
              })
            )}

            {status === 'submitted' && (
              <div className="align-self-start glass-card px-3 py-2 small text-muted">
                ...
              </div>
            )}

            {error && (
              <div className="alert alert-danger py-2 px-3 small mb-0">
                {error.message || 'Unable to connect to KrishiSetu AI assistant.'}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={handleFormSubmit}
            className="p-2 border-top d-flex align-items-center gap-2"
            style={{ borderColor: 'rgba(0, 0, 0, 0.08)' }}
          >
            <input
              type="text"
              className="form-control form-control-sm glass-input flex-grow-1"
              placeholder={t.chatPlaceholder}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isBusy}
            />
            {isBusy ? (
              <button
                type="button"
                className="btn btn-sm btn-outline-danger d-flex align-items-center justify-content-center"
                style={{ width: 34, height: 34, borderRadius: '10px' }}
                onClick={stop}
                title="Stop"
              >
                <Square size={14} />
              </button>
            ) : (
              <button
                type="submit"
                className="btn btn-sm btn-glass-primary d-flex align-items-center justify-content-center p-0"
                style={{ width: 34, height: 34, borderRadius: '10px' }}
                disabled={!input.trim()}
                title="Send"
              >
                <Send size={15} />
              </button>
            )}
          </form>
        </div>
      )}

      {/* Floating Action Buttons: Live Call + Chat */}
      <div className="d-flex align-items-center gap-2 ms-auto justify-content-end">
        <button
          type="button"
          onMouseEnter={() => warmLiveToken()}
          onTouchStart={() => warmLiveToken()}
          onClick={() => {
            setIsOpen(false);
            setCallOpen(true);
          }}
          className="btn rounded-pill shadow-lg d-flex align-items-center gap-2 px-3 py-2 fw-semibold border"
          style={{
            backgroundColor: '#064e3b',
            color: '#ecfdf5',
            borderColor: 'rgba(110, 231, 183, 0.45)',
            fontSize: '0.86rem'
          }}
          aria-label="Call Kisan Sahayak"
        >
          <Phone size={17} className="text-success-emphasis" style={{ color: '#6ee7b7' }} />
          <span className="d-none d-sm-inline">Live Call</span>
        </button>

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="btn btn-glass-primary rounded-pill shadow-lg d-flex align-items-center gap-2 px-3 py-2"
          aria-expanded={isOpen}
          aria-label={t.chatTitle}
        >
          {isOpen ? <X size={18} /> : <MessageSquare size={18} />}
          <span className="fw-semibold d-none d-sm-inline" style={{ fontSize: '0.88rem' }}>
            {t.chatTitle}
          </span>
        </button>
      </div>

      <LiveCallModal
        isOpen={callOpen}
        onClose={() => {
          setCallOpen(false);
          setTimeout(() => warmLiveToken(), 500);
        }}
        consumePrefetchedToken={consumePrefetchedToken}
      />
    </div>
  );
};
