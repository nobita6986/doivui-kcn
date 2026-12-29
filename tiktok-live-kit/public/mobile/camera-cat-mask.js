// An optional overlay on the existing MC video. Only the worker sees the sampled pixels.
(function () {
  const DETECTION_INTERVAL = 120;
  const FRAME_INTERVAL = 1000 / 24;
  const FACE_LIFETIME = 420;
  const LOAD_TIMEOUT = 18000;
  const DETECTION_TIMEOUT = 2500;
  const MAX_SAMPLE_SIDE = 256;
  const ASSETS = '/mobile/face-mask/';
  const EFFECT_FILES = {
    cat: 'cat.svg',
    bunny: 'bunny.svg',
    bear: 'bear.svg',
    hearts: 'hearts.svg',
    blush: 'blush.svg',
    'heart-glasses': 'heart-glasses.svg',
    stars: 'stars.svg',
    crown: 'crown.svg',
    panda: 'panda.svg',
  };

  function maskPose(landmarks, sourceWidth, sourceHeight, width, height, useEyeAnchor) {
    if (!landmarks) return null;
    // The raw video uses object-fit: cover. Mirroring is applied to both layers in CSS.
    const scale = Math.max(width / sourceWidth, height / sourceHeight);
    const scaledWidth = sourceWidth * scale;
    const scaledHeight = sourceHeight * scale;
    const [leftEye, rightEye, nose] = landmarks.map(([x, y]) => ({
      x: (x - 0.5) * scaledWidth + width / 2,
      y: (y - 0.5) * scaledHeight + height / 2,
    }));
    const dx = rightEye.x - leftEye.x;
    const dy = rightEye.y - leftEye.y;
    const eyes = Math.hypot(dx, dy);
    if (eyes < width * 0.055 || nose.x < 0 || nose.x > width || nose.y < 0 || nose.y > height) return null;
    const anchor = useEyeAnchor ? { x: (leftEye.x + rightEye.x) / 2, y: (leftEye.y + rightEye.y) / 2 } : nose;
    return { x: anchor.x, y: anchor.y, eyes, angle: Math.atan2(dy, dx) };
  }

  window.createCameraFaceEffects = function (video, canvas, onState) {
    if (typeof Worker !== 'function' || typeof WebAssembly !== 'object') return null;
    const useVideoFrames = Boolean(video.requestVideoFrameCallback && video.cancelVideoFrameCallback);
    const requestFrame = useVideoFrames ? video.requestVideoFrameCallback.bind(video) : window.requestAnimationFrame.bind(window);
    const cancelFrame = useVideoFrames ? video.cancelVideoFrameCallback.bind(video) : window.cancelAnimationFrame.bind(window);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const loadedArtwork = new Map();
    let effect = 'off';
    let worker = null;
    let loadTimer = null;
    let frameId = null;
    let output = null;
    let sample = null;
    let input = null;
    let artwork = null;
    let loadingImage = null;
    let ready = false;
    let pending = null;
    let face = null;
    let pose = null;
    let opacity = 0;
    let nextDrawAt = 0;
    let nextDetectionAt = 0;

    function hide() {
      if (frameId !== null) cancelFrame(frameId);
      frameId = null;
      face = null;
      pose = null;
      opacity = 0;
      canvas.hidden = true;
    }

    function stop(state) {
      clearTimeout(loadTimer);
      worker?.terminate();
      effect = 'off';
      worker = null;
      artwork = null;
      loadingImage = null;
      pending = null;
      ready = false;
      hide();
      onState(state);
    }

    function fail(detail) {
      if (detail) console.warn('Hiệu ứng Camera MC:', detail);
      stop('failed');
    }

    function schedule() {
      if (ready && !document.hidden && frameId === null) frameId = requestFrame(renderFrame);
    }

    function sampleFrame(now, sourceWidth, sourceHeight) {
      const scale = Math.min(1, MAX_SAMPLE_SIDE / Math.max(sourceWidth, sourceHeight));
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));
      if (sample.width !== width || sample.height !== height) {
        sample.width = width;
        sample.height = height;
      }
      input.drawImage(video, 0, 0, width, height);
      const pixels = input.getImageData(0, 0, width, height).data;
      pending = { at: now, stream: video.srcObject, sourceWidth, sourceHeight };
      nextDetectionAt = now + DETECTION_INTERVAL;
      worker.postMessage({ pixels, width, height }, [pixels.buffer]);
    }

    function drawMask(now, sourceWidth, sourceHeight) {
      const width = video.clientWidth;
      const height = video.clientHeight;
      if (!width || !height) return;
      const scale = Math.min(devicePixelRatio || 1, 360 / width, 480 / height);
      const pixelWidth = Math.max(1, Math.round(width * scale));
      const pixelHeight = Math.max(1, Math.round(height * scale));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
        pose = null;
        opacity = 0;
      }

      const fresh = face && face.stream === video.srcObject && now - face.at < FACE_LIFETIME
        && face.sourceWidth === sourceWidth && face.sourceHeight === sourceHeight;
      const next = fresh ? maskPose(face.landmarks, sourceWidth, sourceHeight, pixelWidth, pixelHeight, effect === 'heart-glasses') : null;
      opacity = next ? Math.min(1, opacity + 0.24) : Math.max(0, opacity - 0.24);
      if (!opacity) {
        pose = null;
        canvas.hidden = true;
        return;
      }
      if (next) {
        if (!pose) {
          pose = next;
        } else {
          pose.x += (next.x - pose.x) * 0.58;
          pose.y += (next.y - pose.y) * 0.58;
          pose.eyes += (next.eyes - pose.eyes) * 0.58;
          pose.angle += (next.angle - pose.angle) * 0.58;
        }
      }
      output.clearRect(0, 0, pixelWidth, pixelHeight);
      output.save();
      output.globalAlpha = opacity;
      output.translate(pose.x, pose.y);
      output.rotate(pose.angle);
      const animated = effect === 'hearts' || effect === 'stars';
      const pulse = animated && !reducedMotion.matches ? 1 + Math.sin(now / 160) * 0.035 : 1;
      const maskScale = pose.eyes / 100 * pulse;
      output.scale(maskScale, maskScale);
      // The nose (or midpoint between the lenses) is centered 66 pixels above the bottom edge.
      output.drawImage(artwork, -artwork.naturalWidth / 2, 66 - artwork.naturalHeight);
      output.restore();
      canvas.hidden = false;
    }

    function renderFrame(now) {
      frameId = null;
      if (!ready || document.hidden) return;
      const sourceWidth = video.videoWidth;
      const sourceHeight = video.videoHeight;
      if (pending && now - pending.at > DETECTION_TIMEOUT) {
        stop('failed');
        return;
      }
      if (now >= nextDrawAt && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && sourceWidth && sourceHeight) {
        nextDrawAt = Math.max(nextDrawAt, now - FRAME_INTERVAL) + FRAME_INTERVAL;
        try {
          if (!pending && now >= nextDetectionAt) sampleFrame(now, sourceWidth, sourceHeight);
          if (artwork) drawMask(now, sourceWidth, sourceHeight);
        } catch {
          stop('failed');
          return;
        }
      }
      schedule();
    }

    function finishLoading() {
      if (!ready || !artwork) return;
      clearTimeout(loadTimer);
      onState('ready');
      schedule();
    }

    function startTracker() {
      output ||= canvas.getContext('2d');
      sample ||= document.createElement('canvas');
      input ||= sample.getContext('2d', { willReadFrequently: true });
      if (!output || !input) throw new Error('Camera effect canvas unavailable');
      const tracker = worker = new Worker(`${ASSETS}tracker.js`);
      tracker.onerror = (event) => {
        if (worker === tracker) fail(event.message || 'Face tracker did not load');
      };
      tracker.onmessage = ({ data }) => {
        if (worker !== tracker) return;
        if (data.type === 'ready') {
          ready = true;
          nextDrawAt = nextDetectionAt = 0;
          finishLoading();
        } else if (data.type === 'face') {
          const frame = pending;
          pending = null;
          if (data.landmarks && frame && !frame.discard && !document.hidden && frame.stream === video.srcObject) {
            face = { ...frame, landmarks: data.landmarks };
          }
        } else if (data.type === 'error') fail(data.message);
      };
    }

    function loadArtwork(name) {
      artwork = loadedArtwork.get(name) || null;
      if (artwork) {
        finishLoading();
        return;
      }
      const image = loadingImage = new Image();
      image.onload = () => {
        if (loadingImage !== image) return;
        loadingImage = null;
        loadedArtwork.set(name, image);
        artwork = image;
        finishLoading();
      };
      image.onerror = () => {
        if (loadingImage === image) fail('Effect artwork did not load');
      };
      image.src = ASSETS + EFFECT_FILES[name];
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (pending) pending.discard = true;
        hide();
      } else {
        if (pending) pending.at = performance.now();
        schedule();
      }
    });

    return function setEffect(name) {
      const next = Object.hasOwn(EFFECT_FILES, name) ? name : 'off';
      if (next === effect) return;
      if (next === 'off') {
        stop('off');
        return;
      }
      effect = next;
      loadingImage = null;
      pose = null;
      opacity = 0;
      canvas.hidden = true;
      onState('loading');
      clearTimeout(loadTimer);
      loadTimer = setTimeout(() => fail('Camera effect did not load in time'), LOAD_TIMEOUT);
      try {
        if (!worker) startTracker();
        loadArtwork(next);
      } catch (error) {
        fail(error.message);
      }
    };
  };

  // A page served just before the update may still use the old Mèo AR toggle.
  window.createCameraCatMask = function (video, canvas, onState) {
    const setEffect = window.createCameraFaceEffects(video, canvas, onState);
    return setEffect && ((enabled) => setEffect(enabled ? 'cat' : 'off'));
  };
})();
