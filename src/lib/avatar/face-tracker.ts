'use client';

/**
 * تتبع وش الطفل من الكاميرا جوه المتصفح (MediaPipe) — الفيديو عمره ما بيطلع من الجهاز
 * للتتبع؛ بنطلع منه بس: مكان الوش، وهل بيبتسم، وهل بقه مفتوح.
 */
const VERSION = '0.10.35';
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export interface FaceReading {
  present: boolean;
  /** -1 = شمال الشاشة .. 1 = يمين الشاشة (من وجهة نظر الطفل) */
  x: number;
  y: number;
  smile: number;
  jawOpen: number;
}

type Landmarker = {
  detectForVideo(video: HTMLVideoElement, ts: number): {
    faceLandmarks: Array<Array<{ x: number; y: number }>>;
    faceBlendshapes?: Array<{ categories: Array<{ categoryName: string; score: number }> }>;
  };
  close(): void;
};

export class FaceTracker {
  private lm: Landmarker | null = null;
  private raf = 0;
  private lastTs = -1;
  private stopped = false;

  constructor(private video: HTMLVideoElement, private onRead: (r: FaceReading) => void) {}

  async start() {
    const vision = await import('@mediapipe/tasks-vision');
    const files = await vision.FilesetResolver.forVisionTasks(WASM);
    const opts = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO' as const,
      numFaces: 1,
      outputFaceBlendshapes: true,
    });
    try {
      this.lm = (await vision.FaceLandmarker.createFromOptions(files, opts('GPU'))) as unknown as Landmarker;
    } catch {
      this.lm = (await vision.FaceLandmarker.createFromOptions(files, opts('CPU'))) as unknown as Landmarker;
    }
    if (this.stopped) {
      this.lm.close();
      return;
    }
    let lastRun = 0;
    const loop = (now: number) => {
      if (this.stopped) return;
      this.raf = requestAnimationFrame(loop);
      // ١٥ قراءة في الثانية كفاية وبتوفر بطارية الموبايل
      if (now - lastRun < 66 || this.video.readyState < 2) return;
      lastRun = now;
      const ts = Math.max(this.lastTs + 1, Math.round(now));
      this.lastTs = ts;
      try {
        const res = this.lm!.detectForVideo(this.video, ts);
        const pts = res.faceLandmarks?.[0];
        if (!pts) {
          this.onRead({ present: false, x: 0, y: 0, smile: 0, jawOpen: 0 });
          return;
        }
        // طرف الأنف (نقطة 1) كمركز للوش
        const nose = pts[1] || pts[0];
        const cats = res.faceBlendshapes?.[0]?.categories || [];
        const score = (n: string) => cats.find((c) => c.categoryName === n)?.score || 0;
        this.onRead({
          present: true,
          x: Math.max(-1, Math.min(1, (0.5 - nose.x) * 2.6)),
          y: Math.max(-1, Math.min(1, (nose.y - 0.5) * 2.2)),
          smile: (score('mouthSmileLeft') + score('mouthSmileRight')) / 2,
          jawOpen: score('jawOpen'),
        });
      } catch {
        /* فريم بايظ — نكمل */
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    try {
      this.lm?.close();
    } catch {
      /* ignore */
    }
    this.lm = null;
  }
}

/** صورة صغيرة من الكاميرا (JPEG base64 من غير البادئة) عشان الذكاء الاصطناعي يشوف الطفل */
export function captureFrame(video: HTMLVideoElement, width = 384): string | null {
  if (video.readyState < 2 || !video.videoWidth) return null;
  const h = Math.round((video.videoHeight / video.videoWidth) * width);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, width, h);
  return c.toDataURL('image/jpeg', 0.6).split(',')[1] || null;
}
