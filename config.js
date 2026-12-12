// ===== Fill this in once (see SETUP.md, step 2) =====

// Paste the config object from Firebase console → Project settings → Your apps → Web app
export const firebaseConfig = {
  apiKey: "AIzaSyAtQny1gQg48_UF_QUBDg4921hLmiI_dkc",
  authDomain: "iothinc-tv.firebaseapp.com",
  projectId: "iothinc-tv",
  storageBucket: "iothinc-tv.firebasestorage.app",
  messagingSenderId: "224763143948",
  appId: "1:224763143948:web:e08d63d01116783db60b29"
};

// Only Google accounts on this email domain can get in
export const ALLOWED_DOMAIN = "vitstudent.ac.in";

// These accounts see the Host controls (must match the list in firestore.rules)
export const HOSTS = [
  "bharathwaaj.s2025@vitstudent.ac.in",
  "bharathwaajsubramanian@gmail.com",
  "dhushyanthar5@gmail.com"
];

export const SITE_NAME = "IoThinc TV";
