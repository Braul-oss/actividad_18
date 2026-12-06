import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { ApiError } from './errors';
import { RateLimiter } from './rateLimiter';
import { authSessionStorage } from './sessionStorage';

export interface SupabaseConfig {
  url: string;
  host: string;
  publishableKey: string;
}

/**
 * Valida los datos de conexión: solo HTTPS, solo un proyecto de supabase.co y
 * nunca una clave secreta, que daría acceso sin pasar por las reglas de la tabla.
 */
export function parseSupabaseConfig(rawUrl: unknown, rawKey: unknown): SupabaseConfig | null {
  if (typeof rawUrl !== 'string' || typeof rawKey !== 'string') return null;
  const url = rawUrl.trim().replace(/\/+$/, '');
  const publishableKey = rawKey.trim();
  const match = /^https:\/\/([a-z0-9-]+\.supabase\.co)$/i.exec(url);
  if (!match || publishableKey.length === 0 || isSecretKey(publishableKey)) return null;
  return { url, host: match[1].toLowerCase(), publishableKey };
}

function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  // Las claves antiguas son JWT e indican su rol en el contenido.
  const payload = key.split('.')[1];
  if (!payload) return false;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return (JSON.parse(json) as { role?: unknown }).role === 'service_role';
  } catch {
    return false;
  }
}

const TRANSPORT_PREFIX = 'climaya-transport:';

/** Supabase solo conserva el texto del error de red: el tipo viaja dentro de él. */
function transportError(kind: 'network' | 'timeout' | 'blocked' | `rate_limit:${number}`): Error {
  return new Error(`${TRANSPORT_PREFIX}${kind}`);
}

/** Recupera el tipo de falla de red a partir del mensaje que devuelve Supabase. */
export function parseTransportError(message: unknown): ApiError | null {
  if (typeof message !== 'string') return null;
  const index = message.indexOf(TRANSPORT_PREFIX);
  if (index === -1) return null;
  const [kind, seconds] = message.slice(index + TRANSPORT_PREFIX.length).split(':');
  switch (kind.trim()) {
    case 'timeout':
      return new ApiError('timeout', 'Tiempo de espera agotado');
    case 'blocked':
      return new ApiError('validation', 'Solo se permiten conexiones seguras con el servicio configurado.');
    case 'rate_limit':
      return new ApiError('rate_limit', 'Límite local de solicitudes alcanzado', {
        retryAfterSeconds: Number.parseInt(seconds, 10) || undefined,
      });
    default:
      return new ApiError('network', 'Error de red');
  }
}

export interface GuardedFetchOptions {
  timeoutMs?: number;
  rateLimiter?: RateLimiter;
  fetchImpl?: typeof fetch;
}

/**
 * `fetch` que usa Supabase: exige HTTPS hacia el host configurado, limita la
 * frecuencia de solicitudes y corta las que tardan demasiado. Evita que el token
 * de sesión pueda enviarse a otro destino.
 */
export function createGuardedFetch(allowedHost: string, options: GuardedFetchOptions = {}): typeof fetch {
  const { timeoutMs = 10_000, rateLimiter = new RateLimiter(60, 60_000) } = options;

  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const match = /^https:\/\/([a-z0-9.-]+)(?:[/?#]|$)/i.exec(url);
    if (!match || match[1].toLowerCase() !== allowedHost) throw transportError('blocked');

    const wait = rateLimiter.tryAcquire();
    if (wait > 0) throw transportError(`rate_limit:${wait}`);

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const external = init?.signal;
    const onAbort = () => controller.abort();
    if (external?.aborted) controller.abort();
    external?.addEventListener('abort', onAbort);

    try {
      return await (options.fetchImpl ?? fetch)(input, { ...init, signal: controller.signal });
    } catch (error) {
      if (timedOut) throw transportError('timeout');
      if (external?.aborted) throw error;
      throw transportError('network');
    } finally {
      clearTimeout(timer);
      external?.removeEventListener('abort', onAbort);
    }
  };
}

const config = parseSupabaseConfig(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);

export const isSupabaseConfigured = config !== null;

/** Mensaje para el usuario cuando falta la configuración; el detalle técnico solo va a la consola en desarrollo. */
export const NOT_CONFIGURED_MESSAGE = {
  title: 'Reportes no disponibles',
  message: 'Esta función no está disponible en esta versión de la app. Puedes seguir consultando el clima.',
};

if (!isSupabaseConfigured && __DEV__) {
  console.warn(
    'Supabase no configurado: define EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY en .env.local (ver README).',
  );
}

let client: SupabaseClient | null = null;

/** Cliente único de Supabase. Falla con un error claro si la app no está configurada. */
export function getSupabase(): SupabaseClient {
  if (!config) throw new ApiError('not_configured', 'Faltan los datos de conexión de Supabase');
  client ??= createClient(config.url, config.publishableKey, {
    global: { fetch: createGuardedFetch(config.host) },
    auth: {
      storage: authSessionStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
  return client;
}
