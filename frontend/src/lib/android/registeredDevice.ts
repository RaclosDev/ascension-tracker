/**
 * Qué token de FCM de este móvil está registrado en el servidor con la cuenta abierta. Va aparte de
 * `nativePush.ts` porque lo usa el cierre de sesión del cliente HTTP, que no puede depender de él.
 */
const REGISTERED_KEY = 'ascension:avisos-token-registrado';
const TOKEN_SHAPE = /^[A-Za-z0-9_:-]{20,4096}$/;

export function registeredNativeToken(): string | null {
  try {
    return localStorage.getItem(REGISTERED_KEY);
  } catch {
    return null;
  }
}

export function setRegisteredNativeToken(token: string | null): void {
  try {
    if (token === null) localStorage.removeItem(REGISTERED_KEY);
    else localStorage.setItem(REGISTERED_KEY, token);
  } catch {
    // Sin almacenamiento se volverá a registrar la próxima vez.
  }
}

/**
 * Al cerrar sesión: el endpoint con el que el servidor guarda este móvil, para que lo dé de baja
 * junto con la sesión. Olvida que estaba registrado.
 */
export function takeNativeEndpointForLogout(): string | null {
  const token = registeredNativeToken();
  setRegisteredNativeToken(null);
  return token && TOKEN_SHAPE.test(token) ? `fcm-token:${token}` : null;
}
