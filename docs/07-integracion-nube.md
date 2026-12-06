# 7. Sincronización con un servicio en la nube (Actividad 18)

> **Estado:** terminado y probado contra un proyecto real de Supabase (`climaya-reportes`) el 5 de diciembre de 2026. Las pruebas se hicieron en la app de Android (emulador API 35), con pruebas automáticas y con solicitudes HTTP directas a los endpoints.

## 7.1 Situación y punto de partida

ClimaYa (proyecto integrador, Actividad 17) solo consultaba el clima en Open-Meteo. No tenía datos propios: lo que una persona veía no se compartía con nadie y no existía un servicio central.

| Resultado esperado | Antes de esta actividad | Qué se hizo |
|---|---|---|
| Entidad de información propia | No cumplía | Se agregó **reportes de clima** |
| Consulta de registros remotos | Parcial: GET solo a Open-Meteo | Consulta a Supabase, con filtro por ciudad |
| Registro con POST | No cumplía | Formulario y función `createReport` |
| Actualización con PUT o PATCH (opcional) | No cumplía | Edición de reportes propios con PATCH |
| Informar éxito o error | Parcial: solo errores de consulta | Aviso de éxito y mensaje de error en cada operación |
| HTTPS | Cumplía para Open-Meteo | También se exige HTTPS y un solo host para Supabase |
| Validación antes del envío | Parcial: búsqueda y coordenadas | Validación del reporte y del formulario de acceso |
| Autenticación remota | No cumplía | Supabase Auth con correo y contraseña |
| Autorización en el servidor | No cumplía | RLS y permisos por columna en PostgreSQL |
| Errores sin datos sensibles | Cumplía para Open-Meteo | Los errores de Supabase se traducen a mensajes propios |

Se reutilizaron piezas que ya existían: `ApiError`, `toUserMessage`, `RateLimiter`, `validateSearchQuery` y `StateView`.

## 7.2 Parte 1. Funcionalidad seleccionada

**Entidad:** reporte de clima, es decir, lo que una persona observa en una ciudad (por ejemplo, "llovizna ligera, 13.5 °C"). Encaja con la app y gana valor cuando se comparte entre dispositivos.

| Datos | Campos | Quién puede |
|---|---|---|
| Se consultan (GET) | ciudad, región, condición, temperatura, comentario, autor (identificador), fechas | Cualquiera, sin sesión |
| Se envían (POST) | ciudad, región, coordenadas, condición, temperatura, comentario | Solo con sesión iniciada |
| Se modifican (PATCH) | condición, temperatura, comentario | Solo quien creó el reporte |
| Los asigna el servidor | `id`, `user_id` (dueño), `created_at`, `updated_at` | Nadie los puede enviar desde la app |
| Se borran | — | Nadie desde la app |

**Operaciones restringidas a usuarios autenticados:** crear un reporte y editar un reporte propio.

## 7.3 Parte 2. Servicio remoto y endpoints

**Servicio:** [Supabase](https://supabase.com), con PostgreSQL, una API REST generada automáticamente (PostgREST) y autenticación (Supabase Auth).

| Dato | Valor |
|---|---|
| Proyecto | `climaya-reportes` (plan gratuito, región `us-west-2`) |
| URL base | `https://ztmcboiiihiievuufmfh.supabase.co` |
| Tabla | `public.reports` |
| Definición de tabla y reglas | `supabase/migrations/20261205000000_reports.sql` |
| Clave que usa la app | Clave publicable (`sb_publishable_…`), en `.env.local`, que no se sube a Git |

| Operación | Método y endpoint | Sesión | Respuesta correcta |
|---|---|---|---|
| Consultar reportes | `GET /rest/v1/reports?select=…&order=created_at.desc&limit=50` | No | 200 |
| Filtrar por ciudad | `GET /rest/v1/reports?place_name=eq.<ciudad>&…` | No | 200 |
| Consultar un reporte | `GET /rest/v1/reports?id=eq.<id>&…` | No | 200 |
| Crear reporte | `POST /rest/v1/reports` | Sí | 201 |
| Editar reporte | `PATCH /rest/v1/reports?id=eq.<id>` | Sí, y ser el dueño | 200 |
| Crear cuenta | `POST /auth/v1/signup` | No | 200 |
| Iniciar sesión | `POST /auth/v1/token?grant_type=password` | No | 200 |
| Renovar sesión | `POST /auth/v1/token?grant_type=refresh_token` | Token de renovación | 200 |
| Cerrar sesión | `POST /auth/v1/logout` | Sí | 204 |

Todas las solicitudes llevan el encabezado `apikey` con la clave publicable. Las que requieren sesión agregan `Authorization: Bearer <token>`.

**Respuesta al usuario.** Cada operación termina con un aviso visible:

- **Éxito:** "✓ Reporte enviado. Ya aparece en el servicio remoto." o "✓ Reporte actualizado en el servicio remoto."
- **Error:** mensaje en español según el tipo de falla (sin conexión, sesión vencida, sin permiso, datos rechazados, servicio no disponible). El formulario conserva lo escrito.

## 7.4 Flujo de la información (Parte 5)

```
 Pantalla (reports, report-form, login)
    │  1. Valida los datos en el dispositivo (reportValidation.ts)
    │     Si algo falta o es inválido: errores por campo y NO se envía nada
    ▼
 src/api/reports.ts · src/api/auth.ts
    │  2. Cliente oficial de Supabase; agrega la clave publicable y el token de la sesión
    ▼
 createGuardedFetch (src/api/supabase.ts)
    │  3. Exige HTTPS y el host configurado; límite de 60 solicitudes/min y 10 s de espera
    ▼  HTTPS (TLS)
 Supabase · https://ztmcboiiihiievuufmfh.supabase.co
    │  4. Auth verifica el token (JWT) e identifica al usuario: auth.uid()
    │  5. PostgreSQL aplica permisos por columna, políticas RLS y restricciones check/not null
    ▼
 Respuesta HTTP (200/201, o 400/401/403/5xx)
    │  6. La app comprueba la estructura de los datos y traduce los errores
    ▼
 Pantalla: aviso de éxito o de error, y nueva consulta al servicio remoto
```

La sesión se guarda en el almacén cifrado del teléfono (`expo-secure-store`), dividida en fragmentos porque algunas versiones de iOS rechazan valores de más de 2048 bytes. La versión web usa `localStorage`, que no está cifrado, y solo sirve para demostraciones.

## 7.5 Parte 3. Medidas de seguridad

| Medida solicitada | Cómo se aplica | Dónde | Cómo se comprobó |
|---|---|---|---|
| HTTPS | La URL debe ser `https://*.supabase.co`; cada solicitud se revisa antes de salir y se bloquea si no es HTTPS o va a otro host | `parseSupabaseConfig`, `createGuardedFetch` | Pruebas unitarias; prueba real "la conexión usa HTTPS" |
| Validación antes del envío | Ciudad, condición, temperatura (-60 a 60), comentario (3 a 280) y coordenadas; correo y contraseña en el acceso | `reportValidation.ts` | Capturas 06 y 07; 26 pruebas unitarias |
| Validación en el servidor | Las mismas reglas como restricciones `check` y `not null` en la tabla | migración SQL | Endpoints 5 y 6: HTTP 400 |
| Autenticación remota | Supabase Auth con correo y contraseña. El servidor identifica al usuario por su token, nunca por lo que envía la app | `auth.ts`, migración SQL | Captura 03; endpoint 4: HTTP 401 |
| Autorización en el servidor | RLS: cualquiera lee; solo con sesión se crea, y siempre a nombre propio; solo el dueño edita; nadie borra | migración SQL | Endpoints 7, 10 y 13; 14 pruebas reales |
| Columnas protegidas | Permisos por columna: la app no puede enviar `id`, `user_id` ni fechas, ni cambiar la ciudad al editar | `grant insert (…)`, `grant update (…)` | Endpoint 11: HTTP 403 |
| Errores sin datos sensibles | La app muestra mensajes propios y nunca el texto técnico del servidor. Un inicio de sesión fallido no dice si el correo existe | `toReportsError`, `toAuthError` | Captura 04; prueba unitaria con un error que contiene `password=secreto` |
| Sin credenciales en el código | La URL y la clave publicable se leen de `.env.local`, ignorado por Git. La app se niega a usar una clave secreta (`sb_secret_` o `service_role`) | `.env.example`, `parseSupabaseConfig` | Pruebas unitarias; `git check-ignore` |
| Sin envíos duplicados | Un POST fallido no se reintenta solo | `createReport` | Captura 08: sin conexión no se creó ningún registro |
| Abuso | Límite local de 60 solicitudes por minuto, además de los límites de Supabase | `createGuardedFetch` | Pruebas unitarias |

`Stack.Protected` (que lleva a la pantalla de acceso) y ocultar el botón **Editar** solo mejoran la experiencia. La protección real está en el servidor: los endpoints 4, 7, 10, 11 y 13 se llamaron **sin pasar por la app** y el servidor los rechazó.

## 7.6 Configuración

**Desde la terminal (como se hizo en esta actividad):**

```bash
npx supabase login
npx supabase link --project-ref <referencia-del-proyecto>
npx supabase db push --remote          # aplica supabase/migrations/
npx supabase config push --remote      # desactiva "Confirm email" (ver supabase/config.jsonc)
```

**Desde el panel web:** en **SQL Editor**, ejecutar `supabase/migrations/20261205000000_reports.sql`. Después, en **Authentication > Sign In / Providers > Email**, desactivar **Confirm email**.

Luego copiar `.env.example` como `.env.local`, completar la URL y la clave publicable (en **Project Settings > API Keys**) y reiniciar Expo.

"Confirm email" se desactivó para que las pruebas automáticas puedan crear cuentas. Si se activa, la app muestra un aviso y la cuenta se confirma por correo.

## 7.7 Parte 4. Matriz de pruebas

**Fecha:** 5/12/2026. **Servicio:** proyecto real `climaya-reportes`. **Dispositivo:** emulador Android 15 (API 35, Pixel 6) con la versión de desarrollo de la app.

| # | Prueba solicitada | Pasos | Resultado esperado | Resultado obtenido | Evidencia | Estado |
|---|---|---|---|---|---|---|
| 1 | Consultar los registros existentes | Abrir **Reportes** sin sesión | GET 200 y lista de reportes del servicio | Se muestran los 3 reportes creados desde otra cuenta (Toluca, Ciudad de México, Monterrey) | Captura 02; endpoint 1 | ✅ Aprobada |
| 2 | Crear un nuevo registro desde la app | Iniciar sesión, llenar el formulario y **Enviar reporte** | POST 201 y aviso de éxito | Aviso "✓ Reporte enviado. Ya aparece en el servicio remoto." y el reporte queda primero, marcado "Tu reporte" | Capturas 05 y 09; endpoint 8 | ✅ Aprobada |
| 3 | Volver a consultar y comprobar que el registro aparece en el servicio remoto | Cerrar la app, abrirla y entrar a **Reportes**; consultar la tabla en Supabase | El registro sigue ahí y está guardado en la base remota | El reporte aparece al reabrir. En la tabla `reports` figura con la cuenta de la app como dueña | Captura 10; `verificacion-remota.txt` | ✅ Aprobada |
| 4 | Intentar enviar información incompleta | **Enviar reporte** con el formulario vacío y luego con datos inválidos | No se envía nada; errores por campo. Si alguien evita la app, el servidor también rechaza | Errores por campo (ciudad, condición y comentario en la 06; temperatura y comentario en la 07), sin solicitud al servicio. Enviado directo a la API: HTTP 400 (`23502`, `23514`) | Capturas 06 y 07; endpoints 5 y 6 | ✅ Aprobada |
| 5 | Error de conexión o respuesta fallida | Desactivar Wi-Fi y datos del teléfono; enviar y actualizar la lista | Mensaje claro, datos conservados, sin duplicados; al reconectar funciona | "No hay conexión con el servicio…" y el formulario conserva lo escrito. La lista muestra los últimos datos con un aviso. Al reconectar, el envío funcionó una sola vez | Capturas 08, 09 y 13 | ✅ Aprobada |
| 6 | Crear sin sesión (operación protegida) | Pulsar **Nuevo reporte** sin sesión; POST directo sin token | La app pide iniciar sesión y el servidor rechaza | La app lleva a **Iniciar sesión**. La API responde HTTP 401 (`42501`) | Captura 03; endpoint 4 | ✅ Aprobada |
| 7 | Credenciales incorrectas | Iniciar sesión con un correo inexistente | Mensaje genérico, sin detalles | "Correo o contraseña incorrectos." y la contraseña se borra | Captura 04; endpoint 14 | ✅ Aprobada |
| 8 | Actualizar con PATCH (opcional) | **Editar** el reporte propio y **Guardar cambios** | PATCH 200, aviso y marca "Editado" | "✓ Reporte actualizado en el servicio remoto." con condición Tormenta | Capturas 11 y 12; endpoint 12 | ✅ Aprobada |
| 9 | Editar un reporte ajeno | PATCH con el token de otro usuario | El servidor no modifica nada | HTTP 200 con `[]`: ninguna fila cambió | Endpoint 10; prueba real | ✅ Aprobada |
| 10 | Crear a nombre de otro, cambiar el dueño o borrar | POST con `user_id` ajeno, PATCH de `user_id`, DELETE | Rechazado por el servidor | HTTP 403 (`42501`) en los tres casos | Endpoints 7, 11 y 13 | ✅ Aprobada |
| 11 | Cerrar sesión | **Cerrar sesión** en Reportes | Se puede seguir consultando, pero no editar | Desaparece **Editar** y el reporte propio pasa a "Otro usuario" | Captura 14 | ✅ Aprobada |

**Pruebas automáticas:**

| Conjunto | Comando | Resultado |
|---|---|---|
| Unitarias (incluye el cliente real de Supabase contra respuestas simuladas) | `npm test` | **144/144** aprobadas |
| Integración contra Supabase real (14) y Open-Meteo real (7) | `npm run test:integration` | **21/21** aprobadas |
| Endpoints HTTP directos, sin la app | `node scripts/demo-endpoints.mjs` | **14/14** con el código esperado |
| TypeScript y ESLint | `npm run typecheck`, `npm run lint` | Sin errores |

Las salidas completas están en `evidencias/pruebas/`.

## 7.8 Evidencia de los endpoints

Resumen de `evidencias/pruebas/endpoints-http.txt`. Cada solicitud se hizo con `fetch` directo a la API, sin la app, para comprobar que el servidor protege los datos por sí mismo.

| # | Solicitud | Sesión | HTTP | Significado |
|---|---|---|---|---|
| 1 | `GET /rest/v1/reports` | No | 200 | Lectura pública |
| 2–3 | `POST /auth/v1/signup` | — | 200 | Cuentas de prueba A y B |
| 4 | `POST /rest/v1/reports` | No | **401** | Sin sesión no se crea |
| 5 | `POST` sin comentario | A | **400** | `not null` en el servidor |
| 6 | `POST` con condición "meteoritos" | A | **400** | `check` en el servidor |
| 7 | `POST` con `user_id` de A | B | **403** | No se crea a nombre de otro |
| 8 | `POST /rest/v1/reports` | A | **201** | Registro creado |
| 9 | `GET …?id=eq.<id>` | No | 200 | El registro aparece al volver a consultar |
| 10 | `PATCH` del reporte de A | B | 200 `[]` | RLS: no se modificó nada |
| 11 | `PATCH user_id` | A | **403** | Columna protegida |
| 12 | `PATCH` condición y comentario | A | 200 | Edición propia |
| 13 | `DELETE` | A | **403** | Nadie borra desde la app |
| 14 | `POST /auth/v1/token` incorrecto | — | **400** | `invalid_credentials` |

En el archivo la clave publicable, los tokens y las contraseñas aparecen como `<clave-publicable>`, `<token>` y `<oculta>`.

## 7.9 Explicación del funcionamiento

1. **Consultar.** Al abrir **Reportes**, la app pide a Supabase los 50 reportes más recientes (`GET`). No hace falta sesión, porque la política de lectura es pública. La consulta se repite cada vez que la pantalla se muestra y al deslizar hacia abajo. Así, lo que otro dispositivo envió aparece sin hacer nada más.
2. **Iniciar sesión.** Para enviar, la persona crea una cuenta o inicia sesión. Supabase Auth devuelve un token firmado (JWT) que se guarda cifrado en el teléfono y se renueva solo.
3. **Registrar.** El formulario se valida en el teléfono. Si todo está bien, se envía un `POST` con el token. El servidor toma al dueño del token (`auth.uid()`), revisa permisos, políticas y restricciones, y guarda el registro. La app muestra el aviso de éxito y vuelve a consultar la lista, que ya trae el registro nuevo desde el servidor.
4. **Actualizar.** El dueño puede cambiar la condición, la temperatura y el comentario con un `PATCH`. Si otra persona lo intenta, la política RLS hace que no se modifique ninguna fila, y la app lo informa como "sin permiso".
5. **Fallas.** Sin internet, la solicitud falla antes de llegar al servidor. La app muestra un mensaje claro, conserva lo escrito y no reintenta sola, para no duplicar el registro. Si el servidor rechaza algo, la app muestra un mensaje propio y nunca el detalle técnico.

**Por qué es seguro aunque la clave esté en la app:** la clave publicable solo identifica el proyecto, no da permisos especiales. Lo que cada persona puede hacer lo decide PostgreSQL con RLS, según el token de su sesión. La clave secreta nunca sale de Supabase, y la app se niega a usarla.

## 7.10 Limitaciones

- **Sin copia sin conexión:** los reportes no se guardan en el teléfono. Sin conexión no se pueden enviar, pero el formulario conserva lo escrito y la lista conserva lo último que se consultó.
- **Posible duplicado:** si el servidor guarda el POST pero la respuesta se pierde, reintentar a mano crea un segundo reporte.
- **Sin actualización en vivo:** la lista se actualiza al abrir la pantalla o al deslizar hacia abajo; no se usa Supabase Realtime.
- **Dispositivo:** se probó en el emulador de Android con la versión de desarrollo de la app (conectada a Metro). Falta probar en un teléfono físico y en iOS.
- **Consulta pública:** cualquiera con la clave publicable puede leer los reportes, incluido el identificador interno del autor. No se expone su correo.
- **Confirmación de correo desactivada:** facilita las pruebas, pero permite registrar correos que no son de quien se registra. En producción conviene activarla.
