import "server-only";
// Latest preview only, in RAM. Nothing is written to disk or database.
const state = globalThis as typeof globalThis & { aiCameraPreview?: { bytes: Uint8Array; at: number } };
export function setCameraPreview(bytes: Uint8Array) {
  const image = { bytes, at: Date.now() };
  state.aiCameraPreview = image;
  setTimeout(() => { if (state.aiCameraPreview === image) delete state.aiCameraPreview; }, 15_000).unref();
}
export function getCameraPreview() {
  const image = state.aiCameraPreview;
  if (!image || Date.now() - image.at > 15_000) { delete state.aiCameraPreview; return null; }
  return image.bytes;
}
