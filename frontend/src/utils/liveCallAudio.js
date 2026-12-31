/**
 * PCM 16kHz / 24kHz audio encoding helpers and natural browser voice selection
 * for English, Hindi, and Kannada live voice calls.
 */

export const CALL_LANGUAGES = [
  { code: 'en', label: 'English', bcp47: 'en-IN', greetingTrigger: 'Greet the caller warmly in Indian English in one short friendly sentence as KrishiSetu Kisan Sahayak and ask how you can help them today.' },
  { code: 'hi', label: 'हिन्दी', bcp47: 'hi-IN', greetingTrigger: 'Greet the caller warmly in natural conversational Hindi in one short friendly sentence as KrishiSetu Kisan Sahayak and ask how you can help them today.' },
  { code: 'kn', label: 'ಕನ್ನಡ', bcp47: 'kn-IN', greetingTrigger: 'Greet the caller warmly in natural conversational Kannada in one short friendly sentence as KrishiSetu Kisan Sahayak and ask how you can help them today.' }
];

export function getCallLanguageMeta(code = 'en') {
  return CALL_LANGUAGES.find((l) => l.code === code) || CALL_LANGUAGES[0];
}

export function float32ToPcm16Base64(float32Array) {
  const int16 = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64Pcm16ToFloat32(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export function downsampleFloat32(buffer, inputSampleRate, targetSampleRate = 16000) {
  if (inputSampleRate === targetSampleRate) return buffer;
  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

export function cleanTextForSpeech(raw = '') {
  return String(raw)
    .replace(/\*\*/g, '')
    .replace(/[•▪►]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function pickBestBrowserVoice(langCode = 'en') {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return null;

  const targetPrefix = langCode === 'hi' ? 'hi' : langCode === 'kn' ? 'kn' : 'en';
  const indianBcp = langCode === 'hi' ? 'hi-in' : langCode === 'kn' ? 'kn-in' : 'en-in';

  const scored = voices.map((v) => {
    const name = (v.name || '').toLowerCase();
    const vLang = (v.lang || '').toLowerCase();
    let score = 0;
    if (vLang === indianBcp) score += 60;
    else if (vLang.startsWith(targetPrefix)) score += 35;
    else if (targetPrefix === 'en' && vLang.startsWith('en')) score += 20;
    else score -= 50;

    if (name.includes('natural') || name.includes('neural')) score += 45;
    if (name.includes('google')) score += 35;
    if (name.includes('microsoft')) score += 20;
    if (name.includes('neerja') || name.includes('swara') || name.includes('sapna')) score += 18;
    if (name.includes('india')) score += 12;
    return { voice: v, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.score > 0 ? scored[0].voice : null;
}

export function getFallbackGreeting(langCode = 'en') {
  if (langCode === 'kn') {
    return 'ನಮಸ್ಕಾರ! ಕೃಷಿಸೇತು ಕಿಸಾನ್ ಸಹಾಯವಾಣಿಗೆ ಸ್ವಾಗತ. ಬೆಳೆ ಬೆಲೆ, ಮಾರಾಟ ಅಥವಾ ಆರ್ಡರ್ ಬಗ್ಗೆ ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?';
  }
  if (langCode === 'hi') {
    return 'नमस्कार! कृषिसेतु किसान हेल्पलाइन में आपका स्वागत है। मंडी भाव, फसल बिक्री या ऑर्डर के बारे में मैं आपकी क्या मदद कर सकती हूं?';
  }
  return 'Namaskara! Welcome to KrishiSetu Kisan Care. How can I help you with crop prices, selling harvests, or tracking orders today?';
}
