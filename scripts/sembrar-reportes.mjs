/**
 * Crea algunos reportes desde una cuenta de demostración, como si llegaran de otro
 * dispositivo. Pasa por la API pública con la clave publicable, así que se aplican
 * las mismas reglas que a la app (RLS, permisos por columna y restricciones).
 *
 * Uso: node scripts/sembrar-reportes.mjs
 * Requiere .env.local y "Confirm email" desactivado en Supabase.
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const env = readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
const read = (name) => new RegExp(`^${name}=(.*)$`, 'm').exec(env)?.[1].trim() ?? '';
const supabase = createClient(read('EXPO_PUBLIC_SUPABASE_URL'), read('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = `${Date.now()}`;
const { data: auth, error: authError } = await supabase.auth.signUp({
  email: `climaya.otro.dispositivo.${stamp}@example.com`,
  password: `Otro-${stamp}-x`,
});
if (authError || !auth.session) {
  console.error('No se pudo crear la cuenta de demostración:', authError?.code ?? 'sin sesión');
  process.exit(1);
}

const reports = [
  { place_name: 'Monterrey', region: 'Nuevo León, México', latitude: 25.6751, longitude: -100.3185, condition: 'despejado', temperature_c: 27, comment: 'Cielo despejado y mucho calor al mediodía.' },
  { place_name: 'Ciudad de México', region: 'Ciudad de México, México', latitude: 19.4285, longitude: -99.1277, condition: 'nublado', temperature_c: 19.5, comment: 'Nublado en el centro, sin lluvia por ahora.' },
  { place_name: 'Toluca', region: 'Estado de México, México', latitude: 19.2826, longitude: -99.6557, condition: 'viento', temperature_c: 11, comment: 'Viento frío por la tarde en la zona de la UTVT.' },
];

for (const report of reports) {
  const { data, error, status } = await supabase.from('reports').insert(report).select('id,place_name').single();
  if (error) {
    console.error(`HTTP ${status}: no se pudo crear el reporte de ${report.place_name} (${error.code})`);
    process.exit(1);
  }
  console.log(`HTTP ${status}: reporte de ${data.place_name} creado (${data.id})`);
  await new Promise((r) => setTimeout(r, 1200));
}
