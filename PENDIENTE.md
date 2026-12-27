# Pendiente

Este repositorio es público: aquí no se escriben claves ni contraseñas.

## Aviso por correo de cada demo

El código ya está publicado. Mientras falte esto, las solicitudes se guardan igual en
Supabase → *Table Editor* → `leads`, pero no llega ningún aviso.

- [ ] Crear una cuenta en [resend.com](https://resend.com) con el correo donde se quieran recibir
      los avisos. Sin un dominio propio, Resend solo envía a esa dirección.
- [ ] En Resend, *API Keys* → *Create API Key*, con permiso *Sending access*. La clave empieza por
      `re_` y solo se muestra una vez.
- [ ] En Vercel, *Settings* → *Environment Variables*, con *Production* marcado:
  - `RESEND_API_KEY`: la clave de Resend.
  - `LEADS_EMAIL`: el correo de la cuenta de Resend.
- [ ] En Vercel, *Deployments* → el último → *⋯* → *Redeploy*.
- [ ] Enviar una solicitud de prueba desde la landing, comprobar que llega el correo (mirar también
      en spam) y borrar esa fila de `leads`.

Si no llega, el motivo está en Vercel → *Logs*.

## Ajustes de la oficina

- [ ] Publicar la base y las funciones **antes** de repartir la app nueva: `npx supabase db push` y
      `npx supabase functions deploy`. Sin eso la app nueva no se pone al día.

## Separar del todo la landing

- [ ] Comprobar que en Vercel ya no está `SUPABASE_SERVICE_ROLE_KEY`; si está, borrarla y hacer
      *Redeploy*. La landing solo necesita `SUPABASE_URL` y `SUPABASE_ANON_KEY`.

## Firma de la app

- [ ] Guardar `logia.p12` y `claves-logia.txt` en un gestor de contraseñas. Sin ellos no se pueden
      actualizar los móviles que ya tengan la app.
- [ ] Desinstalar por última vez la app antigua, sin nada por enviar, e instalar la firmada. Las
      siguientes se instalan encima.

## Antes del primer cliente

- [ ] Probar en un móvil de verdad: albaranes arrugados y escritos a mano, y la voz con ruido de
      almacén.
- [ ] En ese móvil, comprobar que la tarjeta y los códigos de barras se leen solos, también con
      poca luz, plástico con brillos o el envase curvado.
- [ ] Ver la landing en el móvil y comprobar que carga la foto de las roturas.
- [ ] Dar de alta la primera cadena, con sus tiendas y personas (`scripts/alta-cliente.mjs`).
