# Notificaciones con la app cerrada (Opción B: Netlify Functions)

## Cómo funciona

1. El negocio crea un pedido → la app llama a la función `notify` de Netlify.
2. La función comprueba la sesión, mira el pedido y envía el aviso por Firebase a los celulares de los repartidores.
3. El celular muestra la notificación aunque la app esté cerrada. Al tocarla, abre la app.

Avisos que se envían:
- Pedido nuevo → a todos los repartidores (o solo al asignado).
- Repartidor acepta / sale a entregar / entrega / no pudo entregar → al negocio.
- Negocio cancela → al repartidor.

Si la app está abierta y visible, no se duplica: avisa por dentro, como antes.

## Pasos (una sola vez)

### 1. Crear la clave de servicio en Firebase
1. Firebase → engranaje ⚙ → **Configuración del proyecto** → pestaña **Cuentas de servicio**.
2. Toca **Generar nueva clave privada** → **Generar clave**. Se descarga un archivo `.json`.
   (Si en el celular no ves el botón, abre Chrome → menú ⋮ → **Sitio de escritorio**.)

> Esa clave da acceso total a tu proyecto. No la compartas con nadie, no la subas a GitHub ni la pegues en ningún chat. Bórrala del celular cuando termines.

### 2. Guardarla en Netlify
1. Netlify → tu proyecto **cool-griffin-8152fc** → **Project configuration** → **Environment variables** → **Add a variable**.
2. Nombre (Key): `FIREBASE_SERVICE_ACCOUNT`
3. Valor: **todo el contenido** del archivo `.json` (ábrelo con un editor de texto, selecciona todo y copia; empieza con `{` y termina con `}`).
4. Guárdala.

### 3. Subir esta versión nueva
1. En el mismo proyecto de Netlify entra a la pestaña **Versiones (Deploys)** y sube de nuevo el zip `JALIMA-EXPRESS-push.zip` (busca la opción de arrastrar o subir archivos).
2. Sube al **mismo proyecto**. Si usas otra vez Netlify Drop se crea otro sitio con otro dominio y tendrías que autorizarlo de nuevo en Firebase.
3. Cuando termine, ve a **Functions** en Netlify: debe aparecer `notify`. Si no aparece, avísame.

### 4. Activar en cada celular
1. Abre la app → toca el icono de perfil (arriba a la derecha) → **Activar notificaciones (con la app cerrada)** → **Permitir**.
2. Hazlo en el celular de cada repartidor y también en el del negocio (para recibir "aceptado / entregado").

## Prueba
1. En el celular del repartidor, cierra la app por completo (sácala de las apps recientes).
2. Desde el negocio, crea un pedido.
3. Al repartidor le debe llegar la notificación con sonido y vibración.

## Si no llega
- **Android:** Ajustes del celular → Batería → Chrome (o la app JALIMA) → **Sin restricciones**. Algunas marcas cierran las apps en segundo plano y bloquean los avisos.
- Verifica que las notificaciones de Chrome estén permitidas para el sitio.
- **iPhone:** funciona solo si la app está instalada en la pantalla de inicio (Safari → Compartir → Agregar a pantalla de inicio) y el iPhone tiene iOS 16.4 o más reciente.
- Netlify → **Functions → notify → Logs** muestra los errores de la función.
- Mensaje "Falta la variable FIREBASE_SERVICE_ACCOUNT": la agregaste pero falta volver a subir el zip (paso 3).
- Si cambias de teléfono o reinstalas, vuelve a tocar "Activar notificaciones".

## Límites de esta opción
- Si el teléfono del negocio pierde internet justo al crear el pedido, el pedido se guarda y se sincroniza después, pero el aviso a los repartidores no sale. Con Firebase Cloud Functions (plan Blaze) sale siempre; es la mejora si el negocio crece.
- El plan gratuito de Netlify incluye 125.000 llamadas a funciones al mes, mucho más de lo que usa esta app.

---

# Aviso cuando hay una actualización de la app

Cuando subes una versión nueva:
- **Con la app cerrada o en segundo plano:** llega una notificación "JALIMA EXPRESS: hay una actualización". Al tocarla, la app se abre ya actualizada.
- **Con la app abierta:** aparece abajo un aviso "Hay una actualización de la app" con el botón **Actualizar**. La app nunca se recarga sola, así nadie pierde lo que está escribiendo.

La notificación la envía Netlify cada vez que publicas. Se configura una sola vez:

### 1. Inventa una clave secreta
Una palabra larga y rara, por ejemplo `jalima-Xk29-pedidos-77` (mínimo 8 caracteres). Es solo para que nadie más pueda activar el aviso.

### 2. Guárdala en Netlify
Project configuration → **Environment variables** → **Add a variable**
- Nombre: `DEPLOY_HOOK_KEY`
- Valor: tu clave secreta

(La variable `FIREBASE_SERVICE_ACCOUNT` ya debe estar de los pasos anteriores.)

### 3. Subir esta versión
Sube el zip nuevo al mismo proyecto, como la vez pasada. Verifica en **Functions** que aparezcan `notify` y `deployed`.

### 4. Crear el aviso de publicación en Netlify
Project configuration → **Notifications** → **Deploy notifications** → **Add notification** → **Outgoing webhook**
- Evento: **Deploy succeeded**
- URL: `https://cool-griffin-8152fc.netlify.app/.netlify/functions/deployed?key=TU_CLAVE`
  (cambia `TU_CLAVE` por la clave del paso 1)
- Guarda.

### 5. Probar
Sube otra vez el zip (o una mejora cualquiera). En un minuto debe llegar la notificación de actualización a los celulares con las notificaciones activadas.

Nota: el aviso empieza a funcionar desde la **segunda** publicación después de configurarlo, porque la primera es la que lo instala.

Si no llega:
- Netlify → Notifications: revisa que el webhook esté guardado en "Deploy succeeded".
- Netlify → Functions → `deployed` → Logs: muestra si dio "Clave incorrecta" (la clave de la URL no coincide con `DEPLOY_HOOK_KEY`) o algún otro error.
- Cada celular tiene que haber activado las notificaciones desde el menú de la app.
