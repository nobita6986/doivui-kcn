/* global tf, faceDetection */

function reportError(error) {
  self.postMessage({ type: 'error', message: error?.message || String(error) });
}

async function startTracker() {
  importScripts(
    'vendor/tf-core.min.js',
    'vendor/tf-converter.min.js',
    'vendor/tf-backend-wasm.min.js',
    'vendor/face-detection.min.js',
  );
  // Keep inference on one worker thread on both phones and computers.
  tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT', false);
  tf.wasm.setThreadsCount(1);
  // Fetch bytes instead of relying on the server to set application/wasm.
  tf.wasm.setWasmPaths(new URL('vendor/', self.location.href).href, true);
  if (!await tf.setBackend('wasm')) throw new Error('Face tracking backend unavailable');
  const detector = await faceDetection.createDetector(faceDetection.SupportedModels.MediaPipeFaceDetector, {
    runtime: 'tfjs',
    modelType: 'short',
    maxFaces: 1,
    detectorModelUrl: new URL('vendor/model.json', self.location.href).href,
  });

  self.onmessage = async ({ data: { pixels, width, height } }) => {
    let tensor;
    try {
      tensor = tf.browser.fromPixels(new ImageData(pixels, width, height));
      const [face] = await detector.estimateFaces(tensor);
      const points = ['rightEye', 'leftEye', 'noseTip'].map((name) => face?.keypoints.find((point) => point.name === name));
      let landmarks = null;
      if (points.every((point) => point && Number.isFinite(point.x) && Number.isFinite(point.y))) {
        if (points[0].x > points[1].x) [points[0], points[1]] = [points[1], points[0]];
        landmarks = points.map(({ x, y }) => [x / width, y / height]);
      }
      self.postMessage({ type: 'face', landmarks });
    } catch (error) {
      reportError(error);
    } finally {
      tensor?.dispose();
    }
  };
  self.postMessage({ type: 'ready' });
}

startTracker().catch(reportError);
