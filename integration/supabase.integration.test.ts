/**
 * Pruebas contra el proyecto real de Supabase: comprueban que el servidor aplica
 * la autenticación y la autorización aunque el cliente intente saltárselas.
 * Requieren .env.local (ver .env.example, lo carga jest.integration.config.js) y
 * "Confirm email" desactivado.
 * Crean dos usuarios de prueba y reportes marcados con PRUEBA_AUTOMATIZADA.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const URL_ = process.env.SUPABASE_TEST_URL ?? '';
const KEY = process.env.SUPABASE_TEST_KEY ?? '';
const configured = Boolean(URL_ && KEY);
const suite = configured ? describe : describe.skip;

const TAG = 'PRUEBA_AUTOMATIZADA';
const newClient = () =>
  createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const row = (comment: string) => ({ place_name: 'Toluca', condition: 'lluvia', comment: `${TAG} ${comment}` });

async function newUser(): Promise<{ client: SupabaseClient; id: string }> {
  const client = newClient();
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const { data, error } = await client.auth.signUp({
    email: `climaya.prueba.${stamp}@example.com`,
    password: `Prueba-${stamp}-x`,
  });
  if (error) throw new Error(`No se pudo crear el usuario de prueba: ${error.code ?? error.message}`);
  if (!data.session || !data.user) throw new Error('Desactiva "Confirm email" para ejecutar estas pruebas.');
  return { client, id: data.user.id };
}

suite('Supabase real: reports', () => {
  jest.setTimeout(30_000);

  let anon: SupabaseClient;
  let a: { client: SupabaseClient; id: string };
  let b: { client: SupabaseClient; id: string };
  let reportId: string;

  beforeAll(async () => {
    anon = newClient();
    a = await newUser();
    b = await newUser();
  });

  it('la conexión usa HTTPS', () => {
    expect(URL_.startsWith('https://')).toBe(true);
  });

  it('un usuario crea un reporte y el servidor asigna el dueño', async () => {
    const { data, error, status } = await a.client.from('reports').insert(row('crear')).select().single();
    expect(error).toBeNull();
    expect(status).toBe(201);
    expect(data.user_id).toBe(a.id);
    reportId = data.id;
  });

  it('el reporte aparece al volver a consultar, incluso sin sesión', async () => {
    const { data, error } = await anon.from('reports').select('id,comment').eq('id', reportId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  it('sin sesión no se puede crear', async () => {
    const { error, status } = await anon.from('reports').insert(row('anonimo'));
    expect(status).toBe(401);
    expect(error?.code).toBe('42501');
  });

  it('sin sesión no se puede editar', async () => {
    const { error, status } = await anon.from('reports').update({ comment: `${TAG} hack` }).eq('id', reportId);
    expect(status).toBe(401);
    expect(error?.code).toBe('42501');
  });

  it('no se puede crear a nombre de otro usuario', async () => {
    const { error } = await b.client.from('reports').insert({ ...row('suplantar'), user_id: a.id });
    expect(error?.code).toBe('42501');
  });

  it('otro usuario no puede editar el reporte', async () => {
    const { data, error } = await b.client.from('reports').update({ comment: `${TAG} hack` }).eq('id', reportId).select();
    expect(error).toBeNull();
    expect(data).toEqual([]);
    const check = await anon.from('reports').select('comment').eq('id', reportId).single();
    expect(check.data?.comment).toBe(`${TAG} crear`);
  });

  it('el dueño puede editar su reporte con PATCH', async () => {
    const { data, error } = await a.client
      .from('reports')
      .update({ comment: `${TAG} editado`, condition: 'nublado' })
      .eq('id', reportId)
      .select()
      .single();
    expect(error).toBeNull();
    expect(data.comment).toBe(`${TAG} editado`);
    expect(new Date(data.updated_at).getTime()).toBeGreaterThan(new Date(data.created_at).getTime());
  });

  it('el dueño no puede cambiar el dueño ni la ciudad', async () => {
    const owner = await a.client.from('reports').update({ user_id: b.id }).eq('id', reportId);
    expect(owner.error?.code).toBe('42501');
    const place = await a.client.from('reports').update({ place_name: 'Otra' }).eq('id', reportId);
    expect(place.error?.code).toBe('42501');
  });

  it('no se puede borrar desde la app', async () => {
    const { error } = await a.client.from('reports').delete().eq('id', reportId);
    expect(error?.code).toBe('42501');
  });

  it.each([
    ['comentario vacío', { place_name: 'Toluca', condition: 'lluvia', comment: '   ' }, '23514'],
    ['condición desconocida', { place_name: 'Toluca', condition: 'meteoritos', comment: `${TAG} x` }, '23514'],
    ['sin comentario', { place_name: 'Toluca', condition: 'lluvia' }, '23502'],
  ])('el servidor rechaza: %s', async (_name, payload, code) => {
    const { error, status } = await a.client.from('reports').insert(payload);
    expect(status).toBe(400);
    expect(error?.code).toBe(code);
  });

  it('el servidor rechaza un inicio de sesión incorrecto', async () => {
    const { error } = await newClient().auth.signInWithPassword({
      email: 'climaya.noexiste@example.com',
      password: 'contrasena-incorrecta',
    });
    expect(error?.code).toBe('invalid_credentials');
  });
});

if (!configured) {
  it('Supabase no configurado: se omiten las pruebas reales', () => {
    expect(configured).toBe(false);
  });
}
