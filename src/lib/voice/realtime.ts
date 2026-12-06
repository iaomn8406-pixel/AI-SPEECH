'use client';

/**
 * مكالمة لحظية (صوت ↔ صوت مباشرة) بدون تحويل لنص في النص:
 * - Gemini Live عن طريق WebSocket (توكن مؤقت)
 * - OpenAI Realtime عن طريق WebRTC (توكن مؤقت)
 * المقاطعة بتحصل من السيرفر نفسه: أول ما الشخص يتكلم الذكاء بيسكت.
 */

export type RealtimeState = 'connecting' | 'listening' | 'user-speaking' | 'speaking' | 'closed';

export interface RealtimeSession {
  provider: 'gemini' | 'openai';
  token: string;
  model: string;
  voice?: string;
  instructions: string;
  tools?: Array<{ name: string; description: string; parameters: unknown }>;
  maxMinutes: number;
}

export interface RealtimeHandlers {
  onState?: (s: RealtimeState) => void;
  onTranscript?: (role: 'user' | 'assistant', text: string) => void;
  onTool?: (name: string, args: Record<string, unknown>) => void;
  onLevel?: (level: number) => void;
  /** مستوى صوت سارة نفسها (لتحريك الشفايف): open = فتحة البق، wide = عرض البق */
  onOutputLevel?: (open: number, wide: number) => void;
  onError?: (msg: string) => void;
}

export interface RealtimeCall {
  start(): Promise<void>;
  stop(): void;
  setMuted(m: boolean): void;
  /** silent = رسالة داخلية لسارة متظهرش في الشات */
  sendText(text: string, silent?: boolean): void;
  /** فريم من كاميرا الطفل (JPEG base64) عشان سارة تشوفه */
  sendVideoFrame(jpegBase64: string): void;
}

export function createRealtimeCall(session: RealtimeSession, h: RealtimeHandlers): RealtimeCall {
  return session.provider === 'gemini' ? new GeminiLiveCall(session, h) : new OpenAIRealtimeCall(session, h);
}

async function getMic() {
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
}

/** بيقيس صوت سارة الخارج ويحوله لحركة شفايف */
function startOutputMeter(an: AnalyserNode, cb: ((open: number, wide: number) => void) | undefined) {
  if (!cb) return null;
  an.fftSize = 1024;
  an.smoothingTimeConstant = 0.5;
  const data = new Uint8Array(an.frequencyBinCount);
  const hz = an.context.sampleRate / an.fftSize;
  const band = (a: number, b: number) => {
    let sum = 0;
    const i0 = Math.floor(a / hz);
    const i1 = Math.min(data.length - 1, Math.ceil(b / hz));
    for (let i = i0; i <= i1; i++) sum += data[i];
    return sum / Math.max(1, i1 - i0 + 1) / 255;
  };
  return setInterval(() => {
    an.getByteFrequencyData(data);
    const low = band(150, 900);
    const high = band(1800, 4000);
    const open = Math.max(0, Math.min(1, (low * 0.7 + high * 0.6 - 0.08) * 2.2));
    const wide = Math.max(0, Math.min(1, high / (low + high + 0.001) * 1.8));
    cb(open, wide);
  }, 33);
}

function rms(buf: Float32Array) {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

// ============================================================ Gemini Live
class GeminiLiveCall implements RealtimeCall {
  private ws: WebSocket | null = null;
  private stream: MediaStream | null = null;
  private inCtx: AudioContext | null = null;
  private outCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private playing: AudioBufferSourceNode[] = [];
  private nextTime = 0;
  private muted = false;
  private ready = false;
  private userText = '';
  private botText = '';
  private outNode: AudioNode | null = null;
  private meter: ReturnType<typeof setInterval> | null = null;

  constructor(private s: RealtimeSession, private h: RealtimeHandlers) {}

  async start() {
    this.h.onState?.('connecting');
    this.stream = await getMic();
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.outCtx = new Ctx();
    this.inCtx = new Ctx();
    await Promise.all([this.outCtx.resume(), this.inCtx.resume()]);
    const an = this.outCtx.createAnalyser();
    an.connect(this.outCtx.destination);
    this.outNode = an;
    this.meter = startOutputMeter(an, this.h.onOutputLevel);

    const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(this.s.token)}`;
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error('timeout')), 12000);
      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            setup: {
              model: `models/${this.s.model}`,
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: this.s.voice || 'Kore' } } },
              },
              systemInstruction: { parts: [{ text: this.s.instructions }] },
              tools: this.s.tools?.length ? [{ functionDeclarations: this.s.tools }] : undefined,
              inputAudioTranscription: {},
              outputAudioTranscription: {},
            },
          })
        );
      };
      ws.onmessage = async (ev) => {
        const raw = typeof ev.data === 'string' ? ev.data : await (ev.data as Blob).text();
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(raw);
        } catch {
          return;
        }
        if (msg.setupComplete !== undefined && !this.ready) {
          this.ready = true;
          clearTimeout(timer);
          this.startMic();
          this.h.onState?.('listening');
          // التحية الأولى
          this.send({ clientContent: { turns: [{ role: 'user', parts: [{ text: 'ابدئي المكالمة الآن.' }] }], turnComplete: true } });
          resolve();
          return;
        }
        this.onServerMessage(msg);
      };
      ws.onerror = () => {
        clearTimeout(timer);
        if (!this.ready) reject(new Error('ws_error'));
        else this.h.onError?.('انقطع الاتصال بالمكالمة');
      };
      ws.onclose = (e) => {
        clearTimeout(timer);
        if (!this.ready) reject(new Error(e.reason || 'closed'));
        else this.h.onState?.('closed');
      };
    });
  }

  private send(obj: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
  }

  private startMic() {
    if (!this.inCtx || !this.stream) return;
    const src = this.inCtx.createMediaStreamSource(this.stream);
    const proc = this.inCtx.createScriptProcessor(4096, 1, 1);
    const sink = this.inCtx.createGain();
    sink.gain.value = 0;
    src.connect(proc);
    proc.connect(sink);
    sink.connect(this.inCtx.destination);
    const ratio = this.inCtx.sampleRate / 16000;
    proc.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0);
      this.h.onLevel?.(Math.min(1, rms(input) * 12));
      if (this.muted) return;
      const outLen = Math.floor(input.length / ratio);
      const pcm = new Int16Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const v = Math.max(-1, Math.min(1, input[Math.floor(i * ratio)]));
        pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
      }
      const bytes = new Uint8Array(pcm.buffer);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      this.send({ realtimeInput: { audio: { data: btoa(bin), mimeType: 'audio/pcm;rate=16000' } } });
    };
    this.processor = proc;
  }

  private onServerMessage(msg: Record<string, unknown>) {
    const sc = msg.serverContent as Record<string, unknown> | undefined;
    if (sc) {
      if (sc.interrupted) {
        this.stopPlayback();
        this.h.onState?.('user-speaking');
      }
      const input = (sc.inputTranscription as { text?: string } | undefined)?.text;
      if (input) {
        this.userText += input;
        this.h.onState?.('user-speaking');
      }
      const output = (sc.outputTranscription as { text?: string } | undefined)?.text;
      if (output) this.botText += output;
      const parts = ((sc.modelTurn as { parts?: Array<{ inlineData?: { data: string; mimeType?: string } }> } | undefined)?.parts || []);
      for (const p of parts) if (p.inlineData?.data) this.play(p.inlineData.data);
      if (sc.turnComplete || sc.generationComplete) this.flushTranscripts();
    }
    const tool = msg.toolCall as { functionCalls?: Array<{ id: string; name: string; args?: Record<string, unknown> }> } | undefined;
    if (tool?.functionCalls?.length) {
      for (const c of tool.functionCalls) this.h.onTool?.(c.name, c.args || {});
      this.send({ toolResponse: { functionResponses: tool.functionCalls.map((c) => ({ id: c.id, name: c.name, response: { result: 'ok' } })) } });
    }
    if (msg.goAway) this.h.onError?.('المكالمة قربت تخلص');
  }

  private flushTranscripts() {
    if (this.userText.trim()) this.h.onTranscript?.('user', this.userText.trim());
    if (this.botText.trim()) this.h.onTranscript?.('assistant', this.botText.trim());
    this.userText = '';
    this.botText = '';
  }

  private play(b64: string) {
    const ctx = this.outCtx;
    if (!ctx) return;
    const bin = atob(b64);
    const len = bin.length / 2;
    const buf = ctx.createBuffer(1, len, 24000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const v = (bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8)) << 16 >> 16;
      ch[i] = v / 0x8000;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.outNode || ctx.destination);
    const at = Math.max(ctx.currentTime + 0.02, this.nextTime);
    src.start(at);
    this.nextTime = at + buf.duration;
    this.playing.push(src);
    this.h.onState?.('speaking');
    src.onended = () => {
      this.playing = this.playing.filter((x) => x !== src);
      if (this.playing.length === 0) this.h.onState?.('listening');
    };
  }

  private stopPlayback() {
    for (const s of this.playing) {
      try {
        s.stop();
      } catch {
        /* ignore */
      }
    }
    this.playing = [];
    this.nextTime = 0;
  }

  setMuted(m: boolean) {
    this.muted = m;
  }

  sendVideoFrame(jpegBase64: string) {
    if (this.ready) this.send({ realtimeInput: { video: { data: jpegBase64, mimeType: 'image/jpeg' } } });
  }

  sendText(text: string, silent = false) {
    this.stopPlayback();
    if (!silent) this.h.onTranscript?.('user', text);
    this.send({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } });
  }

  stop() {
    this.stopPlayback();
    if (this.meter) clearInterval(this.meter);
    try {
      this.processor?.disconnect();
      this.ws?.close();
      this.stream?.getTracks().forEach((t) => t.stop());
      this.inCtx?.close();
      this.outCtx?.close();
    } catch {
      /* ignore */
    }
    this.ws = null;
    this.h.onState?.('closed');
  }
}

// ============================================================ OpenAI Realtime (WebRTC)
class OpenAIRealtimeCall implements RealtimeCall {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private stream: MediaStream | null = null;
  private audio: HTMLAudioElement | null = null;
  private levelTimer: ReturnType<typeof setInterval> | null = null;
  private ctx: AudioContext | null = null;
  private meter: ReturnType<typeof setInterval> | null = null;
  private lastFrame: string | null = null;
  private lastFrameSent = 0;

  constructor(private s: RealtimeSession, private h: RealtimeHandlers) {}

  async start() {
    this.h.onState?.('connecting');
    this.stream = await getMic();
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    await this.ctx.resume().catch(() => undefined);
    const pc = new RTCPeerConnection();
    this.pc = pc;
    this.audio = new Audio();
    this.audio.autoplay = true;
    this.audio.setAttribute('playsinline', 'true');
    pc.ontrack = (e) => {
      if (this.audio) this.audio.srcObject = e.streams[0];
      if (this.ctx && !this.meter) {
        const an = this.ctx.createAnalyser();
        this.ctx.createMediaStreamSource(e.streams[0]).connect(an);
        this.meter = startOutputMeter(an, this.h.onOutputLevel);
      }
    };
    pc.addTrack(this.stream.getAudioTracks()[0], this.stream);
    const dc = pc.createDataChannel('oai-events');
    this.dc = dc;
    dc.onmessage = (e) => this.onEvent(JSON.parse(e.data));
    const opened = new Promise<void>((res) => (dc.onopen = () => res()));

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const res = await fetch('https://api.openai.com/v1/realtime/calls', {
      method: 'POST',
      body: offer.sdp,
      headers: { Authorization: `Bearer ${this.s.token}`, 'Content-Type': 'application/sdp' },
    });
    if (!res.ok) throw new Error(`openai_sdp_${res.status}`);
    await pc.setRemoteDescription({ type: 'answer', sdp: await res.text() });
    await Promise.race([opened, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 12000))]);

    // مستوى صوت المايك للرسم
    const an = this.ctx.createAnalyser();
    an.fftSize = 512;
    this.ctx.createMediaStreamSource(this.stream).connect(an);
    const data = new Float32Array(an.fftSize);
    this.levelTimer = setInterval(() => {
      an.getFloatTimeDomainData(data);
      this.h.onLevel?.(Math.min(1, rms(data) * 12));
    }, 80);

    this.h.onState?.('listening');
    this.send({ type: 'response.create' }); // التحية الأولى
  }

  private send(obj: unknown) {
    if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify(obj));
  }

  private onEvent(ev: Record<string, unknown>) {
    switch (ev.type) {
      case 'input_audio_buffer.speech_started':
        this.h.onState?.('user-speaking');
        // صورة من الكاميرا مع كلام الطفل (مش أكتر من مرة كل ٤ ثواني)
        if (this.lastFrame && Date.now() - this.lastFrameSent > 4000) {
          this.lastFrameSent = Date.now();
          this.send({
            type: 'conversation.item.create',
            item: { type: 'message', role: 'user', content: [{ type: 'input_image', image_url: `data:image/jpeg;base64,${this.lastFrame}` }] },
          });
        }
        break;
      case 'output_audio_buffer.started':
      case 'response.output_audio.delta':
        this.h.onState?.('speaking');
        break;
      case 'output_audio_buffer.stopped':
      case 'output_audio_buffer.cleared':
        this.h.onState?.('listening');
        break;
      case 'conversation.item.input_audio_transcription.completed':
        if (ev.transcript) this.h.onTranscript?.('user', String(ev.transcript).trim());
        break;
      case 'response.output_audio_transcript.done':
      case 'response.audio_transcript.done':
        if (ev.transcript) this.h.onTranscript?.('assistant', String(ev.transcript).trim());
        break;
      case 'response.function_call_arguments.done': {
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(String(ev.arguments || '{}'));
        } catch {
          /* ignore */
        }
        this.h.onTool?.(String(ev.name), args);
        this.send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: ev.call_id, output: JSON.stringify({ ok: true }) } });
        this.send({ type: 'response.create' });
        break;
      }
      case 'error':
        this.h.onError?.(String((ev.error as { message?: string })?.message || 'خطأ في المكالمة'));
        break;
    }
  }

  setMuted(m: boolean) {
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = !m));
  }

  sendVideoFrame(jpegBase64: string) {
    this.lastFrame = jpegBase64;
  }

  sendText(text: string, silent = false) {
    if (!silent) this.h.onTranscript?.('user', text);
    this.send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
    this.send({ type: 'response.create' });
  }

  stop() {
    if (this.levelTimer) clearInterval(this.levelTimer);
    if (this.meter) clearInterval(this.meter);
    try {
      this.dc?.close();
      this.pc?.close();
      this.stream?.getTracks().forEach((t) => t.stop());
      this.ctx?.close();
      if (this.audio) this.audio.srcObject = null;
    } catch {
      /* ignore */
    }
    this.h.onState?.('closed');
  }
}
