# Unova · Banco de ideas

Aplicación Express desplegada como función de Vercel con Node.js 22.
`app.mjs` exporta la aplicación que Vercel detecta y el frontend estático vive
en `public/`. Las ideas se guardan en Supabase y el panel administrativo está
disponible en `/admin`.

## Despliegue en Vercel

1. Importa el repositorio en Vercel. `vercel.json` configura `npm run build`,
   URLs limpias y cabeceras de seguridad. No configures un `outputDirectory`:
   Vercel detecta `app.mjs`, sirve `public/` por CDN (incluido `/admin` desde
   `public/admin.html`) y Express resuelve `/api/config` y `/api/ideas`.
2. Ejecuta, en orden, las migraciones de `supabase/migrations/` en el SQL Editor
   de Supabase. La migración de métricas concede al rol del servidor permiso de
   lectura únicamente sobre `id` y `status`, necesarios para contar y agrupar
   las ideas sin exponerlas.
3. En Supabase → Authentication → URL Configuration, configura `Site URL` como
   `https://unf-banco-ideas.vercel.app` y agrega
   `https://unf-banco-ideas.vercel.app/admin` a `Redirect URLs`. Conserva
   `http://localhost:3000/**` únicamente si necesitas autenticación en local.
   Después, desactiva el registro público e invita únicamente a
   `anton.patrignani@unifianza.com.co` y `olga.angarita@unifianza.com.co`.
4. En Vercel → Project Settings → Environment Variables, define
   `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`,
   `SMTP2GO_API_KEY` y `SMTP2GO_FROM`. Mantén `SUPABASE_SECRET_KEY` y
   `SMTP2GO_API_KEY` como secretos privados del servidor; no los incluyas en el
   bundle ni uses prefijos `NEXT_PUBLIC_`. Configura `SMTP2GO_FROM` como
   `anton.patrignani@unifianza.com.co`, el remitente verificado en SMTP2GO.
5. Crea una API Key en SMTP2GO → Settings → API Keys y añádela a Vercel como
   `SMTP2GO_API_KEY`. No se requiere acceso a DNS para este remitente individual
   ya verificado; conserva en SMTP2GO la verificación activa de la dirección.
6. El sitio de producción está en
   `https://unf-banco-ideas.vercel.app`. Si cambias el dominio en Vercel,
   actualiza también `Site URL` y `Redirect URLs` en Supabase Auth.

Vercel ejecuta `npm run build`, que genera `public/app.js`. Para ejecutar
localmente, configura las variables de `.env.example` en el entorno y usa
`npm start`.

## Envío de notificaciones

Al recibir una propuesta, la API primero la guarda en Supabase y luego envía con
SMTP2GO una notificación desde `anton.patrignani@unifianza.com.co` a los dos
destinatarios autorizados: Anton y `olga.angarita@unifianza.com.co`. El mensaje
incluye una versión HTML con marca Unova y su alternativa de texto plano.

Si SMTP2GO no está configurado o rechaza el mensaje, la idea permanece guardada y
el panel la conserva; la respuesta y la interfaz muestran el estado de la
notificación para que el envío fallido no se confunda con una idea perdida.
`SMTP2GO_API_KEY` y `SMTP2GO_FROM` son necesarios para el envío automático.

## Acceso y datos

- El navegador solo recibe `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY`.
- El servidor usa la clave de servicio para insertar ideas y consultar solo las
  columnas `id` y `status` para los conteos agregados de la página principal; no
  devuelve ideas ni la clave secreta al navegador. RLS limita la lectura y
  actualización directa a los dos correos autorizados; no hay lectura pública
  ni permiso administrativo para eliminar ideas.
- El servidor limita el cuerpo de solicitudes de ideas a 20 KB y valida
  departamento y longitudes antes de guardarlas.
- Antes de producción, configura un límite de frecuencia para `POST /api/ideas`
  en Vercel Firewall u otro control perimetral.
- El panel muestra los totales exactos por estado y las 500 ideas más recientes.
- El panel incluye propuestas por día y por departamento, con un rango de fechas
  de hasta 366 días; las fechas se agrupan según la zona horaria de Colombia.
  Los gráficos consultan solo `created_at` y `dept` con la sesión autenticada,
  respetando RLS y paginando los resultados.
- Sin configuración de Supabase, el formulario conserva la alternativa de correo
  manual mediante la aplicación de correo del usuario.

Variables requeridas para guardar ideas: `SUPABASE_URL`,
`SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SECRET_KEY`. La clave publishable es
segura para el navegador; `SUPABASE_SECRET_KEY` es exclusiva del servidor y
omite RLS. Para notificaciones automáticas también se requieren
`SMTP2GO_API_KEY` y `SMTP2GO_FROM`. `PORT` es opcional en local.
