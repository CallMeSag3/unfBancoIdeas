# Unova · Banco de ideas

Guía de despliegue y operación en producción. La aplicación usa Node.js 22,
Express en Vercel, Supabase para Auth y PostgreSQL, y SMTP2GO para correos.
La interfaz estática está en `public/`; el servidor exportado por `app.mjs`
atiende las rutas `/api/*`.

## Arquitectura

- **Vercel:** sirve el frontend y ejecuta la aplicación Express.
- **Supabase Auth:** envía y verifica códigos OTP para el ingreso con correo
  corporativo.
- **Supabase PostgreSQL:** almacena las ideas y sus estados.
- **SMTP2GO:** entrega los códigos de acceso mediante SMTP personalizado de
  Supabase Auth y las notificaciones de ideas desde la API de Unova.

## Configuración de Supabase

1. En el SQL Editor del proyecto, ejecuta las migraciones de
   `supabase/migrations/` en orden por nombre. Si las migraciones anteriores ya
   se aplicaron, ejecuta las nuevas que estén pendientes.
2. En **Authentication → Hooks → Before User Created**, activa
   `public.hook_restrict_unifianza_signups`. El hook rechaza el registro de
   cuentas fuera del dominio corporativo. La API también verifica el dominio y
   la sesión confirmada antes de procesar métricas o propuestas.
3. En **Authentication → Sign In / Providers → Email**, habilita el acceso por
   correo, el registro y la confirmación de correo. Conserva el OTP en seis
   dígitos.
4. En las plantillas **Magic link or OTP** y **Confirm signup**, incluye
   `{{ .Token }}` para enviar el código. Si el acceso debe ser exclusivamente
   por código, elimina de esas plantillas los enlaces de inicio de sesión.
5. En **Authentication → URL Configuration**, configura como `Site URL` el
   dominio de producción de Vercel y agrega ese dominio a `Redirect URLs`.
   Agrega `http://localhost:3000/**` solo si necesitas probar localmente.
6. En **Authentication → SMTP Settings**, configura SMTP2GO con su host
   `mail.smtp2go.com`, puerto `587` y las credenciales de un usuario SMTP.
   Configura como remitente la dirección corporativa verificada en SMTP2GO.
   No uses aquí la API key de SMTP2GO: Auth requiere credenciales SMTP.
7. Define límites de envío apropiados en Supabase Auth y SMTP2GO. Si habilitas
   CAPTCHA en Supabase, integra primero un proveedor y el envío de su token
   desde el cliente.

## Despliegue en Vercel

1. Importa el repositorio en Vercel y usa Node.js `22.x`. El comando de build es
   `npm run build`; no configures `outputDirectory`. `vercel.json` ya define
   URLs limpias y cabeceras de seguridad.
2. En **Project Settings → Environment Variables**, añade estas variables al
   entorno **Production**:

   | Variable                   | Uso                                            | Exposición         |
   | -------------------------- | ---------------------------------------------- | ------------------ |
   | `SUPABASE_URL`             | URL del proyecto Supabase                      | Servidor y cliente |
   | `SUPABASE_PUBLISHABLE_KEY` | Clave pública de Supabase                      | Cliente            |
   | `SUPABASE_SECRET_KEY`      | Guardar ideas y consultar conteos              | Solo servidor      |
   | `SMTP2GO_API_KEY`          | Enviar notificaciones de propuestas por la API | Solo servidor      |
   | `SMTP2GO_FROM`             | Remitente verificado de las notificaciones     | Solo servidor      |

   No incluyas `SUPABASE_SECRET_KEY` ni `SMTP2GO_API_KEY` en el bundle ni en
   variables con prefijo `NEXT_PUBLIC_`. Para Preview, usa credenciales de un
   proyecto de pruebas, no las de producción.

3. Despliega. Vercel ejecuta `npm run build` y genera `public/app.js`.
4. Las notificaciones de ideas se envían a los destinatarios configurados en
   `src/email.mjs`. Actualízalos ahí si cambia el grupo que debe recibirlas y
   vuelve a desplegar.

El dominio actual es `https://unf-banco-ideas.vercel.app`. Si cambia, actualiza
también `Site URL` y `Redirect URLs` en Supabase.

## Acceso y autorización

- La portada solicita un código OTP y comprueba que la cuenta tenga un correo
  confirmado terminado exactamente en `@unifianza.com.co`.
- La migración del hook aplica esa regla al crear cuentas. El servidor valida
  cada sesión contra Supabase Auth antes de permitir `GET /api/metrics` o
  `POST /api/ideas`.
- El centro de administración está en `/admin`. El acceso administrativo usa
  una lista de autorización en la aplicación y políticas RLS en PostgreSQL;
  mantener ambas reglas sincronizadas. RLS es la protección de los datos y no
  debe depender únicamente de ocultar controles en la interfaz.
- Las páginas y los archivos estáticos se descargan desde Vercel; la pantalla
  OTP no vuelve privados esos archivos. No pongas datos sensibles ni secretos
  en el frontend. Las operaciones de API y las consultas administrativas sí
  requieren autorización.
- El navegador solo recibe `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY`. La clave
  secreta de Supabase evita RLS en operaciones del servidor y nunca debe salir
  de ese entorno.

## Datos y notificaciones

- Las propuestas se guardan en la tabla `public.ideas`. La API valida el
  departamento y los tamaños de los campos, limita el cuerpo de la solicitud a
  20 KB y guarda la propuesta antes de enviar el correo.
- El formulario registra `author_dept` como el departamento de quien propone y
  `dept` como el departamento asignado. El checkbox de destino propio viene
  activado; si se desmarca, se debe seleccionar otro departamento. La migración
  `20261203192700_idea_departments.sql` completa el nuevo campo para ideas ya
  existentes.
- Antes del formulario se muestran los cuatro retos prioritarios actuales:
  ineficiencia en procesos, dispersión de datos, experiencia de usuarios y
  exploración de nuevos mercados.
- Si SMTP2GO rechaza una notificación, la propuesta permanece guardada y la
  interfaz indica que el correo falló.
- `SMTP2GO_API_KEY` se usa para los avisos de nuevas ideas enviados por la API;
  las credenciales SMTP se configuran aparte en Supabase Auth para los OTP.
- Los indicadores de la portada devuelven únicamente conteos agregados. El
  panel consulta las ideas respetando RLS y muestra hasta 500 registros; sus
  gráficos permiten filtrar hasta 366 días y agrupan fechas en la zona horaria
  de Colombia. El gráfico por departamento y el filtro de la lista usan el
  departamento asignado (`dept`).
- Si faltan las credenciales de servidor necesarias para guardar propuestas,
  la aplicación puede ofrecer el envío manual por correo. No consideres ese
  modo una configuración válida de producción: verifica que las variables
  estén definidas y que las propuestas se guarden en Supabase.

## Verificación antes de anunciar el sitio

1. Ejecuta `npm test` y `npm run build`.
2. Abre el dominio de producción y confirma que aparece la pantalla OTP.
3. Comprueba que un correo fuera del dominio corporativo no pueda solicitar
   acceso y que un correo corporativo reciba el código.
4. Después de verificar el código, confirma que carga la portada y los
   indicadores.
5. Sin sesión, `GET /api/metrics` y `POST /api/ideas` deben ser rechazados.
   Con una sesión corporativa confirmada, ambos deben funcionar.
6. Envía una propuesta de prueba y confirma que se guarda en Supabase y que
   SMTP2GO acepta la notificación.
7. Prueba `/admin` con una cuenta autorizada y verifica que una cuenta
   corporativa sin rol administrativo no pueda leer ni cambiar propuestas.
8. Revisa los logs de funciones en Vercel y las métricas de envío en SMTP2GO.
   Configura también un límite de frecuencia perimetral para `POST /api/ideas`.

## Desarrollo local

1. Copia las variables requeridas desde `.env.example` a tu entorno local.
   No compartas ni subas archivos `.env`.
2. Ejecuta `npm install`, `npm run build` y `npm start`. El servidor local usa
   `PORT` o, si no se define, el puerto `3000`.
3. Para Auth local, permite `http://localhost:3000/**` en `Redirect URLs` de
   Supabase. Evita usar credenciales de producción en pruebas.

## Documentación de proveedores

- [Supabase: acceso OTP por correo](https://supabase.com/docs/guides/auth/auth-email-passwordless)
- [Supabase: Auth Hooks](https://supabase.com/docs/guides/auth/auth-hooks)
- [Supabase: SMTP personalizado](https://supabase.com/docs/guides/auth/auth-smtp)
- [Supabase: planes y cuotas](https://supabase.com/pricing)
