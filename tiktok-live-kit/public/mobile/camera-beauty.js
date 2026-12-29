// Optional, on-device smoothing for the small MC camera preview.
(function () {
  const FRAME_INTERVAL = 1000 / 24;
  const MAX_WIDTH = 360;
  const MAX_HEIGHT = 480;
  const PRESETS = {
    light: { radius: 2.4, smoothing: 0.48, lighting: 0.025 },
    natural: { radius: 3.8, smoothing: 0.74, lighting: 0.06 },
    strong: { radius: 5.2, smoothing: 0.94, lighting: 0.10 },
  };
  const VERTEX = `
    attribute vec2 position;
    varying vec2 imageUv;
    void main() {
      imageUv = vec2(position.x + 1.0, 1.0 - position.y) * 0.5;
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `;
  const FRAGMENT = `
    precision mediump float;
    uniform sampler2D camera;
    uniform vec2 crop;
    uniform vec2 sampleStep;
    uniform float smoothing;
    uniform float lighting;
    varying vec2 imageUv;

    float luminance(vec3 color) {
      return dot(color, vec3(0.299, 0.587, 0.114));
    }

    float skinWeight(vec3 color) {
      float luma = luminance(color);
      float cb = (color.b - luma) * 0.564 + 0.5;
      float cr = (color.r - luma) * 0.713 + 0.5;
      return smoothstep(0.06, 0.18, luma)
        * smoothstep(0.31, 0.38, cb) * (1.0 - smoothstep(0.49, 0.53, cb))
        * smoothstep(0.51, 0.545, cr) * (1.0 - smoothstep(0.66, 0.72, cr));
    }

    void main() {
      vec2 uv = (imageUv - 0.5) * crop + 0.5;
      vec3 center = texture2D(camera, uv).rgb;
      float skin = skinWeight(center);
      if (skin < 0.02) {
        gl_FragColor = vec4(center, 1.0);
        return;
      }

      // Blend nearby skin pixels while keeping high-contrast edges and strong colors.
      vec3 total = center * 1.4;
      float sum = 1.4;
      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          if (x == 0 && y == 0) continue;
          vec3 nearby = texture2D(camera, uv + vec2(float(x), float(y)) * sampleStep).rgb;
          float weight = skinWeight(nearby) * (1.0 - smoothstep(0.055, 0.19, distance(center, nearby)));
          total += nearby * weight;
          sum += weight;
        }
      }
      vec3 smoothed = mix(center, total / sum, skin * smoothing);
      // Lift shadows on skin without raising highlights or brightening the entire camera frame.
      float lift = skin * lighting * (1.0 - smoothstep(0.35, 0.90, luminance(smoothed)));
      gl_FragColor = vec4(mix(smoothed, vec3(1.0), lift), 1.0);
    }
  `;

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    const message = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(message || 'Camera shader did not compile');
  }

  function createRenderer(canvas) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl || gl.isContextLost()) throw new Error('WebGL is not available');
    const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(message || 'Camera shader program did not link');
    }
    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const crop = gl.getUniformLocation(program, 'crop');
    const sampleStep = gl.getUniformLocation(program, 'sampleStep');
    const smoothing = gl.getUniformLocation(program, 'smoothing');
    const lighting = gl.getUniformLocation(program, 'lighting');
    let sourceWidth = 0;
    let sourceHeight = 0;

    return (video, width, height, preset) => {
      const scale = Math.min(devicePixelRatio || 1, MAX_WIDTH / width, MAX_HEIGHT / height);
      const outputWidth = Math.max(1, Math.round(width * scale));
      const outputHeight = Math.max(1, Math.round(height * scale));
      if (canvas.width !== outputWidth || canvas.height !== outputHeight) {
        canvas.width = outputWidth;
        canvas.height = outputHeight;
        gl.viewport(0, 0, outputWidth, outputHeight);
      }
      const ratio = (width / height) / (video.videoWidth / video.videoHeight);
      const cropX = Math.min(1, ratio);
      const cropY = Math.min(1, 1 / ratio);
      // Reference the cropped camera image so both Windows views use the same smoothing radius.
      const shortSide = Math.min(cropX * video.videoWidth, cropY * video.videoHeight);
      const radius = preset.radius * shortSide / 240;
      gl.uniform2f(crop, cropX, cropY);
      gl.uniform2f(sampleStep, radius / video.videoWidth, radius / video.videoHeight);
      gl.uniform1f(smoothing, preset.smoothing);
      gl.uniform1f(lighting, preset.lighting);
      if (video.videoWidth !== sourceWidth || video.videoHeight !== sourceHeight) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        sourceWidth = video.videoWidth;
        sourceHeight = video.videoHeight;
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
  }

  window.createCameraBeautyFilter = function (video, canvas, onUnavailable) {
    const requestFrame = video.requestVideoFrameCallback?.bind(video) || window.requestAnimationFrame.bind(window);
    const cancelFrame = video.cancelVideoFrameCallback?.bind(video) || window.cancelAnimationFrame.bind(window);
    let draw = null;
    let preset = null;
    let frameId = null;
    let nextFrameAt = 0;

    function hide() {
      if (frameId !== null) cancelFrame(frameId);
      frameId = null;
      canvas.hidden = true;
    }

    function fail() {
      preset = null;
      hide();
      onUnavailable();
    }

    function schedule() {
      if (preset && !document.hidden && frameId === null) frameId = requestFrame(render);
    }

    function render(now) {
      frameId = null;
      if (!preset || document.hidden) return;
      if (now >= nextFrameAt && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth) {
        nextFrameAt = Math.max(nextFrameAt, now - FRAME_INTERVAL) + FRAME_INTERVAL;
        const width = video.clientWidth;
        const height = video.clientHeight;
        if (width && height) {
          try {
            draw(video, width, height, preset);
            canvas.hidden = false;
          } catch {
            fail();
            return;
          }
        }
      }
      schedule();
    }

    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      draw = null;
      if (preset) fail();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hide();
      else schedule();
    });

    return function setLevel(level) {
      // An older page can still pass the on/off value during a release.
      const name = level === true ? 'natural' : level;
      const next = Object.hasOwn(PRESETS, name) ? PRESETS[name] : null;
      if (preset === next) return;
      preset = next;
      if (!preset) {
        hide();
        return;
      }
      try {
        draw ||= createRenderer(canvas);
        nextFrameAt = 0;
        schedule();
      } catch {
        fail();
      }
    };
  };
})();
