import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ShoppingBag,
  ChevronRight,
  ArrowLeft,
  ArrowRight,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Send,
  Sparkles,
  History,
  X,
  Zap,
  AlertCircle,
  Keyboard,
  Wand2,
} from 'lucide-react';
import { PerfumeItem, CollectionCategoryKey } from '../data/perfumes';
import masterBottleTransparent from '../assets/images/sinki_master_bottle_transparent.png';
import modalDailyFreshImg from '../assets/images/modal_daily_fresh_1794664133211.webp';
import modalProfessionalImg from '../assets/images/modal_professional_1794664134621.webp';
import modalAttractionImg from '../assets/images/modal_attraction_1794664138728.webp';
import modalLuxuryImg from '../assets/images/modal_luxury_1794664135245.webp';
import modalViralHitsImg from '../assets/images/modal_viral_hits_1794664135877.webp';
import modalNewTrendingImg from '../assets/images/modal_new_trending_1794664138504.webp';
import { LuxuryThemeId } from '../utils/themeStorage';
import { CATEGORY_ARTWORK, CATEGORY_VISUAL_STYLE, Category3DIcon } from './CollectionScreen';
import {
  checkMinskiProfanity,
  checkMinskiOffTopic,
  MINSKI_PROFANITY_RESPONSES,
  MINSKI_OFF_TOPIC_RESPONSES,
  resolveMinskiRecommendation,
  speakMinskiVoice,
  stopMinskiVoice,
  MINSKI_VOICE_VOLUME,
  MinskiRecommendationResult,
  evaluateMinskiConsultation,
} from '../utils/minskiEngine';

interface AromaMatchScreenProps {
  onBackToHome: () => void;
  onNavigateToOrder: (perfume: { name: string; category?: string; pricePerMl?: number }) => void;
  onShowToast: (msg: string) => void;
  perfumes?: PerfumeItem[];
  top11Photos?: Record<string, string>;
  masterFlaconPhoto?: string | null;
  isActiveTab?: boolean;
  themeId?: LuxuryThemeId | string;
}

const MODAL_CATEGORY_BACKDROP: Record<CollectionCategoryKey, string> = {
  daily_fresh: modalDailyFreshImg,
  professional: modalProfessionalImg,
  attraction: modalAttractionImg,
  luxury: modalLuxuryImg,
  viral_hits: modalViralHitsImg,
  new_trending: modalNewTrendingImg,
};

const RESULT_CATEGORY_AURA: Record<
  CollectionCategoryKey,
  { glow: string; objectPos: string; accentText: string }
> = {
  daily_fresh: {
    glow: 'radial-gradient(85% 80% at 85% 75%, rgba(56, 189, 248, 0.24) 0%, rgba(16, 185, 129, 0.14) 48%, transparent 82%)',
    objectPos: 'object-[82%_75%]',
    accentText: 'text-sky-200',
  },
  professional: {
    glow: 'radial-gradient(85% 80% at 85% 70%, rgba(167, 243, 208, 0.18) 0%, rgba(16, 185, 129, 0.12) 48%, transparent 82%)',
    objectPos: 'object-[84%_70%]',
    accentText: 'text-[#D8F3E4]',
  },
  attraction: {
    glow: 'radial-gradient(85% 80% at 82% 72%, rgba(244, 63, 94, 0.24) 0%, rgba(16, 185, 129, 0.12) 48%, transparent 82%)',
    objectPos: 'object-[78%_68%]',
    accentText: 'text-rose-200',
  },
  luxury: {
    glow: 'radial-gradient(85% 80% at 85% 72%, rgba(184, 245, 208, 0.22) 0%, rgba(16, 185, 129, 0.14) 48%, transparent 82%)',
    objectPos: 'object-[84%_72%]',
    accentText: 'text-[#E6FAF0]',
  },
  viral_hits: {
    glow: 'radial-gradient(85% 80% at 85% 72%, rgba(167, 243, 208, 0.20) 0%, rgba(16, 185, 129, 0.12) 48%, transparent 82%)',
    objectPos: 'object-[84%_72%]',
    accentText: 'text-[#CFFAEA]',
  },
  new_trending: {
    glow: 'radial-gradient(85% 80% at 85% 75%, rgba(163, 230, 53, 0.22) 0%, rgba(16, 185, 129, 0.14) 48%, transparent 82%)',
    objectPos: 'object-[84%_76%]',
    accentText: 'text-lime-200',
  },
};

const FLOATING_CARD_STYLE: React.CSSProperties = {
  background:
    'linear-gradient(155deg, rgba(4, 15, 9, 0.72) 0%, rgba(4, 15, 9, 0.46) 60%, rgba(4, 15, 9, 0.24) 100%)',
  boxShadow:
    '0 12px 28px -8px rgba(0, 0, 0, 0.56), inset 0 1px 0 0 rgba(255, 255, 255, 0.20)',
};

function resolveMatchCategoryKey(
  match: MinskiRecommendationResult | null,
  items: PerfumeItem[]
): CollectionCategoryKey {
  if (!match) return 'luxury';
  const matchedItem = items.find(
    (p) => p.name.trim().toLowerCase() === match.perfumeName.trim().toLowerCase()
  );
  if (matchedItem?.collectionCategories && matchedItem.collectionCategories.length > 0) {
    return matchedItem.collectionCategories[0];
  }
  const combined = `${match.categoryLabel || ''} ${match.accords || ''}`.toLowerCase();
  if (combined.includes('segar') || combined.includes('fresh') || combined.includes('citrus') || combined.includes('aquatic')) {
    return 'daily_fresh';
  }
  if (combined.includes('kantor') || combined.includes('wood') || combined.includes('leather') || combined.includes('professional')) {
    return 'professional';
  }
  if (combined.includes('kencan') || combined.includes('rose') || combined.includes('floral') || combined.includes('attraction')) {
    return 'attraction';
  }
  if (combined.includes('viral') || combined.includes('rempah') || combined.includes('gourmand')) {
    return 'viral_hits';
  }
  if (combined.includes('baru') || combined.includes('trending')) {
    return 'new_trending';
  }
  return 'luxury';
}

const DEFAULT_MINSKI_GREETING =
  'Hai Kak! Kenalin, aku MinSKI. Mau aroma segar atau manis mewah yang bikin si dia nempel terus? Ceritain wangi impianmu yuk!';

// Audio Processing Helper: Linear-interpolated resample down to 16kHz (eliminates box-average aliasing)
function resampleTo16k(inputData: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === 16000) return inputData;
  const ratio = inputSampleRate / 16000;
  const newLength = Math.max(1, Math.round(inputData.length / ratio));
  const result = new Float32Array(newLength);
  const lastIdx = inputData.length - 1;
  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = inputData[idx] ?? 0;
    const s1 = idx < lastIdx ? inputData[idx + 1] : s0;
    result[i] = s0 + frac * (s1 - s0);
  }
  return result;
}

// Continuous-phase linear resampler for fallback AudioBufferSourceNode path
function resampleLinearToContextRate(
  inputData: Float32Array,
  inputRate: number,
  outputRate: number,
  prevSampleRef: React.MutableRefObject<number>
): Float32Array {
  if (inputData.length === 0) return inputData;
  if (inputRate === outputRate) {
    prevSampleRef.current = inputData[inputData.length - 1];
    return inputData;
  }
  const ratio = inputRate / outputRate;
  const outLength = Math.max(1, Math.round(inputData.length / ratio));
  const out = new Float32Array(outLength);
  const lastIdx = inputData.length - 1;
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = idx === 0 && pos < 0.5 ? prevSampleRef.current : (inputData[idx] ?? 0);
    const s1 = idx < lastIdx ? inputData[idx + 1] : inputData[lastIdx];
    out[i] = s0 + frac * (s1 - s0);
  }
  prevSampleRef.current = inputData[lastIdx];
  return out;
}

// Continuous Ring-Buffer AudioWorkletProcessor (eliminates chunk-boundary crackles & main-thread jitter)
const MINSKI_PCM_WORKLET_CODE = `
class MinskiPcmStreamProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.capacity = 24000 * 14; // ~14s circular buffer
    this.ring = new Float32Array(this.capacity);
    this.writePos = 0;
    this.readPos = 0;
    this.available = 0;
    this.inputRate = 24000;
    this.started = false;
    this.lastOut = 0;
    this.gain = 0.58;
    this.fadeSamples = 0;
    this.port.onmessage = (e) => {
      const msg = e.data;
      if (!msg) return;
      if (msg.type === 'clear') {
        this.writePos = 0;
        this.readPos = 0;
        this.available = 0;
        this.started = false;
        this.lastOut = 0;
        this.port.postMessage({ type: 'state', playing: false });
        return;
      }
      if (msg.type === 'gain' && typeof msg.value === 'number') {
        this.gain = msg.value;
        return;
      }
      if (msg.type === 'push' && msg.samples) {
        if (typeof msg.sampleRate === 'number' && msg.sampleRate >= 8000 && msg.sampleRate <= 48000) {
          this.inputRate = msg.sampleRate;
        }
        const chunk = msg.samples;
        const len = chunk.length;
        for (let i = 0; i < len; i++) {
          if (this.available >= this.capacity) {
            // Drop oldest sample if ring buffer overflows
            this.readPos = (this.readPos + 1) % this.capacity;
            this.available--;
          }
          this.ring[this.writePos] = chunk[i];
          this.writePos = (this.writePos + 1) % this.capacity;
          this.available++;
        }
      }
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0][0];
    if (!out) return true;
    const prebufferSamples = Math.floor(this.inputRate * 0.085); // 85ms smooth jitter cushion
    if (!this.started) {
      if (this.available < prebufferSamples) {
        out.fill(0);
        return true;
      }
      this.started = true;
      this.fadeSamples = Math.floor(sampleRate * 0.004); // 4ms soft attack
      this.port.postMessage({ type: 'state', playing: true });
    }

    const step = this.inputRate / sampleRate;
    for (let i = 0; i < out.length; i++) {
      if (this.available < 2) {
        // Gentle tail decay to zero if stream finishes/empties
        this.lastOut *= 0.85;
        out[i] = this.lastOut * this.gain;
        if (Math.abs(this.lastOut) < 0.0002) {
          this.lastOut = 0;
          if (this.started) {
            this.started = false;
            this.readPos = this.writePos;
            this.available = 0;
            this.port.postMessage({ type: 'state', playing: false });
          }
        }
        continue;
      }

      const idx0 = Math.floor(this.readPos) % this.capacity;
      const idx1 = (idx0 + 1) % this.capacity;
      const frac = this.readPos - Math.floor(this.readPos);
      const s0 = this.ring[idx0];
      const s1 = this.ring[idx1];
      let val = s0 + frac * (s1 - s0);

      if (this.fadeSamples > 0) {
        const totalFade = Math.max(1, Math.floor(sampleRate * 0.004));
        const prog = (totalFade - this.fadeSamples) / totalFade;
        val *= prog;
        this.fadeSamples--;
      }

      this.lastOut = val;
      out[i] = val * this.gain;

      const prevInt = Math.floor(this.readPos);
      this.readPos += step;
      const newInt = Math.floor(this.readPos);
      const consumed = newInt - prevInt;
      if (consumed > 0) {
        this.available = Math.max(0, this.available - consumed);
      }
      if (this.readPos >= this.capacity) {
        this.readPos -= this.capacity;
      }
    }
    return true;
  }
}
registerProcessor('minski-pcm-stream', MinskiPcmStreamProcessor);
`;

// Convert Float32 [-1, 1] to 16-bit PCM little-endian
function float32ToInt16PCM(float32: Float32Array): Int16Array {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return int16;
}

// High-performance Base64 encoding of Int16Array avoiding per-sample string allocations
function int16ToBase64(int16: Int16Array): string {
  const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
  const CHUNK_SIZE = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const chunk = bytes.subarray(i, i + CHUNK_SIZE);
    binary += String.fromCharCode.apply(null, chunk as any);
  }
  return window.btoa(binary);
}

// Convert Base64 (16-bit signed LE PCM from Gemini Live) to Float32Array with odd-byte alignment guard
function base64ToPcmFloat32(
  base64: string,
  pendingOddByteRef: React.MutableRefObject<number | null>
): Float32Array {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  if (len === 0) return new Float32Array(0);

  const hasCarry = pendingOddByteRef.current !== null;
  const totalBytes = len + (hasCarry ? 1 : 0);
  const sampleCount = Math.floor(totalBytes / 2);
  const float32 = new Float32Array(sampleCount);

  let readIdx = 0;
  let outIdx = 0;

  if (hasCarry && len >= 1) {
    const lo = pendingOddByteRef.current!;
    const hi = binaryString.charCodeAt(0) & 0xff;
    const val = ((lo | (hi << 8)) << 16) >> 16;
    float32[outIdx++] = val / 32768.0;
    pendingOddByteRef.current = null;
    readIdx = 1;
  }

  while (readIdx + 1 < len && outIdx < sampleCount) {
    const lo = binaryString.charCodeAt(readIdx) & 0xff;
    const hi = binaryString.charCodeAt(readIdx + 1) & 0xff;
    const val = ((lo | (hi << 8)) << 16) >> 16;
    float32[outIdx++] = val / 32768.0;
    readIdx += 2;
  }

  if (readIdx < len) {
    pendingOddByteRef.current = binaryString.charCodeAt(readIdx) & 0xff;
  }

  return outIdx === float32.length ? float32 : float32.subarray(0, outIdx);
}

export const AromaMatchScreen: React.FC<AromaMatchScreenProps> = ({
  onBackToHome,
  onNavigateToOrder,
  onShowToast,
  perfumes = [],
  top11Photos = {},
  masterFlaconPhoto,
  isActiveTab = true,
  themeId,
}) => {
  const isBotanical = themeId === 'botanical-crystal';
  // Screen mode: 'minski' (AI Voice & Chat) | 'result' (Hasil Racikan)
  const [screenMode, setScreenMode] = useState<'minski' | 'result'>('minski');
  const [matchResult, setMatchResult] = useState<MinskiRecommendationResult | null>(null);
  const [viewTransitionKey, setViewTransitionKey] = useState<number>(0);

  // Voice Interaction State
  const [isVoiceMode, setIsVoiceMode] = useState<boolean>(false);
  const [sessionSeconds, setSessionSeconds] = useState<number>(0);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isThinking, setIsThinking] = useState<boolean>(false);
  const [interruptedNotice, setInterruptedNotice] = useState<boolean>(false);
  const [liveUserTranscript, setLiveUserTranscript] = useState<string>('');
  const [minskiDialogue, setMinskiDialogue] = useState<string>(DEFAULT_MINSKI_GREETING);
  const [typedMessage, setTypedMessage] = useState<string>('');
  const [chatHistory, setChatHistory] = useState<Array<{ sender: 'user' | 'minski'; text: string; time: string }>>([]);
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
  const [micDenied, setMicDenied] = useState<boolean>(false);

  // Engine Status
  const [activeEngine, setActiveEngine] = useState<'gemini-live' | 'fallback-speech'>('gemini-live');
  const [engineTitle, setEngineTitle] = useState<string>('Gemini 3.8 Live (Kore)');

  // Audio & WebSocket Refs
  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const highpassFilterRef = useRef<BiquadFilterNode | null>(null);
  const lowpassFilterRef = useRef<BiquadFilterNode | null>(null);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const activeGainsRef = useRef<GainNode[]>([]);
  const nextPlaybackTimeRef = useRef<number>(0);
  const isSpeakingRef = useRef<boolean>(false);
  const isVoiceModeRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(false);
  const activeEngineRef = useRef<'gemini-live' | 'fallback-speech'>('gemini-live');
  const recognitionRef = useRef<any>(null);
  const handleSendTextMessageRef = useRef<(text: string) => Promise<void>>(async () => {});
  const fallbackSpeechRef = useRef<(() => void) | null>(null);
  const currentOutputTranscriptRef = useRef<string>('');
  const lastActivityTimeRef = useRef<number>(Date.now());
  const hasDeliveredRecommendationRef = useRef<boolean>(false);
  const speakingStartTimeRef = useRef<number>(0);
  const speakingEndDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speechDebounceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isThinkingRef = useRef<boolean>(false);
  const chatAbortRef = useRef<AbortController | null>(null);

  // Single Audio Lock, Anti-Double-Send, & Strict Hands-Free Filter Refs
  const audioTurnIdRef = useRef<number>(0);
  const suppressLiveAudioUntilRef = useRef<number>(0);
  const echoGuardUntilRef = useRef<number>(0);
  const hasSwitchedToFallbackRef = useRef<boolean>(false);
  const noiseFloorRef = useRef<number>(0.012);
  const noiseSampleCountRef = useRef<number>(0);
  const speechAccumMsRef = useRef<number>(0);
  const preRollFramesRef = useRef<string[]>([]);
  const lastSubmittedSpeechRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const pendingOddByteRef = useRef<number | null>(null);
  const pendingPcmQueueRef = useRef<Array<{ audio: string; sampleRate: number }>>([]);
  const isResumingOutputCtxRef = useRef<boolean>(false);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletReadyRef = useRef<boolean>(false);
  const workletLoadingRef = useRef<boolean>(false);
  const workletFailedRef = useRef<boolean>(false);
  const workletBlobUrlRef = useRef<string | null>(null);
  const lastFallbackSampleRef = useRef<number>(0);

  const onShowToastRef = useRef(onShowToast);
  useEffect(() => {
    onShowToastRef.current = onShowToast;
  }, [onShowToast]);

  const isMountedRef = useRef<boolean>(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (chatAbortRef.current) {
        try {
          chatAbortRef.current.abort();
        } catch {}
      }
    };
  }, []);

  isSpeakingRef.current = isSpeaking;
  isVoiceModeRef.current = isVoiceMode;
  isMutedRef.current = isMuted;
  activeEngineRef.current = activeEngine;
  isThinkingRef.current = isThinking;

  const catalog = perfumes.length > 0 ? perfumes : [];

  // Stop all running audio buffers immediately (Master Turn-ID Lock)
  const stopAllPlaybackSources = useCallback(() => {
    audioTurnIdRef.current++;
    if (speakingEndDebounceRef.current) {
      clearTimeout(speakingEndDebounceRef.current);
      speakingEndDebounceRef.current = null;
    }
    activeSourcesRef.current.forEach((src) => {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {}
    });
    activeSourcesRef.current = [];

    activeGainsRef.current.forEach((gain) => {
      try {
        gain.disconnect();
      } catch {}
    });
    activeGainsRef.current = [];
    pendingOddByteRef.current = null;
    pendingPcmQueueRef.current = [];
    isResumingOutputCtxRef.current = false;
    lastFallbackSampleRef.current = 0;

    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.postMessage({ type: 'clear' });
      } catch {}
    }

    if (outputAudioCtxRef.current) {
      nextPlaybackTimeRef.current = outputAudioCtxRef.current.currentTime;
    } else {
      nextPlaybackTimeRef.current = 0;
    }
    setIsSpeaking(false);
    isSpeakingRef.current = false;
  }, []);

  // Stop HTTP Kore TTS playback cleanly
  const stopFallbackSpeech = useCallback(() => {
    audioTurnIdRef.current++;
    if (fallbackSpeechRef.current) {
      try {
        fallbackSpeechRef.current();
      } catch {}
      fallbackSpeechRef.current = null;
    }
    stopMinskiVoice();
    setIsSpeaking(false);
    isSpeakingRef.current = false;
  }, []);

  // Single Master Audio Lock: memutus SEMUA pemutar audio (Live PCM + Kore HTTP TTS) sekaligus
  const stopAllAudio = useCallback(() => {
    stopAllPlaybackSources();
    if (fallbackSpeechRef.current) {
      try {
        fallbackSpeechRef.current();
      } catch {}
      fallbackSpeechRef.current = null;
    }
    stopMinskiVoice();
    setIsSpeaking(false);
    isSpeakingRef.current = false;
  }, [stopAllPlaybackSources]);

  // Putar suara Google Kore HTTP dengan pengunci tunggal (hanya 1 suara aktif pada satu waktu)
  const speakWithKoreLock = useCallback(
    (text: string, onAfterEnd?: () => void) => {
      stopAllAudio();
      if (isMutedRef.current) {
        onAfterEnd?.();
        return;
      }

      const myTurnId = audioTurnIdRef.current;
      setIsSpeaking(true);
      isSpeakingRef.current = true;

      fallbackSpeechRef.current = speakMinskiVoice(
        text,
        () => {
          if (myTurnId !== audioTurnIdRef.current) {
            stopMinskiVoice();
            return;
          }
          setIsSpeaking(true);
          isSpeakingRef.current = true;
        },
        () => {
          if (myTurnId === audioTurnIdRef.current) {
            fallbackSpeechRef.current = null;
            setIsSpeaking(false);
            isSpeakingRef.current = false;
            echoGuardUntilRef.current = Date.now() + 200;
            onAfterEnd?.();
          }
        },
        () => {
          if (myTurnId === audioTurnIdRef.current) {
            fallbackSpeechRef.current = null;
            setIsSpeaking(false);
            isSpeakingRef.current = false;
            onAfterEnd?.();
          }
        }
      );
    },
    [stopAllAudio]
  );

  // Stop Web Speech Recognition fallback
  const stopSpeechRecognitionFallback = useCallback(() => {
    if (speechDebounceTimeoutRef.current) {
      clearTimeout(speechDebounceTimeoutRef.current);
      speechDebounceTimeoutRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
  }, []);

  // Start Web Speech Recognition fallback (Continuous conversational speech in Indonesian, Anti-Double-Send)
  const startSpeechRecognitionFallback = useCallback(() => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      console.warn('[Web Speech]: SpeechRecognition tidak didukung browser ini.');
      onShowToastRef.current?.('Browser belum mendukung pengenalan mic langsung. Silakan gunakan Google Chrome atau ketik langsung di kolom chat.');
      setIsListening(false);
      return;
    }
    stopSpeechRecognitionFallback();

    if (highpassFilterRef.current) {
      try {
        highpassFilterRef.current.disconnect();
      } catch {}
      highpassFilterRef.current = null;
    }
    if (lowpassFilterRef.current) {
      try {
        lowpassFilterRef.current.disconnect();
      } catch {}
      lowpassFilterRef.current = null;
    }
    if (scriptProcessorRef.current) {
      try {
        scriptProcessorRef.current.disconnect();
      } catch {}
      scriptProcessorRef.current = null;
    }
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      } catch {}
      mediaStreamRef.current = null;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = 'id-ID';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      let transcriptBuffer = '';

      const submitUtteranceOnce = (rawText: string) => {
        const query = rawText.trim();
        if (!query || query.length < 2) return;
        if (isSpeakingRef.current || isThinkingRef.current) return;

        const now = Date.now();
        const prev = lastSubmittedSpeechRef.current;
        if (prev.text.toLowerCase() === query.toLowerCase() && now - prev.at < 2600) {
          return;
        }
        lastSubmittedSpeechRef.current = { text: query, at: now };
        transcriptBuffer = '';
        setLiveUserTranscript('');
        handleSendTextMessageRef.current(query);
      };

      recognition.onresult = (event: any) => {
        // Jangan rekam jika MinSKI sedang berbicara atau sedang berpikir (Perisai Anti-Gema)
        if (isSpeakingRef.current || isThinkingRef.current || Date.now() < echoGuardUntilRef.current) return;

        if (speechDebounceTimeoutRef.current) {
          clearTimeout(speechDebounceTimeoutRef.current);
          speechDebounceTimeoutRef.current = null;
        }

        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const item = event.results[i];
          if (item.isFinal) {
            transcriptBuffer += item[0].transcript;
          } else {
            interim += item[0].transcript;
          }
        }

        const showText = (transcriptBuffer || interim).trim();
        if (showText) {
          setLiveUserTranscript(showText);
        }

        if (transcriptBuffer.trim().length > 0) {
          submitUtteranceOnce(transcriptBuffer);
        } else if (interim.trim().length > 2) {
          // Debounce cepat 650ms saat user jeda bicara; anti-kirim-ganda mencegah isFinal mengirim ulang kalimat sama
          const capturedInterim = interim.trim();
          speechDebounceTimeoutRef.current = setTimeout(() => {
            submitUtteranceOnce(capturedInterim);
          }, 650);
        }
      };

      recognition.onerror = (e: any) => {
        console.warn('[Web Speech Recognition Error]:', e?.error);
        if (e?.error === 'not-allowed') {
          setMicDenied(true);
          onShowToastRef.current?.('Izin mikrofon belum diberikan. Silakan izinkan akses mikrofon di browser Kakak.');
        }
      };

      recognition.onend = () => {
        if (isVoiceModeRef.current && activeEngineRef.current === 'fallback-speech' && !isSpeakingRef.current && !isThinkingRef.current) {
          try {
            recognition.start();
          } catch {}
        }
      };

      recognition.start();
      recognitionRef.current = recognition;
      setIsListening(true);
    } catch (err) {
      console.warn('[Speech Recognition Start Error]:', err);
    }
  }, [stopSpeechRecognitionFallback]);

  // User interupsi (Smart Real-Time Barge-In dengan Turn-ID & Suppress Window)
  const handleBargeIn = useCallback(
    (notifyServer = true) => {
      suppressLiveAudioUntilRef.current = Date.now() + 380;
      stopAllAudio();

      if (notifyServer && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: 'interrupt' }));
        } catch {}
      }

      setInterruptedNotice(true);
      setTimeout(() => setInterruptedNotice(false), 900);
    },
    [stopAllAudio]
  );

  // Clean up mic, filters & audio contexts
  const cleanupAudio = useCallback(() => {
    stopAllAudio();
    stopSpeechRecognitionFallback();
    speechAccumMsRef.current = 0;
    preRollFramesRef.current = [];
    suppressLiveAudioUntilRef.current = 0;
    echoGuardUntilRef.current = 0;
    hasSwitchedToFallbackRef.current = false;

    if (highpassFilterRef.current) {
      try {
        highpassFilterRef.current.disconnect();
      } catch {}
      highpassFilterRef.current = null;
    }

    if (lowpassFilterRef.current) {
      try {
        lowpassFilterRef.current.disconnect();
      } catch {}
      lowpassFilterRef.current = null;
    }

    if (scriptProcessorRef.current) {
      try {
        scriptProcessorRef.current.disconnect();
      } catch {}
      scriptProcessorRef.current = null;
    }

    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      } catch {}
      mediaStreamRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      try {
        inputAudioCtxRef.current.close();
      } catch {}
      inputAudioCtxRef.current = null;
    }

    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.postMessage({ type: 'clear' });
        workletNodeRef.current.disconnect();
      } catch {}
      workletNodeRef.current = null;
    }
    workletReadyRef.current = false;
    workletLoadingRef.current = false;
    if (workletBlobUrlRef.current) {
      try {
        URL.revokeObjectURL(workletBlobUrlRef.current);
      } catch {}
      workletBlobUrlRef.current = null;
    }

    if (outputAudioCtxRef.current) {
      try {
        outputAudioCtxRef.current.close();
      } catch {}
      outputAudioCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.onmessage = null;
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }

    if (isMountedRef.current) {
      setIsListening(false);
      setIsSpeaking(false);
    }
    isSpeakingRef.current = false;
  }, [stopAllAudio, stopSpeechRecognitionFallback]);

  // Play audio chunk from Gemini Live (PCM16) via continuous AudioWorklet ring buffer (with continuous-resampling fallback)
  const schedule24kPcmChunk = useCallback((base64Audio: string, chunkSampleRate = 24000) => {
    if (isMutedRef.current) return;
    if (Date.now() < suppressLiveAudioUntilRef.current) return;

    const validRate =
      Number.isFinite(chunkSampleRate) && chunkSampleRate >= 8000 && chunkSampleRate <= 48000
        ? chunkSampleRate
        : 24000;

    // Pastikan suara Kore HTTP tidak ikut berbunyi saat Live PCM sedang berjalan
    if (fallbackSpeechRef.current) {
      try {
        fallbackSpeechRef.current();
      } catch {}
      fallbackSpeechRef.current = null;
      stopMinskiVoice();
    }

    if (!outputAudioCtxRef.current) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      outputAudioCtxRef.current = new AudioCtx();
    }

    const ctx = outputAudioCtxRef.current;

    // Tunggu AudioContext benar-benar 'running' sebelum memproses chunk
    if (ctx.state === 'suspended') {
      pendingPcmQueueRef.current.push({ audio: base64Audio, sampleRate: validRate });
      if (!isResumingOutputCtxRef.current) {
        isResumingOutputCtxRef.current = true;
        ctx
          .resume()
          .then(() => {
            isResumingOutputCtxRef.current = false;
            const queued = pendingPcmQueueRef.current.splice(0);
            for (const item of queued) {
              schedule24kPcmChunk(item.audio, item.sampleRate);
            }
          })
          .catch(() => {
            isResumingOutputCtxRef.current = false;
          });
      }
      return;
    }

    // 1. Primary path: Continuous Ring-Buffer AudioWorklet (Zero chunk boundaries, zero main-thread clicks)
    const canUseWorklet =
      typeof window !== 'undefined' &&
      !workletFailedRef.current &&
      Boolean(ctx.audioWorklet) &&
      typeof AudioWorkletNode !== 'undefined';

    if (canUseWorklet && !workletReadyRef.current) {
      pendingPcmQueueRef.current.push({ audio: base64Audio, sampleRate: validRate });
      if (!workletLoadingRef.current) {
        workletLoadingRef.current = true;
        const blob = new Blob([MINSKI_PCM_WORKLET_CODE], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        workletBlobUrlRef.current = url;
        ctx.audioWorklet
          .addModule(url)
          .then(() => {
            workletLoadingRef.current = false;
            if (!outputAudioCtxRef.current || outputAudioCtxRef.current !== ctx) return;
            const node = new AudioWorkletNode(ctx, 'minski-pcm-stream', {
              numberOfInputs: 0,
              numberOfOutputs: 1,
              outputChannelCount: [1],
            });
            node.port.postMessage({ type: 'gain', value: MINSKI_VOICE_VOLUME });
            node.port.onmessage = (ev) => {
              if (ev.data?.type === 'state') {
                const playing = Boolean(ev.data.playing);
                setIsSpeaking(playing);
                isSpeakingRef.current = playing;
                if (playing) {
                  speakingStartTimeRef.current = Date.now();
                } else {
                  echoGuardUntilRef.current = Date.now() + 180;
                }
              }
            };
            node.connect(ctx.destination);
            workletNodeRef.current = node;
            workletReadyRef.current = true;

            const queued = pendingPcmQueueRef.current.splice(0);
            for (const item of queued) {
              schedule24kPcmChunk(item.audio, item.sampleRate);
            }
          })
          .catch((err) => {
            console.warn('[MinSKI AudioWorklet fallback]:', err);
            workletLoadingRef.current = false;
            workletFailedRef.current = true;
            const queued = pendingPcmQueueRef.current.splice(0);
            for (const item of queued) {
              schedule24kPcmChunk(item.audio, item.sampleRate);
            }
          });
      }
      return;
    }

    const float32Data = base64ToPcmFloat32(base64Audio, pendingOddByteRef);
    if (!float32Data || float32Data.length === 0) return;

    // De-click rare isolated 1-sample digital spikes in Live PCM stream
    for (let i = 1; i < float32Data.length - 1; i++) {
      const prev = float32Data[i - 1];
      const curr = float32Data[i];
      const next = float32Data[i + 1];
      const d1 = curr - prev;
      const d2 = curr - next;
      if (Math.abs(d1) > 0.40 && Math.abs(d2) > 0.40 && d1 * d2 > 0) {
        float32Data[i] = (prev + next) * 0.5;
      }
    }

    if (workletReadyRef.current && workletNodeRef.current) {
      if (speakingEndDebounceRef.current) {
        clearTimeout(speakingEndDebounceRef.current);
        speakingEndDebounceRef.current = null;
      }
      workletNodeRef.current.port.postMessage(
        { type: 'push', samples: float32Data, sampleRate: validRate },
        [float32Data.buffer]
      );
      return;
    }

    // 2. Fallback path: Continuous-phase linear resampled to ctx.sampleRate (avoids WebAudio per-chunk resampler reset crackle)
    const resampledToCtx = resampleLinearToContextRate(
      float32Data,
      validRate,
      ctx.sampleRate,
      lastFallbackSampleRef
    );

    const currentTime = ctx.currentTime;
    const INITIAL_JITTER_LEAD = 0.11;
    const UNDERRUN_RECOVERY_LEAD = 0.045;
    let isFreshOrRecovered = false;

    if (nextPlaybackTimeRef.current <= currentTime + 0.002) {
      isFreshOrRecovered = true;
      if (activeSourcesRef.current.length > 0) {
        nextPlaybackTimeRef.current = currentTime + UNDERRUN_RECOVERY_LEAD;
      } else {
        nextPlaybackTimeRef.current = currentTime + INITIAL_JITTER_LEAD;
        speakingStartTimeRef.current = Date.now();
      }
    }

    if (isFreshOrRecovered && resampledToCtx.length > 4) {
      const fadeSamples = Math.min(Math.floor(ctx.sampleRate * 0.003), resampledToCtx.length);
      for (let i = 0; i < fadeSamples; i++) {
        resampledToCtx[i] *= i / fadeSamples;
      }
    }

    const audioBuffer = ctx.createBuffer(1, resampledToCtx.length, ctx.sampleRate);
    audioBuffer.getChannelData(0).set(resampledToCtx);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;

    const gainNode = ctx.createGain();

    if (speakingEndDebounceRef.current) {
      clearTimeout(speakingEndDebounceRef.current);
      speakingEndDebounceRef.current = null;
    }

    const startTime = Math.max(currentTime, nextPlaybackTimeRef.current);
    const duration = audioBuffer.duration;

    gainNode.gain.setValueAtTime(MINSKI_VOICE_VOLUME, startTime);

    source.connect(gainNode);
    gainNode.connect(ctx.destination);

    source.start(startTime);
    nextPlaybackTimeRef.current = startTime + duration;

    activeSourcesRef.current.push(source);
    activeGainsRef.current.push(gainNode);
    setIsSpeaking(true);
    isSpeakingRef.current = true;

    source.onended = () => {
      const srcIdx = activeSourcesRef.current.indexOf(source);
      if (srcIdx !== -1) activeSourcesRef.current.splice(srcIdx, 1);

      const gainIdx = activeGainsRef.current.indexOf(gainNode);
      if (gainIdx !== -1) activeGainsRef.current.splice(gainIdx, 1);

      try {
        source.disconnect();
      } catch {}
      try {
        gainNode.disconnect();
      } catch {}

      if (activeSourcesRef.current.length === 0) {
        if (speakingEndDebounceRef.current) clearTimeout(speakingEndDebounceRef.current);
        const remainingDelay = Math.max(0, (nextPlaybackTimeRef.current - ctx.currentTime) * 1000);
        speakingEndDebounceRef.current = setTimeout(() => {
          if (activeSourcesRef.current.length === 0) {
            setIsSpeaking(false);
            isSpeakingRef.current = false;
            echoGuardUntilRef.current = Date.now() + 180;
            if (ctx.currentTime >= nextPlaybackTimeRef.current) {
              nextPlaybackTimeRef.current = 0;
            }
          }
        }, Math.max(60, remainingDelay + 30));
      }
    };
  }, []);

  // Atomic transition to fallback speech mode (diperbolehkan maksimal 1x per sesi agar tidak memicu 2 suara)
  const switchToFallbackMode = useCallback(
    (shouldGreet: boolean) => {
      if (hasSwitchedToFallbackRef.current) return;
      hasSwitchedToFallbackRef.current = true;

      stopAllAudio();
      if (highpassFilterRef.current) {
        try {
          highpassFilterRef.current.disconnect();
        } catch {}
        highpassFilterRef.current = null;
      }
      if (lowpassFilterRef.current) {
        try {
          lowpassFilterRef.current.disconnect();
        } catch {}
        lowpassFilterRef.current = null;
      }
      if (scriptProcessorRef.current) {
        try {
          scriptProcessorRef.current.disconnect();
        } catch {}
        scriptProcessorRef.current = null;
      }
      if (mediaStreamRef.current) {
        try {
          mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        } catch {}
        mediaStreamRef.current = null;
      }
      if (inputAudioCtxRef.current) {
        try {
          inputAudioCtxRef.current.close();
        } catch {}
        inputAudioCtxRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.onmessage = null;
          wsRef.current.onclose = null;
          wsRef.current.onerror = null;
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }

      setActiveEngine('fallback-speech');
      activeEngineRef.current = 'fallback-speech';
      setEngineTitle('Konsultan Suara Kore');

      if (!isVoiceModeRef.current) return;

      if (shouldGreet) {
        const greeting =
          'Halo Kak! MinSKI siap bantu racik wangi impian Kakak. Lagi cari aroma seperti apa nih?';
        setMinskiDialogue(greeting);
        speakWithKoreLock(greeting, () => {
          setTimeout(() => {
            if (isVoiceModeRef.current && activeEngineRef.current === 'fallback-speech' && !isSpeakingRef.current) {
              startSpeechRecognitionFallback();
            }
          }, 350);
        });
      } else {
        startSpeechRecognitionFallback();
      }
    },
    [speakWithKoreLock, startSpeechRecognitionFallback, stopAllAudio]
  );

  // Connect to Gemini Live WebSocket Server
  const connectGeminiLive = useCallback(() => {
    hasSwitchedToFallbackRef.current = false;

    if (wsRef.current) {
      try {
        wsRef.current.onmessage = null;
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/api/minski/live-ws`;

    try {
      const ws = new WebSocket(wsUrl);

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === 'ready') {
            setActiveEngine('gemini-live');
            activeEngineRef.current = 'gemini-live';
            setEngineTitle('Gemini 3.8 Live (Kore)');
            setIsListening(true);
            setIsSpeaking(false);
            isSpeakingRef.current = false;
            suppressLiveAudioUntilRef.current = 0;
            lastActivityTimeRef.current = Date.now();
          } else if (msg.type === 'audio' && msg.audio) {
            lastActivityTimeRef.current = Date.now();
            schedule24kPcmChunk(msg.audio, msg.sampleRate || 24000);
          } else if (msg.type === 'input_transcript') {
            lastActivityTimeRef.current = Date.now();
            setLiveUserTranscript((prev) => (prev ? `${prev} ${msg.text}` : msg.text));
          } else if (msg.type === 'output_transcript') {
            lastActivityTimeRef.current = Date.now();
            currentOutputTranscriptRef.current += msg.text;
            setMinskiDialogue(currentOutputTranscriptRef.current);
          } else if (msg.type === 'interrupted') {
            lastActivityTimeRef.current = Date.now();
            suppressLiveAudioUntilRef.current = 0;
            pendingOddByteRef.current = null;
            handleBargeIn(false);
          } else if (msg.type === 'turn_complete') {
            lastActivityTimeRef.current = Date.now();
            suppressLiveAudioUntilRef.current = 0;
            pendingOddByteRef.current = null;
            const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
            if (currentOutputTranscriptRef.current) {
              setChatHistory((prev) => [
                ...prev,
                { sender: 'minski', text: currentOutputTranscriptRef.current, time: nowTime },
              ]);
              currentOutputTranscriptRef.current = '';
            }
            if (
              activeSourcesRef.current.length === 0 &&
              (!outputAudioCtxRef.current || outputAudioCtxRef.current.currentTime >= nextPlaybackTimeRef.current)
            ) {
              if (speakingEndDebounceRef.current) {
                clearTimeout(speakingEndDebounceRef.current);
                speakingEndDebounceRef.current = null;
              }
              setIsSpeaking(false);
              isSpeakingRef.current = false;
              nextPlaybackTimeRef.current = 0;
            }
          } else if (msg.type === 'recommendation' && msg.perfume) {
            lastActivityTimeRef.current = Date.now();
            hasDeliveredRecommendationRef.current = true;
            setMatchResult(msg.perfume);
            if (msg.perfume.photoUrl && typeof Image !== 'undefined') {
              const p = new Image();
              p.src = msg.perfume.photoUrl;
            }
          } else if (msg.type === 'unsupported' || msg.type === 'error' || msg.type === 'session_closed') {
            console.warn('[Gemini Live Notice]:', msg.message || msg.reason);
            switchToFallbackMode(true);
          }
        } catch (e) {
          console.warn('WS message parsing error:', e);
        }
      };

      ws.onclose = (ev) => {
        wsRef.current = null;
        if (isVoiceModeRef.current && activeEngineRef.current === 'gemini-live') {
          console.warn('[Gemini Live WS Closed]:', ev?.reason);
          switchToFallbackMode(false);
        }
      };

      ws.onerror = (e) => {
        console.warn('[Gemini Live WS Error]:', e);
        if (isVoiceModeRef.current && activeEngineRef.current === 'gemini-live') {
          switchToFallbackMode(false);
        }
      };

      wsRef.current = ws;
    } catch {
      switchToFallbackMode(false);
    }
  }, [handleBargeIn, schedule24kPcmChunk, switchToFallbackMode]);

  // Start Real-Time Microphone Streaming (Band-Pass 250-3500Hz + Adaptive Noise Floor + 300ms Pre-Roll Barge-In)
  const startNativeMicStream = useCallback(async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Akses mikrofon tidak didukung peramban ini atau memerlukan koneksi aman (HTTPS).');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;
      setMicDenied(false);

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const inputCtx = new AudioCtx();
      inputAudioCtxRef.current = inputCtx;
      if (inputCtx.state === 'suspended') {
        inputCtx.resume().catch(() => {});
      }

      if (!outputAudioCtxRef.current) {
        outputAudioCtxRef.current = new AudioCtx();
      }
      if (outputAudioCtxRef.current.state === 'suspended') {
        outputAudioCtxRef.current.resume().catch(() => {});
      }

      // Reset kalibrasi kebisingan ruangan & buffer pre-roll saat sesi mic dimulai
      noiseFloorRef.current = 0.012;
      noiseSampleCountRef.current = 0;
      speechAccumMsRef.current = 0;
      preRollFramesRef.current = [];

      const source = inputCtx.createMediaStreamSource(stream);

      // Filter Frekuensi Suara Manusia: High-Pass 250Hz + Low-Pass 3500Hz
      const highpass = inputCtx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.setValueAtTime(250, inputCtx.currentTime);
      highpass.Q.setValueAtTime(0.707, inputCtx.currentTime);
      highpassFilterRef.current = highpass;

      const lowpass = inputCtx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(3500, inputCtx.currentTime);
      lowpass.Q.setValueAtTime(0.707, inputCtx.currentTime);
      lowpassFilterRef.current = lowpass;

      // Buffer 4096 (~85ms di 48kHz) untuk mengurangi beban main-thread mobile & mencegah audio jitter/patah-patah
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      scriptProcessorRef.current = processor;

      processor.onaudioprocess = (e) => {
        if (!isVoiceModeRef.current || activeEngineRef.current !== 'gemini-live') return;
        const channelData = e.inputBuffer.getChannelData(0);
        const frameDurationMs = (channelData.length / inputCtx.sampleRate) * 1000;

        // 1. Hitung energi suara manusia yang sudah melewati Band-Pass 250-3500Hz
        let sum = 0;
        for (let i = 0; i < channelData.length; i++) {
          sum += channelData[i] * channelData[i];
        }
        const rms = Math.sqrt(sum / channelData.length);

        // 2. Kalibrasi Noise Floor ruangan adaptif (hanya saat MinSKI diam & suara lingkungan tenang)
        if (!isSpeakingRef.current && (noiseSampleCountRef.current < 15 || rms < Math.max(0.055, noiseFloorRef.current * 2.2))) {
          const sample = Math.min(rms, 0.042);
          const alpha = noiseSampleCountRef.current < 15 ? 0.2 : 0.06;
          noiseFloorRef.current = Math.max(0.008, Math.min(0.042, noiseFloorRef.current * (1 - alpha) + sample * alpha));
          noiseSampleCountRef.current++;
        }

        // 3. MODE BEBAS SELA KETAT (Saat MinSKI sedang berbicara):
        // Butuh lolos 250-3500Hz + di atas ambang dinamis (2.4x noise floor, min 0.042) + stabil >= 300ms + pre-roll buffer
        if (isSpeakingRef.current) {
          const bargeInThreshold = Math.min(0.11, Math.max(0.042, noiseFloorRef.current * 2.4));

          if (rms >= bargeInThreshold) {
            const resampledCandidate = resampleTo16k(channelData, inputCtx.sampleRate);
            const pcmCandidate = float32ToInt16PCM(resampledCandidate);
            const base64Candidate = int16ToBase64(pcmCandidate);

            preRollFramesRef.current.push(base64Candidate);
            if (preRollFramesRef.current.length > 12) {
              preRollFramesRef.current.shift();
            }
            speechAccumMsRef.current += frameDurationMs;

            if (speechAccumMsRef.current >= 300) {
              const bufferedFrames = [...preRollFramesRef.current];
              preRollFramesRef.current = [];
              speechAccumMsRef.current = 0;

              handleBargeIn(true);

              if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                for (const frameBase64 of bufferedFrames) {
                  wsRef.current.send(JSON.stringify({ type: 'audio', audio: frameBase64 }));
                }
              }
            }
          } else {
            speechAccumMsRef.current = 0;
            preRollFramesRef.current = [];
          }
          return;
        }

        // 4. Perisai ekor pantulan speaker (~180ms sesaat setelah MinSKI selesai bicara)
        if (Date.now() < echoGuardUntilRef.current) {
          return;
        }

        if (rms > Math.max(0.02, noiseFloorRef.current * 1.4)) {
          lastActivityTimeRef.current = Date.now();
        }

        // 5. Resample suara terfilter 250-3500Hz ke 16kHz PCM & kirim ke Gemini Live
        const resampled = resampleTo16k(channelData, inputCtx.sampleRate);
        const pcm16 = float32ToInt16PCM(resampled);
        const base64Audio = int16ToBase64(pcm16);

        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'audio',
              audio: base64Audio,
            })
          );
        }
      };

      const muteNode = inputCtx.createGain();
      muteNode.gain.setValueAtTime(0, inputCtx.currentTime);

      source.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(processor);
      processor.connect(muteNode);
      muteNode.connect(inputCtx.destination);
      setIsListening(true);
    } catch (err: any) {
      console.warn('Gagal mengakses mikrofon:', err);
      if (isMountedRef.current) {
        setMicDenied(true);
        setIsListening(false);
        setIsVoiceMode(false);
      }
      isVoiceModeRef.current = false;
      setTimeout(() => {
        onShowToastRef.current?.('Izin mikrofon tidak aktif. Kakak tetap bisa berkonsultasi via teks atau kuis di bawah!');
      }, 0);
    }
  }, [handleBargeIn]);

  // Start Voice Mode (ChatGPT Voice Style Hands-Free)
  const toggleVoiceMode = useCallback(() => {
    if (isVoiceMode) {
      setIsVoiceMode(false);
      isVoiceModeRef.current = false;
      cleanupAudio();
      setSessionSeconds(0);
      onShowToastRef.current?.('Sesi suara MinSKI selesai (Standby)');
    } else {
      stopAllAudio();
      // Inisialisasi & buka kunci AudioContext output secara sinkron dalam gestur klik pengguna (native rate)
      if (!outputAudioCtxRef.current) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          outputAudioCtxRef.current = new AudioCtx();
        }
      }
      if (outputAudioCtxRef.current && outputAudioCtxRef.current.state === 'suspended') {
        outputAudioCtxRef.current.resume().catch(() => {});
      }
      lastActivityTimeRef.current = Date.now();
      hasDeliveredRecommendationRef.current = false;
      hasSwitchedToFallbackRef.current = false;
      setSessionSeconds(0);
      setIsVoiceMode(true);
      isVoiceModeRef.current = true;
      setActiveEngine('gemini-live');
      activeEngineRef.current = 'gemini-live';
      connectGeminiLive();
      startNativeMicStream();
      onShowToastRef.current?.('🎙️ Percakapan Suara Aktif (Filter Fokus 1 Suara)');
    }
  }, [cleanupAudio, connectGeminiLive, isVoiceMode, startNativeMicStream, stopAllAudio]);

  // Handler Kirim Pesan Teks (Chat -> Langsung Jawab Suara Kore / Live)
  const handleSendTextMessage = useCallback(
    async (textToSend: string) => {
      const q = textToSend.trim();
      if (!q) return;

      // Kunci suara tunggal: hentikan audio yang sedang berjalan sebelum memproses pesan baru
      stopAllAudio();
      suppressLiveAudioUntilRef.current = 0;

      setTypedMessage('');
      setLiveUserTranscript(q);
      setIsThinking(true);
      isThinkingRef.current = true;

      stopSpeechRecognitionFallback();

      const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      setChatHistory((prev) => [...prev, { sender: 'user', text: q, time: nowTime }]);

      // Jika WebSocket Gemini Live aktif, langsung teruskan via Live agar suara tetap 1 jalur
      if (activeEngineRef.current === 'gemini-live' && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        currentOutputTranscriptRef.current = '';
        wsRef.current.send(JSON.stringify({ type: 'text', text: q }));
        setIsThinking(false);
        isThinkingRef.current = false;
        return;
      }

      if (chatAbortRef.current) {
        try {
          chatAbortRef.current.abort();
        } catch {}
      }
      const abortController = new AbortController();
      chatAbortRef.current = abortController;

      try {
        const timeoutId = setTimeout(() => {
          try {
            abortController.abort();
          } catch {}
        }, 7000);

        const res = await fetch('/api/minski/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: q, history: chatHistory }),
          signal: abortController.signal,
        });

        clearTimeout(timeoutId);

        if (!isMountedRef.current || abortController.signal.aborted) {
          return;
        }

        if (res.ok) {
          const data = await res.json();
          if (!isMountedRef.current || abortController.signal.aborted) return;

          setIsThinking(false);
          isThinkingRef.current = false;

          setMinskiDialogue(data.reply);
          setChatHistory((prev) => [...prev, { sender: 'minski', text: data.reply, time: nowTime }]);

          if (data.recommendedPerfume) {
            setMatchResult(data.recommendedPerfume);
          } else {
            setMatchResult(null);
          }

          if (!isMutedRef.current) {
            speakWithKoreLock(data.reply, () => {
              setTimeout(() => {
                if (isVoiceModeRef.current && activeEngineRef.current === 'fallback-speech' && !isSpeakingRef.current) {
                  startSpeechRecognitionFallback();
                }
              }, 350);
            });
          } else if (isVoiceModeRef.current && activeEngineRef.current === 'fallback-speech') {
            setTimeout(() => {
              if (isVoiceModeRef.current && activeEngineRef.current === 'fallback-speech' && !isSpeakingRef.current) {
                startSpeechRecognitionFallback();
              }
            }, 300);
          }
          return;
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          console.log('[MinSKI Chat] Permintaan chat dibatalkan atau beralih ke input baru.');
        } else {
          console.warn('Error calling /api/minski/chat:', err);
        }
      } finally {
        if (chatAbortRef.current === abortController) {
          chatAbortRef.current = null;
          setIsThinking(false);
          isThinkingRef.current = false;
        }
      }
    },
    [chatHistory, speakWithKoreLock, startSpeechRecognitionFallback, stopAllAudio, stopSpeechRecognitionFallback]
  );

  useEffect(() => {
    handleSendTextMessageRef.current = handleSendTextMessage;
  }, [handleSendTextMessage]);


  // Reset sesi
  const handleReset = useCallback(() => {
    cleanupAudio();
    setIsVoiceMode(false);
    isVoiceModeRef.current = false;
    setScreenMode('minski');
    setMatchResult(null);
    setLiveUserTranscript('');
    setMinskiDialogue(DEFAULT_MINSKI_GREETING);
    setChatHistory([]);
    setViewTransitionKey((k) => k + 1);
  }, [cleanupAudio]);

  const handleOrderResult = () => {
    if (!matchResult) return;
    onShowToastRef.current?.(`Membuka form pemesanan untuk ${matchResult.perfumeName}... ✨`);
    onNavigateToOrder({
      name: matchResult.perfumeName,
      category: matchResult.categoryLabel,
      pricePerMl: matchResult.pricePerMl,
    });
  };

  // Format durasi sesi suara MM:SS
  const formatSessionTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // 1. Auto-cleanup saat berganti tab di menu utama website (Tips 1 Sesi Otomatis)
  useEffect(() => {
    if (!isActiveTab && isVoiceModeRef.current) {
      setIsVoiceMode(false);
      isVoiceModeRef.current = false;
      cleanupAudio();
      setSessionSeconds(0);
      setTimeout(() => {
        onShowToastRef.current?.('Sesi suara MinSKI dijeda otomatis saat berpindah menu (Hemat Kuota)');
      }, 0);
    }
  }, [isActiveTab, cleanupAudio]);

  // 2. Auto-pause saat layar HP terkunci atau browser diminimalkan (Page Visibility)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && isVoiceModeRef.current) {
        setIsVoiceMode(false);
        isVoiceModeRef.current = false;
        cleanupAudio();
        setSessionSeconds(0);
        setTimeout(() => {
          onShowToastRef.current?.('Sesi suara MinSKI dijeda otomatis di latar belakang (Hemat Baterai & Kuota)');
        }, 0);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [cleanupAudio]);

  // 3. Auto-standby timer saat hening / inaktif atau batas durasi konsultasi
  useEffect(() => {
    if (!isVoiceMode) return;

    const interval = setInterval(() => {
      setSessionSeconds((prev) => {
        const next = prev + 1;
        const now = Date.now();
        const idleElapsedMs = now - lastActivityTimeRef.current;

        // Aturan A: Jika sudah ada rekomendasi resmi dan hening selama 40 detik
        if (hasDeliveredRecommendationRef.current && !isSpeakingRef.current && idleElapsedMs > 40000) {
          setIsVoiceMode(false);
          isVoiceModeRef.current = false;
          cleanupAudio();
          setTimeout(() => {
            onShowToastRef.current?.('Rekomendasi siap! Sesi suara dialihkan otomatis ke mode siap pesan ✨');
          }, 0);
          return next;
        }

        // Aturan B: Inactivity timeout (Hening / tidak ada interaksi selama 75 detik)
        if (!isSpeakingRef.current && idleElapsedMs > 75000) {
          setIsVoiceMode(false);
          isVoiceModeRef.current = false;
          cleanupAudio();
          setMinskiDialogue(
            'Sesi suara dijeda otomatis untuk menghemat kuota Kakak. Ketuk mikrofon kapan pun untuk mengobrol lagi ya!'
          );
          setTimeout(() => {
            onShowToastRef.current?.('Sesi suara MinSKI dijeda otomatis (Mode Hemat Kuota Aktif) ✨');
          }, 0);
          return next;
        }

        // Aturan C: Batas maksimal sesi berkelanjutan (300 detik = 5 menit)
        if (next >= 300) {
          setIsVoiceMode(false);
          isVoiceModeRef.current = false;
          cleanupAudio();
          setMinskiDialogue(
            'Sesi konsultasi 5 menit selesai Kak! MinSKI sudah menyimpan wangi pilihan Kakak. Ketuk mikrofon jika ingin konsultasi baru ya.'
          );
          setTimeout(() => {
            onShowToastRef.current?.('Sesi konsultasi 5 menit selesai (Mode Standby Aktif)');
          }, 0);
          return 300;
        }

        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [cleanupAudio, isVoiceMode]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cleanupAudio();
    };
  }, [cleanupAudio]);

  // ==========================================
  // 1. TAMPILAN HASIL RACIK AROMA
  // ==========================================
  const matchedCategoryKey = resolveMatchCategoryKey(matchResult, catalog);
  const matchedCatImage = CATEGORY_ARTWORK[matchedCategoryKey];
  const matchedCatVisual = CATEGORY_VISUAL_STYLE[matchedCategoryKey];
  const resultBackdropImg = MODAL_CATEGORY_BACKDROP[matchedCategoryKey];
  const resultAura = RESULT_CATEGORY_AURA[matchedCategoryKey];

  // ==========================================
  // 1. TAMPILAN HASIL RACIK AROMA (2.5D BOTANICAL SHOWCASE)
  // ==========================================
  if (screenMode === 'result' && matchResult) {
    return (
      <div
        key={`step-result-${viewTransitionKey}`}
        className={`relative w-full h-full flex flex-col overflow-y-auto no-scrollbar text-slate-100 sinki-screen-soft-fade select-none pb-24 sm:pb-28 ${
          isBotanical ? 'sinki-botanical-collection' : 'bg-[#08080b]'
        }`}
      >
        {/* Single Unified Category Photography Backdrop (Same Craftsmanship as Ambil Aroma Ini) */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        >
          <img
            src={resultBackdropImg}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover ${resultAura.objectPos} sinki-modal-depth-art opacity-80`}
          />
          <div
            className="absolute inset-0"
            style={{ background: resultAura.glow }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(3, 11, 7, 0.78) 0%, rgba(3, 11, 7, 0.42) 38%, rgba(3, 11, 7, 0.65) 75%, rgba(3, 11, 7, 0.92) 100%)',
            }}
          />
        </div>

        {/* Top Bar */}
        <div className="relative z-20 w-full max-w-md mx-auto px-4 pt-3.5 shrink-0 flex items-center justify-between">
          <button
            type="button"
            onClick={handleReset}
            className={`min-h-[38px] py-1.5 px-3.5 text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              isBotanical
                ? 'rounded-full sinki-botanical-back-btn text-white hover:border-[#B8F5D0]/80'
                : 'rounded-[8px] sinki-arch-bar backdrop-blur-md border border-[#DFB76C]/35 text-slate-200 hover:text-white shadow-md'
            }`}
          >
            <ArrowLeft size={14} className={isBotanical ? 'text-[#B8F5D0]' : 'text-[#DFB76C]'} />
            <span>Tanya MinSKI Lagi</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isSpeaking) handleBargeIn();
              setIsMuted((prev) => !prev);
              onShowToastRef.current?.(!isMuted ? 'Suara dinonaktifkan' : 'Suara aktif 🔊');
            }}
            className={`w-9 h-9 flex items-center justify-center transition-all cursor-pointer shrink-0 ${
              isBotanical
                ? 'rounded-full sinki-botanical-pill text-white hover:border-[#B8F5D0]/80'
                : 'rounded-[8px] sinki-arch-bar border border-[#DFB76C]/30 text-amber-200 hover:text-white'
            }`}
            title={isMuted ? 'Nyalakan Suara' : 'Matikan Suara'}
          >
            {isMuted ? (
              <VolumeX size={15} className={isBotanical ? 'text-white/80' : 'text-slate-400'} />
            ) : (
              <Volume2 size={15} className={isBotanical ? 'text-[#B8F5D0]' : 'text-[#DFB76C]'} />
            )}
          </button>
        </div>

        {/* Center Showcase */}
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center max-w-md mx-auto w-full px-4 py-3 my-auto">
          {/* Category Kicker & Perfume Title */}
          <div className="text-center mb-3 shrink-0 space-y-1">
            <div className="inline-flex items-center justify-center gap-1.5 text-xs font-medium">
              <Category3DIcon
                id={matchedCategoryKey}
                sizeClass="w-4 h-4"
                idPrefix="result-cat"
              />
              <span className={`${isBotanical ? resultAura.accentText : 'text-[#DFB76C]'} font-semibold`}>
                {matchResult.categoryLabel}
              </span>
            </div>
            <h2 className="font-heading text-2xl sm:text-[26px] font-bold text-white tracking-[-0.02em] leading-[1.2] text-balance drop-shadow-[0_2px_14px_rgba(0,0,0,0.92)]">
              {matchResult.perfumeName}
            </h2>
          </div>

          {/* Perfume Bottle Visual */}
          <div className="relative flex flex-col items-center justify-center w-full max-w-xs py-1 select-none">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-4 rounded-full blur-2xl opacity-55"
              style={{
                background: isBotanical
                  ? 'radial-gradient(circle, rgba(184, 245, 208, 0.24) 0%, transparent 72%)'
                  : 'radial-gradient(circle, rgba(223, 183, 108, 0.22) 0%, transparent 72%)',
              }}
            />
            <img
              src={matchResult.photoUrl}
              alt={matchResult.perfumeName}
              loading="eager"
              referrerPolicy="no-referrer"
              className="relative z-10 max-h-[210px] sm:max-h-[245px] w-auto max-w-[76%] object-contain select-none filter drop-shadow-[0_18px_32px_rgba(0,0,0,0.88)] transition-transform duration-300 hover:scale-[1.02]"
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                target.src = masterBottleTransparent || '/assets/sinki-master-flacon-transparent.png';
              }}
            />
            <div className="w-[46%] h-[8px] bg-black/80 rounded-full blur-[4px] mt-1 pointer-events-none" />
            <div className="w-[62%] h-[14px] bg-black/45 rounded-full blur-[8px] -mt-1.5 pointer-events-none" />
          </div>

          {/* 2.5D Translucent Glass Card: Explanation & Notes */}
          <div
            style={FLOATING_CARD_STYLE}
            className={`mt-4 w-full p-3.5 rounded-[14px] space-y-2.5 backdrop-blur-md ${
              isBotanical
                ? 'border border-[#B8F5D0]/28'
                : 'border border-[#DFB76C]/35'
            }`}
          >
            <p className="font-body text-[12.5px] sm:text-[13px] text-white/95 font-normal leading-[1.52] italic text-center drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
              “{matchResult.hypnoticScript}”
            </p>

            {matchResult.accords && (
              <div className="pt-2 border-t border-white/12 flex flex-col items-center gap-0.5 text-center">
                <span className="font-body text-[11px] font-semibold text-[#B8F5D0] tracking-[0.02em]">
                  Komposisi Utama
                </span>
                <span className="font-body text-xs text-white/85 font-medium">
                  {matchResult.accords}
                </span>
              </div>
            )}
          </div>

          {/* Primary Action CTA */}
          <div className="mt-4 w-full shrink-0">
            <button
              type="button"
              onClick={handleOrderResult}
              className={`w-full min-h-[46px] py-3 px-5 rounded-[12px] font-body text-[13px] sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-[0_10px_26px_rgba(0,0,0,0.55)] active:scale-[0.98] transition-all cursor-pointer ${
                isBotanical
                  ? 'bg-gradient-to-r from-[#FFFFFF] via-[#E8FFF2] to-[#B8F5D0] text-[#051a0f] hover:brightness-105'
                  : 'champagne-gold-btn text-slate-950 hover:brightness-105'
              }`}
            >
              <ShoppingBag size={16} className="shrink-0" />
              <span>Ambil Racikan Ini Sekarang</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // 2. TAMPILAN UTAMA: KONSULTASI REAL-TIME MINSKI
  // ==========================================
  return (
    <div
      className={`relative w-full h-full flex flex-col sinki-arch-canvas text-slate-100 overflow-hidden sinki-screen-soft-fade ${
        isBotanical ? 'sinki-botanical-collection' : ''
      }`}
    >
      {/* Warm Golden-Emerald Sunbeam Atmospheric Overlay (Preserves Forest, Leaves & Water) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background: isBotanical
            ? 'radial-gradient(65% 42% at 68% 6%, rgba(235, 224, 152, 0.22) 0%, rgba(163, 210, 120, 0.08) 46%, transparent 78%), linear-gradient(180deg, rgba(4, 15, 9, 0.18) 0%, rgba(4, 15, 9, 0.08) 38%, rgba(4, 15, 9, 0.42) 100%)'
            : 'radial-gradient(circle at 50% 25%, rgba(197, 160, 89, 0.14) 0%, transparent 70%)',
        }}
      />

      {/* Header Bar (Circular Back + Frosted Capsule Title + History/Sound) */}
      <header className="relative z-20 w-full max-w-md mx-auto px-4 pt-3 pb-1 shrink-0 flex items-center gap-2.5">
        <button
          type="button"
          onClick={onBackToHome}
          aria-label="Kembali ke Beranda"
          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 backdrop-blur-md transition-all active:scale-95 cursor-pointer ${
            isBotanical
              ? 'bg-[#081b10]/60 border border-[#B8F5D0]/28 hover:border-[#B8F5D0]/65 shadow-[0_4px_14px_rgba(0,0,0,0.45)]'
              : 'sinki-arch-bar border border-[#DFB76C]/35 text-slate-200 hover:text-white'
          }`}
        >
          <ArrowLeft size={16} className={isBotanical ? 'text-white' : 'text-[#DFB76C]'} />
        </button>

        <div className="flex-1 min-w-0 flex items-center justify-center px-2">
          <span
            className={`font-body text-[13px] font-medium tracking-[0.04em] truncate drop-shadow-[0_1px_6px_rgba(0,0,0,0.92)] ${
              isBotanical ? 'text-white/95' : 'text-[#DFB76C]'
            }`}
          >
            Racik Aroma · SINKI
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {chatHistory.length > 0 && (
            <button
              type="button"
              onClick={() => setIsHistoryOpen(true)}
              className={`h-9 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-all active:scale-95 whitespace-nowrap backdrop-blur-md ${
                isBotanical
                  ? 'bg-[#081b10]/60 border border-[#B8F5D0]/28 hover:border-[#B8F5D0]/65 text-white shadow-[0_4px_14px_rgba(0,0,0,0.45)]'
                  : 'sinki-arch-bar border border-[#DFB76C]/30 text-amber-200 hover:text-white'
              }`}
              title="Lihat Riwayat Konsultasi"
            >
              <History size={13} className={isBotanical ? 'text-[#B8F5D0]' : 'text-[#DFB76C]'} />
              <span className="tabular-nums">{chatHistory.length}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (isSpeaking) handleBargeIn();
              setIsMuted((prev) => !prev);
              onShowToastRef.current?.(!isMuted ? 'Suara dinonaktifkan' : 'Suara aktif 🔊');
            }}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer backdrop-blur-md active:scale-95 ${
              isBotanical
                ? 'bg-[#081b10]/60 border border-[#B8F5D0]/28 hover:border-[#B8F5D0]/65 shadow-[0_4px_14px_rgba(0,0,0,0.45)]'
                : 'sinki-arch-bar border border-[#DFB76C]/30 text-amber-200 hover:text-white'
            }`}
            title={isMuted ? 'Nyalakan Suara' : 'Matikan Suara'}
          >
            {isMuted ? (
              <VolumeX size={16} className={isBotanical ? 'text-white/80' : 'text-slate-400'} />
            ) : (
              <Volume2 size={16} className={isBotanical ? 'text-white' : 'text-[#DFB76C]'} />
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-4 pt-1 pb-24 sm:pb-28 flex flex-col justify-between max-w-md mx-auto w-full">
        {/* 1. Hero Split: Left MinSKI Mascot | Right Brand Title + Subhead + MinSKI Glass Card */}
        <div className="w-full grid grid-cols-[43%_1fr] items-center gap-2 pt-1 shrink-0">
          {/* Left: MinSKI Mascot */}
          <div className="relative flex flex-col items-center justify-center select-none">
            {isSpeaking && (
              <div className="absolute top-[45%] left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none w-44 h-44 rounded-full minski-voice-halo" />
            )}

            {(isSpeaking || isThinking) && (
              <div className="absolute inset-0 pointer-events-none overflow-hidden">
                <span className="absolute top-4 left-[18%] w-1.5 h-1.5 rounded-full bg-[#E7D294] minski-particle minski-particle-1" />
                <span className="absolute top-10 right-[18%] w-2 h-2 rounded-full bg-[#B8F5D0] minski-particle minski-particle-2" />
                <span className="absolute top-16 left-[22%] w-1.5 h-1.5 rounded-full bg-white/90 minski-particle minski-particle-3" />
                <span className="absolute top-12 right-[24%] w-1.5 h-1.5 rounded-full bg-[#E7D294] minski-particle minski-particle-4" />
              </div>
            )}

            <div
              className={`relative z-10 flex flex-col items-center transition-all duration-300 ${
                isSpeaking
                  ? 'minski-speaking-active'
                  : isThinking
                  ? 'minski-thinking-active'
                  : isListening
                  ? 'minski-listening-active'
                  : 'minski-float-anim'
              }`}
            >
              <img
                src="/assets/sinki_minski.png"
                alt="MinSKI Konsultan Aroma"
                loading="eager"
                referrerPolicy="no-referrer"
                className={`h-[172px] sm:h-[196px] w-auto object-contain transition-all duration-300 drop-shadow-[0_14px_22px_rgba(0,0,0,0.72)] ${
                  isSpeaking
                    ? 'brightness-105'
                    : isThinking
                    ? 'brightness-100'
                    : 'brightness-98'
                }`}
              />
            </div>

            {/* Grounding Moss Rock Contact Shadow */}
            <div className="w-[74%] h-3.5 bg-black/70 rounded-full blur-[6px] -mt-2 pointer-events-none" />
          </div>

          {/* Right: Editorial Title + SINKI Hairline + Tagline + MINSKI Consultation Card */}
          <div className="flex flex-col items-center text-center min-w-0">
            <h1 className="font-heading text-[20px] sm:text-[23px] font-bold tracking-[0.04em] uppercase leading-tight sinki-racik-gold-text whitespace-nowrap">
              RACIK AROMA
            </h1>

            {/* SINKI Flanked Hairline */}
            <div className="flex items-center justify-center gap-2.5 w-full mt-1.5 px-1">
              <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#E7D294]/65" />
              <span className="font-body text-[11px] sm:text-xs font-semibold tracking-[0.34em] text-white/95 pl-[0.34em] shrink-0">
                SINKI
              </span>
              <span className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#E7D294]/65" />
            </div>

            {/* Soft Translucent Tagline */}
            <div className="mt-2.5 w-full py-1.5 px-2.5 rounded-[12px] bg-[#06140c]/42 border border-white/10 backdrop-blur-[3px]">
              <p className="font-body text-[11.5px] sm:text-xs italic leading-[1.38] text-white/92">
                Kreasi aroma,
                <br />
                sesuai dengan karaktermu
              </p>
            </div>

            {/* MINSKI Glass Consultation Card */}
            <div
              className="mt-2.5 w-full rounded-[15px] bg-[#07190e]/64 border border-[#B8F5D0]/28 backdrop-blur-md px-3 py-2.5 flex items-center justify-between gap-2 text-left shadow-[0_10px_24px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.16)]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {/* Thin Minimalist Jewel Flacon (Botol Permata Tipis) */}
                <svg
                  viewBox="0 0 32 32"
                  fill="none"
                  aria-hidden="true"
                  className="w-7 h-7 shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]"
                >
                  {/* Faceted Jewel Stopper */}
                  <polygon
                    points="13.2,4.5 18.8,4.5 20.2,6.8 18.4,8.6 13.6,8.6 11.8,6.8"
                    stroke="#E7D294"
                    strokeWidth="1.2"
                    strokeLinejoin="round"
                  />
                  {/* Collar */}
                  <path
                    d="M14 8.6V10.6M18 8.6V10.6"
                    stroke="#E7D294"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                  />
                  {/* Faceted Crystal Jewel Body */}
                  <polygon
                    points="13,10.6 19,10.6 23.6,15.4 22.2,24.8 16,27.2 9.8,24.8 8.4,15.4"
                    stroke="#E7D294"
                    strokeWidth="1.2"
                    strokeLinejoin="round"
                  />
                  {/* Inner Facet Lines */}
                  <path
                    d="M13 10.6L11.8 15.8L16 27.2L20.2 15.8L19 10.6M8.6 15.5H23.4"
                    stroke="#E7D294"
                    strokeWidth="0.9"
                    strokeOpacity="0.65"
                    strokeLinejoin="round"
                  />
                  {/* Subtle Corner Star Sparkle */}
                  <path
                    d="M25.5 7.2L26 8.5L27.3 9L26 9.5L25.5 10.8L25 9.5L23.7 9L25 8.5L25.5 7.2Z"
                    fill="#E7D294"
                  />
                </svg>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-heading text-[12.5px] sm:text-[13px] font-bold tracking-[0.06em] uppercase text-white leading-tight">
                      MINSKI
                    </span>
                    {isSpeaking && (
                      <span className="flex items-end gap-[2px] h-2.5">
                        <span className="w-[2px] bg-[#B8F5D0] rounded-full minski-eq-bar-1" />
                        <span className="w-[2px] bg-[#E7D294] rounded-full minski-eq-bar-2" />
                        <span className="w-[2px] bg-[#B8F5D0] rounded-full minski-eq-bar-3" />
                      </span>
                    )}
                  </div>
                  <p className="font-body text-[10.5px] sm:text-[11px] text-white/85 leading-tight mt-0.5 truncate">
                    {isSpeaking
                      ? 'Sedang menjelaskan aroma'
                      : isThinking
                      ? 'Meracik rekomendasi...'
                      : isListening
                      ? 'Mendengarkan ceritamu...'
                      : 'Konsultasi Aroma Pribadi'}
                  </p>
                </div>
              </div>

              <ChevronRight size={14} className="text-white/75 shrink-0" />
            </div>
          </div>
        </div>

        {/* 2. Frosted Greeting / Dialogue Card with Top Golden Quote Emblem */}
        <div className="relative w-full mt-3.5 shrink-0">
          {minskiDialogue && (
            <div
              style={isBotanical ? FLOATING_CARD_STYLE : undefined}
              className={`relative w-full px-4 pt-4 pb-3.5 text-center animate-fadeIn ${
                isBotanical
                  ? 'rounded-[16px] border border-[#B8F5D0]/28 backdrop-blur-md'
                  : 'rounded-[14px] sinki-arch-bar border border-[#DFB76C]/35 backdrop-blur-md shadow-md'
              }`}
            >
              {/* Luminous Gold/Mint Top & Bottom Edge Highlights */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-[1px] inset-x-10 h-[1px] bg-gradient-to-r from-transparent via-[#E7D294]/75 to-transparent"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-[1px] inset-x-12 h-[1.5px] bg-gradient-to-r from-transparent via-[#E7D294]/85 to-transparent"
              />

              {/* Centered Golden Quotation Mark Badge */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-3.5 left-1/2 -translate-x-1/2 px-2 font-heading text-[26px] leading-none font-bold sinki-racik-gold-text select-none"
              >
                “
              </span>

              <div className="max-h-[96px] overflow-y-auto no-scrollbar">
                <p
                  className={`font-body text-[12.5px] sm:text-[13.5px] leading-[1.5] italic ${
                    isBotanical
                      ? 'text-white/95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]'
                      : 'text-slate-200/95'
                  }`}
                >
                  “{minskiDialogue}”
                </p>
              </div>
            </div>
          )}

          {/* Live Voice Status / Barge-In Indicator (Visible Only When Active) */}
          {(interruptedNotice || isSpeaking || isListening || isThinking || isVoiceMode) && (
            <div className="mt-2 flex flex-col items-center gap-1.5">
              {interruptedNotice && (
                <div className="py-1 px-3 rounded-full bg-black/55 border border-[#B8F5D0]/40 text-[11px] font-semibold text-[#E8FFF2] flex items-center gap-1.5 minski-bargein-flash">
                  <Zap size={11} className="text-[#B8F5D0]" />
                  <span>Mendengarkan ucapan Kakak...</span>
                </div>
              )}

              {isSpeaking ? (
                <div className="inline-flex items-center gap-2 py-1 px-3.5 rounded-full bg-emerald-500/20 border border-[#B8F5D0]/45 text-[#E8FFF2] text-xs font-medium shadow-sm backdrop-blur-md">
                  <div className="flex items-end gap-[2px] h-3">
                    <span className="w-[2px] bg-[#B8F5D0] rounded-full minski-eq-bar-1" />
                    <span className="w-[2px] bg-emerald-300 rounded-full minski-eq-bar-2" />
                    <span className="w-[2px] bg-[#B8F5D0] rounded-full minski-eq-bar-3" />
                    <span className="w-[2px] bg-white rounded-full minski-eq-bar-4" />
                  </div>
                  <span>MinSKI berbicara</span>
                  <button
                    type="button"
                    onClick={() => handleBargeIn(true)}
                    className="ml-1 text-[11px] text-[#B8F5D0] hover:text-white underline font-semibold cursor-pointer"
                  >
                    Potong
                  </button>
                </div>
              ) : isListening ? (
                <div className="inline-flex items-center gap-1.5 py-1 px-3.5 rounded-full bg-emerald-500/20 border border-[#B8F5D0]/45 text-[#E8FFF2] text-xs font-medium shadow-sm max-w-full backdrop-blur-md">
                  <Mic size={13} className="text-[#B8F5D0] shrink-0" />
                  <span className="truncate">
                    {liveUserTranscript ? `"${liveUserTranscript}"` : 'Mendengarkan ucapanmu...'}
                  </span>
                </div>
              ) : isThinking ? (
                <div className="inline-flex items-center gap-1.5 py-1 px-3.5 rounded-full bg-black/50 border border-[#B8F5D0]/35 text-[#E8FFF2] text-xs font-medium backdrop-blur-md">
                  <Sparkles size={12} className="animate-spin text-[#B8F5D0]" />
                  <span>Meracik aroma karaktermu...</span>
                </div>
              ) : isVoiceMode ? (
                <div className="inline-flex items-center gap-1.5 py-1 px-3 rounded-full bg-black/45 border border-[#B8F5D0]/30 text-[11px] text-[#B8F5D0] tabular-nums backdrop-blur-md">
                  <span>Sesi suara aktif · {formatSessionTime(sessionSeconds)}</span>
                </div>
              ) : null}
            </div>
          )}

          {/* Ready Recommendation Card (Shown Only When Ready) */}
          {matchResult && (
            <button
              type="button"
              onClick={() => {
                handleBargeIn();
                setScreenMode('result');
              }}
              style={isBotanical ? FLOATING_CARD_STYLE : undefined}
              className={`mt-2.5 group relative w-full text-left overflow-hidden flex items-center justify-between gap-3 animate-fadeIn cursor-pointer transition-all active:scale-[0.98] ${
                isBotanical
                  ? 'p-2.5 rounded-[14px] border border-[#B8F5D0]/42 hover:border-[#B8F5D0]/75 backdrop-blur-md'
                  : 'p-2.5 rounded-[12px] sinki-arch-bar border border-[#DFB76C]/60 shadow-[0_8px_24px_rgba(0,0,0,0.7)]'
              }`}
            >
              {isBotanical && matchedCatImage && (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-45"
                    style={{ background: matchedCatVisual.glow }}
                  />
                  <img
                    src={matchedCatImage}
                    alt=""
                    aria-hidden="true"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className={`pointer-events-none absolute right-0 inset-y-0 w-[52%] h-full object-cover ${matchedCatVisual.varPos} sinki-botanical-art-variant ${
                      matchedCatVisual.isDarkSubject ? 'sinki-botanical-art-pro' : ''
                    }`}
                  />
                </>
              )}

              <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-10 h-10 rounded-[9px] flex items-center justify-center p-1 shrink-0 ${
                    isBotanical
                      ? 'bg-black/45 border border-[#B8F5D0]/35'
                      : 'bg-black/60 border border-[#DFB76C]/40'
                  }`}
                >
                  <img
                    src={matchResult.photoUrl}
                    alt={matchResult.perfumeName}
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain drop-shadow"
                  />
                </div>
                <div className="min-w-0">
                  <span
                    className={`text-[10.5px] font-semibold block ${
                      isBotanical ? 'text-[#B8F5D0]' : 'text-[#DFB76C]'
                    }`}
                  >
                    Rekomendasi Racikan Siap
                  </span>
                  <h4 className="font-heading text-xs sm:text-[13px] font-bold text-white truncate">
                    {matchResult.perfumeName}
                  </h4>
                  <p className="text-[11px] text-white/80 truncate">
                    {matchResult.categoryLabel}
                  </p>
                </div>
              </div>

              <span
                className={`relative z-10 py-1.5 px-3 rounded-full text-[11px] font-semibold shrink-0 flex items-center gap-1 whitespace-nowrap ${
                  isBotanical
                    ? 'sinki-racik-cta-btn'
                    : 'champagne-gold-btn text-slate-950'
                }`}
              >
                <span>Lihat Botol</span>
                <ChevronRight size={13} />
              </span>
            </button>
          )}

          {/* Concise Mic Denied Banner */}
          {micDenied && (
            <div className="mt-2.5 p-2.5 rounded-[12px] bg-rose-950/65 border border-rose-400/45 text-[11px] text-rose-100 flex items-start justify-between gap-2 backdrop-blur-md">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 font-semibold text-rose-200">
                  <AlertCircle size={13} className="shrink-0" />
                  <span>Izin mikrofon terblokir di browser</span>
                </div>
                <p className="text-[10.5px] text-white/85 leading-relaxed">
                  Aktifkan izin mikrofon di setelan browser, atau langsung ketik aroma impianmu di kolom bawah.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMicDenied(false)}
                className="p-1 text-white/70 hover:text-white shrink-0 cursor-pointer"
                title="Tutup info"
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>

        {/* 3. Compact Luminous Voice CTA + "atau" Divider + Text Input Capsule */}
        <div className="w-full max-w-[308px] mx-auto shrink-0 pt-2 space-y-2">
          {/* Primary Voice CTA Pill (Slim & Compact) */}
          <button
            type="button"
            onClick={toggleVoiceMode}
            className={`w-full min-h-[40px] pl-3.5 pr-1.5 py-1 rounded-full flex items-center justify-between gap-2.5 text-xs font-semibold transition-all duration-200 cursor-pointer active:scale-[0.98] ${
              isVoiceMode
                ? 'bg-rose-600/90 hover:bg-rose-500 text-white border border-rose-300/60 shadow-[0_0_20px_rgba(225,29,72,0.45)]'
                : isBotanical
                ? 'sinki-racik-cta-btn hover:brightness-[1.03]'
                : 'champagne-gold-btn text-slate-950 shadow-[0_6px_18px_rgba(0,0,0,0.45)] hover:brightness-105'
            }`}
          >
            <span className="w-4 shrink-0 flex items-center justify-center">
              {isVoiceMode ? (
                <MicOff size={15} className="text-white" />
              ) : (
                <Wand2 size={15} />
              )}
            </span>

            <span className="flex-1 text-center truncate tabular-nums">
              {isVoiceMode
                ? `Akhiri Konsultasi · ${formatSessionTime(sessionSeconds)}`
                : 'Bicara Langsung dengan MinSKI'}
            </span>

            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-transform ${
                isVoiceMode
                  ? 'bg-black/25 text-white'
                  : isBotanical
                  ? 'sinki-racik-cta-badge'
                  : 'bg-slate-950/15 text-slate-950'
              }`}
            >
              <ArrowRight size={13} />
            </span>
          </button>

          {/* "atau" Hairline Divider */}
          <div className="flex items-center justify-center gap-2.5 px-8">
            <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#E7D294]/50" />
            <span className="font-body text-[10.5px] font-medium text-white/85 shrink-0">
              atau
            </span>
            <span className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#E7D294]/50" />
          </div>

          {/* Bottom Frosted Text Input Pill (Slim & Compact) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendTextMessage(typedMessage);
            }}
            className={`w-full h-[38px] rounded-full flex items-center gap-1.5 pl-1.5 pr-1 backdrop-blur-md transition-colors ${
              isBotanical
                ? `bg-[#07190e]/64 border ${
                    micDenied
                      ? 'border-rose-400/75'
                      : 'border-[#B8F5D0]/28 focus-within:border-[#B8F5D0]/65'
                  } shadow-[0_6px_18px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.14)]`
                : `sinki-arch-input border ${
                    micDenied
                      ? 'border-rose-400/75'
                      : 'border-[#DFB76C]/30 focus-within:border-[#DFB76C]/65'
                  }`
            }`}
          >
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
            >
              <Keyboard
                size={14}
                className={isBotanical ? 'sinki-racik-mint-icon' : 'text-[#DFB76C]'}
              />
            </span>

            <input
              type="text"
              value={typedMessage}
              onChange={(e) => setTypedMessage(e.target.value)}
              placeholder="Atau ketik wangi impianmu di sini..."
              className="flex-1 min-w-0 bg-transparent py-1 text-[11.5px] sm:text-xs text-white placeholder:text-white/65 focus:outline-none"
            />

            <button
              type="submit"
              disabled={!typedMessage.trim() || isThinking}
              className={`w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 disabled:opacity-45 ${
                isBotanical
                  ? 'bg-white/16 hover:bg-[#B8F5D0] border border-white/18 text-white hover:text-[#081C11]'
                  : 'bg-[#DFB76C] text-slate-950 hover:bg-[#F0DFB6]'
              }`}
              title="Kirim ke MinSKI"
            >
              <Send size={12} />
            </button>
          </form>
        </div>
      </div>

      {/* Modal Riwayat Konsultasi (Selaras 2.5D Botanical Crystal) */}
      {isHistoryOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs sinki-backdrop-in"
          onClick={() => setIsHistoryOpen(false)}
        >
          <div
            className="relative w-full max-w-md h-[78vh] max-h-[560px] rounded-[14px] sinki-arch-modal sinki-modal-has-backdrop border border-[#B8F5D0]/32 flex flex-col overflow-hidden sinki-sheet-elevation font-body"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Unified Category Art Backdrop */}
            <div
              aria-hidden="true"
              className="pointer-events-none !absolute inset-0 !z-0 overflow-hidden rounded-[inherit]"
            >
              <img
                src={resultBackdropImg}
                alt=""
                decoding="async"
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover ${resultAura.objectPos} sinki-modal-depth-art opacity-65 select-none`}
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(3, 11, 7, 0.78) 0%, rgba(3, 11, 7, 0.58) 50%, rgba(3, 11, 7, 0.84) 100%)',
                }}
              />
            </div>

            <div className="relative z-10 px-4 py-3.5 border-b border-white/15 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <History size={16} className="text-[#B8F5D0] shrink-0" />
                <h3 className="font-heading text-sm font-bold text-white truncate">
                  Riwayat Konsultasi
                </h3>
                <span className="text-[11px] text-[#B8F5D0] font-medium tabular-nums shrink-0">
                  · {chatHistory.length} pesan
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsHistoryOpen(false)}
                className="w-8 h-8 rounded-[8px] bg-black/50 border border-white/22 hover:border-[#B8F5D0]/70 flex items-center justify-center text-white/90 hover:text-white transition-colors cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar p-4 space-y-3">
              {chatHistory.length === 0 ? (
                <div className="py-12 text-center text-white/75 text-xs">
                  Belum ada percakapan. Mulai bicara atau ketik pesan sekarang!
                </div>
              ) : (
                chatHistory.map((item, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col ${item.sender === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px]">
                      <span className="font-semibold text-[#B8F5D0]">
                        {item.sender === 'user' ? 'Kakak' : 'MinSKI'}
                      </span>
                      {item.time && (
                        <span className="text-white/55 tabular-nums">· {item.time}</span>
                      )}
                    </div>
                    <div
                      style={FLOATING_CARD_STYLE}
                      className={`max-w-[85%] p-3 rounded-[12px] text-xs leading-[1.5] text-white ${
                        item.sender === 'user'
                          ? 'border border-[#B8F5D0]/45 rounded-br-[4px]'
                          : 'border border-white/18 rounded-bl-[4px] italic'
                      }`}
                    >
                      {item.text}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="relative z-10 p-3.5 border-t border-white/15 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setIsHistoryOpen(false)}
                className="w-full py-2.5 px-4 rounded-[10px] bg-gradient-to-r from-[#FFFFFF] via-[#E8FFF2] to-[#B8F5D0] text-[#051a0f] text-xs font-semibold shadow-md hover:brightness-105 transition-all cursor-pointer"
              >
                Tutup Riwayat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
