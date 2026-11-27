// ============================================================
//  JALIMA EXPRESS - Configuración
//  Proyecto Firebase: jalima-express-31d2e
// ============================================================

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDLdmP_kaMNdM2YwCUzljEvzHEHRYXmtWc",
  authDomain: "jalima-express-31d2e.firebaseapp.com",
  projectId: "jalima-express-31d2e",
  storageBucket: "jalima-express-31d2e.firebasestorage.app",
  messagingSenderId: "285701383885",
  appId: "1:285701383885:web:66bb3aac6e0c8ac01e2b84"
};

// Notificaciones push -------------------------------------------------
// Clave pública VAPID (opcional). Si la dejas vacía se usa la clave por defecto de Firebase.
export const VAPID_KEY = "";

// Dirección de la función que envía los avisos (Netlify Functions).
export const PUSH_ENDPOINT = "/.netlify/functions/notify";
