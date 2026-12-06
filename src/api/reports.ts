import type { SupabaseClient } from '@supabase/supabase-js';

import {
  isReportCondition,
  isUuid,
  validateReport,
  type ReportCondition,
  type ReportDraft,
  type ReportErrors,
} from '../utils/reportValidation';
import { ApiError } from './errors';
import { getSupabase, parseTransportError } from './supabase';

const TABLE = 'reports';
const COLUMNS =
  'id,user_id,place_name,region,latitude,longitude,condition,temperature_c,comment,created_at,updated_at';

export interface Report {
  id: string;
  userId: string;
  placeName: string;
  region: string | null;
  latitude: number | null;
  longitude: number | null;
  condition: ReportCondition;
  temperatureC: number | null;
  comment: string;
  createdAt: string;
  updatedAt: string;
}

/** Error de validación con el detalle por campo, para mostrarlo en el formulario. */
export class ReportValidationError extends ApiError {
  readonly fields: ReportErrors;

  constructor(fields: ReportErrors) {
    super('validation', 'Revisa los campos marcados.');
    this.fields = fields;
    Object.setPrototypeOf(this, ReportValidationError.prototype);
  }
}

function optionalNumber(value: unknown): number | null | undefined {
  if (value === null || value === undefined) return null;
  const number = typeof value === 'string' ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : undefined;
}

/** Comprueba la forma de un registro recibido. Devuelve null si no es válido. */
export function parseReport(raw: unknown): Report | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const row = raw as Record<string, unknown>;
  const latitude = optionalNumber(row.latitude);
  const longitude = optionalNumber(row.longitude);
  const temperatureC = optionalNumber(row.temperature_c);
  if (
    !isUuid(row.id) ||
    !isUuid(row.user_id) ||
    typeof row.place_name !== 'string' ||
    !isReportCondition(row.condition) ||
    typeof row.comment !== 'string' ||
    typeof row.created_at !== 'string' ||
    typeof row.updated_at !== 'string' ||
    latitude === undefined ||
    longitude === undefined ||
    temperatureC === undefined
  ) {
    return null;
  }
  return {
    id: row.id,
    userId: row.user_id,
    placeName: row.place_name,
    region: typeof row.region === 'string' ? row.region : null,
    latitude,
    longitude,
    condition: row.condition,
    temperatureC,
    comment: row.comment,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseOne(raw: unknown): Report {
  const report = parseReport(raw);
  if (!report) throw new ApiError('invalid_response', 'Registro con estructura inesperada');
  return report;
}

interface PostgrestFailure {
  code?: string;
  message?: string;
}

/** Traduce la respuesta del servicio a un error tipado, sin conservar su detalle técnico. */
export function toReportsError(error: PostgrestFailure, status: number, signal?: AbortSignal): ApiError {
  if (signal?.aborted || /AbortError/.test(error.message ?? '')) {
    return new ApiError('aborted', 'Solicitud cancelada');
  }
  const transport = parseTransportError(error.message);
  if (transport) return transport;
  const code = error.code ?? '';
  if (status === 401 || code === 'PGRST301' || code === 'PGRST302' || code === 'PGRST303') {
    return new ApiError('unauthorized', 'Sesión requerida', { status });
  }
  if (status === 403 || code === '42501' || code === 'PGRST116') {
    return new ApiError('forbidden', 'Operación no permitida', { status });
  }
  if (status === 429) return new ApiError('rate_limit', 'Demasiadas solicitudes', { status });
  if (status === 400 || code.startsWith('22') || code.startsWith('23')) {
    return new ApiError('bad_request', 'Datos rechazados por el servicio', { status });
  }
  if (status >= 500) return new ApiError('server', 'Falla del servicio', { status });
  return new ApiError('invalid_response', 'Respuesta inesperada del servicio', { status });
}

export interface ListReportsOptions {
  /** Muestra solo los reportes de este lugar. */
  place?: string;
  limit?: number;
  signal?: AbortSignal;
  client?: SupabaseClient;
}

/** GET /rest/v1/reports: los reportes más recientes. No requiere sesión. */
export async function listReports(options: ListReportsOptions = {}): Promise<Report[]> {
  const { place, limit = 50, signal, client = getSupabase() } = options;
  let query = client.from(TABLE).select(COLUMNS).order('created_at', { ascending: false }).limit(limit).retry(false);
  if (place) query = query.eq('place_name', place);
  if (signal) query = query.abortSignal(signal);
  const { data, error, status } = await query;
  if (error) throw toReportsError(error, status, signal);
  if (!Array.isArray(data)) throw new ApiError('invalid_response', 'Se esperaba una lista');
  return data.map(parseReport).filter((report): report is Report => report !== null);
}

/** GET /rest/v1/reports?id=eq.{id}: un reporte. Devuelve null si no existe. */
export async function getReport(id: string, options: { signal?: AbortSignal; client?: SupabaseClient } = {}): Promise<Report | null> {
  const { signal, client = getSupabase() } = options;
  if (!isUuid(id)) throw new ApiError('validation', 'El reporte solicitado no es válido.');
  let query = client.from(TABLE).select(COLUMNS).eq('id', id).retry(false);
  if (signal) query = query.abortSignal(signal);
  const { data, error, status } = await query.maybeSingle();
  if (error) throw toReportsError(error, status, signal);
  return data ? parseOne(data) : null;
}

/**
 * POST /rest/v1/reports: crea un reporte a nombre de la sesión actual. El servidor
 * asigna el dueño. Un POST no se reintenta solo, para no duplicar el registro.
 */
export async function createReport(draft: ReportDraft, client: SupabaseClient = getSupabase()): Promise<Report> {
  const validation = validateReport(draft);
  if (!validation.ok) throw new ReportValidationError(validation.errors);
  const { placeName, region, latitude, longitude, condition, temperatureC, comment } = validation.value;
  const { data, error, status } = await client
    .from(TABLE)
    .insert({
      place_name: placeName,
      region,
      latitude,
      longitude,
      condition,
      temperature_c: temperatureC,
      comment,
    })
    .select(COLUMNS)
    .single();
  if (error) throw toReportsError(error, status);
  return parseOne(data);
}

/**
 * PATCH /rest/v1/reports?id=eq.{id}: cambia los datos observados de un reporte.
 * Si no es del usuario, el servidor no modifica ninguna fila y se informa como prohibido.
 */
export async function updateReport(id: string, draft: ReportDraft, client: SupabaseClient = getSupabase()): Promise<Report> {
  if (!isUuid(id)) throw new ApiError('validation', 'El reporte solicitado no es válido.');
  const validation = validateReport(draft);
  if (!validation.ok) throw new ReportValidationError(validation.errors);
  const { condition, temperatureC, comment } = validation.value;
  const { data, error, status } = await client
    .from(TABLE)
    .update({ condition, temperature_c: temperatureC, comment })
    .eq('id', id)
    .select(COLUMNS)
    .single();
  if (error) throw toReportsError(error, status);
  return parseOne(data);
}
