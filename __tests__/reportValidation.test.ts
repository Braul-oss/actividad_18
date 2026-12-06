import {
  COMMENT_MAX_LENGTH,
  isUuid,
  parseTemperature,
  validateCredentials,
  validateReport,
} from '../src/utils/reportValidation';

const valid = { placeName: 'Toluca', condition: 'lluvia', comment: 'Llueve fuerte', temperature: '' };

describe('validateReport', () => {
  it('acepta un reporte completo y normaliza el texto', () => {
    const result = validateReport({ ...valid, placeName: '  Toluca  ', comment: ' Llueve \n fuerte ', temperature: '18,5', region: 'México' });
    expect(result).toEqual({
      ok: true,
      value: {
        placeName: 'Toluca',
        region: 'México',
        latitude: null,
        longitude: null,
        condition: 'lluvia',
        temperatureC: 18.5,
        comment: 'Llueve fuerte',
      },
    });
  });

  it('señala todos los campos de un reporte vacío', () => {
    const result = validateReport({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(['comment', 'condition', 'placeName']);
  });

  it.each([
    ['ciudad muy corta', { placeName: 'T' }, 'placeName'],
    ['ciudad con caracteres no permitidos', { placeName: '<script>' }, 'placeName'],
    ['condición desconocida', { condition: 'meteoritos' }, 'condition'],
    ['comentario corto', { comment: 'ok' }, 'comment'],
    ['comentario solo con espacios', { comment: '      ' }, 'comment'],
    ['comentario muy largo', { comment: 'a'.repeat(COMMENT_MAX_LENGTH + 1) }, 'comment'],
    ['temperatura no numérica', { temperature: 'calor' }, 'temperature'],
    ['temperatura fuera de rango', { temperature: '99' }, 'temperature'],
    ['latitud sin longitud', { latitude: 19 }, 'coordinates'],
    ['coordenadas imposibles', { latitude: 200, longitude: 0 }, 'coordinates'],
  ])('rechaza %s', (_name, change, field) => {
    const result = validateReport({ ...valid, ...change });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toHaveProperty(field);
  });
});

describe('parseTemperature', () => {
  it.each([
    ['', null],
    ['18', 18],
    ['-2.5', -2.5],
    ['60', 60],
  ])('convierte "%s"', (text, value) => {
    expect(parseTemperature(text)).toEqual({ ok: true, value });
  });
});

describe('validateCredentials', () => {
  it('normaliza el correo', () => {
    expect(validateCredentials({ email: ' Ana@Correo.MX ', password: 'secreto123' }, 'sign-up')).toEqual({
      ok: true,
      value: { email: 'ana@correo.mx', password: 'secreto123' },
    });
  });

  it.each(['', 'ana', 'ana@', '@correo.mx', 'ana@correo', 'a b@correo.mx'])('rechaza el correo "%s"', (email) => {
    const result = validateCredentials({ email, password: 'secreto123' }, 'sign-in');
    expect(result.ok).toBe(false);
  });

  it('exige longitud mínima solo al crear la cuenta', () => {
    expect(validateCredentials({ email: 'a@b.mx', password: 'corta' }, 'sign-up').ok).toBe(false);
    expect(validateCredentials({ email: 'a@b.mx', password: 'corta' }, 'sign-in').ok).toBe(true);
  });

  it('exige contraseña', () => {
    expect(validateCredentials({ email: 'a@b.mx', password: '' }, 'sign-in').ok).toBe(false);
  });
});

describe('isUuid', () => {
  it('reconoce identificadores válidos', () => {
    expect(isUuid('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(isUuid("1' or '1'='1")).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
});
