import { isValidLatitude, isValidLongitude, validateSearchQuery } from './validation';

/** Las mismas reglas están en la migración de supabase/migrations/: el servidor no confía en la app. */
export const COMMENT_MIN_LENGTH = 3;
export const COMMENT_MAX_LENGTH = 280;
export const TEMPERATURE_MIN = -60;
export const TEMPERATURE_MAX = 60;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;

export const CONDITIONS = [
  { value: 'despejado', label: 'Despejado', icon: '☀️' },
  { value: 'nublado', label: 'Nublado', icon: '☁️' },
  { value: 'lluvia', label: 'Lluvia', icon: '🌧️' },
  { value: 'tormenta', label: 'Tormenta', icon: '⛈️' },
  { value: 'granizo', label: 'Granizo', icon: '🧊' },
  { value: 'nieve', label: 'Nieve', icon: '❄️' },
  { value: 'niebla', label: 'Niebla', icon: '🌫️' },
  { value: 'viento', label: 'Viento', icon: '🌬️' },
] as const;

export type ReportCondition = (typeof CONDITIONS)[number]['value'];

export function isReportCondition(value: unknown): value is ReportCondition {
  return CONDITIONS.some((c) => c.value === value);
}

export interface ReportInput {
  placeName: string;
  region: string | null;
  latitude: number | null;
  longitude: number | null;
  condition: ReportCondition;
  temperatureC: number | null;
  comment: string;
}

export type ReportField = 'placeName' | 'condition' | 'temperature' | 'comment' | 'coordinates';
export type ReportErrors = Partial<Record<ReportField, string>>;

export type ReportValidation = { ok: true; value: ReportInput } | { ok: false; errors: ReportErrors };

/** Datos tal como salen del formulario. */
export interface ReportDraft {
  placeName?: unknown;
  region?: unknown;
  latitude?: number | null;
  longitude?: number | null;
  condition?: unknown;
  temperature?: unknown;
  comment?: unknown;
}

function cleanText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Convierte el texto de temperatura en número. Vacío significa que no se informó. */
export function parseTemperature(raw: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
  const text = cleanText(raw).replace(',', '.');
  if (text === '') return { ok: true, value: null };
  if (!/^-?\d{1,2}(\.\d)?$/.test(text)) {
    return { ok: false, error: 'Escribe la temperatura como un número, por ejemplo 18 o -2.5.' };
  }
  const value = Number(text);
  if (value < TEMPERATURE_MIN || value > TEMPERATURE_MAX) {
    return { ok: false, error: `La temperatura debe estar entre ${TEMPERATURE_MIN} y ${TEMPERATURE_MAX} °C.` };
  }
  return { ok: true, value };
}

/** Valida un reporte antes de enviarlo y devuelve un error por campo. */
export function validateReport(draft: ReportDraft): ReportValidation {
  const errors: ReportErrors = {};

  const place = validateSearchQuery(draft.placeName);
  if (!place.ok) errors.placeName = place.error;

  if (!isReportCondition(draft.condition)) errors.condition = 'Selecciona la condición que observas.';

  const temperature = parseTemperature(draft.temperature);
  if (!temperature.ok) errors.temperature = temperature.error;

  const comment = cleanText(draft.comment);
  if (comment.length < COMMENT_MIN_LENGTH) {
    errors.comment = `Escribe un comentario de al menos ${COMMENT_MIN_LENGTH} caracteres.`;
  } else if (comment.length > COMMENT_MAX_LENGTH) {
    errors.comment = `El comentario no puede superar ${COMMENT_MAX_LENGTH} caracteres.`;
  }

  const latitude = draft.latitude ?? null;
  const longitude = draft.longitude ?? null;
  const coordinatesOk =
    (latitude === null && longitude === null) ||
    (latitude !== null && longitude !== null && isValidLatitude(latitude) && isValidLongitude(longitude));
  if (!coordinatesOk) errors.coordinates = 'La ubicación del reporte no es válida.';

  if (!place.ok || !isReportCondition(draft.condition) || !temperature.ok || Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: {
      placeName: place.value,
      region: cleanText(draft.region).slice(0, 120) || null,
      latitude,
      longitude,
      condition: draft.condition,
      temperatureC: temperature.value,
      comment,
    },
  };
}

export interface Credentials {
  email: string;
  password: string;
}

export type CredentialErrors = Partial<Record<'email' | 'password', string>>;
export type CredentialValidation = { ok: true; value: Credentials } | { ok: false; errors: CredentialErrors };

/** Al crear cuenta se exige la longitud mínima; al entrar solo que haya contraseña. */
export function validateCredentials(raw: { email?: unknown; password?: unknown }, mode: 'sign-in' | 'sign-up'): CredentialValidation {
  const errors: CredentialErrors = {};
  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email)) {
    errors.email = 'Escribe un correo válido.';
  }
  const password = typeof raw.password === 'string' ? raw.password : '';
  if (password.length === 0) {
    errors.password = 'Escribe tu contraseña.';
  } else if (mode === 'sign-up' && password.length < PASSWORD_MIN_LENGTH) {
    errors.password = `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  } else if (password.length > PASSWORD_MAX_LENGTH) {
    errors.password = `La contraseña no puede superar ${PASSWORD_MAX_LENGTH} caracteres.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { email, password } };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}
