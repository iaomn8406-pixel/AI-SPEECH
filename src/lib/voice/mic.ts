'use client';

/**
 * التقاط المايك + كشف الكلام (VAD) — بيشتغل على كل المتصفحات (كروم، سفاري آيفون، فايرفوكس، إيدج).
 * بنسجل PCM خام ونحوله WAV 16kHz عشان أي مزود AI يفهمه.
 */

export interface MicOptions {
  /** مدة الصمت اللي بعدها نعتبر الجملة خلصت */
  silenceMs?: number;
  /** أقصى مدة للجملة الواحدة */
  maxUtteranceMs?: number;
  /** أقل مدة كلام عشان نعتبره كلام مش خبطة */
  minSpeechMs?: number;
  onSpeechStart?: () => void;
  onUtterance?: (wav: Blob, durationMs: number) => void;
  onLevel?: (level: number) => void;
}

export class MicListener {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private sink: GainNode | null = null;
  private chunks: Float32Array[] = [];
  private preroll: Float32Array[] = [];
  private speaking = false;
  private speechFrames = 0;
  private silenceStart = 0;
  private speechStart = 0;
  private noiseFloor = 0.01;
  private calibratedFrames = 0;
  private paused = false;
  /** أثناء كلام الذكاء: نرفع الحساسية عشان صدى السماعة ميتحسبش كلام */
  playbackActive = false;
  private opts: Required<Omit<MicOptions, 'onSpeechStart' | 'onUtterance' | 'onLevel'>> & MicOptions;

  constructor(opts: MicOptions = {}) {
    this.opts = { silenceMs: 900, maxUtteranceMs: 15000, minSpeechMs: 250, ...opts };
  }

  static isSupported() {
    return typeof window !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && Boolean(window.AudioContext || (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext);
  }

  async start() {
    if (this.ctx) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.processor = this.ctx.createScriptProcessor(2048, 1, 1);
    this.sink = this.ctx.createGain();
    this.sink.gain.value = 0;
    this.source.connect(this.processor);
    this.processor.connect(this.sink);
    this.sink.connect(this.ctx.destination);
    this.processor.onaudioprocess = (e) => this.onFrame(e.inputBuffer.getChannelData(0));
  }

  pause() {
    this.paused = true;
    this.reset();
  }

  resume() {
    this.paused = false;
  }

  stop() {
    try {
      this.processor?.disconnect();
      this.source?.disconnect();
      this.sink?.disconnect();
      this.stream?.getTracks().forEach((t) => t.stop());
      this.ctx?.close();
    } catch {
      /* ignore */
    }
    this.ctx = null;
    this.stream = null;
    this.reset();
  }

  /** ينهي الجملة الحالية فوراً (زر "خلصت") */
  flush() {
    if (this.speaking) this.finishUtterance();
  }

  private reset() {
    this.chunks = [];
    this.speaking = false;
    this.speechFrames = 0;
    this.silenceStart = 0;
  }

  private onFrame(input: Float32Array) {
    const frame = new Float32Array(input);
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length);
    this.opts.onLevel?.(Math.min(1, rms * 12));
    if (this.paused || !this.ctx) return;

    // معايرة مستوى الضوضاء أول نص ثانية، وبعدها تتحدث ببطء وقت السكوت
    if (this.calibratedFrames < 10) {
      this.noiseFloor = this.calibratedFrames === 0 ? rms : this.noiseFloor * 0.7 + rms * 0.3;
      this.calibratedFrames++;
      return;
    }
    if (!this.speaking) this.noiseFloor = this.noiseFloor * 0.98 + Math.min(rms, 0.05) * 0.02;

    const base = Math.max(0.012, this.noiseFloor * 2.8);
    const threshold = this.playbackActive ? Math.max(base * 2.5, 0.045) : base;
    const now = performance.now();
    const frameMs = (frame.length / this.ctx.sampleRate) * 1000;

    if (rms > threshold) {
      this.silenceStart = 0;
      if (!this.speaking) {
        this.speechFrames++;
        this.preroll.push(frame);
        if (this.speechFrames * frameMs >= 120) {
          this.speaking = true;
          this.speechStart = now - this.speechFrames * frameMs;
          this.chunks = [...this.preroll];
          this.opts.onSpeechStart?.();
        }
      } else {
        this.chunks.push(frame);
      }
    } else {
      if (this.speaking) {
        this.chunks.push(frame);
        if (!this.silenceStart) this.silenceStart = now;
        if (now - this.silenceStart > this.opts.silenceMs) this.finishUtterance();
      } else {
        this.speechFrames = Math.max(0, this.speechFrames - 1);
      }
    }
    // نحتفظ بآخر ~300ms قبل بداية الكلام عشان أول حرف ميتقطعش
    this.preroll.push(frame);
    const maxPre = Math.ceil(300 / frameMs);
    if (this.preroll.length > maxPre) this.preroll.splice(0, this.preroll.length - maxPre);

    if (this.speaking && now - this.speechStart > this.opts.maxUtteranceMs) this.finishUtterance();
  }

  private finishUtterance() {
    if (!this.ctx) return;
    const duration = performance.now() - this.speechStart;
    const chunks = this.chunks;
    this.reset();
    if (duration < this.opts.minSpeechMs) return;
    const wav = encodeWav(chunks, this.ctx.sampleRate, 16000);
    this.opts.onUtterance?.(wav, duration);
  }
}

/** تسجيل جملة واحدة: بيستنى الطفل يتكلم ويقف لوحده لما يسكت */
export function recordOneUtterance(opts: { timeoutMs?: number; onLevel?: (l: number) => void; onSpeechStart?: () => void } = {}): {
  promise: Promise<{ wav: Blob | null; heard: boolean }>;
  stop: () => void;
} {
  let mic: MicListener | null = null;
  let done = false;
  let resolveFn: (v: { wav: Blob | null; heard: boolean }) => void = () => {};
  let heard = false;
  const finish = (wav: Blob | null) => {
    if (done) return;
    done = true;
    mic?.stop();
    resolveFn({ wav, heard: heard || Boolean(wav) });
  };
  const promise = new Promise<{ wav: Blob | null; heard: boolean }>((resolve, reject) => {
    resolveFn = resolve;
    mic = new MicListener({
      silenceMs: 1100,
      maxUtteranceMs: 9000,
      onLevel: opts.onLevel,
      onSpeechStart: () => {
        heard = true;
        opts.onSpeechStart?.();
      },
      onUtterance: (wav) => finish(wav),
    });
    mic.start().catch(reject);
    setTimeout(() => {
      if (!done && !heard) finish(null);
    }, opts.timeoutMs ?? 7000);
    setTimeout(() => {
      if (!done) mic?.flush();
      setTimeout(() => finish(null), 300);
    }, (opts.timeoutMs ?? 7000) + 9000);
  });
  return {
    promise,
    stop: () => {
      if (mic && !done) {
        mic.flush();
        setTimeout(() => finish(null), 200);
      }
    },
  };
}

function encodeWav(chunks: Float32Array[], inRate: number, outRate: number): Blob {
  const length = chunks.reduce((a, c) => a + c.length, 0);
  const merged = new Float32Array(length);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  // تقليل معدل العينة (متوسط بسيط)
  const ratio = inRate / outRate;
  const outLen = Math.floor(merged.length / ratio);
  const pcm = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(merged.length, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = start; j < end; j++) s += merged[j];
    const v = Math.max(-1, Math.min(1, s / Math.max(1, end - start)));
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);
  const write = (o: number, str: string) => [...str].forEach((ch, i) => view.setUint8(o + i, ch.charCodeAt(0)));
  write(0, 'RIFF');
  view.setUint32(4, 36 + pcm.length * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, outRate, true);
  view.setUint32(28, outRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, pcm.length * 2, true);
  new Int16Array(buffer, 44).set(pcm);
  return new Blob([buffer], { type: 'audio/wav' });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < buf.length; i += step) binary += String.fromCharCode(...buf.subarray(i, i + step));
  return btoa(binary);
}

export function micErrorMessage(err: unknown): string {
  const name = (err as { name?: string })?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'المتصفح مانع المايك. اسمح بالمايكروفون من علامة القفل جنب عنوان الموقع.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'مفيش مايكروفون متوصل بالجهاز.';
  if (name === 'NotReadableError') return 'المايك مستخدم في برنامج تاني. اقفله وجرب تاني.';
  return 'تعذر تشغيل المايكروفون على الجهاز ده.';
}
