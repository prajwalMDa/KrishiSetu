import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GoogleGenAI, Modality } from '@google/genai';
import {
  PhoneOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sprout,
  Send,
  Radio,
  Sparkles,
  X
} from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import {
  CALL_LANGUAGES,
  getCallLanguageMeta,
  float32ToPcm16Base64,
  base64Pcm16ToFloat32,
  downsampleFloat32,
  cleanTextForSpeech,
  pickBestBrowserVoice,
  getFallbackGreeting
} from '../utils/liveCallAudio';
import { useModalBehavior } from '../hooks/useModalBehavior';

const API_BASE = import.meta.env.VITE_API_URL || '';

function formatDuration(totalSec) {
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export const LiveCallModal = ({ isOpen, onClose, consumePrefetchedToken }) => {
  const { language, userName } = useApp();
  const [callLang, setCallLang] = useState(() =>
    language === 'kn' || language === 'hi' ? language : 'en'
  );
  const [callState, setCallState] = useState('connecting'); // connecting | listening | thinking | speaking | ended | error
  const [engineMode, setEngineMode] = useState('detecting'); // gemini-live | browser-voice
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [captions, setCaptions] = useState([]);
  const [manualText, setManualText] = useState('');
  const [statusError, setStatusError] = useState('');

  const pulseRingRef = useRef(null);
  const eqBarsRef = useRef([]);
  const lastUiPaintRef = useRef(0);

  const callLangRef = useRef(callLang);
  callLangRef.current = callLang;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const isSpeakerOnRef = useRef(isSpeakerOn);
  isSpeakerOnRef.current = isSpeakerOn;

  const sessionRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const micCtxRef = useRef(null);
  const processorRef = useRef(null);
  const playbackCtxRef = useRef(null);
  const nextPlayTimeRef = useRef(0);
  const playingSourcesRef = useRef(new Set());
  const recognitionRef = useRef(null);
  const abortControllerRef = useRef(null);
  const isAiSpeakingRef = useRef(false);
  const captionsEndRef = useRef(null);
  const chatHistoryRef = useRef([]);
  const activeRunIdRef = useRef(0);

  const appendCaption = useCallback((speaker, text) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    setCaptions((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker && Date.now() - last.ts < 8000 && clean.length < 180) {
        const merged = `${last.text} ${clean}`.replace(/\s+/g, ' ').trim();
        return [...prev.slice(0, -1), { ...last, text: merged, ts: Date.now() }];
      }
      return [...prev.slice(-14), { id: `${Date.now()}-${Math.random()}`, speaker, text: clean, ts: Date.now() }];
    });
  }, []);

  const stopQueuedAudio = useCallback(() => {
    for (const src of playingSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    playingSourcesRef.current.clear();
    if (playbackCtxRef.current) {
      nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    isAiSpeakingRef.current = false;
  }, []);

  const teardownCall = useCallback(() => {
    activeRunIdRef.current += 1;
    stopQueuedAudio();

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (micCtxRef.current) {
      micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (playbackCtxRef.current) {
      playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }
    if (sessionRef.current) {
      try {
        sessionRef.current.close();
      } catch {
        // ignore
      }
      sessionRef.current = null;
    }
    if (pulseRingRef.current) {
      pulseRingRef.current.style.transform = 'scale(1)';
    }
  }, [stopQueuedAudio]);

  const updateAudioMeterDom = useCallback((level) => {
    const now = performance.now();
    if (now - lastUiPaintRef.current < 80) return;
    lastUiPaintRef.current = now;
    if (pulseRingRef.current) {
      pulseRingRef.current.style.transform = `scale(${1 + level * 0.25})`;
    }
    const weights = [0.45, 0.85, 1.0, 0.65, 0.95, 0.7, 0.4];
    for (let i = 0; i < weights.length; i++) {
      const bar = eqBarsRef.current[i];
      if (!bar) continue;
      const h = Math.round(6 + 18 * weights[i] * Math.max(0.22, level));
      bar.style.height = `${h}px`;
    }
  }, []);

  const playSoftTone = useCallback((freqs = [440, 480], durationSec = 0.16) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!playbackCtxRef.current) {
        playbackCtxRef.current = new AudioCtx({ sampleRate: 24000 });
        nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
      }
      const ctx = playbackCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      gain.connect(ctx.destination);
      for (const f of freqs) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + durationSec);
      }
    } catch {
      // optional UI sound
    }
  }, []);

  const handleEndCall = useCallback(() => {
    teardownCall();
    setCallState('ended');
    onClose();
  }, [onClose, teardownCall]);

  useModalBehavior(isOpen, handleEndCall);

  useEffect(() => {
    if (captionsEndRef.current) {
      captionsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [captions]);

  useEffect(() => {
    if (!isOpen || callState === 'connecting' || callState === 'ended' || callState === 'error') {
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isOpen, callState]);

  const enqueuePcm24kAudio = useCallback((base64Data) => {
    if (!isSpeakerOnRef.current) return;
    if (!playbackCtxRef.current) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      playbackCtxRef.current = new AudioCtx({ sampleRate: 24000 });
      nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
    }
    const ctx = playbackCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const float32 = base64Pcm16ToFloat32(base64Data);
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime + 0.005, nextPlayTimeRef.current);
    nextPlayTimeRef.current = startAt + buffer.duration;
    playingSourcesRef.current.add(src);
    isAiSpeakingRef.current = true;
    setCallState('speaking');

    src.onended = () => {
      playingSourcesRef.current.delete(src);
      if (playingSourcesRef.current.size === 0) {
        isAiSpeakingRef.current = false;
        setCallState((prev) => (prev === 'speaking' ? 'listening' : prev));
      }
    };
    src.start(startAt);
  }, []);

  const speakBrowserQueue = useCallback((sentences, langCode, onDoneAll) => {
    if (!isSpeakerOnRef.current || typeof window === 'undefined' || !window.speechSynthesis) {
      onDoneAll?.();
      return;
    }
    const synth = window.speechSynthesis;
    const langMeta = getCallLanguageMeta(langCode);
    const voice = pickBestBrowserVoice(langCode);

    let index = 0;
    const speakNext = () => {
      if (index >= sentences.length) {
        isAiSpeakingRef.current = false;
        onDoneAll?.();
        return;
      }
      const phrase = cleanTextForSpeech(sentences[index++]);
      if (!phrase) {
        speakNext();
        return;
      }
      const utter = new SpeechSynthesisUtterance(phrase);
      utter.lang = voice?.lang || langMeta.bcp47;
      if (voice) utter.voice = voice;
      utter.rate = 1.02;
      utter.pitch = 1.0;
      isAiSpeakingRef.current = true;
      setCallState('speaking');
      utter.onend = speakNext;
      utter.onerror = speakNext;
      synth.speak(utter);
    };
    speakNext();
  }, []);

  const sendToStreamingChat = useCallback(async (userText, runId) => {
    const trimmed = String(userText || '').trim();
    if (!trimmed) return;

    appendCaption('You', trimmed);
    chatHistoryRef.current.push({
      id: `u-${Date.now()}`,
      role: 'user',
      parts: [{ type: 'text', text: trimmed }]
    });

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    stopQueuedAudio();
    setCallState('thinking');

    const ctrl = new AbortController();
    abortControllerRef.current = ctrl;

    try {
      const token = sessionStorage.getItem('lfmis_ka_token');
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          messages: chatHistoryRef.current,
          language: callLangRef.current
        }),
        signal: ctrl.signal
      });

      if (!res.ok || !res.body) {
        throw new Error('Unable to reach KrishiSetu assistant.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';
      let fullReply = '';
      let pendingSpeakBuffer = '';
      const queuedAudioSentences = [];
      let speakingChainActive = false;

      const kickSpeechQueue = () => {
        if (speakingChainActive || !isSpeakerOnRef.current || !window.speechSynthesis) return;
        const nextSentence = queuedAudioSentences.shift();
        if (!nextSentence) return;
        speakingChainActive = true;
        isAiSpeakingRef.current = true;
        setCallState('speaking');

        const langMeta = getCallLanguageMeta(callLangRef.current);
        const voice = pickBestBrowserVoice(callLangRef.current);
        const utter = new SpeechSynthesisUtterance(cleanTextForSpeech(nextSentence));
        utter.lang = voice?.lang || langMeta.bcp47;
        if (voice) utter.voice = voice;
        utter.rate = 1.02;
        utter.onend = () => {
          speakingChainActive = false;
          if (queuedAudioSentences.length > 0) {
            kickSpeechQueue();
          } else {
            isAiSpeakingRef.current = false;
            if (activeRunIdRef.current === runId) {
              setCallState('listening');
              if (recognitionRef.current && !isMutedRef.current) {
                try {
                  recognitionRef.current.start();
                } catch {
                  // already started
                }
              }
            }
          }
        };
        utter.onerror = utter.onend;
        window.speechSynthesis.speak(utter);
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (activeRunIdRef.current !== runId) return;

        sseBuffer += decoder.decode(value, { stream: true });
        const lines = sseBuffer.split('\n');
        sseBuffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr || payloadStr === '[DONE]') continue;
          try {
            const evt = JSON.parse(payloadStr);
            if (evt?.type === 'text-delta' && typeof evt.delta === 'string') {
              fullReply += evt.delta;
              pendingSpeakBuffer += evt.delta;
              const match = pendingSpeakBuffer.match(/^([\s\S]*?[.!?।\n]+)\s*([\s\S]*)$/);
              if (match && cleanTextForSpeech(match[1]).length > 4) {
                queuedAudioSentences.push(match[1]);
                pendingSpeakBuffer = match[2] || '';
                kickSpeechQueue();
              }
            }
          } catch {
            // ignore non-json SSE lines
          }
        }
      }

      if (cleanTextForSpeech(pendingSpeakBuffer)) {
        queuedAudioSentences.push(pendingSpeakBuffer);
        kickSpeechQueue();
      }

      if (fullReply.trim()) {
        appendCaption('KrishiSetu Care', cleanTextForSpeech(fullReply));
        chatHistoryRef.current.push({
          id: `a-${Date.now()}`,
          role: 'assistant',
          parts: [{ type: 'text', text: fullReply.trim() }]
        });
      }

      if (!speakingChainActive && queuedAudioSentences.length === 0) {
        setCallState('listening');
      }
    } catch (err) {
      if (err?.name !== 'AbortError' && activeRunIdRef.current === runId) {
        setCallState('listening');
      }
    }
  }, [appendCaption, stopQueuedAudio]);

  const startCallSession = useCallback(async (selectedLang) => {
    teardownCall();
    const runId = ++activeRunIdRef.current;
    setCallState('connecting');
    setStatusError('');
    setElapsedSec(0);
    setCaptions([]);
    chatHistoryRef.current = [];
    playSoftTone([440, 480], 0.18);

    const preFetched = consumePrefetchedToken?.(selectedLang);
    const tokenPromise = preFetched
      ? Promise.resolve(preFetched)
      : api.createLiveCallToken(selectedLang).catch(() => ({ available: false }));

    const micPromise =
      navigator.mediaDevices?.getUserMedia
        ? navigator.mediaDevices
            .getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
                channelCount: 1
              }
            })
            .catch((err) => ({ micError: err }))
        : Promise.resolve({ micError: new Error('Microphone not available') });

    const [tokenData, micResult] = await Promise.all([tokenPromise, micPromise]);
    if (activeRunIdRef.current !== runId) {
      if (micResult && !micResult.micError) {
        micResult.getTracks().forEach((t) => t.stop());
      }
      return;
    }

    // 1. Gemini Multimodal Live HD Audio Mode (~300-600ms native human voice)
    if (tokenData?.available && tokenData?.token) {
      if (micResult?.micError) {
        const err = micResult.micError;
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          setStatusError('Microphone access was blocked. Please allow mic permission in browser settings and retry.');
          setCallState('error');
          return;
        }
      } else {
        try {
          setEngineMode('gemini-live');
          const stream = micResult;
          mediaStreamRef.current = stream;

          const ai = new GoogleGenAI({
            apiKey: tokenData.token,
            httpOptions: { apiVersion: 'v1alpha' }
          });

          let micStreamingStarted = false;
          const beginMicStream = (activeSession) => {
            if (micStreamingStarted || activeRunIdRef.current !== runId) return;
            micStreamingStarted = true;

            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            const micCtx = new AudioCtx();
            micCtxRef.current = micCtx;
            const source = micCtx.createMediaStreamSource(stream);
            const processor = micCtx.createScriptProcessor(1024, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (e) => {
              const targetSession = sessionRef.current || activeSession;
              if (!targetSession || activeRunIdRef.current !== runId) return;
              const inputData = e.inputBuffer.getChannelData(0);

              if (isMutedRef.current) {
                updateAudioMeterDom(0);
                return;
              }

              let sum = 0;
              for (let i = 0; i < inputData.length; i++) {
                sum += Math.abs(inputData[i]);
              }
              updateAudioMeterDom(Math.min(1, (sum / inputData.length) * 9));

              const downsampled = downsampleFloat32(inputData, micCtx.sampleRate, 16000);
              const b64 = float32ToPcm16Base64(downsampled);
              try {
                targetSession.sendRealtimeInput({
                  media: {
                    data: b64,
                    mimeType: 'audio/pcm;rate=16000'
                  }
                });
              } catch {
                // ignore transient send errors
              }
            };

            source.connect(processor);
            processor.connect(micCtx.destination);
          };

          const session = await ai.live.connect({
            model: tokenData.model,
            config: tokenData.liveConfig,
            callbacks: {
              onmessage: (msg) => {
                if (activeRunIdRef.current !== runId) return;

                if (msg.serverContent?.interrupted) {
                  stopQueuedAudio();
                  setCallState('listening');
                }

                const parts = msg.serverContent?.modelTurn?.parts || [];
                for (const part of parts) {
                  if (part?.inlineData?.data && String(part.inlineData.mimeType || '').includes('audio/pcm')) {
                    enqueuePcm24kAudio(part.inlineData.data);
                  }
                }

                if (msg.serverContent?.inputTranscription?.text) {
                  appendCaption('You', msg.serverContent.inputTranscription.text);
                }
                if (msg.serverContent?.outputTranscription?.text) {
                  appendCaption('KrishiSetu Care', msg.serverContent.outputTranscription.text);
                }
              },
              onerror: (err) => {
                if (activeRunIdRef.current !== runId) return;
                setStatusError(err?.message || 'Live audio connection interrupted.');
                setCallState('error');
              },
              onclose: () => {
                if (activeRunIdRef.current === runId) {
                  setCallState((prev) => (prev === 'ended' ? prev : 'listening'));
                }
              }
            }
          });

          if (activeRunIdRef.current !== runId) {
            session.close();
            return;
          }

          sessionRef.current = session;
          playSoftTone([587.33, 880], 0.12);
          setCallState('listening');
          beginMicStream(session);

          const meta = getCallLanguageMeta(selectedLang);
          try {
            session.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: meta.greetingTrigger }] }],
              turnComplete: true
            });
          } catch {
            // ignore
          }
          return;
        } catch {
          // Fall through smoothly to browser neural voice if live socket fails
        }
      }
    }

    if (micResult && !micResult.micError) {
      micResult.getTracks().forEach((t) => t.stop());
    }

    // 2. Instant Streaming Browser Neural Voice Fallback (works immediately with 0 extra keys)
    setEngineMode('browser-voice');
    const langMeta = getCallLanguageMeta(selectedLang);
    const greeting = getFallbackGreeting(selectedLang);
    appendCaption('KrishiSetu Care', greeting);

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const startRecLoop = () => {
      if (!SpeechRec || activeRunIdRef.current !== runId || isMutedRef.current || isAiSpeakingRef.current) {
        return;
      }
      try {
        const rec = new SpeechRec();
        rec.lang = langMeta.bcp47;
        rec.interimResults = false;
        rec.continuous = false;

        rec.onresult = (event) => {
          const spoken = event.results?.[0]?.[0]?.transcript || '';
          if (spoken.trim() && activeRunIdRef.current === runId) {
            sendToStreamingChat(spoken, runId);
          }
        };
        rec.onend = () => {
          if (
            activeRunIdRef.current === runId &&
            !isMutedRef.current &&
            !isAiSpeakingRef.current &&
            recognitionRef.current === rec
          ) {
            setTimeout(() => {
              if (activeRunIdRef.current === runId && !isMutedRef.current && !isAiSpeakingRef.current) {
                try {
                  rec.start();
                } catch {
                  // ignore
                }
              }
            }, 180);
          }
        };
        rec.onerror = () => {};
        recognitionRef.current = rec;
        rec.start();
      } catch {
        // Ignore if mic isn't permitted; user can still use quick text box
      }
    };

    speakBrowserQueue([greeting], selectedLang, () => {
      if (activeRunIdRef.current === runId) {
        setCallState('listening');
        startRecLoop();
      }
    });
  }, [appendCaption, enqueuePcm24kAudio, sendToStreamingChat, speakBrowserQueue, stopQueuedAudio, teardownCall]);

  useEffect(() => {
    if (!isOpen) {
      teardownCall();
      return;
    }
    const defaultLang = language === 'kn' || language === 'hi' ? language : 'en';
    setCallLang(defaultLang);
    startCallSession(defaultLang);
    return () => teardownCall();
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSwitchLanguage = (nextLang) => {
    if (nextLang === callLang) return;
    setCallLang(nextLang);
    startCallSession(nextLang);
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (engineMode === 'browser-voice' && recognitionRef.current) {
      try {
        if (nextMuted) recognitionRef.current.stop();
        else if (!isAiSpeakingRef.current) recognitionRef.current.start();
      } catch {
        // ignore
      }
    }
  };

  const toggleSpeaker = () => {
    const nextOn = !isSpeakerOn;
    setIsSpeakerOn(nextOn);
    if (!nextOn) {
      stopQueuedAudio();
      if (callState === 'speaking') setCallState('listening');
    }
  };

  const handleManualSend = (e) => {
    e.preventDefault();
    const txt = manualText.trim();
    if (!txt) return;
    setManualText('');
    if (engineMode === 'gemini-live' && sessionRef.current) {
      appendCaption('You', txt);
      sessionRef.current.sendClientContent({
        turns: [{ role: 'user', parts: [{ text: txt }] }],
        turnComplete: true
      });
    } else {
      sendToStreamingChat(txt, activeRunIdRef.current);
    }
  };

  if (!isOpen) return null;

  const stateLabel =
    callState === 'connecting'
      ? 'Connecting to Kisan Care...'
      : callState === 'speaking'
        ? 'Advisor Speaking...'
        : callState === 'thinking'
          ? 'Checking live mandi & orders...'
          : callState === 'error'
            ? 'Connection Issue'
            : isMuted
              ? 'Microphone Muted'
              : 'Listening — Speak naturally';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="KrishiSetu Live Voice Support Call"
      className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
      style={{
        backgroundColor: 'rgba(6, 18, 12, 0.72)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        zIndex: 1120
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleEndCall();
      }}
    >
      <div
        className="w-100 text-white overflow-hidden shadow-lg border"
        style={{
          maxWidth: '410px',
          borderRadius: '28px',
          background: 'linear-gradient(165deg, #0d2b1c 0%, #07170f 65%, #040d08 100%)',
          borderColor: 'rgba(110, 231, 183, 0.25)'
        }}
      >
        {/* Top Call Bar */}
        <div className="px-4 pt-3 pb-2 d-flex align-items-center justify-content-between">
          <div className="d-flex align-items-center gap-2">
            <Radio size={14} className="text-success" />
            <span className="small fw-semibold text-uppercase" style={{ letterSpacing: '0.08em', color: '#86efac', fontSize: '0.7rem' }}>
              {engineMode === 'gemini-live' ? 'Gemini Live HD Audio' : 'Live Voice Helpline'}
            </span>
          </div>
          <div className="d-flex align-items-center gap-2">
            <span className="badge rounded-pill px-2 py-1" style={{ backgroundColor: 'rgba(255,255,255,0.1)', fontSize: '0.75rem', fontVariantNumeric: 'tabular-nums' }}>
              {formatDuration(elapsedSec)}
            </span>
            <button
              type="button"
              onClick={handleEndCall}
              className="btn btn-sm p-1 text-white-50 border-0 bg-transparent"
              aria-label="Close voice call popup"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Language Pills: English | हिन्दी | ಕನ್ನಡ */}
        <div className="px-4 pt-1 pb-2 d-flex justify-content-center gap-2">
          {CALL_LANGUAGES.map((lang) => {
            const active = callLang === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleSwitchLanguage(lang.code)}
                className="btn btn-sm rounded-pill px-3 py-1 fw-semibold"
                style={{
                  fontSize: '0.76rem',
                  backgroundColor: active ? '#10b981' : 'rgba(255,255,255,0.08)',
                  color: active ? '#042312' : '#d1fae5',
                  border: active ? '1px solid #34d399' : '1px solid rgba(255,255,255,0.14)'
                }}
              >
                {lang.label}
              </button>
            );
          })}
        </div>

        {/* Caller Avatar & Live Audio Pulse */}
        <div className="px-4 pt-3 pb-3 text-center">
          <div className="position-relative d-inline-flex align-items-center justify-content-center mb-3" style={{ width: '104px', height: '104px' }}>
            <div
              ref={pulseRingRef}
              className={`position-absolute rounded-circle ${callState === 'speaking' || callState === 'listening' ? 'call-pulse-ring' : ''}`}
              style={{
                inset: 0,
                background: callState === 'speaking' ? 'rgba(52, 211, 153, 0.24)' : 'rgba(16, 185, 129, 0.14)',
                transition: 'transform 100ms ease'
              }}
            />
            <div
              className="rounded-circle d-flex align-items-center justify-content-center shadow-lg position-relative"
              style={{
                width: '80px',
                height: '80px',
                background: 'linear-gradient(145deg, #166534, #065f46)',
                border: '2px solid rgba(110, 231, 183, 0.55)'
              }}
            >
              <Sprout size={36} className="text-white" />
              <span
                className="position-absolute bottom-0 end-0 rounded-circle d-flex align-items-center justify-content-center"
                style={{ width: '24px', height: '24px', backgroundColor: '#10b981', border: '2px solid #07170f' }}
              >
                <Sparkles size={12} className="text-white" />
              </span>
            </div>
          </div>

          <h5 className="fw-bold mb-1">KrishiSetu Kisan Sahayak</h5>
          <div className="small mb-3" style={{ color: '#a7f3d0' }}>
            {userName ? `Speaking with ${userName.split(' ')[0]} • ` : ''}
            {stateLabel}
          </div>

          {/* 7-Bar Live Voice Equalizer */}
          <div className="d-flex align-items-center justify-content-center gap-1" style={{ height: '26px' }}>
            {[0.45, 0.85, 1.0, 0.65, 0.95, 0.7, 0.4].map((weight, idx) => {
              const activeHeight =
                callState === 'speaking'
                  ? Math.round(10 + 14 * weight)
                  : callState === 'listening' && !isMuted
                    ? Math.round(7 + 10 * weight)
                    : 5;
              return (
                <span
                  key={idx}
                  ref={(el) => {
                    eqBarsRef.current[idx] = el;
                  }}
                  className="rounded-pill"
                  style={{
                    width: '4px',
                    height: `${activeHeight}px`,
                    backgroundColor: callState === 'speaking' ? '#34d399' : '#6ee7b7',
                    opacity: callState === 'connecting' || isMuted ? 0.35 : 0.95,
                    transition: 'height 100ms ease'
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Live Captions & Status Area */}
        <div className="px-3 pb-2">
          {statusError ? (
            <div className="alert alert-danger py-2 px-3 small mb-2 text-start">
              {statusError}
            </div>
          ) : (
            <div
              className="rounded-4 p-3 overflow-auto small"
              style={{
                height: '132px',
                backgroundColor: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.1)'
              }}
            >
              {captions.length === 0 ? (
                <div className="text-center text-white-50 py-4">
                  Live English, हिन्दी & ಕನ್ನಡ captions appear here...
                </div>
              ) : (
                <div className="d-flex flex-column gap-2">
                  {captions.map((c) => (
                    <div key={c.id} style={{ lineHeight: 1.4 }}>
                      <strong style={{ color: c.speaker === 'You' ? '#fde68a' : '#6ee7b7' }}>
                        {c.speaker}:{' '}
                      </strong>
                      <span className="text-white text-opacity-90">{c.text}</span>
                    </div>
                  ))}
                  <div ref={captionsEndRef} />
                </div>
              )}
            </div>
          )}

          {/* Optional Quick-Ask / Silent Input */}
          <form onSubmit={handleManualSend} className="d-flex gap-2 mt-2">
            <input
              type="text"
              className="form-control form-control-sm text-white border-0"
              style={{ backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: '999px' }}
              placeholder="Or type a question mid-call..."
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
            />
            <button
              type="submit"
              className="btn btn-sm rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
              style={{ width: '34px', height: '34px', backgroundColor: '#10b981', color: '#042312' }}
              aria-label="Send message during call"
            >
              <Send size={14} />
            </button>
          </form>
        </div>

        {/* Classic Phone Call Controls */}
        <div
          className="px-4 py-3 mt-1 d-flex align-items-center justify-content-around"
          style={{ backgroundColor: 'rgba(0, 0, 0, 0.28)', borderTop: '1px solid rgba(255,255,255,0.08)' }}
        >
          <div className="text-center">
            <button
              type="button"
              onClick={toggleMute}
              className="btn rounded-circle d-inline-flex align-items-center justify-content-center"
              style={{
                width: '52px',
                height: '52px',
                backgroundColor: isMuted ? '#fef3c7' : 'rgba(255,255,255,0.12)',
                color: isMuted ? '#92400e' : '#ffffff',
                border: '1px solid rgba(255,255,255,0.16)'
              }}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {isMuted ? <MicOff size={22} /> : <Mic size={22} />}
            </button>
            <div className="mt-1 text-white-50" style={{ fontSize: '0.7rem' }}>
              {isMuted ? 'Unmute' : 'Mute'}
            </div>
          </div>

          <div className="text-center">
            <button
              type="button"
              onClick={handleEndCall}
              className="btn rounded-circle d-inline-flex align-items-center justify-content-center shadow-lg"
              style={{
                width: '62px',
                height: '62px',
                backgroundColor: '#dc2626',
                color: '#ffffff',
                border: '2px solid rgba(254, 202, 202, 0.35)'
              }}
              aria-label="End call"
            >
              <PhoneOff size={25} />
            </button>
            <div className="mt-1 text-white-50" style={{ fontSize: '0.7rem' }}>
              End Call
            </div>
          </div>

          <div className="text-center">
            <button
              type="button"
              onClick={toggleSpeaker}
              className="btn rounded-circle d-inline-flex align-items-center justify-content-center"
              style={{
                width: '52px',
                height: '52px',
                backgroundColor: !isSpeakerOn ? '#fee2e2' : 'rgba(255,255,255,0.12)',
                color: !isSpeakerOn ? '#991b1b' : '#ffffff',
                border: '1px solid rgba(255,255,255,0.16)'
              }}
              aria-label={isSpeakerOn ? 'Turn speaker off' : 'Turn speaker on'}
            >
              {isSpeakerOn ? <Volume2 size={22} /> : <VolumeX size={22} />}
            </button>
            <div className="mt-1 text-white-50" style={{ fontSize: '0.7rem' }}>
              {isSpeakerOn ? 'Speaker' : 'Audio Off'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
