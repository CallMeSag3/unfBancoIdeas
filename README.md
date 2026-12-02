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
2. Ejecuta la migración
   `supabase/migrations/20261202000000_ideas.sql` en el SQL Editor de Supabase.
3. Desactiva el registro público de usuarios en Supabase Auth e invita únicamente
   a `anton.patrignani@unifianza.com.co` y `olga.angarita@unifianza.com.co`.
4. En Vercel → Project Settings → Environment Variables, define
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
   `RESEND_API_KEY` y `UNOVA_FROM`. Mantén `SUPABASE_SERVICE_ROLE_KEY` y
   `RESEND_API_KEY` como secretos privados del servidor; no los incluyas en el
   bundle ni uses prefijos `NEXT_PUBLIC_`.
5. Verifica en Resend el dominio que usará el remitente y configura sus registros
   SPF/DKIM. Si Vercel administra el DNS de ese dominio, añade allí los registros
   que indique Resend. Configura `UNOVA_FROM` con una dirección de ese dominio
   verificado, por ejemplo `Unova <ideas@tu-dominio.com>`.
6. Para el dominio de la web, añádelo aparte en Vercel → Project Settings →
   Domains y aplica los registros DNS indicados por Vercel. No se asignó uno
   porque todavía no se ha proporcionado el dominio.

Vercel ejecuta `npm run build`, que genera `public/app.js`. Para ejecutar
localmente, configura las variables de `.env.example` en el entorno y usa
`npm start`.

## Envío de notificaciones

Al recibir una propuesta, la API primero la guarda en Supabase y luego envía con
Resend una notificación a `anton.patrignani@unifianza.com.co` y
`olga.angarita@unifianza.com.co`. El mensaje incluye una versión HTML con marca
Unova y su alternativa de texto plano.

Si Resend no está configurado o rechaza el mensaje, la idea permanece guardada y
el panel la conserva; la respuesta y la interfaz muestran el estado de la
notificación para que el envío fallido no se confunda con una idea perdida.
`RESEND_API_KEY` y `UNOVA_FROM` son necesarios para el envío automático.

## Acceso y datos

- El navegador solo recibe `SUPABASE_URL` y `SUPABASE_ANON_KEY`.
- El servidor usa la clave de servicio solo para insertar ideas. RLS limita la
  lectura y actualización a los dos correos autorizados; no hay lectura pública
  ni permiso administrativo para eliminar ideas.
- El servidor limita el cuerpo de solicitudes de ideas a 20 KB y valida
  departamento y longitudes antes de guardarlas.
- Antes de producción, configura un límite de frecuencia para `POST /api/ideas`
  en Vercel Firewall u otro control perimetral.
- El panel muestra los totales exactos por estado y las 500 ideas más recientes.
- Sin configuración de Supabase, el formulario conserva la alternativa de correo
  manual mediante la aplicación de correo del usuario.

Variables requeridas para guardar ideas: `SUPABASE_URL`, `SUPABASE_ANON_KEY` y
`SUPABASE_SERVICE_ROLE_KEY`. Para notificaciones automáticas también se requieren
`RESEND_API_KEY` y `UNOVA_FROM`. `PORT` y `UNOVA_METRICS` son opcionales en local.
