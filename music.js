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

  function play() {
    if (!wantsPlayback) return;
    if (context) {
      if (context.state === 'running') {
        startBuffer();
      } else {
        // Autoplay may leave this promise pending. A gesture can retry independently.
        void context.resume().then(startBuffer).catch(() => {});
      }
    } else {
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
    context = undefined;
    gain = undefined;
    if (previous) void previous.close().catch(() => {});
    audio.src = track.href;
    setVolume();
    play();
  }

  async function loadBuffer(decoder) {
    try {
      const response = await fetch(track);
      if (!response.ok) throw new Error('Audio download failed');
      buffer = await decoder.decodeAudioData(await response.arrayBuffer());
    } catch {
      useNativeAudio();
      return;
    }
    startBuffer();
    if (wantsPlayback && decoder.state === 'suspended') setStatus(activationHint);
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
  audio.addEventListener('pause', syncButton);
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

  for (const event of activationEvents) {
    document.addEventListener(event, retryOnActivation, true);
  }

  if (AudioContext && track.origin === location.origin) {
    try {
      context = new AudioContext();
      gain = context.createGain();
      gain.gain.value = volume.valueAsNumber / 100;
      gain.connect(context.destination);
      context.addEventListener('statechange', syncButton);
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
