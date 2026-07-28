function createCanvas(width, height) {
  if (typeof OffscreenCanvas === "function") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export async function decodeQrFromFile(file) {
  const decode = globalThis.jsQR;
  if (typeof decode !== "function") {
    throw new Error("QR decoder is unavailable.");
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Couldn't read that image file.");
  }

  try {
    const canvas = createCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Couldn't read that image file.");

    context.drawImage(bitmap, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    return decode(data, width, height)?.data ?? null;
  } finally {
    bitmap.close?.();
  }
}
