import type { Point } from "./mask-paint";
import { completeObject, connectedObject, interiorPoint } from "./object-mask";

interface Segmenter {
  segment(image: ImageBitmap, region: { keypoint: Point }): {
    confidenceMasks: { width: number; height: number; getAsFloat32Array(): Float32Array }[];
    close(): void;
  };
}

// Fetch only fixed public runtime files. Verify every byte before executing any
// code, omit credentials and referrers, and run inference away from the UI.
const cdn = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/";
const assets = [
  [cdn + "vision_bundle.mjs", "3oPEj/MpcXonrrUo1e9fR/B3xiilMC3Eg6yltRPnRks=", "text/javascript"],
  [cdn + "wasm/vision_wasm_internal.js", "b2uGUJz54WPqHP7H7cjPU3MmmcBHgeTCHFV8G6QCMQ4=", "text/javascript"],
  [cdn + "wasm/vision_wasm_internal.wasm", "yz7CACaprswqgak8JWMM61OJKX3bel8L1h3QnN5ga5s=", "application/wasm"],
  ["https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite",
    "4kM4pxfBt62NFZZmZ370ALq7fzO4rWDE2W207PaUzSU=", "application/octet-stream"],
];

async function load(): Promise<Segmenter> {
  const blobs = await Promise.all(assets.map(async ([url, hash, type]) => {
    const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", integrity: "sha256-" + hash });
    if (!response.ok) throw Error("Download failed");
    return new Blob([await response.arrayBuffer()], { type });
  }));
  const urls = blobs.map(blob => URL.createObjectURL(blob));
  try {
    const { InteractiveSegmenter } = await import(/* webpackIgnore: true */ urls[0]);
    return await InteractiveSegmenter.createFromOptions(
      { wasmLoaderPath: urls[1], wasmBinaryPath: urls[2] },
      { baseOptions: { modelAssetPath: urls[3] }, outputConfidenceMasks: true },
    );
  } finally {
    urls.forEach(url => URL.revokeObjectURL(url));
  }
}

let segmenter: Segmenter | undefined;
self.onmessage = async ({ data }: MessageEvent<{ image: ImageBitmap; point: Point }>) => {
  const { image, point } = data;
  const { width, height } = image;
  try {
    const model = segmenter ??= await load();
    const predict = (p: Point) => {
      const result = model.segment(image, { keypoint: { x: (p.x + .5) / width, y: (p.y + .5) / height } });
      try {
        const mask = result.confidenceMasks[0];
        if (mask.width !== width || mask.height !== height) throw Error("Incorrect dimensions");
        return connectedObject(mask.getAsFloat32Array(), width, height, p);
      } finally { result.close(); }
    };
    const first = predict(point);
    if (!first) { self.postMessage({ missed: true }); return; }
    const centre = interiorPoint(first, width, height);
    const mask = !centre ? first.mask : completeObject(first, predict(centre));
    self.postMessage({ mask }, { transfer: [mask.buffer] });
  } catch {
    self.postMessage({ failed: true });
  } finally { image.close(); }
};
