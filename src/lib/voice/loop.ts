'use client';

import { MicListener, blobToBase64 } from './mic';
import { speak, stopSpeaking, unlockAudio } from './tts';

export type LoopState = 'idle' | 'listening' | 'user-speaking' | 'thinking' | 'speaking';

export interface VoiceLoopOptions {
  /** يستخدم الذكاء الاصطناعي في السيرفر لفهم الكلام (أدق ولكل المتصفحات) */
  serverSTT: boolean;
  /** يحوّل كلام المستخدم لرد (بيكلم الـ agent) */
  onUserText: (text: string) => Promise<string | null>;
  onState?: (s: LoopState) => void;
  onTranscript?: (text: string) => void;
  onLevel?: (l: number) => void;
  onError?: (msg: string) => void;
}

/**
 * محادثة صوتية طبيعية:
 * - بيسمع لحد ما الشخص يسكت، يفهم الكلام، ويرد بالصوت.
 * - لو الشخص قاطع الذكاء وهو بيتكلم → الذكاء يسكت فوراً ويسمع.
 * - لو الشخص اتكلم والذكاء لسه بيفكر → الرد القديم يتلغي ويتعامل مع الكلام الجديد.
 */
export class VoiceLoop {
  private mic: MicListener | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private rec: any = null;
  private state: LoopState = 'idle';
  private turn = 0;
  private muted = false;
  private stopped = false;

  constructor(private opts: VoiceLoopOptions) {}

  private set(s: LoopState) {
    this.state = s;
    this.opts.onState?.(s);
  }

  getState() {
    return this.state;
  }

  async start() {
    unlockAudio();
    this.stopped = false;
    this.mic = new MicListener({
      silenceMs: 850,
      maxUtteranceMs: 20000,
      onLevel: this.opts.onLevel,
      onSpeechStart: () => this.handleSpeechStart(),
      onUtterance: (wav) => {
        if (this.opts.serverSTT) this.handleUtterance(wav);
      },
    });
    await this.mic.start();
    if (!this.opts.serverSTT) this.startBrowserRecognition();
    this.set('listening');
  }

  /** الذكاء يتكلم (أول تحية مثلاً) */
  say(text: string) {
    const myTurn = ++this.turn;
    this.speakReply(text, myTurn);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (m) this.mic?.pause();
    else this.mic?.resume();
  }

  /** المستخدم بعت رسالة مكتوبة بدل الكلام */
  async sendText(text: string) {
    stopSpeaking();
    await this.process(text, ++this.turn);
  }

  interrupt() {
    this.turn++;
    stopSpeaking();
    if (this.mic) this.mic.playbackActive = false;
    this.set('listening');
  }

  stop() {
    this.stopped = true;
    this.turn++;
    stopSpeaking();
    this.mic?.stop();
    this.mic = null;
    try {
      this.rec?.abort();
    } catch {
      /* ignore */
    }
    this.rec = null;
    this.set('idle');
  }

  private handleSpeechStart() {
    if (this.muted) return;
    if (this.state === 'speaking' || this.state === 'thinking') {
      // مقاطعة: الذكاء يسكت فوراً
      this.turn++;
      stopSpeaking();
      if (this.mic) this.mic.playbackActive = false;
      this.resumeBrowserRecognition();
    }
    this.set('user-speaking');
  }

  private async handleUtterance(wav: Blob) {
    if (this.muted || this.stopped) return;
    const myTurn = ++this.turn;
    this.set('thinking');
    try {
      const res = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio: await blobToBase64(wav) }),
      });
      const data = await res.json().catch(() => ({}));
      if (myTurn !== this.turn) return;
      const text = String(data.text || '').trim();
      if (!res.ok || !text) {
        this.set('listening');
        return;
      }
      await this.process(text, myTurn);
    } catch {
      if (myTurn === this.turn) this.set('listening');
    }
  }

  private async process(text: string, myTurn: number) {
    this.opts.onTranscript?.(text);
    this.set('thinking');
    try {
      const reply = await this.opts.onUserText(text);
      if (myTurn !== this.turn || this.stopped) return; // اتقاطع أثناء التفكير
      if (reply) this.speakReply(reply, myTurn);
      else this.set('listening');
    } catch (e) {
      this.opts.onError?.(e instanceof Error ? e.message : 'خطأ');
      if (myTurn === this.turn) this.set('listening');
    }
  }

  private speakReply(text: string, myTurn: number) {
    if (this.stopped) return;
    this.set('speaking');
    if (this.mic) this.mic.playbackActive = true;
    this.pauseBrowserRecognition();
    speak(text, {
      onEnd: () => {
        if (this.mic) this.mic.playbackActive = false;
        if (myTurn === this.turn && !this.stopped) {
          this.set('listening');
          this.resumeBrowserRecognition();
        }
      },
    });
  }

  // ---------- بديل لما مفيش AI صوتي: التعرف على الكلام من المتصفح ----------
  private startBrowserRecognition() {
    const w = window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      this.opts.onError?.('المتصفح ده مش بيدعم فهم الكلام. استخدم كروم أو إيدج أو سفاري، أو اكتب في الشات.');
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec: any = new SR();
    rec.lang = 'ar-EG';
    rec.continuous = true;
    rec.interimResults = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (e: any) => {
      const r = e.results[e.results.length - 1];
      if (!r?.isFinal || this.state === 'speaking') return;
      const text = String(r[0]?.transcript || '').trim();
      if (text) this.process(text, ++this.turn);
    };
    rec.onend = () => {
      if (!this.stopped && this.state !== 'speaking') {
        try {
          rec.start();
        } catch {
          /* already started */
        }
      }
    };
    this.rec = rec;
    try {
      rec.start();
    } catch {
      /* ignore */
    }
  }

  private pauseBrowserRecognition() {
    try {
      this.rec?.stop();
    } catch {
      /* ignore */
    }
  }

  private resumeBrowserRecognition() {
    try {
      this.rec?.start();
    } catch {
      /* ignore */
    }
  }
}
