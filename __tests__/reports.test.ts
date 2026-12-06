import { createClient } from '@supabase/supabase-js';

import { signIn, signOut, signUp, toAuthError } from '../src/api/auth';
import { ApiError, toUserMessage } from '../src/api/errors';
import { RateLimiter } from '../src/api/rateLimiter';
import { createReport, getReport, listReports, parseReport, ReportValidationError, updateReport } from '../src/api/reports';
import { createChunkedStorage, type KeyValueStore } from '../src/api/sessionStorage';
import { createGuardedFetch, parseSupabaseConfig } from '../src/api/supabase';

const HOST = 'demo.supabase.co';
const ROW = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  place_name: 'Toluca',
  region: 'México',
  latitude: 19.28,
  longitude: -99.65,
  condition: 'lluvia',
  temperature_c: '18.5',
  comment: 'Llueve fuerte',
  created_at: '2026-11-05T12:00:00+00:00',
  updated_at: '2026-11-05T12:00:00+00:00',
};
const DRAFT = { placeName: 'Toluca', condition: 'lluvia', comment: 'Llueve fuerte', temperature: '18.5' };

type Call = { url: string; method: string; body: unknown; headers: Headers };

function fakeResponse(status: number, body: unknown): Response {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    headers: new Headers({ 'content-type': 'application/json' }),
    text: async () => text,
    json: async () => JSON.parse(text),
    clone() {
      return this;
    },
  } as unknown as Response;
}

/** Cliente real de Supabase contra un servidor falso: se comprueban las solicitudes reales. */
function setup(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = {
      url: String(input),
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
      headers: new Headers(init?.headers),
    };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  const client = createClient(`https://${HOST}`, 'sb_publishable_demo', {
    global: { fetch: createGuardedFetch(HOST, { fetchImpl, rateLimiter: new RateLimiter(1000, 60_000) }) },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return { client, calls };
}

const expectKind = async (promise: Promise<unknown>, kind: string) => {
  await expect(promise).rejects.toMatchObject({ name: 'ApiError', kind });
};

describe('parseSupabaseConfig', () => {
  it('acepta un proyecto de Supabase por HTTPS', () => {
    expect(parseSupabaseConfig('https://demo.supabase.co/', 'sb_publishable_x')).toEqual({
      url: 'https://demo.supabase.co',
      host: 'demo.supabase.co',
      publishableKey: 'sb_publishable_x',
    });
  });

  it.each([
    ['sin HTTPS', 'http://demo.supabase.co', 'sb_publishable_x'],
    ['otro dominio', 'https://demo.supabase.co.evil.com', 'sb_publishable_x'],
    ['usuario en la URL', 'https://evil.com@demo.supabase.co', 'sb_publishable_x'],
    ['sin URL', undefined, 'sb_publishable_x'],
    ['sin clave', 'https://demo.supabase.co', ''],
    ['clave secreta', 'https://demo.supabase.co', 'sb_secret_x'],
    ['clave service_role', 'https://demo.supabase.co', `h.${btoa(JSON.stringify({ role: 'service_role' }))}.s`],
  ])('rechaza %s', (_name, url, key) => {
    expect(parseSupabaseConfig(url, key)).toBeNull();
  });
});

describe('createGuardedFetch', () => {
  const never = jest.fn();
  beforeEach(() => never.mockReset());

  it.each([
    ['otro host', 'https://evil.com/rest/v1/reports'],
    ['HTTP sin cifrar', `http://${HOST}/rest/v1/reports`],
    ['host parecido', `https://${HOST}.evil.com/rest/v1/reports`],
    ['usuario en la URL', `https://${HOST}@evil.com/`],
  ])('no envía nada a %s', async (_name, url) => {
    const guarded = createGuardedFetch(HOST, { fetchImpl: never as unknown as typeof fetch });
    await expect(guarded(url, { headers: { Authorization: 'Bearer token' } })).rejects.toThrow('blocked');
    expect(never).not.toHaveBeenCalled();
  });

  it('corta las solicitudes que tardan demasiado', async () => {
    const hang = ((_: unknown, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('abort')));
      })) as unknown as typeof fetch;
    const guarded = createGuardedFetch(HOST, { fetchImpl: hang, timeoutMs: 5 });
    await expect(guarded(`https://${HOST}/x`)).rejects.toThrow('timeout');
  });

  it('aplica el límite local sin llamar a la red', async () => {
    const rateLimiter = new RateLimiter(1, 60_000);
    rateLimiter.tryAcquire();
    const guarded = createGuardedFetch(HOST, { fetchImpl: never as unknown as typeof fetch, rateLimiter });
    await expect(guarded(`https://${HOST}/x`)).rejects.toThrow('rate_limit');
    expect(never).not.toHaveBeenCalled();
  });
});

describe('listReports', () => {
  it('consulta con GET los más recientes', async () => {
    const { client, calls } = setup(() => fakeResponse(200, [ROW]));
    const reports = await listReports({ client });
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('GET');
    expect(calls[0].url).toContain(`https://${HOST}/rest/v1/reports`);
    expect(calls[0].url).toContain('order=created_at.desc');
    expect(reports[0]).toMatchObject({ placeName: 'Toluca', temperatureC: 18.5, condition: 'lluvia' });
  });

  it('filtra por ciudad codificando el valor', async () => {
    const { client, calls } = setup(() => fakeResponse(200, []));
    await listReports({ client, place: 'Ciudad de México' });
    expect(calls[0].url).toContain('place_name=eq.Ciudad');
    expect(calls[0].url).not.toContain('Ciudad de');
  });

  it('descarta registros con estructura inesperada', async () => {
    const { client } = setup(() => fakeResponse(200, [ROW, { id: 'x' }]));
    expect(await listReports({ client })).toHaveLength(1);
  });

  it('traduce una falla de red', async () => {
    const { client, calls } = setup(() => {
      throw new TypeError('Failed to fetch');
    });
    await expectKind(listReports({ client }), 'network');
    expect(calls).toHaveLength(1);
  });

  it.each([
    [500, 'server'],
    [503, 'server'],
    [429, 'rate_limit'],
    [401, 'unauthorized'],
    [403, 'forbidden'],
  ])('traduce HTTP %i a %s', async (status, kind) => {
    const { client } = setup(() => fakeResponse(status, { code: 'X', message: 'detalle interno del servidor' }));
    await expectKind(listReports({ client }), kind);
  });

  it('no muestra el detalle técnico del servidor', async () => {
    const { client } = setup(() => fakeResponse(500, { code: 'XX000', message: 'password=secreto tabla reports' }));
    const error = await listReports({ client }).catch((e: unknown) => e);
    expect(toUserMessage(error)).not.toMatch(/secreto|tabla|XX000/);
  });

  it('informa cuando la respuesta no es JSON', async () => {
    const { client } = setup(() => fakeResponse(200, '<html>'));
    await expect(listReports({ client })).rejects.toBeInstanceOf(Error);
  });
});

describe('createReport', () => {
  it('envía un POST sin dueño ni identificador', async () => {
    const { client, calls } = setup(() => fakeResponse(201, ROW));
    const report = await createReport(DRAFT, client);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].body).toEqual({
      place_name: 'Toluca',
      region: null,
      latitude: null,
      longitude: null,
      condition: 'lluvia',
      temperature_c: 18.5,
      comment: 'Llueve fuerte',
    });
    expect(report.id).toBe(ROW.id);
  });

  it('no llama al servicio si los datos están incompletos', async () => {
    const { client, calls } = setup(() => fakeResponse(201, ROW));
    const error = await createReport({ placeName: 'Toluca' }, client).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ReportValidationError);
    expect((error as ReportValidationError).fields).toHaveProperty('comment');
    expect(calls).toHaveLength(0);
  });

  it('no reintenta un POST fallido, para no duplicar el registro', async () => {
    const { client, calls } = setup(() => {
      throw new TypeError('Failed to fetch');
    });
    await expectKind(createReport(DRAFT, client), 'network');
    expect(calls).toHaveLength(1);
  });

  it('informa cuando el servidor exige sesión', async () => {
    const { client } = setup(() => fakeResponse(401, { code: '42501', message: 'permission denied' }));
    await expectKind(createReport(DRAFT, client), 'unauthorized');
  });

  it('informa cuando el servidor lo prohíbe', async () => {
    const { client } = setup(() => fakeResponse(403, { code: '42501', message: 'row-level security' }));
    await expectKind(createReport(DRAFT, client), 'forbidden');
  });

  it('informa cuando el servidor rechaza los datos', async () => {
    const { client } = setup(() => fakeResponse(400, { code: '23514', message: 'check constraint' }));
    await expectKind(createReport(DRAFT, client), 'bad_request');
  });

  it('rechaza una respuesta con estructura inesperada', async () => {
    const { client } = setup(() => fakeResponse(201, { hola: 'mundo' }));
    await expectKind(createReport(DRAFT, client), 'invalid_response');
  });
});

describe('updateReport', () => {
  it('envía un PATCH solo con los datos editables', async () => {
    const { client, calls } = setup(() => fakeResponse(200, ROW));
    await updateReport(ROW.id, { ...DRAFT, placeName: 'Otra ciudad' }, client);
    expect(calls[0].method).toBe('PATCH');
    expect(calls[0].url).toContain(`id=eq.${ROW.id}`);
    expect(calls[0].body).toEqual({ condition: 'lluvia', temperature_c: 18.5, comment: 'Llueve fuerte' });
  });

  it('informa como prohibido cuando el servidor no modifica ninguna fila', async () => {
    const { client } = setup(() => fakeResponse(406, { code: 'PGRST116', message: '0 rows' }));
    await expectKind(updateReport(ROW.id, DRAFT, client), 'forbidden');
  });

  it('rechaza un identificador inválido sin llamar al servicio', async () => {
    const { client, calls } = setup(() => fakeResponse(200, ROW));
    await expectKind(updateReport('1 or 1=1', DRAFT, client), 'validation');
    expect(calls).toHaveLength(0);
  });
});

describe('getReport', () => {
  it('devuelve null si no existe', async () => {
    const { client } = setup(() => fakeResponse(200, []));
    expect(await getReport(ROW.id, { client })).toBeNull();
  });
});

describe('parseReport', () => {
  it.each([
    ['sin identificador válido', { ...ROW, id: 'x' }],
    ['condición desconocida', { ...ROW, condition: 'meteoritos' }],
    ['temperatura no numérica', { ...ROW, temperature_c: 'calor' }],
    ['nulo', null],
  ])('rechaza %s', (_name, raw) => {
    expect(parseReport(raw)).toBeNull();
  });
});

describe('autenticación', () => {
  const session = {
    access_token: 'token',
    refresh_token: 'refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: ROW.user_id, aud: 'authenticated', email: 'ana@correo.mx', app_metadata: {}, user_metadata: {}, created_at: ROW.created_at },
  };

  it('inicia sesión contra el servicio con los datos validados', async () => {
    const { client, calls } = setup(() => fakeResponse(200, session));
    await signIn({ email: ' Ana@Correo.mx ', password: 'secreto123' }, client);
    expect(calls[0].url).toContain('/auth/v1/token?grant_type=password');
    expect(calls[0].body).toMatchObject({ email: 'ana@correo.mx', password: 'secreto123' });
  });

  it('no llama al servicio con un correo inválido', async () => {
    const { client, calls } = setup(() => fakeResponse(200, session));
    await expectKind(signIn({ email: 'ana', password: 'x' }, client), 'validation');
    expect(calls).toHaveLength(0);
  });

  it('muestra un mensaje genérico ante credenciales incorrectas', async () => {
    const { client } = setup(() => fakeResponse(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }));
    const error = await signIn({ email: 'ana@correo.mx', password: 'mala' }, client).catch((e: unknown) => e);
    expect(toUserMessage(error)).toBe('Correo o contraseña incorrectos.');
  });

  it('indica cuando el registro requiere confirmar el correo', async () => {
    const { client } = setup(() => fakeResponse(200, session.user));
    expect(await signUp({ email: 'ana@correo.mx', password: 'secreto123' }, client)).toBe(false);
  });

  it('indica cuando el registro inicia sesión de inmediato', async () => {
    const { client } = setup(() => fakeResponse(200, session));
    expect(await signUp({ email: 'ana@correo.mx', password: 'secreto123' }, client)).toBe(true);
  });

  it('exige una contraseña larga al registrarse sin llamar al servicio', async () => {
    const { client, calls } = setup(() => fakeResponse(200, session));
    await expectKind(signUp({ email: 'ana@correo.mx', password: 'corta' }, client), 'validation');
    expect(calls).toHaveLength(0);
  });

  it('cierra la sesión', async () => {
    const { client } = setup(() => fakeResponse(200, session));
    await signIn({ email: 'ana@correo.mx', password: 'secreto123' }, client);
    await signOut(client);
    expect((await client.auth.getSession()).data.session).toBeNull();
  });

  it.each([
    [{ status: 0, message: 'climaya-transport:network' }, 'network'],
    [{ status: 0, message: 'climaya-transport:timeout' }, 'timeout'],
    [{ status: 429, code: 'over_request_rate_limit' }, 'rate_limit'],
    [{ status: 500, code: 'unexpected_failure' }, 'server'],
    [{ status: 422, code: 'user_already_exists' }, 'auth_rejected'],
  ])('traduce %j', (failure, kind) => {
    expect(toAuthError(failure)).toBeInstanceOf(ApiError);
    expect(toAuthError(failure).kind).toBe(kind);
  });
});

describe('createChunkedStorage', () => {
  function memoryStore() {
    const data = new Map<string, string>();
    const store: KeyValueStore = {
      getItemAsync: async (key) => data.get(key) ?? null,
      setItemAsync: async (key, value) => {
        if (value.length > 2048) throw new Error('Valor demasiado grande');
        data.set(key, value);
      },
      deleteItemAsync: async (key) => {
        data.delete(key);
      },
    };
    return { data, storage: createChunkedStorage(store) };
  }

  it('guarda y recupera una sesión grande', async () => {
    const { storage } = memoryStore();
    const value = 'x'.repeat(5000);
    await storage.setItem('sesion', value);
    expect(await storage.getItem('sesion')).toBe(value);
  });

  it('no deja fragmentos viejos al guardar un valor menor', async () => {
    const { storage, data } = memoryStore();
    await storage.setItem('sesion', 'x'.repeat(5000));
    await storage.setItem('sesion', 'corto');
    expect(await storage.getItem('sesion')).toBe('corto');
    expect(data.size).toBe(2);
  });

  it('elimina todo al cerrar sesión', async () => {
    const { storage, data } = memoryStore();
    await storage.setItem('sesion', 'x'.repeat(5000));
    await storage.removeItem('sesion');
    expect(await storage.getItem('sesion')).toBeNull();
    expect(data.size).toBe(0);
  });

  it('devuelve null si falta un fragmento', async () => {
    const { storage, data } = memoryStore();
    await storage.setItem('sesion', 'x'.repeat(5000));
    data.delete('sesion.1');
    expect(await storage.getItem('sesion')).toBeNull();
  });
});
