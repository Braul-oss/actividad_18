/**
 * Recorre la app en el emulador de Android (versión de desarrollo conectada a Metro)
 * y toma las capturas de las pruebas de sincronización contra Supabase.
 *
 * Uso: node scripts/evidencias/capturar.js [paso-inicial]
 * Requiere: emulador encendido, APK de desarrollo instalado y `npx expo start --dev-client --port 8090`.
 */
const fs = require('fs');
const path = require('path');
const u = require('./adb-ui.js');

const OUT = path.join(__dirname, '..', '..', 'evidencias', 'capturas');
const STATE = path.join(OUT, '.estado.json');
const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
const save = () => fs.writeFileSync(STATE, JSON.stringify(state));

const shot = async (name) => {
  await u.sleep(900);
  console.log('  captura:', u.shot(OUT, name));
};

/** Abre la app y cierra la bienvenida del menú de desarrollo si aparece. */
async function launch() {
  await u.launchDebug();
  const welcome = await u.exists({ text: 'Continue' }, 5000);
  if (welcome) await u.tap({ text: 'Continue' });
}

async function pullToRefresh() {
  u.sh('input swipe 540 700 540 1700 600');
  await u.sleep(500);
}

const steps = {
  async s01() {
    await launch();
    await shot('01-inicio-acceso-a-reportes');
  },
  async s02() {
    await u.tap('open-reports');
    await u.waitFor('report-card', 30000);
    await shot('02-consulta-registros-remotos-sin-sesion');
  },
  async s03() {
    await u.tap('new-report');
    await u.waitFor('login-email');
    await shot('03-registro-requiere-iniciar-sesion');
  },
  async s04() {
    await u.type('login-email', 'climaya.noexiste@example.com');
    await u.type('login-password', 'incorrecta123');
    await u.hideKeyboard();
    await u.tap('login-submit');
    await u.waitFor('login-error', 20000);
    await shot('04-credenciales-incorrectas-mensaje-generico');
  },
  async s05() {
    await u.tap('login-switch');
    state.email = `alumno.climaya.${Date.now()}@example.com`;
    save();
    await u.type('login-email', state.email);
    await u.type('login-password', 'ClimaYa-Prueba-2026');
    await u.hideKeyboard();
    await u.tap('login-submit');
    await u.waitFor('session-email', 30000);
    await shot('05-cuenta-creada-sesion-iniciada');
  },
  async s06() {
    await u.tap('new-report');
    await u.waitFor('report-submit');
    await u.tap('report-submit');
    await u.waitFor('report-comment-error');
    await shot('06-envio-incompleto-rechazado-sin-post');
  },
  async s07() {
    await u.type('report-place', 'Toluca');
    await u.hideKeyboard();
    await u.tap('condition-lluvia');
    await u.type('report-temperature', '99');
    await u.type('report-comment', 'ok');
    await u.hideKeyboard();
    await u.tap('report-submit');
    await u.waitFor('report-temperature-error');
    await shot('07-datos-invalidos-rechazados');
  },
  async s08() {
    await u.type('report-temperature', '13.5');
    await u.type('report-comment', 'Llovizna ligera al salir de clases en la UTVT.');
    await u.hideKeyboard();
    u.setNetwork(false);
    await u.sleep(4000);
    await u.tap('report-submit');
    await u.waitFor('report-error', 30000);
    await shot('08-sin-conexion-error-y-datos-conservados');
  },
  async s09() {
    u.setNetwork(true);
    await u.sleep(8000);
    await u.tap('report-submit');
    await u.waitFor('report-notice', 30000);
    await shot('09-registro-creado-con-post-exito');
  },
  async s10() {
    // Cierra y vuelve a abrir la app: la lista sale otra vez del servicio remoto.
    await launch();
    await u.tap('open-reports');
    await u.waitFor('report-card', 30000);
    await shot('10-registro-persistente-al-reabrir-la-app');
  },
  async s11() {
    await u.tap('report-edit');
    await u.waitFor('report-comment');
    await u.sleep(1500);
    await u.tap('condition-tormenta');
    await u.type('report-comment', 'Ahora hay tormenta con truenos cerca de la UTVT.');
    await u.hideKeyboard();
    await shot('11-edicion-de-reporte-propio');
    await u.tap('report-submit');
    await u.waitFor('report-notice', 30000);
    await shot('12-registro-actualizado-con-patch');
  },
  async s12() {
    u.setNetwork(false);
    await u.sleep(4000);
    await pullToRefresh();
    await u.waitFor('reports-refresh-error', 30000);
    await shot('13-consulta-fallida-sin-conexion');
    u.setNetwork(true);
    await u.sleep(8000);
    await pullToRefresh();
    await u.sleep(4000);
  },
  async s13() {
    await u.tap('sign-out');
    await u.waitFor('go-login');
    await shot('14-sesion-cerrada-sin-opcion-de-editar');
  },
};

(async () => {
  const from = process.argv[2] ?? 's01';
  const names = Object.keys(steps);
  for (const name of names.slice(names.indexOf(from))) {
    console.log(name);
    await steps[name]();
  }
  console.log('Listo');
})().catch((e) => {
  u.setNetwork(true);
  u.shot(OUT, '_error');
  console.error(e.message);
  process.exit(1);
});
