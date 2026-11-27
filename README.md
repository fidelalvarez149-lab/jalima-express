# JALIMA EXPRESS

App web instalable (PWA) de **pedidos y entregas en tiempo real**. Funciona en varios dispositivos a la vez con Firebase.

## Qué hace

| Rol | Funciones |
|---|---|
| **Negocio** | Crea pedidos (cliente, teléfono, dirección, referencia, link de Maps, productos, monto, envío, forma de pago), los asigna o los deja abiertos, ve el estado en vivo, cancela, repite pedidos, descarga CSV. |
| **Repartidor** | Recibe pedidos nuevos con sonido y vibración, acepta (solo uno puede tomarlo), marca "Salí a entregar" → "Entregado" o "No se pudo", llama, WhatsApp y mapa. Ve ganancias y efectivo a entregar al negocio. |

Estados: **Nuevo → Aceptado → En camino → Entregado** (o Cancelado / No entregado), con historial y hora.

## Archivos del proyecto

```
index.html               Página principal
css/styles.css           Diseño (claro y oscuro, pensado para celular)
js/app.js                Lógica de la app
js/config.js             <- AQUÍ pegas tu configuración de Firebase
manifest.webmanifest     Datos para instalar la app
sw.js                    Service worker (instalación y modo sin conexión)
icons/                   Iconos de la app (192, 512 y maskable)
firestore.rules          Reglas de seguridad de la base de datos
firestore.indexes.json   Índices (vacío: no se necesitan)
firebase.json            Configuración para Firebase Hosting / CLI
netlify.toml              Configuración de Netlify
netlify/functions/notify.js  Función que envía las notificaciones push
netlify/functions/deployed.js  Función que avisa cuando hay una versión nueva de la app
PUSH-NOTIFICACIONES.md   Guía para activar avisos con la app cerrada
```

## 1. Configurar Firebase (una sola vez, ~10 min)

1. https://console.firebase.google.com → **Agregar proyecto**.
2. **Configuración del proyecto → Tus apps → Web (`</>`)** → registra la app y copia `firebaseConfig`.
3. **Authentication → Comenzar → Correo electrónico/contraseña → Activar**.
4. **Firestore Database → Crear base de datos** (modo producción).
5. Firestore → pestaña **Reglas** → pega el contenido de `firestore.rules` → **Publicar**.
6. Abre `js/config.js`, reemplaza `null` por tu `firebaseConfig` y guarda.
   (Si lo dejas en `null`, la app te pedirá pegarlo en la primera pantalla de cada dispositivo.)

## 2. Publicar (necesario para instalar y usar en varios dispositivos)

La app debe estar en internet con **HTTPS**. Si abres `index.html` desde Descargas, **no se puede instalar** ni iniciar sesión.

Sube **toda la carpeta** (no solo `index.html`) a una de estas opciones gratis:

- **Firebase Hosting** (computadora): `npm i -g firebase-tools`, `firebase login`, `firebase init` (elige Hosting y Firestore, conserva los archivos existentes), `firebase deploy`.
- **Netlify Drop**: https://app.netlify.com/drop → arrastra la carpeta.
- **GitHub Pages** (se puede desde el celular): sube los archivos a un repositorio y activa *Settings → Pages*.

**Después de publicar:** agrega tu dominio en Firebase → *Authentication → Configuración → Dominios autorizados*, o el inicio de sesión dará error.

## 3. Instalar en el celular

- **Android (Chrome):** abre el link → menú ⋮ → **Instalar app**.
- **iPhone (Safari):** botón Compartir → **Agregar a pantalla de inicio** (debe ser Safari).

## 4. Probar antes de usar con clientes

1. En un teléfono crea una cuenta **Negocio**; en otro, una cuenta **Repartidor**.
2. Crea un pedido desde el negocio: al repartidor le debe sonar y aparecer en "Nuevos".
3. Acéptalo, márcalo "Salí a entregar" y "Entregado": el negocio debe ver cada cambio al instante.

## Recomendaciones profesionales

**Seguridad**
- Mantén Firestore en modo producción con estas reglas; nunca uses `allow read, write: if true`.
- Activa **App Check** y restringe la API key a tu dominio (Google Cloud → Credenciales).
- Aprueba tú a cada negocio nuevo (mejora futura: campo `approved` en `users`).

**Operación**
- Pide siempre el **link de ubicación de Google Maps** además de la referencia: las direcciones por referencia fallan mucho.
- Define tarifas de envío fijas por zona.
- Haz **cierre de caja diario** con la pestaña Historial: muestra el efectivo que cada repartidor debe entregar.

**Avisos con la app cerrada**
- Incluidos: ver `PUSH-NOTIFICACIONES.md` (Netlify Functions, sin tarjeta). Si el negocio crece, migrar a Firebase Cloud Functions (plan Blaze) para mayor confiabilidad.

**Siguientes versiones**
- Panel de administrador y comisiones.
- Marcar "efectivo rendido" por repartidor.
- Foto de comprobante de entrega (Firebase Storage).
- Ubicación del repartidor en mapa.
- Respaldo semanal con el CSV del Historial.

**Costos:** el plan gratuito de Firebase (Spark) alcanza para cientos de pedidos diarios.
