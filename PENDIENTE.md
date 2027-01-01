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

## Separar del todo la landing

- [ ] Comprobar que en Vercel ya no está `SUPABASE_SERVICE_ROLE_KEY`; si está, borrarla y hacer
      *Redeploy*. La landing solo necesita `SUPABASE_URL` y `SUPABASE_ANON_KEY`.

## Firma de la app

- [ ] Guardar `logia.p12` y `claves-logia.txt` en un gestor de contraseñas. Sin ellos no se pueden
      actualizar los móviles que ya tengan la app.
- [ ] Desinstalar por última vez la app antigua, sin nada por enviar, e instalar la firmada. Las
      siguientes se instalan encima.

## Publicar «el día a día»

En este orden, porque la app nueva lee columnas que la base de antes no tiene:

- [x] `npx supabase db push --remote`
- [x] `npx supabase functions deploy --remote`
- [ ] Repartir el APK nuevo.
- [ ] En un móvil, encender *Notificaciones* → *Avisarme con la app cerrada* y comprobar que al día
      siguiente llega. Algunas marcas (Xiaomi, Huawei…) paran las apps cerradas: si no llega, quitarle
      a la app la restricción de batería.

## Publicar la respuesta del proveedor

En este orden. Los móviles con la app de antes siguen funcionando.

- [x] `npx supabase db push --remote`
- [x] `npx supabase functions deploy --remote`
- [x] Pasar estos cambios a `main`, para que Vercel publique la página. No hay que añadir variables.
- [ ] Repartir el APK nuevo, siempre después de lo anterior: sus correos ya llevan el enlace.
- [ ] Enviar una reclamación a un correo propio, abrir el enlace en un móvil, responder y comprobar que
      aparece en *Revisar* → *Reclamaciones*.
- [ ] Si se pone un dominio propio, crear la variable `VITE_WEB_URL` en GitHub Actions con esa dirección
      y repartir otro APK. La dirección de antes tiene que seguir abriéndose 30 días.

## Publicar «Histórico y datos»

En este orden: la app nueva pregunta por funciones que la base de antes no tiene. Los móviles con la
app de antes siguen funcionando.

- [x] `npx supabase db push --remote`
- [ ] Repartir el APK nuevo.
- [ ] Entrar como oficina y abrir una entrega de hace más de 35 días, con su foto.

## Publicar los controles y las descargas

Los móviles con la app de antes siguen funcionando.

- [x] `npx supabase db push --remote`
- [x] `npx supabase functions deploy leer alba --remote`
- [x] Pasar estos cambios a `main`. Publica a la vez la landing, que ya dice que Alba recoge temperaturas
      y limpieza, y el APK.
- [ ] Repartir el APK nuevo.
- [ ] En un móvil, descargar los tres paquetes y comprobar que se abre la lista para compartir y que el
      archivo llega entero a WhatsApp, al correo y a Drive. El de la gestoría, también con fotos.
- [ ] En ese móvil, leer con una foto varios termómetros de verdad: pantallas con reflejos, bajo cero, de
      aguja y los que enseñan a la vez la temperatura puesta. Si se come el signo, avisar antes de usarlo.
- [ ] Anotar una temperatura bajo cero con el teclado y otra sin cobertura.
- [ ] Decirle a Alba «el arcón marca 19 bajo cero» y comprobar que abre ese control con la cifra puesta.
- [ ] Recibir un albarán de carne, pescado o lácteos sin lotes y ver si acierta con cuáles lo necesitan.
- [ ] Abrir los Excel en Excel de verdad: aquí solo se han comprobado con otros programas.
- [ ] Que quien lleve el APPCC de un cliente revise la lista de controles preparados y el PDF de la
      inspección antes de que la tienda deje el papel.

Sin hacer todavía: registros propios de carnicería, pescadería u horno, formación del personal y
sensores automáticos. El almacén de ultracongelados necesita un registrador (Reglamento 37/2005):
apuntarlo a mano no lo sustituye.

## Avisos al momento con la app cerrada

Ahora avisa el propio móvil, con lo que sabía la última vez que se abrió la app. Para que avise de lo
que hacen otros (una nota del turno anterior, una rotura por aprobar) hace falta Firebase:

- [ ] Crear un proyecto en [Firebase](https://console.firebase.google.com) con la app
      `com.ailelog.recepcion` y descargar `google-services.json`.
- [ ] Crear una cuenta de servicio para enviar y guardarla en los secretos de Supabase, nunca aquí.

## Antes del primer cliente

- [ ] Probar en un móvil de verdad: albaranes arrugados y escritos a mano, y la voz con ruido de
      almacén.
- [ ] En ese móvil, comprobar que la tarjeta y los códigos de barras se leen solos, también con
      poca luz, plástico con brillos o el envase curvado.
- [ ] Probar un albarán de varias páginas, con su cuadro de IVA, y etiquetas con la fecha impresa en
      puntos, que son las que peor se leen.
- [ ] Ver la landing en el móvil y comprobar que carga la foto de las roturas.
- [ ] Dar de alta la primera cadena, con sus tiendas y personas (`scripts/alta-cliente.mjs`).
