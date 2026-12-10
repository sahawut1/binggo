(function (global) {
  'use strict';

  const THAI_DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
  const BINGO_BANDS = [
    { max: 15, letter: 'B', thai: 'บี', band: 'b' },
    { max: 30, letter: 'I', thai: 'ไอ', band: 'i' },
    { max: 45, letter: 'N', thai: 'เอ็น', band: 'n' },
    { max: 60, letter: 'G', thai: 'จี', band: 'g' },
    { max: 75, letter: 'O', thai: 'โอ', band: 'o' },
  ];

  const VOICE_PRESETS = {
    female_clear: {
      id: 'female_clear',
      label: 'เสียงผู้หญิง',
      genderHint: 'female',
      rate: 1.0,
      pitchMatched: 1.04,
      pitchFallback: 1.05,
    },
    male_deep: {
      id: 'male_deep',
      label: 'เสียงผู้ชาย',
      genderHint: 'male',
      rate: 0.95,
      pitchMatched: 0.96,
      pitchFallback: 0.65,
    },
    mc_energetic: {
      id: 'mc_energetic',
      label: 'พิธีกรคึกคัก',
      genderHint: 'any',
      rate: 1.15,
      pitchMatched: 1.16,
      pitchFallback: 1.16,
    },
    announcer_formal: {
      id: 'announcer_formal',
      label: 'ผู้ประกาศข่าว',
      genderHint: 'male',
      rate: 0.88,
      pitchMatched: 0.9,
      pitchFallback: 0.78,
    },
    bright_playful: {
      id: 'bright_playful',
      label: 'เสียงใสสดใส',
      genderHint: 'female',
      rate: 1.08,
      pitchMatched: 1.32,
      pitchFallback: 1.36,
    },
  };

  const MALE_VOICE_RE = /niwat|sarawut|somchai|anan|male|\bman\b|หนุ่ม|ชาย|david|mark|daniel|george|guy|andrew|christopher/i;
  const FEMALE_VOICE_RE = /premwadee|pattara|kanya|narisa|female|woman|หญิง|สาว|google ภาษาไทย|zira|samantha|aria|jenny/i;

  function findVoiceForPreset(voices, presetId) {
    const preset = VOICE_PRESETS[presetId] || VOICE_PRESETS.female_clear;
    const list = Array.isArray(voices) ? voices : [];
    const thVoices = list.filter((v) => (v.lang || '').toLowerCase().startsWith('th'));
    const pool = thVoices.length ? thVoices : list;

    if (!pool.length) {
      return { preset, voice: null, genderMatched: false };
    }

    if (preset.genderHint === 'male') {
      const matched = pool.find((v) => MALE_VOICE_RE.test(v.name || ''));
      if (matched) return { preset, voice: matched, genderMatched: true };
      return { preset, voice: pool[0], genderMatched: false };
    }

    if (preset.genderHint === 'female') {
      const matched = pool.find((v) => FEMALE_VOICE_RE.test(v.name || ''));
      if (matched) return { preset, voice: matched, genderMatched: true };
      return { preset, voice: pool[0], genderMatched: false };
    }

    return { preset, voice: pool[0], genderMatched: true };
  }

  function resolveVoicePreset(voices, presetId) {
    const { preset, voice, genderMatched } = findVoiceForPreset(voices, presetId);
    const pitch = genderMatched ? preset.pitchMatched : preset.pitchFallback;
    return {
      preset,
      voice,
      genderMatched,
      rate: preset.rate,
      pitch,
    };
  }

  function getBandInfo(num) {
    for (const item of BINGO_BANDS) {
      if (num <= item.max) return item;
    }
    return BINGO_BANDS[4];
  }

  function digitsToThaiWords(num) {
    return String(num)
      .split('')
      .map((ch) => THAI_DIGITS[Number(ch)] ?? ch)
      .join(' ');
  }

  /**
   * Builds the spoken script and display text for a drawn number.
   */
  function buildAnnouncement(num, options = {}, drawIndex = 1) {
    const phraseStyle = options.phraseStyle || 'numberOnly';
    const speakDigits = Boolean(options.speakDigits);
    const bandInfo = getBandInfo(num);

    let speechText = '';
    let displayText = '';

    switch (phraseStyle) {
      case 'host': {
        const templates = [
          `หมายเลขที่ออก ได้แก่ หมายเลข ${num}`,
          `เลขที่จับได้คือ หมายเลข ${num}`,
          `ขอเชิญพบกับ หมายเลข ${num}`,
        ];
        const chosen = templates[(Math.max(1, drawIndex) - 1) % templates.length];
        speechText = chosen;
        displayText = chosen;
        break;
      }
      case 'repeat':
        speechText = `หมายเลข ${num}... ย้ำอีกครั้ง หมายเลข ${num}`;
        displayText = `หมายเลข ${num} (ย้ำอีกครั้ง ${num})`;
        break;
      case 'numberOnly':
        speechText = `${num}`;
        displayText = `ตัวเลขที่ออก: ${num}`;
        break;
      case 'bingo':
        speechText = `${bandInfo.thai} ${num}`;
        displayText = `${bandInfo.letter} ${num} (${bandInfo.thai} ${num})`;
        break;
      case 'standard':
      default:
        speechText = `หมายเลข ${num}`;
        displayText = `หมายเลข ${num}`;
        break;
    }

    if (speakDigits && num >= 10) {
      const digitWords = digitsToThaiWords(num);
      speechText += `, ${digitWords}`;
      displayText += ` — ${digitWords}`;
    }

    return { speechText, displayText, bandInfo };
  }

  /**
   * Wraps raw linear 16-bit PCM bytes into a playable WAV Blob.
   */
  function pcmBase64ToWavBlob(base64Data, sampleRate = 24000) {
    const binary = atob(base64Data);
    const pcmLength = binary.length;
    const buffer = new ArrayBuffer(44 + pcmLength);
    const view = new DataView(buffer);

    const writeString = (offset, str) => {
      for (let i = 0; i < str.length; i += 1) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    const numChannels = 1;
    const bitsPerSample = 16;
    const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
    const blockAlign = numChannels * (bitsPerSample / 8);

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + pcmLength, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    writeString(36, 'data');
    view.setUint32(40, pcmLength, true);

    const bytes = new Uint8Array(buffer, 44);
    for (let i = 0; i < pcmLength; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }

    return new Blob([buffer], { type: 'audio/wav' });
  }

  function parseSampleRateFromMime(mimeType) {
    if (!mimeType) return 24000;
    const match = /rate=(\d+)/i.exec(mimeType);
    return match ? Number(match[1]) : 24000;
  }

  /**
   * Ranks voices so natural Thai voices appear first.
   */
  function scoreVoice(voice) {
    const lang = (voice.lang || '').toLowerCase();
    const name = (voice.name || '').toLowerCase();
    let score = 0;

    if (lang.startsWith('th')) score += 1000;
    else if (lang.startsWith('en')) score += 200;

    if (name.includes('natural') || name.includes('neural') || name.includes('online')) score += 150;
    if (name.includes('google')) score += 120;
    if (name.includes('premwadee') || name.includes('niwat') || name.includes('pattara')) score += 100;
    if (voice.default) score += 20;

    return score;
  }

  class VoiceAnnouncer {
    constructor() {
      this.synth = global.speechSynthesis || null;
      this.voices = [];
      this.activeUtterance = null;
      this.activeAudio = null;
      this.activeObjectUrl = null;
      this.activeAbortController = null;
      this.speakTimer = null;
      this.startGuardTimer = null;
      this.retryTimer = null;
      this.watchdogTimer = null;
      this.keepAliveTimer = null;
      this.lastCancelAt = 0;
      this.remoteFailureCount = 0;
      this.remoteCooldownDraws = 0;
      this.speakSessionId = 0;
      this.onVoicesUpdated = null;

      if (this.synth) {
        this.refreshVoices();
        if (typeof this.synth.addEventListener === 'function') {
          this.synth.addEventListener('voiceschanged', () => this.refreshVoices());
        } else {
          this.synth.onvoiceschanged = () => this.refreshVoices();
        }
      }
    }

    refreshVoices() {
      if (!this.synth) {
        this.voices = [];
        return [];
      }
      const raw = this.synth.getVoices() || [];
      this.voices = raw.slice().sort((a, b) => scoreVoice(b) - scoreVoice(a));
      if (typeof this.onVoicesUpdated === 'function') {
        this.onVoicesUpdated(this.voices);
      }
      return this.voices;
    }

    getLiveVoices() {
      if (!this.synth) return [];
      const raw = this.synth.getVoices() || [];
      if (raw.length > 0) {
        this.voices = raw.slice().sort((a, b) => scoreVoice(b) - scoreVoice(a));
      }
      return this.voices;
    }

    getVoices() {
      const live = this.getLiveVoices();
      if (!live.length) {
        this.refreshVoices();
      }
      return this.voices;
    }

    getBestVoice(preferredVoiceURI) {
      const voices = this.getVoices();
      if (!voices.length) return null;
      if (preferredVoiceURI) {
        const matched = voices.find((v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI);
        if (matched) return matched;
      }
      return voices[0];
    }

    getLocalFallbackVoice(excludeVoiceURI = '') {
      const voices = this.getVoices();
      return voices.find(
        (v) =>
          (v.lang || '').toLowerCase().startsWith('th') &&
          v.localService &&
          v.voiceURI !== excludeVoiceURI
      ) || null;
    }

    resetHealth() {
      this.remoteFailureCount = 0;
      this.remoteCooldownDraws = 0;
      if (this.synth) {
        try {
          this.synth.cancel();
          this.lastCancelAt = Date.now();
        } catch (_) {}
      }
    }

    hasThaiVoice() {
      return this.getVoices().some((v) => (v.lang || '').toLowerCase().startsWith('th'));
    }

    isBusy() {
      return Boolean(
        this.activeUtterance ||
        this.activeAudio ||
        this.activeAbortController ||
        this.speakTimer ||
        this.startGuardTimer ||
        this.retryTimer ||
        (this.synth && (this.synth.speaking || this.synth.pending))
      );
    }

    stop() {
      this.speakSessionId += 1;

      if (this.speakTimer) {
        clearTimeout(this.speakTimer);
        this.speakTimer = null;
      }
      if (this.startGuardTimer) {
        clearTimeout(this.startGuardTimer);
        this.startGuardTimer = null;
      }
      if (this.retryTimer) {
        clearTimeout(this.retryTimer);
        this.retryTimer = null;
      }
      if (this.watchdogTimer) {
        clearTimeout(this.watchdogTimer);
        this.watchdogTimer = null;
      }
      if (this.keepAliveTimer) {
        clearInterval(this.keepAliveTimer);
        this.keepAliveTimer = null;
      }
      if (this.activeUtterance) {
        this.activeUtterance.onstart = null;
        this.activeUtterance.onend = null;
        this.activeUtterance.onerror = null;
        this.activeUtterance = null;
      }
      if (this.activeAbortController) {
        this.activeAbortController.abort();
        this.activeAbortController = null;
      }
      if (this.activeAudio) {
        try {
          this.activeAudio.pause();
          this.activeAudio.src = '';
        } catch (_) {
          // ignore audio cleanup error
        }
        this.activeAudio = null;
      }
      if (this.activeObjectUrl) {
        URL.revokeObjectURL(this.activeObjectUrl);
        this.activeObjectUrl = null;
      }
      if (this.synth && (this.synth.speaking || this.synth.pending)) {
        try {
          this.synth.cancel();
          this.lastCancelAt = Date.now();
        } catch (_) {
          // ignore cancel error
        }
      }
      this.activeUtterance = null;
    }

    /**
     * Speaks a given script using either Gemini TTS or Web Speech API.
     */
    async speak(text, settings = {}, callbacks = {}) {
      this.stop();
      const sessionId = this.speakSessionId;
      const { onStart, onEnd, onFallback } = callbacks;

      if (settings.voiceEngine === 'gemini' && settings.geminiApiKey && settings.geminiApiKey.trim()) {
        try {
          await this.speakWithGemini(text, settings, sessionId, onStart, onEnd);
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          if (sessionId !== this.speakSessionId) return;
          if (typeof onFallback === 'function') {
            onFallback(err);
          }
          // Fall through cleanly to Web Speech API
        }
      }

      await this.speakWithWebSpeech(text, settings, sessionId, onStart, onEnd);
    }

    async speakWithGemini(text, settings, sessionId, onStart, onEnd) {
      const apiKey = settings.geminiApiKey.trim();
      const voiceName = settings.geminiVoice || 'Kore';
      const stylePrompt = (settings.geminiStyle || 'พูดภาษาไทยด้วยน้ำเสียงพิธีกรที่ชัดเจน สนุกสนาน').trim();
      const promptText = stylePrompt ? `${stylePrompt}: "${text}"` : text;

      const controller = new AbortController();
      this.activeAbortController = controller;

      const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent';
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: promptText }],
            },
          ],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName,
                },
              },
            },
          },
        }),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new Error(`Gemini TTS error (${response.status}): ${errBody.slice(0, 120)}`);
      }

      const data = await response.json();
      if (sessionId !== this.speakSessionId) return;

      const parts = data?.candidates?.[0]?.content?.parts || [];
      const audioPart = parts.find((p) => p.inlineData && p.inlineData.data);
      if (!audioPart) {
        throw new Error('ไม่พบข้อมูลเสียงจาก Gemini TTS');
      }

      const sampleRate = parseSampleRateFromMime(audioPart.inlineData.mimeType);
      const wavBlob = pcmBase64ToWavBlob(audioPart.inlineData.data, sampleRate);
      const objectUrl = URL.createObjectURL(wavBlob);

      this.activeAbortController = null;
      this.activeObjectUrl = objectUrl;

      await new Promise((resolve, reject) => {
        const audio = new Audio(objectUrl);
        this.activeAudio = audio;

        const finish = () => {
          if (this.activeObjectUrl === objectUrl) {
            URL.revokeObjectURL(objectUrl);
            this.activeObjectUrl = null;
          }
          if (this.activeAudio === audio) {
            this.activeAudio = null;
          }
          if (typeof onEnd === 'function' && sessionId === this.speakSessionId) {
            onEnd();
          }
          resolve();
        };

        audio.onplay = () => {
          if (typeof onStart === 'function' && sessionId === this.speakSessionId) {
            onStart();
          }
        };
        audio.onended = finish;
        audio.onerror = () => {
          finish();
          reject(new Error('เล่นไฟล์เสียงจาก Gemini ไม่สำเร็จ'));
        };

        audio.play().catch((playErr) => {
          finish();
          reject(playErr);
        });
      });
    }

    speakWithWebSpeech(text, settings, sessionId, onStart, onEnd) {
      return new Promise((resolve) => {
        if (!this.synth) {
          if (typeof onEnd === 'function') onEnd();
          resolve();
          return;
        }

        let settled = false;
        const cleanupUtterance = (u) => {
          if (!u) return;
          u.onstart = null;
          u.onend = null;
          u.onerror = null;
        };

        const clearSpeechTimers = () => {
          if (this.startGuardTimer) {
            clearTimeout(this.startGuardTimer);
            this.startGuardTimer = null;
          }
          if (this.retryTimer) {
            clearTimeout(this.retryTimer);
            this.retryTimer = null;
          }
          if (this.watchdogTimer) {
            clearTimeout(this.watchdogTimer);
            this.watchdogTimer = null;
          }
          if (this.keepAliveTimer) {
            clearInterval(this.keepAliveTimer);
            this.keepAliveTimer = null;
          }
        };

        const finish = () => {
          if (settled) return;
          settled = true;
          clearSpeechTimers();
          if (this.activeUtterance && sessionId === this.speakSessionId) {
            cleanupUtterance(this.activeUtterance);
            this.activeUtterance = null;
          }
          if (typeof onEnd === 'function' && sessionId === this.speakSessionId) {
            onEnd();
          }
          resolve();
        };

        const cancelStuckSynth = () => {
          try {
            if (this.synth && (this.synth.speaking || this.synth.pending || this.synth.paused)) {
              this.synth.cancel();
              this.lastCancelAt = Date.now();
            }
          } catch (_) {}
        };

        const attemptSpeak = (attempt = 0, preClearedQueue = false) => {
          if (settled || sessionId !== this.speakSessionId) {
            finish();
            return;
          }

          clearSpeechTimers();

          // If Chromium still has a lingering utterance queued, flush it before speaking
          if (!preClearedQueue && (this.synth.speaking || this.synth.pending)) {
            cancelStuckSynth();
            this.retryTimer = setTimeout(() => {
              this.retryTimer = null;
              attemptSpeak(attempt, true);
            }, 140);
            return;
          }

          const utterance = new SpeechSynthesisUtterance(text);
          let selectedVoice = this.getBestVoice(settings.voiceURI);

          // Skip temporarily degraded remote voice during cooldown window
          if (
            selectedVoice &&
            selectedVoice.localService === false &&
            this.remoteCooldownDraws > 0
          ) {
            this.remoteCooldownDraws -= 1;
            const localBackup = this.getLocalFallbackVoice(selectedVoice.voiceURI);
            if (localBackup) {
              selectedVoice = localBackup;
            }
          } else if (attempt >= 2 && selectedVoice && selectedVoice.localService === false) {
            const localBackup = this.getLocalFallbackVoice(selectedVoice.voiceURI);
            selectedVoice = localBackup || null;
          }

          if (selectedVoice) {
            utterance.voice = selectedVoice;
            utterance.lang = selectedVoice.lang || 'th-TH';
          } else {
            utterance.lang = 'th-TH';
          }

          utterance.rate = Number(settings.speechRate) || 1.0;
          utterance.pitch = Number(settings.speechPitch) || 1.0;
          utterance.volume = 1.0;

          let hasStarted = false;

          const scheduleRetryOrFinish = (reason) => {
            if (settled || sessionId !== this.speakSessionId) return;
            cleanupUtterance(utterance);
            cancelStuckSynth();

            const maxAttempt = selectedVoice && selectedVoice.localService === false ? 2 : 1;
            if (attempt < maxAttempt) {
              if (attempt === 1 && selectedVoice && selectedVoice.localService === false) {
                this.remoteFailureCount += 1;
                if (this.remoteFailureCount >= 2) {
                  this.remoteCooldownDraws = 10;
                }
              }
              clearSpeechTimers();
              const backoff = attempt === 0 ? 140 : 220;
              this.retryTimer = setTimeout(() => {
                this.retryTimer = null;
                attemptSpeak(attempt + 1, true);
              }, backoff);
              return;
            }

            if (reason === 'timeout' || reason === 'error') {
              // Force clear queue so next draw never stacks behind dead speech
              try {
                this.synth.cancel();
                this.lastCancelAt = Date.now();
              } catch (_) {}
            }
            finish();
          };

          utterance.onstart = () => {
            hasStarted = true;
            if (this.startGuardTimer) {
              clearTimeout(this.startGuardTimer);
              this.startGuardTimer = null;
            }
            if (typeof onStart === 'function' && sessionId === this.speakSessionId) {
              onStart();
            }
          };

          utterance.onend = () => {
            if (hasStarted && (!selectedVoice || selectedVoice.localService === false)) {
              this.remoteFailureCount = 0;
              this.remoteCooldownDraws = 0;
            }
            finish();
          };

          utterance.onerror = (ev) => {
            if (settled || sessionId !== this.speakSessionId) return;
            const errType = ev && ev.error ? ev.error : '';
            if (errType === 'canceled' || errType === 'interrupted') {
              finish();
              return;
            }
            scheduleRetryOrFinish('error');
          };

          cleanupUtterance(this.activeUtterance);
          this.activeUtterance = utterance;

          // Recover quickly if Chromium drops or stalls the utterance before onstart
          this.startGuardTimer = setTimeout(() => {
            this.startGuardTimer = null;
            if (hasStarted || settled || sessionId !== this.speakSessionId) return;
            scheduleRetryOrFinish('timeout');
          }, 1500);

          // Keep-alive nudge if Chrome silently pauses mid-speech
          this.keepAliveTimer = setInterval(() => {
            if (settled || sessionId !== this.speakSessionId) return;
            if (this.synth && this.synth.paused) {
              try {
                this.synth.resume();
              } catch (_) {}
            }
          }, 2500);

          const maxDurationMs = Math.min(8000, Math.max(3600, String(text).length * 230));
          this.watchdogTimer = setTimeout(() => {
            if (settled || sessionId !== this.speakSessionId) return;
            cleanupUtterance(utterance);
            try {
              this.synth.cancel();
              this.lastCancelAt = Date.now();
            } catch (_) {}
            finish();
          }, maxDurationMs);

          try {
            if (this.synth.paused) {
              this.synth.resume();
            }
            this.synth.speak(utterance);
          } catch (_) {
            finish();
          }
        };

        // Only wait after cancel() if an active stream was actually interrupted
        const sinceCancel = Date.now() - this.lastCancelAt;
        const initialDelay = sinceCancel < 120 ? 130 - sinceCancel : 15;

        this.speakTimer = setTimeout(() => {
          this.speakTimer = null;
          attemptSpeak(0, false);
        }, initialDelay);
      });
    }
  }

  global.VoiceAnnouncer = VoiceAnnouncer;
  global.LuckyDrawTTSHelpers = {
    buildAnnouncement,
    getBandInfo,
    VOICE_PRESETS,
    resolveVoicePreset,
  };
})(window);
