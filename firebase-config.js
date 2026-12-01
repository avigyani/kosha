// ಕೋಶ — Firebase ಸಂರಚನೆ (Firebase configuration)
// ============================================================
// ಇಲ್ಲಿ ನಿಮ್ಮ Firebase ಪ್ರಾಜೆಕ್ಟ್‌ನ web app ಸಂರಚನೆಯನ್ನು ಅಂಟಿಸಿ.
// Firebase Console → ನಿಮ್ಮ ಪ್ರಾಜೆಕ್ಟ್ → Project settings →
// "Your apps" → Web app (</>) → SDK setup and configuration ನಲ್ಲಿ
// ಸಿಗುವ ಮೌಲ್ಯಗಳನ್ನು ಕೆಳಗಿನ "PASTE_..." ಜಾಗದಲ್ಲಿ ಹಾಕಿ.
//
// Paste your Firebase web app config below, replacing every
// "PASTE_..." value. Keep this file as-is until then — the app
// will show a friendly setup screen instead of crashing.
// ============================================================

export const firebaseConfig = {
  apiKey: "AIzaSyC5w-vQ6JM8AajcaXa1XDiNeD5JJEPufio",
  authDomain: "kosha-a096f.firebaseapp.com",
  projectId: "kosha-a096f",
  messagingSenderId: "578734307733",
  appId: "1:578734307733:web:a4ea6cf824c530ee131e9c"
};
// ಗಮನ: Firebase Storage ಬಳಸುವುದಿಲ್ಲ (Blaze billing ಬೇಕು) — ಆದ್ದರಿಂದ
// storageBucket ಇಲ್ಲಿ ಬೇಕಿಲ್ಲ; ಫೋಟೋಗಳು Cloudinary ಗೆ ಹೋಗುತ್ತವೆ.

// ಯಾವುದೇ ಮೌಲ್ಯ ಇನ್ನೂ "PASTE_..." ಆಗಿದ್ದರೆ setup ಬಾಕಿ ಇದೆ ಎಂದು ಗುರುತಿಸಿ.
export const isFirebaseConfigured = !Object.values(firebaseConfig).some(
  (v) => typeof v === "string" && v.startsWith("PASTE_")
);
