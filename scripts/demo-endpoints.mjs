/**
 * Demostración de los endpoints REST de Supabase sin el cliente de la app: muestra
 * método, ruta, código HTTP y un extracto de la respuesta de cada operación.
 *
 * Uso: node scripts/demo-endpoints.mjs > evidencias/pruebas/endpoints-http.txt
 *
 * Lee la URL y la clave publicable de .env.local. Nunca imprime la clave ni los
 * tokens: en la salida aparecen como <clave-publicable> y <token>.
 * Crea dos usuarios de prueba y reportes marcados con PRUEBA_AUTOMATIZADA.
 */
import { readFileSync } from 'node:fs';

const env = readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
const read = (name) => new RegExp(`^${name}=(.*)$`, 'm').exec(env)?.[1].trim() ?? '';
const BASE = read('EXPO_PUBLIC_SUPABASE_URL');
const KEY = read('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
if (!BASE.startsWith('https://') || !KEY.startsWith('sb_publishable_')) {
  console.error('Configura .env.local con la URL https y la clave publicable (ver .env.example).');
  process.exit(1);
}

const TAG = 'PRUEBA_AUTOMATIZADA';
const COLUMNS = 'id,user_id,place_name,condition,temperature_c,comment,created_at,updated_at';
let step = 0;

function short(value) {
  const text = JSON.stringify(value);
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

/** Hace la solicitud y la imprime. Los datos sensibles se sustituyen en la salida. */
async function call(title, method, path, { token, body, prefer } = {}) {
  const headers = { apikey: KEY, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(`${BASE}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  step += 1;
  console.log(`\n[${step}] ${title}`);
  console.log(`    ${method} ${path}`);
  console.log(`    Encabezados: apikey: <clave-publicable>${token ? ', Authorization: Bearer <token>' : ''}`);
  if (body) console.log(`    Cuerpo: ${short(body.password ? { ...body, password: '<oculta>' } : body)}`);
  const shown =
    data && typeof data === 'object' && 'access_token' in data
      ? { access_token: '<token>', token_type: data.token_type, user: { id: data.user?.id } }
      : data;
  console.log(`    → HTTP ${response.status} ${response.statusText}`);
  console.log(`    Respuesta: ${short(shown)}`);
  return { status: response.status, data };
}

async function newUser(label) {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const { data } = await call(`Crear la cuenta de prueba ${label}`, 'POST', '/auth/v1/signup', {
    body: { email: `climaya.demo.${stamp}@example.com`, password: `Demo-${stamp}-x` },
  });
  if (!data?.access_token) throw new Error('El servicio no devolvió sesión: desactiva "Confirm email".');
  return { token: data.access_token, id: data.user.id };
}

console.log('Demostración de endpoints: ClimaYa → Supabase');
console.log(`Servicio: ${BASE} (HTTPS)`);
console.log(`Fecha: ${new Date().toISOString()}`);

await call('Consultar reportes sin sesión (lectura pública)', 'GET', `/rest/v1/reports?select=${COLUMNS}&order=created_at.desc&limit=3`);

const a = await newUser('A');
const b = await newUser('B');

const valid = { place_name: 'Toluca', condition: 'lluvia', temperature_c: 14.5, comment: `${TAG} demo de endpoints` };

await call('Crear un reporte SIN sesión (debe rechazarse)', 'POST', '/rest/v1/reports', { body: valid });
await call('Crear un reporte con información incompleta (debe rechazarse)', 'POST', '/rest/v1/reports', {
  token: a.token,
  body: { place_name: 'Toluca', condition: 'lluvia' },
});
await call('Crear un reporte con un valor fuera de catálogo (debe rechazarse)', 'POST', '/rest/v1/reports', {
  token: a.token,
  body: { ...valid, condition: 'meteoritos' },
});
await call('Crear un reporte a nombre de otro usuario (debe rechazarse)', 'POST', '/rest/v1/reports', {
  token: b.token,
  body: { ...valid, user_id: a.id },
});
const created = await call('Crear un reporte con sesión (POST)', 'POST', `/rest/v1/reports?select=${COLUMNS}`, {
  token: a.token,
  body: valid,
  prefer: 'return=representation',
});
const id = created.data?.[0]?.id;

await call('Volver a consultar: el reporte nuevo aparece', 'GET', `/rest/v1/reports?select=${COLUMNS}&id=eq.${id}`);
await call('Editar el reporte de otro usuario (el servidor no modifica nada)', 'PATCH', `/rest/v1/reports?id=eq.${id}&select=${COLUMNS}`, {
  token: b.token,
  body: { comment: `${TAG} intento de B` },
  prefer: 'return=representation',
});
await call('Cambiar el dueño del reporte (columna protegida)', 'PATCH', `/rest/v1/reports?id=eq.${id}`, {
  token: a.token,
  body: { user_id: b.id },
});
await call('Editar el reporte propio (PATCH)', 'PATCH', `/rest/v1/reports?id=eq.${id}&select=${COLUMNS}`, {
  token: a.token,
  body: { condition: 'nublado', comment: `${TAG} demo editada` },
  prefer: 'return=representation',
});
await call('Borrar el reporte desde la app (sin permiso)', 'DELETE', `/rest/v1/reports?id=eq.${id}`, { token: a.token });
await call('Iniciar sesión con credenciales incorrectas', 'POST', '/auth/v1/token?grant_type=password', {
  body: { email: 'climaya.noexiste@example.com', password: 'contrasena-incorrecta' },
});

console.log('\nFin de la demostración.');
