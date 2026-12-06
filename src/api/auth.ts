import type { SupabaseClient } from '@supabase/supabase-js';

import { validateCredentials, type CredentialErrors } from '../utils/reportValidation';
import { ApiError } from './errors';
import { getSupabase, parseTransportError } from './supabase';

/** Error de validación con el detalle por campo del formulario de acceso. */
export class CredentialsValidationError extends ApiError {
  readonly fields: CredentialErrors;

  constructor(fields: CredentialErrors) {
    super('validation', 'Revisa los campos marcados.');
    this.fields = fields;
    Object.setPrototypeOf(this, CredentialsValidationError.prototype);
  }
}

interface AuthFailure {
  code?: string;
  status?: number;
  message?: string;
}

/**
 * Traduce la respuesta del servicio de autenticación. El mensaje original no se
 * muestra, y un inicio de sesión fallido no indica si el correo existe o no.
 */
export function toAuthError(error: AuthFailure): ApiError {
  const transport = parseTransportError(error.message);
  if (transport) return transport;
  if (error.status === 0) return new ApiError('network', 'Error de red');
  const reject = (message: string) => new ApiError('auth_rejected', message, { status: error.status });
  switch (error.code) {
    case 'invalid_credentials':
      return reject('Correo o contraseña incorrectos.');
    case 'email_not_confirmed':
      return reject('Confirma tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.');
    case 'user_already_exists':
    case 'email_exists':
      return reject('No se pudo crear la cuenta con ese correo. Si ya tienes una, inicia sesión.');
    case 'weak_password':
      return reject('La contraseña es demasiado débil. Usa una más larga o con más variedad de caracteres.');
    case 'email_address_invalid':
      return reject('El servicio no acepta ese correo. Usa otra dirección.');
    case 'signup_disabled':
    case 'email_provider_disabled':
      return reject('El registro de cuentas nuevas está desactivado.');
  }
  if (error.status === 429) return new ApiError('rate_limit', 'Demasiados intentos', { status: 429 });
  if (error.status !== undefined && error.status >= 500) {
    return new ApiError('server', 'Falla del servicio', { status: error.status });
  }
  return reject('No se pudo completar la operación. Verifica los datos e intenta de nuevo.');
}

export async function signIn(raw: { email: string; password: string }, client: SupabaseClient = getSupabase()): Promise<void> {
  const validation = validateCredentials(raw, 'sign-in');
  if (!validation.ok) throw new CredentialsValidationError(validation.errors);
  const { error } = await client.auth.signInWithPassword(validation.value);
  if (error) throw toAuthError(error);
}

/** Crea la cuenta. Devuelve false si el servicio exige confirmar el correo primero. */
export async function signUp(raw: { email: string; password: string }, client: SupabaseClient = getSupabase()): Promise<boolean> {
  const validation = validateCredentials(raw, 'sign-up');
  if (!validation.ok) throw new CredentialsValidationError(validation.errors);
  const { data, error } = await client.auth.signUp(validation.value);
  if (error) throw toAuthError(error);
  return data.session !== null;
}

/** Cierra la sesión en este dispositivo, aunque no se pueda avisar al servidor. */
export async function signOut(client: SupabaseClient = getSupabase()): Promise<void> {
  await client.auth.signOut({ scope: 'local' });
}
