/* FindIT photo signature.
 *
 * This file turns a photo into a small signature using the browser's
 * canvas. It needs no Python, no Pillow and no extra library.
 *
 * The signature is only a few hundred bytes:
 *   phash    - 64 characters of 0/1 (a perceptual hash)
 *   features - average colour, brightness and saturation
 *
 * The browser computes the signature. Supabase compares signatures
 * privately, so a Found photo never goes to another visitor.
 */

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The photo could not be read."));
    };

    image.src = url;
  });
}

function drawToCanvas(image, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0, width, height);

  return context.getImageData(0, 0, width, height).data;
}

async function computePhotoSignature(file) {
  const image = await loadImageElement(file);

  /* 1. Perceptual hash.
   *    Shrink to 9x8 grayscale. For each pixel, compare it with the
   *    pixel on its right. A brighter pixel becomes "1", otherwise "0".
   *    That gives 8 rows x 8 comparisons = 64 bits. */
  const small = drawToCanvas(image, 9, 8);
  const gray = [];

  for (let y = 0; y < 8; y += 1) {
    const row = [];
    for (let x = 0; x < 9; x += 1) {
      const index = (y * 9 + x) * 4;
      row.push(
        0.299 * small[index] +
        0.587 * small[index + 1] +
        0.114 * small[index + 2]
      );
    }
    gray.push(row);
  }

  let phash = "";
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      phash += gray[y][x] > gray[y][x + 1] ? "1" : "0";
    }
  }

  /* 2. Average colour.
   *    A 32x32 copy is enough to get a stable average. */
  const pixels = drawToCanvas(image, 32, 32);
  let red = 0;
  let green = 0;
  let blue = 0;

  for (let index = 0; index < pixels.length; index += 4) {
    red += pixels[index];
    green += pixels[index + 1];
    blue += pixels[index + 2];
  }

  const count = pixels.length / 4;
  red = Math.round(red / count);
  green = Math.round(green / count);
  blue = Math.round(blue / count);

  const brightness = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const saturation = maximum === 0 ? 0 : (maximum - minimum) / maximum;

  return {
    phash,
    features: {
      avg: [red, green, blue],
      bright: Math.round(brightness * 1000) / 1000,
      sat: Math.round(saturation * 1000) / 1000,
    },
  };
}
