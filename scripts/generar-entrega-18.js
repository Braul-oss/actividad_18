/**
 * Genera entrega/Actividad18-Sincronizacion-ClimaYa.pdf: documentación de la
 * actividad 18 (docs/07-integracion-nube.md), capturas y salidas de las pruebas.
 * Uso: npm run entrega18:pdf   (requiere Microsoft Edge o Google Chrome)
 */
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'entrega', 'Actividad18-Sincronizacion-ClimaYa.pdf');
const SHOTS = path.join(ROOT, 'evidencias', 'capturas');
const TESTS = path.join(ROOT, 'evidencias', 'pruebas');

const BROWSERS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const readText = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

const CAPTIONS = {
  '01': 'Pantalla inicial con el acceso a Reportes.',
  '02': 'Prueba 1. Consulta de los registros remotos sin sesión (GET 200). Los 3 reportes vienen de otra cuenta.',
  '03': 'Operación protegida. Nuevo reporte sin sesión lleva a Iniciar sesión.',
  '04': 'Credenciales incorrectas: mensaje genérico, sin revelar si el correo existe.',
  '05': 'Cuenta creada con Supabase Auth; la sesión aparece en la pantalla.',
  '06': 'Prueba 4. Envío con el formulario vacío: errores por campo y ninguna solicitud al servicio.',
  '07': 'Prueba 4. Datos inválidos (temperatura no numérica y comentario corto) rechazados en el teléfono.',
  '08': 'Prueba 5. Sin Wi-Fi ni datos: mensaje claro y el formulario conserva lo escrito.',
  '09': 'Prueba 2. Al reconectar, POST 201: aviso de éxito y el reporte aparece primero como "Tu reporte".',
  '10': 'Prueba 3. Tras cerrar y abrir la app, el registro vuelve a llegar desde el servicio remoto.',
  '11': 'Actualización opcional. Edición del reporte propio (la ciudad no se puede cambiar).',
  '12': 'Actualización con PATCH 200: aviso de éxito y marca "Editado".',
  '13': 'Prueba 5. Actualizar la lista sin conexión: aviso y se conservan los últimos datos.',
  '14': 'Sesión cerrada: se puede consultar, pero ya no aparece Editar.',
};

function gallery() {
  const files = fs.readdirSync(SHOTS).filter((f) => /^\d{2}-.*\.png$/.test(f)).sort();
  return `<div class="gallery">${files
    .map((f) => {
      const n = f.slice(0, 2);
      const data = fs.readFileSync(path.join(SHOTS, f)).toString('base64');
      return `<figure><img src="data:image/png;base64,${data}"><figcaption><b>Captura ${n}</b><br>${esc(CAPTIONS[n] ?? f)}</figcaption></figure>`;
    })
    .join('\n')}</div>`;
}

const annex = (title, intro, file, cls = 'out') =>
  `<section><h1>${esc(title)}</h1><p>${intro}</p><pre class="${cls}">${esc(readText(...file))}</pre></section>`;

function build() {
  marked.setOptions({ gfm: true });
  const doc = readText('docs', '07-integracion-nube.md');
  // Las capturas van justo después de la matriz de pruebas (sección 7.7).
  const [before, after] = doc.split('## 7.8');
  const body =
    marked.parse(before) +
    '<h2 class="page">Capturas de la demostración (app Android ↔ Supabase)</h2>' +
    '<p>Emulador Android 15 (API 35) con la versión de desarrollo de ClimaYa, conectada al proyecto real <code>climaya-reportes</code>. Las capturas se tomaron con <code>scripts/evidencias/capturar.js</code>.</p>' +
    gallery() +
    marked.parse(`## 7.8${after}`);

  const migration = readText('supabase', 'migrations', '20261205000000_reports.sql');

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Actividad 18 — ClimaYa</title>
<style>
  @page { size: A4; margin: 18mm 15mm 20mm; }
  body { font-family: 'Segoe UI', Roboto, Arial, sans-serif; font-size: 10pt; color: #0f1b2d; line-height: 1.45; }
  h1 { font-size: 18pt; color: #1553b8; border-bottom: 3px solid #1f6feb; padding-bottom: 4px; margin-top: 0; }
  h2 { font-size: 13pt; color: #1553b8; margin-top: 18px; break-after: avoid; }
  h2.page { break-before: page; }
  section { break-before: page; }
  table { border-collapse: collapse; width: 100%; margin: 8px 0 12px; font-size: 8.3pt; }
  th, td { border: 1px solid #cbd5e1; padding: 3px 5px; text-align: left; vertical-align: top; }
  th { background: #e3edfd; }
  tr { break-inside: avoid; }
  code { font-family: Consolas, monospace; font-size: 8pt; background: #f1f5f9; padding: 0 3px; border-radius: 3px; overflow-wrap: anywhere; }
  pre { background: #0f1b2d; color: #e2e8f0; padding: 9px; border-radius: 6px; font-size: 7.6pt; white-space: pre-wrap; overflow-wrap: anywhere; }
  pre code { background: none; color: inherit; padding: 0; }
  pre.out { font-size: 6.8pt; line-height: 1.35; }
  /* Tablas de texto anchas: sin cortes de línea, en letra más pequeña. */
  pre.wide { font-size: 5.2pt; white-space: pre; overflow-wrap: normal; }
  blockquote { border-left: 4px solid #16a34a; background: #ecfdf3; margin: 8px 0; padding: 6px 10px; }
  a { color: #1553b8; text-decoration: none; }
  .gallery { display: flex; flex-wrap: wrap; gap: 3mm; }
  figure { width: 42mm; box-sizing: border-box; margin: 0; break-inside: avoid; border: 1px solid #dce4ef; border-radius: 6px; padding: 1.5mm; background: #f8fafc; }
  figure img { width: 100%; display: block; border-radius: 4px; }
  figcaption { font-size: 7.2pt; color: #475569; margin-top: 3px; }
  .cover { text-align: center; padding-top: 22mm; }
  .cover h1 { border: none; font-size: 30pt; margin-bottom: 4px; }
  .cover .sub { font-size: 14pt; color: #334155; margin: 4px 0 4mm; }
  .cover .sub2 { font-size: 11pt; color: #64748b; margin-bottom: 14mm; }
  .cover table { width: 80%; margin: 0 auto; font-size: 10.5pt; }
  .cover th { width: 34%; }
  .todo { color: #b45309; font-style: italic; }
</style></head><body>
<div class="cover">
  <div style="font-size:50pt">🌤️ ☁️</div>
  <h1>ClimaYa</h1>
  <div class="sub">Actividad 18. Sincronización de información entre una aplicación móvil y un servicio en la nube</div>
  <div class="sub2">Reportes de clima sincronizados con Supabase: consulta, registro, actualización y acceso autenticado</div>
  <table>
    <tr><th>Institución</th><td class="todo">[completar]</td></tr>
    <tr><th>Asignatura</th><td class="todo">[completar]</td></tr>
    <tr><th>Alumno(a) / equipo</th><td class="todo">[completar]</td></tr>
    <tr><th>Matrícula / grupo</th><td class="todo">[completar]</td></tr>
    <tr><th>Docente</th><td class="todo">[completar]</td></tr>
    <tr><th>Fecha</th><td>5 de diciembre de 2026</td></tr>
    <tr><th>Proyecto integrador</th><td>ClimaYa v1.1.0 (Expo SDK 58, React Native, TypeScript)</td></tr>
    <tr><th>Servicio remoto</th><td>Supabase: proyecto <code>climaya-reportes</code><br><code>https://ztmcboiiihiievuufmfh.supabase.co</code></td></tr>
  </table>
</div>
<section>${body}</section>
${annex('Anexo A. Endpoints HTTP sin la app', 'Salida de <code>node scripts/demo-endpoints.mjs</code>. Cada solicitud se hizo con <code>fetch</code> directo al servicio para comprobar que el servidor aplica la autenticación y la autorización. La clave, los tokens y las contraseñas están ocultos.', ['evidencias', 'pruebas', 'endpoints-http.txt'])}
${annex('Anexo B. Pruebas de integración contra Supabase real', 'Salida de <code>npm run test:integration</code>.', ['evidencias', 'pruebas', 'integracion-supabase-real.txt'])}
${annex('Anexo C. Verificación en el servicio remoto', 'Consultas de solo lectura a la base de datos del proyecto, hechas después de las pruebas en el emulador.', ['evidencias', 'pruebas', 'verificacion-remota.txt'], 'out wide')}
<section><h1>Anexo D. Tabla y reglas de autorización (SQL)</h1><p>Migración <code>supabase/migrations/20261205000000_reports.sql</code>, aplicada con <code>npx supabase db push --remote</code>.</p><pre>${esc(migration)}</pre></section>
</body></html>`;
}

(async () => {
  const executablePath = BROWSERS.find((p) => fs.existsSync(p));
  if (!executablePath) {
    console.error('No se encontró Microsoft Edge ni Google Chrome para generar el PDF.');
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const browser = await chromium.launch({ executablePath, headless: true });
  const page = await browser.newPage();
  await page.setContent(build(), { waitUntil: 'load' });
  await page.pdf({
    path: OUT,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<div style="font-size:7pt;color:#94a3b8;width:100%;text-align:right;padding-right:15mm">ClimaYa · Actividad 18 · Sincronización con la nube</div>',
    footerTemplate: '<div style="font-size:7pt;color:#94a3b8;width:100%;text-align:center">Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>',
    margin: { top: '18mm', bottom: '20mm', left: '15mm', right: '15mm' },
  });
  await browser.close();
  console.log(`PDF generado: ${path.relative(ROOT, OUT)}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
