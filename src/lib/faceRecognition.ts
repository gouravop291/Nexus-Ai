import * as faceapi from '@vladmandic/face-api';
import type { Employee } from '../types';

let modelsLoaded = false;
let loadPromise: Promise<void> | null = null;

/**
 * Load all three face-api models from /models (bundled locally).
 * Call once at app startup — idempotent and safe to call multiple times.
 */
export async function loadFaceModels(): Promise<void> {
  if (modelsLoaded) return;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const base = '/models';
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(base),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(base),
      faceapi.nets.faceRecognitionNet.loadFromUri(base),
    ]);
    modelsLoaded = true;
  })();

  return loadPromise;
}

/**
 * Extract a 128-dim Float32Array face descriptor from a live <video> element.
 * Returns null if no face detected or on error.
 * Uses TinyFaceDetector (fast) + tiny landmarks + recognition net.
 */
export async function extractFaceDescriptor(
  videoEl: HTMLVideoElement
): Promise<Float32Array | null> {
  await loadFaceModels();

  try {
    const detection = await faceapi
      .detectSingleFace(videoEl, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 }))
      .withFaceLandmarks(true)
      .withFaceDescriptor();

    if (!detection) return null;
    return detection.descriptor; // Float32Array(128)
  } catch (err) {
    console.error('Face descriptor extraction failed:', err);
    return null;
  }
}

/**
 * Capture a compressed thumbnail from the live video for audit logs.
 * Returns a small data URL (JPEG, ~15-20 KB).
 */
export async function captureSelfieThumbnail(
  videoEl: HTMLVideoElement,
  maxDimension = 160,
  quality = 0.6
): Promise<string | null> {
  try {
    const canvas = document.createElement('canvas');
    const w = videoEl.videoWidth;
    const h = videoEl.videoHeight;
    const scale = Math.min(maxDimension / w, maxDimension / h, 1);
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } catch (err) {
    console.error('Selfie thumbnail capture failed:', err);
    return null;
  }
}

/**
 * Euclidean distance between two 128-dim descriptors (lower = more similar).
 */
export function distance(a: Float32Array | number[], b: Float32Array | number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Find the best-matching employee from an array of employees with stored
 * faceDescriptor (number[128]). Returns { employee, confidence } or null.
 * `threshold` is the maximum Euclidean distance to accept a match.
 * Typical: 0.40-0.55 (lower = stricter). 0.52 is a good starting point.
 */
export function findBestMatch(
  descriptor: Float32Array,
  employees: Employee[],
  threshold = 0.52
): { employee: Employee; confidence: number } | null {
  let best: { employee: Employee; confidence: number } | null = null;
  let bestDist = Infinity;

  for (const emp of employees) {
    const desc = emp.faceDescriptor;
    if (!desc || !Array.isArray(desc) || desc.length !== 128) continue;
    const d = distance(descriptor, desc);
    if (d < bestDist && d <= threshold) {
      bestDist = d;
      best = { employee: emp, confidence: 1 - d / threshold }; // ~0-1, higher = better
    }
  }
  return best;
}

/**
 * Average multiple descriptors into one more stable descriptor.
 * Useful when registering: capture 3 frames and average them.
 */
export function averageDescriptors(descriptors: Float32Array[]): Float32Array {
  if (descriptors.length === 0) throw new Error('No descriptors to average');
  const len = descriptors[0].length;
  const sum = new Float32Array(len);
  for (const d of descriptors) {
    for (let i = 0; i < len; i++) sum[i] += d[i];
  }
  for (let i = 0; i < len; i++) sum[i] /= descriptors.length;
  return sum;
}