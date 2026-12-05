/**
 * الأخصائي بيرفع الفيديو على أي منصة ويحط اللينك هنا.
 * embed = يتعرض جوه المنصة، file = ملف مباشر، external = يتفتح في تبويب جديد.
 */
export type VideoSource = { kind: 'embed' | 'file' | 'external' | 'invalid'; src: string; platform: string; vertical?: boolean };

export function resolveVideoSource(url: string): VideoSource {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return { kind: 'invalid', src: '', platform: '' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { kind: 'invalid', src: '', platform: '' };
  const host = u.hostname.replace(/^(www\.|m\.|mobile\.|web\.)/, '');
  const parts = u.pathname.split('/').filter(Boolean);

  // YouTube
  if (host === 'youtu.be' && parts[0]) return { kind: 'embed', src: `https://www.youtube-nocookie.com/embed/${parts[0]}`, platform: 'YouTube' };
  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    if (parts[0] === 'embed' && parts[1]) return { kind: 'embed', src: `https://www.youtube-nocookie.com/embed/${parts[1]}`, platform: 'YouTube' };
    if ((parts[0] === 'shorts' || parts[0] === 'live') && parts[1])
      return { kind: 'embed', src: `https://www.youtube-nocookie.com/embed/${parts[1]}`, platform: 'YouTube', vertical: parts[0] === 'shorts' };
    const v = u.searchParams.get('v');
    if (v) return { kind: 'embed', src: `https://www.youtube-nocookie.com/embed/${v}`, platform: 'YouTube' };
  }
  // Vimeo
  if (host === 'vimeo.com' && /^\d+$/.test(parts[0] || '')) return { kind: 'embed', src: `https://player.vimeo.com/video/${parts[0]}`, platform: 'Vimeo' };
  if (host === 'player.vimeo.com') return { kind: 'embed', src: u.toString(), platform: 'Vimeo' };
  // Facebook
  if (host === 'facebook.com' || host === 'fb.watch' || host === 'fb.com') {
    return { kind: 'embed', src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(u.toString())}&show_text=false`, platform: 'Facebook' };
  }
  // TikTok
  if (host === 'tiktok.com') {
    const i = parts.indexOf('video');
    if (i >= 0 && parts[i + 1]) return { kind: 'embed', src: `https://www.tiktok.com/embed/v2/${parts[i + 1]}`, platform: 'TikTok', vertical: true };
    return { kind: 'external', src: u.toString(), platform: 'TikTok' };
  }
  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') return { kind: 'external', src: u.toString(), platform: 'TikTok' };
  // Instagram
  if (host === 'instagram.com' && ['p', 'reel', 'reels', 'tv'].includes(parts[0]) && parts[1]) {
    return { kind: 'embed', src: `https://www.instagram.com/${parts[0] === 'reels' ? 'reel' : parts[0]}/${parts[1]}/embed`, platform: 'Instagram', vertical: true };
  }
  // Google Drive
  if (host === 'drive.google.com') {
    const id = parts[0] === 'file' && parts[1] === 'd' ? parts[2] : u.searchParams.get('id');
    if (id) return { kind: 'embed', src: `https://drive.google.com/file/d/${id}/preview`, platform: 'Google Drive' };
  }
  // Dailymotion
  if (host === 'dailymotion.com' && parts[0] === 'video' && parts[1]) return { kind: 'embed', src: `https://www.dailymotion.com/embed/video/${parts[1]}`, platform: 'Dailymotion' };
  // ملف مباشر
  if (/\.(mp4|webm|mov|m4v|ogg)$/i.test(u.pathname)) return { kind: 'file', src: u.toString(), platform: 'فيديو' };
  return { kind: 'external', src: u.toString(), platform: host };
}

export function isValidVideoUrl(url: string) {
  return resolveVideoSource(url).kind !== 'invalid';
}
