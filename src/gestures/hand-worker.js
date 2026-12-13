// Classic worker because MediaPipe's Emscripten loader uses importScripts.
let detector;

self.onmessage = async ({ data }) => {
  if (data.type === 'initialize') {
    try {
      const { HandLandmarker } = await import(/* @vite-ignore */ data.moduleUrl);
      const config = {
        baseOptions: { modelAssetBuffer: data.model, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.56,
        minHandPresenceConfidence: 0.53,
        minTrackingConfidence: 0.53,
      };

      // CPU inference keeps the visual scene's WebGL pipeline free of inference work.
      detector = await HandLandmarker.createFromOptions(data.fileset, config);
      self.postMessage({ type: 'ready' });
    } catch (error) {
      self.postMessage({ type: 'error', message: String(error) });
    }
  }

  if (data.type === 'frame') {
    const { bitmap, time } = data;
    try {
      const result = detector.detectForVideo(bitmap, time);
      self.postMessage({
        type: 'result',
        time,
        aspect: bitmap.width / bitmap.height,
        observations: result.landmarks.map((landmarks, index) => ({
          landmarks,
          worldLandmarks: result.worldLandmarks[index],
          handedness: result.handedness[index]?.[0]?.categoryName,
        })),
      });
    } catch (error) {
      self.postMessage({ type: 'error', message: String(error) });
    } finally {
      bitmap.close();
    }
  }
};
