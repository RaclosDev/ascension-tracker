/**
 * Bridge between the server's WebAuthn JSON (binary fields in base64url) and the browser API
 * (ArrayBuffer). No dependencies: it only converts the binary fields the server uses.
 */

type Json = Record<string, unknown>;

/** Options as the server sends them: `{ publicKey: {...} }`. */
export interface BrowserOptions {
  publicKey: Json;
}

export function base64UrlToBuffer(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const withBinaryIds = (list: unknown) =>
  Array.isArray(list)
    ? list.map((item: Json) => ({ ...item, id: base64UrlToBuffer(item.id as string) }))
    : undefined;

/** The browser supports passkeys. */
export function passkeysSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential === 'function' &&
    typeof navigator.credentials?.get === 'function'
  );
}

/** Asks the device to create a passkey and returns its answer as JSON for the server. */
export async function createPasskey({ publicKey }: BrowserOptions): Promise<Json> {
  const user = publicKey.user as Json;
  const credential = (await navigator.credentials.create({
    publicKey: {
      ...publicKey,
      challenge: base64UrlToBuffer(publicKey.challenge as string),
      user: { ...user, id: base64UrlToBuffer(user.id as string) },
      excludeCredentials: withBinaryIds(publicKey.excludeCredentials),
    } as unknown as PublicKeyCredentialCreationOptions,
  })) as PublicKeyCredential | null;
  if (!credential) throw new DOMException('Sin llave', 'NotAllowedError');
  const response = credential.response as AuthenticatorAttestationResponse;
  return {
    type: credential.type,
    id: credential.id,
    rawId: bufferToBase64Url(credential.rawId),
    response: {
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
      attestationObject: bufferToBase64Url(response.attestationObject),
      transports: response.getTransports?.() ?? [],
    },
    clientExtensionResults: credential.getClientExtensionResults(),
  };
}

/**
 * The browser can offer the passkeys in the autofill of the email field (conditional mediation):
 * whoever has one picks it there without looking for any button.
 */
export async function conditionalPasskeysAvailable(): Promise<boolean> {
  if (!passkeysSupported()) return false;
  try {
    return (await window.PublicKeyCredential.isConditionalMediationAvailable?.()) === true;
  } catch {
    return false;
  }
}

export interface GetPasskeyOptions {
  /** In the autofill of the email field, without opening any dialog. */
  conditional?: boolean;
  /** To cancel the request (for example, before asking with the button). */
  signal?: AbortSignal;
}

/** The passkey request in flight: browsers only take one at a time. */
let pendingGet: AbortController | null = null;
/** If the system never shows its dialog, the request does not hang for longer than this. */
const MODAL_TIMEOUT_MS = 2 * 60_000;

/** Cancels the passkey request in flight (the autofill one, the automatic one or the button's). */
export function cancelPendingPasskey(): void {
  pendingGet?.abort(new DOMException('Sustituida por otra', 'AbortError'));
  pendingGet = null;
}

/**
 * Asks the device to sign with one of its passkeys and returns the answer as JSON. It cancels the
 * request in flight first: otherwise Safari leaves the new one waiting without showing anything.
 */
export async function getPasskey(
  { publicKey }: BrowserOptions,
  { conditional = false, signal }: GetPasskeyOptions = {},
): Promise<Json> {
  cancelPendingPasskey();
  const controller = new AbortController();
  pendingGet = controller;
  const abort = () => controller.abort(signal?.reason);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = conditional
    ? undefined
    : setTimeout(
        () => controller.abort(new DOMException('Sin respuesta', 'AbortError')),
        MODAL_TIMEOUT_MS,
      );
  try {
    const credential = (await navigator.credentials.get({
      publicKey: {
        ...publicKey,
        challenge: base64UrlToBuffer(publicKey.challenge as string),
        allowCredentials: withBinaryIds(publicKey.allowCredentials),
      } as unknown as PublicKeyCredentialRequestOptions,
      ...(conditional ? { mediation: 'conditional' as CredentialMediationRequirement } : {}),
      signal: controller.signal,
    })) as PublicKeyCredential | null;
    if (!credential) throw new DOMException('Sin llave', 'NotAllowedError');
    const response = credential.response as AuthenticatorAssertionResponse;
    return {
      type: credential.type,
      id: credential.id,
      rawId: bufferToBase64Url(credential.rawId),
      response: {
        clientDataJSON: bufferToBase64Url(response.clientDataJSON),
        authenticatorData: bufferToBase64Url(response.authenticatorData),
        signature: bufferToBase64Url(response.signature),
        userHandle: response.userHandle ? bufferToBase64Url(response.userHandle) : null,
      },
      clientExtensionResults: credential.getClientExtensionResults(),
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    if (pendingGet === controller) pendingGet = null;
  }
}

/**
 * Safari (and every browser on iPhone and iPad, which use its engine) only opens Face ID or
 * Touch ID after a tap: asking for the passkey on its own when the screen opens leaves it hanging.
 */
export function passkeysNeedTap(userAgent = navigator.userAgent): boolean {
  return (
    /iPhone|iPad|iPod/.test(userAgent) ||
    (/Version\/[\d.]+ .*Safari\//.test(userAgent) &&
      !/Chrome\/|Chromium|Edg\/|Android/.test(userAgent))
  );
}

/** Text of the passkey button, after what the device is going to ask for. */
export function passkeyButtonLabel(userAgent = navigator.userAgent): string {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'Entrar con Face ID o Touch ID';
  if (/Android/.test(userAgent)) return 'Entrar con huella o llave de acceso';
  if (/Macintosh/.test(userAgent)) return 'Entrar con Touch ID o llave de acceso';
  if (/Windows/.test(userAgent)) return 'Entrar con Windows Hello o llave de acceso';
  return 'Entrar con huella o llave de acceso';
}

/** The person closed the system dialog or it timed out: not an error to show. */
export function isPasskeyCancel(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === 'NotAllowedError' || error.name === 'AbortError')
  );
}

/** The device already had a passkey of this account: the browser refuses to create another. */
export function isDuplicatePasskey(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'InvalidStateError';
}

/** Default name of a new passkey, after the device. */
export function deviceName(userAgent = navigator.userAgent): string {
  if (/iPhone/.test(userAgent)) return 'iPhone';
  if (/iPad/.test(userAgent)) return 'iPad';
  if (/Android/.test(userAgent)) return 'Android';
  if (/Macintosh/.test(userAgent)) return 'Mac';
  if (/Windows/.test(userAgent)) return 'Windows';
  return 'Llave de acceso';
}

/** The device has a fingerprint, face or PIN unlock that can hold a passkey. */
export async function platformPasskeyAvailable(): Promise<boolean> {
  try {
    return (
      (await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.()) === true
    );
  } catch {
    return false;
  }
}
