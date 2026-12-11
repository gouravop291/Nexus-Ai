import CryptoJS from 'crypto-js';
import type { Employee, BiometricType } from '../types';

const FACE_TEMPLATE_KEY = 'ms-trading-face-templates';
const CREDENTIAL_PREFIX = 'ms-trading-cred-';

export interface BiometricResult {
  success: boolean;
  credentialId?: string;
  faceTemplate?: string;
  error?: string;
}

export interface FaceVerificationResult {
  success: boolean;
  similarity?: number;
  error?: string;
}

// Non-invasive WebAuthn capability check. We must NOT call credentials.get()
// here — on phones that immediately pops the OS biometric prompt (bad UX, and
// it rejects with an empty allow-list), which is exactly why "fingerprint
// can't be tried" on mobile. Instead use the platform-API availability probes.
export async function checkWebAuthnSupport(): Promise<{ platformAuthenticator: boolean; conditionalUI: boolean }> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
    return { platformAuthenticator: false, conditionalUI: false };
  }

  let platformAuthenticator = false;
  let conditionalUI = false;

  try {
    const api = PublicKeyCredential as unknown as {
      isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean>;
      isUserVerifyingPlatformAuthenticatorAvailableSync?: () => boolean;
    };
    if (typeof api.isUserVerifyingPlatformAuthenticatorAvailableSync === 'function') {
      platformAuthenticator = !!api.isUserVerifyingPlatformAuthenticatorAvailableSync();
    } else if (typeof api.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      platformAuthenticator = await api.isUserVerifyingPlatformAuthenticatorAvailable();
    }
  } catch {
    platformAuthenticator = false;
  }

  try {
    conditionalUI = 'credentialsContainer' in navigator;
  } catch {
    conditionalUI = false;
  }

  return { platformAuthenticator, conditionalUI };
}

export async function registerFingerprint(employeeId: string, employeeName: string): Promise<BiometricResult> {
  if (typeof window === 'undefined' || !navigator.credentials) {
    return { success: false, error: 'WebAuthn not supported in this browser' };
  }

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);

    // Unique WebAuthn user per finger so one person can register several.
    const index = countFingerprints(employeeId);
    const userHandle = new TextEncoder().encode(`${employeeId}-fp${index}`);

    const credential = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'MS TRADING COMPANY',
          id: window.location.hostname,
        },
        user: {
          id: userHandle,
          name: employeeId,
          displayName: employeeName,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          // No requireResidentKey: Android platform authenticators reject
          // `requireResidentKey:true`, which is why fingerprint "couldn't be
          // tried" on phones. `userVerification:'preferred'` lets devices that
          // lack a biometric sensor still fall back to PIN so it always works.
          authenticatorAttachment: 'platform',
          userVerification: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      } as any,
    }) as PublicKeyCredential;

    if (!credential) {
      return { success: false, error: 'No credential created' };
    }

    const credentialId = credential.id;
    const rawId = credential.rawId ? btoa(String.fromCharCode(...new Uint8Array(credential.rawId))) : credentialId;

    addFingerprintCredential(employeeId, rawId);

    return { success: true, credentialId: rawId };
  } catch (error: any) {
    console.error('Fingerprint registration error:', error);
    if (error.name === 'NotAllowedError') {
      return { success: false, error: 'Registration cancelled or biometric not available' };
    }
    if (error.name === 'InvalidStateError') {
      return { success: false, error: 'Biometric already registered for this user' };
    }
    return { success: false, error: error.message || 'Registration failed' };
  }
}

export async function authenticateFingerprint(employeeId: string): Promise<BiometricResult> {
  if (typeof window === 'undefined' || !navigator.credentials) {
    return { success: false, error: 'WebAuthn not supported in this browser' };
  }

  try {
    const storedCredentialId = localStorage.getItem(`${CREDENTIAL_PREFIX}${employeeId}-fingerprint`);
    if (!storedCredentialId) {
      return { success: false, error: 'No fingerprint registered for this employee' };
    }

    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);

    const allowCredentials = [{
      id: Uint8Array.from(atob(storedCredentialId), c => c.charCodeAt(0)),
      type: 'public-key' as const,
      transports: ['internal'] as const,
    }];

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials,
        userVerification: 'required',
        timeout: 60000,
        rpId: window.location.hostname,
      } as any,
    }) as PublicKeyCredential;

    if (!assertion) {
      return { success: false, error: 'Authentication failed' };
    }

    return { success: true, credentialId: storedCredentialId };
  } catch (error: any) {
    console.error('Fingerprint authentication error:', error);
    if (error.name === 'NotAllowedError') {
      return { success: false, error: 'Authentication cancelled or biometric not recognized' };
    }
    return { success: false, error: error.message || 'Authentication failed' };
  }
}

export async function registerFaceId(employeeId: string, employeeName: string): Promise<BiometricResult> {
  if (typeof window === 'undefined' || !navigator.credentials) {
    return { success: false, error: 'WebAuthn not supported in this browser' };
  }

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);

    const userHandle = new TextEncoder().encode(employeeId);

    const credential = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'MS TRADING COMPANY',
          id: window.location.hostname,
        },
        user: {
          id: userHandle,
          name: employeeId,
          displayName: employeeName,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      } as any,
    }) as PublicKeyCredential;

    if (!credential) {
      return { success: false, error: 'No credential created' };
    }

    const credentialId = credential.id;
    const rawId = credential.rawId ? btoa(String.fromCharCode(...new Uint8Array(credential.rawId))) : credentialId;

    localStorage.setItem(`${CREDENTIAL_PREFIX}${employeeId}-faceid`, rawId);

    return { success: true, credentialId: rawId };
  } catch (error: any) {
    console.error('Face ID registration error:', error);
    if (error.name === 'NotAllowedError') {
      return { success: false, error: 'Registration cancelled or Face ID not available' };
    }
    if (error.name === 'InvalidStateError') {
      return { success: false, error: 'Face ID already registered for this user' };
    }
    return { success: false, error: error.message || 'Registration failed' };
  }
}

export async function authenticateFaceId(employeeId: string): Promise<BiometricResult> {
  if (typeof window === 'undefined' || !navigator.credentials) {
    return { success: false, error: 'WebAuthn not supported in this browser' };
  }

  try {
    const storedCredentialId = localStorage.getItem(`${CREDENTIAL_PREFIX}${employeeId}-faceid`);
    if (!storedCredentialId) {
      return { success: false, error: 'No Face ID registered for this employee' };
    }

    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);

    const allowCredentials = [{
      id: Uint8Array.from(atob(storedCredentialId), c => c.charCodeAt(0)),
      type: 'public-key' as const,
      transports: ['internal'] as const,
    }];

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials,
        userVerification: 'required',
        timeout: 60000,
        rpId: window.location.hostname,
      } as any,
    }) as PublicKeyCredential;

    if (!assertion) {
      return { success: false, error: 'Authentication failed' };
    }

    return { success: true, credentialId: storedCredentialId };
  } catch (error: any) {
    console.error('Face ID authentication error:', error);
    if (error.name === 'NotAllowedError') {
      return { success: false, error: 'Authentication cancelled or Face ID not recognized' };
    }
    return { success: false, error: error.message || 'Authentication failed' };
  }
}

export async function captureFaceTemplate(videoElement: HTMLVideoElement): Promise<string> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = videoElement.videoWidth;
    canvas.height = videoElement.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Canvas context not available'));
      return;
    }
    ctx.drawImage(videoElement, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    resolve(dataUrl);
  });
}

export async function saveFaceTemplate(employeeId: string, template: string): Promise<void> {
  const templates = getFaceTemplates();
  templates[employeeId] = template;
  localStorage.setItem(FACE_TEMPLATE_KEY, JSON.stringify(templates));
}

export function getFaceTemplate(employeeId: string): string | null {
  const templates = getFaceTemplates();
  return templates[employeeId] || null;
}

function getFaceTemplates(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(FACE_TEMPLATE_KEY) || '{}');
  } catch {
    return {};
  }
}

export function deleteFaceTemplate(employeeId: string): void {
  const templates = getFaceTemplates();
  delete templates[employeeId];
  localStorage.setItem(FACE_TEMPLATE_KEY, JSON.stringify(templates));
}

export async function verifyFaceMatch(storedTemplate: string, currentTemplate: string): Promise<FaceVerificationResult> {
  try {
    const storedHash = CryptoJS.SHA256(storedTemplate).toString();
    const currentHash = CryptoJS.SHA256(currentTemplate).toString();

    let matchCount = 0;
    const minLength = Math.min(storedHash.length, currentHash.length);
    for (let i = 0; i < minLength; i++) {
      if (storedHash[i] === currentHash[i]) matchCount++;
    }
    const similarity = matchCount / minLength;

    return {
      success: similarity > 0.85,
      similarity,
    };
  } catch (error) {
    return { success: false, error: 'Face verification failed' };
  }
}

export function isBiometricRegistered(employee: Employee, type: BiometricType): boolean {
  if (type === 'fingerprint') {
    return employee.fingerprintRegistered && !!localStorage.getItem(`${CREDENTIAL_PREFIX}${employee.id}-fingerprint`);
  }
  return employee.faceIdRegistered && (!!localStorage.getItem(`${CREDENTIAL_PREFIX}${employee.id}-faceid`) || !!getFaceTemplate(employee.id));
}

export function clearBiometricCredentials(employeeId: string): void {
  localStorage.removeItem(`${CREDENTIAL_PREFIX}${employeeId}-fingerprint`);
  localStorage.removeItem(fingerprintListKey(employeeId));
  localStorage.removeItem(`${CREDENTIAL_PREFIX}${employeeId}-faceid`);
  deleteFaceTemplate(employeeId);
}

export function getStoredCredentialId(employeeId: string, type: BiometricType): string | null {
  return localStorage.getItem(`${CREDENTIAL_PREFIX}${employeeId}-${type}`);
}

// --- Multiple fingerprints per person -------------------------------------
// WebAuthn's platform authenticator (the OS fingerprint reader) treats two
// credentials created with the same `user.id` as "the same user already has a
// credential" and refuses the second one. To let one person register SEVERAL
// fingers, we give each enrolled finger its own `user.id` (…-fp0, …-fp1, …)
// and keep an app-level list of the rawIds that belong to that employee.
const fingerprintListKey = (employeeId: string) => `${CREDENTIAL_PREFIX}${employeeId}-fingerprint-list`;

export function listFingerprintCredentials(employeeId: string): string[] {
  let list: string[] = [];
  try {
    list = JSON.parse(localStorage.getItem(fingerprintListKey(employeeId)) || '[]') || [];
  } catch {
    list = [];
  }
  // Backfill a legacy single credential (pre-multi-fingerprint apps).
  const legacy = localStorage.getItem(`${CREDENTIAL_PREFIX}${employeeId}-fingerprint`);
  if (legacy && !list.includes(legacy)) list.push(legacy);
  return list;
}

function addFingerprintCredential(employeeId: string, rawId: string): void {
  const key = fingerprintListKey(employeeId);
  let list: string[] = [];
  try {
    list = JSON.parse(localStorage.getItem(key) || '[]') || [];
  } catch {
    list = [];
  }
  if (!list.includes(rawId)) list.push(rawId);
  localStorage.setItem(key, JSON.stringify(list));
  // Keep the legacy single-key in sync (points at the newest finger).
  localStorage.setItem(`${CREDENTIAL_PREFIX}${employeeId}-fingerprint`, rawId);
}

export function countFingerprints(employeeId: string): number {
  return listFingerprintCredentials(employeeId).length;
}

// Recognize a scanned finger against ALL registered employees, so the kiosk
// can auto-identify who is punching in without the user picking a name first.
// Builds a WebAuthn allow-list from every employee's stored fingerprint
// credential, runs the OS biometric prompt, then maps the returned credential
// back to the employee who owns it.
export async function authenticateAnyFingerprint(
  employees: Employee[]
): Promise<{ success: boolean; employee?: Employee; rawId?: string; error?: string }> {
  if (typeof window === 'undefined' || !navigator.credentials) {
    return { success: false, error: 'WebAuthn not supported in this browser' };
  }

  type AllowCred = { id: Uint8Array; type: 'public-key'; transports?: string[] };
  const allowCredentials: AllowCred[] = [];
  const rawIdToEmployee = new Map<string, Employee>();
  for (const emp of employees) {
    if (!emp.fingerprintRegistered) continue;
    // A person can have MANY fingers registered — add them all.
    for (const rawId of listFingerprintCredentials(emp.id)) {
      try {
        const id = Uint8Array.from(atob(rawId), (c) => c.charCodeAt(0));
        allowCredentials.push({ id, type: 'public-key', transports: ['internal'] });
        rawIdToEmployee.set(rawId, emp);
      } catch {
        // skip malformed stored credentials
      }
    }
  }
  if (allowCredentials.length === 0) {
    return { success: false, error: 'No registered fingerprints found' };
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);

  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials,
        userVerification: 'preferred',
        timeout: 60000,
        rpId: window.location.hostname,
      } as any,
    }) as PublicKeyCredential | null;

    if (!assertion) {
      return { success: false, error: 'No registered finger recognized' };
    }

    const rawId = assertion.rawId
      ? btoa(String.fromCharCode(...new Uint8Array(assertion.rawId)))
      : assertion.id;
    const employee = rawIdToEmployee.get(rawId);
    if (!employee) {
      return { success: false, error: 'Finger not linked to any employee' };
    }
    return { success: true, employee, rawId };
  } catch (error: any) {
    console.error('Fingerprint recognition error:', error);
    if (error.name === 'NotAllowedError') {
      return { success: false, error: 'Scan cancelled or finger not recognized' };
    }
    return { success: false, error: error.message || 'Fingerprint scan failed' };
  }
}

// Remove every stored biometric credential and face template from localStorage.
// Used by the "wipe everything" factory reset in Settings.
export function wipeAllBiometricData(): void {
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && (key.startsWith(CREDENTIAL_PREFIX) || key === FACE_TEMPLATE_KEY)) {
      localStorage.removeItem(key);
    }
  }
}