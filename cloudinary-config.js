// ಕೋಶ — Cloudinary ಸಂರಚನೆ (ಫೋಟೋ ಅಪ್‌ಲೋಡ್‌ಗಳಿಗಾಗಿ)
// ============================================================
// Firebase Storage ಗೆ Blaze billing ಖಾತೆ ಬೇಕು (ಹೊಸ Firebase ನಿಯಮ) —
// ಅದಕ್ಕಾಗಿ ಫೋಟೋಗಳನ್ನು Cloudinary free tier ಗೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಲಾಗುತ್ತದೆ.
// Cloudinary ಖಾತೆ free, card ಬೇಡ.
//
// ಹಂತಗಳು (ವಿವರ README.md ನಲ್ಲಿ):
// 1. cloudinary.com ನಲ್ಲಿ free ಖಾತೆ ರಚಿಸಿ.
// 2. Dashboard ನಲ್ಲಿ ನಿಮ್ಮ Cloud name ನಕಲಿಸಿ.
// 3. Settings → Upload → Add upload preset → Signing mode: Unsigned
//    → Save. Preset ಹೆಸರು ನಕಲಿಸಿ.
// 4. ಕೆಳಗಿನ "PASTE_..." ಮೌಲ್ಯಗಳ ಜಾಗದಲ್ಲಿ ಅವುಗಳನ್ನು ಹಾಕಿ.
//
// Cloudinary config (free, no card needed):
// 1. Sign up free at cloudinary.com.
// 2. Copy your Cloud name from the Dashboard.
// 3. Settings → Upload → Add upload preset → Signing mode: Unsigned → Save.
// 4. Paste the values below, replacing the "PASTE_..." placeholders.
// ============================================================

export const cloudinaryConfig = {
  cloudName: "pkd2qbem",
  uploadPreset: "koshaapp",
};

// ಯಾವುದೇ ಮೌಲ್ಯ ಇನ್ನೂ "PASTE_..." ಆಗಿದ್ದರೆ ಫೋಟೋ setup ಬಾಕಿ ಇದೆ ಎಂದು ಗುರುತಿಸಿ.
// ಬರಹಗಳನ್ನು (text) ಫೋಟೋ ಇಲ್ಲದೆ ಪ್ರಕಟಿಸಬಹುದು; ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾತ್ರ ಆಗುವುದಿಲ್ಲ.
export const isCloudinaryConfigured = !Object.values(cloudinaryConfig).some(
  (v) => typeof v === "string" && v.startsWith("PASTE_")
);
