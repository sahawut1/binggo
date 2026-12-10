(function () {
  'use strict';

  const TOTAL_NUMBERS = 75;
  const STATE_STORAGE_KEY = 'luckyDraw175_state_v1';
  const SETTINGS_STORAGE_KEY = 'luckyDraw175_settings_v2';
  const LEGACY_SETTINGS_KEY = 'luckyDraw175_settings_v1';

  const BANDS = [
    { key: 'b', letter: 'B', start: 1, end: 15 },
    { key: 'i', letter: 'I', start: 16, end: 30 },
    { key: 'n', letter: 'N', start: 31, end: 45 },
    { key: 'g', letter: 'G', start: 46, end: 60 },
    { key: 'o', letter: 'O', start: 61, end: 75 },
  ];

  const DEFAULT_SETTINGS = {
    voiceEnabled: true,
    sfxEnabled: true,
    voiceEngine: 'webspeech',
    voicePreset: 'female_clear',
    voiceURI: '',
    speechRate: 1.0,
    speechPitch: 1.04,
    geminiApiKey: '',
    geminiVoice: 'Kore',
    geminiStyle: 'พูดภาษาไทยด้วยน้ำเสียงพิธีกรจับรางวัลที่สนุกสนาน ชัดเจน และตื่นเต้น',
    phraseStyle: 'numberOnly',
    speakDigits: false,
    bingoMode: false,
    spinSpeed: 'normal',
    autoDelay: 1000,
  };

  function cryptoRandomInt(maxExclusive) {
    if (maxExclusive <= 1) return 0;
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const range = 0x100000000;
      const limit = Math.floor(range / maxExclusive) * maxExclusive;
      const buf = new Uint32Array(1);
      let val = 0;
      do {
        window.crypto.getRandomValues(buf);
        val = buf[0];
      } while (val >= limit);
      return val % maxExclusive;
    }
    return Math.floor(Math.random() * maxExclusive);
  }

  /**
   * Lightweight canvas confetti particle system.
   */
  class ConfettiBurst {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas ? canvas.getContext('2d') : null;
      this.particles = [];
      this.maxParticles = 64;
      this.rafId = null;
      this.resize();
      window.addEventListener('resize', () => this.resize());
    }

    resize() {
      if (!this.canvas) return;
      this.canvas.width = window.innerWidth;
      this.canvas.height = window.innerHeight;
    }

    launch(count = 32, originRect = null) {
      if (!this.ctx || !this.canvas) return;
      const colors = ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#fb7185', '#ffffff'];
      const originX = originRect ? originRect.left + originRect.width / 2 : this.canvas.width * 0.5;
      const originY = originRect ? originRect.top + originRect.height / 2 : this.canvas.height * 0.35;

      // Cap total active particles to prevent buildup during rapid auto-draw
      const roomLeft = Math.max(0, this.maxParticles - this.particles.length);
      const spawnCount = Math.min(count, roomLeft);
      if (spawnCount <= 0) return;

      for (let i = 0; i < spawnCount; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 4 + Math.random() * 8.5;
        this.particles.push({
          x: originX + (Math.random() - 0.5) * 50,
          y: originY + (Math.random() - 0.5) * 35,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 3.2,
          size: 5 + Math.random() * 5,
          color: colors[i % colors.length],
          alpha: 1,
          rotation: Math.random() * 6.283,
          vr: (Math.random() - 0.5) * 0.22,
        });
      }

      if (!this.rafId) {
        this.canvas.style.display = 'block';
        this.animate();
      }
    }

    animate() {
      if (!this.ctx || !this.canvas) return;
      const ctx = this.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

      for (let i = this.particles.length - 1; i >= 0; i -= 1) {
        const p = this.particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.25;
        p.vx *= 0.985;
        p.rotation += p.vr;
        p.alpha -= 0.022;

        if (p.alpha <= 0 || p.y > this.canvas.height + 30) {
          this.particles.splice(i, 1);
          continue;
        }

        const cos = Math.cos(p.rotation);
        const sin = Math.sin(p.rotation);
        ctx.globalAlpha = p.alpha;
        ctx.setTransform(cos, sin, -sin, cos, p.x, p.y);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.32, p.size, p.size * 0.65);
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;

      if (this.particles.length > 0) {
        this.rafId = requestAnimationFrame(() => this.animate());
      } else {
        this.rafId = null;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.canvas.style.display = 'none';
      }
    }
  }

  class LuckyDrawApp {
    constructor() {
      this.soundFx = new window.SoundFX();
      this.announcer = new window.VoiceAnnouncer();
      this.ttsHelpers = window.LuckyDrawTTSHelpers;

      this.settings = this.loadSettings();
      this.state = this.loadState();

      this.isDrawing = false;
      this.isSpeaking = false;
      this.autoDrawActive = false;
      this.autoDrawTimer = null;
      this.spinTimer = null;
      this.speechTriggerTimer = null;
      this.wakeLock = null;
      this.previousLatestNum = null;
      this.boardRenderedCount = -1;
      this.cellElements = new Map();

      this.cacheElements();
      this.confetti = new ConfettiBurst(this.el.confettiCanvas);
      this.soundFx.setEnabled(this.settings.sfxEnabled);

      this.buildNumberBoard();
      this.renderBoardVisibility();
      this.bindEvents();
      this.syncSettingsToUI();
      this.populateVoiceDropdown();
      this.renderAll(true);
    }

    cacheElements() {
      const id = (name) => document.getElementById(name);
      this.el = {
        confettiCanvas: id('confettiCanvas'),
        statusBadge: id('statusBadge'),
        statusText: id('statusText'),
        toggleVoiceBtn: id('toggleVoiceBtn'),
        toggleSfxBtn: id('toggleSfxBtn'),
        fullscreenBtn: id('fullscreenBtn'),
        openSettingsBtn: id('openSettingsBtn'),

        roundNumberDisplay: id('roundNumberDisplay'),
        voiceEngineChip: id('voiceEngineChip'),
        voiceEngineLabel: id('voiceEngineLabel'),
        orbRing: id('orbRing'),
        numberOrb: id('numberOrb'),
        bingoBadge: id('bingoBadge'),
        currentNumber: id('currentNumber'),
        drawOrderBadge: id('drawOrderBadge'),
        speechBox: id('speechBox'),
        speechPreviewText: id('speechPreviewText'),

        drawBtn: id('drawBtn'),
        drawBtnLabel: id('drawBtnLabel'),
        replayVoiceBtn: id('replayVoiceBtn'),
        autoDrawBtn: id('autoDrawBtn'),
        autoDrawLabel: id('autoDrawLabel'),
        newRoundBtn: id('newRoundBtn'),

        drawnCount: id('drawnCount'),
        progressPercent: id('progressPercent'),
        remainingCount: id('remainingCount'),
        progressBar: id('progressBar'),
        progressFill: id('progressFill'),

        recentList: id('recentList'),
        viewAllHistoryBtn: id('viewAllHistoryBtn'),
        numberBoard: id('numberBoard'),

        // Modals & settings
        settingsModal: id('settingsModal'),
        historyModal: id('historyModal'),
        confirmModal: id('confirmModal'),
        fullHistoryGrid: id('fullHistoryGrid'),
        confirmDrawnCount: id('confirmDrawnCount'),
        confirmNewRoundBtn: id('confirmNewRoundBtn'),

        voiceEngineSelect: id('voiceEngineSelect'),
        voiceStatusNotice: id('voiceStatusNotice'),
        webSpeechSettings: id('webSpeechSettings'),
        geminiSettings: id('geminiSettings'),
        voicePresetGrid: id('voicePresetGrid'),
        voiceSelect: id('voiceSelect'),
        testVoiceBtn: id('testVoiceBtn'),
        speechRateRange: id('speechRateRange'),
        speechRateVal: id('speechRateVal'),
        speechPitchRange: id('speechPitchRange'),
        speechPitchVal: id('speechPitchVal'),

        geminiApiKeyInput: id('geminiApiKeyInput'),
        testGeminiVoiceBtn: id('testGeminiVoiceBtn'),
        geminiVoiceSelect: id('geminiVoiceSelect'),
        geminiStyleInput: id('geminiStyleInput'),

        phraseStyleSelect: id('phraseStyleSelect'),
        spinSpeedSelect: id('spinSpeedSelect'),
        autoDelaySelect: id('autoDelaySelect'),
        speakDigitsCheckbox: id('speakDigitsCheckbox'),
        bingoModeCheckbox: id('bingoModeCheckbox'),

        toastContainer: id('toastContainer'),
      };
    }

    loadSettings() {
      try {
        const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
        if (raw) {
          return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
        }
        // Carry over voice credentials/preferences from v1 while applying new v2 defaults
        const legacyRaw = localStorage.getItem(LEGACY_SETTINGS_KEY);
        if (legacyRaw) {
          const legacy = JSON.parse(legacyRaw);
          return {
            ...DEFAULT_SETTINGS,
            voiceEnabled: legacy.voiceEnabled ?? DEFAULT_SETTINGS.voiceEnabled,
            sfxEnabled: legacy.sfxEnabled ?? DEFAULT_SETTINGS.sfxEnabled,
            voiceEngine: legacy.voiceEngine || DEFAULT_SETTINGS.voiceEngine,
            voiceURI: legacy.voiceURI || DEFAULT_SETTINGS.voiceURI,
            speechRate: legacy.speechRate ?? DEFAULT_SETTINGS.speechRate,
            speechPitch: legacy.speechPitch ?? DEFAULT_SETTINGS.speechPitch,
            geminiApiKey: legacy.geminiApiKey || '',
            geminiVoice: legacy.geminiVoice || DEFAULT_SETTINGS.geminiVoice,
            geminiStyle: legacy.geminiStyle || DEFAULT_SETTINGS.geminiStyle,
          };
        }
        return { ...DEFAULT_SETTINGS };
      } catch (_) {
        return { ...DEFAULT_SETTINGS };
      }
    }

    saveSettings() {
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.settings));
      } catch (_) {
        // ignore storage quota errors
      }
    }

    loadState() {
      try {
        const raw = localStorage.getItem(STATE_STORAGE_KEY);
        if (!raw) return { roundNumber: 1, drawnNumbers: [] };
        const parsed = JSON.parse(raw);
        const seen = new Set();
        const validDrawn = [];
        if (Array.isArray(parsed.drawnNumbers)) {
          for (const item of parsed.drawnNumbers) {
            const num = Number(item);
            if (Number.isInteger(num) && num >= 1 && num <= TOTAL_NUMBERS && !seen.has(num)) {
              seen.add(num);
              validDrawn.push(num);
            }
          }
        }
        const roundNumber = Number.isInteger(parsed.roundNumber) && parsed.roundNumber >= 1
          ? parsed.roundNumber
          : 1;
        return { roundNumber, drawnNumbers: validDrawn };
      } catch (_) {
        return { roundNumber: 1, drawnNumbers: [] };
      }
    }

    saveState() {
      try {
        localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(this.state));
      } catch (_) {
        // ignore storage quota errors
      }
    }

    getAvailableNumbers() {
      const drawnSet = new Set(this.state.drawnNumbers);
      const available = [];
      for (let n = 1; n <= TOTAL_NUMBERS; n += 1) {
        if (!drawnSet.has(n)) {
          available.push(n);
        }
      }
      return available;
    }

    buildNumberBoard() {
      const board = this.el.numberBoard;
      board.innerHTML = '';
      this.cellElements.clear();

      for (const band of BANDS) {
        const row = document.createElement('div');
        row.className = 'board-band-row';
        row.dataset.band = band.key;

        const label = document.createElement('div');
        label.className = 'band-label';
        label.textContent = band.letter;
        label.setAttribute('aria-hidden', 'true');

        const cellsWrap = document.createElement('div');
        cellsWrap.className = 'band-cells';

        for (let n = band.start; n <= band.end; n += 1) {
          const cell = document.createElement('div');
          cell.className = 'num-cell';
          cell.textContent = String(n);
          cell.dataset.num = String(n);
          cell.setAttribute('role', 'gridcell');
          cellsWrap.appendChild(cell);
          this.cellElements.set(n, cell);
        }

        row.appendChild(label);
        row.appendChild(cellsWrap);
        board.appendChild(row);
      }
    }

    bindEvents() {
      this.el.drawBtn.addEventListener('click', () => {
        this.cancelAutoDrawTimer();
        this.drawNextNumber();
      });

      this.el.replayVoiceBtn.addEventListener('click', () => {
        this.replayCurrentNumber();
      });

      this.el.autoDrawBtn.addEventListener('click', () => {
        this.toggleAutoDraw();
      });

      this.el.newRoundBtn.addEventListener('click', () => {
        this.requestNewRound();
      });

      this.el.confirmNewRoundBtn.addEventListener('click', () => {
        this.closeModal('confirmModal');
        this.startNewRound();
      });

      this.el.toggleVoiceBtn.addEventListener('click', () => {
        this.settings.voiceEnabled = !this.settings.voiceEnabled;
        if (!this.settings.voiceEnabled) {
          this.announcer.stop();
          this.setSpeakingState(false);
        } else {
          this.announcer.resetHealth();
        }
        this.saveSettings();
        this.updateHeaderToggles();
        this.showToast(
          this.settings.voiceEnabled ? 'เปิดเสียง AI อ่านออกเสียงแล้ว' : 'ปิดเสียง AI แล้ว',
          'success'
        );
      });

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.autoDrawActive) {
          this.acquireWakeLock();
        }
      });

      this.el.toggleSfxBtn.addEventListener('click', () => {
        this.settings.sfxEnabled = !this.settings.sfxEnabled;
        this.soundFx.setEnabled(this.settings.sfxEnabled);
        this.saveSettings();
        this.updateHeaderToggles();
      });

      this.el.fullscreenBtn.addEventListener('click', () => this.toggleFullscreen());
      document.addEventListener('fullscreenchange', () => this.updateFullscreenButton());

      this.el.openSettingsBtn.addEventListener('click', () => this.openModal('settingsModal'));
      this.el.voiceEngineChip.addEventListener('click', () => this.openModal('settingsModal'));
      this.el.viewAllHistoryBtn.addEventListener('click', () => {
        this.renderFullHistoryModal();
        this.openModal('historyModal');
      });

      // Modal close triggers
      document.querySelectorAll('[data-close-modal]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.closeModal(btn.getAttribute('data-close-modal'));
        });
      });

      [this.el.settingsModal, this.el.historyModal, this.el.confirmModal].forEach((backdrop) => {
        backdrop.addEventListener('click', (e) => {
          if (e.target === backdrop) {
            this.closeModal(backdrop.id);
          }
        });
      });

      // Voice settings bindings
      this.announcer.onVoicesUpdated = () => this.populateVoiceDropdown();

      this.el.voiceEngineSelect.addEventListener('change', () => {
        this.settings.voiceEngine = this.el.voiceEngineSelect.value;
        this.saveSettings();
        this.syncSettingsToUI();
      });

      this.el.voiceSelect.addEventListener('change', () => {
        this.settings.voiceURI = this.el.voiceSelect.value;
        this.settings.voicePreset = 'custom';
        this.announcer.resetHealth();
        this.saveSettings();
        this.syncSettingsToUI();
      });

      this.el.speechRateRange.addEventListener('input', () => {
        this.settings.speechRate = Number(this.el.speechRateRange.value);
        this.settings.voicePreset = 'custom';
        this.el.speechRateVal.textContent = `${this.settings.speechRate.toFixed(2).replace(/\.00$/, '.0')}x`;
        this.renderVoicePresetSelection();
        this.saveSettings();
      });

      this.el.speechPitchRange.addEventListener('input', () => {
        this.settings.speechPitch = Number(this.el.speechPitchRange.value);
        this.settings.voicePreset = 'custom';
        this.el.speechPitchVal.textContent = this.settings.speechPitch.toFixed(2).replace(/\.00$/, '.0');
        this.renderVoicePresetSelection();
        this.saveSettings();
      });

      if (this.el.voicePresetGrid) {
        this.el.voicePresetGrid.querySelectorAll('[data-voice-preset]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const presetId = btn.getAttribute('data-voice-preset');
            this.applyVoicePreset(presetId, true);
          });
        });
      }

      this.el.geminiApiKeyInput.addEventListener('input', () => {
        this.settings.geminiApiKey = this.el.geminiApiKeyInput.value.trim();
        this.saveSettings();
        this.updateVoiceStatusNotice();
      });

      this.el.geminiVoiceSelect.addEventListener('change', () => {
        this.settings.geminiVoice = this.el.geminiVoiceSelect.value;
        this.saveSettings();
        this.updateVoiceStatusNotice();
      });

      this.el.geminiStyleInput.addEventListener('input', () => {
        this.settings.geminiStyle = this.el.geminiStyleInput.value;
        this.saveSettings();
      });

      this.el.phraseStyleSelect.addEventListener('change', () => {
        this.settings.phraseStyle = this.el.phraseStyleSelect.value;
        this.saveSettings();
      });

      this.el.spinSpeedSelect.addEventListener('change', () => {
        this.settings.spinSpeed = this.el.spinSpeedSelect.value;
        this.saveSettings();
      });

      this.el.autoDelaySelect.addEventListener('change', () => {
        this.settings.autoDelay = Number(this.el.autoDelaySelect.value) || 1000;
        this.saveSettings();
      });

      this.el.speakDigitsCheckbox.addEventListener('change', () => {
        this.settings.speakDigits = this.el.speakDigitsCheckbox.checked;
        this.saveSettings();
      });

      this.el.bingoModeCheckbox.addEventListener('change', () => {
        this.settings.bingoMode = this.el.bingoModeCheckbox.checked;
        this.saveSettings();
        this.renderBoardVisibility();
        this.renderStageHeaderAndOrb();
      });

      this.el.testVoiceBtn.addEventListener('click', () => {
        this.testSampleVoice('webspeech');
      });

      this.el.testGeminiVoiceBtn.addEventListener('click', () => {
        if (!this.settings.geminiApiKey) {
          this.showToast('กรุณากรอก Gemini API Key ก่อนทดสอบเสียง', 'warn');
          this.el.geminiApiKeyInput.focus();
          return;
        }
        this.testSampleVoice('gemini');
      });

      // Keyboard shortcuts
      document.addEventListener('keydown', (e) => {
        const activeTag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
        const isTyping = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
        const anyModalOpen = !this.el.settingsModal.classList.contains('hidden') ||
          !this.el.historyModal.classList.contains('hidden') ||
          !this.el.confirmModal.classList.contains('hidden');

        if (e.key === 'Escape' && anyModalOpen) {
          this.closeModal('settingsModal');
          this.closeModal('historyModal');
          this.closeModal('confirmModal');
          return;
        }

        if (isTyping || anyModalOpen) return;

        if (e.code === 'Space') {
          e.preventDefault();
          this.cancelAutoDrawTimer();
          this.drawNextNumber();
        } else if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          this.replayCurrentNumber();
        } else if (e.key === 'f' || e.key === 'F') {
          e.preventDefault();
          this.toggleFullscreen();
        }
      });
    }

    populateVoiceDropdown() {
      const voices = this.announcer.getVoices();
      const select = this.el.voiceSelect;
      select.innerHTML = '';

      if (!voices.length) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'ไม่พบเสียงสังเคราะห์ในเบราว์เซอร์นี้';
        select.appendChild(opt);
        this.el.voiceStatusNotice.textContent = 'เบราว์เซอร์นี้ยังไม่มีรายการเสียงอ่าน (สามารถใช้ Gemini AI TTS แทนได้)';
        return;
      }

      voices.forEach((voice) => {
        const opt = document.createElement('option');
        opt.value = voice.voiceURI;
        const isThai = (voice.lang || '').toLowerCase().startsWith('th');
        opt.textContent = `${isThai ? '🇹🇭 ' : ''}${voice.name} (${voice.lang})`;
        select.appendChild(opt);
      });

      if (this.settings.voicePreset && this.settings.voicePreset !== 'custom') {
        const resolved = this.ttsHelpers.resolveVoicePreset(voices, this.settings.voicePreset);
        if (resolved.voice) {
          select.value = resolved.voice.voiceURI;
          if (this.settings.voiceURI !== resolved.voice.voiceURI) {
            this.settings.voiceURI = resolved.voice.voiceURI;
            this.saveSettings();
          }
        }
        this.updateVoiceStatusNotice(resolved.voice);
        return;
      }

      const best = this.announcer.getBestVoice(this.settings.voiceURI);
      if (best) {
        select.value = best.voiceURI;
        if (this.settings.voiceURI !== best.voiceURI) {
          this.settings.voiceURI = best.voiceURI;
          this.saveSettings();
        }
      }

      this.updateVoiceStatusNotice(best);
    }

    applyVoicePreset(presetId, shouldPreview = false) {
      const voices = this.announcer.getVoices();
      const resolved = this.ttsHelpers.resolveVoicePreset(voices, presetId);
      this.settings.voicePreset = resolved.preset.id;
      this.settings.speechRate = resolved.rate;
      this.settings.speechPitch = resolved.pitch;
      if (resolved.voice) {
        this.settings.voiceURI = resolved.voice.voiceURI;
      }
      this.announcer.resetHealth();
      this.saveSettings();
      this.syncSettingsToUI();
      if (resolved.voice && this.el.voiceSelect) {
        this.el.voiceSelect.value = resolved.voice.voiceURI;
      }

      if (shouldPreview) {
        this.testSampleVoice('webspeech');
      }
    }

    renderVoicePresetSelection() {
      if (!this.el.voicePresetGrid) return;
      this.el.voicePresetGrid.querySelectorAll('[data-voice-preset]').forEach((btn) => {
        const isActive = btn.getAttribute('data-voice-preset') === this.settings.voicePreset;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', String(isActive));
      });
    }

    updateVoiceStatusNotice(bestVoice = null) {
      if (this.settings.voiceEngine === 'gemini') {
        this.el.voiceStatusNotice.textContent = this.settings.geminiApiKey
          ? `โหมด Gemini AI TTS (${this.settings.geminiVoice || 'Kore'}) — พร้อมใช้งาน`
          : 'โหมด Gemini AI TTS — กรุณาระบุ API Key ด้านล่าง (หากยังไม่ระบุจะใช้เสียงในเบราว์เซอร์แทน)';
        return;
      }

      const voices = this.announcer.getVoices();
      if (!voices.length) {
        this.el.voiceStatusNotice.textContent = 'เบราว์เซอร์นี้ยังไม่มีรายการเสียงอ่าน (สามารถใช้ Gemini AI TTS แทนได้)';
        return;
      }

      const activeBest = bestVoice || this.announcer.getBestVoice(this.settings.voiceURI);
      if (this.announcer.hasThaiVoice()) {
        this.el.voiceStatusNotice.textContent = `พร้อมใช้งาน: พบเสียงภาษาไทย (${activeBest ? activeBest.name : 'ระบบ'})`;
      } else {
        this.el.voiceStatusNotice.textContent = 'หมายเหตุ: เครื่องนี้ไม่มีเสียงอ่านภาษาไทยติดตั้งไว้ ระบบจะใช้เสียงเริ่มต้นของเบราว์เซอร์ (หรือเลือก Gemini AI TTS เพื่อเสียงภาษาไทยเต็มรูปแบบ)';
      }
    }

    syncSettingsToUI() {
      this.el.voiceEngineSelect.value = this.settings.voiceEngine;
      this.el.speechRateRange.value = String(this.settings.speechRate);
      this.el.speechRateVal.textContent = `${Number(this.settings.speechRate).toFixed(2).replace(/\.00$/, '.0')}x`;
      this.el.speechPitchRange.value = String(this.settings.speechPitch);
      this.el.speechPitchVal.textContent = Number(this.settings.speechPitch).toFixed(2).replace(/\.00$/, '.0');
      this.el.geminiApiKeyInput.value = this.settings.geminiApiKey || '';
      this.el.geminiVoiceSelect.value = this.settings.geminiVoice || 'Kore';
      this.el.geminiStyleInput.value = this.settings.geminiStyle || DEFAULT_SETTINGS.geminiStyle;
      this.el.phraseStyleSelect.value = this.settings.phraseStyle;
      this.el.spinSpeedSelect.value = this.settings.spinSpeed;
      this.el.autoDelaySelect.value = String(this.settings.autoDelay);
      this.el.speakDigitsCheckbox.checked = Boolean(this.settings.speakDigits);
      this.el.bingoModeCheckbox.checked = Boolean(this.settings.bingoMode);

      const isGemini = this.settings.voiceEngine === 'gemini';
      this.el.webSpeechSettings.classList.toggle('hidden', isGemini);
      this.el.geminiSettings.classList.toggle('hidden', !isGemini);

      if (isGemini) {
        this.el.voiceEngineLabel.textContent = 'Gemini AI Voice';
      } else {
        const presetInfo = this.ttsHelpers.VOICE_PRESETS?.[this.settings.voicePreset];
        this.el.voiceEngineLabel.textContent = presetInfo
          ? `AI: ${presetInfo.label}`
          : 'AI ในเบราว์เซอร์ (กำหนดเอง)';
      }

      this.renderVoicePresetSelection();
      this.updateVoiceStatusNotice();
      this.updateHeaderToggles();
    }

    updateHeaderToggles() {
      this.el.toggleVoiceBtn.classList.toggle('active', this.settings.voiceEnabled);
      this.el.toggleVoiceBtn.setAttribute('aria-pressed', String(this.settings.voiceEnabled));
      this.el.toggleSfxBtn.classList.toggle('active', this.settings.sfxEnabled);
      this.el.toggleSfxBtn.setAttribute('aria-pressed', String(this.settings.sfxEnabled));
    }

    drawNextNumber() {
      const available = this.getAvailableNumbers();
      if (this.isDrawing || available.length === 0) {
        if (available.length === 0) {
          this.stopAutoDraw();
          this.showToast('จับครบทั้ง 75 หมายเลขแล้ว กด “เริ่มรอบใหม่” เพื่อเล่นต่อ', 'warn');
        }
        return;
      }

      if (this.speechTriggerTimer) {
        clearTimeout(this.speechTriggerTimer);
        this.speechTriggerTimer = null;
      }
      if (this.isSpeaking || this.announcer.isBusy()) {
        this.announcer.stop();
      } else if (window.speechSynthesis && window.speechSynthesis.paused) {
        try {
          window.speechSynthesis.resume();
        } catch (_) {}
      }
      this.setSpeakingState(false);

      this.isDrawing = true;
      this.soundFx.ensureContext();
      this.updateControlsState();
      this.updateStatusBadge('drawing', 'กำลังสุ่มหมายเลข...');

      // Pick the winning number up-front using unbiased crypto RNG from remaining pool
      const chosenIndex = cryptoRandomInt(available.length);
      const chosenNumber = available[chosenIndex];

      const speedDurations = {
        off: 0,
        fast: 450,
        normal: 1000,
        dramatic: 2150,
      };
      const duration = speedDurations[this.settings.spinSpeed] ?? 1000;

      if (duration <= 0) {
        this.finalizeDraw(chosenNumber);
        return;
      }

      const startTime = performance.now();

      this.el.orbRing.classList.remove('pop');
      this.el.orbRing.classList.add('spinning');
      this.el.currentNumber.classList.remove('placeholder');
      this.el.drawOrderBadge.classList.add('hidden');
      this.el.bingoBadge.classList.toggle('hidden', !this.settings.bingoMode);
      this.el.speechPreviewText.textContent = 'กำลังสุ่มตัวเลขจากหมายเลขที่เหลือ...';

      const stepSpin = () => {
        const elapsed = performance.now() - startTime;
        const progress = Math.min(1, elapsed / duration);

        if (progress < 1) {
          // Display a visual preview number (from available pool, or random 1..75 if only 1 left)
          const previewNum = available.length > 1
            ? available[cryptoRandomInt(available.length)]
            : ((chosenNumber + Math.floor(elapsed / 60)) % TOTAL_NUMBERS) + 1;
          const previewBand = this.ttsHelpers.getBandInfo(previewNum);

          this.el.currentNumber.textContent = String(previewNum);
          this.el.orbRing.dataset.band = previewBand.band;
          if (this.settings.bingoMode) {
            this.el.bingoBadge.textContent = previewBand.letter;
          }

          this.soundFx.playTick(progress);

          // Gradually slow down tick interval from 45ms to ~140ms
          const nextDelay = 45 + Math.pow(progress, 2) * 110;
          this.spinTimer = setTimeout(stepSpin, nextDelay);
        } else {
          this.finalizeDraw(chosenNumber);
        }
      };

      stepSpin();
    }

    finalizeDraw(chosenNumber) {
      this.spinTimer = null;
      this.el.orbRing.classList.remove('spinning', 'pop');

      // Double-check duplicate safety before pushing
      if (!this.state.drawnNumbers.includes(chosenNumber)) {
        this.state.drawnNumbers.push(chosenNumber);
        this.saveState();
      }

      const drawOrder = this.state.drawnNumbers.length;
      const isRoundComplete = drawOrder >= TOTAL_NUMBERS;

      this.isDrawing = false;
      this.renderAll();

      const isNoAnim = this.settings.spinSpeed === 'off';
      if (!isNoAnim) {
        // Trigger landing pop animation without synchronous layout reflow
        requestAnimationFrame(() => {
          if (!this.isDrawing) {
            this.el.orbRing.classList.add('pop');
          }
        });
      }

      // Audio chime + lightweight confetti
      if (isRoundComplete) {
        this.soundFx.playCompleteFanfare();
        if (!isNoAnim) {
          this.confetti.launch(80, this.el.orbRing.getBoundingClientRect());
        }
        this.stopAutoDraw();
      } else {
        this.soundFx.playRevealChime();
        if (!isNoAnim) {
          const burstSize = this.autoDrawActive ? 16 : 32;
          this.confetti.launch(burstSize, this.el.orbRing.getBoundingClientRect());
        }
      }

      // Speak via AI after brief gap so chime doesn't mask the first word
      const { speechText, displayText } = this.ttsHelpers.buildAnnouncement(
        chosenNumber,
        this.settings,
        drawOrder
      );

      this.el.speechPreviewText.textContent = displayText;

      if (this.settings.voiceEnabled) {
        const speechDelay = this.settings.sfxEnabled ? 260 : 20;
        this.speechTriggerTimer = setTimeout(() => {
          this.speechTriggerTimer = null;
          this.speakText(speechText, () => {
            this.scheduleAutoDrawIfActive();
          });
        }, speechDelay);
      } else {
        this.scheduleAutoDrawIfActive();
      }
    }

    speakText(speechText, onComplete) {
      this.setSpeakingState(true);
      this.announcer.speak(speechText, this.settings, {
        onStart: () => {
          this.setSpeakingState(true);
        },
        onEnd: () => {
          this.setSpeakingState(false);
          if (typeof onComplete === 'function') {
            onComplete();
          }
        },
        onFallback: () => {
          this.showToast('ไม่สามารถใช้ Gemini TTS ได้ ระบบสลับไปใช้เสียง AI ในเบราว์เซอร์แทน', 'warn');
        },
      });
    }

    replayCurrentNumber() {
      const len = this.state.drawnNumbers.length;
      if (this.isDrawing || len === 0) return;

      const current = this.state.drawnNumbers[len - 1];
      const { speechText, displayText } = this.ttsHelpers.buildAnnouncement(
        current,
        this.settings,
        len
      );
      this.el.speechPreviewText.textContent = displayText;
      this.speakText(speechText, () => {
        this.scheduleAutoDrawIfActive();
      });
    }

    testSampleVoice(engineOverride) {
      const sampleNum = 42;
      const tempSettings = { ...this.settings, voiceEngine: engineOverride };
      const { speechText } = this.ttsHelpers.buildAnnouncement(sampleNum, tempSettings, 1);

      this.setSpeakingState(true);
      this.announcer.speak(speechText, tempSettings, {
        onStart: () => this.setSpeakingState(true),
        onEnd: () => this.setSpeakingState(false),
        onFallback: (err) => {
          this.showToast(`ทดสอบเสียง Gemini ไม่สำเร็จ: ${err.message}`, 'warn');
        },
      });
    }

    setSpeakingState(speaking) {
      this.isSpeaking = speaking;
      this.el.speechBox.classList.toggle('speaking', speaking);
      if (this.isDrawing) return;

      if (speaking) {
        this.updateStatusBadge('speaking', 'AI กำลังอ่านตัวเลข...');
      } else if (this.state.drawnNumbers.length >= TOTAL_NUMBERS) {
        this.updateStatusBadge('done', 'จับครบทั้ง 75 หมายเลขแล้ว');
      } else {
        this.updateStatusBadge('ready', 'พร้อมจับรางวัล');
      }
    }

    toggleAutoDraw() {
      if (this.autoDrawActive) {
        this.stopAutoDraw();
        return;
      }

      if (this.getAvailableNumbers().length === 0) {
        this.showToast('จับครบทั้ง 75 หมายเลขแล้ว กรุณาเริ่มรอบใหม่ก่อน', 'warn');
        return;
      }

      this.autoDrawActive = true;
      this.el.autoDrawBtn.classList.add('auto-active');
      this.el.autoDrawLabel.textContent = 'หยุดอัตโนมัติ';
      this.acquireWakeLock();
      this.showToast('เปิดโหมดจับอัตโนมัติแล้ว', 'success');

      if (!this.isDrawing && !this.isSpeaking) {
        this.drawNextNumber();
      }
    }

    stopAutoDraw() {
      this.autoDrawActive = false;
      this.cancelAutoDrawTimer();
      this.releaseWakeLock();
      this.el.autoDrawBtn.classList.remove('auto-active');
      this.el.autoDrawLabel.textContent = 'จับอัตโนมัติ';
    }

    async acquireWakeLock() {
      if (typeof navigator === 'undefined' || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') {
        return;
      }
      if (this.wakeLock) return;
      try {
        this.wakeLock = await navigator.wakeLock.request('screen');
        this.wakeLock.addEventListener('release', () => {
          this.wakeLock = null;
        });
      } catch (_) {
        // Ignore if browser/battery mode denies wake lock
      }
    }

    releaseWakeLock() {
      if (!this.wakeLock) return;
      try {
        this.wakeLock.release().catch(() => {});
      } catch (_) {}
      this.wakeLock = null;
    }

    cancelAutoDrawTimer() {
      if (this.autoDrawTimer) {
        clearTimeout(this.autoDrawTimer);
        this.autoDrawTimer = null;
      }
    }

    scheduleAutoDrawIfActive() {
      this.cancelAutoDrawTimer();
      if (!this.autoDrawActive) return;
      if (this.getAvailableNumbers().length === 0) {
        this.stopAutoDraw();
        return;
      }
      const delay = Number(this.settings.autoDelay) || 1000;
      this.autoDrawTimer = setTimeout(() => {
        this.autoDrawTimer = null;
        if (this.autoDrawActive && !this.isDrawing) {
          this.drawNextNumber();
        }
      }, delay);
    }

    requestNewRound() {
      if (this.isDrawing) return;
      if (this.state.drawnNumbers.length === 0) {
        this.showToast('ยังไม่มีตัวเลขที่ถูกจับในรอบนี้');
        return;
      }
      this.el.confirmDrawnCount.textContent = String(this.state.drawnNumbers.length);
      this.openModal('confirmModal');
    }

    startNewRound() {
      if (this.spinTimer) {
        clearTimeout(this.spinTimer);
        this.spinTimer = null;
      }
      if (this.speechTriggerTimer) {
        clearTimeout(this.speechTriggerTimer);
        this.speechTriggerTimer = null;
      }
      this.stopAutoDraw();
      this.announcer.stop();
      this.setSpeakingState(false);
      this.isDrawing = false;

      this.state.roundNumber += 1;
      this.state.drawnNumbers = [];
      this.saveState();

      this.el.orbRing.classList.remove('spinning', 'pop');
      this.el.speechPreviewText.textContent = 'เริ่มรอบใหม่แล้ว กดปุ่ม “จับตัวเลขสุ่ม” เพื่อเริ่มต้น (1–75)';
      this.renderAll(true);
      this.showToast(`เริ่มรอบที่ ${this.state.roundNumber} เรียบร้อย (1–75 พร้อมสุ่มใหม่ทั้งหมด)`, 'success');
    }

    renderAll(forceFullBoard = false) {
      this.renderStageHeaderAndOrb();
      this.renderBoardStates(forceFullBoard);
      this.renderProgress();
      this.renderRecentList();
      this.updateControlsState();
      if (!this.isDrawing && !this.isSpeaking) {
        if (this.state.drawnNumbers.length >= TOTAL_NUMBERS) {
          this.updateStatusBadge('done', 'จับครบทั้ง 75 หมายเลขแล้ว');
        } else {
          this.updateStatusBadge('ready', 'พร้อมจับรางวัล');
        }
      }
    }

    renderStageHeaderAndOrb() {
      this.el.roundNumberDisplay.textContent = String(this.state.roundNumber);

      const len = this.state.drawnNumbers.length;
      if (len === 0) {
        this.el.orbRing.dataset.band = 'none';
        this.el.bingoBadge.classList.add('hidden');
        this.el.currentNumber.textContent = '--';
        this.el.currentNumber.classList.add('placeholder');
        this.el.drawOrderBadge.classList.add('hidden');
        return;
      }

      const latestNum = this.state.drawnNumbers[len - 1];
      const bandInfo = this.ttsHelpers.getBandInfo(latestNum);

      this.el.orbRing.dataset.band = bandInfo.band;
      this.el.bingoBadge.textContent = bandInfo.letter;
      this.el.bingoBadge.classList.toggle('hidden', !this.settings.bingoMode);

      this.el.currentNumber.textContent = String(latestNum);
      this.el.currentNumber.classList.remove('placeholder');

      this.el.drawOrderBadge.textContent = `ลำดับที่ ${len} / ${TOTAL_NUMBERS}`;
      this.el.drawOrderBadge.classList.remove('hidden');

      if (!this.isDrawing && this.el.speechPreviewText.textContent.startsWith('กดปุ่ม')) {
        const { displayText } = this.ttsHelpers.buildAnnouncement(latestNum, this.settings, len);
        this.el.speechPreviewText.textContent = displayText;
      }
    }

    renderBoardVisibility() {
      const showBingo = Boolean(this.settings.bingoMode);
      this.el.numberBoard.querySelectorAll('.board-band-row').forEach((row) => {
        row.classList.toggle('no-bingo-header', !showBingo);
        const label = row.querySelector('.band-label');
        if (label) {
          label.classList.toggle('hidden', !showBingo);
        }
      });
    }

    renderBoardStates(forceFull = false) {
      const drawn = this.state.drawnNumbers;
      const len = drawn.length;
      const latestNum = len > 0 ? drawn[len - 1] : null;

      // Fast incremental path: only 2 cells change per normal draw
      if (!forceFull && this.boardRenderedCount >= 0 && len - this.boardRenderedCount === 1) {
        if (this.previousLatestNum !== null && this.previousLatestNum !== latestNum) {
          const prevCell = this.cellElements.get(this.previousLatestNum);
          if (prevCell) prevCell.classList.remove('latest');
        }
        if (latestNum !== null) {
          const latestCell = this.cellElements.get(latestNum);
          if (latestCell) {
            latestCell.classList.add('drawn', 'latest');
            latestCell.title = `หมายเลข ${latestNum} — จับแล้ว (ลำดับที่ ${len})`;
          }
        }
        this.previousLatestNum = latestNum;
        this.boardRenderedCount = len;
        return;
      }

      const orderMap = new Map();
      drawn.forEach((num, idx) => {
        orderMap.set(num, idx + 1);
      });

      for (let n = 1; n <= TOTAL_NUMBERS; n += 1) {
        const cell = this.cellElements.get(n);
        if (!cell) continue;

        const order = orderMap.get(n);
        const isDrawn = order !== undefined;
        const isLatest = n === latestNum;

        cell.classList.toggle('drawn', isDrawn);
        cell.classList.toggle('latest', isLatest);
        cell.title = isDrawn
          ? `หมายเลข ${n} — จับแล้ว (ลำดับที่ ${order})`
          : `หมายเลข ${n} — ยังไม่ถูกจับ`;
      }

      this.previousLatestNum = latestNum;
      this.boardRenderedCount = len;
    }

    renderProgress() {
      const drawn = this.state.drawnNumbers.length;
      const remaining = TOTAL_NUMBERS - drawn;
      const percent = Math.round((drawn / TOTAL_NUMBERS) * 100);

      this.el.drawnCount.textContent = String(drawn);
      this.el.remainingCount.textContent = String(remaining);
      this.el.progressPercent.textContent = `${percent}%`;
      this.el.progressFill.style.width = `${percent}%`;
      this.el.progressBar.setAttribute('aria-valuenow', String(drawn));
    }

    renderRecentList() {
      const container = this.el.recentList;
      container.innerHTML = '';

      const drawn = this.state.drawnNumbers;
      if (drawn.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'recent-empty';
        empty.textContent = 'ยังไม่มีตัวเลขที่ถูกจับในรอบนี้';
        container.appendChild(empty);
        return;
      }

      // Show up to 8 most recent numbers, newest first
      const recentSlice = drawn.slice(-8).reverse();
      recentSlice.forEach((num, idx) => {
        const bandInfo = this.ttsHelpers.getBandInfo(num);
        const pill = document.createElement('span');
        pill.className = `recent-pill${idx === 0 ? ' is-latest' : ''}`;
        pill.dataset.band = bandInfo.band;
        pill.textContent = this.settings.bingoMode ? `${bandInfo.letter}${num}` : String(num);
        pill.title = `จับเป็นลำดับที่ ${drawn.length - idx}`;
        container.appendChild(pill);
      });
    }

    renderFullHistoryModal() {
      const grid = this.el.fullHistoryGrid;
      grid.innerHTML = '';

      if (this.state.drawnNumbers.length === 0) {
        grid.innerHTML = '<p class="recent-empty">ยังไม่มีตัวเลขที่ถูกจับในรอบนี้</p>';
        return;
      }

      this.state.drawnNumbers.forEach((num, idx) => {
        const bandInfo = this.ttsHelpers.getBandInfo(num);
        const card = document.createElement('div');
        card.className = 'history-item-card';
        card.dataset.band = bandInfo.band;

        const orderEl = document.createElement('span');
        orderEl.className = 'history-item-order';
        orderEl.textContent = `#${idx + 1}`;

        const numEl = document.createElement('span');
        numEl.className = 'history-item-num';
        numEl.textContent = this.settings.bingoMode ? `${bandInfo.letter} ${num}` : String(num);

        card.appendChild(orderEl);
        card.appendChild(numEl);
        grid.appendChild(card);
      });
    }

    updateControlsState() {
      const remaining = TOTAL_NUMBERS - this.state.drawnNumbers.length;
      const isComplete = remaining <= 0;

      this.el.drawBtn.disabled = this.isDrawing || isComplete;
      if (this.isDrawing) {
        this.el.drawBtnLabel.textContent = 'กำลังสุ่มตัวเลข...';
      } else if (isComplete) {
        this.el.drawBtnLabel.textContent = 'จับครบ 75 หมายเลขแล้ว';
      } else {
        this.el.drawBtnLabel.textContent = 'จับตัวเลขสุ่ม';
      }

      this.el.replayVoiceBtn.disabled = this.isDrawing || this.state.drawnNumbers.length === 0;
      this.el.autoDrawBtn.disabled = isComplete;
      this.el.newRoundBtn.disabled = this.isDrawing;
    }

    updateStatusBadge(mode, text) {
      const badge = this.el.statusBadge;
      badge.className = `status-pill status-${mode}`;
      this.el.statusText.textContent = text;
    }

    openModal(modalId) {
      const modal = document.getElementById(modalId);
      if (modal) modal.classList.remove('hidden');
    }

    closeModal(modalId) {
      const modal = document.getElementById(modalId);
      if (modal) modal.classList.add('hidden');
    }

    toggleFullscreen() {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {
          this.showToast('เบราว์เซอร์ไม่อนุญาตโหมดเต็มจอ', 'warn');
        });
      } else {
        document.exitFullscreen().catch(() => {});
      }
    }

    updateFullscreenButton() {
      const isFull = Boolean(document.fullscreenElement);
      this.el.fullscreenBtn.classList.toggle('active', isFull);
      const label = this.el.fullscreenBtn.querySelector('span');
      if (label) {
        label.textContent = isFull ? 'ออกเต็มจอ' : 'เต็มจอ';
      }
    }

    showToast(message, variant = 'info') {
      const toast = document.createElement('div');
      toast.className = `toast toast-${variant}`;
      toast.textContent = message;
      this.el.toastContainer.appendChild(toast);

      setTimeout(() => {
        toast.remove();
      }, 3600);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    window.luckyDrawApp = new LuckyDrawApp();
  });
})();
