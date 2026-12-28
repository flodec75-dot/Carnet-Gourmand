/** Calculs du recadrage : une image zoomée et déplacée derrière un cadre carré de côté `frame`. */

type Size = { width: number; height: number };

export const MAX_ZOOM = 6;

/** Échelle à laquelle l'image recouvre tout juste le cadre. */
export const coverScale = (image: Size, frame: number) => Math.max(frame / image.width, frame / image.height);

/** Limite un déplacement pour que l'image, longue de `size`, recouvre toujours le cadre. */
export function clampOffset(offset: number, size: number, frame: number) {
  "worklet";
  const limit = Math.max(0, (size - frame) / 2);
  return Math.min(limit, Math.max(-limit, offset));
}

/** Partie de l'image visible dans le cadre, en pixels de l'image. */
export function cropRect(image: Size, frame: number, view: { zoom: number; x: number; y: number }) {
  const scale = coverScale(image, frame) * view.zoom;
  const side = Math.max(1, Math.min(image.width, image.height, Math.round(frame / scale)));
  const origin = (size: number, offset: number) => Math.min(size - side, Math.max(0, Math.round((size - frame / scale) / 2 - offset / scale)));
  return { originX: origin(image.width, view.x), originY: origin(image.height, view.y), width: side, height: side };
}
