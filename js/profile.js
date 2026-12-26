/**
 * Modul Profil Pribadi (Addon Terpisah)
 * Disimpan terpisah di localStorage ('jurnaltrade_profile_v1') agar tidak
 * mengubah struktur database, konfigurasi, maupun kode aplikasi utama.
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'jurnaltrade_profile_v1';

  const DEFAULT_PROFILE = {
    name: 'Trader',
    handle: '@trader',
    style: 'Day Trading',
    market: 'Forex & Gold',
    contact: '',
    bio: '',
    avatar: '',
    updatedAt: null,
  };

  function loadProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_PROFILE };
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_PROFILE, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
    } catch {
      return { ...DEFAULT_PROFILE };
    }
  }

  function saveProfile(profile) {
    const next = {
      ...DEFAULT_PROFILE,
      ...profile,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  }

  function resetProfile() {
    localStorage.removeItem(STORAGE_KEY);
    return { ...DEFAULT_PROFILE };
  }

  function getInitials(name) {
    const clean = String(name || 'T').trim();
    if (!clean) return 'T';
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3200);
  }

  function renderAvatarHtml(profile, sizeClass = '') {
    const cls = ['profile-avatar', sizeClass].filter(Boolean).join(' ');
    if (profile.avatar) {
      return `<span class="${cls}"><img src="${escapeHtml(profile.avatar)}" alt="Foto profil"></span>`;
    }
    return `<span class="${cls}">${escapeHtml(getInitials(profile.name))}</span>`;
  }

  function resizeImageToDataUrl(file, maxSize = 256) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
        img.onload = () => {
          const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function ensureOverlay() {
    let overlay = document.getElementById('profile-modal-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'profile-modal-overlay';
      overlay.className = 'overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'Edit Profil Pribadi');
      document.body.appendChild(overlay);

      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeProfileModal();
      });
    }
    return overlay;
  }

  function closeProfileModal() {
    const overlay = document.getElementById('profile-modal-overlay');
    if (overlay) {
      overlay.classList.remove('open');
      overlay.innerHTML = '';
    }
  }

  function openProfileModal() {
    const profile = loadProfile();
    let draftAvatar = profile.avatar || '';
    const overlay = ensureOverlay();

    const styleOptions = [
      'Scalping',
      'Day Trading',
      'Swing Trading',
      'Position Trading',
      'Multi-Style',
    ];
    const marketOptions = [
      'Forex & Gold',
      'Forex',
      'Gold / Commodities',
      'Crypto',
      'Saham / Indeks',
      'Multi-Asset',
    ];

    overlay.innerHTML = `
      <div class="modal modal-sm">
        <div class="modal-header">
          <h3>Edit Profil Pribadi</h3>
          <button type="button" class="btn-icon" id="profile-modal-close" aria-label="Tutup">✕</button>
        </div>
        <form id="profile-edit-form">
          <div class="modal-body">
            <div class="profile-avatar-editor">
              <div id="profile-avatar-preview">
                ${renderAvatarHtml({ ...profile, avatar: draftAvatar }, 'profile-avatar-lg')}
              </div>
              <div class="profile-avatar-actions">
                <div class="profile-avatar-buttons">
                  <label class="btn btn-sm" style="cursor:pointer;">
                    <span>Pilih Foto</span>
                    <input type="file" id="profile-avatar-input" accept="image/*" hidden>
                  </label>
                  <button type="button" class="btn btn-sm btn-ghost" id="profile-avatar-remove">Hapus Foto</button>
                </div>
                <span class="field-hint">Otomatis dikompres &amp; disimpan lokal di browser.</span>
              </div>
            </div>

            <div class="form-grid-2">
              <div class="field">
                <label for="profile-name">Nama Tampilan <span class="req">*</span></label>
                <input type="text" id="profile-name" class="control" required maxlength="50" value="${escapeHtml(profile.name)}" placeholder="Nama Anda">
              </div>
              <div class="field">
                <label for="profile-handle">Username / Alias</label>
                <input type="text" id="profile-handle" class="control" maxlength="32" value="${escapeHtml(profile.handle)}" placeholder="@trader">
              </div>
            </div>

            <div class="form-grid-2" style="margin-top: 12px;">
              <div class="field">
                <label for="profile-style">Gaya Trading</label>
                <select id="profile-style" class="control">
                  ${styleOptions.map((opt) => `<option value="${escapeHtml(opt)}" ${profile.style === opt ? 'selected' : ''}>${escapeHtml(opt)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="profile-market">Pasar Utama</label>
                <select id="profile-market" class="control">
                  ${marketOptions.map((opt) => `<option value="${escapeHtml(opt)}" ${profile.market === opt ? 'selected' : ''}>${escapeHtml(opt)}</option>`).join('')}
                </select>
              </div>
            </div>

            <div class="field" style="margin-top: 12px;">
              <label for="profile-contact">Email / Catatan Kontak (Opsional)</label>
              <input type="text" id="profile-contact" class="control" maxlength="80" value="${escapeHtml(profile.contact)}" placeholder="trader@example.com">
            </div>

            <div class="field" style="margin-top: 12px;">
              <label for="profile-bio">Bio / Motto Trading Pribadi</label>
              <textarea id="profile-bio" class="control" rows="3" maxlength="240" placeholder="Contoh: Fokus eksekusi A+ setup, patuhi batas risiko harian.">${escapeHtml(profile.bio)}</textarea>
            </div>
          </div>

          <div class="modal-footer" style="justify-content: space-between;">
            <button type="button" class="btn btn-sm btn-danger" id="profile-reset-btn">Reset</button>
            <div style="display:flex; gap:8px;">
              <button type="button" class="btn btn-sm btn-ghost" id="profile-cancel-btn">Batal</button>
              <button type="submit" class="btn btn-sm btn-primary">Simpan Profil</button>
            </div>
          </div>
        </form>
      </div>
    `;

    overlay.classList.add('open');

    const previewEl = document.getElementById('profile-avatar-preview');
    const nameInput = document.getElementById('profile-name');
    const avatarInput = document.getElementById('profile-avatar-input');
    const removeBtn = document.getElementById('profile-avatar-remove');

    const refreshPreview = () => {
      previewEl.innerHTML = renderAvatarHtml(
        { name: nameInput.value || 'Trader', avatar: draftAvatar },
        'profile-avatar-lg'
      );
    };

    nameInput.addEventListener('input', refreshPreview);

    avatarInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        draftAvatar = await resizeImageToDataUrl(file, 256);
        refreshPreview();
      } catch (err) {
        showToast(err.message || 'Gagal memuat foto.', 'error');
      }
    });

    removeBtn.addEventListener('click', () => {
      draftAvatar = '';
      avatarInput.value = '';
      refreshPreview();
    });

    document.getElementById('profile-modal-close').addEventListener('click', closeProfileModal);
    document.getElementById('profile-cancel-btn').addEventListener('click', closeProfileModal);

    document.getElementById('profile-reset-btn').addEventListener('click', () => {
      resetProfile();
      closeProfileModal();
      syncProfileUI();
      showToast('Profil pribadi dikembalikan ke default.', 'warn');
    });

    document.getElementById('profile-edit-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const nameVal = nameInput.value.trim();
      if (!nameVal) {
        nameInput.focus();
        return;
      }
      saveProfile({
        name: nameVal,
        handle: document.getElementById('profile-handle').value.trim(),
        style: document.getElementById('profile-style').value,
        market: document.getElementById('profile-market').value,
        contact: document.getElementById('profile-contact').value.trim(),
        bio: document.getElementById('profile-bio').value.trim(),
        avatar: draftAvatar,
      });
      closeProfileModal();
      syncProfileUI();
      showToast('Profil pribadi berhasil disimpan.', 'success');
    });
  }

  function renderSidebarProfile(profile) {
    const footer = document.querySelector('.sidebar-footer');
    if (!footer) return;

    let card = document.getElementById('profile-sidebar-card');
    if (!card) {
      card = document.createElement('button');
      card.type = 'button';
      card.id = 'profile-sidebar-card';
      card.className = 'profile-sidebar-card';
      card.title = 'Edit Profil Pribadi';
      card.addEventListener('click', openProfileModal);
      footer.insertBefore(card, footer.firstChild);
    }

    const subtitle = [profile.style, profile.handle].filter(Boolean).join(' · ') || 'Edit profil pribadi';
    card.innerHTML = `
      ${renderAvatarHtml(profile)}
      <div class="profile-sidebar-meta">
        <span class="profile-sidebar-name">${escapeHtml(profile.name)}</span>
        <span class="profile-sidebar-sub">${escapeHtml(subtitle)}</span>
      </div>
    `;
  }

  function renderTopbarProfile(profile) {
    const controls = document.querySelector('.topbar-controls');
    if (!controls) return;

    let btn = document.getElementById('profile-topbar-btn');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'profile-topbar-btn';
      btn.className = 'profile-topbar-btn';
      btn.title = 'Edit Profil Pribadi';
      btn.setAttribute('aria-label', 'Edit Profil Pribadi');
      btn.addEventListener('click', openProfileModal);
      controls.appendChild(btn);
    }

    btn.innerHTML = `
      ${renderAvatarHtml(profile, 'profile-avatar-sm')}
      <span class="profile-topbar-name">${escapeHtml(profile.name)}</span>
    `;
  }

  function isSettingsViewActive() {
    const activeNav = document.querySelector('#sidebar-nav .nav-item.active');
    return activeNav?.getAttribute('data-view') === 'settings';
  }

  function renderSettingsProfileCard(profile) {
    const container = document.getElementById('view-container');
    if (!container || !isSettingsViewActive()) return;

    let card = document.getElementById('profile-settings-card');
    if (!card) {
      card = document.createElement('section');
      card.id = 'profile-settings-card';
      card.className = 'card profile-settings-card';
      container.insertBefore(card, container.firstChild);
    }

    card.innerHTML = `
      <div class="card-header">
        <div>
          <h2 class="card-title">Profil Pribadi</h2>
          <p class="card-subtitle">Identitas &amp; preferensi trader (tersimpan lokal terpisah dari konfigurasi utama)</p>
        </div>
        <button type="button" class="btn btn-sm btn-primary" id="profile-settings-edit-btn">Edit Profil</button>
      </div>
      <div class="profile-settings-summary">
        ${renderAvatarHtml(profile, 'profile-avatar-lg')}
        <div class="profile-settings-info">
          <div class="profile-settings-name">${escapeHtml(profile.name)}</div>
          <div class="profile-sidebar-sub">${escapeHtml(profile.handle || '@trader')}${profile.contact ? ' · ' + escapeHtml(profile.contact) : ''}</div>
          <div class="profile-settings-tags">
            ${profile.style ? `<span class="profile-tag">${escapeHtml(profile.style)}</span>` : ''}
            ${profile.market ? `<span class="profile-tag">${escapeHtml(profile.market)}</span>` : ''}
          </div>
          ${profile.bio ? `<p class="profile-bio-text">${escapeHtml(profile.bio)}</p>` : ''}
        </div>
      </div>
    `;

    document.getElementById('profile-settings-edit-btn')?.addEventListener('click', openProfileModal);
  }

  function syncProfileUI() {
    const profile = loadProfile();
    renderSidebarProfile(profile);
    renderTopbarProfile(profile);
    renderSettingsProfileCard(profile);
  }

  function init() {
    syncProfileUI();

    const viewContainer = document.getElementById('view-container');
    if (viewContainer) {
      const observer = new MutationObserver(() => {
        if (isSettingsViewActive() && !document.getElementById('profile-settings-card')) {
          renderSettingsProfileCard(loadProfile());
        }
      });
      observer.observe(viewContainer, { childList: true });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const overlay = document.getElementById('profile-modal-overlay');
        if (overlay?.classList.contains('open')) {
          closeProfileModal();
        }
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
