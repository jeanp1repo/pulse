# Pulse (YouTube)

Panel en vivo de tu canal de YouTube con estilo de pantalla táctica. Muestra suscriptores, me gusta, comentarios y vistas, y avisa al instante de cada me gusta, comentario, suscriptor, meta de vistas, récord y subida de nivel.

Es una app web instalable (PWA). Todo ocurre en el navegador: el dispositivo consulta directamente la API de YouTube. No hace falta servidor.

## Usar

- **En línea:** abre la dirección de GitHub Pages del repo. En el celular, usa *Añadir a pantalla de inicio* (Android: menú ⋮ → *Instalar app*; iPhone: Compartir → *Agregar a inicio*).
- **En local:** ejecuta `node server.js` (o haz doble clic en `iniciar.bat`) y abre http://localhost:4321.

Sin clave arranca en **modo demo** con datos simulados.

## Conectar tu canal

1. Entra a Google Cloud Console → https://console.cloud.google.com/apis/library/youtube.googleapis.com, crea o elige un proyecto y pulsa **Habilitar** en *YouTube Data API v3*. Google Cloud exige tener activada la verificación en 2 pasos.
2. Ve a **Credenciales** → *Crear credenciales* → **Clave de API**.
3. Recomendado: en la clave, en *Restricciones de API* deja solo *YouTube Data API v3*; en *Restricciones de aplicación* elige *Sitios web* y agrega la dirección de la app.
4. En Pulse pulsa **Conectar YouTube**, pega la clave y escribe tu canal (`@tucanal`, la URL o el ID `UC…`).

La clave queda en el `localStorage` de cada dispositivo y solo se envía a `googleapis.com`. Hay que conectarla una vez en cada dispositivo.

## Qué avisa y cómo

| Aviso | Cómo se detecta |
|---|---|
| Me gusta | Sube el contador de un video. YouTube no dice quién dio me gusta, solo cuántos. |
| Comentario | Sube el contador, y entonces se lee el comentario nuevo con su autor y su texto. |
| Suscriptores | Cambia el total del canal. YouTube redondea este número en público (por ejemplo 12.800), así que avisa cuando cambia el redondeo, no por cada persona. |
| Meta de vistas | Las vistas de un video cruzan 100, 1.000, 10.000, 100.000… |
| Récord | Otro video supera a tu video más visto. |
| Subida de nivel | Cualquier logro llega a su siguiente meta. |

## "Tiempo real", cuota y límites

- **Frecuencia:** la API de YouTube no transmite en vivo, así que la app consulta cada 45 s mientras está abierta.
- **Cuota:** el plan gratuito da 10.000 unidades al día. Cada consulta gasta unas 2, más 1 por cada video con comentarios nuevos: unas 3.800 al día por dispositivo abierto todo el día. Si tienes la app abierta en dos dispositivos a la vez, se gasta el doble.
- **Segundo plano:** el celular congela las apps en segundo plano, así que los avisos llegan con la app abierta o recién minimizada. Al volver a abrirla, consulta enseguida y te muestra lo que pasó.
- **Retraso:** las vistas que muestra la API pueden ir unos minutos detrás de YouTube Studio.

## Archivos

- `docs/`: la app que publica GitHub Pages.
  - `engine.js`: consulta la API, detecta cambios y emite eventos.
  - `app.js`: interfaz (GSAP para el motion, Lenis para el desplazamiento suave).
  - `sw.js`: service worker para la instalación y las notificaciones. Sube `VERSION` al publicar.
- `server.js`: servidor estático para usarla en local o desde la misma Wi-Fi.
