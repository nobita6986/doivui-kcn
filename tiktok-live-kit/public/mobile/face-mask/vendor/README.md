# Face tracking assets

These files are served locally and loaded only after Mèo AR is enabled.
Camera frames are processed in a browser worker. They are not sent to the server.

- TensorFlow.js core, converter and WebAssembly backend, version **4.22.0**,
  from the corresponding `@tensorflow/tfjs-*` npm releases.
- `@tensorflow-models/face-detection` version **1.0.3**, from npm.
- MediaPipe [short-range face detector, TensorFlow.js version 1](https://www.kaggle.com/models/mediapipe/face-detection/tfJs/short/1)
  (`model.json` and `group1-shard1of1.bin`).

The upstream files are included without edits. TensorFlow.js and the MediaPipe
model are distributed under the [Apache 2.0 license](LICENSE.txt).
