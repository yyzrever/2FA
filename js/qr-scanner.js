const QR_SCAN_EDGES = [1024, 2048];
const MAX_QR_BYTES = 8 * 1024 * 1024;

function createCanvas(width, height) {
  if (typeof OffscreenCanvas === "function") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function fitSize(width, height, maxEdge) {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  };
}

function decodeAtSize(decode, bitmap, size) {
  const canvas = createCanvas(size.width, size.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("imageReadFailed");

  context.fillStyle = "#fff";
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  const { data, width, height } = context.getImageData(0, 0, size.width, size.height);
  return decode(data, width, height)?.data ?? null;
}

export async function decodeQrFromFile(file) {
  const decode = globalThis.jsQR;
  if (typeof decode !== "function") {
    throw new Error("qrDecoderUnavailable");
  }
  if (file?.size > MAX_QR_BYTES) {
    throw new Error("fileTooLarge");
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("imageReadFailed");
  }

  try {
    for (const maxEdge of QR_SCAN_EDGES) {
      const size = fitSize(bitmap.width, bitmap.height, maxEdge);
      const result = decodeAtSize(decode, bitmap, size);
      if (result) return result;
      if (size.width === bitmap.width) break;
    }
    return null;
  } finally {
    bitmap.close?.();
  }
}
