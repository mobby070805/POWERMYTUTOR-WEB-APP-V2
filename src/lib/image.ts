/**
 * Turns an uploaded logo into a small data URL so it can live with the center's data.
 * Raster images are scaled down to fit `max` px (keeping transparency); SVGs are kept as-is.
 */
export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_SVG_BYTES = 200 * 1024;

export async function logoToDataUrl(file: File, max = 480): Promise<string> {
  if (!LOGO_TYPES.includes(file.type)) throw new Error('Use a PNG, JPG, WebP or SVG image.');
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('That image is over 5 MB. Use a smaller file.');

  if (file.type === 'image/svg+xml') {
    if (file.size > MAX_SVG_BYTES) throw new Error('That SVG is over 200 KB. Export a simpler version or use a PNG.');
    return readAsDataUrl(file);
  }

  const src = await readAsDataUrl(file);
  const img = await loadImage(src);
  // Wide banner logos (name beside the emblem) are shown large, so keep them sharper.
  const limit = img.naturalWidth >= img.naturalHeight * 1.8 ? Math.max(max, 800) : max;
  const scale = Math.min(1, limit / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return src;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  // PNG keeps transparent backgrounds; WebP is used only when it's clearly smaller.
  const png = canvas.toDataURL('image/png');
  const webp = canvas.toDataURL('image/webp', 0.9);
  return webp.startsWith('data:image/webp') && webp.length < png.length * 0.7 ? webp : png;
}

function readAsDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read that file.'));
    r.readAsDataURL(file);
  });
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That file isn’t a readable image.'));
    img.src = src;
  });
}

/** Reads a chosen photo so it can be positioned before saving. */
export async function readPhoto(file: File): Promise<HTMLImageElement> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a photo (JPG, PNG or WebP).');
  if (file.size > 15 * 1024 * 1024) throw new Error('That photo is over 15 MB. Choose a smaller one.');
  return loadImage(await readAsDataUrl(file));
}

/** Loads an image from a same-origin URL (e.g. a saved photo) so it can be adjusted again. */
export async function photoFromUrl(url: string): Promise<HTMLImageElement> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Couldn’t load the photo.');
  return loadImage(await readAsDataUrl(await res.blob()));
}

/**
 * Where a photo sits in its square frame: turned by `rotate` degrees (a multiple of 90), scaled by
 * `zoom` beyond "just covers the frame", and moved by `x`/`y` (fractions of the frame's width).
 */
export interface PhotoFrame {
  rotate: number;
  zoom: number;
  x: number;
  y: number;
}

/** How far the photo may move each way (as a fraction of the frame) while still filling it. */
export function photoSlack(img: HTMLImageElement, f: Pick<PhotoFrame, 'rotate' | 'zoom'>) {
  const turned = f.rotate % 180 !== 0;
  const w = turned ? img.naturalHeight : img.naturalWidth;
  const h = turned ? img.naturalWidth : img.naturalHeight;
  const cover = 1 / Math.min(w, h);
  return { x: Math.max(0, (w * cover * f.zoom - 1) / 2), y: Math.max(0, (h * cover * f.zoom - 1) / 2) };
}

/** Draws the photo as framed onto a square canvas `size` px wide. */
export function drawPhoto(ctx: CanvasRenderingContext2D, img: HTMLImageElement, f: PhotoFrame, size: number) {
  const scale = (size / Math.min(img.naturalWidth, img.naturalHeight)) * f.zoom;
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#F4EFE9';
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(size / 2 + f.x * size, size / 2 + f.y * size);
  ctx.rotate((f.rotate * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();
}

/**
 * A student photo, framed as chosen and shrunk to `size` px (WebP, or JPEG where WebP isn't
 * supported) — about 10–20 KB, so lists of students stay quick on mobile data.
 */
export async function photoToBlob(img: HTMLImageElement, frame: PhotoFrame, size = 256): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser can’t process photos.');
  drawPhoto(ctx, img, frame, size);
  const blob = (type: string, q: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  const webp = await blob('image/webp', 0.82);
  if (webp && webp.type === 'image/webp') return webp;
  const jpeg = await blob('image/jpeg', 0.85);
  if (!jpeg) throw new Error('Couldn’t process that photo.');
  return jpeg;
}
