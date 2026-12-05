/** The longest side a stored photo keeps: the signature and the figures still read (D67). */
const LONGEST_SIDE = [1600, 1200] as const;
const QUALITIES = [0.82, 0.7, 0.6] as const;
/** Under a megabyte: a phone on a weak signal still uploads it. */
const TARGET_BYTES = 900 * 1024;

const jpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob"))), "image/jpeg", quality),
  );

/**
 * A phone's photo (often 4,000 px and several MB) as a JPEG of 1,600 px at most and under 1 MB,
 * upright as the phone held it. Throws when the browser can't read the image.
 */
export async function reducePhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    for (const side of LONGEST_SIDE) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("canvas");
      // A screenshot with transparency would turn black as JPEG.
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of QUALITIES) {
        const blob = await jpeg(canvas, quality);
        if (blob.size <= TARGET_BYTES) return blob;
      }
    }
    throw new Error("too large");
  } finally {
    bitmap.close();
  }
}
