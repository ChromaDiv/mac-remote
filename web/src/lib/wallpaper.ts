"use client";
// Custom wallpaper: a photo the user picks, downscaled on the phone and kept in local storage
// (never uploaded). Stored apart from the settings so the settings stay small.
import type { CSSProperties } from "react";
import { createStore } from "./store";

export const customWallpaperStore = createStore<{ image: string | null }>({ image: null }, "macremote.wallpaper.v1");

const MAX_SIDE = 1600; // px: sharp on any phone at full-screen "cover", still small
const QUALITY = 0.82;

/** Reads an image file, downsizes it and returns a JPEG data URL. */
export async function prepareWallpaper(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo or image file.");
  const bitmap = await loadImage(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't read the image.");
  ctx.drawImage(bitmap, 0, 0, w, h);
  if ("close" in bitmap) bitmap.close();
  return canvas.toDataURL("image/jpeg", QUALITY);
}

async function loadImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  // createImageBitmap applies the photo's EXIF rotation; fall back to <img> where it's missing.
  if (typeof createImageBitmap === "function") {
    try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* fall back */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error("This image format isn't supported. Try a JPEG or PNG.");
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/** Saves the photo; returns false if the phone's storage for this app is full. */
export function saveCustomWallpaper(image: string | null): boolean {
  customWallpaperStore.set({ image });
  try {
    return JSON.parse(localStorage.getItem("macremote.wallpaper.v1") ?? "{}").image === image;
  } catch {
    return false;
  }
}

/** Inline style for an element with the `wp-custom` class. */
export function customWallpaperStyle(image: string | null, dim: number): CSSProperties | undefined {
  if (!image) return undefined;
  return { "--wp-image": `url("${image}")`, "--wp-dim": String(dim) } as CSSProperties;
}
