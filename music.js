const player = document.getElementById('music-player');
const trackPath = player?.dataset.track?.trim();

if (trackPath) {
  const track = resolveTrack(trackPath);
  if (track) setupMusic(player, track);
}

function resolveTrack(path) {
  try {
    const url = new URL(path, document.baseURI);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url;
  } catch {
    return undefined;
  }
}

function setupMusic(player, track) {
  const audio = document.getElementById('music-audio');
  const toggle = document.getElementById('music-toggle');
  const volume = document.getElementById('music-volume');
  const status = document.getElementById('music-status');
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  const activationEvents = ['click', 'pointerdown', 'pointerup', 'touchend', 'keydown'];
  const activationHint = 'Коснитесь экрана для звука.';

  let context;
  let gain;
  let buffer;
  let source;
  let position = 0;
  let startedAt = 0;
  let wantsPlayback = true;

  const audioSession = navigator.audioSession;
  if (audioSession) {
    try {
      // On iOS, music should use the media route in silent mode.
      audioSession.type = 'playback';
    } catch {
      // Keep playing with the browser's default audio routing.
    }
  }

  function setVolume() {
    const level = volume.valueAsNumber / 100;
    if (gain) {
      gain.gain.setTargetAtTime(level, context.currentTime, 0.02);
    } else {
      audio.volume = level;
    }
  }

  function isPlaying() {
    return context ? Boolean(source) && context.state === 'running' : !audio.paused;
  }

  function syncButton() {
    toggle.setAttribute('aria-pressed', String(isPlaying()));
  }

  function setStatus(message) {
    status.textContent = message;
    status.classList.toggle('sr-only', !message);
  }

  function addActivationListeners() {
    for (const event of activationEvents) {
      document.addEventListener(event, retryOnActivation, true);
    }
  }

  function removeActivationListeners() {
    for (const event of activationEvents) {
      document.removeEventListener(event, retryOnActivation, true);
    }
  }

  function retryOnActivation(event) {
    if (!event.isTrusted || toggle.contains(event.target)) return;
    if (event.type === 'pointerdown' && event.pointerType !== 'mouse') return;
    play();
  }

  function startBuffer() {
    if (!wantsPlayback || !buffer || context?.state !== 'running') return;
    if (!source) {
      // The audio engine loops sample-to-sample without waiting for a media event.
      const loop = context.createBufferSource();
      loop.buffer = buffer;
      loop.loop = true;
      loop.connect(gain);
      loop.start(0, position);
      source = loop;
      startedAt = context.currentTime;
    }
    removeActivationListeners();
    setStatus('');
    syncButton();
  }

  function onAudioContextStateChange() {
    if (context?.state === 'running') {
      startBuffer();
    } else if (wantsPlayback) {
      addActivationListeners();
      if (buffer && !document.hidden) setStatus(activationHint);
    }
    syncButton();
  }

  function resumeWhenVisible() {
    if (document.hidden || !wantsPlayback || isPlaying()) return;
    addActivationListeners();
    play();
  }

  function play() {
    if (!wantsPlayback) return;
    if (context?.state === 'closed') {
      useNativeAudio();
      return;
    }
    if (context) {
      if (context.state === 'running') {
        startBuffer();
      } else {
        // Autoplay may leave this promise pending. A gesture can retry independently.
        const activeContext = context;
        void activeContext.resume().then(startBuffer).catch((error) => {
          if (!wantsPlayback || context !== activeContext) return;
          if (error.name === 'NotAllowedError') setStatus(activationHint);
          else useNativeAudio();
        });
      }
    } else {
      if (audio.error) audio.load();
      void audio.play().catch((error) => {
        if (!wantsPlayback || error.name === 'AbortError') return;
        setStatus(error.name === 'NotAllowedError' ? activationHint : 'Трек недоступен.');
      });
    }
  }

  function pause() {
    wantsPlayback = false;
    removeActivationListeners();
    if (source) {
      position = (position + context.currentTime - startedAt) % buffer.duration;
      source.stop();
      source.disconnect();
      source = undefined;
    } else {
      audio.pause();
    }
    syncButton();
  }

  function useNativeAudio() {
    const previous = context;
    source?.disconnect();
    source = undefined;
    context = undefined;
    gain = undefined;
    if (previous && previous.state !== 'closed') void previous.close().catch(() => {});
    audio.src = track.href;
    audio.preload = 'auto';
    setVolume();
    if (wantsPlayback) {
      addActivationListeners();
      play();
    }
  }

  async function loadBuffer(decoder) {
    try {
      const response = await fetch(track);
      if (!response.ok) throw new Error('Audio download failed');
      const decoded = await decoder.decodeAudioData(await response.arrayBuffer());
      if (context !== decoder) return;
      buffer = decoded;
    } catch {
      if (context === decoder) useNativeAudio();
      return;
    }
    onAudioContextStateChange();
  }

  toggle.textContent = 'Музыка';
  volume.disabled = false;
  player.hidden = false;

  volume.addEventListener('input', setVolume);
  audio.addEventListener('play', () => {
    removeActivationListeners();
    setStatus('');
    syncButton();
  });
  audio.addEventListener('pause', () => {
    if (wantsPlayback) addActivationListeners();
    syncButton();
  });
  audio.addEventListener('error', () => {
    syncButton();
    setStatus('Трек недоступен.');
  });

  toggle.addEventListener('click', () => {
    if (isPlaying()) {
      pause();
    } else {
      wantsPlayback = true;
      setStatus('');
      play();
    }
  });

  addActivationListeners();
  document.addEventListener('visibilitychange', resumeWhenVisible);
  window.addEventListener('pageshow', resumeWhenVisible);

  if (AudioContext && track.origin === location.origin) {
    try {
      context = new AudioContext();
      gain = context.createGain();
      gain.gain.value = volume.valueAsNumber / 100;
      gain.connect(context.destination);
      context.addEventListener('statechange', onAudioContextStateChange);
    } catch {
      useNativeAudio();
      return;
    }
    void loadBuffer(context);
    play();
  } else {
    useNativeAudio();
  }
}
