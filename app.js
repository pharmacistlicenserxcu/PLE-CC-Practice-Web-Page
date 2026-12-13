/**
 * PLE-CC2 OSPE Practice System — Main Application Logic
 * File: app.js
 * ====================================================
 * จัดการสิทธิ์การแสดงผล, โหลดข้อมูลเคสจาก Google Apps Script API
 * หรือสลับไปใช้ Offline Database หากยังไม่เชื่อมต่อ API, 
 * และควบคุม Interactive Checklist
 */

// อัปเดต URL ของ Google Apps Script Web App ที่นี่หลังทำ Deployment เสร็จ
const API_URL = 'https://script.google.com/macros/s/AKfycbyabU-EfF9Ob4zwi07DvovB3gxVyednn1HZ4OUyWIi4wQBczPCaaRDgyHlkaMvnM_AK/exec';
let currentApiUrl = API_URL;

// ──────────────────────────────────────────────────────────────
// Vercel Web Analytics & Speed Insights Tracker
// ──────────────────────────────────────────────────────────────
(function initVercelTracking() {
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  window.si = window.si || function () { (window.siq = window.siq || []).push(arguments); };

  if (typeof document !== 'undefined' && !document.querySelector('script[src*="/_vercel/insights/script.js"]')) {
    const va = document.createElement('script');
    va.defer = true;
    va.src = '/_vercel/insights/script.js';
    document.head.appendChild(va);
  }

  if (typeof document !== 'undefined' && !document.querySelector('script[src*="/_vercel/speed-insights/script.js"]')) {
    const si = document.createElement('script');
    si.defer = true;
    si.src = '/_vercel/speed-insights/script.js';
    document.head.appendChild(si);
  }
})();

// Ensure global availability of OFFLINE_DATA and OFFLINE_CASE_DETAILS across all contexts
if (typeof window !== 'undefined') {
  if (typeof OFFLINE_DATA !== 'undefined' && !window.OFFLINE_DATA) {
    window.OFFLINE_DATA = OFFLINE_DATA;
  }
  if (typeof OFFLINE_CASE_DETAILS !== 'undefined' && !window.OFFLINE_CASE_DETAILS) {
    window.OFFLINE_CASE_DETAILS = OFFLINE_CASE_DETAILS;
  }
}

const AppState = {
  theme: 'light',
  cases: [],
  filteredCases: [],
  currentCase: null,
  activeFilters: {
    category: 'All',
    mainGroup: 'All',
    disease: 'All',
    source: 'All',
    progress: 'All',
    preset: 'All',
    search: ''
  },
  checklistProgress: {}, // { caseId: [checked_id1, checked_id2] }
  dataReady: false,      // true = API sync done (full content available)
  dataReadyCount: 0      // number of cases with full content confirmed
};
window.AppState = AppState;

// ──────────────────────────────────────────────────────────────
// 0. AUTHENTICATION & LOCK SYSTEM (Password: rxcu)
// ──────────────────────────────────────────────────────────────
const SYSTEM_AUTH_PASS = 'rxcu';

function initAuthGuard() {
  const isAuth = localStorage.getItem('ospe_auth_pass') === SYSTEM_AUTH_PASS;
  
  if (!isAuth) {
    document.body.classList.add('auth-locked');
    renderAuthModal();
  } else {
    document.body.classList.remove('auth-locked');
    addLogoutButton();
  }
}

function renderAuthModal() {
  if (document.getElementById('auth-gate-overlay')) return;
  
  const overlay = document.createElement('div');
  overlay.id = 'auth-gate-overlay';
  overlay.className = 'auth-gate-overlay';
  overlay.innerHTML = `
    <div class="auth-card">
      <div class="auth-icon-circle">🔐</div>
      <h2 class="auth-title">RxCU OSPE Hub</h2>
      <p class="auth-subtitle">ระบบฝึกซ้อมเตรียมสอบ OSPE (สำหรับ RxCU)<br>โปรดใส่รหัสผ่านเพื่อเข้าใช้งานระบบ</p>
      
      <form id="auth-form" onsubmit="handleAuthSubmit(event)">
        <div class="auth-input-group">
          <input type="password" id="auth-pass-input" class="auth-input" placeholder="กรอกรหัสผ่าน . . ." autocomplete="current-password" autofocus required>
          <button type="button" class="auth-eye-btn" onclick="togglePassVisibility()" title="แสดง/ซ่อนรหัสผ่าน">
            <svg id="eye-icon" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path>
              <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"></path>
            </svg>
          </button>
        </div>
        <div id="auth-error" class="auth-error-msg">⚠️ รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง</div>
        <button type="submit" class="btn btn-primary auth-submit-btn">🔑 ปลดล็อกเข้าใช้งาน (Unlock)</button>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);
}

function togglePassVisibility() {
  const input = document.getElementById('auth-pass-input');
  if (!input) return;
  input.type = input.type === 'password' ? 'text' : 'password';
}

function handleAuthSubmit(e) {
  e.preventDefault();
  const input = document.getElementById('auth-pass-input');
  const errorMsg = document.getElementById('auth-error');
  
  if (input && input.value.trim() === SYSTEM_AUTH_PASS) {
    localStorage.setItem('ospe_auth_pass', SYSTEM_AUTH_PASS);
    document.body.classList.remove('auth-locked');
    const overlay = document.getElementById('auth-gate-overlay');
    if (overlay) overlay.remove();
    addLogoutButton();
  } else {
    if (errorMsg) errorMsg.style.display = 'block';
    if (input) {
      input.value = '';
      input.focus();
    }
  }
}

function logoutAuth() {
  if (confirm('คุณต้องการออกจากระบบ / ล็อกหน้าจอหรือไม่?')) {
    localStorage.removeItem('ospe_auth_pass');
    window.location.reload();
  }
}

function addLogoutButton() {
  if (document.getElementById('btn-logout')) return;
  const topbarRight = document.querySelector('.topbar-right');
  if (topbarRight) {
    const btn = document.createElement('button');
    btn.id = 'btn-logout';
    btn.className = 'icon-btn';
    btn.onclick = logoutAuth;
    btn.title = 'ออกจากระบบ / Logout';
    btn.innerHTML = '🔒';
    topbarRight.appendChild(btn);
    return;
  }
  const navMenu = document.getElementById('nav-menu');
  if (navMenu) {
    const li = document.createElement('li');
    li.innerHTML = `
      <button id="btn-logout" class="nav-logout-btn" onclick="logoutAuth()" title="ออกจากระบบ / Logout">
        <span>🔒</span> Logout
      </button>
    `;
    navMenu.appendChild(li);
  }
}

// ──────────────────────────────────────────────────────────────
// 0.2 SAFE LOCAL STORAGE HELPER (QuotaExceeded & Safari Private Guard)
// ──────────────────────────────────────────────────────────────
function safeSetLocalStorage(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    console.warn(`[SafeStorage] Failed to save key "${key}" to localStorage:`, e);
    // If quota exceeded, attempt to clear transient/non-essential keys and retry once
    try {
      const nonEssentialKeys = ['ospe_cached_case_list', 'ple_ospe_debug_log'];
      nonEssentialKeys.forEach(k => { if (k !== key) localStorage.removeItem(k); });
      localStorage.setItem(key, value);
      return true;
    } catch (retryErr) {
      console.warn(`[SafeStorage] Quota still exceeded after clearing transient cache. Preserving in-memory only.`);
      return false;
    }
  }
}

function safeFormatScore(num) {
  const rounded = Math.round((Number(num) || 0) * 100) / 100;
  return Number.isInteger(rounded) ? rounded.toString() : rounded.toFixed(2).replace(/\.?0+$/, '');
}

// ──────────────────────────────────────────────────────────────
// 0.5 VDO LINK & YOUTUBE RICH MEDIA HANDLER (Screen + Print)
// ──────────────────────────────────────────────────────────────
function extractYouTubeVideoId(url) {
  if (!url) return null;
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i);
  return m ? m[1] : null;
}

function extractGoogleDriveFileId(url) {
  if (!url) return null;
  const m = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)([a-zA-Z0-9_-]+)/i);
  return m ? m[1] : null;
}

function renderRichNoteContent(rawHtml) {
  if (!rawHtml) return '';
  
  // Regex to detect VDO Link pattern: VDO Link: / vdo link: / Video Link: / VDO: / Video: / วิดีโอ Link: / คลิป:
  const vdoPattern = /(?:<p[^>]*>)?\s*(?:(?:<strong[^>]*>|<b[^>]*>|<span[^>]*>)?\s*(?:vdo|video|วิดีโอ|คลิป)\s*(?:link)?(?::|(?:\s*:\s*)|(?:<\/strong>|<\/b>|<\/span>)\s*:\s*|:\s*(?:<\/strong>|<\/b>|<\/span>))\s*)(?:<a[^>]*href=["']([^"']+)["'][^>]*>.*?<\/a>|(https?:\/\/[^\s<"'>]+))(?:\s*<\/p>)?/gi;

  return rawHtml.replace(vdoPattern, (match, url1, url2) => {
    const rawUrl = url1 || url2;
    const ytVid = extractYouTubeVideoId(rawUrl);
    const driveId = extractGoogleDriveFileId(rawUrl);

    // 1. YouTube Case
    if (ytVid) {
      const cleanUrl = `https://youtu.be/${ytVid}`;
      const embedUrl = `https://www.youtube-nocookie.com/embed/${ytVid}`;
      const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=110x110&margin=2&data=${encodeURIComponent(cleanUrl)}`;

      return `<div class="youtube-embed-card vdo-embed-card no-print" style="white-space:normal;margin:1rem 0;background:var(--surface);border:1px solid var(--border);border-radius:8px;overflow:hidden;max-width:620px;"><div class="youtube-card-header" style="display:flex;justify-content:space-between;align-items:center;padding:0.45rem 0.75rem;background:rgba(0,0,0,0.02);border-bottom:1px solid var(--border);gap:0.5rem;"><div class="youtube-card-title" style="display:flex;align-items:center;gap:0.4rem;font-weight:600;font-size:0.84rem;color:var(--text-secondary);"><span style="font-size:0.9rem;">▶</span><span>วิดีโอสาธิตเทคนิค (YouTube)</span></div><a href="${cleanUrl}" target="_blank" rel="noopener noreferrer" class="youtube-ext-btn" style="font-size:0.75rem;font-weight:600;color:var(--text-secondary);text-decoration:none;padding:0.2rem 0.55rem;border-radius:4px;background:var(--bg-primary);border:1px solid var(--border);display:inline-flex;align-items:center;white-space:nowrap;" title="เปิดดูใน YouTube (แท็บใหม่)">เปิดใน YouTube ↗</a></div><div class="youtube-player-wrapper" style="position:relative;width:100%;padding-bottom:56.25%;height:0;background:#090d16;overflow:hidden;"><iframe src="${embedUrl}" title="วิดีโอสาธิตเทคนิค / เฉลยสถานี" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen="true" webkitallowfullscreen="true" mozallowfullscreen="true" loading="lazy" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;"></iframe></div></div><div class="youtube-print-card vdo-print-card print-only" style="white-space:normal;display:none;margin:1rem 0;"><div class="youtube-print-box"><div class="youtube-print-header"><strong>📹 วิดีโอสาธิตและเฉลยเทคนิค (YouTube Reference)</strong></div><div class="youtube-print-body"><div class="youtube-print-qr-wrap"><img src="${qrUrl}" class="youtube-print-qr" alt="QR Code"></div><div class="vdo-print-link-wrap"><div class="vdo-print-link-title">🔗 สแกน QR Code หรือเข้าดูผ่านลิงก์:</div><div class="youtube-print-url">${cleanUrl}</div><div class="youtube-print-scan-hint">📲 สามารถสแกน QR Code ด้วยกล้องมือถือเพื่อเปิดรับชมได้ทันที</div></div></div></div></div>`;
    }

    // 2. Google Drive Case
    if (driveId) {
      const cleanDriveUrl = `https://drive.google.com/file/d/${driveId}/view`;
      const previewUrl = `https://drive.google.com/file/d/${driveId}/preview`;
      const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=110x110&margin=2&data=${encodeURIComponent(cleanDriveUrl)}`;

      return `<div class="youtube-embed-card vdo-embed-card drive-embed-card no-print" style="white-space:normal;margin:1rem 0;background:var(--surface);border:1px solid var(--border);border-radius:8px;overflow:hidden;max-width:620px;"><div class="youtube-card-header drive-card-header" style="display:flex;justify-content:space-between;align-items:center;padding:0.45rem 0.75rem;background:rgba(0,0,0,0.02);border-bottom:1px solid var(--border);gap:0.5rem;flex-wrap:wrap;"><div class="youtube-card-title" style="display:flex;align-items:center;gap:0.4rem;font-weight:600;font-size:0.84rem;color:var(--text-secondary);"><span style="font-size:0.9rem;">📁</span><span>วิดีโอสาธิตเทคนิค (Google Drive)</span></div><div style="display:flex;align-items:center;gap:0.35rem;flex-shrink:0;"><button type="button" class="drive-fs-btn" onclick="openDriveVideoFullscreen('${previewUrl}', '${cleanDriveUrl}')" style="font-size:0.75rem;font-weight:600;color:var(--primary);text-decoration:none;padding:0.2rem 0.55rem;border-radius:4px;background:var(--bg-primary);border:1px solid var(--border);display:inline-flex;align-items:center;gap:3px;cursor:pointer;white-space:nowrap;" title="ดูแบบเต็มจอ (Fullscreen)">⛶ ดูเต็มจอ</button><a href="${cleanDriveUrl}" target="_blank" rel="noopener noreferrer" class="youtube-ext-btn drive-ext-btn" style="font-size:0.75rem;font-weight:600;color:var(--text-secondary);text-decoration:none;padding:0.2rem 0.55rem;border-radius:4px;background:var(--bg-primary);border:1px solid var(--border);display:inline-flex;align-items:center;white-space:nowrap;" title="เปิดดูใน Google Drive (แท็บใหม่)">เปิดใน Drive ↗</a></div></div><div class="youtube-player-wrapper drive-player-wrapper" style="position:relative;width:100%;height:0;background:#090d16;overflow:hidden;"><iframe src="${previewUrl}" title="วิดีโอสาธิตเทคนิค / เฉลยสถานี (Google Drive)" frameborder="0" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen="true" webkitallowfullscreen="true" mozallowfullscreen="true" loading="lazy" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;"></iframe></div></div><div class="youtube-print-card vdo-print-card print-only" style="white-space:normal;display:none;margin:1rem 0;"><div class="youtube-print-box"><div class="youtube-print-header"><strong>📁 วิดีโอสาธิตและเฉลยเทคนิค (Google Drive Reference)</strong></div><div class="youtube-print-body"><div class="youtube-print-qr-wrap"><img src="${qrUrl}" class="youtube-print-qr" alt="QR Code"></div><div class="vdo-print-link-wrap"><div class="vdo-print-link-title">🔗 สแกน QR Code หรือเข้าดูผ่านลิงก์:</div><div class="youtube-print-url">${cleanDriveUrl}</div><div class="youtube-print-scan-hint">📲 สามารถสแกน QR Code ด้วยกล้องมือถือเพื่อเปิดรับชมบน Google Drive ได้ทันที</div></div></div></div></div>`;
    }

    // 3. Fallback General Link
    const safeUrl = (typeof escapeHtml === 'function') ? escapeHtml(rawUrl) : rawUrl;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=110x110&margin=2&data=${encodeURIComponent(safeUrl)}`;

    return `<div class="vdo-fallback-card no-print" style="white-space:normal;margin:0.75rem 0;font-size:0.85rem;color:var(--text-secondary);"><p class="vdo-link-plain" style="margin:0;"><strong>📹 วิดีโออ้างอิง:</strong> <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);">${safeUrl}</a></p></div><div class="youtube-print-card vdo-print-card print-only" style="white-space:normal;display:none;margin:1rem 0;"><div class="youtube-print-box"><div class="youtube-print-header"><strong>📹 วิดีโอหรือสื่อประกอบ (Reference Media)</strong></div><div class="youtube-print-body"><div class="youtube-print-qr-wrap"><img src="${qrUrl}" class="youtube-print-qr" alt="QR Code"></div><div class="vdo-print-link-wrap"><div class="vdo-print-link-title">🔗 เข้าดูผ่านลิงก์หรือสแกน:</div><div class="youtube-print-url">${safeUrl}</div></div></div></div></div>`;
  });
}

function openDriveVideoFullscreen(previewUrl, cleanDriveUrl) {
  let modal = document.getElementById('drive-fullscreen-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'drive-fullscreen-modal';
    modal.style.position = 'fixed';
    modal.style.inset = '0';
    modal.style.background = 'rgba(0, 0, 0, 0.96)';
    modal.style.zIndex = '999999';
    modal.style.display = 'flex';
    modal.style.flexDirection = 'column';
    modal.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:0.75rem 1rem;background:#090d16;border-bottom:1px solid rgba(255,255,255,0.1);color:#fff;gap:0.75rem;z-index:2;">
        <div style="font-weight:600;font-size:0.88rem;display:flex;align-items:center;gap:0.5rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
          <span>📁</span>
          <span>วิดีโอสาธิตเทคนิค (Google Drive)</span>
        </div>
        <div style="display:flex;align-items:center;gap:0.5rem;flex-shrink:0;">
          <a id="drive-modal-ext-link" href="#" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;text-decoration:none;font-size:0.8rem;font-weight:600;padding:0.3rem 0.65rem;border-radius:6px;border:1px solid rgba(56,189,248,0.3);background:rgba(56,189,248,0.1);">เปิดใน Drive ↗</a>
          <button type="button" onclick="document.getElementById('drive-fullscreen-modal').style.display='none'" style="background:rgba(255,255,255,0.15);border:none;color:#fff;font-size:1.1rem;padding:0.3rem 0.75rem;border-radius:6px;cursor:pointer;line-height:1;">✕ ปิด</button>
        </div>
      </div>
      <div style="flex:1;position:relative;width:100%;height:100%;background:#000;">
        <iframe id="drive-modal-iframe" src="" frameborder="0" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen="true" webkitallowfullscreen="true" mozallowfullscreen="true" style="width:100%;height:100%;border:0;"></iframe>
      </div>
    `;
    document.body.appendChild(modal);
  }
  const iframe = document.getElementById('drive-modal-iframe');
  const extLink = document.getElementById('drive-modal-ext-link');
  if (iframe) iframe.src = previewUrl;
  if (extLink) extLink.href = cleanDriveUrl || previewUrl;
  modal.style.display = 'flex';
}

window.openDriveVideoFullscreen = openDriveVideoFullscreen;
window.extractYouTubeVideoId = extractYouTubeVideoId;
window.renderRichNoteContent = renderRichNoteContent;

// ──────────────────────────────────────────────────────────────
// 🎵 BACKGROUND MUSIC PLAYER (Multi-track BGM Playlist)
// ──────────────────────────────────────────────────────────────
const BgmManager = {
  audio: null,
  isPlaying: false,
  volume: 0.35,
  currentTrackIndex: 0,
  tracks: [
    { id: 'mahachula', name: 'มหาจุฬาลงกรณ์ | CU Chorus (Main Theme)', src: 'assets/audio/bgm-mahachula.mp3' },
    { id: 'shonichi', name: 'Shonichi วันแรก | CU Chorus', src: 'assets/audio/bgm-shonichi.mp3' },
    { id: 'susu', name: 'OSPE SUSU (RxCU)', src: 'assets/audio/bgm-ospe-susu.mp3' },
    { id: 'muan', name: 'ดนตรีให้กำลังใจม่วนๆ', src: 'assets/audio/bgm-muan-muan.mp3' }
  ],

  get currentTrack() {
    return this.tracks[this.currentTrackIndex] || this.tracks[0];
  },

  init() {
    if (this.audio) return;
    try {
      const savedTrack = localStorage.getItem('ple_bgm_track_index');
      if (savedTrack !== null) {
        const idx = parseInt(savedTrack, 10);
        if (!isNaN(idx) && idx >= 0 && idx < this.tracks.length) {
          this.currentTrackIndex = idx;
        }
      }

      this.audio = new Audio(this.currentTrack.src);
      this.audio.loop = true;
      this.audio.preload = 'auto';

      const savedVol = localStorage.getItem('ple_bgm_volume');
      if (savedVol !== null) {
        this.volume = parseFloat(savedVol) || 0.35;
      }
      // Never auto-play on page open/click. Only play when user explicitly clicks the play button.
      this.isPlaying = false;
      this.renderWidget();
      this.updateUI();

      // Auto-pause BGM whenever any video/audio element plays on the page
      if (!this._mediaListenerBound) {
        this._mediaListenerBound = true;
        document.addEventListener('play', (ev) => {
          const t = ev && ev.target;
          if (!t || t === this.audio) return;
          if (t.tagName === 'VIDEO' || t.tagName === 'AUDIO') {
            this.pauseForActivity('media');
          }
        }, true);
      }
    } catch (e) {
      console.warn('BGM Init error:', e);
    }
  },

  async play() {
    if (!this.audio) return;
    try {
      await this.audio.play();
      this.isPlaying = true;
      localStorage.setItem('ple_bgm_enabled', 'true');
      this.updateUI();
    } catch (e) {
      console.warn('BGM Play prevented:', e);
      this.isPlaying = false;
      this.updateUI();
      throw e;
    }
  },

  pause() {
    if (!this.audio) return;
    try {
      this.audio.pause();
      this.isPlaying = false;
      localStorage.setItem('ple_bgm_enabled', 'false');
      this.updateUI();
    } catch (e) {}
  },

  pauseForActivity(reason) {
    if (!this.isPlaying) return;
    this.pause();
    console.log('[BGM] Auto-paused due to activity:', reason || 'unknown');
  },

  toggle() {
    const pill = document.getElementById('ple-bgm-floating-bar');
    if (this.isPlaying) {
      this.pause();
      if (pill) {
        pill.classList.remove('is-visible');
        pill.style.display = 'none';
      }
    } else {
      if (pill) {
        pill.style.display = 'flex';
        pill.classList.add('is-visible');
      }
      this.play().catch(() => {});
    }
  },

  toggleWidgetVisibility() {
    const pill = document.getElementById('ple-bgm-floating-bar');
    if (pill) {
      const isShown = pill.classList.contains('is-visible') && pill.style.display !== 'none';
      if (isShown) {
        this.close();
      } else {
        pill.style.display = 'flex';
        pill.classList.add('is-visible');
      }
    }
  },

  switchTrack(index) {
    if (index < 0 || index >= this.tracks.length) return;
    const wasPlaying = this.isPlaying;
    this.currentTrackIndex = index;
    localStorage.setItem('ple_bgm_track_index', index.toString());

    if (this.audio) {
      this.audio.pause();
      this.audio.src = this.currentTrack.src;
      this.audio.currentTime = 0;
      this.audio.volume = this.volume;
    }

    if (wasPlaying) {
      this.play().catch(() => {});
    } else {
      this.updateUI();
    }
  },

  nextTrack() {
    const nextIdx = (this.currentTrackIndex + 1) % this.tracks.length;
    this.switchTrack(nextIdx);
  },

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, parseFloat(val) || 0));
    if (this.audio) this.audio.volume = this.volume;
    localStorage.setItem('ple_bgm_volume', this.volume.toString());
    this.updateUI();
  },

  renderWidget() {
    if (document.getElementById('ple-bgm-floating-bar')) return;

    // 1. Floating Pill Widget
    const pill = document.createElement('div');
    pill.id = 'ple-bgm-floating-bar';
    pill.className = 'ple-bgm-pill';
    pill.innerHTML = `
      <div class="ple-bgm-inner">
        <button type="button" class="ple-bgm-toggle-btn" id="ple-bgm-toggle-btn" onclick="BgmManager.toggle()" title="เปิด/ปิดเพลง">
          <span class="ple-bgm-icon" id="ple-bgm-icon">🎵</span>
          <span class="ple-bgm-waves" id="ple-bgm-waves">
            <span></span><span></span><span></span>
          </span>
        </button>
        <div class="ple-bgm-info">
          <div class="ple-bgm-title-row">
            <span class="ple-bgm-title" id="ple-bgm-title" onclick="BgmManager.toggle()">${this.currentTrack.name}</span>
          </div>
          <div class="ple-bgm-sub-row">
            <span class="ple-bgm-status" id="ple-bgm-status" onclick="BgmManager.toggle()">คลิกเพื่อเปิดเพลง</span>
          </div>
        </div>
        <button type="button" class="ple-bgm-next-btn" id="ple-bgm-next-btn" onclick="BgmManager.nextTrack()" title="เปลี่ยนเพลง (Switch Track)">
          ⏭️
        </button>
        <div class="ple-bgm-vol-wrap">
          <input type="range" class="ple-bgm-slider" id="ple-bgm-slider" min="0" max="1" step="0.05" value="${this.volume}" oninput="BgmManager.setVolume(this.value)" title="ปรับระดับเสียงดนตรี">
        </div>
        <button type="button" class="ple-bgm-close-btn" id="ple-bgm-close-btn" onclick="BgmManager.close(event)" title="ปิดแถบเพลง">✕</button>
      </div>
    `;
    
    // Attach direct click handler with stopPropagation to ensure closing works reliably
    const closeBtn = pill.querySelector('.ple-bgm-close-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        if (e) {
          e.stopPropagation();
          e.preventDefault();
        }
        BgmManager.close(e);
      });
    }

    document.body.appendChild(pill);

    // 2. Inject Topbar Music button if topbar-right exists
    const topbarRight = document.querySelector('.topbar .topbar-right');
    if (topbarRight && !document.getElementById('topbar-bgm-btn')) {
      const topBtn = document.createElement('button');
      topBtn.type = 'button';
      topBtn.id = 'topbar-bgm-btn';
      topBtn.className = 'icon-btn topbar-bgm-icon-btn';
      topBtn.title = `🎵 ${this.currentTrack.name} (เปิด/ปิดเพลง)`;
      topBtn.onclick = () => BgmManager.toggle();
      topBtn.innerHTML = `<span>🎵</span>`;
      topbarRight.insertBefore(topBtn, topbarRight.firstChild);
    }
  },

  updateUI() {
    const pill = document.getElementById('ple-bgm-floating-bar');
    const icon = document.getElementById('ple-bgm-icon');
    const title = document.getElementById('ple-bgm-title');
    const status = document.getElementById('ple-bgm-status');
    const slider = document.getElementById('ple-bgm-slider');
    const topBtn = document.getElementById('topbar-bgm-btn');
    const nextBtn = document.getElementById('ple-bgm-next-btn');

    if (title) title.textContent = this.currentTrack.name;
    if (slider) slider.value = this.volume;
    if (nextBtn) nextBtn.title = `เปลี่ยนเพลง (แทร็กที่ ${this.currentTrackIndex + 1}/${this.tracks.length})`;

    if (this.isPlaying) {
      if (pill) pill.classList.add('is-playing');
      if (icon) icon.textContent = '🎶';
      if (status) status.textContent = `กำลังเล่น [${this.currentTrackIndex + 1}/${this.tracks.length}] · ${Math.round(this.volume * 100)}%`;
      if (topBtn) {
        topBtn.classList.add('is-active-music');
        topBtn.title = `🎶 กำลังเล่น: ${this.currentTrack.name} (คลิกเพื่อหยุด)`;
        topBtn.innerHTML = '<span style="animation: pulse 1s infinite; display: inline-block;">🎶</span>';
      }
    } else {
      if (pill) pill.classList.remove('is-playing');
      if (icon) icon.textContent = '🎵';
      if (status) status.textContent = `ปิดเพลงอยู่ [${this.currentTrackIndex + 1}/${this.tracks.length}] (คลิกเล่น)`;
      if (topBtn) {
        topBtn.classList.remove('is-active-music');
        topBtn.title = `🎵 ${this.currentTrack.name} (คลิกเพื่อเปิดเพลง)`;
        topBtn.innerHTML = '<span>🎵</span>';
      }
    }
  },

  close(e) {
    if (e && typeof e.stopPropagation === 'function') {
      e.stopPropagation();
      e.preventDefault();
    }
    const pill = document.getElementById('ple-bgm-floating-bar');
    if (pill) {
      pill.classList.remove('is-visible');
      pill.style.display = 'none';
    }
  },

  minimize(e) {
    this.close(e);
  }
};
window.BgmManager = BgmManager;

// ──────────────────────────────────────────────────────────────
// 1. Initializer & Event Listeners
// ──────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initAuthGuard();
  initTheme();
  initApiConfig();
  initMobileNavigation();
  loadChecklistProgress();
  
  // เริ่มต้นเครื่องเล่นเพลงประกอบพื้นหลัง
  BgmManager.init();
  
  // โหลดข้อมูลเคสเบื้องต้น (แบบสรุป) ทันที 0ms
  loadCasesData();

  // โหลดฐานข้อมูลรายละเอียดออฟไลน์: ถ้าอยู่หน้า Viewer หรือ Exam ให้โหลดทันที ถ้าอยู่หน้าอื่นให้ Lazy-load ตอนเครื่องว่าง
  const isDetailHeavyPage = window.location.pathname.includes('case-viewer') || window.location.pathname.includes('exam-simulation');
  if (isDetailHeavyPage) {
    loadOfflineDetailsWithProgress();
  } else {
    // พรีโหลดเงียบๆ ตอนเบราว์เซอร์ว่าง (Idle) เพื่อไม่ให้กระทบความเร็วการเปิดหน้า
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(() => loadOfflineDetailsWithProgress(), { timeout: 3500 });
    } else {
      setTimeout(() => loadOfflineDetailsWithProgress(), 2500);
    }
  }

  // จัดการหน้าปัจจุบัน
  detectCurrentPage();
  
  // จัดการปุ่มเปลี่ยนมุมมอง (Grid/List)
  initViewToggles();
});

// ตรวจสอบ Theme (Enforce Light Theme in Sandbox)
function initTheme() {
  document.documentElement.setAttribute('data-theme', 'light');
  localStorage.removeItem('theme');
}

function toggleTheme() {
  // No-op in single warm theme
}

function updateThemeButtonIcon(btn) {
  if (btn) btn.style.display = 'none';
}

// ตรวจสอบและตั้งค่ามุมมอง Grid/List
function initViewToggles() {
  const btnGrid = document.getElementById('btn-view-grid');
  const btnList = document.getElementById('btn-view-list');
  const container = document.getElementById('case-list-container');
  
  if (!btnGrid || !btnList || !container) return;
  
  // โหลดค่าจาก LocalStorage
  const savedView = localStorage.getItem('ple_case_view') || 'grid';
  if (savedView === 'list') {
    setListView(true);
  }
  
  btnGrid.addEventListener('click', () => setListView(false));
  btnList.addEventListener('click', () => setListView(true));
  
  function setListView(isList) {
    if (isList) {
      container.classList.add('list-view');
      btnList.classList.add('active');
      btnGrid.classList.remove('active');
      
      btnList.style.background = 'var(--bg-secondary)';
      btnList.style.color = 'var(--text-primary)';
      btnGrid.style.background = 'transparent';
      btnGrid.style.color = 'var(--text-muted)';
      
      localStorage.setItem('ple_case_view', 'list');
    } else {
      container.classList.remove('list-view');
      btnGrid.classList.add('active');
      btnList.classList.remove('active');
      
      btnGrid.style.background = 'var(--bg-secondary)';
      btnGrid.style.color = 'var(--text-primary)';
      btnList.style.background = 'transparent';
      btnList.style.color = 'var(--text-muted)';
      
      localStorage.setItem('ple_case_view', 'grid');
    }
  }
}

function toggleTheme() {
  AppState.theme = AppState.theme === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', AppState.theme);
  localStorage.setItem('theme', AppState.theme);
  
  const themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) updateThemeButtonIcon(themeBtn);
}

function updateThemeButtonIcon(btn) {
  if (!btn) return;
  const isLight = AppState.theme === 'light';
  btn.innerHTML = isLight ? '🌙' : '☀️';
  btn.setAttribute('title', isLight ? 'สลับเป็นโหมดกลางคืน (Dark Mode)' : 'สลับเป็นโหมดกลางวัน (Light Mode)');
}

// จัดการ API Input modal/config (Deprecated: API is configured backend-only now)
function initApiConfig() {
  // No-op
}

// Helper ตรวจสอบความพร้อมของเคส (Active vs Inactive / Unactive)
function isCaseActive(c) {
  if (!c) return false;
  if (c.isActive === false || c.isActive === 'FALSE' || String(c.isActive).toUpperCase() === 'FALSE') return false;
  if (c.caseStatus && ['inactive', 'unactive'].includes(String(c.caseStatus).trim().toLowerCase())) return false;
  // Realtime kill-switch: ตรวจสอบ Set ที่ sync จาก Google Sheet แบบ realtime
  if (typeof realtimeInactiveSet !== 'undefined' && realtimeInactiveSet.has && c.caseId && realtimeInactiveSet.has(c.caseId)) return false;
  return true;
}
window.isCaseActive = isCaseActive;

// Helper: คำนวณระยะเวลาของเคสเป็นวินาที (default 240 วินาที = 4 นาที)
// รองรับ durationMin, ข้อสอบแล็บผลิต 103A/103B (8 นาที), และ fallback regex จากข้อความโจทย์
function parseCaseDurationSec(c) {
  if (!c) return 240;

  const cId = String(c.caseId || (typeof c === 'string' ? c : '')).trim();
  const rawId = cId.replace(/^OSPE-/i, '');
  const ospeId = cId.startsWith('OSPE-') ? cId : ('OSPE-' + cId);

  // เคสแล็บผลิต Week 1 (103A / 103B) กำหนดเวลาเป็น 8 นาที (480 วินาที) เสมอ
  if (/OSPE-PD84M1W103[AB]/i.test(cId) || /PD84M1W103[AB]/i.test(cId)) {
    return 480;
  }

  if (c.durationMin) return Math.round(parseFloat(c.durationMin) * 60);

  // Look up in SimState.unlockedCases if available
  if (typeof SimState !== 'undefined' && SimState.unlockedCases) {
    const unl = SimState.unlockedCases[cId] || SimState.unlockedCases[ospeId] || SimState.unlockedCases[rawId];
    if (unl) {
      if (unl.durationMin) return Math.round(parseFloat(unl.durationMin) * 60);
      const unlText = (unl.content || '') + ' ' + (unl.rawHtml || '') + ' ' + (unl.scenario || '') + ' ' + (unl.patientInfoHtml || '') + ' ' + (unl.title || '');
      const unlM = unlText.match(/(?:ระยะเวลา|เวลา)\s*[:：]?\s*(\d+)\s*นาที/);
      if (unlM && unlM[1]) return parseInt(unlM[1], 10) * 60;
    }
  }

  // Look up by caseId in AppState.cases or OFFLINE_DATA.cases if durationMin is not on c directly
  if (cId) {
    let found = null;
    if (typeof AppState !== 'undefined' && AppState.cases) {
      found = AppState.cases.find(x => x && x.caseId && (x.caseId === cId || x.caseId === ospeId || x.caseId === rawId));
    }
    if (!found && typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases) {
      found = OFFLINE_DATA.cases.find(x => x && x.caseId && (x.caseId === cId || x.caseId === ospeId || x.caseId === rawId));
    }
    if (found && found.durationMin) {
      return Math.round(parseFloat(found.durationMin) * 60);
    }
  }

  const text = (c.content || '') + ' ' + (c.rawHtml || '') + ' ' + (c.scenario || '') + ' ' + (c.patientInfoHtml || '') + ' ' + (c.title || '');
  const m = text.match(/(?:ระยะเวลา|เวลา)\s*[:：]?\s*(\d+)\s*นาที/);
  if (m && m[1]) return parseInt(m[1], 10) * 60;
  return 240;
}
window.parseCaseDurationSec = parseCaseDurationSec;

// ──────────────────────────────────────────────────────────────
// Realtime Kill-Switch: sync inactive cases จาก Google Sheet
// ping ทุก 30 วินาที — payload เล็กมาก (แค่ list ของ caseId ที่ปิด)
// ──────────────────────────────────────────────────────────────
let realtimeInactiveSet = new Set();
let _realtimeSyncTimer = null;

async function syncRealtimeInactiveCases() {
  if (!currentApiUrl) return;
  try {
    const r = await fetch(`${currentApiUrl}?action=getInactiveCases&_cb=${Date.now()}`, {
      signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
    });
    const j = await r.json();
    if (j && j.success && j.data && Array.isArray(j.data.inactiveCaseIds)) {
      const newSet = new Set(j.data.inactiveCaseIds);
      // ถ้ามีการเปลี่ยนแปลง ให้ refresh list ที่แสดงอยู่
      const changed = newSet.size !== realtimeInactiveSet.size ||
        [...newSet].some(id => !realtimeInactiveSet.has(id));
      realtimeInactiveSet = newSet;
      if (changed && AppState.cases && AppState.cases.length > 0) {
        // Re-filter AppState.cases และ re-render
        if (typeof onCasesLoaded === 'function') onCasesLoaded();
        console.info('[Realtime Kill-Switch] Updated — inactive:', [...realtimeInactiveSet]);
      }
    }
  } catch (e) {
    // Silent fail — ไม่กระทบ UX
  }
}

function startRealtimeInactiveSync(intervalMs) {
  intervalMs = intervalMs || 30000; // default 30s
  syncRealtimeInactiveCases(); // immediate first ping
  if (_realtimeSyncTimer) clearInterval(_realtimeSyncTimer);
  _realtimeSyncTimer = setInterval(syncRealtimeInactiveCases, intervalMs);
}

// ──────────────────────────────────────────────────────────────
// 2. Data Fetching & State
// ──────────────────────────────────────────────────────────────
async function loadCasesData() {
  // 1. ดึงข้อมูลออฟไลน์ที่โหลดมาพร้อมหน้าเว็บทันที 0ms เพื่อความเร็วสูงสุด
  let initialCases = [];
  const hasFreshOfflineData = typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases && OFFLINE_DATA.cases.length > 0;
  
  if (hasFreshOfflineData) {
    initialCases = OFFLINE_DATA.cases.filter(isCaseActive);
    // ซิงก์เก็บลง LocalStorage ให้ตรงกับไฟล์คอมไพล์ล่าสุดเสมอ
    try {
      localStorage.setItem('ospe_cached_case_list', JSON.stringify(initialCases));
    } catch (e) { /* ignore quota */ }
  } else {
    const cachedListStr = localStorage.getItem('ospe_cached_case_list');
    if (cachedListStr) {
      try {
        initialCases = JSON.parse(cachedListStr).filter(isCaseActive);
      } catch (e) {
        initialCases = [];
      }
    }
  }
  
  if (initialCases.length > 0) {
    AppState.cases = initialCases;
    onCasesLoaded();
    showApiStatusBanner(true, '⚡ ฐานข้อมูลในเครื่อง (พร้อมใช้งานทันที 0ms)');
  } else {
    showGlobalLoader(true);
  }
  
  // 2. Background Sync กับ Google Apps Script API (ทำงานเบื้องหลัง ไม่บล็อกผู้ใช้)
  if (currentApiUrl) {
    try {
      const cacheBuster = new Date().getTime();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 25000); // 25 seconds for GAS cold start
      
      const response = await fetch(`${currentApiUrl}?action=getCaseList&_cb=${cacheBuster}`, { signal: controller.signal });
      clearTimeout(timeoutId);
      
      const result = await response.json();
      
      if (result.success && result.data && result.data.cases && result.data.cases.length > 0) {
        let fetchedCases = result.data.cases;
        if (typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases) {
          fetchedCases = fetchedCases.map(apiCase => {
            const offlineMatch = OFFLINE_DATA.cases.find(o => o.caseId === apiCase.caseId);
            if (!offlineMatch) return apiCase;
            const merged = Object.assign({}, offlineMatch, apiCase);
            if (offlineMatch.durationMin && !apiCase.durationMin) {
              merged.durationMin = offlineMatch.durationMin;
            }
            if (/OSPE-PD84M1W103[AB]/i.test(apiCase.caseId || '') || /PD84M1W103[AB]/i.test(apiCase.caseId || '')) {
              merged.durationMin = 8;
            }
            return merged;
          });
        }
        fetchedCases = fetchedCases.filter(isCaseActive);
        
        // บันทึกความเปลี่ยนแปลงลง Cache LocalStorage
        safeSetLocalStorage('ospe_cached_case_list', JSON.stringify(fetchedCases));
        
        AppState.cases = fetchedCases;
        AppState.dataReady = true;
        AppState.dataReadyCount = fetchedCases.length;
        showApiStatusBanner(true, `✅ ซิงก์ข้อมูลล่าสุดกับ Google Sheet สำเร็จ (${fetchedCases.length} เคส)`);
        // Dispatch event so exam-simulation and other pages can react
        window.dispatchEvent(new CustomEvent('appDataReady', { detail: { count: fetchedCases.length } }));
        onCasesLoaded();
        startRealtimeInactiveSync(30000); // เริ่ม realtime kill-switch ping ทุก 30s
        return;
      }
    } catch (e) {
      console.warn('Google Apps Script API response delayed/timed out. Continuing with offline data:', e);
      if (AppState.cases && AppState.cases.length > 0) {
        AppState.dataReady = true;
        AppState.dataReadyCount = AppState.cases.length;
        // ปรับเป็นแสดงแถบสีเขียวเสมอ (true) เพื่อให้นิสิตไม่กังวล และใช้คำว่า "พร้อมใช้งาน"
        showApiStatusBanner(true, '✅ พร้อมใช้งาน (ใช้งานข้อมูลล่าสุดในเครื่อง)');
        window.dispatchEvent(new CustomEvent('appDataReady', { detail: { count: AppState.cases.length, isOffline: true } }));
      } else {
        showApiStatusBanner(false, '⚠️ ไม่พบข้อมูลข้อสอบในเครื่อง กรุณาเชื่อมต่ออินเทอร์เน็ต');
      }
    }
  } else {
    if (!AppState.cases || AppState.cases.length === 0) {
      showApiStatusBanner(false, 'No API Configured — Using Offline Data');
    }
  }
  
  // Fallback if offline data wasn't loaded at step 1
  if (!AppState.cases || AppState.cases.length === 0) {
    if (typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases) {
      AppState.cases = OFFLINE_DATA.cases.filter(isCaseActive);
    } else {
      AppState.cases = [];
    }
    AppState.dataReady = true;
    AppState.dataReadyCount = AppState.cases.length;
    window.dispatchEvent(new CustomEvent('appDataReady', { detail: { count: AppState.cases.length, isOffline: true } }));
    onCasesLoaded();
  } else if (!AppState.dataReady) {
    AppState.dataReady = true;
    AppState.dataReadyCount = AppState.cases.length;
    window.dispatchEvent(new CustomEvent('appDataReady', { detail: { count: AppState.cases.length, isOffline: true } }));
  }
}

/**
 * refreshCaseLibraryFromLive — ปุ่มดึงข้อมูลคลังเคสสดจาก Google Apps Script API
 */
async function refreshCaseLibraryFromLive(showToasts = true) {
  const btn = document.getElementById('btn-sync-live-library');
  const origText = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '⏳ กำลังอัปเดต...';
  }
  if (showToasts && typeof showToast === 'function') {
    showToast('⏳ กำลังดึงข้อมูลเคสล่าสุดจาก Google Apps Script...', 'info');
  }
  try {
    const cacheBuster = new Date().getTime();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25000);
    const response = await fetch(`${currentApiUrl}?action=getCaseList&_cb=${cacheBuster}`, { signal: controller.signal });
    clearTimeout(timeoutId);
    const result = await response.json();
    if (result.success && result.data && result.data.cases && result.data.cases.length > 0) {
      let fetchedCases = result.data.cases;
      if (typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases) {
        fetchedCases = fetchedCases.map(apiCase => {
          const offlineMatch = OFFLINE_DATA.cases.find(o => o.caseId === apiCase.caseId);
          return offlineMatch ? Object.assign({}, offlineMatch, apiCase) : apiCase;
        });
      }
      AppState.cases = fetchedCases.filter(isCaseActive);
      safeSetLocalStorage('ospe_cached_case_list', JSON.stringify(AppState.cases));
      onCasesLoaded();
      if (showToasts && typeof showToast === 'function') {
        showToast(`✅ อัปเดตคลังเคสสำเร็จ! (พบทั้งหมด ${AppState.cases.length} เคส)`, 'success');
      }
    } else {
      if (showToasts && typeof showToast === 'function') {
        showToast('⚠️ ไม่พบข้อมูลเคสใหม่จาก Google Docs (ใช้ข้อมูลเดิมในเครื่อง)', 'warning');
      }
    }
  } catch (e) {
    console.error('Refresh case library failed:', e);
    if (showToasts && typeof showToast === 'function') {
      showToast('❌ ไม่สามารถเชื่อมต่อ Google API ได้ในขณะนี้', 'error');
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origText;
    }
  }
}
window.refreshCaseLibraryFromLive = refreshCaseLibraryFromLive;

/**
 * Decrypt AES-256-GCM encrypted case data with PBKDF2 key derivation
 */
async function decryptCaseData(encryptedObj, password) {
  if (!encryptedObj || !encryptedObj.ciphertext || !password) return null;
  try {
    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      'raw',
      enc.encode(password.trim()),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    const salt = Uint8Array.from(atob(encryptedObj.salt), c => c.charCodeAt(0));
    const iv = Uint8Array.from(atob(encryptedObj.iv), c => c.charCodeAt(0));
    const ciphertext = Uint8Array.from(atob(encryptedObj.ciphertext), c => c.charCodeAt(0));
    const key = await window.crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    const decrypted = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv },
      key,
      ciphertext
    );
    const dec = new TextDecoder();
    return JSON.parse(dec.decode(decrypted));
  } catch (e) {
    console.warn('[Crypto] decryptCaseData failed (invalid password or corrupted payload):', e);
    return null;
  }
}
window.decryptCaseData = decryptCaseData;

function getSubsetGroupType(parentItem, subsetItems) {
  const pText = (typeof parentItem === 'string' ? parentItem : (parentItem ? (parentItem.text || parentItem.innerText || '') : '')).toLowerCase();
  const subTexts = (subsetItems || []).map(s => {
    if (typeof s === 'string') return s.toLowerCase();
    if (!s) return '';
    return (s.text || s.innerText || '').toLowerCase();
  });
  const allText = [pText, ...subTexts].join(' ');

  // 1. Priority 1: Check Explicit Tags
  const rubricKeywords = ['[rubric]', '(rubric)', '[เกณฑ์]', '(เกณฑ์)', '(เกณฑ์คะแนน)', '(เลือกข้อเดียว)', '(เลือกเพียง 1 ข้อ)', '(เลือกเพียงหนึ่งข้อ)', '(เลือก 1 ข้อ)', '(ระดับคะแนน)', 'เลือกข้อใดข้อหนึ่ง'];
  const additiveKeywords = ['[additive]', '(additive)', '(รวมคะแนน)', '(เลือกหลายข้อ)', '(เลือกได้หลายข้อ)', '(ถามอย่างน้อย)', '(ตอบอย่างน้อย)', '(อย่างน้อย', 'อย่างน้อย'];

  if (rubricKeywords.some(k => allText.includes(k))) return 'rubric';
  if (additiveKeywords.some(k => allText.includes(k))) return 'additive';

  // 2. Priority 2: Deterministic Heuristic based on score distribution
  let parentScore = 1.0;
  if (parentItem) {
    if (typeof parentItem.score !== 'undefined') parentScore = parseFloat(parentItem.score) || 1.0;
    else if (parentItem.getAttribute && parentItem.getAttribute('data-score')) parentScore = parseFloat(parentItem.getAttribute('data-score')) || 1.0;
  }

  const posScores = (subsetItems || []).map(s => {
    let sc = 0;
    if (typeof s === 'object' && s !== null) {
      if (typeof s.score !== 'undefined') sc = parseFloat(s.score) || 0;
      else if (s.getAttribute && s.getAttribute('data-score')) sc = parseFloat(s.getAttribute('data-score')) || 0;
    }
    return sc;
  }).filter(sc => sc > 0);

  if (posScores.length <= 1) return 'rubric';

  // If multiple items have identical positive scores (e.g. [1, 1, 1] or [0.5, 0.5]) -> Additive
  const hasDuplicateScores = posScores.some((sc, idx) => posScores.indexOf(sc) !== idx);
  if (hasDuplicateScores) return 'additive';

  // If no single subset reaches parent score -> Additive
  const hasFullScoreItem = posScores.some(sc => sc >= parentScore);
  if (!hasFullScoreItem) return 'additive';

  // If one item reaches parentScore and others are distinct descending tiers -> Rubric
  return 'rubric';
}
window.getSubsetGroupType = getSubsetGroupType;

function resolveChecklistSubsets(checklist) {
  if (!checklist || !Array.isArray(checklist) || checklist.length === 0) return checklist;
  
  const n = checklist.length;
  
  // 1. If explicit isSubset flags already exist from document bullet nesting (Level 0 vs Level 1+), preserve them!
  const hasExplicitSubsets = checklist.some(item => item && item.isSubset === true);
  if (hasExplicitSubsets) {
    for (let idx = 0; idx < n; idx++) {
      const sc = parseFloat(checklist[idx].score) || 0;
      if (sc === 0) checklist[idx].isSubset = true;
    }
    return checklist;
  }
  
  // 2. Heuristic Resolver for untagged / raw text
  const isSub = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    const t = (checklist[i].text || '').trim();
    const sc = parseFloat(checklist[i].score) || 0;
    if (sc === 0 || t.startsWith('-') || t.startsWith('•') || t.startsWith('○') || t.startsWith('o ') || t.startsWith('▪') || t.startsWith('▫')) {
      isSub[i] = true;
    }
  }
  
  let i = 0;
  while (i < n) {
    if (isSub[i]) {
      i++;
      continue;
    }
    
    const pScore = parseFloat(checklist[i].score) || 0;
    let j = i + 1;
    const subGroup = [];
    
    while (j < n) {
      const nextItem = checklist[j];
      const nextT = (nextItem.text || '').trim();
      const nextSc = parseFloat(nextItem.score) || 0;
      
      if (nextSc === 0 || isSub[j] || nextT.startsWith('-') || nextT.startsWith('•') || nextT.startsWith('○')) {
        subGroup.push(j);
        j++;
        if (nextSc === 0) {
          break; // Strict 0-score boundary: STOP rubric group immediately!
        }
        continue;
      }
      
      // Lookahead check for 0-score or subset marker within next few items in this cluster
      let clusterHasZero = false;
      for (let k = j; k < Math.min(n, j + 5); k++) {
        const kSc = parseFloat(checklist[k].score) || 0;
        if (kSc === 0) {
          clusterHasZero = true;
          break;
        }
      }
      
      if (clusterHasZero && (nextSc <= pScore || subGroup.length > 0)) {
        subGroup.push(j);
        j++;
      } else {
        break;
      }
    }
    
    if (subGroup.length >= 1 && subGroup.some(k => (parseFloat(checklist[k].score) || 0) === 0)) {
      isSub[i] = false; // Confirmed parent
      for (const k of subGroup) {
        isSub[k] = true; // Confirmed subsets
      }
      i = j;
    } else {
      i++;
    }
  }
  
  for (let idx = 0; idx < n; idx++) {
    checklist[idx].isSubset = isSub[idx];
  }
  return checklist;
}
window.resolveChecklistSubsets = resolveChecklistSubsets;

/**
 * buildPrintChecklistTable — สร้างตาราง Checklist สวยงามสำหรับระบบพิมพ์ (ใช้ร่วมกันทั้ง Single & Batch Print)
 * รองรับการแบ่งกลุ่ม, แยก Parent (ช่องสี่เหลี่ยม) vs Subset (วงกลมวิทยุ + เยื้องย่อหน้า), และแสดงรูปภาพ/คะแนน
 * @param {object} c Case object
 * @returns {string} HTML table
 */
function buildPrintChecklistTable(c) {
  if (!c || !c.checklist || c.checklist.length === 0) return '';
  
  if (typeof resolveChecklistSubsets === 'function') {
    resolveChecklistSubsets(c.checklist);
  }

  // Map global index for each item
  const itemGlobalIndices = new Map();
  c.checklist.forEach((item, index) => itemGlobalIndices.set(item, index));

  const groups = {};
  c.checklist.forEach(item => {
    const g = item.group || 'ทั่วไป';
    if (!groups[g]) groups[g] = [];
    groups[g].push(item);
  });

  let html = `<table class="print-checklist-table" style="width:100%; border-collapse:collapse; margin-top:0.5rem;">
    <thead>
      <tr style="background:#f8fafc;">
        <th style="width:75%; border:1px solid #475569; padding:0.45rem 0.6rem; text-align:left; font-size:9.5pt;">รายละเอียดการปฏิบัติงาน / เกณฑ์ประเมิน</th>
        <th style="width:12.5%; border:1px solid #475569; padding:0.45rem; text-align:center; vertical-align:middle; font-size:9.5pt;">คะแนน</th>
        <th style="width:12.5%; border:1px solid #475569; padding:0.45rem; text-align:center; vertical-align:middle; font-size:9.5pt;">ผลประเมิน</th>
      </tr>
    </thead>
    <tbody>`;

  Object.keys(groups).forEach(gName => {
    html += `<tr class="print-table-group-row">
      <td colspan="3" style="background:#e2e8f0; font-weight:700; font-family:var(--font-title); border:1px solid #475569; padding:0.45rem 0.6rem; font-size:9pt; color:#0f172a;">
        📁 หมวดประเมิน: ${escapeHtml(gName)}
      </td>
    </tr>`;

    groups[gName].forEach(item => {
      const isSubset = !!item.isSubset;
      let imgHtml = item.imageHtml || '';
      if (!imgHtml && typeof getChecklistItemImage === 'function') {
        imgHtml = getChecklistItemImage(item, itemGlobalIndices.get(item) || 0, c);
      }

      if (isSubset) {
        html += `<tr class="print-row-subset">
          <td style="border:1px solid #475569; padding:0.35rem 0.6rem 0.35rem 2rem; color:#334155; font-size:9pt; vertical-align:middle;">
            <span style="display:inline-block; width:13px; height:13px; border:1.5px solid #64748b; border-radius:50%; vertical-align:middle; margin-right:0.45rem; background:#fff;"></span>
            <span style="vertical-align:middle;">${item.textHtml || escapeHtml(item.text)}</span>
            ${imgHtml ? `<div style="margin-top:0.25rem;">${imgHtml}</div>` : ''}
          </td>
          <td class="print-center-cell" style="border:1px solid #475569; padding:0.35rem; text-align:center; vertical-align:middle; font-weight:600; color:#475569; font-size:9pt;">${item.score}</td>
          <td class="print-center-cell" style="border:1px solid #475569; padding:0.35rem; text-align:center; vertical-align:middle;">
            <span class="print-eval-box" style="display:inline-block; width:15px; height:15px; border:1.5px solid #475569; border-radius:3px; vertical-align:middle; background:#fff;"></span>
          </td>
        </tr>`;
      } else {
        html += `<tr class="print-row-parent" style="background-color:#f8fafc;">
          <td style="border:1px solid #475569; padding:0.45rem 0.6rem; font-weight:700; color:#0f172a; font-size:9.5pt; vertical-align:middle;">
            <span style="display:inline-block; width:13px; height:13px; border:1.5px solid #0f172a; border-radius:3px; vertical-align:middle; margin-right:0.45rem; background:#fff;"></span>
            <span style="vertical-align:middle;">${item.textHtml || escapeHtml(item.text)}</span>
            ${imgHtml ? `<div style="margin-top:0.25rem;">${imgHtml}</div>` : ''}
          </td>
          <td class="print-center-cell" style="border:1px solid #475569; padding:0.45rem; text-align:center; vertical-align:middle; font-weight:800; color:#0f172a; font-size:10pt;">${item.score}</td>
          <td class="print-center-cell" style="border:1px solid #475569; padding:0.45rem; text-align:center; vertical-align:middle;">
            <span class="print-eval-box" style="display:inline-block; width:15px; height:15px; border:1.5px solid #0f172a; border-radius:3px; vertical-align:middle; background:#fff;"></span>
          </td>
        </tr>`;
      }
    });
  });

  html += `</tbody></table>`;
  return html;
}
window.buildPrintChecklistTable = buildPrintChecklistTable;

function stripSectionHeaders(str) {
  if (!str) return '';
  const headerWords = '(?:สถานการณ์|ข้อมูลผู้ป่วย|สิ่งที่มีให้ในสถานี|Checklist|ข้อมูลผู้ตรวจ)';
  const reP = new RegExp('<p[^>]*>(?:\\s*<[^>]+>)*\\s*(?:#+\\s*)?(?:[📌📦👤🔑📝📋🔍🏷️\\s]*)?' + headerWords + '(?:\\s*\\([^)]*\\))?\\s*[:：\\-–—]?\\s*(?:<\\/[^>]+>)*\\s*<\\/p>', 'gi');
  const reH = new RegExp('<h[1-6][^>]*>(?:\\s*<[^>]+>)*\\s*(?:#+\\s*)?(?:[📌📦👤🔑📝📋🔍🏷️\\s]*)?' + headerWords + '(?:\\s*\\([^)]*\\))?\\s*[:：\\-–—]?\\s*(?:<\\/[^>]+>)*\\s*<\\/h[1-6]>', 'gi');
  const reMd = new RegExp('^(?:#+\\s*)?(?:[📌📦👤🔑📝📋🔍🏷️\\s]*)?' + headerWords + '(?:\\s*\\([^)]*\\))?\\s*[:：\\-–—]?\\s*$', 'gim');
  return str.replace(reP, '').replace(reH, '').replace(reMd, '');
}
window.stripSectionHeaders = stripSectionHeaders;

function sanitizeAndSplitTrappedEquipment(c) {
  if (!c) return;
  if (!c.equipmentHtml && c.patientInfoHtml && /สิ่งที่มีให้ในสถานี/i.test(c.patientInfoHtml)) {
    const eqRegex = /<p[^>]*>(?:\s*<[^>]+>)*\s*(?:#+\s*)?สิ่งที่มีให้ในสถานี(?:\s*\(\s*ส่งโดยผู้ประเมิน\s*\))?[^<]*(?:<\/[^>]+>)*\s*<\/p>/i;
    const match = c.patientInfoHtml.search(eqRegex);
    if (match !== -1) {
      const equipPart = c.patientInfoHtml.slice(match);
      const headerMatch = equipPart.match(eqRegex);
      if (headerMatch && /(?:ส่งโดยผู้ประเมิน)/i.test(headerMatch[0])) {
        c.equipmentGated = true;
      }
      c.equipmentHtml = equipPart;
      c.patientInfoHtml = c.patientInfoHtml.slice(0, match);
    }
  }
}
window.sanitizeAndSplitTrappedEquipment = sanitizeAndSplitTrappedEquipment;

function hasGatedSubItems(htmlStr) {
  if (!htmlStr || typeof htmlStr !== 'string') return false;
  return /(?:\(\s{0,}ส่งโดยผู้ประเมิน\s{0,}(?:[:：\-–—]|\s+)\s{0,}[^)<]+\)|\[\s{0,}(?:ส่งโดยผู้ประเมิน|GATED)\s{0,}(?:[:：\-–—]|\s+)\s{0,}[^\]<]+\])/i.test(htmlStr);
}
window.hasGatedSubItems = hasGatedSubItems;

function ensureGatedSubItemStyles() {
  if (typeof document === 'undefined' || document.getElementById('ple-gated-sub-item-styles')) return;
  const styleEl = document.createElement('style');
  styleEl.id = 'ple-gated-sub-item-styles';
  styleEl.textContent = `
    .gated-sub-item {
      margin: 0.65rem 0;
      border-radius: 10px;
      transition: all 0.2s ease;
    }
    .gated-sub-item.examiner-view {
      border: 1.5px solid rgba(14, 116, 144, 0.28);
      background: rgba(248, 250, 252, 0.65);
      padding: 0.65rem 0.85rem;
    }
    .gated-sub-item.examiner-view.is-revealed {
      border-color: rgba(22, 163, 74, 0.45);
      background: rgba(240, 253, 244, 0.5);
    }
    .gated-sub-item.examinee-view.is-revealed {
      border: 1px solid rgba(14, 116, 144, 0.22);
      background: rgba(240, 249, 255, 0.4);
      padding: 0.6rem 0.8rem;
    }
    .gated-sub-item-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-bottom: 0.45rem;
      padding-bottom: 0.35rem;
      border-bottom: 1px dashed rgba(148, 163, 184, 0.35);
    }
    @media print {
      .gated-sub-item-header,
      .gated-sub-item-locked-card {
        display: none !important;
      }
      .gated-sub-item-body {
        display: block !important;
      }
      .gated-sub-item {
        border: none !important;
        padding: 0 !important;
        background: transparent !important;
      }
    }
  `;
  if (document.head) document.head.appendChild(styleEl);
}

function stripLeadingMarkerFromElement(el) {
  if (!el) return;
  const fullText = el.textContent || '';
  const leadMatch = fullText.match(/^\s{0,}(?:\(\s{0,}ส่งโดยผู้ประเมิน\s{0,}(?:[:：\-–—]|\s+)\s{0,}[^)]+\)|\[\s{0,}(?:ส่งโดยผู้ประเมิน|GATED)\s{0,}(?:[:：\-–—]|\s+)\s{0,}[^\]]+\])\s{0,}/i);
  if (!leadMatch) return;
  let charsToRemove = leadMatch[0].length;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false);
  const textNodes = [];
  let cur;
  while ((cur = walker.nextNode())) {
    textNodes.push(cur);
  }
  for (let i = 0; i < textNodes.length && charsToRemove > 0; i++) {
    const tn = textNodes[i];
    const val = tn.nodeValue || '';
    if (val.length <= charsToRemove) {
      charsToRemove -= val.length;
      tn.nodeValue = '';
    } else {
      tn.nodeValue = val.slice(charsToRemove);
      charsToRemove = 0;
    }
  }
  while (el.firstChild) {
    const fc = el.firstChild;
    if (fc.nodeType === 3 && !(fc.nodeValue || '').trim()) {
      el.removeChild(fc);
    } else if (fc.nodeType === 1 && fc.tagName === 'BR') {
      el.removeChild(fc);
      break;
    } else if (fc.nodeType === 1 && !(fc.textContent || '').trim() && !fc.querySelector('img, svg, canvas, iframe, picture')) {
      el.removeChild(fc);
    } else {
      break;
    }
  }
}

function prepareGatedSectionDom(containerEl, sectionKey) {
  if (!containerEl) return [];
  try {
    ensureGatedSubItemStyles();

    const existing = Array.from(containerEl.querySelectorAll('.gated-sub-item'));
    if (existing.length > 0) {
      return existing.map((el, idx) => ({
        key: el.getAttribute('data-gated-key') || (sectionKey + '_item_' + idx),
        label: el.getAttribute('data-gated-label') || ('ข้อมูลที่ ' + (idx + 1)),
        section: sectionKey,
        index: idx
      }));
    }

    const rawText = containerEl.textContent || '';
    const quickGuardRe = /(?:\(\s{0,}ส่งโดยผู้ประเมิน\s{0,}(?:[:：\-–—]|\s+)\s{0,}[^)]+\)|\[\s{0,}(?:ส่งโดยผู้ประเมิน|GATED)\s{0,}(?:[:：\-–—]|\s+)\s{0,}[^\]]+\])/i;
    if (!quickGuardRe.test(rawText)) {
      return [];
    }

    const markerStartRe = /^\s{0,}(?:\(\s{0,}ส่งโดยผู้ประเมิน\s{0,}(?:[:：\-–—]|\s+)\s{0,}([^)]+)\)|\[\s{0,}(?:ส่งโดยผู้ประเมิน|GATED)\s{0,}(?:[:：\-–—]|\s+)\s{0,}([^\]]+)\])\s{0,}([\s\S]{0,})$/i;

    const paragraphsWithBr = Array.from(containerEl.querySelectorAll('p'));
    paragraphsWithBr.forEach((p) => {
      if (!p.querySelector('br')) return;
      if (!quickGuardRe.test(p.textContent || '')) return;
      const parts = p.innerHTML.split(/<br\s{0,}\/?>/i);
      if (parts.length <= 1) return;
      const hasMarkerInParts = parts.some((part, idx) => idx > 0 && quickGuardRe.test(part.replace(/<[^>]+>/g, '')));
      if (!hasMarkerInParts && !quickGuardRe.test(parts[0].replace(/<[^>]+>/g, ''))) return;

      const frag = document.createDocumentFragment();
      parts.forEach((partHtml) => {
        if (!partHtml.trim()) return;
        const newP = document.createElement('p');
        newP.innerHTML = partHtml.trim();
        frag.appendChild(newP);
      });
      if (p.parentNode) p.parentNode.replaceChild(frag, p);
    });

    const topLists = Array.from(containerEl.children).filter(el => /^(?:UL|OL)$/i.test(el.tagName || ''));
    topLists.forEach((listEl) => {
      const items = Array.from(listEl.children).filter(el => /^LI$/i.test(el.tagName || ''));
      const hasMarkerLi = items.some(li => markerStartRe.test((li.textContent || '').trim()));
      if (!hasMarkerLi) return;

      const frag = document.createDocumentFragment();
      let currentSubList = null;
      items.forEach((li) => {
        const liText = (li.textContent || '').trim();
        if (markerStartRe.test(liText)) {
          currentSubList = null;
          const markerP = document.createElement('p');
          markerP.innerHTML = li.innerHTML;
          frag.appendChild(markerP);
        } else {
          if (!currentSubList) {
            currentSubList = document.createElement(listEl.tagName);
            currentSubList.className = listEl.className;
            if (listEl.getAttribute('style')) currentSubList.setAttribute('style', listEl.getAttribute('style'));
            frag.appendChild(currentSubList);
          }
          currentSubList.appendChild(li);
        }
      });
      if (listEl.parentNode) listEl.parentNode.replaceChild(frag, listEl);
    });

    const discoveredItems = [];

    const createSubItemWrapper = (label) => {
      const itemIdx = discoveredItems.length;
      const itemKey = sectionKey + '_item_' + itemIdx;
      const cleanLabel = (label || '').trim() || ('ข้อมูลที่ ' + (itemIdx + 1));

      const wrapper = document.createElement('div');
      wrapper.className = 'gated-sub-item';
      wrapper.setAttribute('data-gated-key', itemKey);
      wrapper.setAttribute('data-gated-label', cleanLabel);
      wrapper.setAttribute('data-gated-section', sectionKey);

      const headerBar = document.createElement('div');
      headerBar.className = 'gated-sub-item-header';
      wrapper.appendChild(headerBar);

      const lockedCard = document.createElement('div');
      lockedCard.className = 'gated-sub-item-locked-card';
      lockedCard.style.display = 'none';
      wrapper.appendChild(lockedCard);

      const bodyEl = document.createElement('div');
      bodyEl.className = 'gated-sub-item-body';
      wrapper.appendChild(bodyEl);

      discoveredItems.push({
        key: itemKey,
        label: cleanLabel,
        section: sectionKey,
        index: itemIdx
      });

      return { wrapper, bodyEl };
    };

    const children = Array.from(containerEl.childNodes);
    let currentBodyEl = null;

    children.forEach((node) => {
      const nodeText = (node.textContent || '').trim();
      const isTableOrList = node.nodeType === 1 && /^(?:TABLE|UL|OL)$/i.test(node.tagName || '');
      const hasNestedTableOrList = node.nodeType === 1 && Boolean(node.querySelector && node.querySelector('table, ul, ol'));
      const m = (node.nodeType === 1 && !isTableOrList && !hasNestedTableOrList) ? nodeText.match(markerStartRe) : null;

      if (m) {
        const label = (m[1] || m[2] || '').trim();
        const remainderText = (m[3] || '').trim();
        const hasRichMedia = Boolean(node.querySelector && node.querySelector('img, svg, canvas, iframe, picture'));

        const { wrapper, bodyEl } = createSubItemWrapper(label);
        currentBodyEl = bodyEl;
        containerEl.insertBefore(wrapper, node);

        if (remainderText.length > 0 || hasRichMedia) {
          stripLeadingMarkerFromElement(node);
          currentBodyEl.appendChild(node);
        } else {
          containerEl.removeChild(node);
        }
      } else if (currentBodyEl) {
        currentBodyEl.appendChild(node);
      }
    });

    if (discoveredItems.length === 0) {
      const subContainers = Array.from(containerEl.querySelectorAll('td, li'));
      subContainers.forEach((cell) => {
        if (cell.querySelector('.gated-sub-item')) return;
        const cellText = (cell.textContent || '').trim();
        const m = cellText.match(markerStartRe);
        if (m) {
          const label = (m[1] || m[2] || '').trim();
          const { wrapper, bodyEl } = createSubItemWrapper(label);
          const cellChildren = Array.from(cell.childNodes);
          cellChildren.forEach((ch) => {
            if (ch.nodeType === 1) {
              const chTxt = (ch.textContent || '').trim();
              const chMatch = chTxt.match(markerStartRe);
              if (chMatch) {
                const rem = (chMatch[3] || '').trim();
                const hasMedia = Boolean(ch.querySelector && ch.querySelector('img, svg, canvas, iframe, picture'));
                if (rem.length > 0 || hasMedia) {
                  stripLeadingMarkerFromElement(ch);
                  bodyEl.appendChild(ch);
                } else {
                  cell.removeChild(ch);
                }
                return;
              }
            }
            bodyEl.appendChild(ch);
          });
          stripLeadingMarkerFromElement(bodyEl);
          cell.appendChild(wrapper);
        }
      });
    }

    return discoveredItems;
  } catch (err) {
    console.warn('prepareGatedSectionDom safe fallback:', err);
    return [];
  }
}
window.prepareGatedSectionDom = prepareGatedSectionDom;
window.stripSectionHeaders = stripSectionHeaders;

function isPatientInfoGated(c) {
  if (!c) return false;
  sanitizeAndSplitTrappedEquipment(c);
  if (c.patientInfoGated === true) return true;
  if (c.patientInfoHtml && /ข้อมูลผู้ป่วย\s*\(\s*ส่งโดยผู้ประเมิน\s*\)/.test(c.patientInfoHtml)) return true;
  return false;
}
window.isPatientInfoGated = isPatientInfoGated;

function isEquipmentGated(c) {
  if (!c) return false;
  sanitizeAndSplitTrappedEquipment(c);
  if (c.equipmentGated === true) return true;
  if (c.equipmentHtml && /สิ่งที่มีให้ในสถานี\s*\(\s*ส่งโดยผู้ประเมิน\s*\)/.test(c.equipmentHtml)) return true;
  return false;
}
window.isEquipmentGated = isEquipmentGated;

function getFormattedCaseScenarioHtml(c, options = {}) {
  if (!c) return '<p>ไม่มีข้อมูลสถานการณ์</p>';
  sanitizeAndSplitTrappedEquipment(c);
  let raw = c.contentHtml || '';
  if (!raw && c.scenario) {
    raw = /<[a-z][\s\S]*>/i.test(c.scenario) ? c.scenario : `<p>${c.scenario.replace(/\r?\n/g, '<br>')}</p>`;
  }
  if (!raw && typeof document !== 'undefined' && document.getElementById('case-scenario-content')) {
    raw = document.getElementById('case-scenario-content').innerHTML;
  }
  if (!raw) return '<p>ไม่มีข้อมูลสถานการณ์</p>';

  raw = stripSectionHeaders(raw);
  if (raw && !raw.includes('<hr') && /(?:<br\s*\/?>|\n|^)\s*(?:\-{3,}|_{3,}|\*{3,})\s*(?:<br\s*\/?>|\n|$)/.test(raw)) {
    raw = raw.replace(/(?:<br\s*\/?>|\n|^)\s*(?:\-{3,}|_{3,}|\*{3,})\s*(?:<br\s*\/?>|\n|$)/g, '<hr class="case-divider">');
  }
  if (typeof renderInteractiveBlanks === 'function' && /\[BLANK:/i.test(raw)) {
    raw = renderInteractiveBlanks(raw, {
      isExaminer: options.isExaminer || false,
      caseId: c.caseId || ''
    });
  }
  if (typeof StationDocViewer !== 'undefined' && typeof StationDocViewer.formatContentHtml === 'function') {
    raw = StationDocViewer.formatContentHtml(raw, c.caseId, 'scenario');
  }
  return raw;
}
window.getFormattedCaseScenarioHtml = getFormattedCaseScenarioHtml;

function getFormattedCasePatientHtml(c) {
  if (!c) return '';
  sanitizeAndSplitTrappedEquipment(c);
  let raw = c.patientInfoHtml || '';
  if (!raw && typeof document !== 'undefined' && document.getElementById('case-patient-content')) {
    raw = document.getElementById('case-patient-content').innerHTML;
  }
  if (!raw) return '';
  raw = stripSectionHeaders(raw);
  if (typeof StationDocViewer !== 'undefined' && typeof StationDocViewer.formatContentHtml === 'function') {
    raw = StationDocViewer.formatContentHtml(raw, c.caseId, 'patient');
  }
  const hasContent = Boolean(
    raw.trim() && (
      raw.replace(/<[^>]*>/g, '').trim().length > 0 ||
      /<(?:img|svg|canvas|table|iframe|picture)\b/i.test(raw)
    )
  );
  return hasContent ? raw : '';
}
window.getFormattedCasePatientHtml = getFormattedCasePatientHtml;

function getFormattedCaseEquipmentHtml(c) {
  if (!c) return '';
  sanitizeAndSplitTrappedEquipment(c);
  let raw = c.equipmentHtml || '';
  if (!raw && typeof document !== 'undefined' && document.getElementById('case-equipment-content')) {
    raw = document.getElementById('case-equipment-content').innerHTML;
  }
  if (!raw) return '';
  raw = stripSectionHeaders(raw).trim();
  if (typeof StationDocViewer !== 'undefined' && typeof StationDocViewer.formatContentHtml === 'function') {
    raw = StationDocViewer.formatContentHtml(raw, c.caseId, 'equipment');
  }
  if (raw.startsWith('<li')) {
    const isNumbered = /^\s*<li[^>]*>\s*(\d+[\.\)]|\(\d+\))/i.test(raw);
    const tag = isNumbered ? 'ol' : 'ul';
    const listClass = isNumbered ? 'ordered-list' : 'bullet-list';
    return `<${tag} class="${listClass}" style="margin: 0.3rem 0; padding-left: 1.5rem;">${raw}</${tag}>`;
  }
  return raw;
}
window.getFormattedCaseEquipmentHtml = getFormattedCaseEquipmentHtml;

/**
 * fetchCaseDetail — ดึงข้อมูล scenario/checklist เต็มของเคสจาก API แบบ on-demand
 * ใช้เมื่อ case ที่อยู่ใน AppState.cases ไม่มี contentHtml / scenario / checklist
 * (เช่น เคสใหม่ที่ยังไม่ได้อัปเดตใน offline file)
 * @param {string} caseId
 * @returns {Promise<object|null>} full case object or null
 */
async function fetchCaseDetail(caseId, forceLive = false) {
  if (!caseId) return null;
  const cleanId = caseId.trim();
  const ospeId = cleanId.startsWith('OSPE-') ? cleanId : ('OSPE-' + cleanId);
  const rawId = cleanId.replace(/^OSPE-/i, '');

  const altIds = [];
  const numMatch = rawId.toUpperCase().match(/^([A-Z]+)0{0,}(\d+)$/);
  if (numMatch) {
    const pfx = numMatch[1];
    const n = parseInt(numMatch[2], 10);
    const pad1 = String(n);
    const pad2 = String(n).padStart(2, '0');
    const pad3 = String(n).padStart(3, '0');
    [pad1, pad2, pad3].forEach(p => {
      altIds.push(pfx + p, 'OSPE-' + pfx + p);
    });
  }

  // 1. Check local OFFLINE_CASE_DETAILS if loaded and not forceLive (0ms instant resolution)
  const offlineDict = (typeof OFFLINE_CASE_DETAILS !== 'undefined' && OFFLINE_CASE_DETAILS) || window.OFFLINE_CASE_DETAILS;
  if (!forceLive && offlineDict) {
    let det = offlineDict[cleanId] || 
              offlineDict[ospeId] || 
              offlineDict[rawId] || 
              offlineDict[cleanId.toUpperCase()] || 
              offlineDict[ospeId.toUpperCase()] ||
              offlineDict[rawId.toUpperCase()];
    if (!det && altIds.length > 0) {
      for (const alt of altIds) {
        if (offlineDict[alt]) {
          det = offlineDict[alt];
          break;
        }
      }
    }
    if (det) {
      if (det.isEncrypted) {
        const curVer = (typeof DB_VERSION_STR !== 'undefined' ? DB_VERSION_STR : '') || (typeof OFFLINE_DATA !== 'undefined' ? OFFLINE_DATA.version : '');
        const cached = sessionStorage.getItem('ple_unlocked_' + ospeId) || 
                       sessionStorage.getItem('ple_unlocked_' + cleanId) ||
                       sessionStorage.getItem('viewer_unlocked_' + ospeId) ||
                       sessionStorage.getItem('viewer_unlocked_' + cleanId);
        if (cached) {
          try {
            const decCase = JSON.parse(cached);
            if (curVer && decCase._db_version && decCase._db_version !== curVer) {
              sessionStorage.removeItem('ple_unlocked_' + ospeId);
              sessionStorage.removeItem('ple_unlocked_' + cleanId);
              sessionStorage.removeItem('viewer_unlocked_' + ospeId);
              sessionStorage.removeItem('viewer_unlocked_' + cleanId);
            } else if (!decCase._db_version && curVer) {
              sessionStorage.removeItem('ple_unlocked_' + ospeId);
              sessionStorage.removeItem('ple_unlocked_' + cleanId);
              sessionStorage.removeItem('viewer_unlocked_' + ospeId);
              sessionStorage.removeItem('viewer_unlocked_' + cleanId);
            } else {
              const idx = AppState.cases.findIndex(c => c.caseId && (c.caseId.trim() === cleanId || c.caseId.trim() === ospeId));
              if (idx !== -1) {
                AppState.cases[idx] = Object.assign({}, AppState.cases[idx], decCase);
                return AppState.cases[idx];
              }
              return decCase;
            }
          } catch (e) {}
        }
        return det;
      }
      const idx = AppState.cases.findIndex(c => {
        if (!c.caseId) return false;
        const u = c.caseId.trim().toUpperCase();
        return u === cleanId.toUpperCase() || u === ospeId.toUpperCase() || u === rawId.toUpperCase() || altIds.includes(u);
      });
      if (idx !== -1) {
        const merged = Object.assign({}, AppState.cases[idx]);
        Object.keys(det).forEach(k => {
          if (det[k] !== null && det[k] !== undefined && det[k] !== '') {
            merged[k] = det[k];
          }
        });
        if (!merged.title && AppState.cases[idx].title) merged.title = AppState.cases[idx].title;
        AppState.cases[idx] = merged;
        return AppState.cases[idx];
      }
      return Object.assign({ caseId: ospeId }, det);
    }
  }

  // 2. Fetch live from API (Google Apps Script Web App)
  if (!currentApiUrl) return null;
  try {
    const cb = new Date().getTime();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000); // 7s timeout
    const res = await fetch(`${currentApiUrl}?action=getCase&id=${encodeURIComponent(cleanId)}&_cb=${cb}`, { signal: controller.signal });
    clearTimeout(timeoutId);
    const json = await res.json();
    if (json.success && json.data) {
      // Validate that returned data is not an error string
      const cHtml = (json.data.contentHtml || '') + '';
      if (cHtml.includes('โหลดเนื้อหาไม่ได้') || cHtml.includes('Exception:')) {
        console.warn('Live API returned error content for', cleanId, cHtml);
        return null;
      }

      // Auto resolve subsets if not explicitly defined
      if (json.data.checklist && Array.isArray(json.data.checklist)) {
        resolveChecklistSubsets(json.data.checklist);
      }

      // Update in memory & IndexedDB
      if (typeof saveCaseToIndexedDB === 'function') {
        saveCaseToIndexedDB(json.data);
      }
      if (typeof OFFLINE_CASE_DETAILS !== 'undefined') {
        OFFLINE_CASE_DETAILS[cleanId] = json.data;
      }
      const idx = AppState.cases.findIndex(c => c.caseId && c.caseId.trim() === cleanId);
      if (idx !== -1) {
        AppState.cases[idx] = Object.assign({}, AppState.cases[idx], json.data);
        return AppState.cases[idx];
      }
      return json.data;
    }
  } catch (e) {
    console.warn('fetchCaseDetail failed for', cleanId, e);
  }
  return null;
}

/**
 * updateCurrentCaseFromDoc — ปุ่มดึงข้อมูลและรูปภาพล่าสุดสดๆ จาก Google Docs (Live Sync)
 */
async function updateCurrentCaseFromDoc() {
  if (!AppState.currentCase || !AppState.currentCase.caseId) {
    if (typeof showToast === 'function') showToast('❌ ไม่พบรหัสเคสที่จะอัปเดต', 'error');
    return;
  }
  
  const caseId = AppState.currentCase.caseId;
  const btnTop = document.getElementById('btn-update-doc-top');
  const btnAction = document.getElementById('btn-update-doc');
  
  const origTopText = btnTop ? btnTop.innerHTML : '';
  const origActionText = btnAction ? btnAction.innerHTML : '';
  
  if (btnTop) {
    btnTop.disabled = true;
    btnTop.innerHTML = '⏳ กำลัง Update Data From Google Docs...';
  }
  if (btnAction) {
    btnAction.disabled = true;
    btnAction.innerHTML = '⏳ กำลัง Update Data From Google Docs...';
  }
  
  if (typeof showToast === 'function') {
    showToast('⏳ กำลังดึงข้อมูลและรูปภาพล่าสุดจาก Google Docs...', 'info');
  }
  
  try {
    const updatedCase = await fetchCaseDetail(caseId, true); // forceLive = true
    if (updatedCase && (updatedCase.contentHtml || updatedCase.scenario || updatedCase.checklist)) {
      AppState.currentCase = updatedCase;
      if (typeof renderCaseDetail === 'function') {
        renderCaseDetail(updatedCase);
      }
      if (typeof showToast === 'function') {
        showToast('✅ Update Data From Google Docs สำเร็จเรียบร้อย!', 'success');
      }
    } else {
      if (typeof showToast === 'function') {
        showToast('⚠️ ไม่สามารถดึงข้อมูลล่าสุดจาก Google Docs ได้ หรือโครงสร้างไม่ถูกต้อง (ระบบยังคงแสดงข้อมูลออฟไลน์เดิม)', 'warning');
      }
    }
  } catch (e) {
    console.error('Update live case failed:', e);
    if (typeof showToast === 'function') {
      showToast('❌ เกิดข้อผิดพลาดในการเชื่อมต่อ Google Docs', 'error');
    }
  } finally {
    if (btnTop) {
      btnTop.disabled = false;
      btnTop.innerHTML = origTopText;
    }
    if (btnAction) {
      btnAction.disabled = false;
      btnAction.innerHTML = origActionText;
    }
  }
}

function onCasesLoaded() {
  // Normalize data & merge offline details if available
  if (AppState.cases && AppState.cases.length > 0) {
    AppState.cases.forEach((c, idx) => {
      if (typeof c.category === 'string') {
        c.category = c.category.trim();
        // Map Thai names just in case they were typed in Thai
        if (c.category === 'คลินิก') c.category = 'Clinic';
        if (c.category === 'ผลิต') c.category = 'Product';
        if (c.category === 'สังคม' || c.category === 'สังคมฯ') c.category = 'SAP';
      }
      if (typeof c.mainGroup === 'string') c.mainGroup = c.mainGroup.trim();

      // Merge offline details if available
      const cleanId = (c.caseId || '').trim();
      if (typeof OFFLINE_CASE_DETAILS !== 'undefined' && OFFLINE_CASE_DETAILS[cleanId]) {
        AppState.cases[idx] = Object.assign({}, c, OFFLINE_CASE_DETAILS[cleanId]);
      }
    });
  }

  showGlobalLoader(false);
  updateStatsDashboard();
  
  // กรองข้อมูลเบื้องต้น
  applyFilters();
  
  // อัปเดตตามหน้าเพจ
  if (document.getElementById('case-list-container')) {
    renderCaseList();
    renderFilterSelectOptions();
  }
}

function showGlobalLoader(show, message) {
  const loader = document.getElementById('global-loader');
  if (loader) {
    if (message) {
      const p = loader.querySelector('p');
      if (p) p.textContent = message;
    }
    loader.style.display = show ? 'flex' : 'none';
  }
}

function showApiStatusBanner(isConnected, message) {
  const banner = document.getElementById('api-status-banner');
  if (banner) {
    banner.style.display = 'flex';
    banner.className = isConnected ? 'api-banner connected' : 'api-banner offline';
    
    let textSpan = banner.querySelector('.banner-text');
    if (!textSpan) {
      banner.innerHTML = '<span class="banner-text"></span>';
      textSpan = banner.querySelector('.banner-text');
    }
    textSpan.textContent = message;
    
    // แทรกปุ่มซิงก์ใหม่แบบ dynamic หากกำหนด API URL และไม่มีปุ่มเดิมอยู่
    let syncBtn = banner.querySelector('#btn-force-sync');
    if (currentApiUrl && !syncBtn) {
      syncBtn = document.createElement('button');
      syncBtn.id = 'btn-force-sync';
      syncBtn.innerHTML = '🔄 ซิงก์ข้อมูลใหม่';
      syncBtn.style.cssText = `
        margin-left: 10px;
        padding: 3px 8px;
        font-size: 0.72rem;
        background: rgba(255, 255, 255, 0.15);
        color: inherit;
        border: 1px solid currentColor;
        border-radius: 4px;
        cursor: pointer;
        font-family: var(--font-title);
        font-weight: 600;
        transition: all 0.2s ease;
      `;
      syncBtn.onmouseover = () => {
        syncBtn.style.background = 'rgba(255, 255, 255, 0.3)';
      };
      syncBtn.onmouseout = () => {
        syncBtn.style.background = 'rgba(255, 255, 255, 0.15)';
      };
      syncBtn.onclick = (e) => {
        e.stopPropagation();
        forceSyncDatabase();
      };
      banner.appendChild(syncBtn);
    }

    // Auto-hide เมื่อสถานะพร้อมใช้งานหรือซิงค์สำเร็จ ไม่ให้ดัน Navbar ค้างตลอดเวลา
    if (window._apiBannerHideTimer) clearTimeout(window._apiBannerHideTimer);
    banner.style.opacity = '1';
    if (isConnected) {
      window._apiBannerHideTimer = setTimeout(() => {
        banner.style.opacity = '0';
        setTimeout(() => {
          if (banner.style.opacity === '0') banner.style.display = 'none';
        }, 400);
      }, 4500);
    }
  }
}

async function forceSyncDatabase() {
  const btn = document.getElementById('btn-force-sync');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⌛ กำลังซิงก์...';
  }
  
  showApiStatusBanner(true, '🔄 กำลังเชื่อมต่อ Google Sheets เพื่อดึงข้อมูลล่าสุด...');
  
  try {
    if (currentApiUrl) {
      const cacheBuster = Date.now();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 20000); // 20s timeout for GAS
      
      const response = await fetch(`${currentApiUrl}?action=getCaseList&_cb=${cacheBuster}`, { signal: controller.signal });
      clearTimeout(timeoutId);
      
      const result = await response.json();
      
      if (result.success && result.data && result.data.cases && result.data.cases.length > 0) {
        let fetchedCases = result.data.cases;
        if (typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases) {
          fetchedCases = fetchedCases.map(apiCase => {
            const offlineMatch = OFFLINE_DATA.cases.find(o => o.caseId === apiCase.caseId);
            if (!offlineMatch) return apiCase;
            const merged = Object.assign({}, offlineMatch, apiCase);
            if (offlineMatch.durationMin && !apiCase.durationMin) {
              merged.durationMin = offlineMatch.durationMin;
            }
            if (/OSPE-PD84M1W103[AB]/i.test(apiCase.caseId || '') || /PD84M1W103[AB]/i.test(apiCase.caseId || '')) {
              merged.durationMin = 8;
            }
            return merged;
          });
        }
        fetchedCases = fetchedCases.filter(isCaseActive);
        
        safeSetLocalStorage('ospe_cached_case_list', JSON.stringify(fetchedCases));
        AppState.cases = fetchedCases;
        AppState.dataReady = true;
        AppState.dataReadyCount = fetchedCases.length;
        showApiStatusBanner(true, `✅ ซิงก์ข้อมูลล่าสุดกับ Google Sheet สำเร็จ (${fetchedCases.length} เคส)`);
        window.dispatchEvent(new CustomEvent('appDataReady', { detail: { count: fetchedCases.length } }));
        onCasesLoaded();
        return;
      }
    }
    
    // Fallback: หาก API ไม่คืนข้อมูล ให้ใช้ฐานข้อมูลในเครื่อง
    if (typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases) {
      AppState.cases = OFFLINE_DATA.cases.filter(isCaseActive);
      AppState.dataReady = true;
      AppState.dataReadyCount = AppState.cases.length;
      showApiStatusBanner(true, `⚡ พร้อมใช้งาน (ฐานข้อมูลในเครื่อง ${AppState.cases.length} เคส 0ms)`);
      window.dispatchEvent(new CustomEvent('appDataReady', { detail: { count: AppState.cases.length, isOffline: true } }));
      onCasesLoaded();
    }
  } catch (err) {
    console.warn('Force sync fallback to offline cache:', err);
    if (AppState.cases && AppState.cases.length > 0) {
      showApiStatusBanner(true, `⚡ พร้อมใช้งาน (ฐานข้อมูลในเครื่อง ${AppState.cases.length} เคส 0ms)`);
    } else if (typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases) {
      AppState.cases = OFFLINE_DATA.cases.filter(isCaseActive);
      showApiStatusBanner(true, `⚡ พร้อมใช้งาน (ฐานข้อมูลในเครื่อง ${AppState.cases.length} เคส 0ms)`);
      onCasesLoaded();
    } else {
      showApiStatusBanner(false, '⚠️ ไม่สามารถซิงก์ได้ชั่วคราว (กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต)');
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🔄 ซิงก์ข้อมูลใหม่';
    }
  }
}

// ──────────────────────────────────────────────────────────────
// 3. Stats Dashboard update
// ──────────────────────────────────────────────────────────────
function updateStatsDashboard() {
  const dashboard = document.getElementById('stats-dashboard');
  if (dashboard) dashboard.classList.remove('is-loading');

  const clinicNum = document.getElementById('stat-clinic');
  const productNum = document.getElementById('stat-product');
  const sapNum = document.getElementById('stat-sap');
  const totalNum = document.getElementById('stat-total');
  
  if (!totalNum) return;
  
  let clinic = 0, product = 0, sap = 0;
  AppState.cases.forEach(c => {
    if (c.category === 'Clinic') clinic++;
    else if (c.category === 'Product') product++;
    else if (c.category === 'SAP') sap++;
  });
  
  if (clinicNum) clinicNum.textContent = clinic;
  if (productNum) productNum.textContent = product;
  if (sapNum) sapNum.textContent = sap;
  totalNum.textContent = AppState.cases.length;
}

// ──────────────────────────────────────────────────────────────
// 4. Filtering Logic & Session Persistence
// ──────────────────────────────────────────────────────────────
function saveFilterState() {
  try {
    sessionStorage.setItem('ple_case_library_filters', JSON.stringify(AppState.activeFilters));
  } catch (e) {}
}

function restoreFilterState() {
  try {
    // หากมีค่าระบุมาจาก URL ให้ความสำคัญสูงสุด ไม่เขียนทับด้วย sessionStorage
    const urlParams = new URLSearchParams(window.location.search);
    const urlSearch = urlParams.get('search') || urlParams.get('q');
    const urlCat = urlParams.get('cat');
    const urlPreset = urlParams.get('preset');

    const saved = sessionStorage.getItem('ple_case_library_filters');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        if (urlCat && urlCat !== parsed.category) {
          AppState.activeFilters.category = urlCat;
          AppState.activeFilters.mainGroup = 'All';
          AppState.activeFilters.disease = 'All';
          AppState.activeFilters.source = 'All';
          AppState.activeFilters.preset = urlPreset || 'All';
          AppState.activeFilters.search = urlSearch || '';
        } else {
          AppState.activeFilters.category = urlCat || parsed.category || 'All';
          AppState.activeFilters.mainGroup = parsed.mainGroup || 'All';
          AppState.activeFilters.disease = parsed.disease || 'All';
          AppState.activeFilters.source = parsed.source || 'All';
          AppState.activeFilters.progress = parsed.progress || 'All';
          AppState.activeFilters.preset = urlPreset || parsed.preset || 'All';
          AppState.activeFilters.search = urlSearch || parsed.search || '';
        }
        return true;
      }
    } else {
      if (urlCat) AppState.activeFilters.category = urlCat;
      if (urlPreset) AppState.activeFilters.preset = urlPreset;
      if (urlSearch) AppState.activeFilters.search = urlSearch;
    }
  } catch (e) {
    console.warn('Could not restore filter state:', e);
  }
  return false;
}

function resetAllFilters() {
  AppState.activeFilters = {
    category: 'All',
    mainGroup: 'All',
    disease: 'All',
    source: 'All',
    progress: 'All',
    preset: 'All',
    search: ''
  };
  try {
    sessionStorage.removeItem('ple_case_library_filters');
    sessionStorage.removeItem('ple_case_library_scroll');
    if (Array.isArray(AppState.cases)) {
      const allNavList = AppState.cases.map(c => c && c.caseId).filter(Boolean);
      sessionStorage.setItem('ple_case_nav_list', JSON.stringify(allNavList));
    }
  } catch (e) {}

  const searchInput = document.getElementById('search-case');
  if (searchInput) searchInput.value = '';

  const selectCat = document.getElementById('filter-category');
  if (selectCat) selectCat.value = 'All';

  const selectProgress = document.getElementById('filter-progress');
  if (selectProgress) selectProgress.value = 'All';

  const selectPreset = document.getElementById('filter-preset');
  if (selectPreset) selectPreset.value = 'All';

  renderFilterSelectOptions();
  applyFilters();
  renderCaseList();
  updateActiveFilterCountBadge();
}
window.resetAllFilters = resetAllFilters;

function toggleMobileFilterDrawer(forceState) {
  const consoleElem = document.getElementById('filters-section');
  const toggleBtn = document.getElementById('btn-mobile-filter-toggle');
  if (!consoleElem) return;

  const isCurrentlyExpanded = consoleElem.classList.contains('is-mobile-expanded');
  const shouldExpand = typeof forceState === 'boolean' ? forceState : !isCurrentlyExpanded;

  if (shouldExpand) {
    consoleElem.classList.remove('is-mobile-collapsed');
    consoleElem.classList.add('is-mobile-expanded');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', 'true');
      toggleBtn.classList.add('drawer-open');
    }
  } else {
    consoleElem.classList.remove('is-mobile-expanded');
    consoleElem.classList.add('is-mobile-collapsed');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', 'false');
      toggleBtn.classList.remove('drawer-open');
    }
  }
}
window.toggleMobileFilterDrawer = toggleMobileFilterDrawer;

function applyAndCollapseMobileFilters() {
  if (typeof applyFilters === 'function') applyFilters();
  if (typeof renderCaseList === 'function') renderCaseList();
  if (typeof updateActiveFilterCountBadge === 'function') updateActiveFilterCountBadge();
  toggleMobileFilterDrawer(false);

  // Smooth scroll down to cases on mobile so user sees results immediately
  const listElem = document.getElementById('case-list-container');
  if (listElem && window.innerWidth <= 900) {
    const yOffset = -70;
    const y = listElem.getBoundingClientRect().top + window.pageYOffset + yOffset;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }
}
window.applyAndCollapseMobileFilters = applyAndCollapseMobileFilters;

function updateActiveFilterCountBadge() {
  const badge = document.getElementById('mobile-filter-badge');
  const toggleBtn = document.getElementById('btn-mobile-filter-toggle');
  if (!badge && !toggleBtn) return;

  const filters = AppState.activeFilters || {};
  let count = 0;
  if (filters.category && filters.category !== 'All') count++;
  if (filters.mainGroup && filters.mainGroup !== 'All') count++;
  if (filters.disease && filters.disease !== 'All') count++;
  if (filters.source && filters.source !== 'All') count++;
  if (filters.progress && filters.progress !== 'All') count++;
  if (filters.preset && filters.preset !== 'All') count++;

  if (badge) {
    if (count > 0) {
      badge.textContent = String(count);
      badge.style.display = 'inline-flex';
    } else {
      badge.textContent = '0';
      badge.style.display = 'none';
    }
  }

  if (toggleBtn) {
    if (count > 0) {
      toggleBtn.classList.add('is-active');
    } else {
      toggleBtn.classList.remove('is-active');
    }
  }
}
window.updateActiveFilterCountBadge = updateActiveFilterCountBadge;

function parseDiseaseTags(str) {
  if (!str || typeof str !== 'string') return [];
  const trimmed = str.trim();
  if (!trimmed || trimmed === '-' || trimmed === 'undefined' || trimmed === 'null') return [];

  const tags = [];
  let current = '';
  let parenDepth = 0;

  for (let i = 0; i < trimmed.length; i++) {
    const char = trimmed[i];
    if (char === '(' || char === '[' || char === '{') {
      parenDepth++;
      current += char;
    } else if (char === ')' || char === ']' || char === '}') {
      if (parenDepth > 0) parenDepth--;
      current += char;
    } else if (char === ',' && parenDepth === 0) {
      const item = current.trim();
      if (item && item !== '-' && item !== 'undefined') {
        tags.push(item);
      }
      current = '';
    } else {
      current += char;
    }
  }

  const lastItem = current.trim();
  if (lastItem && lastItem !== '-' && lastItem !== 'undefined') {
    tags.push(lastItem);
  }

  return tags;
}
window.parseDiseaseTags = parseDiseaseTags;

function getCaseScoreSummaryMap() {
  try {
    const raw = localStorage.getItem('ospe_case_score_summary');
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveCaseScoreSummary(caseId, currentScore, totalScore, checkedCount) {
  if (!caseId) return;
  try {
    const map = getCaseScoreSummaryMap();
    const tot = parseFloat(totalScore) || 0;
    const cur = parseFloat(currentScore) || 0;
    const chk = parseInt(checkedCount, 10) || 0;
    if (chk === 0 && cur === 0) {
      delete map[caseId];
    } else {
      const pct = tot > 0 ? Math.min(100, Math.round((cur / tot) * 100)) : null;
      map[caseId] = {
        pct: pct,
        currentScore: cur,
        totalScore: tot,
        checkedCount: chk,
        passed: pct !== null && pct >= 80,
        updatedAt: Date.now()
      };
    }
    safeSetLocalStorage('ospe_case_score_summary', JSON.stringify(map));
  } catch (e) {}
}
window.saveCaseScoreSummary = saveCaseScoreSummary;

function getCasePracticeStatus(caseId) {
  if (!caseId) return { status: 'not_started', pct: null, checkedCount: 0, passed: false };
  const summaryMap = getCaseScoreSummaryMap();
  const s = summaryMap[caseId];
  const progressArr = (AppState.checklistProgress && AppState.checklistProgress[caseId]) || [];
  if (s && (s.checkedCount > 0 || s.currentScore > 0)) {
    return {
      status: s.passed ? 'passed' : 'in_progress',
      pct: s.pct,
      checkedCount: s.checkedCount || progressArr.length,
      passed: Boolean(s.passed)
    };
  }
  if (progressArr.length > 0) {
    return { status: 'in_progress', pct: null, checkedCount: progressArr.length, passed: false };
  }
  return { status: 'not_started', pct: null, checkedCount: 0, passed: false };
}
window.getCasePracticeStatus = getCasePracticeStatus;

function renderActiveFilterChips() {
  const wrap = document.getElementById('active-filter-chips');
  if (!wrap) return;
  const f = AppState.activeFilters || {};
  const chips = [];
  const progressLabels = {
    not_started: 'ยังไม่เคยทำ',
    not_passed: 'ทำค้างไว้ / ยังไม่ผ่าน 80%',
    passed: 'ผ่านเกณฑ์แล้ว (≥ 80%)'
  };
  if (f.search && f.search.trim()) chips.push({ key: 'search', label: `ค้นหา: ${f.search.trim()}` });
  if (f.category && f.category !== 'All') chips.push({ key: 'category', label: `หมวด: ${f.category}` });
  if (f.mainGroup && f.mainGroup !== 'All') chips.push({ key: 'mainGroup', label: `กลุ่ม: ${f.mainGroup}` });
  if (f.disease && f.disease !== 'All') chips.push({ key: 'disease', label: `หัวข้อ: ${f.disease}` });
  if (f.source && f.source !== 'All') chips.push({ key: 'source', label: `แหล่งที่มา: ${f.source}` });
  if (f.progress && f.progress !== 'All') chips.push({ key: 'progress', label: `สถานะ: ${progressLabels[f.progress] || f.progress}` });
  if (f.preset && f.preset !== 'All') {
    const sel = document.getElementById('filter-preset');
    const optText = sel && sel.selectedOptions && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : f.preset;
    chips.push({ key: 'preset', label: `แนะนำ: ${optText}` });
  }

  if (chips.length === 0) {
    wrap.style.display = 'none';
    wrap.innerHTML = '';
    return;
  }

  wrap.style.display = 'flex';
  wrap.innerHTML = chips.map(ch => `
    <span class="active-filter-chip">
      <span>${escapeHtml(ch.label)}</span>
      <button type="button" onclick="removeSingleFilter('${ch.key}')" aria-label="ลบตัวกรอง ${escapeHtml(ch.label)}">×</button>
    </span>
  `).join('') + (chips.length >= 2 ? `<button type="button" class="active-filter-clear-all" onclick="resetAllFilters()">ล้างทั้งหมด</button>` : '');
}
window.renderActiveFilterChips = renderActiveFilterChips;

function removeSingleFilter(key) {
  if (!AppState.activeFilters) return;
  if (key === 'search') {
    AppState.activeFilters.search = '';
    const inp = document.getElementById('search-case');
    if (inp) inp.value = '';
  } else if (key === 'category') {
    AppState.activeFilters.category = 'All';
    AppState.activeFilters.mainGroup = 'All';
    AppState.activeFilters.disease = 'All';
    const el = document.getElementById('filter-category');
    if (el) el.value = 'All';
  } else if (key === 'mainGroup') {
    AppState.activeFilters.mainGroup = 'All';
    AppState.activeFilters.disease = 'All';
  } else {
    AppState.activeFilters[key] = key === 'search' ? '' : 'All';
    const idMap = { disease: 'filter-disease', source: 'filter-source', progress: 'filter-progress', preset: 'filter-preset' };
    const el = idMap[key] ? document.getElementById(idMap[key]) : null;
    if (el) el.value = 'All';
  }
  saveFilterState();
  renderFilterSelectOptions();
  applyFilters();
  renderCaseList();
}
window.removeSingleFilter = removeSingleFilter;

function applyFilters() {
  let list = Array.isArray(AppState.cases) ? [...AppState.cases] : [];
  const { category, mainGroup, disease, source, progress, preset, search } = AppState.activeFilters;
  
  if (category && category !== 'All') {
    list = list.filter(c => c && c.category === category);
  }
  
  if (mainGroup && mainGroup !== 'All') {
    list = list.filter(c => c && c.mainGroup === mainGroup);
  }

  if (disease && disease !== 'All') {
    list = list.filter(c => {
      if (!c) return false;
      const tags = parseDiseaseTags(c.disease || c.subTopic);
      if (tags.length > 0) {
        return tags.includes(disease);
      }
      return c.disease === disease || c.subTopic === disease;
    });
  }

  if (source && source !== 'All') {
    const normSource = source.replace(/^ข้อสอบจริง\s*ปี\s*/, 'ข้อสอบจริง ปี ').replace(/^ข้อสอบจริงปี\s*/, 'ข้อสอบจริง ปี ');
    list = list.filter(c => {
      if (!c || !c.source) return false;
      const cNorm = c.source.replace(/^ข้อสอบจริง\s*ปี\s*/, 'ข้อสอบจริง ปี ').replace(/^ข้อสอบจริงปี\s*/, 'ข้อสอบจริง ปี ');
      return cNorm === normSource;
    });
  }

  if (progress && progress !== 'All') {
    list = list.filter(c => {
      if (!c) return false;
      const st = getCasePracticeStatus(c.caseId);
      if (progress === 'passed') return st.status === 'passed';
      if (progress === 'not_passed') return st.status === 'in_progress';
      if (progress === 'not_started') return st.status === 'not_started';
      return true;
    });
  }

  if (preset && preset !== 'All' && typeof getCaseIdsForPreset === 'function') {
    const orderedIds = getCaseIdsForPreset(preset);
    if (Array.isArray(orderedIds)) {
      const idOrderMap = new Map();
      orderedIds.forEach((id, idx) => idOrderMap.set(id, idx));
      list = list.filter(c => c && idOrderMap.has(c.caseId));
      list.sort((a, b) => idOrderMap.get(a.caseId) - idOrderMap.get(b.caseId));
    }
  }
  
  if (search) {
    const q = search.toLowerCase();
    list = list.filter(c => 
      c && (
        (c.title && c.title.toLowerCase().includes(q)) ||
        (c.caseId && c.caseId.toLowerCase().includes(q)) ||
        (c.disease && c.disease.toLowerCase().includes(q)) ||
        (c.subTopic && c.subTopic.toLowerCase().includes(q)) ||
        (c.mainGroup && c.mainGroup.toLowerCase().includes(q)) ||
        (c.source && c.source.toLowerCase().includes(q)) ||
        (c.author && c.author.toLowerCase().includes(q)) ||
        (c.tags && c.tags.toLowerCase().includes(q))
      )
    );
  }
  
  AppState.filteredCases = list;
  updateActiveFilterCountBadge();
  renderActiveFilterChips();
  const libSub = document.getElementById('library-subtitle');
  if (libSub && Array.isArray(AppState.cases) && AppState.cases.length > 0) {
    libSub.textContent = `แสดง ${list.length} จาก ${AppState.cases.length} เคส · ค้นหา ติ๊ก Checklist และอ่านเฉลย`;
  }
  try {
    const navList = list.map(c => c && c.caseId).filter(Boolean);
    sessionStorage.setItem('ple_case_nav_list', JSON.stringify(navList));
  } catch (e) {}
}

function renderFilterSelectOptions() {
  const selectCat = document.getElementById('filter-category');
  const selectGroup = document.getElementById('filter-course-group');
  const selectDisease = document.getElementById('filter-disease');
  if (!selectGroup) return;

  const currentCategory = AppState.activeFilters.category || 'All';
  const currentMainGroup = AppState.activeFilters.mainGroup || 'All';

  if (selectCat && currentCategory) {
    selectCat.value = currentCategory;
  }

  // 1. Filter Cases for Main Group options based on Category
  let availableCasesForGroup = AppState.cases;
  if (currentCategory && currentCategory !== 'All') {
    availableCasesForGroup = availableCasesForGroup.filter(c => c && c.category === currentCategory);
  }

  // Extract unique Main Groups
  const groups = new Set();
  availableCasesForGroup.forEach(c => {
    if (c && c.mainGroup) groups.add(c.mainGroup);
  });

  // Preserve current group selection if valid, else reset to All
  const preservedGroup = groups.has(currentMainGroup) ? currentMainGroup : 'All';
  AppState.activeFilters.mainGroup = preservedGroup;

  selectGroup.innerHTML = '<option value="All">ทุกกลุ่มทักษะ</option>';
  groups.forEach(g => {
    const opt = document.createElement('option');
    opt.value = g;
    opt.textContent = g;
    if (g === preservedGroup) opt.selected = true;
    selectGroup.appendChild(opt);
  });

  // 2. Filter Cases for Disease/Topic options based on Category & Main Group
  if (selectDisease) {
    let availableCasesForDisease = availableCasesForGroup;
    if (preservedGroup && preservedGroup !== 'All') {
      availableCasesForDisease = availableCasesForDisease.filter(c => c && c.mainGroup === preservedGroup);
    }

    const diseases = new Set();
    availableCasesForDisease.forEach(c => {
      if (!c) return;
      const tags = parseDiseaseTags(c.disease || c.subTopic);
      tags.forEach(t => diseases.add(t));
    });

    const currentDisease = AppState.activeFilters.disease;
    const preservedDisease = diseases.has(currentDisease) ? currentDisease : 'All';
    AppState.activeFilters.disease = preservedDisease;

    const sortedDiseases = Array.from(diseases).sort((a, b) => a.localeCompare(b, 'th'));

    selectDisease.innerHTML = '<option value="All">ทุกโรค / หัวข้อ</option>';
    sortedDiseases.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = d;
      if (d === preservedDisease) opt.selected = true;
      selectDisease.appendChild(opt);
    });
  }

  // 3. Populate Source Options
  const selectSource = document.getElementById('filter-source');
  if (selectSource) {
    const sources = new Set();
    AppState.cases.forEach(c => {
      if (c && c.source) {
        c.source = c.source.replace(/^ข้อสอบจริง\s*ปี\s*/, 'ข้อสอบจริง ปี ').replace(/^ข้อสอบจริงปี\s*/, 'ข้อสอบจริง ปี ');
        sources.add(c.source);
      }
    });

    const currentSource = AppState.activeFilters.source;
    const normalizedCurrent = currentSource ? currentSource.replace(/^ข้อสอบจริง\s*ปี\s*/, 'ข้อสอบจริง ปี ').replace(/^ข้อสอบจริงปี\s*/, 'ข้อสอบจริง ปี ') : 'All';
    const preservedSource = sources.has(normalizedCurrent) ? normalizedCurrent : 'All';
    AppState.activeFilters.source = preservedSource;

    selectSource.innerHTML = '<option value="All">ทุกแหล่งที่มา</option>';
    Array.from(sources).sort((a, b) => a.localeCompare(b, 'th')).forEach(s => {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      if (s === preservedSource) opt.selected = true;
      selectSource.appendChild(opt);
    });
  }
}

// ──────────────────────────────────────────────────────────────
// 5. Library Rendering
// ──────────────────────────────────────────────────────────────
function renderCaseList() {
  const container = document.getElementById('case-list-container');
  if (!container) return;
  
  container.innerHTML = '';
  
  if (AppState.filteredCases.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🔍</div>
        <h3>ไม่พบเคสสอบที่ตรงตามตัวเลือกของคุณ</h3>
        <p>ลองเปลี่ยนคำค้นหาหรือตัวกรองหมวดหมู่</p>
        <button class="btn btn-primary" onclick="resetAllFilters()" style="margin-top: 0.85rem; font-size: 0.88rem; padding: 0.5rem 1.25rem;">
          🔄 ล้างตัวกรองและแสดงเคสทั้งหมด
        </button>
      </div>
    `;
    return;
  }
  
  AppState.filteredCases.forEach(c => {
    const isProtected = Boolean(c.isProtected || c.hasPassword);
    const isFeaturedPresetCase = typeof isCaseInFeaturedPreset === 'function' && isCaseInFeaturedPreset(c.caseId);
    const starIconSvg = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
    const tagIconSvg = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>';
    const lockIconSvg = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
    const clockIconSvg = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
    const featuredBadge = isFeaturedPresetCase ? `<span class="case-card-tag preset-featured-badge">${starIconSvg}<span>แนะนำ</span></span>` : '';
    const sourceBadge = c.source ? `<span class="case-card-tag" style="background: rgba(14, 116, 144, 0.08); color: var(--primary); font-weight: 500; border: 1px solid rgba(14, 116, 144, 0.18);">${tagIconSvg}<span>${escapeHtml(c.source)}</span></span>` : '';
    const lockBadge = isProtected ? `<span class="case-card-tag" style="background: rgba(220, 38, 38, 0.08); color: #dc2626; font-weight: 600; border: 1px solid rgba(220, 38, 38, 0.2);">${lockIconSvg}<span>ข้อสอบลับ</span></span>` : '';
    const durMin = Math.round(parseCaseDurationSec(c) / 60);
    const durationBadge = `<span class="case-card-tag" style="background: rgba(22, 163, 74, 0.08); color: #15803d; border: 1px solid rgba(22, 163, 74, 0.2); font-weight: 500;">${clockIconSvg}<span>${durMin} นาที</span></span>`;
    const pStatus = typeof getCasePracticeStatus === 'function' ? getCasePracticeStatus(c.caseId) : { status: 'not_started' };
    let progressBadge = '';
    if (pStatus.status === 'passed') {
      progressBadge = `<span class="case-card-tag case-progress-badge is-passed">✓ ผ่านเกณฑ์ ${pStatus.pct}%</span>`;
    } else if (pStatus.status === 'in_progress') {
      const label = (pStatus.pct !== null && pStatus.pct !== undefined) ? `กำลังฝึก ${pStatus.pct}%` : `ทำค้างไว้ ${pStatus.checkedCount} ข้อ`;
      progressBadge = `<span class="case-card-tag case-progress-badge is-progress">◔ ${label}</span>`;
    }
    const displayTitle = isProtected ? `${c.caseId} (ล็อก)` : c.title;

    const card = document.createElement('div');
    const catKey = (c.category || 'clinic').toLowerCase();
    card.className = `case-card case-cat-${catKey}`;
    card.dataset.category = catKey;
    card.setAttribute('tabindex', '0');
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `เปิดเคส ${c.caseId}: ${displayTitle}`);
    
    const openCase = () => {
      try {
        sessionStorage.setItem('ple_case_library_scroll', window.scrollY.toString());
        if (Array.isArray(AppState.filteredCases) && AppState.filteredCases.length > 0) {
          const navList = AppState.filteredCases.map(item => item && item.caseId).filter(Boolean);
          sessionStorage.setItem('ple_case_nav_list', JSON.stringify(navList));
        }
      } catch (e) {}
      window.location.href = `case-viewer.html?id=${encodeURIComponent(c.caseId)}`;
    };
    card.addEventListener('click', openCase);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openCase();
      }
    });

    let topicBadges = '';
    if (isProtected) {
      topicBadges = `<span class="case-card-tag">${lockIconSvg}<span>ล็อกด้วยรหัสผ่าน</span></span>`;
    } else {
      const mainGroupTag = c.mainGroup ? `<span class="case-card-tag">${escapeHtml(c.mainGroup)}</span>` : '';
      const tags = parseDiseaseTags(c.disease || c.subTopic);
      const diseaseBadges = tags.map(t => `<span class="case-card-tag" style="background: rgba(14, 116, 144, 0.06); color: #0e7490; border: 1px solid rgba(14, 116, 144, 0.16);">${escapeHtml(t)}</span>`).join('');
      topicBadges = mainGroupTag + diseaseBadges;
      if (!topicBadges) {
        topicBadges = '<span class="case-card-tag">ทั่วไป</span>';
      }
    }

    card.innerHTML = `
      <div class="case-card-header">
        <span class="badge badge-${c.category.toLowerCase()}">${c.category}</span>
        ${progressBadge}
        <span class="case-card-id">${c.caseId}</span>
      </div>
      <h3 class="case-card-title">${escapeHtml(displayTitle)}</h3>
      <div style="margin-bottom: 0.5rem; display: flex; flex-wrap: wrap; gap: 0.35rem;">
        ${featuredBadge}
        ${lockBadge}
        ${topicBadges}
        ${sourceBadge}
        ${durationBadge}
      </div>
      <div class="case-card-meta">
        <span>ผู้เขียน: ${escapeHtml(isProtected ? "🔒 สงวนสิทธิ์" : (c.author || 'ไม่ระบุ'))}</span>
      </div>
    `;
    
    container.appendChild(card);
  });

  // Restore scroll position if returning from case viewer
  try {
    const savedScroll = sessionStorage.getItem('ple_case_library_scroll');
    if (savedScroll) {
      const targetScroll = parseInt(savedScroll, 10);
      if (!isNaN(targetScroll) && targetScroll > 0) {
        setTimeout(() => {
          window.scrollTo({ top: targetScroll, behavior: 'instant' });
        }, 60);
      }
    }
  } catch (e) {}
}

// ──────────────────────────────────────────────────────────────
// 6. Interactive Checklist Management
// ──────────────────────────────────────────────────────────────
function loadChecklistProgress() {
  const saved = localStorage.getItem('ospe_checklist_progress');
  if (saved) {
    try {
      AppState.checklistProgress = JSON.parse(saved);
    } catch (e) {
      AppState.checklistProgress = {};
    }
  }
}

function saveChecklistProgress() {
  try {
    if (typeof safeSetLocalStorage === 'function') {
      safeSetLocalStorage('ospe_checklist_progress', JSON.stringify(AppState.checklistProgress));
    } else {
      localStorage.setItem('ospe_checklist_progress', JSON.stringify(AppState.checklistProgress));
    }
  } catch (e) {
    console.warn('[Checklist] Failed to save progress to storage:', e);
  }
}

function handleChecklistItemClick(caseId, itemId, itemScore, aiTriggered = false) {
  if (!AppState.checklistProgress[caseId]) {
    AppState.checklistProgress[caseId] = [];
  }
  
  const currentChecked = AppState.checklistProgress[caseId];
  const index = currentChecked.indexOf(itemId);
  const isChecking = (index === -1);
  
  const clickedEl = document.querySelector(`.checklist-item[data-id="${itemId}"]`);
  const isSubset = clickedEl && clickedEl.classList.contains('is-subset');
  const allItems = Array.from(document.querySelectorAll('.checklist-item'));
  const clickedIdx = allItems.indexOf(clickedEl);

  if (isSubset) {
    // Find parent element (the closest preceding non-subset)
    let parentEl = null;
    let siblingSubsets = [];
    for (let i = clickedIdx - 1; i >= 0; i--) {
      if (!allItems[i].classList.contains('is-subset')) {
        parentEl = allItems[i];
        break;
      }
    }
    if (parentEl) {
      const parentIdx = allItems.indexOf(parentEl);
      for (let i = parentIdx + 1; i < allItems.length; i++) {
        if (allItems[i].classList.contains('is-subset')) {
          siblingSubsets.push(allItems[i]);
        } else {
          break;
        }
      }
    }

    const parentScore = parentEl ? (parseFloat(parentEl.getAttribute('data-score')) || 1.0) : 1.0;
    const groupType = getSubsetGroupType(parentEl, siblingSubsets);

    if (groupType === 'rubric') {
      // Rubric mode: single-select radio button
      if (isChecking) {
        siblingSubsets.forEach(sib => {
          const sId = sib.getAttribute('data-id');
          const sIdx = currentChecked.indexOf(sId);
          if (sIdx > -1) currentChecked.splice(sIdx, 1);
        });
        currentChecked.push(itemId);

        if (parentEl) {
          const pId = parentEl.getAttribute('data-id');
          const pIdx = currentChecked.indexOf(pId);
          if (itemScore >= parentScore) {
            if (pIdx === -1) currentChecked.push(pId);
          } else {
            if (pIdx > -1) currentChecked.splice(pIdx, 1);
          }
        }
      } else {
        currentChecked.splice(index, 1);
        if (parentEl) {
          const pId = parentEl.getAttribute('data-id');
          const pIdx = currentChecked.indexOf(pId);
          if (pIdx > -1) currentChecked.splice(pIdx, 1);
        }
      }
    } else {
      // Additive mode: multi-select checkboxes
      if (isChecking) {
        if (itemScore === 0) {
          // Zero point failure option: uncheck all positive sibling subsets and parent
          siblingSubsets.forEach(sib => {
            const sId = sib.getAttribute('data-id');
            const sIdx = currentChecked.indexOf(sId);
            if (sIdx > -1) currentChecked.splice(sIdx, 1);
          });
          currentChecked.push(itemId);
          if (parentEl) {
            const pId = parentEl.getAttribute('data-id');
            const pIdx = currentChecked.indexOf(pId);
            if (pIdx > -1) currentChecked.splice(pIdx, 1);
          }
        } else {
          // Positive item: uncheck any 0-point sibling
          siblingSubsets.forEach(sib => {
            const sibSc = parseFloat(sib.getAttribute('data-score')) || 0;
            if (sibSc === 0) {
              const sId = sib.getAttribute('data-id');
              const sIdx = currentChecked.indexOf(sId);
              if (sIdx > -1) currentChecked.splice(sIdx, 1);
            }
          });
          currentChecked.push(itemId);

          // Calculate earned sum of subsets
          const earned = siblingSubsets
            .filter(sib => currentChecked.includes(sib.getAttribute('data-id')))
            .reduce((sum, sib) => sum + (parseFloat(sib.getAttribute('data-score')) || 0), 0);

          if (parentEl) {
            const pId = parentEl.getAttribute('data-id');
            const pIdx = currentChecked.indexOf(pId);
            if (earned >= parentScore) {
              if (pIdx === -1) currentChecked.push(pId);
            } else {
              if (pIdx > -1) currentChecked.splice(pIdx, 1);
            }
          }
        }
      } else {
        // Unchecking
        currentChecked.splice(index, 1);
        const earned = siblingSubsets
          .filter(sib => currentChecked.includes(sib.getAttribute('data-id')))
          .reduce((sum, sib) => sum + (parseFloat(sib.getAttribute('data-score')) || 0), 0);

        if (parentEl) {
          const pId = parentEl.getAttribute('data-id');
          const pIdx = currentChecked.indexOf(pId);
          if (earned >= parentScore) {
            if (pIdx === -1) currentChecked.push(pId);
          } else {
            if (pIdx > -1) currentChecked.splice(pIdx, 1);
          }
        }
      }
    }
  } else {
    // Clicking a Parent item:
    if (isChecking) {
      currentChecked.push(itemId);
      let nextEl = clickedEl.nextElementSibling;
      let subsets = [];
      while (nextEl && nextEl.classList.contains('is-subset')) {
        subsets.push(nextEl);
        nextEl = nextEl.nextElementSibling;
      }
      const parentScore = parseFloat(clickedEl.getAttribute('data-score')) || 1.0;
      const groupType = getSubsetGroupType(clickedEl, subsets);

      if (groupType === 'rubric') {
        // Select highest scoring subset option
        let bestSubset = subsets[0];
        let bestScore = -1;
        subsets.forEach(s => {
          const sc = parseFloat(s.getAttribute('data-score')) || 0;
          if (sc > bestScore) {
            bestScore = sc;
            bestSubset = s;
          }
          const sId = s.getAttribute('data-id');
          const sIdx = currentChecked.indexOf(sId);
          if (sIdx > -1) currentChecked.splice(sIdx, 1);
        });
        if (bestSubset) currentChecked.push(bestSubset.getAttribute('data-id'));
      } else {
        // Additive: select positive sub-items up to parent score (or all positive sub-items)
        subsets.forEach(s => {
          const sc = parseFloat(s.getAttribute('data-score')) || 0;
          const sId = s.getAttribute('data-id');
          if (sc > 0) {
            if (!currentChecked.includes(sId)) currentChecked.push(sId);
          } else {
            const sIdx = currentChecked.indexOf(sId);
            if (sIdx > -1) currentChecked.splice(sIdx, 1);
          }
        });
      }
    } else {
      currentChecked.splice(index, 1);
      let nextEl = clickedEl.nextElementSibling;
      while (nextEl && nextEl.classList.contains('is-subset')) {
        const subId = nextEl.getAttribute('data-id');
        const subIdx = currentChecked.indexOf(subId);
        if (subIdx > -1) currentChecked.splice(subIdx, 1);
        nextEl = nextEl.nextElementSibling;
      }
    }
  }
  
  saveChecklistProgress();
  updateChecklistUI(caseId);

  // If triggered by AI, mark visually with .ai-checked
  if (aiTriggered && clickedEl) {
    clickedEl.classList.add('ai-checked');
  }
}

// Global Bridge for Case Viewer AI Auto-Checklist
window.aiAutoToggleCaseViewerItem = function(caseId, itemId) {
  if (!AppState.checklistProgress[caseId]) {
    AppState.checklistProgress[caseId] = [];
  }
  const currentChecked = AppState.checklistProgress[caseId];
  if (currentChecked.includes(itemId)) return; // Already checked

  const clickedEl = document.querySelector(`.checklist-item[data-id="${itemId}"]`);
  const itemScore = clickedEl ? parseFloat(clickedEl.getAttribute('data-score') || '1.0') : 1.0;
  handleChecklistItemClick(caseId, itemId, itemScore, true);
};

function updateChecklistUI(caseId) {
  const checkedItems = AppState.checklistProgress[caseId] || [];
  const items = document.querySelectorAll('.checklist-item');
  
  // 1. Group checklist items by parent-subset hierarchy
  const groups = [];
  let currentGroup = null;
  
  items.forEach(el => {
    const itemId = el.getAttribute('data-id');
    const rawScore = parseFloat(el.getAttribute('data-score'));
    const score = isNaN(rawScore) ? 1.0 : rawScore;
    const isSubset = el.classList.contains('is-subset');
    
    if (!isSubset) {
      if (currentGroup) {
        groups.push(currentGroup);
      }
      currentGroup = {
        parentId: itemId,
        parentScore: score,
        subsets: []
      };
    } else {
      if (currentGroup) {
        currentGroup.subsets.push({
          id: itemId,
          score: score
        });
      } else {
        groups.push({
          parentId: itemId,
          parentScore: score,
          subsets: []
        });
      }
    }
  });
  if (currentGroup) {
    groups.push(currentGroup);
  }
  
  // 2. Perform master sync checking logic
  const finalChecked = new Set(checkedItems);
  
  // 3. Update DOM classes for checkboxes
  items.forEach(el => {
    const itemId = el.getAttribute('data-id');
    const isChecked = finalChecked.has(itemId);
    if (isChecked) {
      el.classList.add('checked');
      el.setAttribute('aria-checked', 'true');
    } else {
      el.classList.remove('checked');
      el.setAttribute('aria-checked', 'false');
    }
  });
  
  // 4. Calculate total score and current score with rubric / additive logic
  let currentScore = 0;
  let totalScore = 0;
  
  groups.forEach(g => {
    totalScore += g.parentScore;
    
    if (g.subsets.length === 0) {
      if (finalChecked.has(g.parentId)) {
        currentScore += g.parentScore;
      }
    } else {
      const parentEl = document.querySelector(`.checklist-item[data-id="${g.parentId}"]`);
      const subEls = g.subsets.map(s => document.querySelector(`.checklist-item[data-id="${s.id}"]`)).filter(Boolean);
      const isRubric = getSubsetGroupType(parentEl || { score: g.parentScore }, subEls.length > 0 ? subEls : g.subsets) === 'rubric';

      if (isRubric) {
        const checkedSubsets = g.subsets.filter(s => finalChecked.has(s.id));
        if (checkedSubsets.length > 0) {
          const maxEarned = Math.max(...checkedSubsets.map(s => s.score));
          currentScore += Math.min(maxEarned, g.parentScore);
        } else if (finalChecked.has(g.parentId)) {
          currentScore += g.parentScore;
        }
      } else {
        if (finalChecked.has(g.parentId)) {
          currentScore += g.parentScore;
        } else {
          const checkedSubsets = g.subsets.filter(s => finalChecked.has(s.id));
          const subsetsScore = checkedSubsets.reduce((sum, s) => sum + s.score, 0);
          currentScore += Math.min(subsetsScore, g.parentScore);
        }
      }
    }
  });
  
  // 5. Update score displays in UI
  const scoreDisplay = document.getElementById('score-display');
  const pctDisplay = document.getElementById('percentage-display');
  const fillBar = document.getElementById('progress-bar-fill');
  
  // Format score without floating point precision drift
  const formatScore = safeFormatScore;
  
  if (scoreDisplay) scoreDisplay.textContent = `${formatScore(currentScore)} / ${formatScore(totalScore)}`;
  
  if (totalScore > 0) {
    const pct = Math.round((currentScore / totalScore) * 100);
    if (pctDisplay) pctDisplay.textContent = `${pct}%`;
    if (fillBar) {
      fillBar.style.width = `${pct}%`;
      if (pct >= 80) {
        fillBar.classList.add('pass');
      } else {
        fillBar.classList.remove('pass');
      }
    }
  }
  if (typeof saveCaseScoreSummary === 'function') {
    saveCaseScoreSummary(caseId, currentScore, totalScore, checkedItems.length);
  }
}

// ──────────────────────────────────────────────────────────────
// 7. Route / Page Handling
// ──────────────────────────────────────────────────────────────
function detectCurrentPage() {
  const pathname = window.location.pathname;
  
  // หน้ารายการคลังเคส
  if (document.getElementById('case-list-container')) {
    // กู้คืนตัวกรองที่เคยเลือกไว้จาก SessionStorage
    restoreFilterState();

    // ดักจับตัวเลือกการกรอง
    const searchInput = document.getElementById('search-case');
    const selectCat = document.getElementById('filter-category');
    const selectGroup = document.getElementById('filter-course-group');
    const selectDisease = document.getElementById('filter-disease');
    const selectSource = document.getElementById('filter-source');

    if (searchInput) {
      if (AppState.activeFilters.search) {
        searchInput.value = AppState.activeFilters.search;
      }
      searchInput.addEventListener('input', (e) => {
        AppState.activeFilters.search = e.target.value;
        saveFilterState();
        applyFilters();
        renderCaseList();
      });
    }

    if (selectCat) {
      if (AppState.activeFilters.category) {
        selectCat.value = AppState.activeFilters.category;
      }
      selectCat.addEventListener('change', (e) => {
        AppState.activeFilters.category = e.target.value;
        AppState.activeFilters.mainGroup = 'All';
        AppState.activeFilters.disease = 'All';
        saveFilterState();
        renderFilterSelectOptions();
        applyFilters();
        renderCaseList();
      });
    }

    if (selectGroup) {
      selectGroup.addEventListener('change', (e) => {
        AppState.activeFilters.mainGroup = e.target.value;
        AppState.activeFilters.disease = 'All';
        saveFilterState();
        renderFilterSelectOptions();
        applyFilters();
        renderCaseList();
      });
    }

    if (selectDisease) {
      selectDisease.addEventListener('change', (e) => {
        AppState.activeFilters.disease = e.target.value;
        saveFilterState();
        applyFilters();
        renderCaseList();
      });
    }

    if (selectSource) {
      if (AppState.activeFilters.source) {
        selectSource.value = AppState.activeFilters.source;
      }
      selectSource.addEventListener('change', (e) => {
        AppState.activeFilters.source = e.target.value;
        saveFilterState();
        applyFilters();
        renderCaseList();
      });
    }

    const selectProgress = document.getElementById('filter-progress');
    if (selectProgress) {
      if (AppState.activeFilters.progress) {
        selectProgress.value = AppState.activeFilters.progress;
      }
      selectProgress.addEventListener('change', (e) => {
        AppState.activeFilters.progress = e.target.value;
        saveFilterState();
        applyFilters();
        renderCaseList();
      });
    }

    const selectPreset = document.getElementById('filter-preset');
    if (selectPreset) {
      if (typeof initRecommendedPresetsSystem === 'function') {
        initRecommendedPresetsSystem();
      }
      selectPreset.addEventListener('change', (e) => {
        AppState.activeFilters.preset = e.target.value;
        saveFilterState();
        applyFilters();
        renderCaseList();
      });
    }

    // ตั้งค่าสถานะตัวกรองบนมือถือ (Mobile Collapsible Filter Drawer)
    updateActiveFilterCountBadge();
    const btnMobileToggle = document.getElementById('btn-mobile-filter-toggle');
    if (btnMobileToggle) {
      btnMobileToggle.onclick = function(e) {
        if (e) {
          e.preventDefault();
          e.stopPropagation();
        }
        toggleMobileFilterDrawer();
      };
    }

    const btnApplyMobile = document.getElementById('btn-apply-filter-mobile');
    if (btnApplyMobile) {
      btnApplyMobile.onclick = function(e) {
        if (e) {
          e.preventDefault();
          e.stopPropagation();
        }
        applyAndCollapseMobileFilters();
      };
    }
  }
}

// ──────────────────────────────────────────────────────────────
// 8. Utility Helpers
// ──────────────────────────────────────────────────────────────
function getUrlParam(name) {
  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get(name);
}

function escapeHtml(text) {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ──────────────────────────────────────────────────────────────
// Interactive Lightbox System (Zoomable & Pannable / Draggable)
// ──────────────────────────────────────────────────────────────
let lightboxScale = 1;
let lightboxTranslateX = 0;
let lightboxTranslateY = 0;
let isLightboxDragging = false;
let lightboxStartX = 0;
let lightboxStartY = 0;

document.addEventListener('DOMContentLoaded', () => {
  // Create overlay
  const overlay = document.createElement('div');
  overlay.id = 'image-lightbox';
  overlay.className = 'lightbox-overlay';
  overlay.innerHTML = `
    <div class="lightbox-toolbar">
      <div class="lightbox-hint">💡 หมุนเมาส์เพื่อย่อ-ขยาย | คลิกแล้วลากเพื่อย้ายรูปภาพ</div>
      <div class="lightbox-actions">
        <button type="button" class="lightbox-btn" onclick="zoomLightbox(0.25)" title="ขยายรูป (Zoom In)">🔍+</button>
        <button type="button" class="lightbox-btn" onclick="zoomLightbox(-0.25)" title="ย่อรูป (Zoom Out)">🔍-</button>
        <button type="button" class="lightbox-btn" onclick="resetLightboxTransform()" title="ขนาดปกติ (Reset)">↺</button>
        <button type="button" class="lightbox-btn lightbox-btn-close" onclick="closeLightbox()" title="ปิด (Close)">✕</button>
      </div>
    </div>
    <div class="lightbox-img-wrapper" id="lightbox-wrapper">
      <img class="lightbox-content" id="lightbox-img" src="" alt="Enlarged Image" draggable="false">
    </div>
  `;
  document.body.appendChild(overlay);

  const wrapper = document.getElementById('lightbox-wrapper');
  const img = document.getElementById('lightbox-img');

  // Close when clicking background outside toolbar and image
  overlay.addEventListener('click', function(e) {
    if (e.target === overlay || e.target === wrapper) {
      closeLightbox();
    }
  });

  // Mouse wheel zoom
  overlay.addEventListener('wheel', function(e) {
    if (!overlay.classList.contains('active')) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    zoomLightbox(delta);
  }, { passive: false });

  // Mouse Dragging
  wrapper.addEventListener('mousedown', function(e) {
    if (e.target !== img) return;
    e.preventDefault();
    isLightboxDragging = true;
    lightboxStartX = e.clientX - lightboxTranslateX;
    lightboxStartY = e.clientY - lightboxTranslateY;
    wrapper.style.cursor = 'grabbing';
  });

  window.addEventListener('mousemove', function(e) {
    if (!isLightboxDragging) return;
    lightboxTranslateX = e.clientX - lightboxStartX;
    lightboxTranslateY = e.clientY - lightboxStartY;
    updateLightboxTransform();
  });

  window.addEventListener('mouseup', function() {
    if (isLightboxDragging) {
      isLightboxDragging = false;
      if (wrapper) wrapper.style.cursor = 'grab';
    }
  });

  // Mobile Touch Drag
  wrapper.addEventListener('touchstart', function(e) {
    if (e.touches.length === 1 && e.target === img) {
      isLightboxDragging = true;
      lightboxStartX = e.touches[0].clientX - lightboxTranslateX;
      lightboxStartY = e.touches[0].clientY - lightboxTranslateY;
    }
  }, { passive: true });

  window.addEventListener('touchmove', function(e) {
    if (!isLightboxDragging || e.touches.length !== 1) return;
    lightboxTranslateX = e.touches[0].clientX - lightboxStartX;
    lightboxTranslateY = e.touches[0].clientY - lightboxStartY;
    updateLightboxTransform();
  }, { passive: true });

  window.addEventListener('touchend', function() {
    isLightboxDragging = false;
  });

  // Attach delegated click listener for content images
  document.body.addEventListener('click', function(e) {
    if (e.target.tagName === 'IMG' && !e.target.closest('#image-lightbox') && !e.target.closest('#station-doc-viewer-drawer')) {
      const contentArea = e.target.closest('#case-scenario-content, #case-patient-content, #case-equipment-content, #exam-scenario-content, #exam-patient-content, #exam-equipment-content, .case-content-area');
      if (contentArea) {
        if (window.StationDocViewer && typeof window.StationDocViewer.openByImageSrc === 'function') {
          if (window.StationDocViewer.openByImageSrc(e.target.src)) {
            return;
          }
        }
        openLightbox(e.target.src);
      }
    }
  });

  // Attach delegated click listener for station document & Google Drive PDF links
  document.body.addEventListener('click', function(e) {
    const anchor = e.target.closest('a');
    if (!anchor) return;

    // If explicitly marked as external link or open in new tab button, allow default browser navigation
    if (anchor.classList.contains('doc-ext-link') || anchor.classList.contains('station-doc-card-btn-secondary') || anchor.closest('.doc-drawer-ext-btn')) {
      return;
    }

    const contentArea = anchor.closest('#case-scenario-content, #case-patient-content, #case-equipment-content, #exam-scenario-content, #exam-patient-content, #exam-equipment-content, .case-content-area');
    if (!contentArea) return;

    const href = (anchor.getAttribute('href') || '').trim();
    if (!href) return;

    const driveId = (typeof extractGoogleDriveFileId === 'function') ? extractGoogleDriveFileId(href) : null;
    const isDriveLink = /(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=|(?:document|spreadsheets|presentation)\/d\/)/i.test(href);
    const isPdf = /\.pdf(?:\?|$)/i.test(href);

    if (driveId || isDriveLink || isPdf) {
      e.preventDefault();
      e.stopPropagation();
      if (window.StationDocViewer && typeof window.StationDocViewer.openByUrl === 'function') {
        window.StationDocViewer.openByUrl(href);
      }
    }
  });

  // Report System Event Listeners: Close dropdown or modal when clicking outside
  document.addEventListener('click', function(e) {
    const dropdown = document.getElementById('report-case-dropdown');
    const searchInput = document.getElementById('report-case-search');
    if (dropdown && dropdown.classList.contains('show') && !dropdown.contains(e.target) && e.target !== searchInput) {
      dropdown.classList.remove('show');
    }
    
    const overlay = document.getElementById('report-modal-overlay');
    if (overlay && overlay.classList.contains('show') && e.target === overlay) {
      closeReportModal();
    }
  });
});

function openLightbox(src) {
  const overlay = document.getElementById('image-lightbox');
  if (!overlay) return;
  const img = document.getElementById('lightbox-img');
  img.src = src;
  resetLightboxTransform();
  overlay.classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeLightbox() {
  const overlay = document.getElementById('image-lightbox');
  if (!overlay) return;
  overlay.classList.remove('active');
  document.body.style.overflow = '';
  setTimeout(() => {
    if (!overlay.classList.contains('active')) {
      document.getElementById('lightbox-img').src = '';
      resetLightboxTransform();
    }
  }, 300);
}

function zoomLightbox(delta) {
  lightboxScale = Math.min(Math.max(0.4, lightboxScale + delta), 5);
  updateLightboxTransform();
}

function resetLightboxTransform() {
  lightboxScale = 1;
  lightboxTranslateX = 0;
  lightboxTranslateY = 0;
  updateLightboxTransform();
}

function updateLightboxTransform() {
  const img = document.getElementById('lightbox-img');
  if (img) {
    img.style.transform = `translate(${lightboxTranslateX}px, ${lightboxTranslateY}px) scale(${lightboxScale})`;
  }
}

// ──────────────────────────────────────────────────────────────
// 9. Service Worker Registration (Game-like Cache & Offline Mode)
// ──────────────────────────────────────────────────────────────
if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .then(reg => {
        console.log('[Service Worker] Registration successful with scope:', reg.scope);
      })
      .catch(err => {
        console.warn('[Service Worker] Registration failed:', err);
      });
  });
}

// ──────────────────────────────────────────────────────────────
// 10. Database Preloader (IndexedDB Cache & Progress Bar)
// ──────────────────────────────────────────────────────────────
const DB_NAME = 'RxCU_OSPE_DB';
const DB_VERSION = 1;
const STORE_NAME = 'case_details';
const DB_VERSION_STR = 'v_20261210_175029'; // อัปเดตเวอร์ชันนี้เพื่อบังคับโหลดใหม่เมื่อมีเคสเพิ่มเติมในสคริปต์ออฟไลน์

function openIndexedDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = (e) => resolve(e.target.result);
    request.onerror = (e) => reject(e.target.error);
  });
}

function getCasesFromDB(db) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get('all_cases');
    request.onsuccess = (e) => resolve(e.target.result);
    request.onerror = (e) => reject(e.target.error);
  });
}

function saveCasesToDB(db, casesObj) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.put(casesObj, 'all_cases');
    transaction.oncomplete = () => resolve();
    transaction.onerror = (e) => reject(e.target.error);
  });
}

async function saveCaseToIndexedDB(caseData) {
  if (!caseData || !caseData.caseId) return;
  try {
    const db = await openIndexedDB();
    const all = (await getCasesFromDB(db)) || {};
    const cid = (caseData.caseId || '').trim();
    all[cid] = caseData;
    await saveCasesToDB(db, all);
  } catch (e) {
    console.warn('[IndexedDB] saveCaseToIndexedDB failed:', e);
  }
}
window.saveCaseToIndexedDB = saveCaseToIndexedDB;

function injectSplashOverlay() {
  if (document.getElementById('db-loading-splash')) return;
  const overlay = document.createElement('div');
  overlay.id = 'db-loading-splash';
  overlay.className = 'db-splash-overlay';
  overlay.innerHTML = `
    <div class="db-splash-card">
      <div class="db-splash-logo" aria-hidden="true">
        <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3"/><path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4"/><circle cx="20" cy="10" r="2"/></svg>
      </div>
      <h2 class="db-splash-title">RxCU OSPE Hub</h2>
      <p class="db-splash-status" id="db-splash-status">กำลังจัดเตรียมคลังข้อสอบและรูปภาพ...</p>
      <div class="db-splash-progress-container">
        <div class="db-splash-progress-bar" id="db-splash-progress"></div>
      </div>
      <div class="db-splash-percentage" id="db-splash-pct">0%</div>
      <p class="db-splash-hint">กำลังบันทึกคลังข้อสอบลงเครื่องเพื่อให้ใช้งานได้ทันทีแม้ไม่มีอินเทอร์เน็ต<br>โหลดเฉพาะครั้งแรกหรือเมื่อมีอัปเดตเคสใหม่เท่านั้น</p>
    </div>
  `;
  document.body.appendChild(overlay);
  
  // Trigger layout to enable transition
  overlay.offsetHeight; 
  overlay.classList.add('active');
}

function updateSplashProgress(pct, received, total) {
  const pctEl = document.getElementById('db-splash-pct');
  const barEl = document.getElementById('db-splash-progress');
  const statusEl = document.getElementById('db-splash-status');
  
  if (barEl) barEl.style.width = `${pct}%`;
  if (pctEl) pctEl.textContent = `${pct}%`;
  
  if (statusEl) {
    const receivedMB = (received / (1024 * 1024)).toFixed(2);
    const totalText = total ? `${(total / (1024 * 1024)).toFixed(2)} MB` : 'คลังออฟไลน์';
    statusEl.textContent = `กำลังโหลดฐานข้อมูล: ${receivedMB} MB / ${totalText}`;
  }

  const bgBar = document.getElementById('db-bg-sync-bar');
  const bgFill = document.getElementById('db-bg-sync-fill');
  const bgText = document.getElementById('db-bg-sync-text');
  if (bgBar) {
    if (bgFill) bgFill.style.width = `${pct}%`;
    if (bgText) bgText.textContent = `กำลังเตรียมคลังข้อสอบออฟไลน์ในเบื้องหลัง ${pct}%`;
  }
}

function showBackgroundSyncBar() {
  if (document.getElementById('db-bg-sync-bar') || !document.body) return;
  const bar = document.createElement('div');
  bar.id = 'db-bg-sync-bar';
  bar.className = 'db-bg-sync-bar no-print';
  bar.innerHTML = `
    <div class="db-bg-sync-inner">
      <span class="db-bg-sync-dot"></span>
      <span id="db-bg-sync-text">กำลังซิงก์คลังข้อสอบออฟไลน์เบื้องหลัง...</span>
    </div>
    <div class="db-bg-sync-track"><div id="db-bg-sync-fill" class="db-bg-sync-fill"></div></div>
  `;
  document.body.appendChild(bar);
}

function hideBackgroundSyncBar() {
  const bar = document.getElementById('db-bg-sync-bar');
  if (bar && bar.parentNode) {
    bar.classList.add('is-done');
    setTimeout(() => { if (bar.parentNode) bar.parentNode.removeChild(bar); }, 350);
  }
}

function hideSplashOverlay() {
  const overlay = document.getElementById('db-loading-splash');
  if (!overlay) return;
  overlay.classList.remove('active');
  // Wait for transition before removing
  setTimeout(() => {
    if (overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
  }, 400);
}

let _offlineDetailsResolve = null;
window._offlineDetailsReadyPromise = new Promise((resolve) => { _offlineDetailsResolve = resolve; });

async function loadOfflineDetailsWithProgress() {
  const resolveReady = () => {
    if (typeof _offlineDetailsResolve === 'function') {
      _offlineDetailsResolve(window.OFFLINE_CASE_DETAILS || {});
      _offlineDetailsResolve = null;
    }
  };
  // 0. หากมี OFFLINE_CASE_DETAILS ใน Memory จากไฟล์ script อยู่แล้ว และมีเคสสมบูรณ์ -> ใช้ทันที 0ms ไม่ต้องดาวน์โหลดซ้ำ!
  const inMemDetails = (typeof OFFLINE_CASE_DETAILS !== 'undefined' && OFFLINE_CASE_DETAILS) || window.OFFLINE_CASE_DETAILS;
  const expectedTotal = (typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases) ? OFFLINE_DATA.cases.length : 100;
  const minThreshold = Math.min(50, Math.round(expectedTotal * 0.5));

  if (inMemDetails && Object.keys(inMemDetails).length >= minThreshold) {
    window.OFFLINE_CASE_DETAILS = inMemDetails;
    console.log(`[Database Preloader] OFFLINE_CASE_DETAILS is ready in memory (${Object.keys(inMemDetails).length} cases). 0ms instant load!`);
    mergeOfflineDetails();
    hideSplashOverlay();
    hideBackgroundSyncBar();
    resolveReady();
    try {
      const targetVersion = (typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.version) ? OFFLINE_DATA.version : DB_VERSION_STR;
      localStorage.setItem('ospe_db_version', targetVersion);
      openIndexedDB().then(db => saveCasesToDB(db, inMemDetails)).catch(() => {});
    } catch(e) {}
    return;
  }

  const url = 'case-details-offline.js';
  
  try {
    const db = await openIndexedDB();
    const cachedVersion = localStorage.getItem('ospe_db_version');
    const targetVersion = (typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.version) ? OFFLINE_DATA.version : DB_VERSION_STR;
    
    // A. หากเคยโหลดและบันทึกลง IndexedDB เวอร์ชันตรงกัน และแคชมีความสมบูรณ์ -> ดึงมาใช้ทันที 0ms
    if (cachedVersion === targetVersion) {
      console.log(`[Database Preloader] Database matches targetVersion (${targetVersion}) in IndexedDB.`);
      const allDetails = await getCasesFromDB(db);
      if (allDetails && Object.keys(allDetails).length >= minThreshold) {
        window.OFFLINE_CASE_DETAILS = allDetails;
        console.log('[Database Preloader] All cases retrieved instantly from IndexedDB cache (0ms).');
        mergeOfflineDetails();
        hideBackgroundSyncBar();
        resolveReady();
        return;
      } else {
        console.warn(`[Database Preloader] Partial or corrupt cache detected in IndexedDB (${allDetails ? Object.keys(allDetails).length : 0} cases). Re-syncing full database...`);
      }
    }
    
    // B. หากเป็นเวอร์ชันใหม่ (เพิ่ง compile มาเพิ่มเคส):
    try {
      Object.keys(sessionStorage).forEach(k => {
        if (k.startsWith('ple_unlocked_') || k.startsWith('viewer_unlocked_') || k.startsWith('sim_unlocked_')) {
          sessionStorage.removeItem(k);
        }
      });
    } catch (e) {}

    // 1) ดึงแคชเดิมที่มีอยู่แล้วขึ้นมาแสดงก่อนทันที 0ms เพื่อไม่ให้ผู้ใช้ต้องรอ!
    const existingDetails = await getCasesFromDB(db);
    const liveScriptDetails = (typeof OFFLINE_CASE_DETAILS !== 'undefined' && OFFLINE_CASE_DETAILS) || window.OFFLINE_CASE_DETAILS || {};
    const existingCount = existingDetails ? Object.keys(existingDetails).length : 0;
    const liveCount = Object.keys(liveScriptDetails).length;

    // หากแคชเดิมมีจำนวนเคสน้อยผิดปกติ (เช่น partial 1 เคส) แต่ใน liveScript มีมากกว่า ให้เลือกใช้ตัวที่มีเคสมากกว่า
    const baseDetails = (existingCount >= minThreshold) 
      ? Object.assign({}, existingDetails, liveScriptDetails) 
      : ((liveCount >= minThreshold) ? liveScriptDetails : Object.assign({}, existingDetails || {}, liveScriptDetails));

    if (Object.keys(baseDetails).length > 0) {
      window.OFFLINE_CASE_DETAILS = baseDetails;
      mergeOfflineDetails();
      console.log('[Database Preloader] Valid cache loaded instantly (0ms); updating new cases in background...');
    }
    
    // 2) แสดง Splash Overlay เฉพาะเมื่อ "ไม่มีแคชเลยสักเคส" และ "อยู่หน้า case-viewer" เท่านั้น (หน้าอื่นใช้ Non-blocking slim bar)
    const isViewer = window.location.pathname.includes('case-viewer');
    const shouldShowSplash = (!existingDetails || Object.keys(existingDetails).length === 0) && isViewer;
    
    let showOverlayTimeout = null;
    if (shouldShowSplash) {
      showOverlayTimeout = setTimeout(() => {
        injectSplashOverlay();
      }, 150);
    } else {
      showBackgroundSyncBar();
    }
    
    // 3) ดาวน์โหลดไฟล์รายละเอียดเวอร์ชันใหม่
    const response = await fetch(url + '?v=' + encodeURIComponent(targetVersion));
    if (!response.ok) throw new Error('Network response was not ok');
    
    const headerLen = response.headers.get('Content-Length');
    const contentLength = headerLen ? +headerLen : 16500000;
    const reader = response.body.getReader();
    
    let receivedLength = 0;
    const chunks = [];
    
    while(true) {
      const {done, value} = await reader.read();
      if (done) break;
      chunks.push(value);
      receivedLength += value.length;
      
      let pct = Math.round((receivedLength / contentLength) * 100);
      if (pct > 99) pct = 99;
      updateSplashProgress(pct, receivedLength, headerLen ? contentLength : 0);
    }
    
    // รวมเศษส่วนของไบต์
    const allChunks = new Uint8Array(receivedLength);
    let position = 0;
    for(let chunk of chunks) {
      allChunks.set(chunk, position);
      position += chunk.length;
    }
    
    // แปลงรหัสไบต์เป็นข้อความสคริปต์
    const decoder = new TextDecoder('utf-8');
    const scriptText = decoder.decode(allChunks);
    
    // แทรกสคริปต์เพื่อรันตัวแปร OFFLINE_CASE_DETAILS ลงหน้าต่างหลัก
    const script = document.createElement('script');
    script.textContent = scriptText;
    document.head.appendChild(script);
    
    if (shouldShowSplash) {
      updateSplashProgress(100, receivedLength, receivedLength);
    }
    console.log('[Database Preloader] New database downloaded and evaluated.');
    
    // บันทึกลง IndexedDB เพื่อใช้งานครั้งต่อไป
    const finalDetails = (typeof OFFLINE_CASE_DETAILS !== 'undefined' && OFFLINE_CASE_DETAILS) || window.OFFLINE_CASE_DETAILS;
    if (finalDetails && Object.keys(finalDetails).length >= minThreshold) {
      await saveCasesToDB(db, finalDetails);
      localStorage.setItem('ospe_db_version', targetVersion);
      console.log(`[Database Preloader] Database stored in IndexedDB (version: ${targetVersion}, cases: ${Object.keys(finalDetails).length}).`);
    }
    
    mergeOfflineDetails();
    if (showOverlayTimeout) clearTimeout(showOverlayTimeout);
    hideSplashOverlay();
    hideBackgroundSyncBar();
    resolveReady();
    
    // ส่งอีเวนต์แจ้งเตือนหน้าอื่นว่าแคชเวอร์ชันใหม่พร้อมสมบูรณ์แล้ว
    window.dispatchEvent(new CustomEvent('offlineDetailsReady', { detail: { version: targetVersion } }));
  } catch (err) {
    console.warn('[Database Preloader] IndexedDB cache load failed. Falling back to static script:', err);
    // กรณีฉุกเฉิน: แทรกสคริปต์ตรงๆ
    await new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = url;
      script.onload = () => {
        mergeOfflineDetails();
        resolve();
      };
      script.onerror = resolve;
      document.head.appendChild(script);
    });
    hideSplashOverlay();
    hideBackgroundSyncBar();
    resolveReady();
  }
}

function mergeOfflineDetails() {
  if (typeof OFFLINE_CASE_DETAILS !== 'undefined' && AppState.cases && AppState.cases.length > 0) {
    AppState.cases.forEach((c, idx) => {
      const cleanId = (c.caseId || '').trim();
      const details = OFFLINE_CASE_DETAILS[cleanId] || 
                      OFFLINE_CASE_DETAILS[cleanId.toUpperCase()] || 
                      OFFLINE_CASE_DETAILS[cleanId.toLowerCase()];
      if (details) {
        AppState.cases[idx] = Object.assign({}, c, details);
      }
    });
    console.log('[Database Preloader] Merged offline details into AppState.');
  }
}

// ─── Batch Multi-Case Print System ──────────────────────────────────
let selectedBatchCaseIds = new Set();

function openBatchPrintModal() {
  let modal = document.getElementById('batch-print-modal');
  if (!modal) {
    createBatchPrintModalDOM();
    modal = document.getElementById('batch-print-modal');
  }
  if (modal) {
    modal.style.display = 'flex';
    populateBatchFilterDropdowns();
    renderBatchCaseSelectionList();
  }
}

function closeBatchPrintModal() {
  const modal = document.getElementById('batch-print-modal');
  if (modal) modal.style.display = 'none';
}

function createBatchPrintModalDOM() {
  const div = document.createElement('div');
  div.id = 'batch-print-modal';
  div.className = 'print-modal-overlay no-print';
  div.style.display = 'none';
  div.innerHTML = `
    <div class="print-modal-card" style="max-width: 1060px;">
      <div class="print-modal-header">
        <h3 style="margin: 0; font-family: var(--font-title); font-size: 1.15rem; display: flex; align-items: center; gap: 0.5rem;">
          🖨️ เครื่องมือสั่งพิมพ์หลายเคสพร้อมกัน (Batch Print Tools)
        </h3>
        <button class="btn btn-secondary" onclick="closeBatchPrintModal()" style="padding: 4px 10px; font-size: 0.85rem;">✕ ปิด</button>
      </div>

      <div class="print-modal-body">
        <div class="print-options-grid">
          <!-- 1. Selection & Filter (4 Dimensions) -->
          <div class="print-option-group" style="grid-column: span 2;">
            <div class="print-option-title" style="justify-content: space-between; flex-wrap: wrap; gap: 0.5rem;">
              <span>📦 1. ตัวกรองละเอียด & เลือกเคสที่ต้องการพิมพ์ (4D Filters)</span>
              <span id="batch-selected-count-badge" style="font-size: 0.82rem; font-weight: 700; background: var(--primary); color: white; padding: 2px 8px; border-radius: 12px;">เลือกแล้ว 0 เคส</span>
            </div>

            <!-- Filter Row 1: Dropdowns -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.5rem; margin-bottom: 0.6rem;">
              <div>
                <label style="font-size: 0.76rem; font-weight: 600; color: var(--text-secondary); display: block; margin-bottom: 2px;">📂 หมวดวิชาหลัก:</label>
                <select id="batch-cat-select" class="form-control" style="width: 100%; padding: 0.4rem 0.6rem; font-size: 0.82rem;" onchange="onBatchCategoryChange()">
                  <option value="All">ทุกหมวด (All Category)</option>
                  <option value="Clinic">Clinic (คลินิก)</option>
                  <option value="Product">Product (ผลิต)</option>
                  <option value="SAP">SAP (สังคมฯ)</option>
                </select>
              </div>

              <div>
                <label style="font-size: 0.76rem; font-weight: 600; color: var(--text-secondary); display: block; margin-bottom: 2px;">📚 กลุ่มโรค / วิชา (Course Group):</label>
                <select id="batch-group-select" class="form-control" style="width: 100%; padding: 0.4rem 0.6rem; font-size: 0.82rem;" onchange="renderBatchCaseSelectionList()">
                  <option value="All">ทุกกลุ่มโรค / วิชา (All Groups)</option>
                </select>
              </div>

              <div>
                <label style="font-size: 0.76rem; font-weight: 600; color: var(--text-secondary); display: block; margin-bottom: 2px;">🏷️ แหล่งที่มา / ปีข้อสอบ (Source):</label>
                <select id="batch-source-select" class="form-control" style="width: 100%; padding: 0.4rem 0.6rem; font-size: 0.82rem;" onchange="renderBatchCaseSelectionList()">
                  <option value="All">ทุกแหล่งที่มา / ปี (All Sources)</option>
                </select>
              </div>
            </div>

            <!-- Filter Row 2: Search + Action Buttons -->
            <div style="display: flex; gap: 0.5rem; margin-bottom: 0.75rem; flex-wrap: wrap; align-items: center;">
              <input type="text" id="batch-search-input" class="form-control" placeholder="🔍 ค้นหาชื่อเคส, ตัวยา, รหัสเคส (เช่น CL5324), ชื่อผู้แต่ง..." style="flex: 2; min-width: 220px; padding: 0.4rem 0.65rem; font-size: 0.84rem;" oninput="renderBatchCaseSelectionList()">
              <button class="btn btn-secondary" onclick="selectAllBatchCases(true)" style="padding: 4px 10px; font-size: 0.8rem; white-space: nowrap;">☑️ เลือกทั้งหมดที่กรอง</button>
              <button class="btn btn-secondary" onclick="selectAllBatchCases(false)" style="padding: 4px 10px; font-size: 0.8rem; white-space: nowrap;">☐ ล้างการเลือก</button>
            </div>

            <!-- Scrollable Case Checkbox Rail -->
            <div id="batch-case-checkbox-list" style="max-height: 220px; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 0.5rem; background: var(--bg-primary); display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 0.4rem;">
              <!-- Filled dynamically by JS -->
            </div>
          </div>

          <!-- 2. Print Content Options -->
          <div class="print-option-group">
            <div class="print-option-title">📑 2. เลือกรูปแบบเนื้อหา</div>
            <div class="print-radio-list">
              <label class="print-radio-label">
                <input type="radio" name="batch-print-mode" value="full" checked>
                <span><strong>พิมพ์รวมทั้งหมด (Full Cases)</strong><br><small style="color:var(--text-secondary);">โจทย์ + ข้อมูลผู้ป่วย + Checklist + เฉลย (แยกคำถามและเฉลยคนละหน้าอัตโนมัติ)</small></span>
              </label>
              <label class="print-radio-label">
                <input type="radio" name="batch-print-mode" value="question">
                <span><strong>พิมพ์เฉพาะโจทย์ / คำถาม (Question Only)</strong><br><small style="color:var(--text-secondary);">โจทย์ + สิ่งที่มีให้ (สำหรับแปะหน้าห้องสอบ)</small></span>
              </label>
              <label class="print-radio-label">
                <input type="radio" name="batch-print-mode" value="checklist">
                <span><strong>พิมพ์เฉพาะ Checklist & เฉลย (Answer Only)</strong><br><small style="color:var(--text-secondary);">เกณฑ์ประเมิน + เฉลย (สำหรับกรรมการผู้ตรวจ)</small></span>
              </label>
            </div>

            <div style="margin-top: 0.75rem; border-top: 1px dashed var(--border); padding-top: 0.5rem; display: flex; flex-direction: column; gap: 0.4rem;">
              <label class="print-radio-label" style="background: var(--bg-secondary);">
                <input type="checkbox" id="batch-split-key" checked>
                <span>📄 <strong>แยกหน้าพิมพ์ระหว่าง Checklist และ เฉลย (Split Key to New Page)</strong><br><small style="color:var(--text-secondary);">ตัดขึ้นหน้าใหม่สำหรับเฉลย เพื่อให้ Checklist และเฉลยอยู่คนละหน้ากัน</small></span>
              </label>
              <label class="print-radio-label" style="background: var(--bg-secondary);">
                <input type="checkbox" id="batch-hide-title">
                <span>🙈 <strong>ซ่อนชื่อเคส / ชื่อโรคในหัวกระดาษ</strong><br><small style="color:var(--text-secondary);">เพื่อซ่อนชื่อโรค/เฉลย เมื่อนำโจทย์ไปติดหน้าห้องสอบ</small></span>
              </label>
            </div>
          </div>

          <!-- 3. Orientation & Scale -->
          <div class="print-option-group">
            <div class="print-option-title">📐 3. ทิศทาง & ขนาดตัวหนังสือ</div>
            <div style="margin-bottom: 0.85rem;">
              <label style="font-size: 0.82rem; font-weight: 600; display: block; margin-bottom: 0.3rem;">ทิศทางกระดาษ:</label>
              <div style="display: flex; gap: 0.5rem;">
                <label class="print-radio-label" style="flex:1; padding:0.4rem 0.6rem;">
                  <input type="radio" name="batch-print-orient" value="portrait" checked>
                  <span>📄 แนวตั้ง</span>
                </label>
                <label class="print-radio-label" style="flex:1; padding:0.4rem 0.6rem;">
                  <input type="radio" name="batch-print-orient" value="landscape">
                  <span>🖼️ แนวนอน</span>
                </label>
              </div>
            </div>

            <div>
              <label style="font-size: 0.82rem; font-weight: 600; display: block; margin-bottom: 0.3rem;">ขนาดตัวหนังสือ (Scale Zoom):</label>
              <select id="batch-print-scale" class="form-control" style="width:100%; padding:0.45rem; font-size:0.88rem;">
                <option value="80">80% (กระทัดรัด - ประหยัดกระดาษ)</option>
                <option value="100" selected>100% (ขนาดมาตรฐาน)</option>
                <option value="120">120% (ตัวใหญ่ อ่านง่าย)</option>
                <option value="140">140% (ตัวใหญ่พิเศษ - สำหรับแปะหน้าห้องสอบ)</option>
                <option value="160">160% (ยักษ์ใหญ่)</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      <div style="padding: 1rem 1.5rem; background: var(--bg-secondary); border-top: 1px solid var(--border); display: flex; gap: 1rem; justify-content: flex-end; align-items: center;">
        <button class="btn btn-secondary" onclick="closeBatchPrintModal()">ยกเลิก</button>
        <button class="btn btn-primary" onclick="executeBatchPrint()" style="padding: 0.6rem 1.5rem; font-size: 1rem; background: linear-gradient(135deg, var(--primary), #4338ca);">
          🖨️ เริ่มสั่งพิมพ์ทุกเคสที่เลือก (Batch Print)
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(div);
}

function populateBatchFilterDropdowns() {
  const allCases = (AppState.cases && AppState.cases.length > 0) ? AppState.cases : 
                   ((typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases && OFFLINE_DATA.cases.length > 0) ? OFFLINE_DATA.cases : []);
  const cat = document.getElementById('batch-cat-select')?.value || 'All';
  const groupSelect = document.getElementById('batch-group-select');
  const sourceSelect = document.getElementById('batch-source-select');

  if (groupSelect) {
    const currentVal = groupSelect.value;
    const groups = new Set();
    allCases.forEach(c => {
      if (cat === 'All' || (c.category || '').toLowerCase() === cat.toLowerCase()) {
        if (c.mainGroup && c.mainGroup.trim()) groups.add(c.mainGroup.trim());
      }
    });
    const sortedGroups = Array.from(groups).sort((a, b) => a.localeCompare(b, 'th'));
    let groupHtml = '<option value="All">ทุกกลุ่มโรค / วิชา (All Groups)</option>';
    sortedGroups.forEach(g => {
      groupHtml += `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`;
    });
    groupSelect.innerHTML = groupHtml;
    if (groups.has(currentVal)) groupSelect.value = currentVal;
    else groupSelect.value = 'All';
  }

  if (sourceSelect) {
    const currentVal = sourceSelect.value;
    const sources = new Set();
    allCases.forEach(c => {
      if (cat === 'All' || (c.category || '').toLowerCase() === cat.toLowerCase()) {
        if (c.source && c.source.trim()) sources.add(c.source.trim());
      }
    });
    const sortedSources = Array.from(sources).sort((a, b) => a.localeCompare(b, 'th'));
    let srcHtml = '<option value="All">ทุกแหล่งที่มา / ปี (All Sources)</option>';
    sortedSources.forEach(s => {
      srcHtml += `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`;
    });
    sourceSelect.innerHTML = srcHtml;
    if (sources.has(currentVal)) sourceSelect.value = currentVal;
    else sourceSelect.value = 'All';
  }
}

function onBatchCategoryChange() {
  populateBatchFilterDropdowns();
  renderBatchCaseSelectionList();
}

function renderBatchCaseSelectionList() {
  const container = document.getElementById('batch-case-checkbox-list');
  if (!container) return;

  const search = (document.getElementById('batch-search-input')?.value || '').toLowerCase().trim();
  const cat = document.getElementById('batch-cat-select')?.value || 'All';
  const group = document.getElementById('batch-group-select')?.value || 'All';
  const source = document.getElementById('batch-source-select')?.value || 'All';

  let allCases = (AppState.cases && AppState.cases.length > 0) ? AppState.cases : 
                 ((typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases && OFFLINE_DATA.cases.length > 0) ? OFFLINE_DATA.cases : []);

  if (allCases.length === 0 && typeof OFFLINE_CASE_DETAILS !== 'undefined') {
    allCases = Object.keys(OFFLINE_CASE_DETAILS).map(cid => {
      const details = OFFLINE_CASE_DETAILS[cid] || {};
      return Object.assign({ caseId: cid, title: details.title || cid, category: details.category || 'CLINIC' }, details);
    });
  }

  const filtered = allCases.filter(c => {
    const matchCat = cat === 'All' || (c.category || '').toLowerCase() === cat.toLowerCase();
    const matchGroup = group === 'All' || (c.mainGroup || '').trim() === group;
    const matchSource = source === 'All' || (c.source || '').trim() === source;
    const matchSearch = !search || 
      (c.caseId || '').toLowerCase().includes(search) || 
      (c.title || '').toLowerCase().includes(search) || 
      (c.disease || '').toLowerCase().includes(search) ||
      (c.subTopic || '').toLowerCase().includes(search) ||
      (c.mainGroup || '').toLowerCase().includes(search) ||
      (c.author || '').toLowerCase().includes(search);
    return matchCat && matchGroup && matchSource && matchSearch;
  });

  container.innerHTML = '';
  if (filtered.length === 0) {
    container.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--text-secondary); padding: 1rem;">ไม่พบเคสที่ตรงกับเงื่อนไข</div>';
    return;
  }

  const fragment = document.createDocumentFragment();
  filtered.forEach(c => {
    const isChecked = selectedBatchCaseIds.has(c.caseId);
    const label = document.createElement('label');
    label.className = 'print-radio-label';
    label.style.padding = '0.4rem 0.6rem';
    label.style.fontSize = '0.82rem';
    label.style.whiteSpace = 'nowrap';
    label.style.overflow = 'hidden';
    label.style.textOverflow = 'ellipsis';
    
    label.innerHTML = `
      <input type="checkbox" value="${escapeHtml(c.caseId)}" ${isChecked ? 'checked' : ''} onchange="toggleBatchCaseSelection('${escapeHtml(c.caseId)}', this.checked)">
      <span title="${escapeHtml(c.title || c.caseId)}"><strong>${escapeHtml(c.caseId)}</strong> - ${escapeHtml(c.title || '')}</span>
    `;
    fragment.appendChild(label);
  });
  container.appendChild(fragment);

  updateBatchSelectedCountBadge();
}

function toggleBatchCaseSelection(caseId, isChecked) {
  if (isChecked) selectedBatchCaseIds.add(caseId);
  else selectedBatchCaseIds.delete(caseId);
  updateBatchSelectedCountBadge();
}

function selectAllBatchCases(select) {
  const search = (document.getElementById('batch-search-input')?.value || '').toLowerCase().trim();
  const cat = document.getElementById('batch-cat-select')?.value || 'All';
  const group = document.getElementById('batch-group-select')?.value || 'All';
  const source = document.getElementById('batch-source-select')?.value || 'All';
  let allCases = (AppState.cases && AppState.cases.length > 0) ? AppState.cases : 
                 ((typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases && OFFLINE_DATA.cases.length > 0) ? OFFLINE_DATA.cases : []);

  if (allCases.length === 0 && typeof OFFLINE_CASE_DETAILS !== 'undefined') {
    allCases = Object.keys(OFFLINE_CASE_DETAILS).map(cid => {
      const details = OFFLINE_CASE_DETAILS[cid] || {};
      return Object.assign({ caseId: cid, title: details.title || cid, category: details.category || 'CLINIC' }, details);
    });
  }

  allCases.forEach(c => {
    const matchCat = cat === 'All' || (c.category || '').toLowerCase() === cat.toLowerCase();
    const matchGroup = group === 'All' || (c.mainGroup || '').trim() === group;
    const matchSource = source === 'All' || (c.source || '').trim() === source;
    const matchSearch = !search || 
      (c.caseId || '').toLowerCase().includes(search) || 
      (c.title || '').toLowerCase().includes(search) || 
      (c.disease || '').toLowerCase().includes(search) ||
      (c.subTopic || '').toLowerCase().includes(search) ||
      (c.mainGroup || '').toLowerCase().includes(search) ||
      (c.author || '').toLowerCase().includes(search);

    if (matchCat && matchGroup && matchSource && matchSearch) {
      if (select) selectedBatchCaseIds.add(c.caseId);
      else selectedBatchCaseIds.delete(c.caseId);
    }
  });

  renderBatchCaseSelectionList();
}

function updateBatchSelectedCountBadge() {
  const badge = document.getElementById('batch-selected-count-badge');
  if (badge) {
    badge.textContent = `เลือกแล้ว ${selectedBatchCaseIds.size} เคส`;
  }
}

async function executeBatchPrint() {
  if (selectedBatchCaseIds.size === 0) {
    alert('กรุณาเลือกอย่างน้อย 1 เคสเพื่อทำการสั่งพิมพ์');
    return;
  }

  const count = selectedBatchCaseIds.size;
  const mode = document.querySelector('input[name="batch-print-mode"]:checked')?.value || 'full';
  const orient = document.querySelector('input[name="batch-print-orient"]:checked')?.value || 'portrait';
  const scale = document.getElementById('batch-print-scale')?.value || '100';
  const hideTitle = document.getElementById('batch-hide-title')?.checked || false;

  // Apply dynamic page print style for landscape/portrait
  if (typeof applyDynamicPrintStyle === 'function') {
    applyDynamicPrintStyle(orient);
  } else {
    let styleEl = document.getElementById('dynamic-page-print-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'dynamic-page-print-style';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = (orient === 'landscape') ? 
      '@media print { @page { size: A4 landscape !important; margin: 8mm !important; } }' :
      '@media print { @page { size: A4 portrait !important; margin: 8mm !important; } }';
  }

  showGlobalLoader(true, `กำลังจัดเตรียมชุดเอกสารสั่งพิมพ์ (${count} เคส)...`);

  const offlineMap = (typeof OFFLINE_CASE_DETAILS !== 'undefined') ? OFFLINE_CASE_DETAILS : {};
  const allMeta = (AppState.cases && AppState.cases.length > 0) ? AppState.cases : 
                  ((typeof OFFLINE_DATA !== 'undefined' && OFFLINE_DATA.cases) ? OFFLINE_DATA.cases : []);

  let lastUsedPasscode = sessionStorage.getItem('ple_saved_passcode') || '';
  const caseList = [];
  for (const cid of Array.from(selectedBatchCaseIds)) {
    const base = allMeta.find(x => x.caseId === cid) || { caseId: cid };
    let details = offlineMap[cid] || offlineMap[cid.toUpperCase()] || offlineMap[cid.toLowerCase()] || {};

    // Check if case is protected / encrypted
    if (details && (details.isEncrypted || details.isProtected || details.hasPassword)) {
      const ospeId = cid.startsWith('OSPE-') ? cid : ('OSPE-' + cid);
      const cachedRaw = sessionStorage.getItem('ple_unlocked_' + cid) || 
                        sessionStorage.getItem('ple_unlocked_' + ospeId) ||
                        sessionStorage.getItem('viewer_unlocked_' + cid) ||
                        sessionStorage.getItem('viewer_unlocked_' + ospeId);
      if (cachedRaw) {
        try {
          const parsed = JSON.parse(cachedRaw);
          const dec = (parsed && parsed._case_data) ? parsed._case_data : parsed;
          if (dec && (dec.scenario || dec.contentHtml || dec.checklist)) {
            details = Object.assign({}, details, dec);
          }
        } catch(e) {}
      }

      // 1. Try saved / previously entered passcode first (No prompt needed!)
      if (details.isEncrypted && (!details.scenario && !details.contentHtml && !details.checklist) && lastUsedPasscode && typeof window.decryptCaseData === 'function') {
        try {
          const dec = await window.decryptCaseData(details, lastUsedPasscode.trim());
          if (dec && (dec.scenario || dec.contentHtml || dec.checklist)) {
            const curVer = (typeof DB_VERSION_STR !== 'undefined' ? DB_VERSION_STR : '');
            const wrapped = Object.assign({}, dec, { _db_version: curVer });
            try {
              sessionStorage.setItem('ple_unlocked_' + cid, JSON.stringify(wrapped));
            } catch (storageErr) {
              console.warn('[BatchPrint] Storage quota full, kept in memory:', storageErr);
            }
            details = Object.assign({}, details, dec);
          }
        } catch(e) {}
      }

      // 2. If still encrypted, prompt for passcode ONCE
      if (details.isEncrypted && (!details.scenario && !details.contentHtml && !details.checklist)) {
        showGlobalLoader(false);
        const pwd = prompt(`🔒 มีข้อสอบลับที่มีรหัสผ่าน (เช่น เคส ${cid})\nกรุณากรอกรหัสผ่านเพื่อปลดล็อกเนื้อหาสำหรับพิมพ์ (ระบบจะใช้รหัสนี้ปลดล็อกเคสอื่นในชุดเดียวกันอัตโนมัติ):`);
        if (pwd && typeof window.decryptCaseData === 'function') {
          lastUsedPasscode = pwd.trim();
          try {
            sessionStorage.setItem('ple_saved_passcode', lastUsedPasscode);
          } catch (_) {}
          showGlobalLoader(true, `กำลังถอดรหัสเคส ${cid}...`);
          try {
            const dec = await window.decryptCaseData(details, lastUsedPasscode);
            if (dec && (dec.scenario || dec.contentHtml || dec.checklist)) {
              const curVer = (typeof DB_VERSION_STR !== 'undefined' ? DB_VERSION_STR : '');
              const wrapped = Object.assign({}, dec, { _db_version: curVer });
              try {
                sessionStorage.setItem('ple_unlocked_' + cid, JSON.stringify(wrapped));
              } catch (storageErr) {
                console.warn('[BatchPrint] Storage quota full, kept in memory:', storageErr);
              }
              details = Object.assign({}, details, dec);
            } else {
              alert(`❌ รหัสผ่านของเคส ${cid} ไม่ถูกต้อง เคสนี้จะไม่ถูกพิมพ์เนื้อหา`);
            }
          } catch(err) {
            console.warn('[BatchPrint] Decrypt error for', cid, err);
            alert(`❌ ไม่สามารถถอดรหัสเคส ${cid} ได้: รหัสผ่านไม่ถูกต้อง`);
          }
        }
      }
    }
    caseList.push(Object.assign({}, base, details));
  }

  showGlobalLoader(true, `กำลังสร้างหน้าเอกสารพร้อมพิมพ์ (${count} เคส)...`);

  setTimeout(() => {
    let printArea = document.getElementById('batch-print-execution-area');
    if (!printArea) {
      printArea = document.createElement('div');
      printArea.id = 'batch-print-execution-area';
      printArea.className = 'print-only-block';
      document.body.appendChild(printArea);
    }
    printArea.innerHTML = '';

    const fragment = document.createDocumentFragment();

    caseList.forEach((c) => {
      const caseWrapper = document.createElement('div');
      caseWrapper.className = 'batch-print-case';
      
      const rawTitle = c.title || ('เคส ' + c.caseId);
      const displayTitle = hideTitle ? 'สถานีสอบ OSPE (OSPE Station)' : `${rawTitle} (${c.caseId})`;
      const cat = c.category || 'CLINIC';

      let html = `<div style="border-bottom: 2px solid #000; padding-bottom: 0.5rem; margin-bottom: 1rem;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <h2 style="margin:0; font-size:1.3rem; font-weight:800; font-family:var(--font-title);">${escapeHtml(displayTitle)}</h2>
          <span style="font-weight:700; border:1px solid #000; padding:2px 8px; border-radius:4px; font-size:0.85rem;">หมวด: ${escapeHtml(cat)}</span>
        </div>
      </div>`;

      if (mode === 'full' || mode === 'question') {
        const scenarioHtml = getFormattedCaseScenarioHtml(c);
        html += `<div style="margin-bottom:1.25rem;">
          <h3 style="margin:0 0 0.4rem 0; font-size:1.1rem; font-family:var(--font-title); border-left:4px solid #3b82f6; padding-left:0.5rem;">📌 สถานการณ์</h3>
          <div style="font-size:0.95rem; line-height:1.5;">${scenarioHtml}</div>
        </div>`;

        const patientHtml = getFormattedCasePatientHtml(c);
        if (patientHtml) {
          const patHeaderLabel = isPatientInfoGated(c) ? '👤 ข้อมูลผู้ป่วย (ส่งโดยผู้ประเมิน)' : '👤 ข้อมูลผู้ป่วย';
          html += `<div style="margin-bottom:1.25rem;">
            <h3 style="margin:0 0 0.4rem 0; font-size:1.1rem; font-family:var(--font-title); border-left:4px solid #06b6d4; padding-left:0.5rem;">${patHeaderLabel}</h3>
            <div style="font-size:0.95rem; line-height:1.5;">${patientHtml}</div>
          </div>`;
        }

        const equipHtml = getFormattedCaseEquipmentHtml(c);
        if (equipHtml) {
          const eqHeaderLabel = isEquipmentGated(c) ? '📦 สิ่งที่มีให้ในสถานี (ส่งโดยผู้ประเมิน)' : '📦 สิ่งที่มีให้ในสถานี';
          html += `<div style="margin-bottom:1.25rem;">
            <h3 style="margin:0 0 0.4rem 0; font-size:1.1rem; font-family:var(--font-title); border-left:4px solid #8b5cf6; padding-left:0.5rem;">${eqHeaderLabel}</h3>
            <div style="font-size:0.95rem; line-height:1.5;">${equipHtml}</div>
          </div>`;
        }
      }

      if (mode === 'full' || mode === 'checklist') {
        const pageBreakAttr = (mode === 'full') ? 'class="print-page-break-before" style="page-break-before: always; margin-top: 1.25rem;"' : 'style="margin-top: 1.25rem;"';
        
        html += `<div ${pageBreakAttr}>`;

        const chkTable = (typeof buildPrintChecklistTable === 'function') ? buildPrintChecklistTable(c) : '';
        if (chkTable) {
          html += `<div>
            <h3 style="margin:0 0 0.4rem 0; font-size:1.1rem; font-family:var(--font-title); border-left:4px solid #10b981; padding-left:0.5rem; page-break-after:avoid;">📋 รายการทักษะประเมิน</h3>
            ${chkTable}
          </div>`;
        }

        if (c.noteHtml && c.noteHtml.trim() !== '') {
          const splitKey = document.getElementById('batch-split-key')?.checked !== false;
          const formattedNote = typeof renderRichNoteContent === 'function' ? renderRichNoteContent(c.noteHtml) : c.noteHtml;
          const noteBreakClass = splitKey ? 'print-page-break-before' : '';
          const noteBreakStyle = splitKey ? 'page-break-before: always; margin-top: 1.25rem;' : 'margin-top: 1.25rem; border-top: 1px dashed #cbd5e1; padding-top: 0.75rem;';

          html += `<div class="${noteBreakClass}" style="${noteBreakStyle}">
            <h3 style="margin:0 0 0.4rem 0; font-size:1.1rem; font-family:var(--font-title); border-left:4px solid #f59e0b; padding-left:0.5rem; page-break-after:avoid;">🔑 เฉลย / ข้อมูลผู้ตรวจ</h3>
            <div style="font-size:0.9rem; line-height:1.5;">${formattedNote}</div>
          </div>`;
        }

        html += `</div>`;
      }

      caseWrapper.innerHTML = html;
      fragment.appendChild(caseWrapper);
    });

    printArea.appendChild(fragment);

    document.body.classList.remove('print-mode-question', 'print-mode-checklist', 'print-orientation-portrait', 'print-orientation-landscape', 'print-scale-80', 'print-scale-100', 'print-scale-120', 'print-scale-140', 'print-scale-160');

    if (mode === 'question') document.body.classList.add('print-mode-question');
    else if (mode === 'checklist') document.body.classList.add('print-mode-checklist');

    document.body.classList.add('print-orientation-' + orient);
    document.body.classList.add('print-scale-' + scale);

    closeBatchPrintModal();
    showGlobalLoader(false);

    triggerNativePrint(orient, scale, mode, 'batch-print-execution-area');
  }, 100);
}

// ─── Global Universal Dynamic Page Print Style Helper ────────────────────────
function applyDynamicPrintStyle(orient) {
  let styleEl = document.getElementById('dynamic-page-print-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'dynamic-page-print-style';
    document.head.appendChild(styleEl);
  }
  if (orient === 'landscape') {
    styleEl.textContent = '@media print { @page { size: A4 landscape !important; margin: 8mm !important; } }';
  } else {
    styleEl.textContent = '@media print { @page { size: A4 portrait !important; margin: 8mm !important; } }';
  }
}
window.applyDynamicPrintStyle = applyDynamicPrintStyle;

// ─── Global Universal Print Trigger (iOS Safari & Desktop) ───────────────────
function triggerNativePrint(orient, scale, mode, printAreaId, onDone) {
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || 
                (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // 1. Lock screen DOM with printing isolation class
  document.body.classList.add('is-printing');
  document.body.classList.add('print-orientation-' + orient);
  document.body.classList.add('print-scale-' + scale);
  if (mode === 'question') document.body.classList.add('print-mode-question');
  else if (mode === 'checklist') document.body.classList.add('print-mode-checklist');

  // 2. Apply dynamic @page media query rules
  applyDynamicPrintStyle(orient);

  // 3. Define safe cleanup method
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.body.classList.remove(
      'is-printing',
      'print-mode-question', 'print-mode-checklist',
      'print-orientation-portrait', 'print-orientation-landscape',
      'print-scale-80', 'print-scale-100', 'print-scale-120', 'print-scale-140', 'print-scale-160'
    );
    if (typeof onDone === 'function') onDone();

    // Intentionally preserve printArea innerHTML. Print containers have class
    // .print-only-block with display: none on screen, so preserving DOM content
    // prevents premature wipeout and 0 KB PDF generation while the user interacts with print preview.
  };

  // 4. Listen for desktop/browser native afterprint event
  window.addEventListener('afterprint', cleanup, { once: true });

  // 5. Call window.print() after layout cycle
  setTimeout(() => {
    window.print();
    // Safety fallback: generous 120-second timeout solely in case afterprint is dropped
    setTimeout(cleanup, 120000);
  }, isIOS ? 350 : 150);
}
window.triggerNativePrint = triggerNativePrint;


// ──────────────────────────────────────────────────────────────
// CASE REPORT SYSTEM
// ──────────────────────────────────────────────────────────────

// State for the report system
const ReportState = {
  selectedCaseId: '',
  selectedCaseTitle: '',
  allReports: [],
  activeFilter: 'all'  // 'all' | 'pending' | 'in-progress' | 'resolved'
};

/**
 * Open the report modal, optionally pre-select a case by caseId
 */
function openReportModal(preselectedCaseId = '') {
  const overlay = document.getElementById('report-modal-overlay');
  if (!overlay) return;

  // Reset form
  const searchInput = document.getElementById('report-case-search');
  const problemSelect = document.getElementById('report-problem-type');
  const descTextarea = document.getElementById('report-description');
  const badge = document.getElementById('report-selected-case-badge');
  const badgeText = document.getElementById('report-selected-case-text');

  if (searchInput) searchInput.value = '';
  if (problemSelect) problemSelect.value = '';
  if (descTextarea) descTextarea.value = '';
  
  ReportState.selectedCaseId = '';
  ReportState.selectedCaseTitle = '';

  // Pre-select case if provided
  if (preselectedCaseId && AppState.cases) {
    const found = AppState.cases.find(c => c.caseId === preselectedCaseId);
    if (found) {
      ReportState.selectedCaseId = found.caseId;
      ReportState.selectedCaseTitle = found.title || found.caseId;
      if (searchInput) searchInput.value = `${found.caseId} — ${found.title || ''}`;
      if (badge) badge.classList.add('show');
      if (badgeText) badgeText.innerHTML = `<strong>${found.caseId}</strong> ${found.title || ''}`;
    }
  } else {
    if (badge) badge.classList.remove('show');
  }

  overlay.classList.add('show');
  setTimeout(() => { if (searchInput) searchInput.focus(); }, 200);
}

/**
 * Close the report modal
 */
function closeReportModal() {
  const overlay = document.getElementById('report-modal-overlay');
  if (overlay) overlay.classList.remove('show');
  const dropdown = document.getElementById('report-case-dropdown');
  if (dropdown) dropdown.classList.remove('show');
}

/**
 * Handle case search input inside report modal — filter & show dropdown
 */
function handleReportCaseSearch(event) {
  const query = event.target.value.trim().toLowerCase();
  const dropdown = document.getElementById('report-case-dropdown');
  if (!dropdown) return;

  if (!query) {
    dropdown.classList.remove('show');
    ReportState.selectedCaseId = '';
    ReportState.selectedCaseTitle = '';
    const badge = document.getElementById('report-selected-case-badge');
    if (badge) badge.classList.remove('show');
    return;
  }

  const cases = AppState.cases || [];
  const matched = cases.filter(c =>
    c.caseId.toLowerCase().includes(query) ||
    (c.title || '').toLowerCase().includes(query) ||
    (c.disease || '').toLowerCase().includes(query)
  ).slice(0, 12);

  if (matched.length === 0) {
    dropdown.innerHTML = `<div class="report-case-option" style="color:var(--text-muted);">ไม่พบเคส</div>`;
  } else {
    dropdown.innerHTML = matched.map(c => `
      <div class="report-case-option" onclick="selectReportCase('${c.caseId}', '${(c.title || '').replace(/'/g, "\\'")}')">
        <span class="opt-id">${c.caseId}</span>
        <span class="opt-title">${c.title || ''}</span>
      </div>
    `).join('');
  }
  dropdown.classList.add('show');
}

/**
 * Select a case from the dropdown
 */
function selectReportCase(caseId, caseTitle) {
  ReportState.selectedCaseId = caseId;
  ReportState.selectedCaseTitle = caseTitle;

  const searchInput = document.getElementById('report-case-search');
  if (searchInput) searchInput.value = `${caseId} — ${caseTitle}`;

  const dropdown = document.getElementById('report-case-dropdown');
  if (dropdown) dropdown.classList.remove('show');

  const badge = document.getElementById('report-selected-case-badge');
  const badgeText = document.getElementById('report-selected-case-text');
  if (badge) badge.classList.add('show');
  if (badgeText) badgeText.innerHTML = `<strong>${caseId}</strong> ${caseTitle}`;
}

/**
 * Clear selected case in report modal
 */
function clearReportCase() {
  ReportState.selectedCaseId = '';
  ReportState.selectedCaseTitle = '';
  const searchInput = document.getElementById('report-case-search');
  if (searchInput) { searchInput.value = ''; searchInput.focus(); }
  const badge = document.getElementById('report-selected-case-badge');
  if (badge) badge.classList.remove('show');
}

/**
 * Submit the report form to Apps Script
 */
async function submitCaseReport() {
  const problemSelect = document.getElementById('report-problem-type');
  const descTextarea = document.getElementById('report-description');
  const submitBtn = document.getElementById('report-submit-btn');

  const caseId = ReportState.selectedCaseId;
  const caseTitle = ReportState.selectedCaseTitle;
  const problemType = problemSelect ? problemSelect.value.trim() : '';
  const description = descTextarea ? descTextarea.value.trim() : '';

  // Validate
  if (!caseId) {
    showReportToast('⚠️ กรุณาเลือกเคสก่อน', true);
    const searchInput = document.getElementById('report-case-search');
    if (searchInput) searchInput.focus();
    return;
  }
  if (!problemType) {
    showReportToast('⚠️ กรุณาเลือกประเภทปัญหา', true);
    if (problemSelect) problemSelect.focus();
    return;
  }
  if (!description || description.length < 5) {
    showReportToast('⚠️ กรุณาอธิบายปัญหาให้ละเอียดขึ้น', true);
    if (descTextarea) descTextarea.focus();
    return;
  }

  // Disable button during submission
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'กำลังส่ง...';
  }

  try {
    const params = new URLSearchParams({
      action: 'submitReport',
      caseId: caseId,
      caseTitle: caseTitle,
      problemType: problemType,
      description: description
    });
    
    const timeoutSignal = (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function')
      ? AbortSignal.timeout(15000)
      : undefined;
    const res = await fetch(`${currentApiUrl}?${params.toString()}`, {
      signal: timeoutSignal
    });
    const json = await res.json();
    
    if (json && json.data && json.data.success) {
      closeReportModal();
      showReportToast(`✅ ส่ง Report สำเร็จ! (${json.data.reportId})`);
      // Reload history after short delay
      setTimeout(() => loadReportHistory(), 1000);
    } else {
      const errMsg = (json && json.data && json.data.error) ? json.data.error : 'Unknown error';
      showReportToast(`❌ ส่งไม่สำเร็จ: ${errMsg}`, true);
    }
  } catch (e) {
    showReportToast('❌ ไม่สามารถเชื่อมต่อ API ได้ กรุณาลองใหม่', true);
    console.error('submitCaseReport error:', e);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '🚨 ส่ง Report';
    }
  }
}

/**
 * Load report history from Apps Script and render it
 */
async function loadReportHistory() {
  const container = document.getElementById('report-history-body');
  if (!container) return;
  
  // Show loading state
  container.innerHTML = `
    <div class="report-history-loading">
      <div class="report-history-spinner"></div>
      <span>กำลังโหลดประวัติ Report...</span>
    </div>
  `;

  try {
    const timeoutSignal = (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function')
      ? AbortSignal.timeout(15000)
      : undefined;
    const res = await fetch(`${currentApiUrl}?action=getReports`, {
      signal: timeoutSignal
    });
    const json = await res.json();
    
    if (json && json.data && json.data.reports) {
      ReportState.allReports = json.data.reports;
    } else {
      ReportState.allReports = [];
    }
  } catch (e) {
    ReportState.allReports = [];
    console.warn('loadReportHistory: API unavailable');
  }
  
  renderReportHistory();
  updateReportCountBadge();
}

/**
 * Get status display info for a report
 */
function getReportStatusInfo(status) {
  switch (status) {
    case 'กำลังแก้ไข':
      return { cls: 'status-in-progress', icon: '🟡', label: 'กำลังแก้ไข' };
    case 'แก้ไขแล้ว':
      return { cls: 'status-resolved', icon: '🟢', label: 'แก้ไขแล้ว' };
    default:
      return { cls: 'status-pending', icon: '🔴', label: 'ยังไม่แก้ไข' };
  }
}

/**
 * Render the report history table based on current filter
 */
function renderReportHistory() {
  const container = document.getElementById('report-history-body');
  if (!container) return;
  
  const filter = ReportState.activeFilter;
  let reports = ReportState.allReports;
  
  if (filter === 'pending') {
    reports = reports.filter(r => r.status === 'ยังไม่แก้ไข');
  } else if (filter === 'in-progress') {
    reports = reports.filter(r => r.status === 'กำลังแก้ไข');
  } else if (filter === 'resolved') {
    reports = reports.filter(r => r.status === 'แก้ไขแล้ว');
  }
  
  if (reports.length === 0) {
    container.innerHTML = `
      <div class="report-history-empty">
        <div class="empty-icon">📋</div>
        <p>${ReportState.allReports.length === 0 ? 'ยังไม่มี Report ใด ๆ ในระบบ' : 'ไม่มี Report ที่ตรงกับตัวกรองนี้'}</p>
      </div>
    `;
    return;
  }
  
  const rows = reports.map(r => {
    const statusInfo = getReportStatusInfo(r.status);
    const caseLink = `<a href="case-viewer.html?id=${r.caseId}" class="report-case-id-link">${r.caseId}</a>`;
    const caseTitle = r.caseTitle ? `<div style="font-size:0.78rem;color:var(--text-muted);margin-top:2px;">${r.caseTitle}</div>` : '';
    const staffNotes = r.staffNotes
      ? `<span class="report-staff-notes-cell">${r.staffNotes}</span>`
      : `<span style="color:var(--text-muted);font-size:0.78rem;">—</span>`;
    
    return `
      <tr>
        <td><span class="report-timestamp">${r.timestamp}</span></td>
        <td>${caseLink}${caseTitle}</td>
        <td><span class="report-problem-type">${r.problemType}</span></td>
        <td class="report-description-cell">${r.description}</td>
        <td><span class="report-status-badge ${statusInfo.cls}">${statusInfo.icon} ${statusInfo.label}</span></td>
        <td>${staffNotes}</td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <div class="report-history-table-wrapper">
      <table class="report-history-table">
        <thead>
          <tr>
            <th>วันที่</th>
            <th>เคส</th>
            <th>ประเภทปัญหา</th>
            <th>รายละเอียด</th>
            <th>สถานะ</th>
            <th>หมายเหตุสตาฟ</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

/**
 * Set the active filter for report history
 */
function setReportFilter(filter) {
  ReportState.activeFilter = filter;
  
  // Update active button
  document.querySelectorAll('.report-history-filter-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.filter === filter);
  });
  
  renderReportHistory();
}

/**
 * Toggle report history section visibility
 */
function toggleReportHistory() {
  const body = document.getElementById('report-history-body');
  const toggleBtn = document.getElementById('report-history-toggle-btn');
  if (!body || !toggleBtn) return;
  
  const isHidden = body.style.display === 'none';
  body.style.display = isHidden ? '' : 'none';
  toggleBtn.textContent = isHidden ? '🔼 ซ่อนประวัติ' : '🔽 แสดงประวัติ';
  
  // Load on first open
  if (isHidden && ReportState.allReports.length === 0) {
    loadReportHistory();
  }
}

/**
 * Update the count badge in the report history section header
 */
function updateReportCountBadge() {
  const badge = document.getElementById('report-count-badge');
  if (!badge) return;
  const pending = ReportState.allReports.filter(r => r.status !== 'แก้ไขแล้ว').length;
  badge.textContent = ReportState.allReports.length;
  badge.style.background = pending > 0 ? '#e53e3e' : '#2f855a';
}

/**
 * Show a toast notification
 */
function showReportToast(message, isError = false) {
  let toast = document.getElementById('report-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'report-toast';
    toast.className = 'report-toast';
    document.body.appendChild(toast);
  }
  
  toast.textContent = message;
  toast.className = `report-toast ${isError ? 'error-toast' : ''}`;
  
  // Force reflow then show
  void toast.offsetHeight;
  toast.classList.add('show');
  
  setTimeout(() => { toast.classList.remove('show'); }, 3500);
}

// ──────────────────────────────────────────────────────────────
// OSPE STATION TIMEOUT AUDIO ALARM (Web Audio API)
// ──────────────────────────────────────────────────────────────
let _sharedAudioCtx = null;

function getSharedAudioContext() {
  try {
    if (!_sharedAudioCtx) {
      const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
      if (AudioCtxClass) {
        _sharedAudioCtx = new AudioCtxClass();
      }
    }
    if (_sharedAudioCtx && _sharedAudioCtx.state === 'suspended') {
      _sharedAudioCtx.resume().catch(() => {});
    }
  } catch (e) {
    console.warn('[Audio] AudioContext init error:', e);
  }
  return _sharedAudioCtx;
}

// Auto-unlock AudioContext on first user interaction
if (typeof window !== 'undefined') {
  const _unlockAudio = () => {
    getSharedAudioContext();
  };
  ['click', 'touchstart', 'keydown'].forEach(evt => {
    document.addEventListener(evt, _unlockAudio, { once: true, passive: true });
  });
}

function playStationTimeoutAlarm(type = 'alarm') {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    if (type === 'bell') {
      [523.25, 659.25, 783.99, 1046.50].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.4, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 1.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 1.25);
      });
    } else {
      // Thrilling, startling, prolonged authentic OSPE industrial buzzer siren (2.3s duration)
      const bursts = [
        { start: 0.0, dur: 0.75, freqs: [370, 392, 185] }, // F#4, G4 (dissonant semitone) + sub F#3
        { start: 0.88, dur: 1.42, freqs: [349.23, 370, 174.6] } // F4, F#4 + sub F3
      ];

      bursts.forEach(b => {
        b.freqs.forEach((freq, fIdx) => {
          const osc = ctx.createOscillator();
          const gainNode = ctx.createGain();
          osc.type = fIdx === 2 ? 'square' : 'sawtooth';
          osc.frequency.setValueAtTime(freq, now + b.start);
          osc.frequency.linearRampToValueAtTime(freq * 0.95, now + b.start + b.dur);

          gainNode.gain.setValueAtTime(0.001, now + b.start);
          gainNode.gain.linearRampToValueAtTime(fIdx === 2 ? 0.25 : 0.4, now + b.start + 0.03);
          gainNode.gain.setValueAtTime(fIdx === 2 ? 0.22 : 0.35, now + b.start + b.dur - 0.1);
          gainNode.gain.exponentialRampToValueAtTime(0.0001, now + b.start + b.dur);

          osc.connect(gainNode);
          gainNode.connect(ctx.destination);
          osc.start(now + b.start);
          osc.stop(now + b.start + b.dur + 0.08);
        });
      });
    }
  } catch (err) {
    console.warn('[Audio] Failed to play OSPE alarm:', err);
  }
}

// Make accessible globally
window.playStationTimeoutAlarm = playStationTimeoutAlarm;
window.getSharedAudioContext = getSharedAudioContext;

// ──────────────────────────────────────────────────────────────
// INTERACTIVE FILL-IN-THE-BLANK / AUTO-CHECK SYSTEM
// Tag Formats:
//   [BLANK: Answer1, Answer2 | Score | ข้อ 1.1]
//   [BLANK: Answer1, Answer2 | Score | 1.1]
//   [BLANK: Answer1, Answer2 | Score | ข้อ 1.1 | len: 12] or [BLANK: Answer1 | len: short/medium/long]
// ──────────────────────────────────────────────────────────────
function renderInteractiveBlanks(htmlOrText, options = {}) {
  if (!htmlOrText) return '';
  const isExamineeOnly = options.isExamineeOnly || false;
  const isExaminer = options.isExaminer || false;
  const stationNum = options.stationNum || null;
  const caseId = options.caseId || '';

  // Regex matches: [BLANK: answers | score/param | tag/param | optional_param]
  const blankRegex = /\[BLANK:\s*([^|\]]+)(?:\s*\|\s*([^|\]]+))?(?:\s*\|\s*([^|\]]+))?(?:\s*\|\s*([^\]]+))?\]/gi;
  let blankIndex = 0;

  let processed = htmlOrText.replace(blankRegex, (match, p1, p2, p3, p4) => {
    blankIndex++;
    const answers = (p1 || '').split(/[,/]/).map(a => a.trim()).filter(Boolean);
    
    // Parse positional or key-value parameters
    const rawParts = [p2, p3, p4].filter(Boolean);
    let score = 1.0;
    let tag = '';
    let customWidth = '';
    let customLen = null;

    rawParts.forEach(part => {
      const trimmed = part.trim();
      if (/^len:\s*(\d+|short|medium|long|s|m|l)/i.test(trimmed)) {
        const val = trimmed.replace(/^len:\s*/i, '').trim().toLowerCase();
        if (val === 'short' || val === 's') customLen = 8;
        else if (val === 'medium' || val === 'm') customLen = 16;
        else if (val === 'long' || val === 'l') customLen = 28;
        else customLen = parseInt(val, 10);
      } else if (/^\d+(\.\d+)?$/.test(trimmed)) {
        score = parseFloat(trimmed);
      } else {
        // Assume it is tag (e.g. "ข้อ 1.1", "1.1", "#1.1", "ข้อ 2")
        tag = trimmed.replace(/^#/, '').trim();
      }
    });

    if (!tag) {
      tag = `ข้อ ${blankIndex}`;
    }

    // Clean display tag format (e.g. convert "1.1" -> "ข้อ 1.1")
    const cleanDisplayTag = tag.startsWith('ข้อ') ? tag : `ข้อ ${tag}`;
    const cleanDataTag = tag.replace(/^ข้อ\s*/, '').trim();

    // Auto calculate initial input width if not explicitly defined
    let maxAnsLength = answers.reduce((max, a) => Math.max(max, a.length), 10);
    let initialCols = customLen || Math.min(Math.max(maxAnsLength + 4, 12), 34);

    const inputId = `blank-input-${cleanDataTag.replace(/[^a-zA-Z0-9_-]/g, '_') || blankIndex}`;
    const encAnswers = encodeURIComponent(JSON.stringify(answers));

    if (isExaminer) {
      // Examiner View: Display clean answer badge & points
      return `
        <span class="interactive-blank-examiner-badge" data-tag="${escapeHtml(cleanDataTag)}">
          <span class="blank-ans-label">🔑 เฉลย (${escapeHtml(cleanDisplayTag)}): <strong>${escapeHtml(answers.join(' / '))}</strong></span>
          <span class="blank-score-label">(${score} คะแนน)</span>
        </span>
      `;
    }

    // Examinee / Solo / Practice View:
    // Render an interactive auto-resizing input with instant check button
    return `
      <span class="interactive-blank-wrapper" data-tag="${escapeHtml(cleanDataTag)}" data-display-tag="${escapeHtml(cleanDisplayTag)}" data-score="${score}" data-answers="${encAnswers}">
        <input type="text" 
               class="interactive-blank-input" 
               id="${inputId}" 
               size="${initialCols}"
               style="width: ${initialCols}ch; max-width: 90vw;"
               placeholder="พิมพ์คำตอบ..." 
               autocomplete="off" 
               spellcheck="false" 
               onkeydown="if(event.key === 'Enter'){ checkSingleInteractiveBlank(this.parentElement); }"
               oninput="handleInteractiveBlankInput(this)" />
        <button type="button" class="btn-check-blank" onclick="checkSingleInteractiveBlank(this.parentElement)" title="ส่งคำตอบ (หรือกด Enter)" aria-label="Send answer">
          <svg class="btn-check-blank-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <line x1="22" y1="2" x2="11" y2="13"></line>
            <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
          </svg>
          <span>Send</span>
        </button>
        <span class="blank-status-badge"></span>
      </span>
    `;
  });

  return processed;
}

function encodeFirebaseKey(k) {
  return String(k)
    .replace(/\./g, '__dot__')
    .replace(/\//g, '__slash__')
    .replace(/#/g, '__hash__')
    .replace(/\$/g, '__dollar__')
    .replace(/\[/g, '__lbr__')
    .replace(/\]/g, '__rbr__');
}

function decodeFirebaseKey(k) {
  return String(k)
    .replace(/__dot__/g, '.')
    .replace(/__slash__/g, '/')
    .replace(/__hash__/g, '#')
    .replace(/__dollar__/g, '$')
    .replace(/__lbr__/g, '[')
    .replace(/__rbr__/g, ']');
}

function normalizeAnswerText(str) {
  if (!str) return '';
  return str
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\u0E3A\u0E47-\u0E4E]/g, '')
    .toLowerCase()
    .replace(/[\s\-_.,/()\[\]]/g, '')
    .trim();
}

function handleInteractiveBlankInput(inputEl) {
  const wrapper = inputEl.closest('.interactive-blank-wrapper');
  if (!wrapper) return;

  // Auto-expand input width dynamically as user types
  const currentValLen = inputEl.value.length;
  const initialCols = parseInt(inputEl.getAttribute('size'), 10) || 14;
  const newCols = Math.max(initialCols, currentValLen + 3);
  inputEl.style.width = `${Math.min(newCols, 45)}ch`;

  // Reset previous check status when user edits
  wrapper.classList.remove('is-correct', 'is-wrong', 'is-submitted');
  const badge = wrapper.querySelector('.blank-status-badge');
  if (badge) {
    badge.textContent = '';
    badge.style.display = 'none';
  }

  // Dispatch custom event for multiplayer debounce sync
  window.dispatchEvent(new CustomEvent('interactiveBlankChanged', {
    detail: {
      tag: wrapper.getAttribute('data-tag'),
      value: inputEl.value,
      wrapper: wrapper,
      immediate: false
    }
  }));
}

function checkSingleInteractiveBlank(wrapper) {
  if (!wrapper) return;
  const inputEl = wrapper.querySelector('.interactive-blank-input');
  const badge = wrapper.querySelector('.blank-status-badge');
  if (!inputEl) return;

  const rawUserVal = inputEl.value.trim();
  const normUserVal = normalizeAnswerText(rawUserVal);
  const encAnswers = wrapper.getAttribute('data-answers') || '';
  let accepted = [];
  try {
    accepted = JSON.parse(decodeURIComponent(encAnswers));
  } catch (e) {
    accepted = [];
  }

  const tag = wrapper.getAttribute('data-tag');
  const score = parseFloat(wrapper.getAttribute('data-score')) || 1.0;

  if (!rawUserVal) {
    wrapper.classList.remove('is-correct', 'is-wrong', 'is-submitted');
    if (badge) {
      badge.textContent = 'กรุณาพิมพ์คำตอบ';
      badge.className = 'blank-status-badge is-empty';
      badge.style.display = 'inline-flex';
    }
    if (tag) autoCheckLinkedChecklistItem(tag, false);
    // Dispatch immediate sync
    window.dispatchEvent(new CustomEvent('interactiveBlankChanged', {
      detail: { tag, value: '', wrapper, immediate: true }
    }));
    return;
  }

  // Check matching
  const isMatch = accepted.some(ans => {
    const normAns = normalizeAnswerText(ans);
    return normUserVal === normAns;
  });

  // Always perform Autochecklist behind the scenes for scoring and live grading
  if (tag) {
    autoCheckLinkedChecklistItem(tag, isMatch);
  }

  // Determine if the current viewer is an examiner
  const isExaminer = (typeof currentRole !== 'undefined' && currentRole === 'examiner') ||
                     (typeof SimState !== 'undefined' && SimState.role === 'examiner');

  if (isExaminer) {
    // Show evaluation badge only to examiners
    wrapper.classList.remove('is-submitted');
    if (isMatch) {
      wrapper.classList.remove('is-wrong');
      wrapper.classList.add('is-correct');
      if (badge) {
        badge.textContent = `✅ ถูกต้อง! (+${score} คะแนน)`;
        badge.className = 'blank-status-badge is-correct';
        badge.style.display = 'inline-flex';
      }
    } else {
      wrapper.classList.remove('is-correct');
      wrapper.classList.add('is-wrong');
      if (badge) {
        badge.textContent = '❌ ยังไม่ถูกต้อง';
        badge.className = 'blank-status-badge is-wrong';
        badge.style.display = 'inline-flex';
      }
    }
  } else {
    // For examinees / candidates: DO NOT disclose right or wrong!
    // Show clean, neutral submission confirmation badge only
    wrapper.classList.remove('is-correct', 'is-wrong');
    wrapper.classList.add('is-submitted');
    if (badge) {
      badge.textContent = '✓ ส่งคำตอบแล้ว';
      badge.className = 'blank-status-badge is-submitted';
      badge.style.display = 'inline-flex';
    }
  }

  // Dispatch immediate sync to Firebase
  window.dispatchEvent(new CustomEvent('interactiveBlankChanged', {
    detail: {
      tag,
      value: inputEl.value,
      wrapper,
      isMatch,
      immediate: true
    }
  }));
}

function autoCheckLinkedChecklistItem(tag, shouldCheck = true) {
  if (!tag) return;
  const rawTag = tag.replace(/^#/, '').trim();
  const numOnly = rawTag.replace(/^ข้อ\s{0,}/, '').trim(); // e.g. "1.1"
  if (!numOnly) return;
  const fullTextTag = rawTag.startsWith('ข้อ') ? rawTag : `ข้อ ${numOnly}`;

  // Escape special regex characters in numOnly
  const escapedNum = numOnly.replace(/([.\\+*?^$[\](){}|])/g, '\\$1');
  // Match number preceded by start of string, whitespace, (, [, or ข้อ
  // and followed by colon, whitespace, ), ], end-of-string, or dot not followed by a digit
  const boundaryRegex = new RegExp('(?:^|[\\s(\\[]|ข้อ\\s{0,})' + escapedNum + '(?=[:\\s)\\]]|(?:\\.(?!\\d))|$)', 'i');

  const items = document.querySelectorAll('.checklist-item');
  items.forEach(item => {
    const itemText = item.textContent || '';
    const itemDataTag = (item.getAttribute('data-tag') || '').trim();

    const tagMatchesAttr = Boolean(
      itemDataTag && (
        itemDataTag === numOnly ||
        itemDataTag === fullTextTag ||
        itemDataTag.replace(/^ข้อ\s{0,}/, '') === numOnly
      )
    );
    const hasTagMatch = tagMatchesAttr || boundaryRegex.test(itemText.trim());

    if (hasTagMatch) {
      const isAlreadyChecked = item.classList.contains('checked');
      if (shouldCheck && !isAlreadyChecked) {
        item.classList.add('auto-checked');
        item.click();
      } else if (!shouldCheck && isAlreadyChecked && item.classList.contains('auto-checked')) {
        item.classList.remove('auto-checked');
        item.click();
      }
    }
  });

  // Also if in exam simulation with hidden checklist: sync SimState.studentScores in real time
  if (typeof SimState !== 'undefined' && SimState.currentStationIndex != null && SimState.stations) {
    const st = SimState.stations[SimState.currentStationIndex];
    if (st && st.case && Array.isArray(st.case.checklist)) {
      const sNum = st.stationNumber;
      if (!SimState.studentScores) SimState.studentScores = {};
      if (!SimState.studentScores[sNum]) SimState.studentScores[sNum] = [];
      const checkedArr = SimState.studentScores[sNum];

      const matched = st.case.checklist.find(it => {
        const itTag = (it.tag || '').replace(/^ข้อ\s*/, '').trim();
        if (itTag && (itTag === numOnly || itTag === tag)) return true;
        return boundaryRegex.test((it.text || '').trim());
      });

      if (matched) {
        const idx = checkedArr.indexOf(matched.id);
        if (shouldCheck && idx === -1) {
          checkedArr.push(matched.id);
          if (typeof updateExamProgressUI === 'function') updateExamProgressUI(sNum, st.case);
        } else if (!shouldCheck && idx > -1) {
          checkedArr.splice(idx, 1);
          if (typeof updateExamProgressUI === 'function') updateExamProgressUI(sNum, st.case);
        }
      }
    }
  }
}

function checkAllInteractiveBlanks() {
  const wrappers = document.querySelectorAll('.interactive-blank-wrapper');
  wrappers.forEach(w => checkSingleInteractiveBlank(w));
}

// Global exports
window.encodeFirebaseKey = encodeFirebaseKey;
window.decodeFirebaseKey = decodeFirebaseKey;
window.normalizeAnswerText = normalizeAnswerText;
window.autoCheckLinkedChecklistItem = autoCheckLinkedChecklistItem;
window.renderInteractiveBlanks = renderInteractiveBlanks;
window.checkSingleInteractiveBlank = checkSingleInteractiveBlank;
window.checkAllInteractiveBlanks = checkAllInteractiveBlanks;
window.handleInteractiveBlankInput = handleInteractiveBlankInput;


// ──────────────────────────────────────────────────────────────
// 🧭 MOBILE FLOATING DRAWER NAVIGATION CONTROLLER
// ──────────────────────────────────────────────────────────────
function initMobileNavigation() {
  if (document.getElementById('mobile-nav-drawer')) return;

  const overlay = document.createElement('div');
  overlay.id = 'mobile-nav-overlay';
  overlay.className = 'mobile-nav-drawer-overlay';
  overlay.onclick = () => closeMobileNav();

  const currentPath = window.location.pathname.split('/').pop() || 'index.html';

  const drawer = document.createElement('div');
  drawer.id = 'mobile-nav-drawer';
  drawer.className = 'mobile-nav-drawer';
  drawer.innerHTML = `
    <div class="mobile-drawer-header">
      <div class="mobile-drawer-title">
        <span>🥼</span>
        <span>RxCU OSPE Hub</span>
      </div>
      <button type="button" class="mobile-drawer-close" onclick="closeMobileNav()" title="ปิดเมนู (Esc)">✕</button>
    </div>
    <div class="mobile-drawer-nav-list">
      <a href="index.html" onclick="closeMobileNav()" class="mobile-drawer-item ${currentPath === 'index.html' || currentPath === '' ? 'active' : ''}">
        <span class="mobile-drawer-icon">🏠</span>
        <span>หน้าแรก</span>
      </a>
      <a href="case-library.html" onclick="closeMobileNav()" class="mobile-drawer-item ${currentPath === 'case-library.html' ? 'active' : ''}">
        <span class="mobile-drawer-icon">📚</span>
        <span>คลังเคสข้อสอบ</span>
      </a>
      <a href="exam-simulation.html" onclick="closeMobileNav()" class="mobile-drawer-item ${currentPath === 'exam-simulation.html' ? 'active' : ''}">
        <span class="mobile-drawer-icon">🎯</span>
        <span>ซ้อมสอบ 16 สถานี</span>
      </a>
      <a href="video-library.html" onclick="closeMobileNav()" class="mobile-drawer-item ${currentPath === 'video-library.html' ? 'active' : ''}">
        <span class="mobile-drawer-icon">🎬</span>
        <span>คลิปเทคนิค (Product & Clinic)</span>
      </a>
      <a href="handbook-library.html" onclick="closeMobileNav()" class="mobile-drawer-item ${currentPath === 'handbook-library.html' ? 'active' : ''}">
        <span class="mobile-drawer-icon">📖</span>
        <span>คู่มือทักษะสภาฯ</span>
      </a>
    </div>
    <div style="margin-top: auto; padding-top: 1rem; border-top: 1px solid var(--border); font-size: 0.76rem; color: var(--text-muted); text-align: center;">
      RxCU PLE-CC2 Practice Hub 2569
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(drawer);

  // Bind Escape key listener to close drawer
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMobileNav();
  });

  // Inject Hamburger button to topbar-right if not present
  const topbarRight = document.querySelector('.topbar-right');
  if (topbarRight && !document.getElementById('mobile-nav-toggle-btn')) {
    const hamburger = document.createElement('button');
    hamburger.type = 'button';
    hamburger.id = 'mobile-nav-toggle-btn';
    hamburger.className = 'mobile-nav-toggle-btn';
    hamburger.title = 'เปิดเมนูนำทาง';
    hamburger.onclick = () => openMobileNav();
    hamburger.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`;
    topbarRight.appendChild(hamburger);
  }
}

function openMobileNav() {
  const overlay = document.getElementById('mobile-nav-overlay');
  const drawer = document.getElementById('mobile-nav-drawer');
  if (overlay) overlay.classList.add('show');
  if (drawer) drawer.classList.add('show');
  document.body.style.overflow = 'hidden';
}

function closeMobileNav() {
  const overlay = document.getElementById('mobile-nav-overlay');
  const drawer = document.getElementById('mobile-nav-drawer');
  if (overlay) overlay.classList.remove('show');
  if (drawer) drawer.classList.remove('show');
  document.body.style.overflow = '';
}

window.initMobileNavigation = initMobileNavigation;
window.openMobileNav = openMobileNav;
window.closeMobileNav = closeMobileNav;


/**
 * ──────────────────────────────────────────────────────────────
 * Station Document Viewer & Google Drive PDF Reader Module
 * File component of: app.js
 * ──────────────────────────────────────────────────────────────
 * Provides smooth, non-intrusive attachment viewing for OSPE stations:
 * - Google Drive PDF / Docs / Sheets / Slides preview in clean embed
 * - Direct PDF link preview
 * - Image zoom / pan / flip viewer
 * - Multi-attachment stepper (< 1 / N >) and tab bar
 * - Dockable Side Drawer (split-screen) — keeps 4-min station timer & scenario 100% visible
 * - Floating action pill for quick re-open / minimize
 * - Fully deterministic attachment numbering (explicit [เอกสารแนบ N: ...] priority, then top-to-bottom sequence)
 * - Safe fallback and print layout
 */

const StationDocViewer = (function() {
  'use strict';

  // Internal state
  let _activeCase = null;
  let _allAttachments = [];
  let _attachments = [];
  let _accessState = {
    isExaminer: false,
    unlockedSections: { patient: false, equipment: false },
    unlockedItems: {}
  };
  let _currentIndex = 0;
  let _isOpen = false;
  let _isExpanded = false;
  let _isFullscreen = false;

  // Image pan & zoom state
  let _imgScale = 1;
  let _imgTranslateX = 0;
  let _imgTranslateY = 0;
  let _isImgDragging = false;
  let _dragStartX = 0;
  let _dragStartY = 0;

  // DOM References (cached on init)
  let _pillEl = null;
  let _drawerEl = null;
  let _tabsContainer = null;
  let _activeTitleEl = null;
  let _stepperTextEl = null;
  let _extLinkEl = null;
  let _loadingOverlay = null;
  let _iframeWrapper = null;
  let _iframeEl = null;
  let _imageWrapper = null;
  let _imgEl = null;
  let _imageViewport = null;
  let _fallbackWrapper = null;
  let _fallbackTextEl = null;
  let _fallbackBtnEl = null;

  function extractDriveId(url) {
    if (!url || typeof url !== 'string') return null;
    const m = url.match(/(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=|(?:document|spreadsheets|presentation)\/d\/)([a-zA-Z0-9_-]+)/i);
    return m ? m[1] : null;
  }

  function extractGoogleDrivePreviewUrl(url) {
    if (!url) return '';
    const fileId = extractDriveId(url);
    if (!fileId) return url;
    if (url.includes('/document/d/')) {
      return `https://docs.google.com/document/d/${fileId}/preview`;
    }
    if (url.includes('/spreadsheets/d/')) {
      return `https://docs.google.com/spreadsheets/d/${fileId}/preview`;
    }
    if (url.includes('/presentation/d/')) {
      return `https://docs.google.com/presentation/d/${fileId}/preview`;
    }
    return `https://drive.google.com/file/d/${fileId}/preview`;
  }

  function extractCleanDriveViewUrl(url) {
    const fileId = extractDriveId(url);
    if (!fileId) return url;
    return `https://drive.google.com/file/d/${fileId}/view`;
  }

  /**
   * Parse station attachments from a case object or HTML strings.
   * Priority ordering:
   * 1. Explicit numbering in [เอกสารแนบ N: ...] or 1. เอกสารแนบ: ...
   * 2. Top-to-bottom document order
   */
  function extractAttachmentsFromCase(caseObj) {
    if (!caseObj) return [];
    const attachments = [];
    const seenUrls = new Set();

    const eqGated = (typeof isEquipmentGated === 'function')
      ? isEquipmentGated(caseObj)
      : Boolean(caseObj.equipmentGated || (caseObj.equipmentHtml && /(?:สิ่งที่มีให้ในสถานี|สิ่งที่มีให้)\s*\(\s*ส่งโดยผู้ประเมิน\s*\)/.test(caseObj.equipmentHtml)));
    const patGated = (typeof isPatientInfoGated === 'function')
      ? isPatientInfoGated(caseObj)
      : Boolean(caseObj.patientInfoGated || (caseObj.patientInfoHtml && /ข้อมูลผู้ป่วย\s*\(\s*ส่งโดยผู้ประเมิน\s*\)/.test(caseObj.patientInfoHtml)));

    const sections = [
      { key: 'equipment', html: caseObj.equipmentHtml || '', gated: eqGated },
      { key: 'patient', html: caseObj.patientInfoHtml || '', gated: patGated },
      { key: 'scenario', html: caseObj.contentHtml || (caseObj.scenario ? `<p>${caseObj.scenario}</p>` : ''), gated: false }
    ];

    sections.forEach(sec => {
      if (!sec.html || typeof sec.html !== 'string') return;

      const tagRe = /(?:\[\s*เอกสารแนบ\s*(\d+)?\s*(?:[:：\-–—]\s*)?([^\]]+)\]|\(\s*เอกสารแนบ\s*(\d+)?\s*(?:[:：\-–—]\s*)?((?:[^()]|\([^()]*\))+)\))/i;
      const listRe = /(?:^|\n)\s*(\d+)[\.\)]\s*(?:เอกสารแนบ|เอกสารประกอบ|ภาพประกอบ|Attachment)\s*(?:[:：\-–—]\s*)?([^<\n\r]+)/i;
      const linkRe = /<a[^>]*href=["']([^"']*(?:drive\.google\.com|docs\.google\.com|\.pdf)[^"']*)["'][^>]*>(?:<[^>]+>)*([\s\S]*?)(?:<\/[^>]+>)*<\/a>/gi;

      // Pre-build DOM and detect gated sub-items via prepareGatedSectionDom so ALL passes know exact gatedKey
      const tempDiv = (typeof document !== 'undefined') ? document.createElement('div') : null;
      const gatedUrlMap = new Map();
      const registerGatedRef = (rawRef, gKey) => {
        if (!rawRef || !gKey) return;
        const trimmed = String(rawRef).trim();
        gatedUrlMap.set(trimmed, gKey);
        const dId = extractDriveId(trimmed);
        if (dId) gatedUrlMap.set('drive:' + dId, gKey);
      };
      const lookupGatedKey = (rawRef) => {
        if (!rawRef) return null;
        const trimmed = String(rawRef).trim();
        if (gatedUrlMap.has(trimmed)) return gatedUrlMap.get(trimmed);
        const dId = extractDriveId(trimmed);
        if (dId && gatedUrlMap.has('drive:' + dId)) return gatedUrlMap.get('drive:' + dId);
        return null;
      };

      if (tempDiv) {
        tempDiv.innerHTML = sec.html;
        if (sec.key !== 'scenario' && typeof window !== 'undefined' && typeof window.prepareGatedSectionDom === 'function') {
          window.prepareGatedSectionDom(tempDiv, sec.key);
        }
        const gatedSubEls = Array.from(tempDiv.querySelectorAll('.gated-sub-item'));
        gatedSubEls.forEach((subEl, subIdx) => {
          const gKey = subEl.getAttribute('data-gated-key') || (sec.key + '_item_' + subIdx);
          subEl.querySelectorAll('a').forEach(a => registerGatedRef(a.getAttribute('href'), gKey));
          subEl.querySelectorAll('img').forEach(img => registerGatedRef(img.getAttribute('src'), gKey));
          const subText = subEl.textContent || '';
          const subRawLinks = subText.matchAll(/https?:\/\/(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=|(?:document|spreadsheets|presentation)\/d\/)[a-zA-Z0-9_-]+[^\s"'>]*/gi);
          for (const srm of subRawLinks) {
            registerGatedRef(srm[0], gKey);
          }
        });
      }

      // 1. Scan chunk-by-chunk split by [เอกสารแนบ or (เอกสารแนบ to isolate multiple attachments in the same paragraph
      const chunks = sec.html.split(/(?=[\[\(]\s*เอกสารแนบ)/i);

      chunks.forEach((chunk, chunkIdx) => {
        const tagMatch = chunk.match(tagRe);
        const listMatch = chunk.match(listRe);
        let chunkNum = null;
        let chunkTitle = '';

        if (tagMatch) {
          const rawNum = tagMatch[1] || tagMatch[3];
          if (rawNum) chunkNum = parseInt(rawNum, 10);
          chunkTitle = (tagMatch[2] || tagMatch[4] || '').trim();
        } else if (listMatch) {
          chunkNum = parseInt(listMatch[1], 10);
          chunkTitle = (listMatch[2] || '').trim();
        }

        let lm;
        const lRe = new RegExp(linkRe.source, 'gi');
        while ((lm = lRe.exec(chunk)) !== null) {
          const href = lm[1].trim();
          const driveId = extractDriveId(href);
          const isPdf = /\.pdf(?:\?|$)/i.test(href);
          if (!driveId && !isPdf) continue;

          if (seenUrls.has(href)) continue;
          seenUrls.add(href);

          const linkText = lm[2].replace(/<[^>]+>/g, '').trim();
          let title = chunkTitle;
          if (!title && linkText && !linkText.startsWith('http') && !linkText.startsWith('www.') && !linkText.includes('drive.google.com')) {
            title = linkText;
          }
          if (!title) {
            title = chunkNum ? `เอกสารแนบ ${chunkNum}` : 'เอกสารแนบ';
          }

          const gatedKey = lookupGatedKey(href);
          const isGated = Boolean(sec.gated || gatedKey);
          const previewUrl = driveId ? extractGoogleDrivePreviewUrl(href) : href;
          const cleanUrl = driveId ? extractCleanDriveViewUrl(href) : href;

          attachments.push({
            id: 'att_' + attachments.length,
            num: chunkNum,
            title: title,
            type: driveId ? 'drive-pdf' : 'direct-pdf',
            url: cleanUrl,
            previewUrl: previewUrl,
            section: sec.key,
            isGated: isGated,
            isUnlocked: !isGated,
            gatedKey: gatedKey
          });
        }
      });

      // 2. Fallback scan for any anchors not caught in attachment chunks
      if (tempDiv) {
        const anchors = Array.from(tempDiv.querySelectorAll('a'));
        anchors.forEach(a => {
          const href = (a.getAttribute('href') || '').trim();
          const driveId = extractDriveId(href);
          const isPdf = /\.pdf(?:\?|$)/i.test(href);
          if (!driveId && !isPdf) return;

          if (seenUrls.has(href)) return;
          seenUrls.add(href);

          let parentEl = a.closest('p, li, div') || a;
          let pText = (parentEl.textContent || '').trim();

          let num = null;
          let title = '';

          const tagMatch = pText.match(tagRe);
          const listMatch = pText.match(listRe);

          if (tagMatch) {
            const rawNum = tagMatch[1] || tagMatch[3];
            if (rawNum) num = parseInt(rawNum, 10);
            title = (tagMatch[2] || tagMatch[4] || '').trim();
          } else if (listMatch) {
            num = parseInt(listMatch[1], 10);
            title = (listMatch[2] || '').trim();
          }

          if (!title) {
            const aTxt = (a.textContent || '').trim();
            if (aTxt && !aTxt.startsWith('http') && !aTxt.startsWith('www.') && !aTxt.includes('drive.google.com')) {
              title = aTxt;
            }
          }

          const gatedParent = a.closest('.gated-sub-item');
          const gatedKey = (gatedParent ? gatedParent.getAttribute('data-gated-key') : null) || lookupGatedKey(href);
          const isGated = Boolean(sec.gated || gatedParent || gatedKey);

          const previewUrl = driveId ? extractGoogleDrivePreviewUrl(href) : href;
          const cleanUrl = driveId ? extractCleanDriveViewUrl(href) : href;

          attachments.push({
            id: 'att_' + attachments.length,
            num: num,
            title: title || (num ? `เอกสารแนบ ${num}` : 'เอกสารแนบ'),
            type: driveId ? 'drive-pdf' : 'direct-pdf',
            url: cleanUrl,
            previewUrl: previewUrl,
            section: sec.key,
            isGated: isGated,
            isUnlocked: !isGated,
            gatedKey: gatedKey
          });
        });

        // 3. Scan raw text Drive links not wrapped in <a>
        const rawText = tempDiv.textContent || '';
        const rawMatches = rawText.matchAll(/https?:\/\/(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=|(?:document|spreadsheets|presentation)\/d\/)[a-zA-Z0-9_-]+[^\s"'>]*/gi);
        for (const rm of rawMatches) {
          const rawUrl = rm[0].trim();
          if (seenUrls.has(rawUrl)) continue;
          seenUrls.add(rawUrl);

          const idx = rawText.indexOf(rawUrl);
          const beforeContext = rawText.substring(Math.max(0, idx - 140), idx);
          const tagMatch = beforeContext.match(/\[\s*เอกสารแนบ\s*(\d+)?\s*(?:[:：\-–—]\s*)?([^\]]+)?\]/i);
          let num = null;
          let title = '';
          if (tagMatch) {
            if (tagMatch[1]) num = parseInt(tagMatch[1], 10);
            title = (tagMatch[2] || '').trim();
          }

          const gatedKey = lookupGatedKey(rawUrl);
          const isGated = Boolean(sec.gated || gatedKey);

          attachments.push({
            id: 'att_' + attachments.length,
            num: num,
            title: title,
            type: 'drive-pdf',
            url: extractCleanDriveViewUrl(rawUrl),
            previewUrl: extractGoogleDrivePreviewUrl(rawUrl),
            section: sec.key,
            isGated: isGated,
            isUnlocked: !isGated,
            gatedKey: gatedKey
          });
        }

        // 4. Scan images
        const imgs = Array.from(tempDiv.querySelectorAll('img'));
        imgs.forEach((img, i) => {
          const src = (img.getAttribute('src') || '').trim();
          if (!src || src.startsWith('about:') || seenUrls.has(src)) return;
          seenUrls.add(src);

          let title = (img.getAttribute('title') || img.getAttribute('alt') || '').trim();
          if (!title || title === 'รูปภาพประกอบเคส') {
            const parentEl = img.closest('p, div, li');
            const pText = parentEl ? (parentEl.textContent || '').trim() : '';
            const tagMatch = pText.match(/\[\s*เอกสารแนบ\s*(\d+)?\s*(?:[:：\-–—]\s*)?([^\]]+)?\]/i);
            if (tagMatch && tagMatch[2]) {
              title = tagMatch[2].trim();
            } else {
              title = `ภาพประกอบที่ ${i + 1}`;
            }
          }

          const gatedParent = img.closest('.gated-sub-item');
          const gatedKey = (gatedParent ? gatedParent.getAttribute('data-gated-key') : null) || lookupGatedKey(src);
          const isGated = Boolean(sec.gated || gatedParent || gatedKey);

          attachments.push({
            id: 'att_' + attachments.length,
            num: null,
            title: title,
            type: 'image',
            url: src,
            previewUrl: src,
            section: sec.key,
            isGated: isGated,
            isUnlocked: !isGated,
            gatedKey: gatedKey
          });
        });
      }
    });

    // Deterministic numbering resolution
    let nextSeq = 1;
    const usedNums = new Set(attachments.map(a => a.num).filter(n => n !== null));
    attachments.forEach(att => {
      if (att.num === null) {
        while (usedNums.has(nextSeq)) nextSeq++;
        att.num = nextSeq;
        usedNums.add(nextSeq);
      }
      if (!att.title) {
        att.title = (att.type === 'image') ? `ภาพประกอบที่ ${att.num}` : `เอกสารแนบ ${att.num}`;
      }
    });

    // Sort by final assigned num
    attachments.sort((a, b) => a.num - b.num);
    return attachments;
  }

  /**
   * Format content HTML: replaces Drive links and [เอกสารแนบ N: ...] tags
   * with clickable, sleek `.station-doc-card` widgets (with dual choices) + `.station-doc-print-card` with QR.
   */
  function formatContentHtml(rawHtml, caseId = '', sectionKey = 'equipment') {
    if (!rawHtml || typeof rawHtml !== 'string') return '';

    // 1. Clean out [ไม่สามารถแสดงรูปภาพได้: ...] error spans and empty anchors
    let cleaned = rawHtml.replace(/<span class="image-error"[^>]*>\[.*?\]<\/span>/gi, '');

    const tagRe = /(?:\[\s*เอกสารแนบ\s*(\d+)?\s*(?:[:：\-–—]\s*)?([^\]]+)\]|\(\s*เอกสารแนบ\s*(\d+)?\s*(?:[:：\-–—]\s*)?((?:[^()]|\([^()]*\))+)\))/i;
    const linkRe = /<a[^>]*href=["']([^"']*(?:drive\.google\.com|docs\.google\.com|\.pdf)[^"']*)["'][^>]*>(?:<[^>]+>)*([\s\S]*?)(?:<\/[^>]+>)*<\/a>/gi;

    if (!tagRe.test(cleaned)) {
      return cleaned;
    }

    // Split content by attachment markers ([เอกสารแนบ or (เอกสารแนบ) to support multiple attachments in one line
    const chunks = cleaned.split(/(?=[\[\(]\s*เอกสารแนบ)/i);
    let out = [];

    chunks.forEach((chunk, idx) => {
      const tagMatch = chunk.match(tagRe);
      if (!tagMatch) {
        // Plain text or tags before first attachment
        const plain = chunk.replace(/<[^>]+>/g, '').trim();
        if (plain) {
          out.push(chunk);
        }
        return;
      }

      const num = tagMatch[1] || tagMatch[3] || String(idx + 1);
      const tagTitle = (tagMatch[2] || tagMatch[4] || '').trim();

      // Find links in this chunk
      const links = [];
      let lm;
      const lRe = new RegExp(linkRe.source, 'gi');
      while ((lm = lRe.exec(chunk)) !== null) {
        links.push({
          url: lm[1].trim(),
          text: lm[2].replace(/<[^>]+>/g, '').trim()
        });
      }

      if (links.length === 0) {
        const bareRe = /(https?:\/\/(?:drive\.google\.com|docs\.google\.com)[^\s<"'\)]+)/gi;
        let bm;
        while ((bm = bareRe.exec(chunk)) !== null) {
          links.push({
            url: bm[1].trim(),
            text: ''
          });
        }
      }

      if (links.length === 0) {
        out.push(chunk);
        return;
      }

      // Pick best link (one that has text or the last one)
      let chosen = links[links.length - 1];
      for (const l of links) {
        if (l.text && !l.text.startsWith('http') && !l.text.startsWith('www.')) {
          chosen = l;
          break;
        }
      }

      const driveId = extractDriveId(chosen.url);
      const cleanUrl = driveId ? extractCleanDriveViewUrl(chosen.url) : chosen.url;
      const title = tagTitle || chosen.text || `เอกสารแนบ ${num}`;
      const typeLabel = driveId ? 'Google Drive PDF' : 'PDF Document';
      const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=110x110&margin=2&data=${encodeURIComponent(cleanUrl)}`;

      out.push(`<div class="station-doc-card no-print" onclick="window.StationDocViewer && window.StationDocViewer.openByUrl('${cleanUrl}')" title="คลิกเพื่อเปิดอ่านแบบแบ่งจอในหน้านี้"><div class="station-doc-card-icon-wrap" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></div><div class="station-doc-card-main"><div class="station-doc-card-header-row"><span class="station-doc-card-badge">เอกสารแนบ ${num}</span><span class="station-doc-card-title">${title}</span></div><div class="station-doc-card-meta"><span>${typeLabel}</span><span>•</span><span>เปิดอ่านแบ่งจอ หรือเปิดแท็บใหม่</span></div></div><div class="station-doc-card-actions"><button type="button" class="station-doc-card-btn station-doc-card-btn-primary" onclick="event.stopPropagation(); window.StationDocViewer && window.StationDocViewer.openByUrl('${cleanUrl}')" title="เปิดอ่านแบบแบ่งจอ (ไม่บังตัวจับเวลา 4 นาที)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg><span>เปิดอ่าน</span></button><a href="${cleanUrl}" target="_blank" rel="noopener noreferrer" class="station-doc-card-btn station-doc-card-btn-secondary doc-ext-link" onclick="event.stopPropagation();" title="เปิดดูใน Google Drive แท็บใหม่ ↗"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg><span>แท็บใหม่ ↗</span></a></div></div><a href="${cleanUrl}" target="_blank" rel="noopener noreferrer" class="station-doc-print-card print-only" title="คลิกเพื่อเปิดดูเอกสารฉบับเต็มบน Google Drive: ${title}"><div class="station-doc-print-main"><div class="station-doc-print-badge">เอกสารแนบ ${num} (คลิกเพื่อเปิดดูฉบับเต็มบน Google Drive) ↗</div><div class="station-doc-print-title">${title}</div><div class="station-doc-print-url">ลิงก์ตรง: ${cleanUrl}</div><div class="station-doc-print-hint">หากเปิดใน PDF สามารถคลิกที่กล่องนี้ได้ทันที หรือสแกน QR Code บนมือถือ</div></div><div class="station-doc-print-qr-wrap"><img src="${qrUrl}" class="station-doc-print-qr" alt="QR Code"><div class="station-doc-print-qr-label">สแกนเปิดบนมือถือ</div></div></a>`);
    });

    return out.join('');
  }

  /**
   * Build drawer and floating pill UI elements if not already present in DOM.
   */
  function ensureDomElements() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('station-doc-viewer-drawer')) {
      _cacheDomRefs();
      return;
    }

    // 1. Floating Action Pill
    const pill = document.createElement('div');
    pill.id = 'station-doc-floating-pill';
    pill.className = 'station-doc-pill no-print';
    pill.style.display = 'none';
    pill.setAttribute('title', 'เปิดดูเอกสารแนบประจำสถานี');
    pill.innerHTML = `
      <div class="doc-pill-icon-wrap">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
          <line x1="16" y1="13" x2="8" y2="13"></line>
          <line x1="16" y1="17" x2="8" y2="17"></line>
        </svg>
      </div>
      <div class="doc-pill-text-wrap">
        <span class="doc-pill-label">เอกสารแนบ</span>
        <span class="doc-pill-badge" id="doc-pill-badge-count">0</span>
      </div>
    `;
    pill.onclick = () => toggle();
    document.body.appendChild(pill);

    // 2. Dockable Side Drawer
    const drawer = document.createElement('aside');
    drawer.id = 'station-doc-viewer-drawer';
    drawer.className = 'station-doc-drawer no-print';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-label', 'ตัวอ่านเอกสารประจำสถานี');
    drawer.innerHTML = `
      <div class="doc-drawer-header">
        <div class="doc-drawer-header-top">
          <div class="doc-drawer-title-group">
            <span style="font-size:1.1rem;">📄</span>
            <span class="doc-drawer-title" id="doc-drawer-active-title">เอกสารแนบ</span>
            <span class="doc-drawer-stepper-badge" id="doc-drawer-stepper-text">1 / 1</span>
            <span class="mini-timer-mirror" id="doc-drawer-mini-timer" style="display:none;" aria-live="off">04:00</span>
          </div>
          <div class="doc-drawer-actions">
            <button type="button" class="doc-drawer-btn" id="doc-drawer-prev-btn" title="เอกสารก่อนหน้า (◀)">◀</button>
            <button type="button" class="doc-drawer-btn" id="doc-drawer-next-btn" title="เอกสารถัดไป (▶)">▶</button>
            <a id="doc-drawer-ext-link" href="#" target="_blank" rel="noopener noreferrer" class="doc-drawer-btn" title="เปิดดูในแท็บใหม่ ↗">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              <span style="margin-left:3px;">แท็บใหม่ ↗</span>
            </a>
            <button type="button" class="doc-drawer-btn" id="doc-drawer-expand-btn" title="ขยายความกว้าง">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
            </button>
            <button type="button" class="doc-drawer-btn" id="doc-drawer-minimize-btn" title="ย่อเป็นปุ่มลอย (พับเก็บ)">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </button>
            <button type="button" class="doc-drawer-btn doc-drawer-close-btn" id="doc-drawer-close-btn" title="ปิด (✕)">✕</button>
          </div>
        </div>
        <div class="doc-drawer-tabs-wrapper" id="doc-drawer-tabs-container"></div>
      </div>
      <div class="doc-drawer-body" id="doc-drawer-body">
        <div id="doc-drawer-loading" class="doc-drawer-loading" style="display:none;">
          <div class="doc-drawer-spinner"></div>
          <span>กำลังโหลดเอกสาร...</span>
        </div>
        <div id="doc-iframe-wrapper" class="doc-iframe-wrapper" style="display:none;">
          <iframe id="doc-drawer-iframe" src="about:blank" title="Station Document Preview" allow="autoplay; fullscreen" loading="lazy"></iframe>
        </div>
        <div id="doc-image-wrapper" class="doc-image-wrapper" style="display:none;">
          <div class="doc-image-toolbar">
            <button type="button" class="doc-img-tb-btn" id="doc-zoom-in-btn" title="ขยายภาพ (Zoom In)">🔍+</button>
            <button type="button" class="doc-img-tb-btn" id="doc-zoom-out-btn" title="ย่อภาพ (Zoom Out)">🔍-</button>
            <button type="button" class="doc-img-tb-btn" id="doc-zoom-reset-btn" title="ขนาดปกติ">↺ ขนาดปกติ</button>
            <span class="doc-img-hint">💡 หมุนลูกกลิ้งเมาส์เพื่อย่อ-ขยาย หรือลากเพื่อเลื่อนดูภาพ</span>
          </div>
          <div class="doc-image-viewport" id="doc-image-viewport">
            <img id="doc-drawer-img" src="" alt="Station Document Attachment" draggable="false">
          </div>
        </div>
        <div id="doc-fallback-wrapper" class="doc-fallback-wrapper" style="display:none;">
          <div class="doc-fallback-icon">📄</div>
          <div class="doc-fallback-text" id="doc-fallback-text">ไม่พบเอกสารแนบในสถานีนี้</div>
          <a id="doc-fallback-btn" href="#" target="_blank" rel="noopener noreferrer" class="doc-fallback-link-btn" style="display:none;">เปิดดูผ่านลิงก์ภายนอก ↗</a>
        </div>
      </div>
      <div class="doc-drawer-footer">
        <span>💡 ใช้ปุ่มลูกศร ◀ ▶ เพื่อสลับเอกสาร | กด [Esc] หรือปุ่มย่อเพื่อพับเก็บ</span>
      </div>
    `;
    document.body.appendChild(drawer);

    _cacheDomRefs();
    _bindEvents();
  }

  function _cacheDomRefs() {
    _pillEl = document.getElementById('station-doc-floating-pill');
    _drawerEl = document.getElementById('station-doc-viewer-drawer');
    _tabsContainer = document.getElementById('doc-drawer-tabs-container');
    _activeTitleEl = document.getElementById('doc-drawer-active-title');
    _stepperTextEl = document.getElementById('doc-drawer-stepper-text');
    _extLinkEl = document.getElementById('doc-drawer-ext-link');
    _loadingOverlay = document.getElementById('doc-drawer-loading');
    _iframeWrapper = document.getElementById('doc-iframe-wrapper');
    _iframeEl = document.getElementById('doc-drawer-iframe');
    _imageWrapper = document.getElementById('doc-image-wrapper');
    _imgEl = document.getElementById('doc-drawer-img');
    _imageViewport = document.getElementById('doc-image-viewport');
    _fallbackWrapper = document.getElementById('doc-fallback-wrapper');
    _fallbackTextEl = document.getElementById('doc-fallback-text');
    _fallbackBtnEl = document.getElementById('doc-fallback-btn');
  }

  function _bindEvents() {
    const prevBtn = document.getElementById('doc-drawer-prev-btn');
    const nextBtn = document.getElementById('doc-drawer-next-btn');
    const expandBtn = document.getElementById('doc-drawer-expand-btn');
    const minimizeBtn = document.getElementById('doc-drawer-minimize-btn');
    const closeBtn = document.getElementById('doc-drawer-close-btn');

    if (prevBtn) prevBtn.onclick = () => prev();
    if (nextBtn) nextBtn.onclick = () => next();
    if (expandBtn) expandBtn.onclick = () => toggleExpand();
    if (minimizeBtn) minimizeBtn.onclick = () => minimize();
    if (closeBtn) closeBtn.onclick = () => close();

    const zoomInBtn = document.getElementById('doc-zoom-in-btn');
    const zoomOutBtn = document.getElementById('doc-zoom-out-btn');
    const zoomResetBtn = document.getElementById('doc-zoom-reset-btn');
    if (zoomInBtn) zoomInBtn.onclick = () => zoomImage(0.25);
    if (zoomOutBtn) zoomOutBtn.onclick = () => zoomImage(-0.25);
    if (zoomResetBtn) zoomResetBtn.onclick = () => resetImageTransform();

    // Escape key closes drawer
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && _isOpen) {
        close();
      }
    });

    // Image viewport mousewheel zoom & drag pan
    if (_imageViewport) {
      _imageViewport.addEventListener('wheel', (e) => {
        if (_imageWrapper && _imageWrapper.style.display !== 'none') {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.2 : -0.2;
          zoomImage(delta);
        }
      }, { passive: false });

      _imageViewport.addEventListener('mousedown', (e) => {
        if (e.target !== _imgEl) return;
        e.preventDefault();
        _isImgDragging = true;
        _dragStartX = e.clientX - _imgTranslateX;
        _dragStartY = e.clientY - _imgTranslateY;
        _imageViewport.style.cursor = 'grabbing';
      });

      window.addEventListener('mousemove', (e) => {
        if (!_isImgDragging) return;
        _imgTranslateX = e.clientX - _dragStartX;
        _imgTranslateY = e.clientY - _dragStartY;
        _updateImgTransform();
      });

      window.addEventListener('mouseup', () => {
        _isImgDragging = false;
        if (_imageViewport) _imageViewport.style.cursor = 'grab';
      });

      // Touch drag
      _imageViewport.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) {
          _isImgDragging = true;
          _dragStartX = e.touches[0].clientX - _imgTranslateX;
          _dragStartY = e.touches[0].clientY - _imgTranslateY;
        }
      }, { passive: true });

      _imageViewport.addEventListener('touchmove', (e) => {
        if (!_isImgDragging || e.touches.length !== 1) return;
        _imgTranslateX = e.touches[0].clientX - _dragStartX;
        _imgTranslateY = e.touches[0].clientY - _dragStartY;
        _updateImgTransform();
      }, { passive: true });

      _imageViewport.addEventListener('touchend', () => {
        _isImgDragging = false;
      });
    }

    // Hide iframe loading overlay once iframe finishes loading
    if (_iframeEl) {
      _iframeEl.onload = () => {
        if (_loadingOverlay) _loadingOverlay.style.display = 'none';
      };
    }
  }

  function _updateImgTransform() {
    if (_imgEl) {
      _imgEl.style.transform = `translate(${_imgTranslateX}px, ${_imgTranslateY}px) scale(${_imgScale})`;
    }
  }

  function zoomImage(delta) {
    _imgScale = Math.min(Math.max(0.4, _imgScale + delta), 4.5);
    _updateImgTransform();
  }

  function resetImageTransform() {
    _imgScale = 1;
    _imgTranslateX = 0;
    _imgTranslateY = 0;
    _updateImgTransform();
  }

  function toggleExpand() {
    ensureDomElements();
    if (!_drawerEl) return;
    _isExpanded = !_isExpanded;
    _drawerEl.classList.toggle('expanded', _isExpanded);
  }

  function _isAttachmentVisible(att) {
    if (!att) return false;
    if (_accessState.isExaminer) return true;
    if (!att.isGated) return true;
    const secs = _accessState.unlockedSections || {};
    if (att.section === 'patient' && secs.patient) return true;
    if (att.section === 'equipment' && secs.equipment) return true;
    if (att.gatedKey) {
      const items = _accessState.unlockedItems || {};
      if (items[att.gatedKey]) return true;
      const altKey = att.gatedKey.startsWith('patient_')
        ? att.gatedKey.replace(/^patient_/, 'patientInfo_')
        : att.gatedKey.replace(/^patientInfo_/, 'patient_');
      if (items[altKey]) return true;
    }
    return false;
  }

  function _refreshVisibleAttachments() {
    ensureDomElements();
    const prevActive = _attachments[_currentIndex] || null;
    _attachments = _allAttachments.filter(_isAttachmentVisible);

    if (prevActive) {
      const newIdx = _attachments.findIndex(a => a.id === prevActive.id);
      _currentIndex = newIdx !== -1 ? newIdx : 0;
    } else {
      _currentIndex = 0;
    }

    const count = _attachments.length;
    const badgeEl = document.getElementById('doc-pill-badge-count');
    if (badgeEl) badgeEl.textContent = String(count);

    const menuDocsItem = document.getElementById('menu-station-docs-item');
    const menuDocsBadge = document.getElementById('menu-docs-count-badge');
    if (menuDocsBadge) menuDocsBadge.textContent = String(count);
    if (menuDocsItem) {
      menuDocsItem.style.display = count > 0 ? 'flex' : 'none';
    }

    if (_pillEl) {
      if (menuDocsItem) {
        // Merged into Unified Tools menu; keep separate floating pill hidden
        _pillEl.style.display = 'none';
      } else if (count > 0 && !_isOpen) {
        _pillEl.style.display = 'inline-flex';
      } else {
        _pillEl.style.display = 'none';
      }
    }

    _renderTabs();

    if (_isOpen) {
      if (count > 0) {
        _renderCurrentAttachment();
      } else {
        close();
      }
    }

    return _attachments;
  }

  function setGatedAccess(accessConfig = {}) {
    _accessState = {
      isExaminer: Boolean(accessConfig.isExaminer),
      unlockedSections: {
        patient: Boolean(accessConfig.unlockedSections && (accessConfig.unlockedSections.patient || accessConfig.unlockedSections.patientInfo)),
        equipment: Boolean(accessConfig.unlockedSections && accessConfig.unlockedSections.equipment)
      },
      unlockedItems: Object.assign({}, accessConfig.unlockedItems || {})
    };
    return _refreshVisibleAttachments();
  }

  /**
   * Load a case into StationDocViewer.
   * Parses attachments, applies gated access filtering, and updates floating pill & dropdown.
   */
  function loadCase(caseObj, options = {}) {
    ensureDomElements();
    _activeCase = caseObj;
    _allAttachments = extractAttachmentsFromCase(caseObj);
    _currentIndex = 0;

    if (options && options.access) {
      return setGatedAccess(options.access);
    }
    _accessState = {
      isExaminer: Boolean(options && options.isExaminer),
      unlockedSections: {
        patient: Boolean(options && options.unlockedSections && (options.unlockedSections.patient || options.unlockedSections.patientInfo)),
        equipment: Boolean(options && options.unlockedSections && options.unlockedSections.equipment)
      },
      unlockedItems: Object.assign({}, (options && options.unlockedItems) || {})
    };
    return _refreshVisibleAttachments();
  }

  function _renderTabs() {
    if (!_tabsContainer) return;
    _tabsContainer.innerHTML = '';
    if (_attachments.length <= 1) {
      _tabsContainer.style.display = 'none';
      return;
    }
    _tabsContainer.style.display = 'flex';

    const select = document.createElement('select');
    select.id = 'doc-drawer-select';
    select.className = 'doc-drawer-select';
    select.setAttribute('aria-label', 'เลือกเอกสารแนบ');

    _attachments.forEach((att, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      const icon = att.type === 'image' ? '🖼️' : '📄';
      opt.textContent = `${icon} เอกสารแนบ ${att.num}: ${att.title || 'เอกสาร'}`;
      if (idx === _currentIndex) opt.selected = true;
      select.appendChild(opt);
    });

    select.onchange = () => {
      _currentIndex = parseInt(select.value, 10) || 0;
      _renderCurrentAttachment();
    };
    _tabsContainer.appendChild(select);
  }

  function _renderCurrentAttachment() {
    if (!_attachments || _attachments.length === 0) {
      _showFallback('ไม่พบเอกสารแนบในสถานีนี้');
      return;
    }

    const att = _attachments[_currentIndex] || _attachments[0];

    // Update Header
    if (_activeTitleEl) {
      _activeTitleEl.textContent = `${att.num}. ${att.title || 'เอกสารแนบ'}`;
      _activeTitleEl.title = att.title || '';
    }
    if (_stepperTextEl) {
      _stepperTextEl.textContent = `${_currentIndex + 1} / ${_attachments.length}`;
    }
    if (_extLinkEl) {
      _extLinkEl.href = att.url || att.previewUrl || '#';
    }

    // Sync Dropdown selection
    if (_tabsContainer) {
      const sel = document.getElementById('doc-drawer-select');
      if (sel) sel.value = String(_currentIndex);
    }

    // Render Body according to type
    if (att.type === 'image') {
      if (_iframeWrapper) _iframeWrapper.style.display = 'none';
      if (_fallbackWrapper) _fallbackWrapper.style.display = 'none';
      if (_loadingOverlay) _loadingOverlay.style.display = 'none';
      if (_imageWrapper) {
        _imageWrapper.style.display = 'flex';
        if (_imgEl) _imgEl.src = att.url;
        resetImageTransform();
      }
    } else {
      // PDF or Google Drive embed
      if (_imageWrapper) _imageWrapper.style.display = 'none';
      if (_fallbackWrapper) _fallbackWrapper.style.display = 'none';
      if (_iframeWrapper) {
        _iframeWrapper.style.display = 'flex';
        if (_loadingOverlay) _loadingOverlay.style.display = 'flex';
        if (_iframeEl) {
          if (_iframeEl.src !== att.previewUrl) {
            _iframeEl.src = att.previewUrl;
          } else {
            if (_loadingOverlay) _loadingOverlay.style.display = 'none';
          }
        }
      }
    }
  }

  function _showFallback(msg, extUrl = null) {
    if (_iframeWrapper) _iframeWrapper.style.display = 'none';
    if (_imageWrapper) _imageWrapper.style.display = 'none';
    if (_loadingOverlay) _loadingOverlay.style.display = 'none';
    if (_fallbackWrapper) {
      _fallbackWrapper.style.display = 'flex';
      if (_fallbackTextEl) _fallbackTextEl.textContent = msg;
      if (_fallbackBtnEl) {
        if (extUrl) {
          _fallbackBtnEl.href = extUrl;
          _fallbackBtnEl.style.display = 'inline-flex';
        } else {
          _fallbackBtnEl.style.display = 'none';
        }
      }
    }
  }

  function open(index = 0) {
    ensureDomElements();
    if (_attachments.length === 0) return;
    if (window.Scratchpad && typeof window.Scratchpad.close === 'function') window.Scratchpad.close();
    const chatDrawer = document.getElementById('station-chat-drawer');
    if (chatDrawer && chatDrawer.style.display !== 'none' && typeof window.toggleStationChatDrawer === 'function') {
      window.toggleStationChatDrawer();
    }
    _currentIndex = Math.max(0, Math.min(index, _attachments.length - 1));
    _isOpen = true;

    if (_drawerEl) _drawerEl.classList.add('active');
    if (_pillEl) _pillEl.style.display = 'none';

    _renderTabs();
    _renderCurrentAttachment();
  }

  function close() {
    ensureDomElements();
    _isOpen = false;
    if (_drawerEl) _drawerEl.classList.remove('active');
    const menuDocsItem = document.getElementById('menu-station-docs-item');
    if (_pillEl && !menuDocsItem && _attachments.length > 0) {
      _pillEl.style.display = 'inline-flex';
    }
  }

  function minimize() {
    close();
  }

  function toggle() {
    if (_isOpen) {
      minimize();
    } else {
      open(_currentIndex);
    }
  }

  function next() {
    if (_attachments.length <= 1) return;
    _currentIndex = (_currentIndex + 1) % _attachments.length;
    _renderTabs();
    _renderCurrentAttachment();
  }

  function prev() {
    if (_attachments.length <= 1) return;
    _currentIndex = (_currentIndex - 1 + _attachments.length) % _attachments.length;
    _renderTabs();
    _renderCurrentAttachment();
  }

  function openByUrl(url) {
    if (!url) return;
    const clean = url.trim();
    const cleanDriveId = extractDriveId(clean);
    const matchFn = (a) => a.url === clean || a.previewUrl === clean || (cleanDriveId && extractDriveId(a.url) === cleanDriveId);

    const visibleIdx = _attachments.findIndex(matchFn);
    if (visibleIdx !== -1) {
      open(visibleIdx);
      return;
    }

    // Block opening if this URL belongs to a currently locked gated attachment
    const hiddenLocked = _allAttachments.find(matchFn);
    if (hiddenLocked && !_isAttachmentVisible(hiddenLocked)) {
      return;
    }

    // Dynamic single attachment open (only for non-gated external links)
    const driveId = cleanDriveId;
    const isPdf = /\.pdf(?:\?|$)/i.test(clean);
    const newAtt = {
      id: 'att_dyn',
      num: _attachments.length + 1,
      title: 'เอกสารแนบ',
      type: driveId ? 'drive-pdf' : (isPdf ? 'direct-pdf' : 'image'),
      url: driveId ? extractCleanDriveViewUrl(clean) : clean,
      previewUrl: driveId ? extractGoogleDrivePreviewUrl(clean) : clean,
      isGated: false,
      isUnlocked: true
    };
    _attachments.push(newAtt);
    _currentIndex = _attachments.length - 1;
    open(_currentIndex);
  }

  function openByImageSrc(src) {
    if (!src) return false;
    const idx = _attachments.findIndex(a => a.type === 'image' && a.url === src);
    if (idx !== -1) {
      open(idx);
      return true;
    }
    return false;
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Auto initialize on DOM ready
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => ensureDomElements());
    } else {
      ensureDomElements();
    }
  }

  return {
    init: ensureDomElements,
    loadCase: loadCase,
    setGatedAccess: setGatedAccess,
    extractAttachments: extractAttachmentsFromCase,
    extractAttachmentsFromCase: extractAttachmentsFromCase,
    formatContentHtml: formatContentHtml,
    open: open,
    close: close,
    minimize: minimize,
    toggle: toggle,
    next: next,
    prev: prev,
    openByUrl: openByUrl,
    openByImageSrc: openByImageSrc,
    toggleExpand: toggleExpand,
    zoomImage: zoomImage,
    resetImageTransform: resetImageTransform,
    getAttachments: () => _attachments,
    getAllAttachments: () => _allAttachments,
    getActiveIndex: () => _currentIndex,
    isOpen: () => _isOpen
  };
})();

// Export globally
if (typeof window !== 'undefined') {
  window.StationDocViewer = StationDocViewer;

  window.PleTimerMirror = {
    update(timeStr, remainSec, isRunning) {
      const isUrgent = Boolean(isRunning && remainSec > 0 && remainSec <= 30);
      const isCrit = Boolean(remainSec === 0);
      ['sp-mini-timer', 'doc-drawer-mini-timer'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.style.display = 'inline-flex';
        el.textContent = timeStr || '04:00';
        el.classList.toggle('is-urgent', isUrgent);
        el.classList.toggle('is-zero', isCrit);
      });
      const spPanel = document.getElementById('scratchpad-panel');
      if (spPanel) spPanel.classList.toggle('timer-warning-urgent', isUrgent);
      const docDrawer = document.getElementById('station-doc-viewer-drawer');
      if (docDrawer) docDrawer.classList.toggle('timer-warning-urgent', isUrgent);
      const chatDrawer = document.getElementById('station-chat-drawer');
      if (chatDrawer) chatDrawer.classList.toggle('timer-warning-urgent', isUrgent);
    },
    clear() {
      ['sp-mini-timer', 'doc-drawer-mini-timer'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
          el.style.display = 'none';
          el.classList.remove('is-urgent', 'is-zero');
        }
      });
      const spPanel = document.getElementById('scratchpad-panel');
      if (spPanel) spPanel.classList.remove('timer-warning-urgent');
      const docDrawer = document.getElementById('station-doc-viewer-drawer');
      if (docDrawer) docDrawer.classList.remove('timer-warning-urgent');
      const chatDrawer = document.getElementById('station-chat-drawer');
      if (chatDrawer) chatDrawer.classList.remove('timer-warning-urgent');
    }
  };
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = StationDocViewer;
}


// ──────────────────────────────────────────────────────────────
// RECOMMENDED PRESETS & ADMIN PRESET MANAGER (FIREBASE RTDB SYNC)
// ──────────────────────────────────────────────────────────────
(function () {
  const ADMIN_PRESET_PASSCODE = 'rxcu';
  const PRESET_CACHE_KEY = 'ple_admin_preset_config_v1';
  const PRESET_FB_PATH = 'config/recommended_presets';
  const PRESET_FB_CONFIG = {
    apiKey: "AIzaSyAnhyqwtMeAyDu_aDLW-Qc27F6d3qmJ2YQ",
    authDomain: "realtime-database-11f5e.firebaseapp.com",
    projectId: "realtime-database-11f5e",
    storageBucket: "realtime-database-11f5e.firebasestorage.app",
    messagingSenderId: "431990525852",
    appId: "1:431990525852:web:220c425051890b7c768259",
    databaseURL: "https://realtime-database-11f5e-default-rtdb.firebaseio.com"
  };

  let _fbPresetDb = null;
  let _presetConfig = null;
  let _presetInitialized = false;
  let _adminDraftConfig = null;
  let _adminActivePresetId = null;

  function getFirebasePresetDb() {
    if (_fbPresetDb) return _fbPresetDb;
    try {
      if (typeof firebase !== 'undefined' && typeof firebase.database === 'function') {
        const appInst = (firebase.apps && firebase.apps.length > 0)
          ? firebase.app()
          : firebase.initializeApp(PRESET_FB_CONFIG);
        _fbPresetDb = appInst.database();
        return _fbPresetDb;
      }
    } catch (e) {
      console.warn('[PresetSystem] Firebase init skipped:', e);
    }
    return null;
  }

  function matchBuiltInPresetIds(presetId) {
    const all = Array.isArray(AppState.cases) ? AppState.cases : [];
    if (presetId === 'product_weekly') {
      return all.filter(c => c && (c.category === 'Product' || (c.caseId && c.caseId.startsWith('OSPE-PD'))) && c.source && (c.source.includes('Product') || c.source.includes('PRODUCT') || c.source.includes('Prodct'))).map(c => c.caseId);
    }
    if (presetId === 'clsd') {
      return all.filter(c => c && c.caseId && c.caseId.startsWith('OSPE-CLSD')).map(c => c.caseId);
    }
    if (presetId === 'clsp') {
      return all.filter(c => c && c.caseId && c.caseId.startsWith('OSPE-CLSP')).map(c => c.caseId);
    }
    if (presetId === 'isbar') {
      return all.filter(c => c && (c.source === 'ISBAR' || (c.caseId && c.caseId.includes('ISBAR')))).map(c => c.caseId);
    }
    if (presetId === 'clinic_weekly') {
      return all.filter(c => c && c.source && (
        c.source.includes('ซักประวัติจ่ายยา') ||
        c.source.includes('Clinic Week') ||
        (c.source.includes('Mock Exam 2569') && c.category === 'Clinic') ||
        c.source.includes('RxCU83 Practice')
      )).map(c => c.caseId);
    }
    if (presetId === 'clinic_mock_ab') {
      return all.filter(c => c && (
        (c.source && (c.source.includes('Mock Clinic 2569 RxCU84 Set A') || c.source.includes('Mock Clinic 2569 RxCU84 Set B'))) ||
        (c.caseId && (c.caseId.startsWith('OSPE-CLMA') || c.caseId.startsWith('OSPE-CLMB')))
      )).map(c => c.caseId);
    }
    return [];
  }

  function buildDefaultPresetConfig() {
    return {
      defaultFeaturedId: '',
      updatedAt: 0,
      presets: [
        { id: 'product_weekly', label: '🧪 Weekly Mock ของ Product', visible: true, builtIn: true, caseIds: matchBuiltInPresetIds('product_weekly') },
        { id: 'clsd', label: '💊 เคสสั่งจ่ายยา (CLSD)', visible: true, builtIn: true, caseIds: matchBuiltInPresetIds('clsd') },
        { id: 'clsp', label: '👶 ผู้ป่วยกลุ่มพิเศษ (CLSP)', visible: true, builtIn: true, caseIds: matchBuiltInPresetIds('clsp') },
        { id: 'isbar', label: '📞 สื่อสาร & ส่งต่อแพทย์ (ISBAR)', visible: true, builtIn: true, caseIds: matchBuiltInPresetIds('isbar') },
        { id: 'clinic_weekly', label: '🩺 ซักประวัติจ่ายยา Weekly Mock (Clinic)', visible: true, builtIn: true, caseIds: matchBuiltInPresetIds('clinic_weekly') },
        { id: 'clinic_mock_ab', label: '📋 Mock Exam 2569 Set A & B (Clinic)', visible: true, builtIn: true, caseIds: matchBuiltInPresetIds('clinic_mock_ab') }
      ]
    };
  }

  function normalizePresetConfig(raw) {
    const def = buildDefaultPresetConfig();
    if (!raw || !Array.isArray(raw.presets) || raw.presets.length === 0) return def;
    const normalized = raw.presets.map(p => ({
      id: String(p.id || ('preset_' + Date.now())),
      label: String(p.label || 'ชุดเคสแนะนำ'),
      visible: p.visible !== false,
      builtIn: Boolean(p.builtIn),
      caseIds: Array.isArray(p.caseIds) ? p.caseIds.filter(Boolean) : matchBuiltInPresetIds(p.id)
    }));
    return {
      defaultFeaturedId: raw.defaultFeaturedId || '',
      updatedAt: Number(raw.updatedAt || 0),
      presets: normalized
    };
  }

  function getActivePresetConfig() {
    if (_presetConfig) return _presetConfig;
    try {
      const cached = localStorage.getItem(PRESET_CACHE_KEY);
      if (cached) {
        _presetConfig = normalizePresetConfig(JSON.parse(cached));
        return _presetConfig;
      }
    } catch (e) {}
    _presetConfig = buildDefaultPresetConfig();
    return _presetConfig;
  }

  window.getCaseIdsForPreset = function (presetId) {
    if (!presetId || presetId === 'All') return null;
    const cfg = getActivePresetConfig();
    const found = cfg.presets.find(p => p.id === presetId);
    if (found && Array.isArray(found.caseIds) && found.caseIds.length > 0) {
      return found.caseIds;
    }
    return matchBuiltInPresetIds(presetId);
  };

  window.isCaseInFeaturedPreset = function (caseId) {
    if (!caseId) return false;
    const cfg = getActivePresetConfig();
    if (!cfg.defaultFeaturedId) return false;
    const feat = cfg.presets.find(p => p.id === cfg.defaultFeaturedId);
    if (!feat || !Array.isArray(feat.caseIds)) return false;
    return feat.caseIds.includes(caseId);
  };

  function renderPresetDropdownOptions() {
    const sel = document.getElementById('filter-preset');
    if (!sel) return;
    const cfg = getActivePresetConfig();
    const prevVal = AppState.activeFilters.preset || sel.value || 'All';
    sel.innerHTML = '<option value="All">ทุกเคสทั่วไป (All Cases)</option>';
    cfg.presets.forEach(p => {
      if (p.visible === false) return;
      const opt = document.createElement('option');
      opt.value = p.id;
      const isFeat = cfg.defaultFeaturedId && cfg.defaultFeaturedId === p.id;
      const cnt = Array.isArray(p.caseIds) ? p.caseIds.length : 0;
      opt.textContent = (isFeat ? '⭐ [แนะนำ] ' : '') + p.label + ' (' + cnt + ')';
      sel.appendChild(opt);
    });
    if ([...sel.options].some(o => o.value === prevVal)) {
      sel.value = prevVal;
    } else {
      sel.value = 'All';
      AppState.activeFilters.preset = 'All';
    }
  }
  window.renderPresetDropdownOptions = renderPresetDropdownOptions;

  window.initRecommendedPresetsSystem = function () {
    if (_presetInitialized) {
      renderPresetDropdownOptions();
      return;
    }
    _presetInitialized = true;
    const cfg = getActivePresetConfig();
    renderPresetDropdownOptions();

    // Auto-select defaultFeaturedId if user arrived fresh without URL filters or saved session filters
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const hasExplicitUrl = urlParams.has('preset') || urlParams.has('cat') || urlParams.has('search') || urlParams.has('q');
      const hasSession = Boolean(sessionStorage.getItem('ple_case_library_filters'));
      if (!hasExplicitUrl && !hasSession && cfg.defaultFeaturedId) {
        const exists = cfg.presets.some(p => p.id === cfg.defaultFeaturedId && p.visible !== false);
        if (exists) {
          AppState.activeFilters.preset = cfg.defaultFeaturedId;
          const sel = document.getElementById('filter-preset');
          if (sel) sel.value = cfg.defaultFeaturedId;
        }
      }
    } catch (e) {}

    const db = getFirebasePresetDb();
    if (db) {
      db.ref(PRESET_FB_PATH).on('value', (snap) => {
        const val = snap.val();
        if (val && Array.isArray(val.presets) && val.presets.length > 0) {
          _presetConfig = normalizePresetConfig(val);
          try {
            localStorage.setItem(PRESET_CACHE_KEY, JSON.stringify(_presetConfig));
          } catch (e) {}
          renderPresetDropdownOptions();
          if (typeof applyFilters === 'function' && typeof renderCaseList === 'function') {
            applyFilters();
            renderCaseList();
          }
        }
      }, (err) => {
        console.warn('[PresetSystem] Firebase listen warning:', err);
      });
    }
  };

  // ── Admin Preset Manager Modal (Passcode Protected) ──────────────────────
  window.openAdminPresetModal = function () {
    let unlocked = false;
    try { unlocked = sessionStorage.getItem('ple_admin_preset_unlocked') === '1'; } catch (e) {}
    if (!unlocked) {
      const entered = window.prompt('🔐 กรุณาใส่รหัสผ่าน Admin เพื่อจัดการชุดเคสแนะนำ:');
      if (entered === null) return;
      if (entered.trim() !== ADMIN_PRESET_PASSCODE) {
        alert('❌ รหัสผ่าน Admin ไม่ถูกต้อง');
        return;
      }
      try { sessionStorage.setItem('ple_admin_preset_unlocked', '1'); } catch (e) {}
    }

    _adminDraftConfig = JSON.parse(JSON.stringify(getActivePresetConfig()));
    if (!_adminDraftConfig.presets || _adminDraftConfig.presets.length === 0) {
      _adminDraftConfig = buildDefaultPresetConfig();
    }
    _adminActivePresetId = _adminDraftConfig.presets[0].id;

    let modal = document.getElementById('admin-preset-modal');
    if (!modal) {
      createAdminPresetModalDOM();
      modal = document.getElementById('admin-preset-modal');
    }
    if (modal) {
      modal.style.display = 'flex';
      populateAdminPresetFilterDropdowns();
      renderAdminPresetEditor();
    }
  };

  window.closeAdminPresetModal = function () {
    const modal = document.getElementById('admin-preset-modal');
    if (modal) modal.style.display = 'none';
  };

  function createAdminPresetModalDOM() {
    const div = document.createElement('div');
    div.id = 'admin-preset-modal';
    div.className = 'print-modal-overlay no-print';
    div.style.display = 'none';
    div.innerHTML = `
      <div class="print-modal-card" style="max-width: 1120px;">
        <div class="print-modal-header">
          <h3 style="margin: 0; font-family: var(--font-title); font-size: 1.12rem; display: flex; align-items: center; gap: 0.5rem;">
            ⚙️ Admin Preset &amp; Featured Manager (ตั้งค่าเคสแนะนำให้นิสิต)
          </h3>
          <button type="button" class="btn btn-secondary" onclick="closeAdminPresetModal()" style="padding: 4px 10px; font-size: 0.85rem;">✕ ปิด</button>
        </div>

        <div class="print-modal-body">
          <!-- Top Preset Selector & Settings Bar -->
          <div class="print-option-group" style="margin-bottom: 0.85rem;">
            <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; justify-content: space-between; margin-bottom: 0.6rem;">
              <div style="display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; flex: 1;">
                <label style="font-size: 0.82rem; font-weight: 700;">🎯 เลือกชุดเคส:</label>
                <select id="admin-preset-select" class="form-control" style="min-width: 240px; padding: 0.4rem 0.6rem; font-size: 0.84rem;" onchange="onAdminSelectPresetChange()"></select>
                <button type="button" class="admin-order-btn" title="เลื่อนชุดนี้ขึ้นใน Dropdown" onclick="moveAdminPresetOrder(-1)">▲</button>
                <button type="button" class="admin-order-btn" title="เลื่อนชุดนี้ลงใน Dropdown" onclick="moveAdminPresetOrder(1)">▼</button>
                <button type="button" class="btn btn-secondary" style="padding: 4px 10px; font-size: 0.78rem;" onclick="createNewAdminPreset()">+ สร้างชุดใหม่</button>
                <button type="button" id="btn-admin-delete-preset" class="btn btn-secondary" style="padding: 4px 10px; font-size: 0.78rem; color: #dc2626;" onclick="deleteCurrentAdminPreset()">🗑️ ลบชุดนี้</button>
              </div>
            </div>

            <div style="display: grid; grid-template-columns: 1.4fr auto auto; gap: 0.75rem; align-items: center;">
              <div>
                <label style="font-size: 0.75rem; font-weight: 600; color: var(--text-secondary); display: block; margin-bottom: 2px;">ชื่อแสดงใน Dropdown:</label>
                <input type="text" id="admin-preset-label-input" class="form-control" style="width: 100%; padding: 0.38rem 0.6rem; font-size: 0.84rem;" oninput="onAdminPresetLabelInput(this.value)">
              </div>
              <label style="display: flex; align-items: center; gap: 0.35rem; font-size: 0.82rem; font-weight: 600; cursor: pointer; padding-top: 14px;">
                <input type="checkbox" id="admin-preset-visible-chk" onchange="onAdminPresetVisibleChange(this.checked)">
                <span>👁️ แสดงใน Dropdown</span>
              </label>
              <label style="display: flex; align-items: center; gap: 0.35rem; font-size: 0.82rem; font-weight: 600; cursor: pointer; padding-top: 14px; color: #b45309;">
                <input type="checkbox" id="admin-preset-featured-chk" onchange="onAdminPresetFeaturedChange(this.checked)">
                <span>⭐ ตั้งเป็นชุดแนะนำหลัก (Default)</span>
              </label>
            </div>
          </div>

          <div class="admin-preset-layout">
            <!-- Left: 4D Filter & Checkbox Rail (Same UX as Batch Print) -->
            <div class="print-option-group">
              <div class="print-option-title" style="justify-content: space-between; flex-wrap: wrap; gap: 0.5rem;">
                <span>📦 ตัวกรอง 4 มิติ &amp; ติ๊กเลือกเคสเข้าชุด</span>
                <span id="admin-filter-match-badge" style="font-size: 0.78rem; color: var(--text-secondary);">พบ 0 เคส</span>
              </div>

              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.45rem; margin-bottom: 0.55rem;">
                <div>
                  <label style="font-size: 0.73rem; font-weight: 600; color: var(--text-secondary); display: block; margin-bottom: 2px;">📂 หมวดวิชา:</label>
                  <select id="admin-cat-select" class="form-control" style="width: 100%; padding: 0.35rem 0.5rem; font-size: 0.8rem;" onchange="onAdminCategoryChange()">
                    <option value="All">ทุกหมวด (All)</option>
                    <option value="Clinic">Clinic</option>
                    <option value="Product">Product</option>
                    <option value="SAP">SAP</option>
                  </select>
                </div>
                <div>
                  <label style="font-size: 0.73rem; font-weight: 600; color: var(--text-secondary); display: block; margin-bottom: 2px;">📚 กลุ่มโรค/วิชา:</label>
                  <select id="admin-group-select" class="form-control" style="width: 100%; padding: 0.35rem 0.5rem; font-size: 0.8rem;" onchange="renderAdminCaseCheckboxList()">
                    <option value="All">ทุกกลุ่ม (All Groups)</option>
                  </select>
                </div>
                <div>
                  <label style="font-size: 0.73rem; font-weight: 600; color: var(--text-secondary); display: block; margin-bottom: 2px;">🏷️ Source / แหล่งที่มา:</label>
                  <select id="admin-source-select" class="form-control" style="width: 100%; padding: 0.35rem 0.5rem; font-size: 0.8rem;" onchange="renderAdminCaseCheckboxList()">
                    <option value="All">ทุกแหล่งที่มา (All Sources)</option>
                  </select>
                </div>
              </div>

              <div style="display: flex; gap: 0.45rem; margin-bottom: 0.6rem; flex-wrap: wrap; align-items: center;">
                <input type="text" id="admin-search-input" class="form-control" placeholder="🔍 ค้นหาชื่อเคส, รหัสเคส, ตัวยา..." style="flex: 2; min-width: 180px; padding: 0.36rem 0.6rem; font-size: 0.82rem;" oninput="renderAdminCaseCheckboxList()">
                <button type="button" class="btn btn-secondary" onclick="adminSelectAllFiltered(true)" style="padding: 4px 9px; font-size: 0.78rem;">☑️ ติ๊กทั้งหมดที่กรอง</button>
                <button type="button" class="btn btn-secondary" onclick="adminSelectAllFiltered(false)" style="padding: 4px 9px; font-size: 0.78rem;">☐ ล้างที่กรอง</button>
              </div>

              <div id="admin-case-checkbox-list" style="max-height: 290px; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 0.5rem; background: var(--bg-primary); display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 0.4rem;"></div>
            </div>

            <!-- Right: Selected Cases & Ordering Rail -->
            <div class="print-option-group" style="display: flex; flex-direction: column;">
              <div class="print-option-title" style="justify-content: space-between;">
                <span>🔢 ลำดับเคสในชุดนี้</span>
                <span id="admin-selected-count-badge" style="font-size: 0.78rem; font-weight: 700; background: var(--primary); color: #fff; padding: 2px 8px; border-radius: 12px;">0 เคส</span>
              </div>
              <div id="admin-selected-order-list" style="flex: 1; max-height: 355px; overflow-y: auto; display: flex; flex-direction: column; gap: 0.35rem; padding-right: 2px;"></div>
            </div>
          </div>
        </div>

        <div style="padding: 0.9rem 1.4rem; background: var(--bg-secondary); border-top: 1px solid var(--border); display: flex; gap: 0.75rem; justify-content: space-between; align-items: center; flex-wrap: wrap;">
          <button type="button" class="btn btn-secondary" style="font-size: 0.82rem;" onclick="resetAdminPresetsToDefault()">🔄 รีเซ็ตเป็นค่าเริ่มต้น (6 ชุด)</button>
          <div style="display: flex; gap: 0.65rem; align-items: center;">
            <button type="button" class="btn btn-secondary" onclick="closeAdminPresetModal()">ยกเลิก</button>
            <button type="button" class="btn btn-primary" onclick="saveAndPublishAdminPresets()" style="padding: 0.55rem 1.35rem; font-size: 0.92rem; background: linear-gradient(135deg, var(--primary), #0284c7);">
              💾 บันทึกและเผยแพร่ให้นิสิตทุกคน
            </button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(div);
  }

  function getAdminFilteredPool() {
    const cat = (document.getElementById('admin-cat-select') || {}).value || 'All';
    const grp = (document.getElementById('admin-group-select') || {}).value || 'All';
    const src = (document.getElementById('admin-source-select') || {}).value || 'All';
    const q = ((document.getElementById('admin-search-input') || {}).value || '').toLowerCase().trim();
    return (AppState.cases || []).filter(c => {
      if (!c) return false;
      if (cat !== 'All' && c.category !== cat) return false;
      if (grp !== 'All' && c.mainGroup !== grp) return false;
      if (src !== 'All' && c.source !== src) return false;
      if (q) {
        const hay = [c.caseId, c.title, c.source, c.mainGroup, c.disease].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function populateAdminPresetFilterDropdowns() {
    const cat = (document.getElementById('admin-cat-select') || {}).value || 'All';
    const grpSel = document.getElementById('admin-group-select');
    const srcSel = document.getElementById('admin-source-select');
    const pool = (AppState.cases || []).filter(c => c && (cat === 'All' || c.category === cat));
    if (grpSel) {
      const prev = grpSel.value;
      const groups = [...new Set(pool.map(c => c.mainGroup).filter(Boolean))].sort();
      grpSel.innerHTML = '<option value="All">ทุกกลุ่ม (All Groups)</option>' + groups.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');
      if ([...grpSel.options].some(o => o.value === prev)) grpSel.value = prev;
    }
    if (srcSel) {
      const prev = srcSel.value;
      const sources = [...new Set(pool.map(c => c.source).filter(Boolean))].sort();
      srcSel.innerHTML = '<option value="All">ทุกแหล่งที่มา (All Sources)</option>' + sources.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
      if ([...srcSel.options].some(o => o.value === prev)) srcSel.value = prev;
    }
  }

  window.onAdminCategoryChange = function () {
    populateAdminPresetFilterDropdowns();
    renderAdminCaseCheckboxList();
  };

  function getDraftPreset() {
    if (!_adminDraftConfig) return null;
    return _adminDraftConfig.presets.find(p => p.id === _adminActivePresetId) || _adminDraftConfig.presets[0];
  }

  function renderAdminPresetEditor() {
    const sel = document.getElementById('admin-preset-select');
    const preset = getDraftPreset();
    if (!sel || !preset) return;
    _adminActivePresetId = preset.id;
    sel.innerHTML = _adminDraftConfig.presets.map((p, idx) => {
      const star = (_adminDraftConfig.defaultFeaturedId === p.id) ? '⭐ ' : '';
      const eye = (p.visible === false) ? ' [ซ่อน]' : '';
      return `<option value="${escapeHtml(p.id)}">${idx + 1}. ${star}${escapeHtml(p.label)} (${(p.caseIds || []).length})${eye}</option>`;
    }).join('');
    sel.value = preset.id;

    const lblInp = document.getElementById('admin-preset-label-input');
    if (lblInp) lblInp.value = preset.label || '';
    const visChk = document.getElementById('admin-preset-visible-chk');
    if (visChk) visChk.checked = preset.visible !== false;
    const featChk = document.getElementById('admin-preset-featured-chk');
    if (featChk) featChk.checked = (_adminDraftConfig.defaultFeaturedId === preset.id);
    const delBtn = document.getElementById('btn-admin-delete-preset');
    if (delBtn) delBtn.style.display = (_adminDraftConfig.presets.length > 1) ? 'inline-flex' : 'none';

    renderAdminCaseCheckboxList();
    renderAdminSelectedOrderList();
  }

  window.onAdminSelectPresetChange = function () {
    const sel = document.getElementById('admin-preset-select');
    if (sel) _adminActivePresetId = sel.value;
    renderAdminPresetEditor();
  };

  window.onAdminPresetLabelInput = function (val) {
    const p = getDraftPreset();
    if (p) {
      p.label = val;
      const sel = document.getElementById('admin-preset-select');
      if (sel && sel.selectedOptions[0]) {
        sel.selectedOptions[0].textContent = `${_adminDraftConfig.presets.indexOf(p) + 1}. ${(_adminDraftConfig.defaultFeaturedId === p.id ? '⭐ ' : '')}${val} (${(p.caseIds || []).length})`;
      }
    }
  };

  window.onAdminPresetVisibleChange = function (checked) {
    const p = getDraftPreset();
    if (p) p.visible = checked;
  };

  window.onAdminPresetFeaturedChange = function (checked) {
    const p = getDraftPreset();
    if (!p) return;
    _adminDraftConfig.defaultFeaturedId = checked ? p.id : '';
    renderAdminPresetEditor();
  };

  window.moveAdminPresetOrder = function (dir) {
    const idx = _adminDraftConfig.presets.findIndex(p => p.id === _adminActivePresetId);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= _adminDraftConfig.presets.length) return;
    const arr = _adminDraftConfig.presets;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    renderAdminPresetEditor();
  };

  window.createNewAdminPreset = function () {
    const name = window.prompt('ตั้งชื่อชุดเคสแนะนำใหม่ (เช่น 🔥 เคสเก็งสอบสัปดาห์สุดท้าย):');
    if (!name || !name.trim()) return;
    const newId = 'custom_' + Date.now();
    _adminDraftConfig.presets.push({
      id: newId,
      label: name.trim(),
      visible: true,
      builtIn: false,
      caseIds: []
    });
    _adminActivePresetId = newId;
    renderAdminPresetEditor();
  };

  window.deleteCurrentAdminPreset = function () {
    if (_adminDraftConfig.presets.length <= 1) return;
    const p = getDraftPreset();
    if (!p || !window.confirm(`ต้องการลบชุด "${p.label}" ออกจากรายการหรือไม่?`)) return;
    _adminDraftConfig.presets = _adminDraftConfig.presets.filter(item => item.id !== p.id);
    if (_adminDraftConfig.defaultFeaturedId === p.id) _adminDraftConfig.defaultFeaturedId = '';
    _adminActivePresetId = _adminDraftConfig.presets[0].id;
    renderAdminPresetEditor();
  };

  window.renderAdminCaseCheckboxList = function () {
    const box = document.getElementById('admin-case-checkbox-list');
    const badge = document.getElementById('admin-filter-match-badge');
    const p = getDraftPreset();
    if (!box || !p) return;
    const pool = getAdminFilteredPool();
    if (badge) badge.textContent = `พบ ${pool.length} เคส`;
    const selectedSet = new Set(p.caseIds || []);

    if (pool.length === 0) {
      box.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:var(--text-secondary);padding:1.25rem;font-size:0.84rem;">ไม่พบเคสที่ตรงกับตัวกรอง</div>';
      return;
    }

    box.innerHTML = pool.map(c => {
      const checked = selectedSet.has(c.caseId) ? 'checked' : '';
      return `
        <label style="display:flex;align-items:flex-start;gap:0.4rem;padding:0.4rem 0.5rem;border:1px solid var(--border);border-radius:6px;background:var(--bg-secondary);cursor:pointer;font-size:0.78rem;line-height:1.3;">
          <input type="checkbox" ${checked} onchange="toggleAdminPresetCase('${escapeHtml(c.caseId)}', this.checked)" style="margin-top:2px;">
          <span style="min-width:0;">
            <strong style="color:var(--primary);">${escapeHtml(c.caseId)}</strong>
            <span style="display:block;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:185px;" title="${escapeHtml(c.title || '')}">${escapeHtml(c.title || '')}</span>
            ${c.source ? `<small style="color:var(--text-secondary);font-size:0.7rem;">🏷️ ${escapeHtml(c.source)}</small>` : ''}
          </span>
        </label>
      `;
    }).join('');
  };

  window.toggleAdminPresetCase = function (caseId, isChecked) {
    const p = getDraftPreset();
    if (!p) return;
    if (!Array.isArray(p.caseIds)) p.caseIds = [];
    if (isChecked) {
      if (!p.caseIds.includes(caseId)) p.caseIds.push(caseId);
    } else {
      p.caseIds = p.caseIds.filter(id => id !== caseId);
    }
    renderAdminSelectedOrderList();
  };

  window.adminSelectAllFiltered = function (isSelect) {
    const p = getDraftPreset();
    if (!p) return;
    if (!Array.isArray(p.caseIds)) p.caseIds = [];
    const pool = getAdminFilteredPool();
    const poolIds = new Set(pool.map(c => c.caseId));
    if (isSelect) {
      pool.forEach(c => {
        if (!p.caseIds.includes(c.caseId)) p.caseIds.push(c.caseId);
      });
    } else {
      p.caseIds = p.caseIds.filter(id => !poolIds.has(id));
    }
    renderAdminCaseCheckboxList();
    renderAdminSelectedOrderList();
  };

  function renderAdminSelectedOrderList() {
    const container = document.getElementById('admin-selected-order-list');
    const badge = document.getElementById('admin-selected-count-badge');
    const p = getDraftPreset();
    if (!container || !p) return;
    const ids = p.caseIds || [];
    if (badge) badge.textContent = `${ids.length} เคส`;

    if (ids.length === 0) {
      container.innerHTML = '<div style="text-align:center;color:var(--text-secondary);padding:1.5rem 0.5rem;font-size:0.8rem;">ยังไม่ได้ติ๊กเลือกเคสในชุดนี้</div>';
      return;
    }

    const caseMap = new Map((AppState.cases || []).map(c => [c.caseId, c]));
    container.innerHTML = ids.map((id, idx) => {
      const c = caseMap.get(id);
      const title = c ? c.title : id;
      return `
        <div class="admin-selected-item">
          <span class="admin-order-num">${idx + 1}</span>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;color:var(--primary);font-size:0.76rem;">${escapeHtml(id)}</div>
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text-secondary);font-size:0.74rem;" title="${escapeHtml(title)}">${escapeHtml(title)}</div>
          </div>
          <div class="admin-order-btns">
            <button type="button" class="admin-order-btn" title="เลื่อนขึ้น" onclick="moveAdminCaseInPreset(${idx}, -1)">▲</button>
            <button type="button" class="admin-order-btn" title="เลื่อนลง" onclick="moveAdminCaseInPreset(${idx}, 1)">▼</button>
            <button type="button" class="admin-order-btn danger" title="เอาออก" onclick="toggleAdminPresetCase('${escapeHtml(id)}', false); renderAdminCaseCheckboxList();">✕</button>
          </div>
        </div>
      `;
    }).join('');
  }

  window.moveAdminCaseInPreset = function (idx, dir) {
    const p = getDraftPreset();
    if (!p || !Array.isArray(p.caseIds)) return;
    const target = idx + dir;
    if (target < 0 || target >= p.caseIds.length) return;
    [p.caseIds[idx], p.caseIds[target]] = [p.caseIds[target], p.caseIds[idx]];
    renderAdminSelectedOrderList();
  };

  window.resetAdminPresetsToDefault = function () {
    if (!window.confirm('ต้องการรีเซ็ตชุดเคสแนะนำทั้งหมดกลับเป็น 6 ชุดมาตรฐานหรือไม่?')) return;
    _adminDraftConfig = buildDefaultPresetConfig();
    _adminActivePresetId = _adminDraftConfig.presets[0].id;
    renderAdminPresetEditor();
  };

  window.saveAndPublishAdminPresets = async function () {
    if (!_adminDraftConfig) return;
    _adminDraftConfig.updatedAt = Date.now();
    _presetConfig = normalizePresetConfig(_adminDraftConfig);
    try {
      localStorage.setItem(PRESET_CACHE_KEY, JSON.stringify(_presetConfig));
    } catch (e) {}

    const db = getFirebasePresetDb();
    let fbSaved = false;
    if (db) {
      try {
        await db.ref(PRESET_FB_PATH).set(_presetConfig);
        fbSaved = true;
      } catch (err) {
        console.warn('[PresetSystem] Firebase save error:', err);
      }
    }

    renderPresetDropdownOptions();
    if (typeof applyFilters === 'function' && typeof renderCaseList === 'function') {
      applyFilters();
      renderCaseList();
    }
    closeAdminPresetModal();
    alert(fbSaved
      ? '✅ บันทึกและเผยแพร่ชุดเคสแนะนำขึ้นระบบกลางเรียบร้อยแล้ว! นิสิตทุกคนจะเห็นการอัปเดตทันที'
      : '⚠️ บันทึกการตั้งค่าลงเครื่องนี้เรียบร้อยแล้ว (ไม่สามารถเชื่อมต่อ Firebase ในขณะนี้)');
  };
})();
