// ಕೋಶ (Kosha) — v1 | Vanilla JS + Firebase v10 (CDN)
// ============================================================
// ವೈಶಿಷ್ಟ್ಯಗಳು: Auth (Google + Email), Feed, Posts, Comments,
// Likes, Share, Profiles + Settings, Friends, 24h Stories.
// Firebase config ಇಲ್ಲದಿದ್ದರೆ setup ಪರದೆ ತೋರಿಸುತ್ತದೆ, crash ಆಗುವುದಿಲ್ಲ.
import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";
import { cloudinaryConfig, isCloudinaryConfigured } from "./cloudinary-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail,
  setPersistence, browserLocalPersistence, updatePassword,
  EmailAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, deleteUser,
  multiFactor, TotpMultiFactorGenerator, getMultiFactorResolver,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, setDoc, updateDoc, deleteDoc,
  addDoc, query, where, orderBy, startAt, endAt, limit, getDocs, serverTimestamp,
  increment, writeBatch, Timestamp, onSnapshot, collectionGroup,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ---------------- Firebase init (config ಇದ್ದರೆ ಮಾತ್ರ) ----------------
let app = null, auth = null, db = null;
if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  setPersistence(auth, browserLocalPersistence).catch(() => {});
}

// ---------------- ಸ್ಥಿತಿ (state) ----------------
const state = {
  user: null,        // Firebase Auth user
  profile: null,     // users/{uid} ದಾಖಲೆ
  friends: new Set(),// ಸ್ನೇಹಿತರ uid ಗಳು
  following: new Set(),// ನಾನು ಅನುಸರಿಸುತ್ತಿರುವ uid ಗಳು
  feedPosts: [],
  feedCategory: "all",
  feedSearch: "",
  feedSort: "foryou", // "foryou" (algorithm) | "latest"
  searchQuery: "", // ಹುಡುಕು ಪುಟ / ಟ್ಯಾಗ್ click ನಿಂದ ಬಂದ query
  lang: "kn", // ಭಾಷೆ: "kn" (ಕನ್ನಡ, default) | "en" (English)
  stories: [],
  likedPostIds: new Set(),
  postReactions: new Map(), // postId → "like" | "love" | "sad" (ನನ್ನ reaction)
  hiddenPosts: new Set(JSON.parse(localStorage.getItem("kosha-hidden-posts") || "[]")),
  suggestedFriends: [], // feed ನಲ್ಲಿ ತೋರಿಸುವ ಸೂಚಿಸಲಾದ ಸ್ನೇಹಿತರು
  sentRequests: new Set(), // ಈ session ನಲ್ಲಿ ವಿನಂತಿ ಕಳುಹಿಸಿದ uid ಗಳು
};

// Google redirect login ನಿಂದ ವಾಪಸ್ ಬಂದಾಗಿನ error (ಇದ್ದರೆ) — login ಪರದೆ ತೋರಿಸುತ್ತದೆ.
let redirectAuthError = null;

// 2-step (MFA) ಲಾಗಿನ್ ಬಾಕಿ ಇದ್ದಾಗ resolver ಇಲ್ಲಿ ಇರುತ್ತದೆ.
let pendingMfaResolver = null;

// Bell badge ಗಾಗಿ ಅಧಿಸೂಚನೆ listener (unsubscribe ಕಾರ್ಯ).
let notifUnsub = null;

// ಇನ್‌ಬಾಕ್ಸ್ badge ಗಾಗಿ ಚಾಟ್ listener + ಚಾಟ್ ಪುಟದ ಮೆಸೇಜ್ listener.
let inboxUnsub = null;
let chatUnsub = null;

// Auth error code → ಕನ್ನಡ ಸಂದೇಶ.
function authErrorText(e) {
  const map = {
    "auth/invalid-credential": t("ಇಮೇಲ್ ಅಥವಾ ಪಾಸ್\u200cವರ್ಡ್ ತಪ್ಪಾಗಿದೆ."),
    "auth/email-already-in-use": t("ಈ ಇಮೇಲ್\u200cನಲ್ಲಿ ಈಗಾಗಲೇ ಖಾತೆ ಇದೆ. ಲಾಗಿನ್ ಮಾಡಿ."),
    "auth/weak-password": t("ಪಾಸ್\u200cವರ್ಡ್ ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳಿರಬೇಕು."),
    "auth/invalid-email": t("ಸರಿಯಾದ ಇಮೇಲ್ ವಿಳಾಸ ಹಾಕಿ."),
    "auth/user-not-found": t("ಈ ಇಮೇಲ್\u200cನಲ್ಲಿ ಖಾತೆ ಇಲ್ಲ."),
    "auth/popup-closed-by-user": t("Google ಲಾಗಿನ್ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ."),
    "auth/popup-blocked": t("Popup block ಆಗಿದೆ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."),
    "auth/unauthorized-domain": t("ಈ domain ಗೆ Google login ಅನುಮತಿ ಇಲ್ಲ — Firebase Authorized domains ನಲ್ಲಿ ಈ site ನ domain add ಮಾಡಿ."),
    "auth/network-request-failed": t("ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕ ಪರಿಶೀಲಿಸಿ."),
    "auth/multi-factor-auth-required": t("2-step ಕೋಡ್ ಬೇಕು — authenticator app ನಲ್ಲಿ ಬರುವ ಕೋಡ್ ಹಾಕಿ."),
    "auth/invalid-verification-code": t("ತಪ್ಪಾದ ಕೋಡ್ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."),
    "auth/requires-recent-login": t("ಮತ್ತೆ ಲಾಗಿನ್ ಮಾಡಿ ಪ್ರಯತ್ನಿಸಿ."),
  };
  return map[e.code] || t("ಲಾಗಿನ್ ಆಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.");
}

// ---------------- ಸಹಾಯಕಗಳು ----------------
const $ = (sel, root = document) => root.querySelector(sel);
const view = $("#view");

// Logo — index.html ನ favicon data URI ಒಂದೇ ಮೂಲ (single source).
const KOSHA_LOGO = document.querySelector('link[rel="icon"]')?.href || "";
// Topbar brand ಗೆ logo image ಸೇರಿಸಿ.
const brandEl = document.querySelector(".brand");
if (brandEl && KOSHA_LOGO) {
  const img = document.createElement("img");
  img.src = KOSHA_LOGO; img.alt = ""; img.className = "brand-logo";
  brandEl.prepend(img);
}
const CATEGORIES = { kavana: "ಕವನ", kathe: "ಕಥೆ", lekhana: "ಲೇಖನ", photo: "ಫೋಟೋ" };

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

let toastTimer = null;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}

function timeAgo(ts) {
  if (!ts) return "";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  const diff = Date.now() - d.getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return t("ಈಗಷ್ಟೇ");
  if (min < 60) return `${min} ${t("ನಿಮಿಷಗಳ ಹಿಂದೆ")}`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} ${t("ಗಂಟೆಗಳ ಹಿಂದೆ")}`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days} ${t("ದಿನಗಳ ಹಿಂದೆ")}`;
  return d.toLocaleDateString(state.lang === "en" ? "en-IN" : "kn-IN", { day: "numeric", month: "long", year: "numeric" });
}

function avatarHtml(user, size = 42) {
  const name = esc(user?.displayName || user?.authorName || t("ಕ"));
  const initial = name.replace(/&[^;]+;/g, "")[0] || t("ಕ");
  const photo = user?.photoURL || user?.authorPhoto;
  if (photo) return `<img class="avatar" style="width:${size}px;height:${size}px" src="${esc(photo)}" alt="">`;
  return `<span class="avatar-initial" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px">${esc(initial)}</span>`;
}

// ---------- Verified badge (FB ತರಹ) ----------
// Official profile: @kosha_offical — yellow badge. Verified profiles: blue badge.
// ಬಳಕೆದಾರ ಹೆಸರು ಬದಲಾಯಿಸಿದರೆ badge ಹೋಗುತ್ತದೆ — ಹೊಸ ಹೆಸರನ್ನು ಇಲ್ಲಿ ಸೇರಿಸಬೇಕು.
const OFFICIAL_USERNAMES = ["kosha_offical", "kosha_official"];
const KOSHA_CONTACT_EMAIL = "Koshaofficial2026@gmail.com";

// ಭಾಷೆ (i18n) — ಕನ್ನಡ (kn, default) / English (en).
// t() — ಬಳಕೆದಾರರಿಗೆ ಕಾಣುವ ಪ್ರತಿಯೊಂದು Kannada ಸ್ಟ್ರಿಂಗ್ ಅನ್ನು ಇದರಿಂದ ಸುತ್ತಬೇಕು;
// English ಅನುವಾದ I18N_EN ನಲ್ಲಿ ಇರುತ್ತದೆ. ಅನುವಾದ ಇಲ್ಲದಿದ್ದರೆ Kannada ತೋರಿಸುತ್ತದೆ.
const I18N_EN = {
  "ಒಂದು ಅಧ್ಯಾಯ": "One Chapter",
  "ಕನ್ನಡ ಸಾಹಿತ್ಯಕ್ಕಾಗಿ ಸಾಮಾಜಿಕ ಜಾಲತಾಣ": "A social network for Kannada literature",
  "ಈಗಷ್ಟೇ": "just now",
  "ನಿಮಿಷಗಳ ಹಿಂದೆ": "min ago",
  "ಗಂಟೆಗಳ ಹಿಂದೆ": "hours ago",
  "ದಿನಗಳ ಹಿಂದೆ": "days ago",
  "ಹುಡುಕಿ": "Search",
  "ಮುಖಪುಟ": "Home",
  "ಬರೆಯಿರಿ": "Write",
  "ಸ್ನೇಹಿತರು": "Friends",
  "ಇನ್‌ಬಾಕ್ಸ್": "Inbox",
  "ಪ್ರೊಫೈಲ್": "Profile",
  "ಇಮೇಲ್ ಅಥವಾ ಪಾಸ್\u200cವರ್ಡ್ ತಪ್ಪಾಗಿದೆ.": "Wrong email or password.",
  "ಈ ಇಮೇಲ್\u200cನಲ್ಲಿ ಈಗಾಗಲೇ ಖಾತೆ ಇದೆ. ಲಾಗಿನ್ ಮಾಡಿ.": "An account already exists with this email. Log in.",
  "ಪಾಸ್\u200cವರ್ಡ್ ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳಿರಬೇಕು.": "Password must be at least 6 characters.",
  "ಸರಿಯಾದ ಇಮೇಲ್ ವಿಳಾಸ ಹಾಕಿ.": "Enter a valid email address.",
  "ಈ ಇಮೇಲ್\u200cನಲ್ಲಿ ಖಾತೆ ಇಲ್ಲ.": "No account with this email.",
  "Google ಲಾಗಿನ್ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.": "Google login was cancelled.",
  "Popup block ಆಗಿದೆ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Popup was blocked — try again.",
  "ಈ domain ಗೆ Google login ಅನುಮತಿ ಇಲ್ಲ — Firebase Authorized domains ನಲ್ಲಿ ಈ site ನ domain add ಮಾಡಿ.": "Google login is not allowed for this domain — add this site's domain in Firebase Authorized domains.",
  "ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕ ಪರಿಶೀಲಿಸಿ.": "Check your internet connection.",
  "2-step ಕೋಡ್ ಬೇಕು — authenticator app ನಲ್ಲಿ ಬರುವ ಕೋಡ್ ಹಾಕಿ.": "2-step code needed — enter the code from your authenticator app.",
  "ತಪ್ಪಾದ ಕೋಡ್ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Wrong code — try again.",
  "ಮತ್ತೆ ಲಾಗಿನ್ ಮಾಡಿ ಪ್ರಯತ್ನಿಸಿ.": "Log in again and try.",
  "ಲಾಗಿನ್ ಆಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Could not log in. Try again.",
  "ಕವನ": "Poem",
  "ಕಥೆ": "Story",
  "ಲೇಖನ": "Article",
  "ಫೋಟೋ": "Photo",
  "ಕ": "K",
  "ಯಾರೋ": "Someone",
  "ಬರಹ": "Post",
  "Firebase setup ಬಾಕಿ ಇದೆ — ಕೆಳಗಿನ ಹಂತಗಳನ್ನು ನೋಡಿ": "Firebase setup is pending — see the steps below",
  "ಮೊದಲು ಲಾಗಿನ್ ಮಾಡಿ": "Log in first",
  "ಮೊದಲು ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ರಚಿಸಿ": "Create your profile first",
  "ಫೋಟೋ setup ಬಾಕಿ ಇದೆ — Cloudinary ಸಂರಚನೆ ಬೇಕು": "Photo setup is pending — Cloudinary configuration needed",
  "ಫೋಟೋ ಅಪ್\u200cಲೋಡ್ ಆಗಲಿಲ್ಲ — ಫೋಟೋ ಇಲ್ಲದೆ ಮುಂದುವರಿಸಲಾಗುತ್ತಿದೆ": "Photo upload failed — continuing without the photo",
  "ಏನೋ ತಪ್ಪಾಗಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Something went wrong. Try again.",
  "ಮುಖಪುಟಕ್ಕೆ ಹೋಗಿ": "Go to Home",
  "ಲೋಡ್ ಆಗುತ್ತಿದೆ...": "Loading...",
  "ಅಧಿಸೂಚನೆಗಳು": "Notifications",
  "ಮೆನು": "Menu",
  "ನನ್ನ ಪ್ರೊಫೈಲ್": "My Profile",
  "ಸೆಟ್ಟಿಂಗ್ಸ್": "Settings",
  "ವರದಿಗಳು": "Reports",
  "ಲಾಗ್ಔಟ್": "Log out",
  "ಲಾಗ್ಔಟ್ ಆಗಿದೆ": "Logged out",
  "ಪ್ರೊಫೈಲ್ ರಚಿಸಿ": "Create Profile",
  "ಲಾಗಿನ್": "Log in",
  "ಕವನ, ಕಥೆ, ಲೇಖನಗಳನ್ನು ಬರೆಯಿರಿ • ಫೋಟೋ ಹಂಚಿಕೊಳ್ಳಿ • ಸ್ನೇಹಿತರಾಗಿ": "Write poems, stories, articles • Share photos • Make friends",
  "ಕೋಶದಲ್ಲಿ ಏನೇನಿದೆ?": "What's inside Kosha?",
  "ನಿಮ್ಮ ಹೆಸರು, ಕಾವ್ಯನಾಮ, ಫೋಟೋ, ಬಯೋ": "Your name, pen name, photo, bio",
  "ಕವನ, ಕಥೆ, ಲೇಖನ, ಫೋಟೋ ಪ್ರಕಟಿಸಿ": "Publish poems, stories, articles, photos",
  "ಸ್ನೇಹಿತರಾಗಿ, ಅವರ ಬರಹಗಳನ್ನು ಓದಿ": "Make friends and read their writing",
  "ಬರಹಗಳ ಮೇಲೆ ಪ್ರತಿಕ್ರಿಯಿಸಿ": "React to posts",
  "ಕಾಮೆಂಟ್": "Comment",
  "ಕಥೆಗಳು": "Stories",
  "24 ಗಂಟೆಗಳ ಕಥೆಗಳನ್ನು ಹಾಕಿ": "Post stories that last 24 hours",
  "ಗೌಪ್ಯತೆ": "Privacy",
  "ಪ್ರೊಫೈಲ್ ಮತ್ತು ಕಾಮೆಂಟ್\u200cಗಳ ಮೇಲೆ ನಿಮ್ಮ ನಿಯಂತ್ರಣ": "You control your profile and comments",
  "ಬರಹಗಳು": "Posts",
  "Firebase setup ಬಾಕಿ ಇದೆ": "Firebase setup is pending",
  "ಈ ತಾಣವನ್ನು live ಮಾಡಲು Firebase ಸಂರಚನೆ ಬೇಕು. ಇದು ಒಮ್ಮೆ ಮಾತ್ರ ಮಾಡಬೇಕಾದ ಕೆಲಸ:": "This site needs Firebase configuration to go live. This is a one-time setup:",
  "ಕೋಶ setup ಬಾಕಿ ಇದೆ — Firebase ಸಂರಚನೆ ಹಾಕಿದ ನಂತರ ಈ ತಾಣ live ಆಗುತ್ತದೆ. ವಿವರಗಳಿಗೆ README.md ನೋಡಿ.": "Kosha setup is pending — this site will go live after the Firebase configuration is added. See README.md for details.",
  "ಲಾಗಿನ್ ಮಾಡಿ": "Log in",
  "Google ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ": "Continue with Google",
  "ಅಥವಾ": "or",
  "ಇಮೇಲ್": "Email",
  "ನಿಮ್ಮ ಇಮೇಲ್": "Your email",
  "ಪಾಸ್\u200cವರ್ಡ್": "Password",
  "ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳು": "At least 6 characters",
  "ಪಾಸ್\u200cವರ್ಡ್ ಮರೆತಿರಾ?": "Forgot password?",
  "ಹೊಸ ಖಾತೆ ಬೇಕೇ? ಖಾತೆ ರಚಿಸಿ": "Need a new account? Create one",
  "ಈಗಾಗಲೇ ಖಾತೆ ಇದೆಯೇ? ಲಾಗಿನ್ ಮಾಡಿ": "Already have an account? Log in",
  "ಖಾತೆ ರಚಿಸಿ": "Create account",
  "2-step ಕೋಡ್": "2-step code",
  "6 ಅಂಕಿಯ ಕೋಡ್": "6-digit code",
  "ಖಚಿತಪಡಿಸಿ": "Verify",
  "ಹಿಂತಿರುಗಿ": "Back",
  "ಕೋಶದ ಬಗ್ಗೆ": "About Kosha",
  "ಸಂಪರ್ಕಿಸಿ": "Contact us",
  "ಕೋಶದ ಬಗ್ಗೆ ಏನಾದರೂ ಕೇಳಬೇಕೇ? ನಮ್ಮನ್ನು ಇಮೇಲ್ ಮಾಡಿ:": "Questions about Kosha? Email us:",
  "ಕವನ • ಕಥೆ • ಲೇಖನ • ಸ್ನೇಹಿತರು": "Poems • Stories • Articles • Friends",
  "ಪಾಸ್\u200cವರ್ಡ್ reset link ನಿಮ್ಮ ಇಮೇಲ್\u200cಗೆ ಕಳುಹಿಸಿದೆ.": "Password reset link sent to your email.",
  "ಸ್ವಾಗತ!": "Welcome!",
  "ಕೋಶಕ್ಕೆ ಸ್ವಾಗತ! ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ವಿವರಗಳನ್ನು ಹಾಕಿ.": "Welcome to Kosha! Enter your profile details.",
  "ಹೆಸರು": "Name",
  "ನಿಮ್ಮ ಹೆಸರು": "Your name",
  "ಬಳಕೆದಾರ ಹೆಸರು (ಇಂಗ್ಲಿಷ್, ಅನನ್ಯ)": "Username (English, unique)",
  "ಉದಾ: kavi_manjula": "e.g. kavi_manjula",
  "ಸಣ್ಣ ಅಕ್ಷರಗಳು, ಸಂಖ್ಯೆಗಳು ಮತ್ತು _ ಮಾತ್ರ. ನಂತರ ಬದಲಾಯಿಸಬಹುದು.": "Lowercase letters, numbers and _ only. You can change it later.",
  "ಕಾವ್ಯನಾಮ (ಐಚ್ಛಿಕ)": "Pen name (optional)",
  "ಉದಾ: ಅವಿಜ್ಞಾನಿ": "e.g. ಅವಿಜ್ಞಾನಿ",
  "ಪರಿಚಯ (ಐಚ್ಛಿಕ)": "Bio (optional)",
  "ನಿಮ್ಮ ಬಗ್ಗೆ ಎರಡು ಸಾಲು...": "Two lines about you...",
  "ಬಳಕೆದಾರ ಹೆಸರು ಕನಿಷ್ಠ 3 ಅಕ್ಷರಗಳಿರಬೇಕು.": "Username must be at least 3 characters.",
  "ಈ ಹೆಸರು ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ — ಬೇರೊಂದು ಆಯ್ಕೆ ಮಾಡಿ.": "This name is reserved — choose another.",
  "ಈ ಬಳಕೆದಾರ ಹೆಸರು ಈಗಾಗಲೇ ಬಳಕೆಯಲ್ಲಿದೆ. ಬೇರೊಂದು ಆಯ್ಕೆ ಮಾಡಿ.": "This username is already taken. Choose another.",
  "ಪ್ರೊಫೈಲ್ ರಚಿಸಲಾಗಿದೆ. ಸ್ವಾಗತ!": "Profile created. Welcome!",
  "ಪ್ರೊಫೈಲ್ ರಚಿಸಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Could not create the profile. Try again.",
  "ಇನ್ನಷ್ಟು ಓದಿ": "Read more",
  "ಇಷ್ಟ": "Like",
  "ಹಂಚಿಕೊಳ್ಳಿ": "Share",
  "ವರದಿ ಮಾಡಿ": "Report",
  "ನಿಮಗಾಗಿ": "For you",
  "ಇತ್ತೀಚಿನ": "Latest",
  "ಬರಹಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.": "Could not load posts.",
  "Firestore rules ಪ್ರಕಟಿಸಲಾಗಿದೆಯೇ ಎಂದು ಪರಿಶೀಲಿಸಿ.": "Check whether the Firestore rules are published.",
  "ನಿಮ್ಮ ಕಥೆ": "Your story",
  "ಇನ್ನೂ ಯಾವ ಬರಹವೂ ಇಲ್ಲ.": "No posts yet.",
  "ಮೊದಲ ಬರಹ ಬರೆಯಿರಿ": "Write the first post",
  "ಲಾಗಿನ್ ಮಾಡಿ ಬರೆಯಿರಿ": "Log in to write",
  "ಸೂಚಿಸಲಾದ ಸ್ನೇಹಿತರು": "Suggested friends",
  "ಸ್ನೇಹಿತರಾಗಿ": "Add friend",
  "ಬರಹಗಳು (": "Posts (",
  "ಬಳಕೆದಾರರು (": "Users (",
  "ಬರಹ, ಟ್ಯಾಗ್ ಅಥವಾ @ಬಳಕೆದಾರ ಹೆಸರು...": "Post, tag or @username...",
  "ಹುಡುಕಲು ಟೈಪ್ ಮಾಡಿ — ಬರಹಗಳು ಮತ್ತು ಬಳಕೆದಾರರು ಇಲ್ಲೇ ಕಾಣಿಸುತ್ತಾರೆ.": "Type to search — posts and users will appear here.",
  "ಹುಡುಕುತ್ತಿದೆ...": "Searching...",
  "ಏನೂ ಸಿಗಲಿಲ್ಲ — ಬೇರೆ ಪದ ಪ್ರಯತ್ನಿಸಿ.": "Nothing found — try another word.",
  "ವಿನಂತಿ ಕಳುಹಿಸಲಾಗಿದೆ": "Request sent",
  "Like ಮಾಡಲಾಗಲಿಲ್ಲ.": "Could not like.",
  "ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ": "Link copied",
  "ಅಶ್ಲೀಲ / ಅನುಚಿತ ವಿಷಯ": "Sexual / inappropriate content",
  "ಸ್ಪ್ಯಾಮ್": "Spam",
  "ದ್ವೇಷ / ಕಿರುಕುಳ": "Hate / harassment",
  "ತಪ್ಪು ಮಾಹಿತಿ": "False information",
  "ಇತರೆ": "Other",
  "ಬರಹವನ್ನು ವರದಿ ಮಾಡಿ": "Report this post",
  "ಈ ಬರಹದಲ್ಲಿ ಏನು ತಪ್ಪಿದೆ? ನಿಮ್ಮ ವರದಿ ಕೋಶ ತಂಡಕ್ಕೆ (": "What's wrong with this post? Your report reaches the Kosha team at (",
  ") ತಲುಪುತ್ತದೆ.": ").",
  "ವಿವರ (ಐಚ್ಛಿಕ)": "Details (optional)",
  "ಏನು ತಪ್ಪಿದೆ ಎಂದು ಒಂದು ಸಾಲಿನಲ್ಲಿ ಬರೆಯಿರಿ...": "Describe the problem in one line...",
  "ರದ್ದು": "Cancel",
  "ಈ ಬರಹವನ್ನು ನೀವು ಈಗಾಗಲೇ ವರದಿ ಮಾಡಿದ್ದೀರಿ.": "You have already reported this post.",
  "ವರದಿ ಮಾಡಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Could not report. Try again.",
  "ವರದಿ ಮಾಡಲಾಗಿದೆ — email app ನಲ್ಲಿ Send ಒತ್ತಿ": "Reported — press Send in your email app",
  "ಈ ಪುಟ ಕೇವಲ ಕೋಶ official ಖಾತೆಗೆ ಮಾತ್ರ.": "This page is only for the Kosha official account.",
  "ಯಾವುದೇ ಬಾಕಿ ವರದಿಗಳಿಲ್ಲ.": "No pending reports.",
  "ಬರಹ ನೋಡಿ": "View post",
  "ಪರಿಹರಿಸಲಾಗಿದೆ": "Resolved",
  "ಬರಹ ಅಳಿಸಿ": "Delete post",
  "ಪರಿಹರಿಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ": "Marked as resolved",
  "ಈ ಬರಹವನ್ನು ಅಳಿಸಬೇಕೇ?": "Delete this post?",
  "ಬರಹ ಅಳಿಸಲಾಗಿದೆ": "Post deleted",
  "ಅಳಿಸಲಾಗಲಿಲ್ಲ.": "Could not delete.",
  "ವರದಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.": "Could not load reports.",
  "ಹೊಸ ಕಥೆ": "New story",
  "ಕಥೆ 24 ಗಂಟೆಗಳ ಕಾಲ ಮಾತ್ರ ಇರುತ್ತದೆ.": "A story lasts only 24 hours.",
  "ಬರಹ (ಐಚ್ಛಿಕ)": "Text (optional)",
  "ಒಂದು ಸಾಲು, ಒಂದು ಭಾವ...": "One line, one feeling...",
  "ಫೋಟೋ (ಐಚ್ಛಿಕ)": "Photo (optional)",
  "ಪ್ರಕಟಿಸಿ": "Publish",
  "ಬರಹ ಅಥವಾ ಫೋಟೋ ಹಾಕಿ": "Add text or a photo",
  "ಕಥೆ ಪ್ರಕಟಿಸಲಾಗಿದೆ": "Story published",
  "ಕಥೆ ಪ್ರಕಟಿಸಲಾಗಲಿಲ್ಲ.": "Could not publish the story.",
  "ಈ story ಅಳಿಸಬೇಕೇ?": "Delete this story?",
  "Story ಅಳಿಸಲಾಗಿದೆ": "Story deleted",
  "ವಿಡಿಯೋ ಅಥವಾ ಫೋಟೋ (ಐಚ್ಛಿಕ)": "Video or photo (optional)",
  "ಲಿಂಕ್ (ಐಚ್ಛಿಕ)": "Link (optional)",
  "ಲಿಂಕ್ ತೆರೆಯಿರಿ": "Open link",
  "ಬರಹ, ಫೋಟೋ, ವಿಡಿಯೋ ಅಥವಾ ಲಿಂಕ್ ಹಾಕಿ": "Add text, a photo, a video or a link",
  "ಮುಚ್ಚಿ": "Close",
  "← ಹಿಂದಿನದು": "← Previous",
  "ಮುಂದಿನದು →": "Next →",
  "ಹೊಸ ಬರಹ": "New post",
  "ನಿಮ್ಮ ಕವನ, ಕಥೆ ಅಥವಾ ಲೇಖನವನ್ನು ಹಂಚಿಕೊಳ್ಳಿ. ಪ್ರಕಟಿಸಿದ ಕೂಡಲೇ ಎಲ್ಲರಿಗೂ ಕಾಣಿಸುತ್ತದೆ.": "Share your poem, story or article. Everyone can see it as soon as you publish.",
  "ಇಲ್ಲಿ ನಿಮ್ಮ ಬರಹವನ್ನು ಬರೆಯಿರಿ...": "Write your post here...",
  "ಫೋಟೋ ಅಥವಾ ವಿಡಿಯೋ (ಐಚ್ಛಿಕ)": "Photo or video (optional)",
  "ಫೋಟೋ 1200px ಗೆ ಚಿಕ್ಕದಾಗಿ, compress ಮಾಡಿ ಅಪ್\u200cಲೋಡ್ ಆಗುತ್ತದೆ. ವಿಡಿಯೋ ಗರಿಷ್ಠ 50MB.": "Photos are resized to 1200px and compressed before upload. Videos up to 50MB.",
  "ಟ್ಯಾಗ್\u200cಗಳು (ಐಚ್ಛಿಕ)": "Tags (optional)",
  "ಉದಾ: ಕವನ, ಪ್ರೀತಿ, ಮಳೆ": "e.g. poem, love, rain",
  "comma (,) ನಿಂದ ಬೇರ್ಪಡಿಸಿ — ಗರಿಷ್ಠ 5 ಟ್ಯಾಗ್\u200cಗಳು.": "Separate with commas (,) — max 5 tags.",
  "ವಿಡಿಯೋ 50MB ಗಿಂತ ದೊಡ್ಡದಿದೆ — ಚಿಕ್ಕ ವಿಡಿಯೋ ಆಯ್ಕೆ ಮಾಡಿ.": "Video is larger than 50MB — choose a smaller video.",
  "ವಿಡಿಯೋ 50MB ಗಿಂತ ದೊಡ್ಡದಿದೆ — ಚಿಕ್ಕ ವಿಡಿಯೋ ಆಯ್ಕೆ ಮಾಡಿ": "Video is larger than 50MB — choose a smaller video",
  "ಮೀಡಿಯಾ setup ಬಾಕಿ ಇದೆ — Cloudinary ಸಂರಚನೆ ಬೇಕು": "Media setup is pending — Cloudinary configuration needed",
  "ಮೀಡಿಯಾ ಅಪ್\u200cಲೋಡ್ ಆಗಲಿಲ್ಲ — ಮೀಡಿಯಾ ಇಲ್ಲದೆ ಮುಂದುವರಿಸಲಾಗುತ್ತಿದೆ": "Media upload failed — continuing without media",
  "ಬರಹ ಪ್ರಕಟಿಸಲಾಗಿದೆ!": "Post published!",
  "ಪ್ರಕಟಿಸಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Could not publish. Try again.",
  "ಈ ಬರಹ ಸಿಗಲಿಲ್ಲ.": "This post was not found.",
  "ಬರಹವನ್ನು ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.": "Could not load the post.",
  "ಅಳಿಸಿ": "Delete",
  "ಕಾಮೆಂಟ್\u200cಗಳು (": "Comments (",
  "ಇನ್ನೂ ಯಾವ ಕಾಮೆಂಟ್ ಇಲ್ಲ. ಮೊದಲ ಕಾಮೆಂಟ್ ಬರೆಯಿರಿ!": "No comments yet. Be the first to comment!",
  "ಕಾಮೆಂಟ್ ಬರೆಯಿರಿ...": "Write a comment...",
  "ಕಳುಹಿಸಿ": "Send",
  "ಈ ಬರಹದ ಕಾಮೆಂಟ್\u200cಗಳು ಲೇಖಕರ ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ.": "Comments on this post are only for the author's friends.",
  "ಸಂಬಂಧಿಸಿದ ಬರಹಗಳು": "Related posts",
  "ಸಂಬಂಧಿಸಿದ ಪೋಸ್ಟರ್\u200cಗಳು": "Related posters",
  "ಕಾಮೆಂಟ್ ಸೇರಿಸಲಾಗಿದೆ": "Comment added",
  "ಕಾಮೆಂಟ್ ಸೇರಿಸಲಾಗಲಿಲ್ಲ.": "Could not add the comment.",
  "ಎಲ್ಲವನ್ನೂ ಓದಿದೆ": "Mark all as read",
  "ಎಲ್ಲಾ ಅಧಿಸೂಚನೆಗಳನ್ನು ಓದಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ": "All notifications marked as read",
  "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Try again.",
  "ಇನ್ನೂ ಯಾವ ಅಧಿಸೂಚನೆಯೂ ಇಲ್ಲ.": "No notifications yet.",
  "ಅಧಿಸೂಚನೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.": "Could not load notifications.",
  "ಇನ್ನೂ ಯಾವ ಮೆಸೇಜ್ ಇಲ್ಲ — ಸ್ನೇಹಿತರ ಪ್ರೊಫೈಲ್ ನಿಂದ ಮೆಸೇಜ್ ಮಾಡಿ.": "No messages yet — message someone from their profile.",
  "ಇನ್\u200cಬಾಕ್ಸ್ ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.": "Could not load the inbox.",
  "ಈ ಚಾಟ್ ನಿಮಗೆ ಲಭ್ಯವಿಲ್ಲ.": "This chat is not available to you.",
  "ಮೆಸೇಜ್ ಬರೆಯಿರಿ...": "Write a message...",
  "ಮೆಸೇಜ್": "Message",
  "‹ ಹಿಂದೆ": "‹ Back",
  "ಮೆಸೇಜ್\u200cಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ...": "Loading messages...",
  "ಇನ್ನೂ ಯಾವ ಮೆಸೇಜ್ ಇಲ್ಲ — ಮೊದಲ ಮೆಸೇಜ್ ಕಳುಹಿಸಿ.": "No messages yet — send the first message.",
  "ಮೆಸೇಜ್\u200cಗಳು ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.": "Could not load messages.",
  "ಮೆಸೇಜ್ ಕಳುಹಿಸಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Could not send the message. Try again.",
  "ಈ ಬಳಕೆದಾರರು ಸಿಗಲಿಲ್ಲ.": "This user was not found.",
  "ಪ್ರೊಫೈಲ್ ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.": "Could not load the profile.",
  "ಈ ಪ್ರೊಫೈಲ್ ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ ಗೋಚರ. ಸ್ನೇಹಿತರಾದ ನಂತರ ವಿವರಗಳು ಕಾಣಿಸುತ್ತವೆ.": "This profile is visible only to friends. Details will appear after you become friends.",
  "ಸ್ನೇಹಿತರನ್ನು ಹುಡುಕಿ": "Find friends",
  "ಈ ಪ್ರೊಫೈಲ್ ಸಿಗಲಿಲ್ಲ.": "This profile was not found.",
  "ಅನುಯಾಯಿಗಳು": "Followers",
  "ಅನುಸರಣೆ": "Following",
  "ಪ್ರೊಫೈಲ್ ಸಂಪಾದಿಸಿ": "Edit profile",
  "ನನ್ನ ಸ್ನೇಹಿತರು": "My friends",
  "✓ ಅನುಸರಿಸುತ್ತಿರುವೆ": "✓ Following",
  "ಅನುಸರಿಸಿ": "Follow",
  "ಅನುಸರಿಸುವುದನ್ನು ನಿಲ್ಲಿಸಲಾಗಿದೆ": "Stopped following",
  "ಅನುಸರಿಸುತ್ತಿದ್ದೀರಿ": "You are now following",
  "✓ ಸ್ನೇಹಿತರು": "✓ Friends",
  "ಸ್ನೇಹಿತರನ್ನು ತೆಗೆಯಿರಿ": "Remove friend",
  "ಈ ಸ್ನೇಹಿತರನ್ನು ತೆಗೆಯಬೇಕೇ?": "Remove this friend?",
  "ಸ್ನೇಹಿತರನ್ನು ತೆಗೆಯಲಾಗಿದೆ": "Friend removed",
  "ತೆಗೆಯಲಾಗಲಿಲ್ಲ.": "Could not remove.",
  "ಸ್ನೇಹಿತರ ವಿನಂತಿ ಸ್ವೀಕರಿಸಿ": "Accept friend request",
  "ವಿನಂತಿ ರದ್ದು ಮಾಡಿ": "Cancel request",
  "ವಿನಂತಿ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ": "Request cancelled",
  "ಸ್ನೇಹಿತರ ವಿನಂತಿ ಕಳುಹಿಸಿ": "Send friend request",
  "ಸ್ನೇಹಿತರ ವಿನಂತಿ ಕಳುಹಿಸಲಾಗಿದೆ": "Friend request sent",
  "ವಿನಂತಿ ಕಳುಹಿಸಲಾಗಲಿಲ್ಲ.": "Could not send the request.",
  "ಸ್ನೇಹಿತರಾದಿರಿ!": "You are now friends!",
  "ಸ್ವೀಕರಿಸಲಾಗಲಿಲ್ಲ.": "Could not accept.",
  "ಪ್ರೊಫೈಲ್ ಸೆಟ್ಟಿಂಗ್\u200cಗಳು": "Profile settings",
  "ಪ್ರೊಫೈಲ್ ಫೋಟೋ": "Profile photo",
  "ಹೊಸ ಫೋಟೋ ಆಯ್ಕೆ ಮಾಡಿದರೆ ಹಳೆಯದರ ಬದಲಿಗೆ ಅದು ಕಾಣಿಸುತ್ತದೆ.": "If you choose a new photo, it will replace the old one.",
  "ಕವರ್ ಫೋಟೋ": "Cover photo",
  "ಕವರ್ ಫೋಟೋ ಇಲ್ಲ — ಅಗಲವಾದ ಫೋಟೋ ಆಯ್ಕೆ ಮಾಡಿ": "No cover photo — choose a wide photo",
  "ಪ್ರೊಫೈಲ್ ಹಿಂದೆ FB ತರಹ ಕಾಣಿಸುತ್ತದೆ. ಅಗಲವಾದ ಫೋಟೋ ಚೆನ್ನಾಗಿ ಕಾಣಿಸುತ್ತದೆ (ಕನಿಷ್ಠ 1200px ಅಗಲ).": "It appears behind your profile like on FB. A wide photo looks best (at least 1200px wide).",
  "ಬಳಕೆದಾರ ಹೆಸರು": "Username",
  "ಸಣ್ಣ ಅಕ್ಷರಗಳು, ಸಂಖ್ಯೆಗಳು ಮತ್ತು _ ಮಾತ್ರ. ಬದಲಾಯಿಸಿದರೆ ಹಳೆಯ ಲಿಂಕ್ ಕೆಲಸ ಮಾಡುವುದಿಲ್ಲ.": "Lowercase letters, numbers and _ only. If you change it, the old link will stop working.",
  "ಕಾವ್ಯನಾಮ": "Pen name",
  "ಪರಿಚಯ": "Bio",
  "ವೆಬ್\u200cಸೈಟ್ ಲಿಂಕ್ (ಐಚ್ಛಿಕ)": "Website link (optional)",
  "https://ನಿಮ್ಮ-ವೆಬ್\u200cಸೈಟ್.com": "https://your-website.com",
  "ಸೋಶಿಯಲ್ ಲಿಂಕ್\u200cಗಳು (ಐಚ್ಛಿಕ)": "Social links (optional)",
  "Instagram — @ಹೆಸರು ಅಥವಾ ಲಿಂಕ್": "Instagram — @username or link",
  "YouTube — @ಹೆಸರು ಅಥವಾ ಲಿಂಕ್": "YouTube — @username or link",
  "X — @ಹೆಸರು ಅಥವಾ ಲಿಂಕ್": "X — @username or link",
  "ಆಯ್ಕೆ ಮಾಡಿದ ಭಾಷೆಯಲ್ಲಿ ಕೋಶ ಕಾಣಿಸುತ್ತದೆ.": "Kosha will appear in the selected language.",
  "ಪ್ರೊಫೈಲ್ ಗೋಚರತೆ": "Profile visibility",
  "ಸಾರ್ವಜನಿಕ — ಎಲ್ಲರೂ ನೋಡಬಹುದು": "Public — everyone can see it",
  "ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ": "Friends only",
  "ಕಾಮೆಂಟ್\u200cಗಳು": "Comments",
  "ಎಲ್ಲರೂ ಕಾಮೆಂಟ್ ಮಾಡಬಹುದು": "Everyone can comment",
  "ಸ್ನೇಹಿತರು ಮಾತ್ರ ಕಾಮೆಂಟ್ ಮಾಡಬಹುದು": "Only friends can comment",
  "ಉಳಿಸಿ": "Save",
  "ಪಾಸ್\u200cವರ್ಡ್ ಬದಲಾಯಿಸಿ": "Change password",
  "ಹೊಸ ಪಾಸ್\u200cವರ್ಡ್": "New password",
  "ಇತ್ತೀಚೆಗೆ ಲಾಗಿನ್ ಮಾಡಿಲ್ಲದಿದ್ದರೆ, ಮೊದಲು ಮತ್ತೆ ಲಾಗಿನ್ ಮಾಡಬೇಕಾಗಬಹುದು.": "If you have not logged in recently, you may need to log in again first.",
  "ನೀವು Google ಮೂಲಕ ಲಾಗಿನ್ ಮಾಡುತ್ತೀರಿ — ಪಾಸ್\u200cವರ್ಡ್ ಬದಲಾವಣೆ Google ಖಾತೆಯಲ್ಲಿ ಮಾಡಬೇಕು.": "You log in with Google — change your password in your Google account.",
  "ಖಾತೆ ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಿ": "Delete account permanently",
  "ಈ ಕ್ರಮೆಯನ್ನು ಹಿಂತಿರುಗಿಸಲು ಆಗುವುದಿಲ್ಲ. ನಿಮ್ಮ ಪ್ರೊಫೈಲ್, ಎಲ್ಲಾ ಬರಹಗಳು, ಕಾಮೆಂಟ್\u200cಗಳು, like ಗಳು, ಕಥೆಗಳು, ಸ್ನೇಹಿತರ ಪಟ್ಟಿ, ಅಧಿಸೂಚನೆಗಳು ಮತ್ತು ಚಾಟ್\u200cಗಳು/ಮೆಸೇಜ್\u200cಗಳು ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಲ್ಪಡುತ್ತವೆ — ಎದುರಿನವರಿಗೂ ನಿಮ್ಮ ಚಾಟ್ ಕಾಣುವುದಿಲ್ಲ.": "This cannot be undone. Your profile, all posts, comments, likes, stories, friends list, notifications and chats/messages will be permanently deleted — the other person will no longer see your chats either.",
  "ಪಾಸ್\u200cವರ್ಡ್ (ಖಚಿತಪಡಿಸಲು)": "Password (to confirm)",
  "ಖಚಿತ — ಖಾತೆ ಅಳಿಸಿ": "Confirm — delete account",
  "ಈ ಫೋಟೋ format ಬೆಂಬಲಿಸುವುದಿಲ್ಲ — JPG ಅಥವಾ PNG ಫೋಟೋ ಆಯ್ಕೆ ಮಾಡಿ": "This photo format is not supported — choose a JPG or PNG photo",
  "ಫೋಟೋ ಓದಲಾಗಲಿಲ್ಲ — ಬೇರೆ ಫೋಟೋ ಪ್ರಯತ್ನಿಸಿ": "Could not read the photo — try another photo",
  "ಫೋಟೋ ಅಪ್\u200cಲೋಡ್ ಆಗಲಿಲ್ಲ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ": "Photo upload failed — try again",
  "ಕವರ್ ಫೋಟೋ ಅಪ್\u200cಲೋಡ್ ಆಗಲಿಲ್ಲ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ": "Cover photo upload failed — try again",
  "ಸೆಟ್ಟಿಂಗ್\u200cಗಳು ಉಳಿಸಲಾಗಿದೆ": "Settings saved",
  "ಉಳಿಸಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Could not save. Try again.",
  "ಪಾಸ್\u200cವರ್ಡ್ ಬದಲಾಯಿಸಲಾಗಿದೆ": "Password changed",
  "ಮೊದಲು ಲಾಗ್ಔಟ್ ಮಾಡಿ ಮತ್ತೆ ಲಾಗಿನ್ ಮಾಡಿ, ನಂತರ ಪ್ರಯತ್ನಿಸಿ": "Log out and log in again first, then try",
  "ಪಾಸ್\u200cವರ್ಡ್ ಬದಲಾಯಿಸಲಾಗಲಿಲ್ಲ.": "Could not change the password.",
  "2-step ಆನ್ ಆಗಿದೆ.": "2-step is on.",
  "ಲಾಗಿನ್ ಮಾಡುವಾಗ authenticator app ನ 6 ಅಂಕಿಯ ಕೋಡ್ ಕೇಳಲಾಗುತ್ತದೆ. Authenticator app ಕಳೆದುಹೋದರೆ ಖಾತೆ lock ಆಗಬಹುದು — ಆಫ್ ಮಾಡುವ ಮುನ್ನ ಯೋಚಿಸಿ.": "At login you will be asked for the 6-digit code from your authenticator app. If you lose the authenticator app your account may get locked — think before turning it off.",
  "2-step ಆಫ್ ಮಾಡಿ": "Turn off 2-step",
  "2-step authentication ಆಫ್ ಮಾಡಬೇಕೇ?": "Turn off 2-step authentication?",
  "2-step ಆಫ್ ಮಾಡಲಾಗಿದೆ": "2-step turned off",
  "ಆಫ್ ಮಾಡಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Could not turn it off. Try again.",
  "ಲಾಗಿನ್ ಗೆ ಎರಡನೇ ಹಂತ ಸೇರಿಸಿ — authenticator app (ಉದಾ: Google Authenticator) ನ 6 ಅಂಕಿಯ ಕೋಡ್. SMS ಬೇಡ, ಉಚಿತ.": "Add a second step to login — the 6-digit code from an authenticator app (e.g. Google Authenticator). No SMS, free.",
  "2-step ಆನ್ ಮಾಡಿ": "Turn on 2-step",
  "setup key ಹಾಕಿ": "“Enter setup key”",
  "Key ನಕಲಿಸಿ": "Copy key",
  "App ನಲ್ಲಿ ಬರುವ 6 ಅಂಕಿಯ ಕೋಡ್": "The 6-digit code from the app",
  "ಖಚಿತಪಡಿಸಿ ಆನ್ ಮಾಡಿ": "Verify and turn on",
  "Key ನಕಲಿಸಲಾಗಿದೆ": "Key copied",
  "ನಕಲಿಸಲಾಗಲಿಲ್ಲ — key ಕೈಯಾರೆ ಬರೆಯಿರಿ": "Could not copy — write the key by hand",
  "2-step ಆನ್ ಆಗಿದೆ!": "2-step is on!",
  "2-step ಶುರು ಮಾಡಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Could not start 2-step. Try again.",
  "ಖಚಿತಪಡಿಸಲು ಅಳಿಸಿ ಎಂದು ಟೈಪ್ ಮಾಡಿ.": "To confirm, type “ಅಳಿಸಿ”.",
  "ಖಚಿತಪಡಿಸಲು ಪಾಸ್\u200cವರ್ಡ್ ಹಾಕಿ.": "Enter your password to confirm.",
  "ಖಾತೆಯನ್ನು ಖಚಿತಪಡಿಸಲಾಗುತ್ತಿದೆ...": "Verifying your account...",
  "ನಿಮ್ಮ ಬರಹಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ...": "Deleting your posts...",
  "ನಿಮ್ಮ ಕಾಮೆಂಟ್\u200cಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ...": "Deleting your comments...",
  "ನಿಮ್ಮ like ಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ...": "Deleting your likes...",
  "ನಿಮ್ಮ ಕಥೆಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ...": "Deleting your stories...",
  "ಸ್ನೇಹಿತರ ಪಟ್ಟಿಯನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ...": "Deleting your friends list...",
  "ಸ್ನೇಹಿತರ ವಿನಂತಿಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ...": "Deleting your friend requests...",
  "ಅಧಿಸೂಚನೆಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ...": "Deleting notifications...",
  "ನಿಮ್ಮ ಚಾಟ್\u200cಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ...": "Deleting your chats...",
  "ಪ್ರೊಫೈಲ್ ಅಳಿಸಲಾಗುತ್ತಿದೆ...": "Deleting your profile...",
  "ಖಾತೆ ಅಳಿಸಲಾಗುತ್ತಿದೆ...": "Deleting your account...",
  "ಖಾತೆ ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಲಾಗಿದೆ": "Account permanently deleted",
  "ಪಾಸ್\u200cವರ್ಡ್ ತಪ್ಪಾಗಿದೆ.": "Wrong password.",
  "Popup ಆಗಲಿಲ್ಲ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Popup did not open — try again.",
  "ಅಳಿಸುವಾಗ ತಪ್ಪಾಗಿದೆ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ. (": "Something went wrong while deleting — try again. (",
  "ಬಳಕೆದಾರರನ್ನು ಹುಡುಕಿ": "Search users",
  "@ಬಳಕೆದಾರ ಹೆಸರು ಅಥವಾ ಹೆಸರು...": "@username or name...",
  "ಬಳಕೆದಾರ ಹೆಸರಿನ ಮೊದಲ ಅಕ್ಷರಗಳಿಂದ ಹುಡುಕಿ.": "Search by the first letters of the username.",
  "ಬಂದಿರುವ ವಿನಂತಿಗಳು": "Incoming requests",
  "ನೋಡಿ": "View",
  "ಯಾರೂ ಸಿಗಲಿಲ್ಲ.": "No one found.",
  "ಹುಡುಕಲಾಗಲಿಲ್ಲ.": "Could not search.",
  "ಸ್ವೀಕರಿಸಿ": "Accept",
  "ತಿರಸ್ಕರಿಸಿ": "Reject",
  "ಯಾವ ವಿನಂತಿಯೂ ಇಲ್ಲ.": "No requests.",
  "ವಿನಂತಿ ತಿರಸ್ಕರಿಸಲಾಗಿದೆ": "Request rejected",
  "ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.": "Could not load.",
  "ತೆಗೆಯಿರಿ": "Remove",
  "ಇನ್ನೂ ಸ್ನೇಹಿತರಿಲ್ಲ. ಮೇಲಿನ ಹುಡುಕಾಟದಿಂದ ಸ್ನೇಹಿತರಾಗಿ!": "No friends yet. Add friends from the search above!",
  "ನಿಮ್ಮ ಬರಹವನ್ನು ಇಷ್ಟಪಟ್ಟರು:": "liked your post:",
  "ನಿಮ್ಮ ಬರಹಕ್ಕೆ ಕಾಮೆಂಟ್ ಮಾಡಿದರು:": "commented on your post:",
  "ನಿಮಗೆ ಮೆಸೇಜ್ ಕಳುಹಿಸಿದ್ದಾರೆ": "sent you a message",
  "ನಿಮ್ಮನ್ನು ಅನುಸರಿಸುತ್ತಿದ್ದಾರೆ": "is now following you",
  ") ನಿಮಗೆ ಸ್ನೇಹಿತರ ವಿನಂತಿ ಕಳುಹಿಸಿದ್ದಾರೆ": ") sent you a friend request",
  "ನಿಮ್ಮ ಸ್ನೇಹಿತರ ವಿನಂತಿಯನ್ನು ಸ್ವೀಕರಿಸಿದರು": "accepted your friend request",
  "ಅವರ ಬರಹಗಳು": "'s posts",
  "ಕಾವ್ಯನಾಮ:": "Pen name:",
  "(console.firebase.google.com) ನಲ್ಲಿ": "(console.firebase.google.com) — create a",
  "ಪ್ರಾಜೆಕ್ಟ್ ರಚಿಸಿ.": "project.",
  "ರಚಿಸಿ;": "Create;",
  "ಪ್ರಕಟಿಸಿ.": "Publish.",
  "ನಲ್ಲಿ free ಖಾತೆ ರಚಿಸಿ, unsigned upload preset ಮಾಡಿ;": "Create a free account and make an unsigned upload preset;",
  "ನಲ್ಲಿ ಮೌಲ್ಯಗಳನ್ನು ಹಾಕಿ.": "Put the values in it.",
  "ವಿವರವಾದ ಹಂತಗಳು": "Detailed steps are in",
  "ನಲ್ಲಿವೆ.": ".",
  "Project settings → Web app ರಚಿಸಿ, config ನಕಲಿಸಿ.": "Create a Web app in Project settings and copy the config.",
  "ಮೌಲ್ಯಗಳನ್ನು ಬದಲಿಸಿ.": "Replace the values.",
  "ಖಚಿತಪಡಿಸಲು, ಕೆಳಗೆ": "To confirm, type",
  "ಎಂದು ಟೈಪ್ ಮಾಡಿ:": "below:",
  "ಕಾಮೆಂಟ್ ಮಾಡಲು": "To comment,",
  "Authenticator app ತೆರೆಯಿರಿ → ಖಾತೆ ಸೇರಿಸಿ →": "Open your authenticator app → add an account →",
  "ಆಯ್ಕೆ ಮಾಡಿ, ಕೆಳಗಿನ key ಹಾಕಿ:": "and enter the key below:",
  "ಲೇಖಕ:": "Author:",
  "ವಿವರ:": "Details:",
  "Facebook — ಹೆಸರು ಅಥವಾ ಲಿಂಕ್": "Facebook — @username or link",
  "ನಲ್ಲಿ": "in",
  "ಮತ್ತು": "and",
  "sign-in enable ಮಾಡಿ.": "enable sign-in.",
  "ನಿಮ್ಮ ಪಾಸ್\u200cವರ್ಡ್": "Your password",
  "ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ರಚಿಸಿ": "Create your profile",
  "like • ಕಾಮೆಂಟ್ • share": "Like • Comment • Share",
  "Kosha ಭಾಷೆ / Language": "Kosha Language",
  ") • ವರದಿ:": ") • Reported by:",
  "ಸ್ನೇಹಿತರು ಮತ್ತು ಅನುಯಾಯಿಗಳನ್ನು ಯಾರು ನೋಡಬಹುದು": "Who can see your friends and followers",
  "ಎಲ್ಲರೂ": "Everyone",
  "ಸ್ನೇಹಿತರು ಮಾತ್ರ": "Friends only",
  "ನಾನು ಮಾತ್ರ": "Only me",
  "ನಮ್ಮ ಬಗ್ಗೆ": "About us",
  "ಗೌಪ್ಯತಾ ನೀತಿ": "Privacy Policy",
  "ನ್ಯಾಯಯುತ ಬಳಕೆ": "Fair Use",
  "ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳು": "Terms and Conditions",
  "ಕೋಶ ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ಮತ್ತು ಬರಹಗಳನ್ನು ಉಳಿಸುತ್ತದೆ.": "Kosha stores your profile and posts.",
  "ಚಾಟ್ ಮತ್ತು ಕಾಮೆಂಟ್ ಕೂಡ ಉಳಿಸಲ್ಪಡುತ್ತವೆ.": "Chats and comments are stored too.",
  "ದತ್ತಾಂಶ Firebase ಮತ್ತು Cloudinary ನಲ್ಲಿ ಸುರಕ್ಷಿತವಾಗಿ ಇಡಲಾಗುತ್ತದೆ.": "Your data is stored securely on Firebase and Cloudinary.",
  "ನಿಮ್ಮ ದತ್ತಾಂಶವನ್ನು ನಾವು ಯಾರಿಗೂ ಮಾರುವುದಿಲ್ಲ.": "We never sell your data to anyone.",
  "ಖಾತೆಯನ್ನು ಅಳಿಸಿದರೆ ನಿಮ್ಮ ಎಲ್ಲಾ ದತ್ತಾಂಶವೂ ಅಳಿಸಲ್ಪಡುತ್ತದೆ.": "Deleting your account deletes all your data.",
  "ಪ್ರಶ್ನೆಗಳಿದ್ದರೆ ನಮ್ಮನ್ನು ಇಮೇಲ್ ಮಾಡಿ.": "Questions? Email us.",
  "ಎಲ್ಲರೊಂದಿಗೆ ಗೌರವದಿಂದ ವರ್ತಿಸಿ.": "Be respectful to everyone.",
  "ದ್ವೇಷ, ಸ್ಪ್ಯಾಮ್ ಮತ್ತು ಅಶ್ಲೀಲ ವಿಷಯವನ್ನು ಪೋಸ್ಟ್ ಮಾಡಬೇಡಿ.": "Do not post hate, spam or explicit content.",
  "ನಿಮ್ಮ ಸ್ವಂತ ಬರಹಗಳನ್ನು ಮಾತ್ರ ಪೋಸ್ಟ್ ಮಾಡಿ.": "Post only your own work.",
  "ನಕಲಿ ಖಾತೆಗಳನ್ನು ರಚಿಸಬೇಡಿ.": "Do not create fake accounts.",
  "ದುರುಪಯೋಗ ಕಂಡರೆ ವರದಿ ಮಾಡಿ.": "Report abuse when you see it.",
  "ನಿಯಮ ಮೀರಿದರೆ ಬರಹ ಅಥವಾ ಖಾತೆಯನ್ನು ತೆಗೆಯಬಹುದು.": "Violations can lead to removal of posts or accounts.",
  "ಕೋಶವನ್ನು ನಿಮ್ಮ ಸ್ವಂತ ಜವಾಬ್ದಾರಿಯಲ್ಲಿ ಬಳಸಿ.": "Use Kosha at your own risk.",
  "ನಿಮ್ಮ ಬರಹಗಳ ಮಾಲೀಕತ್ವ ನಿಮಗೆ ಸೇರಿದ್ದು; ಕೋಶದಲ್ಲಿ ತೋರಿಸಲು ನೀವು ಅನುಮತಿ ನೀಡುತ್ತೀರಿ.": "You own your content and give Kosha a licence to display it.",
  "ಸೇವೆಯಲ್ಲಿ ಬದಲಾವಣೆಗಳಾಗಬಹುದು.": "The service may change over time.",
  "ನಿಯಮ ಮೀರಿದರೆ ಖಾತೆಯನ್ನು ತೆಗೆಯಬಹುದು.": "Accounts violating the rules can be removed.",
  "ಸ್ನೇಹಿತರು ಅಥವಾ ಅನುಯಾಯಿಗಳಿಗೆ ಮಾತ್ರ ಮೆಸೇಜ್ ಮಾಡಬಹುದು.": "Only friends or followers can message.",
  "ಫೈಲ್ upload ಆಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.": "Could not upload the file. Try again.",
  "📷 ಫೋಟೋ": "📷 Photo",
  "🎬 ವಿಡಿಯೋ": "🎬 Video",
  "ಲಿಂಕ್ ನಕಲಿಸಿ": "Copy link",
  "ಲಿಂಕ್ ನಕಲಿಸಲಾಗಲಿಲ್ಲ.": "Could not copy the link.",
  "ಕೋಶವನ್ನು ಹಂಚಿಕೊಳ್ಳಿ": "Share Kosha",
  "ಫೋಟೋ / ವಿಡಿಯೋ ಕಳುಹಿಸಿ": "Send a photo / video",
  "ತೆಗೆದುಹಾಕಿ": "Remove",
  "ಈಗೇನು ಯೋಚಿಸುತ್ತಿದ್ದೀರಿ?": "What's on your mind?",
  "ಇನ್ನೂ ಯಾವ ಸ್ನೇಹಿತರೂ ಇಲ್ಲ.": "No friends yet.",
  "ರದ್ದುಮಾಡಿ": "Cancel",
  "ಪ್ರೊಫೈಲ್ ಲಾಕ್": "Profile lock",
  "ಲಾಕ್ ಮಾಡಿದ ಪ್ರೊಫೈಲ್ ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ ಕಾಣಿಸುತ್ತದೆ — ಅನುಯಾಯಿಗಳಿಗೂ ಕಾಣಿಸುವುದಿಲ್ಲ.": "A locked profile is visible only to friends — not even to followers.",
  "ಈ ಪ್ರೊಫೈಲ್ ಲಾಕ್ ಆಗಿದೆ.": "This profile is locked.",
  "ಈ ಪ್ರೊಫೈಲ್ ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ ಕಾಣಿಸುತ್ತದೆ.": "This profile is visible only to friends.",
  "ಆಸಕ್ತಿ ಇಲ್ಲ": "Not interested",
  "ಈ ಬರಹವನ್ನು ಮರೆಮಾಡಲಾಗಿದೆ": "This post has been hidden",
  "ಪ್ರೀತಿ": "Love",
  "ದುಃಖ": "Sad",
  "ಹಂಚಿಕೆಗಳು": "Shares",
  "ಹೆಚ್ಚಿನ ಆಯ್ಕೆಗಳು": "More options",
  "Reaction ಮಾಡಲಾಗಲಿಲ್ಲ.": "Could not react.",
};
function t(s) {
  if (state.lang === "en" && s) return I18N_EN[s] ?? s;
  return s;
}
const NAV_LABELS = { feed: "ಮುಖಪುಟ", friends: "ಸ್ನೇಹಿತರು", notifications: "ಅಧಿಸೂಚನೆಗಳು", profile: "ಪ್ರೊಫೈಲ್" };
function applyNavLang() {
  document.querySelectorAll("#topNav a[data-nav]").forEach((a) => {
    const label = t(NAV_LABELS[a.dataset.nav] || "");
    if (label) { a.setAttribute("aria-label", label); a.title = label; }
  });
  const searchBtn = document.querySelector(".search-btn");
  if (searchBtn) { const l = t(t("ಹುಡುಕಿ")); searchBtn.setAttribute("aria-label", l); searchBtn.title = l; }
}
async function setLang(lang) {
  state.lang = lang === "en" ? "en" : "kn";
  try { localStorage.setItem("kosha-lang", state.lang); } catch (e) {}
  if (state.user && state.profile) {
    updateDoc(doc(db, "users", state.user.uid), { language: state.lang }).catch(() => {});
  }
  applyNavLang();
  route();
}
// ಉಳಿಸಿದ ಭಾಷೆ ಇದ್ದರೆ ಅದನ್ನು ಬಳಸಿ.
try { const _sl = localStorage.getItem("kosha-lang"); if (_sl === "en" || _sl === "kn") state.lang = _sl; } catch (e) {}
const VERIFIED_USERNAMES = [];
function badgeFor(username) {
  if (!username) return null;
  const u = String(username).toLowerCase();
  if (OFFICIAL_USERNAMES.includes(u)) return "official";
  if (VERIFIED_USERNAMES.includes(u)) return "verified";
  return null;
}
function badgeHtml(username, size = 16) {
  const kind = badgeFor(username);
  if (!kind) return "";
  const title = kind === "official" ? "Kosha Official" : "Verified";
  // FB ತರಹ 3D: ಮೇಲಿಂದ ಬೆಳಕು, ಕೆಳಗೆ ಗಾಢ — gradient + highlight + ನೆರಳು.
  const gradId = kind === "official" ? "vBadgeGold" : "vBadgeBlue";
  const c1 = kind === "official" ? "#FEF08A" : "#93C5FD";
  const c2 = kind === "official" ? "#FACC15" : "#1877F2";
  const c3 = kind === "official" ? "#CA8A04" : "#0B5ED7";
  const check = kind === "official" ? "#111111" : "#FFFFFF";
  return `<span class="v-badge v-${kind}" title="${title}"><svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-label="${title}"><defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset=".55" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></linearGradient></defs><circle cx="12" cy="12" r="11" fill="url(#${gradId})" stroke="rgba(0,0,0,.18)" stroke-width=".8"/><ellipse cx="12" cy="7.2" rx="7" ry="3.6" fill="#FFFFFF" opacity=".38"/><path d="M6.5 12.5l3.5 3.5L17.5 8.5" fill="none" stroke="${check}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
}

// ---------- ಕಾಯ್ದಿರಿಸಿದ ಬಳಕೆದಾರ ಹೆಸರುಗಳು ----------
// ಇವುಗಳನ್ನು ಯಾರೂ ತೆಗೆದುಕೊಳ್ಳಲು ಆಗುವುದಿಲ್ಲ (ಅಧಿಕೃತ ಹೆಸರಿನ ಅನುಕರಣೆ ತಡೆಯಲು).
// @kosha_offical ಇದರಲ್ಲಿ ಇಲ್ಲ — ಅದನ್ನು ಅವನು ಸ್ವತಃ ರಚಿಸಬೇಕು.
const RESERVED_USERNAMES = ["kosha", "kosha_official", "koshaoffical"];
function isUsernameReserved(username) {
  return RESERVED_USERNAMES.includes(String(username || "").toLowerCase());
}

function needsSetup() {
  if (isFirebaseConfigured) return false;
  toast(t("Firebase setup ಬಾಕಿ ಇದೆ — ಕೆಳಗಿನ ಹಂತಗಳನ್ನು ನೋಡಿ"));
  location.hash = "#/";
  return true;
}

function requireAuth() {
  if (!isFirebaseConfigured) return needsSetup();
  if (!state.user) {
    toast(t("ಮೊದಲು ಲಾಗಿನ್ ಮಾಡಿ"));
    location.hash = "#/login";
    return false;
  }
  if (!state.profile) {
    toast(t("ಮೊದಲು ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ರಚಿಸಿ"));
    location.hash = "#/setup-profile";
    return false;
  }
  return true;
}

// ---------------- ಅಧಿಸೂಚನೆ ಸಹಾಯಕ ----------------
// ವಿಫಲವಾದರೆ ಮುಖ್ಯ ಕ್ರಿಯೆಗೆ (like/comment/ಸ್ನೇಹ) ತೊಂದರೆ ಆಗುವುದಿಲ್ಲ —
// fire-and-forget: ತನ್ನದೇ ಕ್ರಿಯೆಗೆ ಅಧಿಸೂಚನೆ ಹೋಗುವುದಿಲ್ಲ.
async function sendNotification(toUid, type, text, postId, chatId) {
  if (!toUid || !state.user || toUid === state.user.uid) return;
  try {
    await addDoc(collection(db, "notifications"), {
      to: toUid,
      from: state.user.uid,
      fromName: state.profile?.displayName || t("ಯಾರೋ"),
      type,
      text,
      postId: postId || null,
      chatId: chatId || null,
      createdAt: serverTimestamp(),
      read: false,
    });
  } catch (e) { console.error(e); }
}

// ---------------- ಚಿತ್ರ ಸಂಸ್ಕರಣೆ (client-side resize + compress) ----------------
function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("unsupported-format")); };
    img.src = url;
  });
}

async function processImage(file, maxDim = 1200) {
  // HEIC/HEIF ಫೋಟೋಗಳು (iPhone) ಬಹಳಷ್ಟು browser ಗಳಲ್ಲಿ <img> ನಲ್ಲಿ ತೆರೆಯುವುದಿಲ್ಲ.
  const type = (file.type || "").toLowerCase();
  if (type === "image/heic" || type === "image/heif" || /\.hei[cf]$/i.test(file.name || "")) {
    throw new Error("unsupported-format");
  }
  const img = await loadImageFile(file);
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  canvas.getContext("2d").drawImage(img, 0, 0, w, h);
  return new Promise((resolve, reject) => canvas.toBlob((b) => {
    if (b) resolve(b);
    else reject(new Error("image-read-failed"));
  }, "image/jpeg", 0.82));
}

// ---------------- ಫೋಟೋ ಅಪ್‌ಲೋಡ್ (Cloudinary, unsigned) ----------------
// Firebase Storage ಗೆ Blaze billing ಬೇಕು (ಹೊಸ Firebase ನಿಯಮ) — ಅದಕ್ಕಾಗಿ
// ಫೋಟೋಗಳನ್ನು Cloudinary free tier ಗೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಲಾಗುತ್ತದೆ. Cloudinary
// ಸಂರಚನೆ ಇಲ್ಲದಿದ್ದರೆ ದೋಷ ಎಸೆಯಲಾಗುತ್ತದೆ; ಕರೆಯುವ ಕಡೆ ಅದನ್ನು ಹಿಡಿದು
// ಬರಹ/ಕಥೆ/ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ಫೋಟೋ ಇಲ್ಲದೆ ಮುಂದುವರಿಸಲಾಗುತ್ತದೆ.
async function uploadImage(blob, folder) {
  if (!isCloudinaryConfigured) throw new Error("cloudinary-not-configured");
  const fd = new FormData();
  fd.append("file", blob);
  fd.append("upload_preset", cloudinaryConfig.uploadPreset);
  fd.append("folder", folder);
  let res;
  try {
    res = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudinaryConfig.cloudName}/image/upload`,
      { method: "POST", body: fd }
    );
  } catch (e) {
    throw new Error("upload-network-error");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.secure_url) {
    throw new Error(data?.error?.message || "upload-failed");
  }
  return data.secure_url;
}

// ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ವಿಫಲವಾದಾಗ ಸ್ನೇಹಪೂರ್ವಕ ಸಂದೇಶ ತೋರಿಸಿ; ಬರಹವನ್ನು
// ಫೋಟೋ ಇಲ್ಲದೆ ಪ್ರಕಟಿಸಲು ಕರೆಯುವ ಕಡೆ ಮುಂದುವರಿಯುತ್ತದೆ.
function handleUploadError(err) {
  console.error(err);
  if (err && err.message === "cloudinary-not-configured") {
    toast(t("ಫೋಟೋ setup ಬಾಕಿ ಇದೆ — Cloudinary ಸಂರಚನೆ ಬೇಕು"));
  } else {
    toast(t("ಫೋಟೋ ಅಪ್\u200cಲೋಡ್ ಆಗಲಿಲ್ಲ — ಫೋಟೋ ಇಲ್ಲದೆ ಮುಂದುವರಿಸಲಾಗುತ್ತಿದೆ"));
  }
}

// ವಿಡಿಯೋ ಅಪ್‌ಲೋಡ್ (Cloudinary, unsigned — ಫೋಟೋದಂತೆಯೇ, /video/upload).
// 50MB ಮಿತಿ — free tier quota ಉಳಿಸಲು.
async function uploadVideo(file, folder) {
  if (!isCloudinaryConfigured) throw new Error("cloudinary-not-configured");
  if ((file.size || 0) > 50 * 1024 * 1024) throw new Error("video-too-big");
  const fd = new FormData();
  fd.append("file", file);
  fd.append("upload_preset", cloudinaryConfig.uploadPreset);
  fd.append("folder", folder);
  let res;
  try {
    res = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudinaryConfig.cloudName}/video/upload`,
      { method: "POST", body: fd }
    );
  } catch (e) {
    throw new Error("upload-network-error");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.secure_url) {
    throw new Error(data?.error?.message || "upload-failed");
  }
  return data.secure_url;
}

// ಬರಹದ ಮಾಧ್ಯಮ: ವಿಡಿಯೋ ಇದ್ದರೆ video player, ಫೋಟೋ ಇದ್ದರೆ img.
function mediaHtml(p) {
  if (p.videoURL) return `<video class="post-media" src="${esc(p.videoURL)}" controls preload="metadata" playsinline></video>`;
  if (p.photoURL) return `<img class="post-photo" src="${esc(p.photoURL)}" alt="" loading="lazy">`;
  return "";
}

function tagChipsHtml(tags) {
  const list = (tags || []).filter(Boolean);
  if (!list.length) return "";
  return `<div class="tag-row">${list.map((t) => `<button class="tag-chip" data-tag="${esc(t)}">#${esc(t)}</button>`).join("")}</div>`;
}

// ---------------- ಸ್ನೇಹಿತರ ಸಹಾಯಕಗಳು ----------------
async function loadFriends() {
  state.friends = new Set();
  if (!state.user) return;
  try {
    const snap = await getDocs(collection(db, "friends", state.user.uid, "list"));
    snap.forEach((d) => state.friends.add(d.id));
  } catch (e) { /* ಪಟ್ಟಿ ಖಾಲಿ ಇರಬಹುದು */ }
}

async function loadFollowing() {
  state.following = new Set();
  if (!state.user) return;
  try {
    const snap = await getDocs(query(collection(db, "follows"), where("followerId", "==", state.user.uid)));
    snap.forEach((d) => state.following.add(d.data().followingId));
  } catch (e) { /* ಪಟ್ಟಿ ಖಾಲಿ ಇರಬಹುದು */ }
}

function isFriend(uid) { return state.friends.has(uid); }

async function areFriends(a, b) {
  if (!a || !b || a === b) return a === b;
  try {
    const s = await getDoc(doc(db, "friends", a, "list", b));
    return s.exists();
  } catch (e) { return false; }
}

// ಮೆಸೇಜ್: ಸ್ನೇಹಿತರು, ನಾನು ಅನುಸರಿಸುವವರು, ಅಥವಾ ನನ್ನನ್ನು ಅನುಸರಿಸುವವರಿಗೆ ಮಾತ್ರ.
async function canMessageWith(uid) {
  if (!state.user || !uid || uid === state.user.uid) return false;
  if (state.friends.has(uid)) return true;
  if (state.following.has(uid)) return true;
  try {
    const s = await getDoc(doc(db, "follows", `${uid}_${state.user.uid}`));
    return s.exists();
  } catch (e) { return false; }
}

async function canViewProfile(profileUser, viewerUid) {
  if (!profileUser) return false;
  if (viewerUid && viewerUid === profileUser.uid) return true;
  // ಲಾಕ್: ಮಾಲೀಕರು ಅಥವಾ ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ.
  if (profileUser.privacy?.profileLocked === true) {
    if (!viewerUid) return false;
    return areFriends(viewerUid, profileUser.uid);
  }
  if (profileUser.privacy?.profileVisibility === "public") return true;
  if (!viewerUid) return false;
  return areFriends(viewerUid, profileUser.uid);
}

// ---------------- ಇನ್‌ಬಾಕ್ಸ್ (1-to-1 ಚಾಟ್) ----------------
// ಒಬ್ಬ ಜೋಡಿಗೆ ಒಂದೇ ಚಾಟ್: doc id = ಇಬ್ಬರ uid ಗಳನ್ನು sort ಮಾಡಿ "_" ಸೇರಿಸಿದ್ದು.
function chatIdFor(a, b) { return [a, b].sort().join("_"); }

function stopChatListener() {
  if (chatUnsub) { chatUnsub(); chatUnsub = null; }
}

// ಇನ್‌ಬಾಕ್ಸ್ badge: ನನ್ನ ಎಲ್ಲಾ ಚಾಟ್‌ಗಳ ಓದದ ಮೆಸೇಜ್‌ಗಳ ಒಟ್ಟು ಎಣಿಕೆ (live).
// array-contains ಮಾತ್ರ — composite index ಬೇಡ; ಮೊತ್ತವನ್ನು client ನಲ್ಲೇ ಲೆಕ್ಕ.
function startInboxListener() {
  if (inboxUnsub) { inboxUnsub(); inboxUnsub = null; }
  if (!state.user) return;
  const q = query(collection(db, "chats"), where("participants", "array-contains", state.user.uid));
  inboxUnsub = onSnapshot(q, (snap) => {
    const badge = $("#inboxBadge");
    if (!badge) return;
    let n = 0;
    snap.forEach((d) => { n += d.data().unread?.[state.user.uid] || 0; });
    badge.textContent = n > 9 ? "9+" : String(n);
    badge.hidden = n === 0;
  }, () => {});
}

function stopInboxListener() {
  if (inboxUnsub) { inboxUnsub(); inboxUnsub = null; }
}

// ---------------- Router ----------------
const routes = [
  { re: /^#\/?$/, fn: renderHome, nav: "feed", page: "feed" },
  { re: /^#\/about$/, fn: renderAbout, nav: "", page: "about" },
  { re: /^#\/post\/([\w-]+)$/, fn: (m) => renderPost(m[1]), nav: "feed", page: "post" },
  { re: /^#\/u\/([a-z0-9_]+)$/, fn: (m) => renderProfileByUsername(m[1]), nav: "profile", page: "profile" },
  { re: /^#\/profile$/, fn: renderOwnProfile, nav: "profile", page: "profile" },
  { re: /^#\/friends$/, fn: renderFriends, nav: "friends", page: "friends" },
  { re: /^#\/settings$/, fn: renderSettings, nav: "profile", page: "settings" },
  { re: /^#\/notifications$/, fn: renderNotifications, nav: "notifications", page: "notifications" },
  { re: /^#\/inbox$/, fn: renderInbox, nav: "inbox", page: "inbox" },
  { re: /^#\/chat\/([\w-]+)$/, fn: (m) => renderChat(m[1]), nav: "inbox", page: "chat" },
  { re: /^#\/search$/, fn: renderSearch, nav: "", page: "search" },
  { re: /^#\/write$/, fn: renderWrite, nav: "", page: "create" },
  { re: /^#\/reports$/, fn: renderReports, nav: "", page: "reports" },
  { re: /^#\/privacy$/, fn: renderPrivacy, nav: "", page: "settings" },
  { re: /^#\/fair-use$/, fn: renderFairUse, nav: "", page: "settings" },
  { re: /^#\/terms$/, fn: renderTerms, nav: "", page: "settings" },
  { re: /^#\/login$/, fn: renderLogin, nav: "", page: "login" },
  { re: /^#\/setup-profile$/, fn: renderProfileSetup, nav: "", page: "setup" },
];

// ಪ್ರತಿ ಪುಟಕ್ಕೂ ತನ್ನದೇ ಶೈಲಿ (body.page-* class) — styles.css ನೋಡಿ.
// page-* class ಗಳನ್ನು ಬದಲಾಯಿಸುವಾಗ ಹಳೆಯ ಎಲ್ಲಾ class ಗಳನ್ನೂ ತೆಗೆದುಹಾಕಿ.
const PAGE_CLASSES = ["page-feed", "page-post", "page-profile", "page-friends", "page-settings", "page-create", "page-about", "page-login", "page-setup", "page-stories", "page-notifications", "page-inbox", "page-chat", "page-search", "page-reports"];
function setPageClass(page) {
  document.body.classList.remove(...PAGE_CLASSES);
  if (page) document.body.classList.add(`page-${page}`);
}

function setActiveNav(nav) {
  document.querySelectorAll("[data-nav]").forEach((a) => {
    a.classList.toggle("active", a.dataset.nav === nav);
  });
}

async function route() {
  // ಚಾಟ್ ಪುಟದಿಂದ ಹೊರಹೋದರೆ ಮೆಸೇಜ್ listener ನಿಲ್ಲಿಸಿ (ಹಳೆಯ DOM ಗೆ ಬರೆಯುವುದು ಬೇಡ).
  stopChatListener();
  closePostMenu();
  closeReactionPicker();
  // ಲಾಗಿನ್ ಪರದೆಯ full-screen ಶೈಲಿಯನ್ನು ಪ್ರತಿ route ನಲ್ಲೂ ಮೊದಲು ತೆಗೆದುಹಾಕಿ;
  // renderLogin ಅಗತ್ಯವಿದ್ದರೆ ಅದನ್ನು ಮತ್ತೆ ಹಾಕುತ್ತದೆ.
  document.body.classList.remove("login-screen");
  const hash = location.hash || "#/";
  for (const r of routes) {
    const m = hash.match(r.re);
    if (m) {
      setActiveNav(r.nav);
      setPageClass(r.page);
      applyNavLang();
      // Slide ಕೂಡಲೇ ಶುರು — data ಬರುವವರೆಗೆ ಕಾಯದೆ skeleton ಜೊತೆಗೆ slide ಆಗುತ್ತದೆ.
      // Drag-commit ನಿಂದ ಬಂದರೆ slide ಬೇಡ (peek ಈಗಾಗಲೇ ಆ ಜಾಗದಲ್ಲಿದೆ).
      view.classList.remove("view-in", "view-in-prev");
      void view.offsetWidth;
      if (skipSlideOnce) { skipSlideOnce = false; } else {
        view.classList.add(swipeDir === "prev" ? "view-in-prev" : "view-in");
      }
      swipeDir = null;
      try { await r.fn(m); } catch (e) { console.error(e); view.innerHTML = errorCard(t("ಏನೋ ತಪ್ಪಾಗಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.")); }
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
  }
  location.hash = "#/";
}

function errorCard(msg) {
  return `<div class="card center"><p>${esc(msg)}</p><a class="btn" href="#/">${t("ಮುಖಪುಟಕ್ಕೆ ಹೋಗಿ")}</a></div>`;
}

function loadingHtml(text = t("ಲೋಡ್ ಆಗುತ್ತಿದೆ...")) {
  return `<div class="card center muted">${esc(text)}</div>`;
}

// Skeleton loading cards (feed ಲೋಡ್ ಆಗುವಾಗ ಕಾಣುವ ಬೂದು ಬ್ಲಾಕ್‌ಗಳು).
function skeletonHtml(n = 3) {
  return Array.from({ length: n }, () => `
    <div class="card" aria-hidden="true">
      <div class="skel-row"><span class="skel skel-avatar"></span><span class="skel skel-line" style="width:40%"></span></div>
      <div class="skel skel-line" style="width:85%"></div>
      <div class="skel skel-line" style="width:65%"></div>
      <div class="skel skel-block"></div>
    </div>`).join("");
}

// ಪೋಸ್ಟ್ ಫೋಟೋಗಳು ಲೋಡ್ ಆದಮೇಲೆ ನಿಧಾನವಾಗಿ ಕಾಣಿಸಿಕೊಳ್ಳಲಿ.
function armPhotoFade(root) {
  (root || document).querySelectorAll(".post-photo").forEach((img) => {
    const show = () => img.classList.add("loaded");
    if (img.complete) show();
    else { img.addEventListener("load", show); img.addEventListener("error", show); }
  });
}

// ---------------- Header ----------------
function renderTopActions() {
  const el = $("#topActions");
  if (!isFirebaseConfigured) { el.innerHTML = ""; return; }
  if (state.user && state.profile) {
    el.innerHTML = `
      <button class="bell-btn" id="inboxBtn" type="button" title="${t("ಇನ್\u200cಬಾಕ್ಸ್")}" aria-label="${t("ಇನ್\u200cಬಾಕ್ಸ್")}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <span class="bell-badge" id="inboxBadge" hidden>0</span>
      </button>
      <div class="avatar-menu">
        <button class="avatar-btn" id="avatarBtn" type="button" aria-label="${t("ಮೆನು")}" title="${t("ಮೆನು")}">${avatarHtml(state.profile, 36).replace('class="avatar"', 'class="top-avatar"').replace('class="avatar-initial"', 'class="top-avatar-initial"')}</button>
        <div class="avatar-dropdown" id="avatarDropdown" hidden>
          <a href="#/profile">${t("ನನ್ನ ಪ್ರೊಫೈಲ್")}</a>
          <a href="#/settings">${t("ಸೆಟ್ಟಿಂಗ್ಸ್")}</a>
          ${isKoshaOfficialUser() ? `<a href="#/reports">${t("ವರದಿಗಳು")}</a>` : ""}
          <button type="button" id="logoutBtn">${t("ಲಾಗ್ಔಟ್")}</button>
        </div>
      </div>`;
    $("#inboxBtn").onclick = () => { location.hash = "#/inbox"; };
    $("#avatarBtn").onclick = () => {
      const dd = $("#avatarDropdown");
      dd.hidden = !dd.hidden;
    };
    $("#avatarDropdown").addEventListener("click", (e) => {
      if (e.target.closest("a, button")) $("#avatarDropdown").hidden = true;
    });
    $("#logoutBtn").onclick = async () => {
      await signOut(auth);
      toast(t("ಲಾಗ್ಔಟ್ ಆಗಿದೆ"));
      location.hash = "#/";
    };
  } else if (state.user) {
    el.innerHTML = `<a class="btn btn-gold btn-sm" href="#/setup-profile">${t("ಪ್ರೊಫೈಲ್ ರಚಿಸಿ")}</a>`;
  } else {
    el.innerHTML = `<a class="btn btn-gold btn-sm" href="#/login">${t("ಲಾಗಿನ್")}</a>`;
  }
}

// Avatar dropdown ಹೊರಗೆ ಎಲ್ಲಾದರೂ click ಮಾಡಿದರೆ ಮುಚ್ಚಿ (ಒಮ್ಮೆ ಮಾತ್ರ ನೋಂದಾಯಿಸಿ).
document.addEventListener("click", (e) => {
  const dd = $("#avatarDropdown");
  if (dd && !dd.hidden && !e.target.closest(".avatar-menu")) dd.hidden = true;
});

// Bell badge: ಓದದ ಅಧಿಸೂಚನೆಗಳ ಎಣಿಕೆ (live). ಒಂದೇ where — composite index ಬೇಡ.
function startNotifListener() {
  if (notifUnsub) { notifUnsub(); notifUnsub = null; }
  if (!state.user) return;
  const q = query(collection(db, "notifications"), where("to", "==", state.user.uid));
  notifUnsub = onSnapshot(q, (snap) => {
    const badge = $("#navBellBadge");
    if (!badge) return;
    let n = 0;
    snap.forEach((d) => { if (d.data().read === false) n++; });
    badge.textContent = n > 9 ? "9+" : String(n);
    badge.hidden = n === 0;
  }, () => {});
}

function stopNotifListener() {
  if (notifUnsub) { notifUnsub(); notifUnsub = null; }
}

// ---------------- Auth state ----------------
if (isFirebaseConfigured) {
  onAuthStateChanged(auth, async (user) => {
    state.user = user;
    state.profile = null;
    state.friends = new Set();
    if (user) {
      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        if (snap.exists()) {
          state.profile = { uid: user.uid, ...snap.data() };
          if (state.profile.language === "en" || state.profile.language === "kn") {
            state.lang = state.profile.language;
            try { localStorage.setItem("kosha-lang", state.lang); } catch (e) {}
          }
          await loadFriends();
          await loadFollowing();
        }
      } catch (e) { console.error(e); }
      if (!state.profile && !location.hash.startsWith("#/setup-profile") && !location.hash.startsWith("#/login")) {
        location.hash = "#/setup-profile";
      }
    } else {
      stopNotifListener();
      stopInboxListener();
    }
    renderTopActions();
    startNotifListener();
    startInboxListener();
    route();
  });
}

window.addEventListener("hashchange", route);

// ---------------- Tab ಗಳ ನಡುವೆ ಬೆರಳಿನಿಂದ swipe (FB ತರಹ) ----------------
// Top nav ನ 5 tab ಗಳು ಕ್ರಮವಾಗಿ: ಮುಖಪುಟ, ಬರೆಯಿರಿ, ಸ್ನೇಹಿತರು, ಇನ್‌ಬಾಕ್ಸ್, ಪ್ರೊಫೈಲ್.
// ಎಡಕ್ಕೆ swipe → ಮುಂದಿನ tab; ಬಲಕ್ಕೆ swipe → ಹಿಂದಿನ tab. ಮೊದಲ/ಕೊನೆಯಲ್ಲಿ ನಿಲ್ಲುತ್ತದೆ.
// ಲಂಬ scroll ಗೆ ತೊಂದರೆಯಿಲ್ಲ: ಅಡ್ಡ ಚಲನೆ ಸ್ಪಷ್ಟವಾಗಿ ಹೆಚ್ಚಿದ್ದರೆ ಮಾತ್ರ swipe.
// Input/textarea ಒಳಗೆ swipe ಮಾಡಿದರೆ ಬರೆಯುವುದಕ್ಕೆ ಬಿಡಲಾಗುತ್ತದೆ.
const SWIPE_TABS = ["#/", "#/friends", "#/notifications", "#/profile"];
let swipeDir = null; // "next" | "prev" — route() slide ದಿಕ್ಕಿಗೆ (tap ನಿಂದ ಬಂದಾಗ ಮಾತ್ರ)
let swipeStart = null;
let swipeDrag = null; // finger-drag ನಡೆಯುತ್ತಿರುವಾಗಿನ ಸ್ಥಿತಿ
let dragGen = 0; // ಹಳೆಯ setTimeout ಗಳು ಹೊಸ drag ಅನ್ನು ಹಾಳುಮಾಡದಿರಲು
let skipSlideOnce = false; // drag-commit ಆದಮೇಲೆ route() slide ಬೇಡ — peek ಈಗಾಗಲೇ ಜಾಗದಲ್ಲಿದೆ

function swipeTabIndex() {
  return SWIPE_TABS.indexOf(location.hash || "#/");
}

// FB ತರಹ finger-drag swipe: page ಬೆರಳಿನ ಜೊತೆಗೇ ಚಲಿಸುತ್ತದೆ — ಎಡಕ್ಕೂ ಬಲಕ್ಕೂ ಒಂದೇ speed.
// Drag ಮಾಡುವಾಗ ಮುಂದಿನ tab ನ skeleton (peek) ಹಿಂದಿನಿಂದ ಬರುತ್ತದೆ; ಬೆರಳು ಬಿಟ್ಟರೆ
// ಸಾಕಷ್ಟು ದೂರ/ವೇಗ ಇದ್ದರೆ ಪೂರ್ತಿ ಹೋಗಿ tab ಬದಲಾಗುತ್ತದೆ, ಇಲ್ಲದಿದ್ದರೆ ಹಿಂದೆ snap ಆಗುತ್ತದೆ.
const dragPeek = document.createElement("div");
dragPeek.id = "dragPeek";
dragPeek.setAttribute("aria-hidden", "true");
document.body.appendChild(dragPeek);

function peekHtml(tab) {
  if (tab === "#/") return `
    <div class="chips"><span class="skel skel-line" style="width:64px;height:30px;border-radius:999px;margin:0"></span><span class="skel skel-line" style="width:56px;height:30px;border-radius:999px;margin:0"></span><span class="skel skel-line" style="width:56px;height:30px;border-radius:999px;margin:0"></span></div>
    ${skeletonHtml(3)}`;
  if (tab === "#/create") return `
    <div class="card"><div class="skel skel-line" style="width:50%"></div><div class="skel skel-block" style="height:120px"></div><div class="skel skel-line" style="width:35%"></div></div>
    ${skeletonHtml(1)}`;
  if (tab === "#/friends") return `
    <div class="card"><div class="skel skel-line" style="width:90%"></div></div>
    ${skeletonHtml(3)}`;
  if (tab === "#/inbox") return skeletonHtml(4);
  if (tab === "#/profile") return `
    <div class="card center"><span class="skel skel-avatar" style="width:84px;height:84px;border-radius:50%;margin:0 auto"></span><div class="skel skel-line" style="width:40%;margin:12px auto"></div><div class="skel skel-line" style="width:60%;margin:0 auto"></div></div>
    ${skeletonHtml(2)}`;
  return skeletonHtml(3);
}

function initSwipeNav() {
  const resetDrag = (gen) => {
    if (gen !== undefined && gen !== dragGen) return;
    dragPeek.style.display = "none";
    view.style.transition = "";
    view.style.transform = "";
    swipeDrag = null;
  };

  view.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) { swipeStart = null; swipeDrag = null; return; }
    if (swipeTabIndex() === -1) { swipeStart = null; return; }
    const t = e.target;
    if (t.closest("input, textarea, select, [contenteditable='true']")) { swipeStart = null; return; }
    // ಅಡ್ಡಲಾಗಿ scroll ಆಗುವ ಅಂಶದೊಳಗೆ swipe ಮಾಡಿದರೆ ಅದನ್ನು ಬಿಡಿ (ಉದಾ: story ಸಾಲು).
    let el = t;
    while (el && el !== view) {
      if (el.scrollWidth > el.clientWidth + 4) { swipeStart = null; return; }
      el = el.parentElement;
    }
    dragGen++;
    resetDrag();
    swipeStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }, { passive: true });

  view.addEventListener("touchmove", (e) => {
    if (!swipeStart) return;
    const dx = e.touches[0].clientX - swipeStart.x;
    const dy = e.touches[0].clientY - swipeStart.y;
    if (!swipeDrag) {
      // ಅಡ್ಡ drag ಖಚಿತವಾಗುವವರೆಗೆ ಏನೂ ಮಾಡಬೇಡಿ (ಲಂಬ scroll ಗೆ ತೊಂದರೆಯಿಲ್ಲ).
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      e.preventDefault();
      const i = swipeTabIndex();
      const dir = dx < 0 ? "next" : "prev"; // ಎಡಕ್ಕೆ = ಮುಂದಿನ tab
      const target = dir === "next" ? i + 1 : i - 1;
      const r = view.getBoundingClientRect();
      if (target < 0 || target >= SWIPE_TABS.length) {
        swipeDrag = { clamped: true, dir }; // ಕೊನೆಯ tab — rubber-band ಮಾತ್ರ
        return;
      }
      swipeDrag = { clamped: false, dir, target: SWIPE_TABS[target], width: r.width };
      dragPeek.innerHTML = peekHtml(SWIPE_TABS[target]);
      dragPeek.style.display = "block";
      dragPeek.style.top = r.top + "px";
      dragPeek.style.left = r.left + "px";
      dragPeek.style.width = r.width + "px";
      dragPeek.style.height = r.height + "px";
      dragPeek.style.transition = "none";
      dragPeek.style.transform = `translateX(${dir === "next" ? r.width : -r.width}px)`;
      view.style.transition = "none";
      view.style.transform = `translateX(${dx}px)`;
      return;
    }
    e.preventDefault();
    if (swipeDrag.clamped) {
      // Rubber-band: ಬೆರಳಿನ 1/4 ಮಾತ್ರ ಚಲಿಸಲಿ.
      view.style.transition = "none";
      view.style.transform = `translateX(${dx * 0.25}px)`;
      return;
    }
    // ಬೆರಳಿನ ಜೊತೆಗೇ 1:1 — ಎಡಕ್ಕೂ ಬಲಕ್ಕೂ ಒಂದೇ speed.
    view.style.transform = `translateX(${dx}px)`;
    const off = swipeDrag.dir === "next" ? swipeDrag.width : -swipeDrag.width;
    dragPeek.style.transform = `translateX(${off + dx}px)`;
  }, { passive: false });

  const finishDrag = (e) => {
    if (!swipeStart) return;
    const dx = e.changedTouches[0].clientX - swipeStart.x;
    const dt = Math.max(1, Date.now() - swipeStart.t);
    swipeStart = null;
    if (!swipeDrag) return; // ಅಡ್ಡ drag ಶುರುವಾಗಲೇ ಇಲ್ಲ — tap/scroll
    const drag = swipeDrag;
    swipeDrag = null;
    const velocity = Math.abs(dx) / dt; // px per ms
    if (drag.clamped) {
      view.style.transition = "transform .25s cubic-bezier(.22,.9,.3,1)";
      view.style.transform = "";
      const g = dragGen;
      setTimeout(() => resetDrag(g), 260);
      return;
    }
    const commit = Math.abs(dx) > drag.width * 0.28 || (Math.abs(dx) > 60 && velocity > 0.5);
    const end = drag.dir === "next" ? -drag.width : drag.width;
    if (commit) {
      // ಪೂರ್ತಿ slide-out ಮಾಡಿ, ಆಮೇಲೆ tab ಬದಲಾಯಿಸಿ.
      view.style.transition = "transform .18s ease-out";
      view.style.transform = `translateX(${end}px)`;
      dragPeek.style.transition = "transform .18s ease-out";
      dragPeek.style.transform = "translateX(0)";
      const g = dragGen;
      setTimeout(() => {
        if (g !== dragGen) return;
        resetDrag();
        skipSlideOnce = true;
        location.hash = drag.target;
      }, 190);
    } else {
      // ಹಿಂದೆ snap ಮಾಡಿ.
      view.style.transition = "transform .25s cubic-bezier(.22,.9,.3,1)";
      view.style.transform = "";
      dragPeek.style.transition = "transform .25s cubic-bezier(.22,.9,.3,1)";
      dragPeek.style.transform = `translateX(${drag.dir === "next" ? drag.width : -drag.width}px)`;
      const g = dragGen;
      setTimeout(() => resetDrag(g), 260);
    }
  };

  view.addEventListener("touchend", finishDrag, { passive: true });
  view.addEventListener("touchcancel", (e) => { if (swipeDrag) finishDrag(e); else swipeStart = null; }, { passive: true });
}
initSwipeNav();

// ============================================================
// ಮುಖಪುಟ / Setup ಪರದೆ (Firebase config ಇಲ್ಲದಿದ್ದಾಗ)
// ============================================================
// ಕೋಶದ ಬಗ್ಗೆ — ಲಾಗಿನ್ ಪರದೆಯಿಂದ "ಕೋಶದ ಬಗ್ಗೆ" ಲಿಂಕ್ ಮೂಲಕ ತಲುಪುವ ಪುಟ.
// renderLanding ಮತ್ತು renderAbout ಎರಡೂ ಇದೇ ವಿಷಯವನ್ನು ಬಳಸುತ್ತವೆ.
function heroHtml() {
  return `
    <div class="hero">
      ${KOSHA_LOGO ? `<img class="hero-logo-img" src="${KOSHA_LOGO}" alt="ಕೋಶ">` : ""}
      <div class="logo-big">ಕೋಶ</div>
      <p class="tagline">${t("ಒಂದು ಅಧ್ಯಾಯ")}</p>
      <p class="hero-subtitle">${t("ಕನ್ನಡ ಸಾಹಿತ್ಯಕ್ಕಾಗಿ ಸಾಮಾಜಿಕ ಜಾಲತಾಣ")}</p>
      <p class="muted">${t("ಕವನ, ಕಥೆ, ಲೇಖನಗಳನ್ನು ಬರೆಯಿರಿ • ಫೋಟೋ ಹಂಚಿಕೊಳ್ಳಿ • ಸ್ನೇಹಿತರಾಗಿ")}</p>
    </div>`;
}

function featuresCardHtml() {
  return `
    <div class="card">
      <h3>${t("ಕೋಶದಲ್ಲಿ ಏನೇನಿದೆ?")}</h3>
      <ul class="feature-list">
        <li><b>${t("ಪ್ರೊಫೈಲ್")}</b> — ${t("ನಿಮ್ಮ ಹೆಸರು, ಕಾವ್ಯನಾಮ, ಫೋಟೋ, ಬಯೋ")}</li>
        <li><b>${t("ಬರಹಗಳು")}</b> — ${t("ಕವನ, ಕಥೆ, ಲೇಖನ, ಫೋಟೋ ಪ್ರಕಟಿಸಿ")}</li>
        <li><b>${t("ಸ್ನೇಹಿತರು")}</b> — ${t("ಸ್ನೇಹಿತರಾಗಿ, ಅವರ ಬರಹಗಳನ್ನು ಓದಿ")}</li>
        <li><b>${t("like • ಕಾಮೆಂಟ್ • share")}</b> — ${t("ಬರಹಗಳ ಮೇಲೆ ಪ್ರತಿಕ್ರಿಯಿಸಿ")}</li>
        <li><b>${t("ಕಥೆಗಳು")}</b> — ${t("24 ಗಂಟೆಗಳ ಕಥೆಗಳನ್ನು ಹಾಕಿ")}</li>
        <li><b>${t("ಗೌಪ್ಯತೆ")}</b> — ${t("ಪ್ರೊಫೈಲ್ ಮತ್ತು ಕಾಮೆಂಟ್\u200cಗಳ ಮೇಲೆ ನಿಮ್ಮ ನಿಯಂತ್ರಣ")}</li>
      </ul>
    </div>`;
}

function setupCardHtml() {
  return `
    <div class="card">
      <h3>${t("Firebase setup ಬಾಕಿ ಇದೆ")}</h3>
      <p>${t("ಈ ತಾಣವನ್ನು live ಮಾಡಲು Firebase ಸಂರಚನೆ ಬೇಕು. ಇದು ಒಮ್ಮೆ ಮಾತ್ರ ಮಾಡಬೇಕಾದ ಕೆಲಸ:")}</p>
      <ol class="steps">
        <li><b>Firebase Console</b> ${t("(console.firebase.google.com) ನಲ್ಲಿ")} <b>kosha</b> ${t("ಪ್ರಾಜೆಕ್ಟ್ ರಚಿಸಿ.")}</li>
        <li><b>Authentication</b> ${t("ನಲ್ಲಿ")} <b>Google</b> ${t("ಮತ್ತು")} <b>Email/Password</b> ${t("sign-in enable ಮಾಡಿ.")}</li>
        <li><b>Firestore Database</b> ${t("ರಚಿಸಿ;")} <code class="inline">firestore.rules</code> ${t("ಪ್ರಕಟಿಸಿ.")}</li>
        <li><b>Cloudinary</b> ${t("ನಲ್ಲಿ free ಖಾತೆ ರಚಿಸಿ, unsigned upload preset ಮಾಡಿ;")} <code class="inline">cloudinary-config.js</code> ${t("ನಲ್ಲಿ ಮೌಲ್ಯಗಳನ್ನು ಹಾಕಿ.")}</li>
        <li>${t("Project settings → Web app ರಚಿಸಿ, config ನಕಲಿಸಿ.")}</li>
        <li><code class="inline">firebase-config.js</code> ${t("ನಲ್ಲಿ")} <code class="inline">PASTE_YOUR_...</code> ${t("ಮೌಲ್ಯಗಳನ್ನು ಬದಲಿಸಿ.")}</li>
      </ol>
      <p class="muted">${t("ವಿವರವಾದ ಹಂತಗಳು")} <code class="inline">README.md</code>${t("ನಲ್ಲಿವೆ.")}</p>
    </div>`;
}

function renderLanding() {
  view.innerHTML = heroHtml() + featuresCardHtml() + setupCardHtml();
  $("#setupBanner").hidden = false;
  $("#setupBanner").innerHTML = `${t("ಕೋಶ setup ಬಾಕಿ ಇದೆ — Firebase ಸಂರಚನೆ ಹಾಕಿದ ನಂತರ ಈ ತಾಣ live ಆಗುತ್ತದೆ. ವಿವರಗಳಿಗೆ README.md ನೋಡಿ.")}`;
}

// ಮೊದಲ ಪರದೆ: ಲಾಗಿನ್ ಆಗಿಲ್ಲದಿದ್ದರೆ ಲಾಗಿನ್ ಪರದೆ, ಆಗಿದ್ದರೆ ನೇರ feed.
function renderHome() {
  if (!isFirebaseConfigured) { renderLanding(); return; }
  if (!state.user) { renderLogin(); return; }
  return renderFeed();
}

// ಕೋಶದ ಬಗ್ಗೆ — ಲಾಗಿನ್ ಪರದೆಯಿಂದ ತಲುಪುವ ಪರಿಚಯ ಪುಟ.
function renderAbout() {
  view.innerHTML = heroHtml() + featuresCardHtml() + `
    <div class="card center">
      ${state.user
        ? `<a class="btn" href="#/">${t("ಮುಖಪುಟಕ್ಕೆ ಹೋಗಿ")}</a>`
        : `<a class="btn" href="#/login">${t("ಲಾಗಿನ್ ಮಾಡಿ")}</a>`}
    </div>
    ${!isFirebaseConfigured ? setupCardHtml() : ""}`;
  $("#setupBanner").hidden = true;
}

// ನೀತಿ ಪುಟಗಳು (Settings → ನಮ್ಮ ಬಗ್ಗೆ).
function policyPageHtml(title, lines) {
  return `
    <div class="card">
      <h2>${t(title)}</h2>
      ${lines.map((l) => `<p>${t(l)}</p>`).join("")}
      <p class="muted small">${t("ಪ್ರಶ್ನೆಗಳಿದ್ದರೆ ನಮ್ಮನ್ನು ಇಮೇಲ್ ಮಾಡಿ.")} <a href="mailto:${KOSHA_CONTACT_EMAIL}">${KOSHA_CONTACT_EMAIL}</a></p>
      <a class="btn btn-outline" href="#/settings">${t("ಸೆಟ್ಟಿಂಗ್ಸ್")}</a>
    </div>`;
}
function renderPrivacy() {
  view.innerHTML = policyPageHtml("ಗೌಪ್ಯತಾ ನೀತಿ", [
    "ಕೋಶ ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ಮತ್ತು ಬರಹಗಳನ್ನು ಉಳಿಸುತ್ತದೆ.",
    "ಚಾಟ್ ಮತ್ತು ಕಾಮೆಂಟ್ ಕೂಡ ಉಳಿಸಲ್ಪಡುತ್ತವೆ.",
    "ದತ್ತಾಂಶ Firebase ಮತ್ತು Cloudinary ನಲ್ಲಿ ಸುರಕ್ಷಿತವಾಗಿ ಇಡಲಾಗುತ್ತದೆ.",
    "ನಿಮ್ಮ ದತ್ತಾಂಶವನ್ನು ನಾವು ಯಾರಿಗೂ ಮಾರುವುದಿಲ್ಲ.",
    "ಖಾತೆಯನ್ನು ಅಳಿಸಿದರೆ ನಿಮ್ಮ ಎಲ್ಲಾ ದತ್ತಾಂಶವೂ ಅಳಿಸಲ್ಪಡುತ್ತದೆ.",
  ]);
}
function renderFairUse() {
  view.innerHTML = policyPageHtml("ನ್ಯಾಯಯುತ ಬಳಕೆ", [
    "ಎಲ್ಲರೊಂದಿಗೆ ಗೌರವದಿಂದ ವರ್ತಿಸಿ.",
    "ದ್ವೇಷ, ಸ್ಪ್ಯಾಮ್ ಮತ್ತು ಅಶ್ಲೀಲ ವಿಷಯವನ್ನು ಪೋಸ್ಟ್ ಮಾಡಬೇಡಿ.",
    "ನಿಮ್ಮ ಸ್ವಂತ ಬರಹಗಳನ್ನು ಮಾತ್ರ ಪೋಸ್ಟ್ ಮಾಡಿ.",
    "ನಕಲಿ ಖಾತೆಗಳನ್ನು ರಚಿಸಬೇಡಿ.",
    "ದುರುಪಯೋಗ ಕಂಡರೆ ವರದಿ ಮಾಡಿ.",
    "ನಿಯಮ ಮೀರಿದರೆ ಬರಹ ಅಥವಾ ಖಾತೆಯನ್ನು ತೆಗೆಯಬಹುದು.",
  ]);
}
function renderTerms() {
  view.innerHTML = policyPageHtml("ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳು", [
    "ಕೋಶವನ್ನು ನಿಮ್ಮ ಸ್ವಂತ ಜವಾಬ್ದಾರಿಯಲ್ಲಿ ಬಳಸಿ.",
    "ನಿಮ್ಮ ಬರಹಗಳ ಮಾಲೀಕತ್ವ ನಿಮಗೆ ಸೇರಿದ್ದು; ಕೋಶದಲ್ಲಿ ತೋರಿಸಲು ನೀವು ಅನುಮತಿ ನೀಡುತ್ತೀರಿ.",
    "ಸೇವೆಯಲ್ಲಿ ಬದಲಾವಣೆಗಳಾಗಬಹುದು.",
    "ನಿಯಮ ಮೀರಿದರೆ ಖಾತೆಯನ್ನು ತೆಗೆಯಬಹುದು.",
  ]);
}

// ============================================================
// ಲಾಗಿನ್ / ಖಾತೆ ರಚನೆ
// ============================================================
function renderLogin() {
  if (!isFirebaseConfigured) { renderLanding(); return; }
  if (state.user) { location.hash = state.profile ? "#/" : "#/setup-profile"; return; }
  document.body.classList.add("login-screen");
  setPageClass("login");
  view.innerHTML = `
    <div class="login-screen-wrap">
      <div class="login-blob b1" aria-hidden="true"></div>
      <div class="login-blob b2" aria-hidden="true"></div>
      <div class="login-blob b3" aria-hidden="true"></div>
      <div class="login-card">
        <div class="login-anim a1">
          ${KOSHA_LOGO ? `<img class="login-logo-img" src="${KOSHA_LOGO}" alt="ಕೋಶ">` : ""}
        <div class="login-logo">ಕೋಶ</div>
          <p class="login-tagline">${t("ಒಂದು ಅಧ್ಯಾಯ")}</p>
          <p class="login-subtitle">${t("ಕನ್ನಡ ಸಾಹಿತ್ಯಕ್ಕಾಗಿ ಸಾಮಾಜಿಕ ಜಾಲತಾಣ")}</p>
        </div>
        <div class="login-anim a2" style="margin-top:20px">
          <button class="btn-google" id="googleBtn" type="button">
            <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.5 6.1 29.5 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.5 6.1 29.5 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.4-11.3-8.1l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>
            ${t("Google ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ")}
          </button>
        </div>
        <div class="login-divider login-anim a3"><span>${t("ಅಥವಾ")}</span></div>
        <form id="emailForm" class="login-anim a4">
          <div class="field"><label for="email">${t("ಇಮೇಲ್")}</label>
            <input id="email" type="email" required autocomplete="email" placeholder="${t("ನಿಮ್ಮ ಇಮೇಲ್")}"></div>
          <div class="field"><label for="password">${t("ಪಾಸ್\u200cವರ್ಡ್")}</label>
            <input id="password" type="password" required minlength="6" autocomplete="current-password" placeholder="${t("ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳು")}"></div>
          <p class="error" id="authError" hidden></p>
          <button class="btn btn-shimmer btn-block" type="submit" id="emailSubmit">${t("ಲಾಗಿನ್")}</button>
          <p class="center mt" id="forgotPwRow"><button type="button" class="read-more" id="forgotPw">${t("ಪಾಸ್\u200cವರ್ಡ್ ಮರೆತಿರಾ?")}</button></p>
          <p class="center mt"><button type="button" class="read-more" id="toggleMode">${t("ಹೊಸ ಖಾತೆ ಬೇಕೇ? ಖಾತೆ ರಚಿಸಿ")}</button></p>
        </form>
        <form id="mfaForm" class="login-anim a4" hidden>
          <div class="field"><label for="mfaCode">${t("2-step ಕೋಡ್")}</label>
            <input id="mfaCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="${t("6 ಅಂಕಿಯ ಕೋಡ್")}" required></div>
          <p class="error" id="mfaError" hidden></p>
          <button class="btn btn-shimmer btn-block" type="submit" id="mfaSubmit">${t("ಖಚಿತಪಡಿಸಿ")}</button>
          <p class="center mt"><button type="button" class="read-more" id="mfaCancel">${t("ಹಿಂತಿರುಗಿ")}</button></p>
        </form>
        <p class="login-about login-anim a5"><a href="#/about">${t("ಕೋಶದ ಬಗ್ಗೆ")}</a></p>
      </div>
      <div class="login-contact login-anim a5">
        <b>${t("ಸಂಪರ್ಕಿಸಿ")}</b>
        <p>${t("ಕೋಶದ ಬಗ್ಗೆ ಏನಾದರೂ ಕೇಳಬೇಕೇ? ನಮ್ಮನ್ನು ಇಮೇಲ್ ಮಾಡಿ:")}</p>
        <a href="mailto:${KOSHA_CONTACT_EMAIL}">${KOSHA_CONTACT_EMAIL}</a>
      </div>
      <div class="login-lang login-anim a5">
        <button type="button" id="loginLangKn" class="${state.lang === "kn" ? "active" : ""}">ಕನ್ನಡ</button>
        <span>•</span>
        <button type="button" id="loginLangEn" class="${state.lang === "en" ? "active" : ""}">English</button>
      </div>
      <p class="login-foot login-anim a5">${t("ಕವನ • ಕಥೆ • ಲೇಖನ • ಸ್ನೇಹಿತರು")}</p>
    </div>`;
  let mode = "login";
  $("#loginLangKn").onclick = () => setLang("kn");
  $("#loginLangEn").onclick = () => setLang("en");
  $("#toggleMode").onclick = () => {
    mode = mode === "login" ? "signup" : "login";
    $("#emailSubmit").textContent = mode === "login" ? t("ಲಾಗಿನ್") : t("ಖಾತೆ ರಚಿಸಿ");
    $("#toggleMode").textContent = mode === "login" ? t("ಹೊಸ ಖಾತೆ ಬೇಕೇ? ಖಾತೆ ರಚಿಸಿ") : t("ಈಗಾಗಲೇ ಖಾತೆ ಇದೆಯೇ? ಲಾಗಿನ್ ಮಾಡಿ");
    $("#password").autocomplete = mode === "login" ? "current-password" : "new-password";
    $("#forgotPwRow").hidden = mode !== "login";
  };
  // ಪಾಸ್‌ವರ್ಡ್ ಮರೆತರೆ — ಇಮೇಲ್‌ಗೆ reset link ಕಳುಹಿಸುತ್ತದೆ.
  $("#forgotPw").onclick = async () => {
    const email = $("#email").value.trim();
    if (!email) { showAuthError({ code: "auth/invalid-email" }); return; }
    try {
      await sendPasswordResetEmail(auth, email);
      toast(t("ಪಾಸ್\u200cವರ್ಡ್ reset link ನಿಮ್ಮ ಇಮೇಲ್\u200cಗೆ ಕಳುಹಿಸಿದೆ."));
    } catch (e) { showAuthError(e); }
  };
  $("#googleBtn").onclick = async () => {
    const provider = new GoogleAuthProvider();
    try {
      // ಮೊದಲು popup — ಒಂದೇ tab ನಲ್ಲಿ ಮುಗಿಯುತ್ತದೆ, redirect ನಂತೆ ವಾಪಸ್ ಬರುವ
      // ದಾರಿಯಲ್ಲಿ login ಕಳೆದುಹೋಗುವುದಿಲ್ಲ. (ಹಿಂದೆ popup ಆಗದಿದ್ದುದು domain
      // ಅನುಮತಿ ಇಲ್ಲದ್ದರಿಂದ — ಈಗ avigyani.com authorized ಆಗಿದೆ.)
      await signInWithPopup(auth, provider);
    } catch (e) {
      if (e.code === "auth/popup-blocked" || e.code === "auth/popup-closed-by-user" ||
          e.code === "auth/cancelled-popup-request" ||
          e.code === "auth/operation-not-supported-in-this-environment") {
        // ಈ phone ನಲ್ಲಿ popup ಆಗಲಿಲ್ಲ — redirect ಮೂಲಕ ಪ್ರಯತ್ನಿಸಿ.
        try {
          await signInWithRedirect(auth, provider);
        } catch (e2) { showAuthError(e2); }
      } else if (e.code === "auth/multi-factor-auth-required") {
        // ಈ ಖಾತೆಗೆ 2-step ಆನ್ ಆಗಿದೆ — ಕೋಡ್ ಕೇಳಿ.
        pendingMfaResolver = getMultiFactorResolver(e);
        showMfaForm();
      } else {
        showAuthError(e);
      }
    }
  };
  $("#emailForm").onsubmit = async (e) => {
    e.preventDefault();
    const email = $("#email").value.trim();
    const password = $("#password").value;
    const btn = $("#emailSubmit");
    btn.disabled = true;
    try {
      if (mode === "login") await signInWithEmailAndPassword(auth, email, password);
      else await createUserWithEmailAndPassword(auth, email, password);
      toast(t("ಸ್ವಾಗತ!"));
    } catch (err) {
      if (err.code === "auth/multi-factor-auth-required") {
        pendingMfaResolver = getMultiFactorResolver(err);
        showMfaForm();
      } else {
        showAuthError(err);
      }
    }
    btn.disabled = false;
  };
  // 2-step ಕೋಡ್ ನಮೂನೆ (MFA ಅಗತ್ಯವಿದ್ದಾಗ ಮಾತ್ರ ತೋರಿಸಲಾಗುತ್ತದೆ).
  function showMfaForm() {
    $("#emailForm").hidden = true;
    $("#mfaForm").hidden = false;
    $("#mfaCode").focus();
  }
  function hideMfaForm() {
    pendingMfaResolver = null;
    $("#mfaForm").hidden = true;
    $("#emailForm").hidden = false;
    $("#mfaCode").value = "";
  }
  $("#mfaForm").onsubmit = async (e) => {
    e.preventDefault();
    const code = $("#mfaCode").value.trim();
    const btn = $("#mfaSubmit");
    const errEl = $("#mfaError");
    if (!pendingMfaResolver || !code) return;
    btn.disabled = true;
    try {
      const assertion = TotpMultiFactorGenerator.assertionForSignIn(pendingMfaResolver.hints[0].uid, code);
      await pendingMfaResolver.resolveSignIn(assertion);
      pendingMfaResolver = null;
      toast(t("ಸ್ವಾಗತ!"));
    } catch (err) {
      errEl.textContent = authErrorText(err);
      errEl.hidden = false;
    }
    btn.disabled = false;
  };
  $("#mfaCancel").onclick = () => { hideMfaForm(); };
  function showAuthError(e) {
    const el = $("#authError");
    el.textContent = authErrorText(e);
    el.hidden = false;
  }
  // Redirect ನಿಂದ ವಾಪಸ್ ಬಂದಾಗ error ಇದ್ದರೆ ಅದನ್ನು ತೋರಿಸಿ.
  if (redirectAuthError) { showAuthError(redirectAuthError); redirectAuthError = null; }
}

// ============================================================
// ಮೊದಲ ಪ್ರೊಫೈಲ್ ರಚನೆ (ಮೊದಲ ಲಾಗಿನ್‌ನಲ್ಲಿ)
// ============================================================
async function isUsernameFree(username) {
  const snap = await getDoc(doc(db, "usernames", username));
  return !snap.exists();
}

async function renderProfileSetup() {
  if (!isFirebaseConfigured) { renderLanding(); return; }
  if (!state.user) { location.hash = "#/login"; return; }
  if (state.profile) { location.hash = "#/"; return; }
  // ಹೊಸ ಬಳಕೆದಾರ: ಮೊದಲು ಭಾಷೆ ಕೇಳಿ.
  let savedLang = null;
  try { savedLang = localStorage.getItem("kosha-lang"); } catch (e) {}
  if (!savedLang) {
    view.innerHTML = `
      <div class="card center">
        <h2>ಕೋಶಕ್ಕೆ ಸ್ವಾಗತ! / Welcome to Kosha!</h2>
        <p class="muted">ಯಾವ ಭಾಷೆಯಲ್ಲಿ ಬಳಸಬೇಕು? / Which language would you like to use?</p>
        <div class="row" style="justify-content:center">
          <button class="btn" id="setupLangKn" type="button">ಕನ್ನಡ</button>
          <button class="btn btn-outline" id="setupLangEn" type="button">English</button>
        </div>
        <p class="muted small" style="margin-top:12px">ನಂತರ Settings ನಲ್ಲಿ ಬದಲಾಯಿಸಬಹುದು. / You can change this later in Settings.</p>
      </div>`;
    $("#setupLangKn").onclick = () => setLang("kn");
    $("#setupLangEn").onclick = () => setLang("en");
    return;
  }
  const name = state.user.displayName || "";
  view.innerHTML = `
    <div class="card">
      <h2>${t("ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ರಚಿಸಿ")}</h2>
      <p class="muted">${t("ಕೋಶಕ್ಕೆ ಸ್ವಾಗತ! ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ವಿವರಗಳನ್ನು ಹಾಕಿ.")}</p>
      <form id="setupForm">
        <div class="field"><label for="displayName">${t("ಹೆಸರು")}</label>
          <input id="displayName" required maxlength="60" value="${esc(name)}" placeholder="${t("ನಿಮ್ಮ ಹೆಸರು")}"></div>
        <div class="field"><label for="username">${t("ಬಳಕೆದಾರ ಹೆಸರು (ಇಂಗ್ಲಿಷ್, ಅನನ್ಯ)")}</label>
          <input id="username" required maxlength="30" pattern="[a-z0-9_]+" placeholder="${t("ಉದಾ: kavi_manjula")}">
          <p class="hint">${t("ಸಣ್ಣ ಅಕ್ಷರಗಳು, ಸಂಖ್ಯೆಗಳು ಮತ್ತು _ ಮಾತ್ರ. ನಂತರ ಬದಲಾಯಿಸಬಹುದು.")}</p>
          <p class="error" id="usernameError" hidden></p></div>
        <div class="field"><label for="penName">${t("ಕಾವ್ಯನಾಮ (ಐಚ್ಛಿಕ)")}</label>
          <input id="penName" maxlength="60" placeholder="${t("ಉದಾ: ಅವಿಜ್ಞಾನಿ")}"></div>
        <div class="field"><label for="bio">${t("ಪರಿಚಯ (ಐಚ್ಛಿಕ)")}</label>
          <textarea id="bio" maxlength="300" style="min-height:80px" placeholder="${t("ನಿಮ್ಮ ಬಗ್ಗೆ ಎರಡು ಸಾಲು...")}"></textarea></div>
        <button class="btn btn-block" type="submit" id="saveBtn">${t("ಪ್ರೊಫೈಲ್ ರಚಿಸಿ")}</button>
      </form>
    </div>`;
  $("#username").addEventListener("input", (e) => {
    e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "");
  });
  $("#setupForm").onsubmit = async (e) => {
    e.preventDefault();
    const username = $("#username").value.trim().toLowerCase();
    const errEl = $("#usernameError");
    if (username.length < 3) { errEl.textContent = t("ಬಳಕೆದಾರ ಹೆಸರು ಕನಿಷ್ಠ 3 ಅಕ್ಷರಗಳಿರಬೇಕು."); errEl.hidden = false; return; }
    const btn = $("#saveBtn");
    btn.disabled = true;
    try {
      if (isUsernameReserved(username)) {
        errEl.textContent = t("ಈ ಹೆಸರು ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ — ಬೇರೊಂದು ಆಯ್ಕೆ ಮಾಡಿ.");
        errEl.hidden = false;
        btn.disabled = false;
        return;
      }
      if (!(await isUsernameFree(username))) {
        errEl.textContent = t("ಈ ಬಳಕೆದಾರ ಹೆಸರು ಈಗಾಗಲೇ ಬಳಕೆಯಲ್ಲಿದೆ. ಬೇರೊಂದು ಆಯ್ಕೆ ಮಾಡಿ.");
        errEl.hidden = false;
        btn.disabled = false;
        return;
      }
      const profile = {
        displayName: $("#displayName").value.trim(),
        username,
        penName: $("#penName").value.trim(),
        bio: $("#bio").value.trim(),
        language: state.lang,
        photoURL: state.user.photoURL || "",
        privacy: { profileVisibility: "public", allowComments: "everyone", friendsVisibility: "everyone", profileLocked: false },
        createdAt: serverTimestamp(),
      };
      const batch = writeBatch(db);
      batch.set(doc(db, "users", state.user.uid), profile);
      batch.set(doc(db, "usernames", username), { uid: state.user.uid });
      await batch.commit();
      state.profile = { uid: state.user.uid, ...profile };
      renderTopActions();
      toast(t("ಪ್ರೊಫೈಲ್ ರಚಿಸಲಾಗಿದೆ. ಸ್ವಾಗತ!"));
      location.hash = "#/";
    } catch (err) {
      console.error(err);
      toast(t("ಪ್ರೊಫೈಲ್ ರಚಿಸಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."));
      btn.disabled = false;
    }
  };
}

// ============================================================
// Feed + ಕಥೆಗಳು
// ============================================================
async function loadFeedPosts() {
  const q = query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(40));
  const snap = await getDocs(q);
  state.feedPosts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (state.user) {
    state.likedPostIds = new Set();
    state.postReactions = new Map();
    await Promise.all(state.feedPosts.map(async (p) => {
      try {
        const s = await getDoc(doc(db, "posts", p.id, "likes", state.user.uid));
        if (s.exists()) {
          state.likedPostIds.add(p.id);
          state.postReactions.set(p.id, s.data().reaction || "like");
        }
      } catch (e) { /* ನಿರ್ಲಕ್ಷಿಸಿ */ }
    }));
  }
}

async function loadStories() {
  const q = query(collection(db, "stories"), orderBy("createdAt", "desc"), limit(30));
  const snap = await getDocs(q);
  const now = Date.now();
  state.stories = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((s) => {
      const exp = s.expiresAt?.toDate ? s.expiresAt.toDate().getTime() : 0;
      return exp > now;
    })
    // ಕಥೆಗಳು ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ: ತಮ್ಮದೇ ಕಥೆ + ಸ್ನೇಹಿತರ ಕಥೆಗಳು ಮಾತ್ರ ಕಾಣುತ್ತವೆ.
    .filter((s) => state.user && (s.authorId === state.user.uid || isFriend(s.authorId)));
}

function filteredPosts() {
  let list = state.feedPosts.filter((p) => !state.hiddenPosts.has(p.id));
  if (state.feedCategory !== "all") list = list.filter((p) => p.category === state.feedCategory);
  const q = state.feedSearch.trim().toLowerCase();
  if (q) {
    list = list.filter((p) =>
      (p.title || "").toLowerCase().includes(q) ||
      (p.content || "").toLowerCase().includes(q) ||
      (p.authorUsername || "").toLowerCase().includes(q) ||
      (p.authorName || "").toLowerCase().includes(q));
  }
  // Algorithm ("ನಿಮಗಾಗಿ"): ಹುಡುಕುವಾಗ ಬೇಡ — ಉಳಿದಾಗ rank ಮಾಡಿ.
  if (state.feedSort === "foryou" && !q) list = rankPosts(list);
  return list;
}

// Feed algorithm (FB ತರಹ): ಹೊಸತನ + ಜನಪ್ರಿಯತೆ (like/comment/share) + ಸ್ನೇಹಿತರ ಬರಹ ಮೊದಲು.
function rankScore(p) {
  const ts = p.createdAt?.toDate ? p.createdAt.toDate().getTime() : 0;
  const ageH = Math.max(0, (Date.now() - ts) / 3600000);
  const fresh = ageH < 6 ? 30 : ageH < 24 ? 20 : ageH < 72 ? 10 : 0;
  const engage = Math.min(30, (p.likesCount || 0) * 2 + (p.commentsCount || 0) * 3 + (p.sharesCount || 0) * 2);
  const friend = state.user && p.authorId === state.user.uid ? 5 : isFriend(p.authorId) ? 25 : state.following.has(p.authorId) ? 15 : 0;
  return fresh + engage + friend;
}
function rankPosts(list) {
  const ts = (p) => (p.createdAt?.toDate ? p.createdAt.toDate().getTime() : 0);
  return [...list].sort((a, b) => rankScore(b) - rankScore(a) || (ts(b) - ts(a)));
}

// Post ಪುಟದ ಕೆಳಗೆ "ಸಂಬಂಧಿಸಿದ ಬರಹಗಳು" + "ಸಂಬಂಧಿಸಿದ ಪೋಸ್ಟರ್‌ಗಳು".
// ಅದೇ ವರ್ಗ + ಶೀರ್ಷಿಕೆ/ಬರಹದಲ್ಲಿ ಹೊಂದುವ ಪದಗಳು = ಹೆಚ್ಚು ಸಂಬಂಧ.
const RELATED_STOP = new Set(["ಮತ್ತು", "ಅದು", "ಇದು", "ಒಂದು", "ಅವರು", "ಇವರು", "ನಾನು", "ನೀನು", "ಅವನು", "ಅವಳು", "ನಾವು", "ನೀವು", "ಎಂದು", "ಆದರೆ", "ಮೇಲೆ", "ಕೆಳಗೆ", "ಇಲ್ಲಿ", "ಅಲ್ಲಿ", "ಅದರ", "ಇದರ", "ನನ್ನ", "ನಿನ್ನ", "ಅವರ", "ಎಲ್ಲಾ", "ಬಗ್ಗೆ", "ಹಾಗೆ", "ಹೀಗೆ", "the", "and", "with", "from", "that", "this", "for", "are", "was", "have", "has", "you", "your"]);
function relatedWords(text) {
  return (text || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !RELATED_STOP.has(w));
}
function relatedFor(post) {
  const titleWords = new Set(relatedWords(post.title));
  const bodyWords = new Set(relatedWords(post.content));
  const ts = (p) => (p.createdAt?.toDate ? p.createdAt.toDate().getTime() : 0);
  const scored = state.feedPosts
    .filter((p) => p.id !== post.id)
    .map((p) => {
      let s = 0;
      if (p.category && p.category === post.category) s += 3;
      relatedWords(p.title).forEach((w) => { if (titleWords.has(w)) s += 2; else if (bodyWords.has(w)) s += 1; });
      relatedWords(p.content).forEach((w) => { if (titleWords.has(w)) s += 1; });
      const tagSet = new Set((post.tags || []).map((t) => (t || "").toLowerCase()));
      (p.tags || []).forEach((t) => { if (tagSet.has((t || "").toLowerCase())) s += 2; });
      return { p, s };
    })
    .sort((a, b) => b.s - a.s || (ts(b.p) - ts(a.p)));
  const pick = (isPhoto, n) => {
    const hasMedia = (x) => !!(x.p.photoURL || x.p.videoURL);
    const out = scored.filter((x) => hasMedia(x) === isPhoto && x.s > 0).slice(0, n).map((x) => x.p);
    if (out.length < n) {
      const have = new Set(out.map((p) => p.id));
      const fill = scored.filter((x) => hasMedia(x) === isPhoto && !have.has(x.p.id))
        .sort((a, b) => ts(b.p) - ts(a.p)).slice(0, n - out.length).map((x) => x.p);
      out.push(...fill);
    }
    return out;
  };
  return { articles: pick(false, 3), posters: pick(true, 4) };
}
function relatedRowHtml(p) {
  const head = p.title || (p.content || "").slice(0, 60);
  return `<a class="related-row" href="#/post/${esc(p.id)}">
    <span class="related-row-main"><b>${esc(head)}${p.title ? "" : "…"}</b><span class="uname">${esc(p.authorName || "")} • @${esc(p.authorUsername || "")}</span></span>
    ${p.category ? `<span class="cat-badge">${esc(t(CATEGORIES[p.category] || p.category || ""))}</span>` : ""}
  </a>`;
}

// "ಆಸಕ್ತಿ ಇಲ್ಲ" — ಬರಹವನ್ನು feed ನಿಂದ ಮರೆಮಾಡಿ (localStorage ನಲ್ಲಿ ಉಳಿಯುತ್ತದೆ).
function hidePost(postId) {
  state.hiddenPosts.add(postId);
  try { localStorage.setItem("kosha-hidden-posts", JSON.stringify([...state.hiddenPosts])); } catch (e) { /* ನಿರ್ಲಕ್ಷಿಸಿ */ }
  toast(t("ಈ ಬರಹವನ್ನು ಮರೆಮಾಡಲಾಗಿದೆ"));
}

// Reactions: Like / Love / Sad.
const REACTIONS = [
  { type: "like", emoji: "👍", label: "ಇಷ್ಟ" },
  { type: "love", emoji: "❤️", label: "ಪ್ರೀತಿ" },
  { type: "sad", emoji: "😢", label: "ದುಃಖ" },
];
const REACTION_EMOJI = { like: "👍", love: "❤️", sad: "😢" };

// React ಬಟನ್‌ನ ಒಳಭಾಗ: ನನ್ನ reaction ಇದ್ದರೆ emoji + ಹೆಸರು, ಇಲ್ಲದಿದ್ದರೆ ಹೃದಯ + "ಇಷ್ಟ".
function reactBtnInner(p) {
  const r = state.postReactions.get(p.id);
  if (r) {
    const rc = REACTIONS.find((x) => x.type === r);
    return `<span class="react-emoji">${rc.emoji}</span> ${t(rc.label)}`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21.2l7.8-7.8 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg> ${t("ಇಷ್ಟ")}`;
}

// Reaction emojis (ಹೆಚ್ಚು ಇರುವ 3) + ಒಟ್ಟು reactions + ಕಾಮೆಂಟ್/ಹಂಚಿಕೆ ಎಣಿಕೆಗಳು (FB ತರಹ).
// useIds: post ಪುಟದಲ್ಲಿ #likeCount (ಒಟ್ಟು reactions) + #shareCount ಈ ಸಾಲಿನಲ್ಲೇ ಇರುತ್ತವೆ.
function countsRowHtml(p, useIds) {
  const rc = p.reactionCounts || {};
  const total = (rc.like || 0) + (rc.love || 0) + (rc.sad || 0);
  const top = ["like", "love", "sad"].filter((ty) => (rc[ty] || 0) > 0)
    .sort((a, b) => (rc[b] || 0) - (rc[a] || 0)).slice(0, 3);
  const parts = [];
  if (total > 0) parts.push(`<span class="counts-reactions"><span class="counts-emojis">${top.map((ty) => REACTION_EMOJI[ty]).join("")}</span> ${useIds ? `<span id="likeCount">${total}</span>` : `<span>${total}</span>`}</span>`);
  if ((p.commentsCount || 0) > 0) parts.push(`<span>${p.commentsCount} ${t("ಕಾಮೆಂಟ್\u200cಗಳು")}</span>`);
  if ((p.sharesCount || 0) > 0) parts.push(useIds
    ? `<span><span id="shareCount">${p.sharesCount}</span> ${t("ಹಂಚಿಕೆಗಳು")}</span>`
    : `<span>${p.sharesCount} ${t("ಹಂಚಿಕೆಗಳು")}</span>`);
  if (!parts.length) return "";
  return parts.join(`<span class="counts-sep">·</span>`);
}

// ಬರಹದ ⋯ ಮೆನು (ಇತರರ ಬರಹಗಳಲ್ಲಿ ಮಾತ್ರ): ಹಂಚಿಕೊಳ್ಳಿ / ವರದಿ ಮಾಡಿ / ಆಸಕ್ತಿ ಇಲ್ಲ.
function closePostMenu() { const m = $("#postMenu"); if (m) m.remove(); }
function openPostMenu(postId, anchorBtn) {
  closePostMenu();
  const r = anchorBtn.getBoundingClientRect();
  const menu = document.createElement("div");
  menu.className = "post-menu";
  menu.id = "postMenu";
  menu.innerHTML = `
    <button type="button" data-menu-share="${esc(postId)}">${t("ಹಂಚಿಕೊಳ್ಳಿ")}</button>
    <button type="button" data-menu-report="${esc(postId)}">${t("ವರದಿ ಮಾಡಿ")}</button>
    <button type="button" data-menu-hide="${esc(postId)}">${t("ಆಸಕ್ತಿ ಇಲ್ಲ")}</button>`;
  document.body.appendChild(menu);
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  let top = r.bottom + 6;
  if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
  let left = r.right - mw;
  if (left < 8) left = 8;
  menu.style.top = `${top}px`;
  menu.style.left = `${left}px`;
  menu.addEventListener("click", async (e) => {
    const shareBtn = e.target.closest("[data-menu-share]");
    if (shareBtn) { closePostMenu(); await sharePost(shareBtn.dataset.menuShare); return; }
    const repBtn = e.target.closest("[data-menu-report]");
    if (repBtn) { closePostMenu(); openReportModal(repBtn.dataset.menuReport); return; }
    const hideBtn = e.target.closest("[data-menu-hide]");
    if (hideBtn) {
      closePostMenu();
      hidePost(hideBtn.dataset.menuHide);
      if (location.hash.startsWith("#/post/")) location.hash = "#/";
      else if ($("#feedList")) renderFeedList();
      else route();
      return;
    }
  });
}

// Long-press reaction picker (ಬಟನ್ ಮೇಲೆ ಸಣ್ಣ popup).
function closeReactionPicker() {
  const p = $("#reactionPicker");
  if (p) p.remove();
  reactLongPressed = false;
}
function openReactionPicker(postId, anchorBtn) {
  closeReactionPicker();
  const r = anchorBtn.getBoundingClientRect();
  const pop = document.createElement("div");
  pop.className = "reaction-picker";
  pop.id = "reactionPicker";
  pop.innerHTML = REACTIONS.map((rc) =>
    `<button type="button" data-reaction="${rc.type}" aria-label="${t(rc.label)}"><span class="react-emoji">${rc.emoji}</span><span>${t(rc.label)}</span></button>`).join("");
  document.body.appendChild(pop);
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  let top = r.top - ph - 8;
  if (top < 8) top = r.bottom + 8;
  let left = r.left + r.width / 2 - pw / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
  pop.style.top = `${top}px`;
  pop.style.left = `${left}px`;
  pop.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-reaction]");
    if (!b) return;
    closeReactionPicker();
    await setReaction(postId, b.dataset.reaction);
  });
}

// Long-press (~500ms) → reaction picker; ಸಣ್ಣ tap → ಸಾಮಾನ್ಯ like toggle.
// view ಮೇಲೆ ಒಮ್ಮೆ ನೋಂದಾಯಿಸಿ — feed + profile + post ಪುಟ ಎಲ್ಲೆಡೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ.
let reactPressTimer = null;
let reactPressStart = null;
let reactLongPressed = false;
view.addEventListener("pointerdown", (e) => {
  const btn = e.target.closest("[data-like], #likeBtn");
  if (!btn) return;
  const postId = btn.dataset.like || btn.dataset.postId;
  if (!postId) return;
  reactLongPressed = false;
  reactPressStart = { x: e.clientX, y: e.clientY };
  reactPressTimer = setTimeout(() => {
    reactPressTimer = null;
    reactLongPressed = true;
    openReactionPicker(postId, btn);
  }, 500);
});
view.addEventListener("pointermove", (e) => {
  if (!reactPressTimer || !reactPressStart) return;
  if (Math.hypot(e.clientX - reactPressStart.x, e.clientY - reactPressStart.y) > 10) {
    clearTimeout(reactPressTimer); reactPressTimer = null;
  }
});
view.addEventListener("pointerup", () => { if (reactPressTimer) { clearTimeout(reactPressTimer); reactPressTimer = null; } });
view.addEventListener("pointercancel", () => { if (reactPressTimer) { clearTimeout(reactPressTimer); reactPressTimer = null; } });
// Long-press ನಲ್ಲಿ ಬ್ರೌಸರ್ context menu ಬರಬಾರದು.
view.addEventListener("contextmenu", (e) => {
  if (e.target.closest("[data-like], #likeBtn")) e.preventDefault();
});
// ⋯ ಮೆನು / reaction picker: ಹೊರಗೆ ಎಲ್ಲಾದರೂ click ಮಾಡಿದರೆ ಮುಚ್ಚಿ (ಒಮ್ಮೆ ಮಾತ್ರ ನೋಂದಾಯಿಸಿ).
document.addEventListener("click", (e) => {
  const m = $("#postMenu");
  if (m && !e.target.closest("#postMenu") && !e.target.closest("[data-menu]")) closePostMenu();
  const p = $("#reactionPicker");
  if (p && !e.target.closest("#reactionPicker") && !e.target.closest("[data-like], #likeBtn")) closeReactionPicker();
});

function postCardHtml(p) {
  const myReaction = state.postReactions.get(p.id);
  const preview = (p.content || "").length > 320 ? (p.content || "").slice(0, 320) + "…" : (p.content || "");
  const counts = countsRowHtml(p, false);
  return `
  <article class="card post-card" data-post="${esc(p.id)}">
    <div class="post-author">
      ${avatarHtml({ displayName: p.authorName, photoURL: p.authorPhoto })}
      <div class="who"><b>${esc(p.authorName)}</b>${badgeHtml(p.authorUsername, 15)}<br><span class="uname">@${esc(p.authorUsername || "")} • <span class="post-time">${timeAgo(p.createdAt)}</span></span></div>
      ${state.user && p.authorId !== state.user.uid ? `<button class="post-menu-btn" type="button" data-menu="${esc(p.id)}" aria-label="${t("ಹೆಚ್ಚಿನ ಆಯ್ಕೆಗಳು")}">⋯</button>` : ""}
    </div>
    ${p.category ? `<span class="cat-badge">${esc(t(CATEGORIES[p.category] || p.category || ""))}</span>` : ""}
    ${p.title ? `<h3 class="post-title">${esc(p.title)}</h3>` : ""}
    <div class="post-content ${p.category === "kavana" ? "poem" : ""}">${esc(preview)}</div>
    ${(p.content || "").length > 320 ? `<button class="read-more" data-open="${esc(p.id)}">${t("ಇನ್ನಷ್ಟು ಓದಿ")}</button>` : ""}
    ${mediaHtml(p)}
    ${tagChipsHtml(p.tags)}
    <div class="post-counts" data-counts="${esc(p.id)}"${counts ? "" : " hidden"}>${counts}</div>
    <div class="post-actions">
      <button class="action-btn react-btn${myReaction ? " react-" + myReaction : ""}" data-like="${esc(p.id)}" aria-label="${t("ಇಷ್ಟ")}">
        ${reactBtnInner(p)}
      </button>
      <button class="action-btn" data-open="${esc(p.id)}" aria-label="${t("ಕಾಮೆಂಟ್")}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        ${t("ಕಾಮೆಂಟ್")}
      </button>
      <button class="action-btn" data-share="${esc(p.id)}" aria-label="${t("ಹಂಚಿಕೊಳ್ಳಿ")}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>
        ${t("ಹಂಚಿಕೊಳ್ಳಿ")}
      </button>
    </div>
  </article>`;
}

async function renderFeed() {
  if (!isFirebaseConfigured) { renderLanding(); return; }
  view.innerHTML = `
    <div class="stories-bar" id="storiesBar"></div>
    <div id="composerBox"></div>
    <div class="sort-toggle">
      <button class="sort-btn ${state.feedSort === "foryou" ? "active" : ""}" data-sort="foryou">${t("ನಿಮಗಾಗಿ")}</button>
      <button class="sort-btn ${state.feedSort === "latest" ? "active" : ""}" data-sort="latest">${t("ಇತ್ತೀಚಿನ")}</button>
    </div>
    <div id="feedList">${skeletonHtml(3)}</div>`;
  document.querySelectorAll("[data-sort]").forEach((b) => {
    b.addEventListener("click", () => {
      state.feedSort = b.dataset.sort;
      document.querySelectorAll("[data-sort]").forEach((x) => x.classList.toggle("active", x === b));
      renderFeedList();
    });
  });
  $("#feedList").addEventListener("click", onFeedClick);
  renderComposerBox();
  let feedError = false;
  await Promise.all([loadStories().catch(() => {}), loadSuggestedFriends().catch(() => {}), loadFeedPosts().catch((e) => {
    console.error(e);
    feedError = true;
    $("#feedList").innerHTML = `<div class="card center">${t("ಬರಹಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.")}<br><span class="muted small">${t("Firestore rules ಪ್ರಕಟಿಸಲಾಗಿದೆಯೇ ಎಂದು ಪರಿಶೀಲಿಸಿ.")}</span></div>`;
  })]);
  renderStoriesBar();
  if (!feedError) renderFeedList();
}

function renderStoriesBar() {
  const bar = $("#storiesBar");
  if (!bar) return;
  const mine = state.user ? state.stories.filter((s) => s.authorId === state.user.uid) : [];
  const others = state.stories.filter((s) => !state.user || s.authorId !== state.user.uid);
  const ordered = [...mine, ...others];
  bar.innerHTML = `
    <button class="story-item" id="addStoryBtn">
      <span class="story-ring own"><span class="story-initial">+</span></span>
      <span class="story-name">${t("ನಿಮ್ಮ ಕಥೆ")}</span>
    </button>
    ${ordered.map((s, i) => `
      <button class="story-item" data-story="${i}">
        <span class="story-ring">${s.authorPhoto ? `<img src="${esc(s.authorPhoto)}" alt="">` : `<span class="story-initial">${esc((s.authorName || t("ಕ"))[0])}</span>`}</span>
        <span class="story-name">${esc(s.authorName)}</span>
      </button>`).join("")}`;
  $("#addStoryBtn").onclick = () => { if (requireAuth()) openStoryComposer(); };
  bar.querySelectorAll("[data-story]").forEach((el) => {
    el.onclick = () => openStoryViewer(parseInt(el.dataset.story, 10));
  });
}

function renderFeedList() {
  const list = $("#feedList");
  if (!list) return;
  const posts = filteredPosts();
  const suggest = suggestedFriendsHtml();
  if (!posts.length) {
    list.innerHTML = `<div class="card empty">${t("ಇನ್ನೂ ಯಾವ ಬರಹವೂ ಇಲ್ಲ.")}<br>${state.user ? '<button class="btn mt" type="button" id="emptyCreateBtn" style="display:inline-block;margin-top:10px">' + t("ಮೊದಲ ಬರಹ ಬರೆಯಿರಿ") + '</button>' : '<a class="btn mt" href="#/login" style="display:inline-block;margin-top:10px">' + t("ಲಾಗಿನ್ ಮಾಡಿ ಬರೆಯಿರಿ") + '</a>'}</div>` + suggest;
    const eb = $("#emptyCreateBtn");
    if (eb) eb.onclick = () => { if (requireAuth()) location.hash = "#/write"; };
    return;
  }
  const cards = posts.map(postCardHtml);
  // ಸೂಚಿಸಲಾದ ಸ್ನೇಹಿತರು — FB ತರಹ feed ನಡುವೆ swipe ಸಾಲು (3ನೇ ಬರಹದ ನಂತರ).
  if (suggest) cards.splice(Math.min(3, cards.length), 0, suggest);
  list.innerHTML = cards.join("");
  armPhotoFade(list);
}

// ಸೂಚಿಸಲಾದ ಸ್ನೇಹಿತರು: ನಾನು + ಈಗಿನ ಸ್ನೇಹಿತರು + ಈಗಾಗಲೇ ವಿನಂತಿ ಕಳುಹಿಸಿದವರು ಬಿಟ್ಟು.
async function loadSuggestedFriends() {
  state.suggestedFriends = [];
  if (!state.user || !isFirebaseConfigured) return;
  try {
    const snap = await getDocs(query(collection(db, "users"), orderBy("username"), limit(20)));
    state.suggestedFriends = snap.docs
      .map((d) => ({ uid: d.id, ...d.data() }))
      .filter((u) => u.uid !== state.user.uid && !isFriend(u.uid) && !state.sentRequests.has(u.uid) && u.username)
      .slice(0, 8);
  } catch (e) { state.suggestedFriends = []; }
}

function suggestedFriendsHtml() {
  if (!state.suggestedFriends.length) return "";
  return `
  <div class="card suggest-box">
    <h3 class="section-title" style="margin-bottom:10px">${t("ಸೂಚಿಸಲಾದ ಸ್ನೇಹಿತರು")}</h3>
    <div class="suggest-row">
      ${state.suggestedFriends.map((u) => `
        <div class="suggest-card">
          ${u.username ? `<a href="#/u/${esc(u.username)}" class="suggest-link">${avatarHtml({ displayName: u.displayName, photoURL: u.photoURL }, 64)}<b class="suggest-name">${esc(u.displayName || "")}</b></a>` : `${avatarHtml({ displayName: u.displayName, photoURL: u.photoURL }, 64)}<b class="suggest-name">${esc(u.displayName || "")}</b>`}
          <span class="uname">@${esc(u.username || "")}</span>
          <button class="btn btn-sm suggest-add" data-suggest-add="${esc(u.uid)}">${t("ಸ್ನೇಹಿತರಾಗಿ")}</button>
        </div>`).join("")}
    </div>
  </div>`;
}

// ಹುಡುಕು ಪುಟ — ಬರಹ + ಬಳಕೆದಾರ ಹುಡುಕಾಟ ಒಂದೇ ಜಾಗದಲ್ಲಿ (nav bar ನ search icon ನಿಂದ).
async function renderSearch() {
  if (!isFirebaseConfigured) { renderLanding(); return; }
  view.innerHTML = `
    <div class="card">
      <h2>${t("ಹುಡುಕಿ")}</h2>
      <input class="search-box" id="globalSearch" type="search" placeholder="${t("ಬರಹ, ಟ್ಯಾಗ್ ಅಥವಾ @ಬಳಕೆದಾರ ಹೆಸರು...")}" value="${esc(state.searchQuery || "")}">
      <div id="searchResults"><p class="muted">${t("ಹುಡುಕಲು ಟೈಪ್ ಮಾಡಿ — ಬರಹಗಳು ಮತ್ತು ಬಳಕೆದಾರರು ಇಲ್ಲೇ ಕಾಣಿಸುತ್ತಾರೆ.")}</p></div>
    </div>`;
  const input = $("#globalSearch");
  const results = $("#searchResults");
  let timer = null;
  const run = async () => {
    const q = input.value.trim().toLowerCase();
    state.searchQuery = input.value.trim();
    if (q.length < 2) {
      results.innerHTML = `<p class="muted">${t("ಹುಡುಕಲು ಟೈಪ್ ಮಾಡಿ — ಬರಹಗಳು ಮತ್ತು ಬಳಕೆದಾರರು ಇಲ್ಲೇ ಕಾಣಿಸುತ್ತಾರೆ.")}</p>`;
      return;
    }
    results.innerHTML = loadingHtml(t("ಹುಡುಕುತ್ತಿದೆ..."));
    if (!state.feedPosts.length) await loadFeedPosts().catch(() => {});
    const posts = state.feedPosts.filter((p) =>
      (p.title || "").toLowerCase().includes(q) ||
      (p.content || "").toLowerCase().includes(q) ||
      (p.authorUsername || "").toLowerCase().includes(q) ||
      (p.authorName || "").toLowerCase().includes(q) ||
      (p.tags || []).join(" ").toLowerCase().includes(q));
    let users = [];
    if (state.user) {
      try {
        const [byUsername, byName] = await Promise.all([
          getDocs(query(collection(db, "users"), orderBy("username"), startAt(q), endAt(q + ""), limit(10))),
          getDocs(query(collection(db, "users"), orderBy("displayName"), startAt(q), endAt(q + ""), limit(10))),
        ]);
        const seen = new Set();
        [...byUsername.docs, ...byName.docs].forEach((d) => {
          if (!seen.has(d.id)) { seen.add(d.id); users.push({ uid: d.id, ...d.data() }); }
        });
      } catch (e) { users = []; }
    }
    // ಲಾಕ್ ಮಾಡಿದ ಪ್ರೊಫೈಲ್‌ಗಳು ಹುಡುಕಾಟದಲ್ಲಿ ಕಾಣಿಸಬಾರದು (ತಾವೇ / ಸ್ನೇಹಿತರನ್ನು ಹೊರತುಪಡಿಸಿ).
    users = users.filter((u) => u.uid === state.user?.uid || !u.privacy?.profileLocked || state.friends.has(u.uid));
    if (!posts.length && !users.length) {
      results.innerHTML = `<p class="muted center">${t("ಏನೂ ಸಿಗಲಿಲ್ಲ — ಬೇರೆ ಪದ ಪ್ರಯತ್ನಿಸಿ.")}</p>`;
      return;
    }
    results.innerHTML = `
      ${posts.length ? `<h3 class="section-title">${t("ಬರಹಗಳು (")}${posts.length})</h3>${posts.slice(0, 10).map(relatedRowHtml).join("")}` : ""}
      ${users.length ? `<h3 class="section-title">${t("ಬಳಕೆದಾರರು (")}${users.length})</h3>${users.map((u) => `
        <a class="related-row" href="#/u/${esc(u.username || "")}">
          ${avatarHtml({ displayName: u.displayName, photoURL: u.photoURL }, 42)}
          <span class="related-row-main"><b>${esc(u.displayName || "")}</b><span class="uname">@${esc(u.username || "")}</span></span>
          ${badgeHtml(u.username, 15)}
        </a>`).join("")}` : ""}`;
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(run, 300);
  });
  if ((state.searchQuery || "").trim().length >= 2) run();
  input.focus();
}

async function onFeedClick(e) {
  const menuBtn = e.target.closest("[data-menu]");
  if (menuBtn) {
    e.stopPropagation();
    openPostMenu(menuBtn.dataset.menu, menuBtn);
    return;
  }
  const tagBtn = e.target.closest("[data-tag]");
  if (tagBtn) {
    e.stopPropagation();
    state.searchQuery = tagBtn.dataset.tag;
    location.hash = "#/search";
    return;
  }
  const suggestBtn = e.target.closest("[data-suggest-add]");
  if (suggestBtn) {
    e.stopPropagation();
    const uid = suggestBtn.dataset.suggestAdd;
    const u = state.suggestedFriends.find((x) => x.uid === uid);
    if (!u) return;
    suggestBtn.disabled = true;
    suggestBtn.textContent = t("ವಿನಂತಿ ಕಳುಹಿಸಲಾಗಿದೆ");
    state.sentRequests.add(uid);
    await sendFriendRequest(uid, u);
    return;
  }
  const likeBtn = e.target.closest("[data-like]");
  if (likeBtn) {
    e.stopPropagation();
    // Long-press ನಿಂದ picker ತೆರೆದಿದ್ದರೆ ಈ click ಅನ್ನು ನಿರ್ಲಕ್ಷಿಸಿ (toggle ಬೇಡ).
    if (reactLongPressed) { reactLongPressed = false; return; }
    await toggleLike(likeBtn.dataset.like);
    return;
  }
  const shareBtn = e.target.closest("[data-share]");
  if (shareBtn) { e.stopPropagation(); await sharePost(shareBtn.dataset.share); return; }
  const openBtn = e.target.closest("[data-open]");
  if (openBtn) { location.hash = `#/post/${openBtn.dataset.open}`; return; }
  const card = e.target.closest("[data-post]");
  if (card) location.hash = `#/post/${card.dataset.post}`;
}

// Like ಬಟನ್‌ನ ಒಳಭಾಗ (ಹೃದಯ + ಎಣಿಕೆ) — optimistic update ಗೆ ಮತ್ತೆ ಬಳಸಲಾಗುತ್ತದೆ.
// ಪರದೆಯಲ್ಲಿರುವ ಎಲ್ಲಾ react ಬಟನ್‌ಗಳು + ಎಣಿಕೆ ಸಾಲುಗಳನ್ನು (feed + post ಪುಟ) ಒಂದೇ ಸಲ ನವೀಕರಿಸಿ.
function updateReactButtons(postId, animate) {
  const p = state.feedPosts.find((x) => x.id === postId);
  const r = state.postReactions.get(postId);
  document.querySelectorAll(`[data-like="${postId}"]`).forEach((btn) => {
    const hadReaction = !!btn.querySelector(".react-emoji");
    btn.className = `action-btn react-btn${r ? " react-" + r : ""}`;
    btn.innerHTML = reactBtnInner(p || { id: postId });
    if (animate && r && !hadReaction) popHeart(btn);
  });
  const postBtn = $("#likeBtn");
  if (postBtn && postBtn.dataset.postId === postId) {
    const hadReaction = !!postBtn.querySelector(".react-emoji");
    postBtn.className = `action-btn react-btn${r ? " react-" + r : ""}`;
    postBtn.innerHTML = reactBtnInner(p || { id: postId });
    if (animate && r && !hadReaction) popHeart(postBtn);
  }
  // ಎಣಿಕೆ ಸಾಲುಗಳು (feed cards + post ಪುಟ).
  document.querySelectorAll(`[data-counts="${postId}"]`).forEach((el) => {
    const html = countsRowHtml(p || { id: postId }, false);
    el.innerHTML = html;
    el.hidden = !html;
  });
  const postCounts = $("#postCountsRow");
  if (postCounts && postBtn && postBtn.dataset.postId === postId) {
    const html = countsRowHtml(p || { id: postId }, true);
    postCounts.innerHTML = html;
    postCounts.hidden = !html;
  }
}

// Reaction ಮಾಡಿದಾಗ emoji/ಹೃದಯ ಒಮ್ಮೆ pop ಆಗಲಿ (Instagram ತರಹ).
function popHeart(btn) {
  const el = btn.querySelector("svg, .react-emoji");
  if (!el) return;
  el.classList.remove("pop");
  void el.getBoundingClientRect();
  el.classList.add("pop");
  el.addEventListener("animationend", () => el.classList.remove("pop"), { once: true });
}

// Reaction ಹೊಂದಿಸಿ / ಬದಲಾಯಿಸಿ / ತೆಗೆದುಹಾಕಿ (reaction null = ತೆಗೆದುಹಾಕಿ).
// ಒಂದೇ batch ನಲ್ಲಿ likes doc + likesCount + reactionCounts.<type> delta ಗಳು.
async function setReaction(postId, reaction) {
  if (!requireAuth()) return;
  const likeRef = doc(db, "posts", postId, "likes", state.user.uid);
  const postRef = doc(db, "posts", postId);
  // ಬರಹ feed cache ನಲ್ಲಿ ಇಲ್ಲದಿದ್ದರೆ (post ಪುಟದಿಂದ ನೇರವಾಗಿ ಬಂದಾಗ) ತಂದುಕೊಳ್ಳಿ.
  let p = state.feedPosts.find((x) => x.id === postId);
  if (!p) {
    try {
      const s = await getDoc(postRef);
      if (s.exists()) { p = { id: postId, ...s.data() }; state.feedPosts.push(p); }
    } catch (e) { /* ನಿರ್ಲಕ್ಷಿಸಿ */ }
  }
  if (!p) return;
  // ಹಳೆಯ reaction ಗೊತ್ತಿಲ್ಲದಿದ್ದರೆ (post ಪುಟದಿಂದ ನೇರವಾಗಿ ಬಂದಾಗ) ಓದಿ.
  let prev = state.postReactions.get(postId);
  if (prev === undefined) {
    try {
      const s = await getDoc(likeRef);
      prev = s.exists() ? (s.data().reaction || "like") : null;
      if (prev) state.postReactions.set(postId, prev);
    } catch (e) { prev = null; }
  }
  if (prev === reaction) return; // ಬದಲಾವಣೆ ಇಲ್ಲ
  if (!p.reactionCounts) p.reactionCounts = { like: 0, love: 0, sad: 0 };
  const applyDelta = (rc, type, d) => { rc[type] = Math.max(0, (rc[type] || 0) + d); };
  // Optimistic: ಬಟನ್ + ಎಣಿಕೆ ಕೂಡಲೇ ಬದಲಾಯಿಸಿ; Firestore ವಿಫಲವಾದರೆ ಹಿಂತಿರುಗಿಸಿ.
  if (prev) { applyDelta(p.reactionCounts, prev, -1); p.likesCount = Math.max(0, (p.likesCount || 0) - 1); state.postReactions.delete(postId); state.likedPostIds.delete(postId); }
  if (reaction) { applyDelta(p.reactionCounts, reaction, 1); p.likesCount = (p.likesCount || 0) + 1; state.postReactions.set(postId, reaction); state.likedPostIds.add(postId); }
  updateReactButtons(postId, !!reaction);
  try {
    const batch = writeBatch(db);
    if (reaction) batch.set(likeRef, { createdAt: serverTimestamp(), reaction }, { merge: true });
    else batch.delete(likeRef);
    const updates = { likesCount: increment((reaction ? 1 : 0) - (prev ? 1 : 0)) };
    if (prev) updates[`reactionCounts.${prev}`] = increment(-1);
    if (reaction) updates[`reactionCounts.${reaction}`] = increment(1);
    batch.update(postRef, updates);
    await batch.commit();
    // ಮೊದಲ ಬಾರಿ reaction ಕೊಟ್ಟಾಗ ಬರಹದ ಮಾಲೀಕರಿಗೆ ಅಧಿಸೂಚನೆ (ತನ್ನದೇ ಬರಹಕ್ಕೆ ಹೋಗುವುದಿಲ್ಲ).
    if (!prev && reaction && p.authorId) sendNotification(p.authorId, "like", `${state.profile.displayName} ${t("ನಿಮ್ಮ ಬರಹವನ್ನು ಇಷ್ಟಪಟ್ಟರು:")} ${p.title || t("ಬರಹ")}`, postId);
  } catch (err) {
    console.error(err);
    // ಹಿಂತಿರುಗಿಸಿ
    if (reaction) { applyDelta(p.reactionCounts, reaction, -1); p.likesCount = Math.max(0, (p.likesCount || 0) - 1); state.postReactions.delete(postId); state.likedPostIds.delete(postId); }
    if (prev) { applyDelta(p.reactionCounts, prev, 1); p.likesCount = (p.likesCount || 0) + 1; state.postReactions.set(postId, prev); state.likedPostIds.add(postId); }
    updateReactButtons(postId, false);
    toast(t("Reaction ಮಾಡಲಾಗಲಿಲ್ಲ."));
  }
}

// ಸಣ್ಣ tap = Like on/off (ಹಳೆಯ ನಡವಳಿಕೆ ಹಾಗೇ ಉಳಿದಿದೆ).
async function toggleLike(postId) {
  if (!requireAuth()) return;
  let cur = state.postReactions.get(postId);
  if (cur === undefined) {
    try {
      const s = await getDoc(doc(db, "posts", postId, "likes", state.user.uid));
      cur = s.exists() ? (s.data().reaction || "like") : null;
      if (cur) state.postReactions.set(postId, cur);
    } catch (e) { cur = null; }
  }
  await setReaction(postId, cur ? null : "like");
}

async function sharePost(postId) {
  const p = state.feedPosts.find((x) => x.id === postId);
  const title = p ? p.title : "ಕೋಶ";
  const url = `${location.origin}${location.pathname}#/post/${postId}`;
  const data = { title, text: `${title} — ಕೋಶ`, url };
  try {
    if (navigator.share) { await navigator.share(data); }
    else {
      await navigator.clipboard.writeText(url);
      toast(t("ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ"));
    }
    if (p) {
      try { await updateDoc(doc(db, "posts", postId), { sharesCount: increment(1) }); p.sharesCount = (p.sharesCount || 0) + 1; } catch (e) { /* ಎಣಿಕೆ ಐಚ್ಛಿಕ */ }
    }
  } catch (err) { /* ಬಳಕೆದಾರರು share ರದ್ದು ಮಾಡಿದರೆ ನಿರ್ಲಕ್ಷಿಸಿ */ }
}

const REPORT_REASONS = [
  "ಅಶ್ಲೀಲ / ಅನುಚಿತ ವಿಷಯ",
  "ಸ್ಪ್ಯಾಮ್",
  "ದ್ವೇಷ / ಕಿರುಕುಳ",
  "ತಪ್ಪು ಮಾಹಿತಿ",
  "ಇತರೆ",
];

// ಬರಹವನ್ನು ವರದಿ ಮಾಡಿ — ಕಾರಣ ಆಯ್ಕೆ ಮಾಡುವ modal.
// ಲಿಂಕ್ ನಕಲಿಸಿ (clipboard API ಇಲ್ಲದಿದ್ದರೆ textarea fallback).
async function copyLinkToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      return true;
    } catch (e2) { return false; }
  }
}

function shareProfileBtn(userDoc) {
  const b = document.createElement("button");
  b.className = "btn btn-outline btn-sm";
  b.type = "button";
  b.textContent = t("ಹಂಚಿಕೊಳ್ಳಿ");
  b.onclick = () => openShareProfileModal(userDoc);
  return b;
}

// ಪ್ರೊಫೈಲ್ ಹಂಚಿಕೊಳ್ಳಿ — QR + ಲಿಂಕ್ (modal).
function openShareProfileModal(userDoc) {
  const url = `https://avigyani.com/kosha/#/u/${userDoc.username}`;
  const root = $("#modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop" id="shareBackdrop">
      <div class="modal-box center">
        <h3>${esc(userDoc.displayName)}</h3>
        <div class="share-qr"><img src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(url)}" alt="QR" onerror="this.style.display='none'"></div>
        <p class="share-link muted small">${esc(url)}</p>
        <div class="row">
          <button class="btn btn-block" type="button" id="shareCopyBtn">${t("ಲಿಂಕ್ ನಕಲಿಸಿ")}</button>
          ${navigator.share ? `<button class="btn btn-outline btn-block" type="button" id="shareNativeBtn">${t("ಹಂಚಿಕೊಳ್ಳಿ")}</button>` : ""}
        </div>
        <button class="btn btn-ghost btn-block" type="button" id="shareCloseBtn" style="margin-top:8px">${t("ಮುಚ್ಚಿ")}</button>
      </div>
    </div>`;
  const close = () => { root.innerHTML = ""; };
  $("#shareCloseBtn").onclick = close;
  $("#shareBackdrop").onclick = (e) => { if (e.target.id === "shareBackdrop") close(); };
  $("#shareCopyBtn").onclick = async () => {
    if (await copyLinkToClipboard(url)) toast(t("ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ"));
    else toast(t("ಲಿಂಕ್ ನಕಲಿಸಲಾಗಲಿಲ್ಲ."));
  };
  const nativeBtn = $("#shareNativeBtn");
  if (nativeBtn) nativeBtn.onclick = async () => {
    try { await navigator.share({ title: "ಕೋಶ", text: `${userDoc.displayName} — ಕೋಶ`, url }); } catch (e) { /* ಬಳಕೆದಾರ ರದ್ದು ಮಾಡಿದರೆ ನಿರ್ಲಕ್ಷಿಸಿ */ }
  };
}

function openReportModal(postId) {
  if (!requireAuth()) return;
  const root = $("#modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop" id="reportBackdrop">
      <div class="modal-box">
        <h3>${t("ಬರಹವನ್ನು ವರದಿ ಮಾಡಿ")}</h3>
        <p class="muted small">${t("ಈ ಬರಹದಲ್ಲಿ ಏನು ತಪ್ಪಿದೆ? ನಿಮ್ಮ ವರದಿ ಕೋಶ ತಂಡಕ್ಕೆ (")}${KOSHA_CONTACT_EMAIL}${t(") ತಲುಪುತ್ತದೆ.")}</p>
        <form id="reportForm">
          <div class="field">
            ${REPORT_REASONS.map((r, i) => `
              <label class="radio-row"><input type="radio" name="reportReason" value="${esc(r)}" ${i === 0 ? "checked" : ""}> ${esc(t(r))}</label>`).join("")}
          </div>
          <div class="field"><label for="reportDetail">${t("ವಿವರ (ಐಚ್ಛಿಕ)")}</label>
            <textarea id="reportDetail" maxlength="300" style="min-height:70px" placeholder="${t("ಏನು ತಪ್ಪಿದೆ ಎಂದು ಒಂದು ಸಾಲಿನಲ್ಲಿ ಬರೆಯಿರಿ...")}"></textarea></div>
          <p class="error" id="reportError" hidden></p>
          <div class="row">
            <button class="btn btn-block" type="submit" id="reportSubmit">${t("ವರದಿ ಮಾಡಿ")}</button>
            <button class="btn btn-ghost btn-block" type="button" id="reportCancel">${t("ರದ್ದು")}</button>
          </div>
        </form>
      </div>
    </div>`;
  const close = () => { root.innerHTML = ""; };
  $("#reportCancel").onclick = close;
  $("#reportBackdrop").onclick = (e) => { if (e.target.id === "reportBackdrop") close(); };
  $("#reportForm").onsubmit = async (e) => {
    e.preventDefault();
    const btn = $("#reportSubmit");
    btn.disabled = true;
    try {
      await submitReport(postId);
      close();
    } catch (err) {
      console.error(err);
      const errEl = $("#reportError");
      errEl.textContent = err && err.message === "already-reported"
        ? t("ಈ ಬರಹವನ್ನು ನೀವು ಈಗಾಗಲೇ ವರದಿ ಮಾಡಿದ್ದೀರಿ.")
        : t("ವರದಿ ಮಾಡಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.");
      errEl.hidden = false;
      btn.disabled = false;
    }
  };
}

async function submitReport(postId) {
  const me = state.user.uid;
  const reportId = `${postId}_${me}`;
  const existing = await getDoc(doc(db, "reports", reportId)).catch(() => null);
  if (existing?.exists()) throw new Error("already-reported");
  const reason = (document.querySelector('input[name="reportReason"]:checked') || {}).value || REPORT_REASONS[0];
  const detail = $("#reportDetail").value.trim();
  const post = state.feedPosts.find((x) => x.id === postId) || null;
  const postUrl = `${location.origin}${location.pathname}#/post/${postId}`;
  await setDoc(doc(db, "reports", reportId), {
    postId,
    postAuthorId: post ? post.authorId : "",
    postAuthorName: post ? (post.authorName || "") : "",
    postAuthorUsername: post ? (post.authorUsername || "") : "",
    postSnippet: post ? (post.title || (post.content || "").slice(0, 120)) : "",
    reporterId: me,
    reporterName: state.profile.displayName || "",
    reporterUsername: state.profile.username || "",
    reason,
    detail,
    status: "open",
    createdAt: serverTimestamp(),
  });
  // ಇಮೇಲ್: ಬಳಕೆದಾರರ email app ತೆರೆದು, ಕೋಶ official email ಗೆ prefilled draft ಕೊಡುತ್ತದೆ.
  const subject = `ಕೋಶ ವರದಿ: ${reason}`;
  const body = `ಬರಹ: ${postUrl}\nಲೇಖಕ: ${post ? `${post.authorName || ""} (@${post.authorUsername || ""})` : ""}\nಕಾರಣ: ${reason}${detail ? `\nವಿವರ: ${detail}` : ""}\nವರದಿ ಮಾಡಿದವರು: ${state.profile.displayName || ""} (@${state.profile.username || ""})`;
  window.location.href = `mailto:${KOSHA_CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  toast(t("ವರದಿ ಮಾಡಲಾಗಿದೆ — email app ನಲ್ಲಿ Send ಒತ್ತಿ"));
}

function isKoshaOfficialUser() {
  const u = (state.profile?.username || "").toLowerCase();
  return u === "kosha_official" || u === "kosha_offical";
}

// ವರದಿಗಳು — ಕೇವಲ @kosha_official ಖಾತೆಗೆ (admin).
async function renderReports() {
  if (!requireAuth()) return;
  if (!isKoshaOfficialUser()) {
    view.innerHTML = `<div class="card center"><p>${t("ಈ ಪುಟ ಕೇವಲ ಕೋಶ official ಖಾತೆಗೆ ಮಾತ್ರ.")}</p><a class="btn btn-sm" href="#/">${t("ಮುಖಪುಟಕ್ಕೆ ಹೋಗಿ")}</a></div>`;
    return;
  }
  view.innerHTML = `
    <div class="card">
      <h2>${t("ವರದಿಗಳು")}</h2>
      <div id="reportsList">${skeletonHtml(3)}</div>
    </div>`;
  try {
    const snap = await getDocs(query(collection(db, "reports"), where("status", "==", "open")));
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    const box = $("#reportsList");
    if (!list.length) { box.innerHTML = `<p class="muted">${t("ಯಾವುದೇ ಬಾಕಿ ವರದಿಗಳಿಲ್ಲ.")}</p>`; return; }
    box.innerHTML = list.map((r) => `
      <div class="card report-row">
        <div><b>${esc(t(r.reason || ""))}</b> — <a href="#/post/${esc(r.postId)}">${t("ಬರಹ ನೋಡಿ")}</a></div>
        <p class="muted small">${esc(r.postSnippet || "")}</p>
        <p class="small">${t("ಲೇಖಕ:")} ${esc(r.postAuthorName || "")} (@${esc(r.postAuthorUsername || "")}${t(") • ವರದಿ:")} ${esc(r.reporterName || "")} (@${esc(r.reporterUsername || "")}) • ${timeAgo(r.createdAt)}</p>
        ${r.detail ? `<p class="small">${t("ವಿವರ:")} ${esc(r.detail)}</p>` : ""}
        <div class="row">
          <button class="btn btn-sm btn-outline" data-resolve="${esc(r.id)}">${t("ಪರಿಹರಿಸಲಾಗಿದೆ")}</button>
          <button class="btn btn-sm btn-ghost" data-delpost="${esc(r.postId)}" data-report="${esc(r.id)}" style="color:var(--copper)">${t("ಬರಹ ಅಳಿಸಿ")}</button>
        </div>
      </div>`).join("");
    box.querySelectorAll("[data-resolve]").forEach((b) => {
      b.onclick = async () => {
        await updateDoc(doc(db, "reports", b.dataset.resolve), { status: "resolved" }).catch(() => {});
        toast(t("ಪರಿಹರಿಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ"));
        route();
      };
    });
    box.querySelectorAll("[data-delpost]").forEach((b) => {
      b.onclick = async () => {
        if (!confirm(t("ಈ ಬರಹವನ್ನು ಅಳಿಸಬೇಕೇ?"))) return;
        try {
          await deleteDoc(doc(db, "posts", b.dataset.delpost));
          await updateDoc(doc(db, "reports", b.dataset.report), { status: "resolved" }).catch(() => {});
          toast(t("ಬರಹ ಅಳಿಸಲಾಗಿದೆ"));
          route();
        } catch (e) { toast(t("ಅಳಿಸಲಾಗಲಿಲ್ಲ.")); }
      };
    });
  } catch (e) {
    console.error(e);
    $("#reportsList").innerHTML = `<p class="muted">${t("ವರದಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.")}</p>`;
  }
}

// ============================================================
// ಕಥೆಗಳು (Stories) — ರಚನೆ + ವೀಕ್ಷಣೆ
// ============================================================
function openStoryComposer() {
  const root = $("#modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop" id="storyBackdrop">
      <div class="modal-box">
        <h3>${t("ಹೊಸ ಕಥೆ")}</h3>
        <p class="muted small">${t("ಕಥೆ 24 ಗಂಟೆಗಳ ಕಾಲ ಮಾತ್ರ ಇರುತ್ತದೆ.")}</p>
        <form id="storyForm">
          <div class="field"><label for="storyText">${t("ಬರಹ (ಐಚ್ಛಿಕ)")}</label>
            <textarea id="storyText" maxlength="500" style="min-height:90px" placeholder="${t("ಒಂದು ಸಾಲು, ಒಂದು ಭಾವ...")}"></textarea></div>
          <div class="field"><label for="storyMedia">${t("ವಿಡಿಯೋ ಅಥವಾ ಫೋಟೋ (ಐಚ್ಛಿಕ)")}</label>
            <input id="storyMedia" type="file" accept="image/*,video/*">
            <img id="storyPhotoPreview" class="story-preview" hidden alt="">
            <video id="storyVideoPreview" class="post-media" controls hidden playsinline></video>
            <p class="error" id="storyMediaError" hidden></p></div>
          <div class="field"><label for="storyLink">${t("ಲಿಂಕ್ (ಐಚ್ಛಿಕ)")}</label>
            <input id="storyLink" type="url" maxlength="500" placeholder="https://..."></div>
          <div class="row">
            <button class="btn" type="submit" id="storySubmit">${t("ಪ್ರಕಟಿಸಿ")}</button>
            <button class="btn btn-ghost" type="button" id="storyCancel">${t("ರದ್ದು")}</button>
          </div>
        </form>
      </div>
    </div>`;
  $("#storyCancel").onclick = () => { root.innerHTML = ""; };
  $("#storyBackdrop").addEventListener("click", (e) => { if (e.target.id === "storyBackdrop") root.innerHTML = ""; });
  // ಮಾಧ್ಯಮ ಆಯ್ಕೆ ಮಾಡಿದ ಕೂಡಲೇ ಪೂರ್ವವೀಕ್ಷಣೆ ತೋರಿಸಿ (ಫೋಟೋಗೆ img, ವಿಡಿಯೋಗೆ video).
  $("#storyMedia").addEventListener("change", (e) => {
    const f = e.target.files[0];
    const imgPrev = $("#storyPhotoPreview");
    const vidPrev = $("#storyVideoPreview");
    const errEl = $("#storyMediaError");
    errEl.hidden = true;
    if (imgPrev.src) URL.revokeObjectURL(imgPrev.src);
    if (vidPrev.src) URL.revokeObjectURL(vidPrev.src);
    imgPrev.hidden = true;
    vidPrev.hidden = true;
    if (!f) return;
    if ((f.type || "").startsWith("video/")) {
      if ((f.size || 0) > 50 * 1024 * 1024) {
        errEl.textContent = t("ವಿಡಿಯೋ 50MB ಗಿಂತ ದೊಡ್ಡದಿದೆ — ಚಿಕ್ಕ ವಿಡಿಯೋ ಆಯ್ಕೆ ಮಾಡಿ.");
        errEl.hidden = false;
        e.target.value = "";
        return;
      }
      vidPrev.src = URL.createObjectURL(f);
      vidPrev.hidden = false;
    } else {
      imgPrev.src = URL.createObjectURL(f);
      imgPrev.hidden = false;
    }
  });
  $("#storyForm").onsubmit = async (e) => {
    e.preventDefault();
    const text = $("#storyText").value.trim();
    const file = $("#storyMedia").files[0];
    const link = $("#storyLink").value.trim();
    if (!text && !file && !link) { toast(t("ಬರಹ, ಫೋಟೋ, ವಿಡಿಯೋ ಅಥವಾ ಲಿಂಕ್ ಹಾಕಿ")); return; }
    const btn = $("#storySubmit");
    btn.disabled = true;
    try {
      let photoURL = "";
      let videoURL = "";
      if (file) {
        try {
          if ((file.type || "").startsWith("video/")) {
            videoURL = await uploadVideo(file, "kosha/stories");
          } else {
            const blob = await processImage(file, 1080);
            photoURL = await uploadImage(blob, "kosha/stories");
          }
        } catch (err) {
          // ಮಾಧ್ಯಮ ಅಪ್‌ಲೋಡ್ ವಿಫಲವಾದರೆ ಉಳಿಸುವುದನ್ನು ನಿಲ್ಲಿಸಿ — ಮಾಧ್ಯಮ
          // ಇಲ್ಲದೆ "ಪ್ರಕಟಿಸಲಾಗಿದೆ" ಎಂದು ತೋರಿಸುವುದು ತಪ್ಪು (silent failure).
          console.error(err);
          const msg = err && err.message === "video-too-big"
            ? t("ವಿಡಿಯೋ 50MB ಗಿಂತ ದೊಡ್ಡದಿದೆ — ಚಿಕ್ಕ ವಿಡಿಯೋ ಆಯ್ಕೆ ಮಾಡಿ.")
            : err && err.message === "unsupported-format"
              ? t("ಈ ಫೋಟೋ format ಬೆಂಬಲಿಸುವುದಿಲ್ಲ — JPG ಅಥವಾ PNG ಫೋಟೋ ಆಯ್ಕೆ ಮಾಡಿ")
              : err && err.message === "image-read-failed"
                ? t("ಫೋಟೋ ಓದಲಾಗಲಿಲ್ಲ — ಬೇರೆ ಫೋಟೋ ಪ್ರಯತ್ನಿಸಿ")
                : err && err.message === "cloudinary-not-configured"
                  ? t("ಫೋಟೋ setup ಬಾಕಿ ಇದೆ — Cloudinary ಸಂರಚನೆ ಬೇಕು")
                  : t("ಫೈಲ್ upload ಆಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.");
          const errEl = $("#storyMediaError");
          errEl.textContent = msg;
          errEl.hidden = false;
          toast(msg);
          btn.disabled = false;
          return;
        }
      }
      const now = Date.now();
      await addDoc(collection(db, "stories"), {
        authorId: state.user.uid,
        authorName: state.profile.displayName,
        authorPhoto: state.profile.photoURL || "",
        text,
        photoURL,
        videoURL,
        link,
        createdAt: serverTimestamp(),
        expiresAt: Timestamp.fromDate(new Date(now + 24 * 60 * 60 * 1000)),
      });
      root.innerHTML = "";
      toast(t("ಕಥೆ ಪ್ರಕಟಿಸಲಾಗಿದೆ"));
      await loadStories();
      renderStoriesBar();
    } catch (err) { console.error(err); toast(t("ಕಥೆ ಪ್ರಕಟಿಸಲಾಗಲಿಲ್ಲ.")); btn.disabled = false; }
  };
}

let storyTimer = null;
function openStoryViewer(startIndex) {
  const list = state.stories;
  if (!list.length) return;
  let idx = startIndex;
  const root = $("#modalRoot");
  function show() {
    const s = list[idx];
    clearTimeout(storyTimer);
    document.body.classList.add("page-stories");
    const isMine = state.user && s.authorId === state.user.uid;
    const hasVideo = !!s.videoURL;
    root.innerHTML = `
      <div class="modal-backdrop" style="padding:0">
        <div class="story-viewer">
          <div class="story-progress">
            ${list.map((_, i) => `<span class="seg ${i < idx ? "done" : i === idx ? "active" : ""}${i === idx && hasVideo ? " slow" : ""}"><i></i></span>`).join("")}
          </div>
          <div class="story-head">
            ${avatarHtml({ displayName: s.authorName, photoURL: s.authorPhoto }, 36)}
            <div><b>${esc(s.authorName)}</b><br><span class="small" style="opacity:.8">${timeAgo(s.createdAt)}</span></div>
          </div>
          <button class="story-close" id="storyClose" aria-label="${t("ಮುಚ್ಚಿ")}">✕</button>
          ${isMine ? `<button class="story-delete" id="storyDelete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>` : ""}
          <div class="story-body">
            ${s.videoURL ? `<video id="storyVideo" class="story-video" src="${esc(s.videoURL)}" controls preload="metadata" playsinline autoplay muted></video>` : ""}
            ${s.photoURL ? `<img src="${esc(s.photoURL)}" alt="">` : ""}
            ${s.text ? `<div class="story-text">${esc(s.text)}</div>` : ""}
            ${s.link ? `<a class="story-link-btn" href="${esc(linkUrl("website", s.link))}" target="_blank" rel="noopener">${t("ಲಿಂಕ್ ತೆರೆಯಿರಿ")} ↗</a>` : ""}
          </div>
          <div class="story-foot">
            <button id="storyPrev">${t("← ಹಿಂದಿನದು")}</button>
            <button id="storyNext">${t("ಮುಂದಿನದು →")}</button>
          </div>
        </div>
      </div>`;
    $("#storyClose").onclick = close;
    const delBtn = $("#storyDelete");
    if (delBtn) delBtn.onclick = async () => {
      if (!confirm(t("ಈ story ಅಳಿಸಬೇಕೇ?"))) return;
      try {
        await deleteDoc(doc(db, "stories", s.id));
        state.stories = state.stories.filter((x) => x.id !== s.id);
        toast(t("Story ಅಳಿಸಲಾಗಿದೆ"));
        close();
        renderStoriesBar();
      } catch (e) { toast(t("ಅಳಿಸಲಾಗಲಿಲ್ಲ.")); }
    };
    $("#storyPrev").onclick = () => { idx = idx > 0 ? idx - 1 : list.length - 1; show(); };
    $("#storyNext").onclick = () => { idx + 1 < list.length ? (idx++, show()) : close(); };
    const advance = () => { idx + 1 < list.length ? (idx++, show()) : close(); };
    if (hasVideo) {
      // ವಿಡಿಯೋ ಮುಗಿದಾಗ ಮುಂದಕ್ಕೆ (loop ಇರುವುದರಿಂದ ended ಬರದಿರಬಹುದು);
      // 15 ಸೆಕೆಂಡ್‌ಗಿಂತ ಉದ್ದವಾದ ವಿಡಿಯೋಗೆ fallback timer.
      storyTimer = setTimeout(advance, 15000);
      const vid = $("#storyVideo");
      if (vid) vid.addEventListener("ended", () => { clearTimeout(storyTimer); advance(); }, { once: true });
    } else {
      storyTimer = setTimeout(advance, 6000);
    }
  }
  function close() { clearTimeout(storyTimer); document.body.classList.remove("page-stories"); root.innerHTML = ""; }
  show();
}

// ============================================================
// ಹೊಸ ಬರಹ ರಚಿಸಿ
// ============================================================
// ಬರಹ ರಚನೆ ಫಾರ್ಮ್ — #/write ಪುಟ ಬಳಸುತ್ತದೆ.
function createFormHtml() {
  return `
      <form id="postForm">
        <div class="field"><label for="postContent">${t("ಬರಹ")}</label>
          <textarea id="postContent" required maxlength="20000" placeholder="${t("ಇಲ್ಲಿ ನಿಮ್ಮ ಬರಹವನ್ನು ಬರೆಯಿರಿ...")}"></textarea></div>
        <div class="field"><label for="postMedia">${t("ಫೋಟೋ ಅಥವಾ ವಿಡಿಯೋ (ಐಚ್ಛಿಕ)")}</label>
          <input id="postMedia" type="file" accept="image/*,video/*">
          <p class="hint">${t("ಫೋಟೋ 1200px ಗೆ ಚಿಕ್ಕದಾಗಿ, compress ಮಾಡಿ ಅಪ್\u200cಲೋಡ್ ಆಗುತ್ತದೆ. ವಿಡಿಯೋ ಗರಿಷ್ಠ 50MB.")}</p>
          <img id="photoPreview" class="post-photo" hidden alt="">
          <video id="videoPreview" class="post-media" controls hidden playsinline></video>
          <p class="error" id="mediaError" hidden></p></div>
        <div class="field"><label for="postTags">${t("ಟ್ಯಾಗ್\u200cಗಳು (ಐಚ್ಛಿಕ)")}</label>
          <input id="postTags" maxlength="120" placeholder="${t("ಉದಾ: ಕವನ, ಪ್ರೀತಿ, ಮಳೆ")}">
          <p class="hint">${t("comma (,) ನಿಂದ ಬೇರ್ಪಡಿಸಿ — ಗರಿಷ್ಠ 5 ಟ್ಯಾಗ್\u200cಗಳು.")}</p></div>
        <button class="btn btn-block" type="submit" id="publishBtn">${t("ಪ್ರಕಟಿಸಿ")}</button>
      </form>`;
}

function armCreateForm(onPublished) {
  $("#postMedia").addEventListener("change", (e) => {
    const f = e.target.files[0];
    const imgPrev = $("#photoPreview");
    const vidPrev = $("#videoPreview");
    const errEl = $("#mediaError");
    errEl.hidden = true;
    if (imgPrev.src) URL.revokeObjectURL(imgPrev.src);
    if (vidPrev.src) URL.revokeObjectURL(vidPrev.src);
    imgPrev.hidden = true;
    vidPrev.hidden = true;
    if (!f) return;
    const url = URL.createObjectURL(f);
    if ((f.type || "").startsWith("video/")) {
      if ((f.size || 0) > 50 * 1024 * 1024) {
        errEl.textContent = t("ವಿಡಿಯೋ 50MB ಗಿಂತ ದೊಡ್ಡದಿದೆ — ಚಿಕ್ಕ ವಿಡಿಯೋ ಆಯ್ಕೆ ಮಾಡಿ.");
        errEl.hidden = false;
        e.target.value = "";
        return;
      }
      vidPrev.src = url;
      vidPrev.hidden = false;
    } else {
      imgPrev.src = url;
      imgPrev.hidden = false;
    }
  });
  $("#postForm").onsubmit = async (e) => {
    e.preventDefault();
    const btn = $("#publishBtn");
    btn.disabled = true;
    try {
      const file = $("#postMedia").files[0];
      let photoURL = "";
      let videoURL = "";
      if (file) {
        try {
          if ((file.type || "").startsWith("video/")) {
            videoURL = await uploadVideo(file, "kosha/posts");
          } else {
            const blob = await processImage(file, 1200);
            photoURL = await uploadImage(blob, "kosha/posts");
          }
        } catch (err) {
          console.error(err);
          toast(err && err.message === "video-too-big"
            ? t("ವಿಡಿಯೋ 50MB ಗಿಂತ ದೊಡ್ಡದಿದೆ — ಚಿಕ್ಕ ವಿಡಿಯೋ ಆಯ್ಕೆ ಮಾಡಿ")
            : err && err.message === "cloudinary-not-configured"
              ? t("ಮೀಡಿಯಾ setup ಬಾಕಿ ಇದೆ — Cloudinary ಸಂರಚನೆ ಬೇಕು")
              : t("ಮೀಡಿಯಾ ಅಪ್\u200cಲೋಡ್ ಆಗಲಿಲ್ಲ — ಮೀಡಿಯಾ ಇಲ್ಲದೆ ಮುಂದುವರಿಸಲಾಗುತ್ತಿದೆ"));
        }
      }
      const tags = $("#postTags").value.split(",")
        .map((t) => t.replace(/^#+/, "").trim())
        .filter((t) => t.length > 0 && t.length <= 20)
        .slice(0, 5);
      const refDoc = await addDoc(collection(db, "posts"), {
        authorId: state.user.uid,
        authorName: state.profile.displayName,
        authorUsername: state.profile.username,
        authorPhoto: state.profile.photoURL || "",
        title: "",
        category: "",
        content: $("#postContent").value.trim(),
        photoURL,
        videoURL,
        tags,
        likesCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        reactionCounts: { like: 0, love: 0, sad: 0 },
        createdAt: serverTimestamp(),
      });
      toast(t("ಬರಹ ಪ್ರಕಟಿಸಲಾಗಿದೆ!"));
      if (onPublished) await onPublished();
    } catch (err) {
      console.error(err);
      toast(t("ಪ್ರಕಟಿಸಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."));
      btn.disabled = false;
    }
  };
}

// ಬರೆಯಿರಿ ಪುಟ — ಪ್ರತ್ಯೇಕ ಪೂರ್ಣ ಪುಟ (feed ನಲ್ಲಿ inline ಅಲ್ಲ).
async function renderWrite() {
  if (!requireAuth()) return;
  view.innerHTML = `
    <div class="card">
      <h2>${t("ಹೊಸ ಬರಹ")}</h2>
      <p class="muted">${t("ನಿಮ್ಮ ಕವನ, ಕಥೆ ಅಥವಾ ಲೇಖನವನ್ನು ಹಂಚಿಕೊಳ್ಳಿ. ಪ್ರಕಟಿಸಿದ ಕೂಡಲೇ ಎಲ್ಲರಿಗೂ ಕಾಣಿಸುತ್ತದೆ.")}</p>
      ${createFormHtml()}
    </div>`;
  armCreateForm(async () => { location.hash = "#/"; });
}

// Feed composer: trigger card + inline form (stories ಕೆಳಗೆ).
function composerTriggerHtml() {
  if (!state.user || !state.profile) return "";
  return `
    <div class="card composer-trigger" id="composerTrigger">
      ${avatarHtml(state.profile, 40)}
      <span class="composer-prompt">${t("ಈಗೇನು ಯೋಚಿಸುತ್ತಿದ್ದೀರಿ?")}</span>
    </div>`;
}

function renderComposerBox() {
  const box = $("#composerBox");
  if (!box) return;
  box.innerHTML = composerTriggerHtml();
  const trig = $("#composerTrigger");
  if (trig) trig.onclick = () => { if (requireAuth()) location.hash = "#/write"; };
}

// ============================================================
// ಪೋಸ್ಟ್ ಪುಟ — ಪೂರ್ಣ ಬರಹ, like, ಕಾಮೆಂಟ್, share
// ============================================================
async function renderPost(postId) {
  if (!isFirebaseConfigured) { renderLanding(); return; }
  view.innerHTML = loadingHtml();
  let post;
  try {
    const snap = await getDoc(doc(db, "posts", postId));
    if (!snap.exists()) { view.innerHTML = errorCard(t("ಈ ಬರಹ ಸಿಗಲಿಲ್ಲ.")); return; }
    post = { id: snap.id, ...snap.data() };
  } catch (e) { view.innerHTML = errorCard(t("ಬರಹವನ್ನು ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.")); return; }

  // ಲೇಖಕರ ಗೌಪ್ಯತೆ ಸೆಟ್ಟಿಂಗ್ (ಕಾಮೆಂಟ್ ನಿರ್ಬಂಧಕ್ಕಾಗಿ)
  let authorProfile = null;
  try {
    const as = await getDoc(doc(db, "users", post.authorId));
    if (as.exists()) authorProfile = { uid: post.authorId, ...as.data() };
  } catch (e) { /* ನಿರ್ಲಕ್ಷಿಸಿ */ }

  let myReaction = null;
  if (state.user) {
    try {
      const ls = await getDoc(doc(db, "posts", postId, "likes", state.user.uid));
      myReaction = ls.exists() ? (ls.data().reaction || "like") : null;
    } catch (e) { myReaction = null; }
  }
  // liked/reaction ಸ್ಥಿತಿಯನ್ನು state ನೊಂದಿಗೆ ಸಿಂಕ್ ಮಾಡಿ (optimistic update ಗೆ ಬೇಕು).
  if (myReaction) { state.likedPostIds.add(postId); state.postReactions.set(postId, myReaction); }
  else { state.likedPostIds.delete(postId); state.postReactions.delete(postId); }

  const commentsSnap = await getDocs(query(collection(db, "posts", postId, "comments"), orderBy("createdAt", "asc"), limit(100))).catch(() => null);
  const comments = commentsSnap ? commentsSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [];

  // ಸಂಬಂಧಿಸಿದ ಬರಹಗಳು/ಪೋಸ್ಟರ್‌ಗಳು — feed cache ಖಾಲಿ ಇದ್ದರೆ (ನೇರ link ನಿಂದ ಬಂದಾಗ) ತಂದುಕೊಳ್ಳಿ.
  if (!state.feedPosts.length) await loadFeedPosts().catch(() => {});
  const rel = relatedFor(post);

  const viewerIsFriend = state.user ? (state.user.uid === post.authorId || isFriend(post.authorId)) : false;
  const canComment = !authorProfile || authorProfile.privacy?.allowComments === "everyone" || viewerIsFriend;
  const postCounts = countsRowHtml(post, true);

  view.innerHTML = `
    <div class="card">
      <div class="post-author">
        <a href="#/u/${esc(post.authorUsername || "")}">${avatarHtml({ displayName: post.authorName, photoURL: post.authorPhoto })}</a>
        <div class="who"><b><a href="#/u/${esc(post.authorUsername || "")}" style="color:inherit">${esc(post.authorName)}</a></b>${badgeHtml(post.authorUsername, 15)}<br>
        <span class="uname">@${esc(post.authorUsername || "")} • <span class="post-time">${timeAgo(post.createdAt)}</span></span></div>
        ${state.user && state.user.uid !== post.authorId ? `<button class="post-menu-btn" type="button" id="postMenuBtn" aria-label="${t("ಹೆಚ್ಚಿನ ಆಯ್ಕೆಗಳು")}">⋯</button>` : ""}
      </div>
      ${post.category ? `<span class="cat-badge">${esc(t(CATEGORIES[post.category] || post.category || ""))}</span>` : ""}
      ${post.title ? `<h2 class="post-title" style="font-size:22px">${esc(post.title)}</h2>` : ""}
      <div class="post-content ${post.category === "kavana" ? "poem" : ""}">${esc(post.content)}</div>
      ${mediaHtml(post)}
      ${tagChipsHtml(post.tags)}
      <div class="post-counts" id="postCountsRow"${postCounts ? "" : " hidden"}>${postCounts}</div>
      <div class="post-actions">
        <button class="action-btn react-btn${myReaction ? " react-" + myReaction : ""}" id="likeBtn" data-post-id="${esc(postId)}">
          ${reactBtnInner(post)}
        </button>
        <button class="action-btn" id="shareBtn2">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>
          ${t("ಹಂಚಿಕೊಳ್ಳಿ")}
        </button>
        ${state.user && state.user.uid === post.authorId ? `<button class="action-btn" id="deletePostBtn" style="color:var(--copper)">${t("ಅಳಿಸಿ")}</button>` : ""}
      </div>
    </div>
    <div class="card">
      <h3>${t("ಕಾಮೆಂಟ್\u200cಗಳು (")}${comments.length})</h3>
      <div id="commentsList">
        ${comments.length ? comments.map((c) => `
          <div class="comment">
            ${avatarHtml({ displayName: c.authorName }, 34)}
            <div class="comment-body">
              <div class="c-head"><b>${esc(c.authorName)}</b>${badgeHtml(c.authorUsername, 14)} • <span class="post-time">${timeAgo(c.createdAt)}</span></div>
              <div class="c-text">${esc(c.text)}</div>
            </div>
          </div>`).join("") : `<p class="muted">${t("ಇನ್ನೂ ಯಾವ ಕಾಮೆಂಟ್ ಇಲ್ಲ. ಮೊದಲ ಕಾಮೆಂಟ್ ಬರೆಯಿರಿ!")}</p>`}
      </div>
      ${canComment
        ? `<form class="comment-form" id="commentForm">
             <input id="commentText" required maxlength="1000" placeholder="${t("ಕಾಮೆಂಟ್ ಬರೆಯಿರಿ...")}" ${state.user ? "" : "disabled"}>
             <button class="btn btn-sm" type="submit">${t("ಕಳುಹಿಸಿ")}</button>
           </form>`
        : `<p class="privacy-notice">${t("ಈ ಬರಹದ ಕಾಮೆಂಟ್\u200cಗಳು ಲೇಖಕರ ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ.")}</p>`}
      ${!state.user && canComment ? `<p class="muted small center">${t("ಕಾಮೆಂಟ್ ಮಾಡಲು")} <a href="#/login">${t("ಲಾಗಿನ್ ಮಾಡಿ")}</a>.</p>` : ""}
    </div>
    ${rel.articles.length ? `<div class="card"><h3 class="section-title">${t("ಸಂಬಂಧಿಸಿದ ಬರಹಗಳು")}</h3>${rel.articles.map(relatedRowHtml).join("")}</div>` : ""}
    ${rel.posters.length ? `<div class="card"><h3 class="section-title">${t("ಸಂಬಂಧಿಸಿದ ಪೋಸ್ಟರ್\u200cಗಳು")}</h3><div class="related-posters">${rel.posters.map((p) => `<a class="related-poster" href="#/post/${esc(p.id)}">${p.videoURL ? `<video class="related-poster-vid" src="${esc(p.videoURL)}" muted preload="metadata" playsinline></video>` : p.photoURL ? `<img src="${esc(p.photoURL)}" alt="" loading="lazy">` : `<span class="related-poster-ph"></span>`}<span>${esc(p.title || (p.content || "").slice(0, 40))}</span></a>`).join("")}</div></div>` : ""}`;

  armPhotoFade(view);
  // ಟ್ಯಾಗ್ ಒತ್ತಿದರೆ ಹುಡುಕು ಪುಟಕ್ಕೆ (ಆ ಟ್ಯಾಗ್ ನೊಂದಿಗೆ).
  view.querySelectorAll("[data-tag]").forEach((b) => {
    b.onclick = () => { state.searchQuery = b.dataset.tag; location.hash = "#/search"; };
  });
  const postMenuBtn = $("#postMenuBtn");
  if (postMenuBtn) postMenuBtn.onclick = (e) => { e.stopPropagation(); openPostMenu(postId, postMenuBtn); };
  $("#likeBtn").onclick = async () => {
    // Long-press ನಿಂದ picker ತೆರೆದಿದ್ದರೆ ಈ click ಅನ್ನು ನಿರ್ಲಕ್ಷಿಸಿ (toggle ಬೇಡ).
    if (reactLongPressed) { reactLongPressed = false; return; }
    if (!requireAuth()) return;
    await toggleLike(postId);
    // optimistic update ಈಗಾಗಲೇ ಬಟನ್ ನವೀಕರಿಸಿದೆ — ಪುಟವನ್ನು ಮತ್ತೆ ಲೋಡ್ ಮಾಡಬೇಡಿ.
  };
  $("#shareBtn2").onclick = async () => {
    state.feedPosts = state.feedPosts.some((x) => x.id === postId) ? state.feedPosts : [{ ...post }];
    await sharePost(postId);
    const row = $("#postCountsRow");
    if (row) {
      const html = countsRowHtml(state.feedPosts.find((x) => x.id === postId) || post, true);
      row.innerHTML = html;
      row.hidden = !html;
    }
  };
  const delBtn = $("#deletePostBtn");
  if (delBtn) {
    delBtn.onclick = async () => {
      if (!confirm(t("ಈ ಬರಹವನ್ನು ಅಳಿಸಬೇಕೇ?"))) return;
      try {
        await deleteDoc(doc(db, "posts", postId));
        toast(t("ಬರಹ ಅಳಿಸಲಾಗಿದೆ"));
        location.hash = "#/";
      } catch (e) { toast(t("ಅಳಿಸಲಾಗಲಿಲ್ಲ.")); }
    };
  }
  const cForm = $("#commentForm");
  if (cForm) {
    cForm.onsubmit = async (e) => {
      e.preventDefault();
      if (!requireAuth()) return;
      const text = $("#commentText").value.trim();
      if (!text) return;
      try {
        await addDoc(collection(db, "posts", postId, "comments"), {
          authorId: state.user.uid,
          authorName: state.profile.displayName,
          authorUsername: state.profile.username,
          text,
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, "posts", postId), { commentsCount: increment(1) });
        sendNotification(post.authorId, "comment", `${state.profile.displayName} ${t("ನಿಮ್ಮ ಬರಹಕ್ಕೆ ಕಾಮೆಂಟ್ ಮಾಡಿದರು:")} ${text.slice(0, 80)}`, postId);
        toast(t("ಕಾಮೆಂಟ್ ಸೇರಿಸಲಾಗಿದೆ"));
        route();
      } catch (err) { console.error(err); toast(t("ಕಾಮೆಂಟ್ ಸೇರಿಸಲಾಗಲಿಲ್ಲ.")); }
    };
  }
}

// ============================================================
// ಅಧಿಸೂಚನೆಗಳು
// ============================================================
async function renderNotifications() {
  if (!requireAuth()) return;
  view.innerHTML = `
    <div class="card">
      <div class="row space-between">
        <h2>${t("ಅಧಿಸೂಚನೆಗಳು")}</h2>
        <button class="btn btn-sm" id="markAllReadBtn" type="button">${t("ಎಲ್ಲವನ್ನೂ ಓದಿದೆ")}</button>
      </div>
      <div id="notifList">${skeletonHtml(3)}</div>
    </div>`;
  $("#markAllReadBtn").onclick = async () => {
    try {
      const snap = await getDocs(query(collection(db, "notifications"), where("to", "==", state.user.uid)));
      const unread = snap.docs.filter((d) => d.data().read === false);
      for (let i = 0; i < unread.length; i += 450) {
        const batch = writeBatch(db);
        unread.slice(i, i + 450).forEach((d) => batch.update(d.ref, { read: true }));
        await batch.commit();
      }
      toast(t("ಎಲ್ಲಾ ಅಧಿಸೂಚನೆಗಳನ್ನು ಓದಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ"));
      route();
    } catch (e) { toast(t("ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.")); }
  };
  try {
    const snap = await getDocs(query(collection(db, "notifications"), where("to", "==", state.user.uid)));
    const list = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => {
        const ta = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : 0;
        const tb = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : 0;
        return tb - ta;
      });
    const box = $("#notifList");
    if (!list.length) { box.innerHTML = `<p class="muted">${t("ಇನ್ನೂ ಯಾವ ಅಧಿಸೂಚನೆಯೂ ಇಲ್ಲ.")}</p>`; return; }
    box.innerHTML = list.map((n) => `
      <div class="notif ${n.read ? "" : "unread"}" data-notif="${esc(n.id)}" data-post="${esc(n.postId || "")}" data-chat="${esc(n.chatId || "")}" data-type="${esc(n.type || "")}">
        <span class="notif-dot" aria-hidden="true"></span>
        <div class="notif-body">
          <div class="notif-text">${esc(n.text || "")}</div>
          <div class="post-time">${timeAgo(n.createdAt)}</div>
        </div>
      </div>`).join("");
    box.querySelectorAll("[data-notif]").forEach((el) => {
      el.onclick = async () => {
        try { await updateDoc(doc(db, "notifications", el.dataset.notif), { read: true }); } catch (e) { /* ನಿರ್ಲಕ್ಷಿಸಿ */ }
        el.classList.remove("unread");
        if (el.dataset.post) location.hash = `#/post/${el.dataset.post}`;
        else if (el.dataset.chat) location.hash = `#/chat/${el.dataset.chat}`;
        else if ((el.dataset.type || "").startsWith("friend")) location.hash = "#/friends";
      };
    });
  } catch (e) {
    console.error(e);
    $("#notifList").innerHTML = `<p class="muted">${t("ಅಧಿಸೂಚನೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.")}</p>`;
  }
}

// ============================================================
// ಇನ್‌ಬಾಕ್ಸ್ (1-to-1 ಮೆಸೇಜ್‌ಗಳು)
// ============================================================
async function renderInbox() {
  if (!requireAuth()) return;
  view.innerHTML = `
    <div class="card">
      <h2>${t("ಇನ್\u200cಬಾಕ್ಸ್")}</h2>
      <div id="inboxList">${skeletonHtml(3)}</div>
    </div>`;
  try {
    const snap = await getDocs(query(collection(db, "chats"), where("participants", "array-contains", state.user.uid)));
    const list = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => {
        const ta = a.lastMessageAt?.toDate ? a.lastMessageAt.toDate().getTime() : 0;
        const tb = b.lastMessageAt?.toDate ? b.lastMessageAt.toDate().getTime() : 0;
        return tb - ta;
      });
    const box = $("#inboxList");
    if (!list.length) { box.innerHTML = `<p class="muted">${t("ಇನ್ನೂ ಯಾವ ಮೆಸೇಜ್ ಇಲ್ಲ — ಸ್ನೇಹಿತರ ಪ್ರೊಫೈಲ್ ನಿಂದ ಮೆಸೇಜ್ ಮಾಡಿ.")}</p>`; return; }
    box.innerHTML = list.map((c) => {
      const otherUid = (c.participants || []).find((u) => u !== state.user.uid) || "";
      const name = c.participantNames?.[otherUid] || t("ಯಾರೋ");
      const photo = c.participantPhotos?.[otherUid] || "";
      const unread = c.unread?.[state.user.uid] || 0;
      return `
      <div class="chat-row ${unread ? "unread" : ""}" data-chat="${esc(c.id)}">
        ${avatarHtml({ displayName: name, photoURL: photo }, 46)}
        <div class="chat-body">
          <div class="chat-name">${esc(name)}${badgeHtml(c.participantUsernames?.[otherUid], 15)}</div>
          <div class="chat-last">${esc(c.lastMessage || "")}</div>
        </div>
        <div class="chat-meta">
          <span class="post-time">${timeAgo(c.lastMessageAt)}</span>
          ${unread ? `<span class="chat-unread">${unread > 9 ? "9+" : unread}</span>` : ""}
        </div>
      </div>`;
    }).join("");
    box.querySelectorAll("[data-chat]").forEach((el) => {
      el.onclick = () => { location.hash = `#/chat/${el.dataset.chat}`; };
    });
  } catch (e) {
    console.error(e);
    $("#inboxList").innerHTML = `<p class="muted">${t("ಇನ್\u200cಬಾಕ್ಸ್ ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.")}</p>`;
  }
}

async function renderChat(chatId) {
  if (!requireAuth()) return;
  stopChatListener();
  const me = state.user.uid;
  const parts = String(chatId || "").split("_");
  if (parts.length !== 2 || !parts.includes(me)) {
    view.innerHTML = errorCard(t("ಈ ಚಾಟ್ ನಿಮಗೆ ಲಭ್ಯವಿಲ್ಲ."));
    return;
  }
  const otherUid = parts.find((u) => u !== me);
  view.innerHTML = `
    <div class="card">
      <div id="chatHead">${loadingHtml()}</div>
      <div class="chat-box" id="chatBox"></div>
      <div id="chatFilePreview" hidden></div>
      <form class="chat-form" id="chatForm">
        <button class="chat-attach-btn" id="chatAttachBtn" type="button" title="${t("ಫೋಟೋ / ವಿಡಿಯೋ ಕಳುಹಿಸಿ")}" aria-label="${t("ಫೋಟೋ / ವಿಡಿಯೋ ಕಳುಹಿಸಿ")}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
        </button>
        <input type="file" id="chatFile" accept="image/*,video/*" hidden>
        <input id="chatInput" maxlength="1000" placeholder="${t("ಮೆಸೇಜ್ ಬರೆಯಿರಿ...")}" autocomplete="off">
        <button class="btn" type="submit">${t("ಕಳುಹಿಸಿ")}</button>
      </form>
    </div>`;
  // ಫೈಲ್ ಆಯ್ಕೆ + preview (ಕಳುಹಿಸುವ ಮೊದಲು thumbnail ತೋರಿಸಿ).
  let chatFileUrl = null;
  $("#chatAttachBtn").onclick = () => $("#chatFile").click();
  $("#chatFile").addEventListener("change", (e) => {
    const f = e.target.files[0];
    const preview = $("#chatFilePreview");
    if (chatFileUrl) { URL.revokeObjectURL(chatFileUrl); chatFileUrl = null; }
    if (!f || !preview) return;
    chatFileUrl = URL.createObjectURL(f);
    const isVideo = (f.type || "").startsWith("video/");
    preview.innerHTML = `
      <div class="chat-file-preview">
        ${isVideo ? `<video src="${chatFileUrl}" muted preload="metadata"></video>` : `<img src="${chatFileUrl}" alt="">`}
        <button type="button" id="chatFileRemove" aria-label="${t("ತೆಗೆದುಹಾಕಿ")}">✕</button>
      </div>`;
    preview.hidden = false;
    $("#chatFileRemove").onclick = () => {
      $("#chatFile").value = "";
      preview.innerHTML = "";
      preview.hidden = true;
      if (chatFileUrl) { URL.revokeObjectURL(chatFileUrl); chatFileUrl = null; }
    };
  });
  // ಇನ್ನೊಬ್ಬರ ವಿವರ
  let other = null;
  try {
    const snap = await getDoc(doc(db, "users", otherUid));
    if (snap.exists()) other = { uid: otherUid, ...snap.data() };
  } catch (e) { /* ನಿರ್ಲಕ್ಷಿಸಿ */ }
  $("#chatHead").innerHTML = `
    <div class="chat-head">
      <a href="#/inbox">${t("‹ ಹಿಂದೆ")}</a>
      ${avatarHtml(other || { displayName: t("ಯಾರೋ") }, 42)}
      <div><b>${esc(other?.displayName || t("ಯಾರೋ"))}</b>${badgeHtml(other?.username, 18)}${other?.username ? `<div class="uname muted">@${esc(other.username)}</div>` : ""}</div>
    </div>`;
  // ಸ್ನೇಹಿತರು/ಅನುಯಾಯಿಗಳು ಮಾತ್ರ ಮೆಸೇಜ್ ಮಾಡಬಹುದು — ಇಲ್ಲದಿದ್ದರೆ composer ಬೇಡ.
  if (!(await canMessageWith(otherUid))) {
    const form = $("#chatForm");
    if (form) form.outerHTML = `<p class="muted center">${t("ಸ್ನೇಹಿತರು ಅಥವಾ ಅನುಯಾಯಿಗಳಿಗೆ ಮಾತ್ರ ಮೆಸೇಜ್ ಮಾಡಬಹುದು.")}</p>`;
  }
  // ನನ್ನ ಓದದ ಎಣಿಕೆ 0 ಮಾಡಿ (ಚಾಟ್ ಇದ್ದರೆ ಮಾತ್ರ)
  try {
    const chatSnap = await getDoc(doc(db, "chats", chatId));
    if (chatSnap.exists() && (chatSnap.data().unread?.[me] || 0) > 0) {
      await updateDoc(doc(db, "chats", chatId), { [`unread.${me}`]: 0 });
    }
  } catch (e) { /* ನಿರ್ಲಕ್ಷಿಸಿ */ }
  // ಮೆಸೇಜ್‌ಗಳು (live)
  const box = $("#chatBox");
  box.innerHTML = `<p class="muted">${t("ಮೆಸೇಜ್\u200cಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ...")}</p>`;
  const q = query(collection(db, "chats", chatId, "messages"), orderBy("createdAt", "asc"));
  chatUnsub = onSnapshot(q, (snap) => {
    const msgs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (!msgs.length) { box.innerHTML = `<p class="muted">${t("ಇನ್ನೂ ಯಾವ ಮೆಸೇಜ್ ಇಲ್ಲ — ಮೊದಲ ಮೆಸೇಜ್ ಕಳುಹಿಸಿ.")}</p>`; return; }
    box.innerHTML = msgs.map((m) => {
      const mine = m.senderId === me;
      return `<div class="msg ${mine ? "mine" : "theirs"}">${chatMediaHtml(m)}${esc(m.text || "")}<div class="msg-time">${timeAgo(m.createdAt)}</div></div>`;
    }).join("");
    box.scrollIntoView({ block: "end" });
  }, () => { box.innerHTML = `<p class="muted">${t("ಮೆಸೇಜ್\u200cಗಳು ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.")}</p>`; });
  const chatForm = $("#chatForm");
  if (chatForm) chatForm.onsubmit = async (e) => {
    e.preventDefault();
    if (!(await canMessageWith(otherUid))) { toast(t("ಸ್ನೇಹಿತರು ಅಥವಾ ಅನುಯಾಯಿಗಳಿಗೆ ಮಾತ್ರ ಮೆಸೇಜ್ ಮಾಡಬಹುದು.")); return; }
    const input = $("#chatInput");
    const text = input.value.trim();
    const fileInput = $("#chatFile");
    const file = fileInput.files[0];
    if (!text && !file) return;
    input.value = "";
    const preview = $("#chatFilePreview");
    if (preview) { preview.innerHTML = ""; preview.hidden = true; }
    if (chatFileUrl) { URL.revokeObjectURL(chatFileUrl); chatFileUrl = null; }
    try {
      const chatRef = doc(db, "chats", chatId);
      const chatSnap = await getDoc(chatRef);
      if (!chatSnap.exists()) {
        await setDoc(chatRef, {
          participants: [me, otherUid].sort(),
          participantNames: { [me]: state.profile.displayName, [otherUid]: other?.displayName || t("ಯಾರೋ") },
          participantPhotos: { [me]: state.profile.photoURL || "", [otherUid]: other?.photoURL || "" },
          participantUsernames: { [me]: state.profile.username || "", [otherUid]: other?.username || "" },
          lastMessage: "",
          lastMessageAt: serverTimestamp(),
          lastMessageBy: "",
          unread: { [me]: 0, [otherUid]: 0 },
        });
      }
      let photoURL = "", videoURL = "";
      if (file) {
        const isVideo = (file.type || "").startsWith("video/");
        try {
          if (isVideo) videoURL = await uploadVideo(file, "kosha/chat");
          else {
            const blob = await processImage(file, 1200);
            photoURL = await uploadImage(blob, "kosha/chat");
          }
        } catch (err) {
          console.error(err);
          toast(t("ಫೈಲ್ upload ಆಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."));
          input.value = text;
          return;
        }
        fileInput.value = "";
      }
      await addDoc(collection(db, "chats", chatId, "messages"), {
        senderId: me,
        text: text.slice(0, 1000),
        createdAt: serverTimestamp(),
        ...(photoURL ? { photoURL } : {}),
        ...(videoURL ? { videoURL } : {}),
      });
      await updateDoc(chatRef, {
        lastMessage: videoURL ? t("🎬 ವಿಡಿಯೋ") : photoURL ? t("📷 ಫೋಟೋ") : text.slice(0, 200),
        lastMessageAt: serverTimestamp(),
        lastMessageBy: me,
        [`unread.${otherUid}`]: increment(1),
        [`participantUsernames.${me}`]: state.profile.username || "",
      });
      sendNotification(otherUid, "message", `${state.profile.displayName} ${t("ನಿಮಗೆ ಮೆಸೇಜ್ ಕಳುಹಿಸಿದ್ದಾರೆ")}`, null, chatId);
    } catch (err) {
      console.error(err);
      toast(t("ಮೆಸೇಜ್ ಕಳುಹಿಸಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."));
      input.value = text;
    }
  };
}

// ಚಾಟ್ ಮೆಸೇಜ್ ಮಾಧ್ಯಮ: ವಿಡಿಯೋ ಇದ್ದರೆ video player, ಫೋಟೋ ಇದ್ದರೆ img.
function chatMediaHtml(m) {
  if (m.videoURL) return `<video class="chat-media" src="${esc(m.videoURL)}" controls preload="metadata" playsinline></video>`;
  if (m.photoURL) return `<img class="chat-media" src="${esc(m.photoURL)}" alt="" loading="lazy">`;
  return "";
}

// ============================================================
// ಪ್ರೊಫೈಲ್
// ============================================================
async function renderProfileByUsername(username) {
  if (!isFirebaseConfigured) { renderLanding(); return; }
  view.innerHTML = loadingHtml();
  try {
    const snap = await getDoc(doc(db, "usernames", username.toLowerCase()));
    if (!snap.exists()) { view.innerHTML = errorCard(t("ಈ ಬಳಕೆದಾರರು ಸಿಗಲಿಲ್ಲ.")); return; }
    await renderProfile(snap.data().uid, username);
  } catch (e) { view.innerHTML = errorCard(t("ಪ್ರೊಫೈಲ್ ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.")); }
}

async function renderOwnProfile() {
  if (!requireAuth()) return;
  await renderProfile(state.user.uid, state.profile.username);
}

function coverHtml(u) {
  return u?.coverURL
    ? `<div class="profile-cover"><img src="${esc(u.coverURL)}" alt=""></div>`
    : `<div class="profile-cover profile-cover-none"></div>`;
}

// ಲಿಂಕ್ normalise — URL ಅಲ್ಲದಿದ್ದರೆ platform URL ಆಗಿ ಮಾಡಿ.
function linkUrl(kind, v) {
  v = (v || "").trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v)) return v;
  const h = v.replace(/^@/, "");
  if (kind === "website") return "https://" + v;
  if (kind === "instagram") return "https://instagram.com/" + h;
  if (kind === "facebook") return "https://facebook.com/" + h;
  if (kind === "youtube") return "https://youtube.com/@" + h;
  if (kind === "x") return "https://x.com/" + h;
  return v;
}

// ಪ್ರೊಫೈಲ್ ನಲ್ಲಿ ತೋರಿಸುವ ವೆಬ್‌ಸೈಟ್ + ಸೋಶಿಯಲ್ ಲಿಂಕ್‌ಗಳು (ಭರ್ತಿ ಇರುವವಷ್ಟೇ).
function socialLinksHtml(u) {
  const items = [];
  if (u.website) {
    let label = u.website;
    try { label = new URL(linkUrl("website", u.website)).hostname.replace(/^www\./, ""); } catch (e) {}
    items.push(`<a class="social-chip" href="${esc(linkUrl("website", u.website))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg><span>${esc(label)}</span></a>`);
  }
  if (u.instagram) items.push(`<a class="social-chip" href="${esc(linkUrl("instagram", u.instagram))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg><span>Instagram</span></a>`);
  if (u.facebook) items.push(`<a class="social-chip" href="${esc(linkUrl("facebook", u.facebook))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg><span>Facebook</span></a>`);
  if (u.youtube) items.push(`<a class="social-chip" href="${esc(linkUrl("youtube", u.youtube))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z"/><polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02"/></svg><span>YouTube</span></a>`);
  if (u.x) items.push(`<a class="social-chip" href="${esc(linkUrl("x", u.x))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.41l-5.8-7.58-6.64 7.58H.47l8.6-9.83L0 1.15h7.59l5.24 6.93 5.24-6.93zm-1.29 19.5h2.04L6.49 3.24H4.3l13.31 17.41z"/></svg><span>X</span></a>`);
  if (!items.length) return "";
  return `<div class="social-row">${items.join("")}</div>`;
}

async function renderProfile(uid, usernameHint = "") {
  view.innerHTML = loadingHtml();
  let userDoc = null;
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) userDoc = { uid, ...snap.data() };
  } catch (e) {
    // ಗೌಪ್ಯತೆ ನಿಯಮದಿಂದ ಓದಲು ಆಗದಿದ್ದರೆ ಸೀಮಿತ ನೋಟ ತೋರಿಸಿ
    view.innerHTML = `
      <div class="card center">
        <div class="profile-head">
          <span class="avatar-initial" style="width:92px;height:92px;font-size:38px">${esc((usernameHint || t("ಕ"))[0])}</span>
          <h2>@${esc(usernameHint)}${badgeHtml(usernameHint, 20)}</h2>
        </div>
        <p class="privacy-notice">${t("ಈ ಪ್ರೊಫೈಲ್ ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ ಗೋಚರ. ಸ್ನೇಹಿತರಾದ ನಂತರ ವಿವರಗಳು ಕಾಣಿಸುತ್ತವೆ.")}</p>
        <a class="btn" href="#/friends">${t("ಸ್ನೇಹಿತರನ್ನು ಹುಡುಕಿ")}</a>
      </div>`;
    return;
  }
  if (!userDoc) { view.innerHTML = errorCard(t("ಈ ಪ್ರೊಫೈಲ್ ಸಿಗಲಿಲ್ಲ.")); return; }

  const isOwner = state.user?.uid === uid;
  const viewerUid = state.user?.uid || null;
  const visible = await canViewProfile(userDoc, viewerUid);

  // ಲಾಕ್ ಮಾಡಿದ ಪ್ರೊಫೈಲ್ — ಮಾಲೀಕರು/ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ; ಉಳಿದವರಿಗೆ ಹೆಸರು,
  // ಫೋಟೋ, bio, ಬರಹಗಳು, ಎಣಿಕೆಗಳು ಏನೂ ಕಾಣಿಸಬಾರದು.
  if (userDoc.privacy?.profileLocked === true && !isOwner && !state.friends.has(uid)) {
    view.innerHTML = `
      <div class="card center">
        <div class="lock-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>
        <h2>${t("ಈ ಪ್ರೊಫೈಲ್ ಲಾಕ್ ಆಗಿದೆ.")}</h2>
        <p class="muted">${t("ಈ ಪ್ರೊಫೈಲ್ ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ ಕಾಣಿಸುತ್ತದೆ.")}</p>
        ${state.user ? `<button class="btn" id="lockedReqBtn">${t("ಸ್ನೇಹಿತರ ವಿನಂತಿ ಕಳುಹಿಸಿ")}</button>` : `<a class="btn" href="#/login">${t("ಲಾಗಿನ್ ಮಾಡಿ")}</a>`}
      </div>`;
    const lb = $("#lockedReqBtn");
    if (lb) lb.onclick = () => sendFriendRequest(uid, userDoc);
    return;
  }

  if (!visible) {
    view.innerHTML = `
      <div class="card center profile-card has-cover">
        ${coverHtml(userDoc)}
        <div class="profile-head">
          ${avatarHtml(userDoc, 92)}
          <h2>${esc(userDoc.displayName)}${badgeHtml(userDoc.username, 22)}</h2>
          <div class="uname muted">@${esc(userDoc.username)}</div>
        </div>
        <p class="privacy-notice">${t("ಈ ಪ್ರೊಫೈಲ್ ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ ಗೋಚರ. ಸ್ನೇಹಿತರಾದ ನಂತರ ವಿವರಗಳು ಕಾಣಿಸುತ್ತವೆ.")}</p>
        ${state.user && !isOwner ? `<button class="btn" id="reqBtn">${t("ಸ್ನೇಹಿತರ ವಿನಂತಿ ಕಳುಹಿಸಿ")}</button>` : ""}
        ${!state.user ? `<a class="btn" href="#/login">${t("ಲಾಗಿನ್ ಮಾಡಿ")}</a>` : ""}
      </div>`;
    const rb = $("#reqBtn");
    if (rb) rb.onclick = () => sendFriendRequest(uid, userDoc);
    return;
  }

  // ಬರಹಗಳ ಎಣಿಕೆ + ಪಟ್ಟಿ
  let posts = [];
  try {
    const qs = await getDocs(query(collection(db, "posts"), where("authorId", "==", uid), limit(50)));
    posts = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
    posts.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (e) { /* ನಿರ್ಲಕ್ಷಿಸಿ */ }

  // ಸ್ನೇಹಿತರ ಪಟ್ಟಿ + ಎಣಿಕೆ (ಸಾಧ್ಯವಾದರೆ)
  let friendsCount = null;
  let friendsList = [];
  try {
    const fs = await getDocs(collection(db, "friends", uid, "list"));
    friendsCount = fs.size;
    friendsList = fs.docs.map((d) => ({ uid: d.id, ...d.data() }));
  } catch (e) { friendsCount = isOwner ? state.friends.size : null; }

  // ಅನುಯಾಯಿಗಳು + ಅನುಸರಿಸುತ್ತಿರುವವರ ಎಣಿಕೆ
  let followersCount = null, followingCount = null;
  try {
    const [f1, f2] = await Promise.all([
      getDocs(query(collection(db, "follows"), where("followingId", "==", uid))),
      getDocs(query(collection(db, "follows"), where("followerId", "==", uid))),
    ]);
    followersCount = f1.size;
    followingCount = f2.size;
  } catch (e) { /* ನಿರ್ಲಕ್ಷಿಸಿ */ }

  // ಸ್ನೇಹಿತರು/ಅನುಯಾಯಿಗಳ ಎಣಿಕೆ ಯಾರಿಗೆ ಕಾಣಬೇಕು (ಪ್ರೊಫೈಲ್ ಮಾಲೀಕರ ಸೆಟ್ಟಿಂಗ್).
  const friendsVis = userDoc.privacy?.friendsVisibility || "everyone";
  const canSeeFriendsStats = isOwner
    || friendsVis === "everyone"
    || (friendsVis === "friends" && state.friends.has(uid));

  view.innerHTML = `
    <div class="card profile-card has-cover">
      ${coverHtml(userDoc)}
      <div class="profile-head">
        ${avatarHtml(userDoc, 92)}
        <h2>${esc(userDoc.displayName)}${badgeHtml(userDoc.username, 22)}</h2>
        ${userDoc.penName ? `<div class="pen-name">${t("ಕಾವ್ಯನಾಮ:")} ${esc(userDoc.penName)}</div>` : ""}
        <div class="uname muted">@${esc(userDoc.username)}</div>
        ${userDoc.bio ? `<p>${esc(userDoc.bio)}</p>` : ""}
        ${socialLinksHtml(userDoc)}
      </div>
      <div class="profile-stats">
        ${canSeeFriendsStats && friendsCount !== null ? `<div class="stat"><b>${friendsCount}</b><span>${t("ಸ್ನೇಹಿತರು")}</span></div>` : ""}
        ${canSeeFriendsStats && followersCount !== null ? `<div class="stat"><b>${followersCount}</b><span>${t("ಅನುಯಾಯಿಗಳು")}</span></div>` : ""}
        ${canSeeFriendsStats && followingCount !== null ? `<div class="stat"><b>${followingCount}</b><span>${t("ಅನುಸರಣೆ")}</span></div>` : ""}
      </div>
      <div class="center" id="profileActions"></div>
    </div>
    ${canSeeFriendsStats ? `
    <div class="card" id="friends-list">
      <h3 class="section-title">${t("ಸ್ನೇಹಿತರು")}${friendsCount !== null ? ` (${friendsCount})` : ""}</h3>
      <div id="profileFriendsList">
        ${friendsList.length ? friendsList.map((f) => `
          <div class="friend-row" data-friend="${esc(f.uid)}">
            ${avatarHtml({ displayName: f.friendName, photoURL: "" }, 42)}
            <div class="who"><b>${esc(f.friendName)}</b>${badgeHtml(f.friendUsername, 15)}<br><span class="muted small">@${esc(f.friendUsername || "")}</span></div>
            ${isOwner ? `<button class="btn btn-ghost btn-sm" data-remove-friend="${esc(f.uid)}">${t("ತೆಗೆಯಿರಿ")}</button>` : ""}
          </div>`).join("") : (isOwner ? `<p class="muted">${t("ಇನ್ನೂ ಯಾವ ಸ್ನೇಹಿತರೂ ಇಲ್ಲ.")}</p>` : "")}
      </div>
    </div>` : ""}
    <h3 class="section-title">${esc(userDoc.displayName)} ${t("ಅವರ ಬರಹಗಳು")}</h3>
    <div id="profilePosts">
      ${posts.length ? posts.filter((p) => !state.hiddenPosts.has(p.id)).map(postCardHtml).join("") : `<div class="card empty">${t("ಇನ್ನೂ ಯಾವ ಬರಹವೂ ಇಲ್ಲ.")}</div>`}
    </div>`;

  const actions = $("#profileActions");
  if (isOwner) {
    actions.innerHTML = `
      <a class="btn btn-outline btn-sm" href="#/settings">${t("ಪ್ರೊಫೈಲ್ ಸಂಪಾದಿಸಿ")}</a>
      <a class="btn btn-ghost btn-sm" href="#friends-list" id="myFriendsBtn">${t("ನನ್ನ ಸ್ನೇಹಿತರು")}</a>`;
    actions.appendChild(shareProfileBtn(userDoc));
  } else if (state.user) {
    await renderFriendAction(actions, uid, userDoc);
    if (await canMessageWith(uid)) {
      const msgBtn = document.createElement("button");
      msgBtn.className = "btn btn-sm";
      msgBtn.type = "button";
      msgBtn.textContent = t("ಮೆಸೇಜ್");
      msgBtn.onclick = () => { location.hash = `#/chat/${chatIdFor(state.user.uid, uid)}`; };
      actions.appendChild(msgBtn);
    }
    await renderFollowAction(actions, uid);
    actions.appendChild(shareProfileBtn(userDoc));
  }
  $("#profilePosts").addEventListener("click", onFeedClick);
  // ಸ್ನೇಹಿತರ ಪಟ್ಟಿ: ಸಾಲು ಒತ್ತಿದರೆ ಅವರ ಪ್ರೊಫೈಲ್; ತೆಗೆಯಿರಿ ಒತ್ತಿದರೆ ಇಬ್ಬರ ಕಡೆಯಿಂದಲೂ ತೆಗೆ.
  const fl = $("#profileFriendsList");
  if (fl) {
    fl.querySelectorAll("[data-friend]").forEach((row) => {
      row.onclick = () => {
        const f = friendsList.find((x) => x.uid === row.dataset.friend);
        if (f?.friendUsername) location.hash = `#/u/${f.friendUsername}`;
      };
    });
    fl.querySelectorAll("[data-remove-friend]").forEach((b) => {
      b.onclick = async (e) => { e.stopPropagation(); await removeFriend(b.dataset.removeFriend); };
    });
  }
  // "ನನ್ನ ಸ್ನೇಹಿತರು" — hash ಬದಲಿಸದೆ (router ಗೆ ತಗುಲದೆ) ಕೆಳಗಿನ ಪಟ್ಟಿಗೆ scroll ಮಾಡಿ.
  const myFriendsBtn = $("#myFriendsBtn");
  if (myFriendsBtn) myFriendsBtn.onclick = (e) => {
    e.preventDefault();
    document.getElementById("friends-list")?.scrollIntoView({ behavior: "smooth" });
  };
}

// Follow / Unfollow — ಸ್ನೇಹಿತರಾಗದೆ ಒಬ್ಬರ ಬರಹಗಳನ್ನು ಅನುಸರಿಸುವುದು.
async function renderFollowAction(container, uid) {
  if (!state.user || state.user.uid === uid) return;
  const followId = `${state.user.uid}_${uid}`;
  let isFollowing = state.following.has(uid);
  if (!isFollowing) {
    const snap = await getDoc(doc(db, "follows", followId)).catch(() => null);
    isFollowing = !!snap?.exists();
    if (isFollowing) state.following.add(uid);
  }
  const btn = document.createElement("button");
  btn.className = isFollowing ? "btn btn-ghost btn-sm" : "btn btn-outline btn-sm";
  btn.type = "button";
  btn.textContent = isFollowing ? t("✓ ಅನುಸರಿಸುತ್ತಿರುವೆ") : t("ಅನುಸರಿಸಿ");
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      if (state.following.has(uid)) {
        await deleteDoc(doc(db, "follows", followId));
        state.following.delete(uid);
        toast(t("ಅನುಸರಿಸುವುದನ್ನು ನಿಲ್ಲಿಸಲಾಗಿದೆ"));
      } else {
        await setDoc(doc(db, "follows", followId), {
          followerId: state.user.uid,
          followingId: uid,
          createdAt: serverTimestamp(),
        });
        state.following.add(uid);
        sendNotification(uid, "follow", `${state.profile.displayName} ${t("ನಿಮ್ಮನ್ನು ಅನುಸರಿಸುತ್ತಿದ್ದಾರೆ")}`);
        toast(t("ಅನುಸರಿಸುತ್ತಿದ್ದೀರಿ"));
      }
      route();
    } catch (e) { console.error(e); toast(t("ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.")); btn.disabled = false; }
  };
  container.appendChild(btn);
}

async function renderFriendAction(container, uid, userDoc) {
  if (isFriend(uid)) {
    container.innerHTML = `
      <span class="btn btn-ghost btn-sm" style="cursor:default">${t("✓ ಸ್ನೇಹಿತರು")}</span>
      <button class="btn btn-outline btn-sm" id="removeFriendBtn">${t("ಸ್ನೇಹಿತರನ್ನು ತೆಗೆಯಿರಿ")}</button>`;
    $("#removeFriendBtn").onclick = async () => {
      if (!confirm(t("ಈ ಸ್ನೇಹಿತರನ್ನು ತೆಗೆಯಬೇಕೇ?"))) return;
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, "friends", state.user.uid, "list", uid));
        batch.delete(doc(db, "friends", uid, "list", state.user.uid));
        await batch.commit();
        state.friends.delete(uid);
        toast(t("ಸ್ನೇಹಿತರನ್ನು ತೆಗೆಯಲಾಗಿದೆ"));
        route();
      } catch (e) { toast(t("ತೆಗೆಯಲಾಗಲಿಲ್ಲ.")); }
    };
    return;
  }
  // ಒಳಬರುವ ವಿನಂತಿ ಇದೆಯೇ?
  const incoming = await getDoc(doc(db, "friendRequests", state.user.uid, "requests", uid)).catch(() => null);
  if (incoming?.exists() && incoming.data().status === "pending") {
    container.innerHTML = `<button class="btn btn-sm" id="acceptBtn">${t("ಸ್ನೇಹಿತರ ವಿನಂತಿ ಸ್ವೀಕರಿಸಿ")}</button>`;
    $("#acceptBtn").onclick = () => acceptFriendRequest(uid, userDoc);
    return;
  }
  const outgoing = await getDoc(doc(db, "friendRequests", uid, "requests", state.user.uid)).catch(() => null);
  if (outgoing?.exists() && outgoing.data().status === "pending") {
    container.innerHTML = `
      <span class="btn btn-ghost btn-sm" style="cursor:default">${t("ವಿನಂತಿ ಕಳುಹಿಸಲಾಗಿದೆ")}</span>
      <button class="btn btn-outline btn-sm" id="cancelReqBtn">${t("ವಿನಂತಿ ರದ್ದು ಮಾಡಿ")}</button>`;
    $("#cancelReqBtn").onclick = async () => {
      await deleteDoc(doc(db, "friendRequests", uid, "requests", state.user.uid)).catch(() => {});
      toast(t("ವಿನಂತಿ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ"));
      route();
    };
    return;
  }
  container.innerHTML = `<button class="btn btn-sm" id="sendReqBtn">${t("ಸ್ನೇಹಿತರ ವಿನಂತಿ ಕಳುಹಿಸಿ")}</button>`;
  $("#sendReqBtn").onclick = () => sendFriendRequest(uid, userDoc);
}

async function sendFriendRequest(toUid, toUser) {
  if (!requireAuth()) return;
  try {
    await setDoc(doc(db, "friendRequests", toUid, "requests", state.user.uid), {
      fromName: state.profile.displayName,
      fromUsername: state.profile.username,
      status: "pending",
      createdAt: serverTimestamp(),
    });
    sendNotification(toUid, "friend_request", `${state.profile.displayName} (@${state.profile.username}${t(") ನಿಮಗೆ ಸ್ನೇಹಿತರ ವಿನಂತಿ ಕಳುಹಿಸಿದ್ದಾರೆ")}`);
    toast(t("ಸ್ನೇಹಿತರ ವಿನಂತಿ ಕಳುಹಿಸಲಾಗಿದೆ"));
    route();
  } catch (e) { console.error(e); toast(t("ವಿನಂತಿ ಕಳುಹಿಸಲಾಗಲಿಲ್ಲ.")); }
}

async function acceptFriendRequest(fromUid, fromUser) {
  if (!requireAuth()) return;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "friends", state.user.uid, "list", fromUid), {
      friendName: fromUser.fromName || fromUser.displayName || "",
      friendUsername: fromUser.fromUsername || fromUser.username || "",
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, "friends", fromUid, "list", state.user.uid), {
      friendName: state.profile.displayName,
      friendUsername: state.profile.username,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, "friendRequests", state.user.uid, "requests", fromUid), { status: "accepted" });
    await batch.commit();
    state.friends.add(fromUid);
    sendNotification(fromUid, "friend_accept", `${state.profile.displayName} ${t("ನಿಮ್ಮ ಸ್ನೇಹಿತರ ವಿನಂತಿಯನ್ನು ಸ್ವೀಕರಿಸಿದರು")}`);
    toast(t("ಸ್ನೇಹಿತರಾದಿರಿ!"));
    route();
  } catch (e) { console.error(e); toast(t("ಸ್ವೀಕರಿಸಲಾಗಲಿಲ್ಲ.")); }
}

// ಸ್ನೇಹಿತರನ್ನು ತೆಗೆಯಿರಿ — ಇಬ್ಬರ ಪಟ್ಟಿಯಿಂದಲೂ (ಪ್ರೊಫೈಲ್ ಪಟ್ಟಿ + ಸ್ನೇಹಿತರ ಪುಟ).
async function removeFriend(uid) {
  if (!confirm(t("ಈ ಸ್ನೇಹಿತರನ್ನು ತೆಗೆಯಬೇಕೇ?"))) return;
  const batch = writeBatch(db);
  batch.delete(doc(db, "friends", state.user.uid, "list", uid));
  batch.delete(doc(db, "friends", uid, "list", state.user.uid));
  await batch.commit();
  state.friends.delete(uid);
  toast(t("ಸ್ನೇಹಿತರನ್ನು ತೆಗೆಯಲಾಗಿದೆ"));
  route();
}

// ============================================================
// ಸೆಟ್ಟಿಂಗ್‌ಗಳು (ಪ್ರೊಫೈಲ್ ಒಳಗೆ)
// ============================================================
async function renderSettings() {
  if (!requireAuth()) return;
  const p = state.profile;
  const isEmailUser = state.user.providerData.some((x) => x.providerId === "password");
  view.innerHTML = `
    <div class="card">
      <h2>${t("ಪ್ರೊಫೈಲ್ ಸೆಟ್ಟಿಂಗ್\u200cಗಳು")}</h2>
      <form id="settingsForm">
        <div class="field"><label>${t("ಪ್ರೊಫೈಲ್ ಫೋಟೋ")}</label>
          <div class="row">${avatarHtml(p, 56)}<input id="avatarFile" type="file" accept="image/*"></div>
          <p class="hint">${t("ಹೊಸ ಫೋಟೋ ಆಯ್ಕೆ ಮಾಡಿದರೆ ಹಳೆಯದರ ಬದಲಿಗೆ ಅದು ಕಾಣಿಸುತ್ತದೆ.")}</p>
          <p class="error" id="avatarError" hidden></p></div>
        <div class="field"><label>${t("ಕವರ್ ಫೋಟೋ")}</label>
          <div class="cover-preview" id="coverPreview">${p.coverURL ? `<img src="${esc(p.coverURL)}" alt="">` : `<span class="cover-placeholder">${t("ಕವರ್ ಫೋಟೋ ಇಲ್ಲ — ಅಗಲವಾದ ಫೋಟೋ ಆಯ್ಕೆ ಮಾಡಿ")}</span>`}</div>
          <input id="coverFile" type="file" accept="image/*" style="margin-top:8px">
          <p class="hint">${t("ಪ್ರೊಫೈಲ್ ಹಿಂದೆ FB ತರಹ ಕಾಣಿಸುತ್ತದೆ. ಅಗಲವಾದ ಫೋಟೋ ಚೆನ್ನಾಗಿ ಕಾಣಿಸುತ್ತದೆ (ಕನಿಷ್ಠ 1200px ಅಗಲ).")}</p>
          <p class="error" id="coverError" hidden></p></div>
        <div class="field"><label for="setDisplayName">${t("ಹೆಸರು")}</label>
          <input id="setDisplayName" required maxlength="60" value="${esc(p.displayName)}"></div>
        <div class="field"><label for="setUsername">${t("ಬಳಕೆದಾರ ಹೆಸರು")}</label>
          <input id="setUsername" required maxlength="30" value="${esc(p.username)}">
          <p class="hint">${t("ಸಣ್ಣ ಅಕ್ಷರಗಳು, ಸಂಖ್ಯೆಗಳು ಮತ್ತು _ ಮಾತ್ರ. ಬದಲಾಯಿಸಿದರೆ ಹಳೆಯ ಲಿಂಕ್ ಕೆಲಸ ಮಾಡುವುದಿಲ್ಲ.")}</p>
          <p class="error" id="setUsernameError" hidden></p></div>
        <div class="field"><label for="setPenName">${t("ಕಾವ್ಯನಾಮ")}</label>
          <input id="setPenName" maxlength="60" value="${esc(p.penName || "")}"></div>
        <div class="field"><label for="setBio">${t("ಪರಿಚಯ")}</label>
          <textarea id="setBio" maxlength="300" style="min-height:80px">${esc(p.bio || "")}</textarea></div>
        <div class="field"><label for="setWebsite">${t("ವೆಬ್\u200cಸೈಟ್ ಲಿಂಕ್ (ಐಚ್ಛಿಕ)")}</label>
          <input id="setWebsite" maxlength="200" placeholder="${t("https://ನಿಮ್ಮ-ವೆಬ್\u200cಸೈಟ್.com")}" value="${esc(p.website || "")}"></div>
        <div class="field"><label>${t("ಸೋಶಿಯಲ್ ಲಿಂಕ್\u200cಗಳು (ಐಚ್ಛಿಕ)")}</label>
          <div class="social-inputs">
            <input id="setInstagram" maxlength="200" placeholder="${t("Instagram — @ಹೆಸರು ಅಥವಾ ಲಿಂಕ್")}" value="${esc(p.instagram || "")}">
            <input id="setFacebook" maxlength="200" placeholder="${t("Facebook — ಹೆಸರು ಅಥವಾ ಲಿಂಕ್")}" value="${esc(p.facebook || "")}">
            <input id="setYoutube" maxlength="200" placeholder="${t("YouTube — @ಹೆಸರು ಅಥವಾ ಲಿಂಕ್")}" value="${esc(p.youtube || "")}">
            <input id="setX" maxlength="200" placeholder="${t("X — @ಹೆಸರು ಅಥವಾ ಲಿಂಕ್")}" value="${esc(p.x || "")}">
          </div></div>
        <div class="field"><label>${t("Kosha ಭಾಷೆ / Language")}</label>
          <div class="row">
            <button type="button" class="btn ${state.lang === "kn" ? "" : "btn-outline"} btn-sm" id="langKnBtn">ಕನ್ನಡ</button>
            <button type="button" class="btn ${state.lang === "en" ? "" : "btn-outline"} btn-sm" id="langEnBtn">English</button>
          </div>
          <p class="hint">${t("ಆಯ್ಕೆ ಮಾಡಿದ ಭಾಷೆಯಲ್ಲಿ ಕೋಶ ಕಾಣಿಸುತ್ತದೆ.")}</p></div>
        <div class="field"><label for="setVisibility">${t("ಪ್ರೊಫೈಲ್ ಗೋಚರತೆ")}</label>
          <select id="setVisibility">
            <option value="public" ${p.privacy?.profileVisibility !== "friends" ? "selected" : ""}>${t("ಸಾರ್ವಜನಿಕ — ಎಲ್ಲರೂ ನೋಡಬಹುದು")}</option>
            <option value="friends" ${p.privacy?.profileVisibility === "friends" ? "selected" : ""}>${t("ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ")}</option>
          </select></div>
        <div class="field"><label class="radio-row"><input type="checkbox" id="setProfileLock" ${p.privacy?.profileLocked ? "checked" : ""}> ${t("ಪ್ರೊಫೈಲ್ ಲಾಕ್")}</label>
          <p class="hint">${t("ಲಾಕ್ ಮಾಡಿದ ಪ್ರೊಫೈಲ್ ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ ಕಾಣಿಸುತ್ತದೆ — ಅನುಯಾಯಿಗಳಿಗೂ ಕಾಣಿಸುವುದಿಲ್ಲ.")}</p></div>
        <div class="field"><label for="setFriendsVisibility">${t("ಸ್ನೇಹಿತರು ಮತ್ತು ಅನುಯಾಯಿಗಳನ್ನು ಯಾರು ನೋಡಬಹುದು")}</label>
          <select id="setFriendsVisibility">
            <option value="everyone" ${(p.privacy?.friendsVisibility || "everyone") === "everyone" ? "selected" : ""}>${t("ಎಲ್ಲರೂ")}</option>
            <option value="friends" ${p.privacy?.friendsVisibility === "friends" ? "selected" : ""}>${t("ಸ್ನೇಹಿತರು ಮಾತ್ರ")}</option>
            <option value="onlyme" ${p.privacy?.friendsVisibility === "onlyme" ? "selected" : ""}>${t("ನಾನು ಮಾತ್ರ")}</option>
          </select></div>
        <div class="field"><label for="setComments">${t("ಕಾಮೆಂಟ್\u200cಗಳು")}</label>
          <select id="setComments">
            <option value="everyone" ${p.privacy?.allowComments !== "friends" ? "selected" : ""}>${t("ಎಲ್ಲರೂ ಕಾಮೆಂಟ್ ಮಾಡಬಹುದು")}</option>
            <option value="friends" ${p.privacy?.allowComments === "friends" ? "selected" : ""}>${t("ಸ್ನೇಹಿತರು ಮಾತ್ರ ಕಾಮೆಂಟ್ ಮಾಡಬಹುದು")}</option>
          </select></div>
        <button class="btn btn-block" type="submit" id="saveSettingsBtn">${t("ಉಳಿಸಿ")}</button>
      </form>
    </div>
    ${isEmailUser ? `
    <div class="card">
      <h3>${t("ಪಾಸ್\u200cವರ್ಡ್ ಬದಲಾಯಿಸಿ")}</h3>
      <form id="passwordForm">
        <div class="field"><label for="newPassword">${t("ಹೊಸ ಪಾಸ್\u200cವರ್ಡ್")}</label>
          <input id="newPassword" type="password" required minlength="6" autocomplete="new-password" placeholder="${t("ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳು")}"></div>
        <button class="btn btn-outline btn-block" type="submit" id="pwBtn">${t("ಪಾಸ್\u200cವರ್ಡ್ ಬದಲಾಯಿಸಿ")}</button>
        <p class="hint">${t("ಇತ್ತೀಚೆಗೆ ಲಾಗಿನ್ ಮಾಡಿಲ್ಲದಿದ್ದರೆ, ಮೊದಲು ಮತ್ತೆ ಲಾಗಿನ್ ಮಾಡಬೇಕಾಗಬಹುದು.")}</p>
      </form>
    </div>` : `
    <div class="card">
      <h3>${t("ಪಾಸ್\u200cವರ್ಡ್")}</h3>
      <p class="muted">${t("ನೀವು Google ಮೂಲಕ ಲಾಗಿನ್ ಮಾಡುತ್ತೀರಿ — ಪಾಸ್\u200cವರ್ಡ್ ಬದಲಾವಣೆ Google ಖಾತೆಯಲ್ಲಿ ಮಾಡಬೇಕು.")}</p>
    </div>`}
    <div class="card">
      <h3>2-step authentication</h3>
      <div id="mfaBox">${loadingHtml(t("ಲೋಡ್ ಆಗುತ್ತಿದೆ..."))}</div>
    </div>
    <div class="card danger-zone">
      <h3>${t("ಖಾತೆ ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಿ")}</h3>
      <p class="muted">${t("ಈ ಕ್ರಮೆಯನ್ನು ಹಿಂತಿರುಗಿಸಲು ಆಗುವುದಿಲ್ಲ. ನಿಮ್ಮ ಪ್ರೊಫೈಲ್, ಎಲ್ಲಾ ಬರಹಗಳು, ಕಾಮೆಂಟ್\u200cಗಳು, like ಗಳು, ಕಥೆಗಳು, ಸ್ನೇಹಿತರ ಪಟ್ಟಿ, ಅಧಿಸೂಚನೆಗಳು ಮತ್ತು ಚಾಟ್\u200cಗಳು/ಮೆಸೇಜ್\u200cಗಳು ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಲ್ಪಡುತ್ತವೆ — ಎದುರಿನವರಿಗೂ ನಿಮ್ಮ ಚಾಟ್ ಕಾಣುವುದಿಲ್ಲ.")}</p>
      <button class="btn btn-block" id="deleteAccountBtn" type="button">${t("ಖಾತೆ ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಿ")}</button>
      <div id="deleteFlow" hidden>
        <p class="muted" style="margin-top:12px">${t("ಖಚಿತಪಡಿಸಲು, ಕೆಳಗೆ")} <b>ಅಳಿಸಿ</b> ${t("ಎಂದು ಟೈಪ್ ಮಾಡಿ:")}</p>
        <div class="field"><input id="deleteConfirmText" placeholder="ಅಳಿಸಿ" autocomplete="off"></div>
        ${isEmailUser ? `<div class="field"><label for="deletePassword">${t("ಪಾಸ್\u200cವರ್ಡ್ (ಖಚಿತಪಡಿಸಲು)")}</label>
          <input id="deletePassword" type="password" autocomplete="current-password" placeholder="${t("ನಿಮ್ಮ ಪಾಸ್\u200cವರ್ಡ್")}"></div>` : ``}
        <p class="error" id="deleteError" hidden></p>
        <p class="muted small" id="deleteProgress" hidden></p>
        <button class="btn btn-block" id="deleteConfirmBtn" type="button">${t("ಖಚಿತ — ಖಾತೆ ಅಳಿಸಿ")}</button>
      </div>
    </div>
    <div class="card center">
      <button class="btn btn-ghost" id="logoutBtn2">${t("ಲಾಗ್ಔಟ್")}</button>
    </div>
    <div class="card">
      <h3>${t("ನಮ್ಮ ಬಗ್ಗೆ")}</h3>
      <div class="about-rows">
        <div class="about-row"><span>${t("ಇಮೇಲ್")}</span><a href="mailto:${KOSHA_CONTACT_EMAIL}">${KOSHA_CONTACT_EMAIL}</a></div>
        <div class="about-row"><a href="#/privacy">${t("ಗೌಪ್ಯತಾ ನೀತಿ")}</a></div>
        <div class="about-row"><a href="#/fair-use">${t("ನ್ಯಾಯಯುತ ಬಳಕೆ")}</a></div>
        <div class="about-row"><a href="#/terms">${t("ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳು")}</a></div>
        <div class="about-row"><button class="btn btn-outline btn-sm" type="button" id="shareKoshaBtn">${t("ಕೋಶವನ್ನು ಹಂಚಿಕೊಳ್ಳಿ")}</button></div>
      </div>
    </div>`;
  $("#setUsername").addEventListener("input", (e) => {
    e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "");
  });
  // ಫೋಟೋ ಆಯ್ಕೆ ಮಾಡಿದ ಕೂಡಲೇ ಅದನ್ನು avatar ಜಾಗದಲ್ಲಿ ತೋರಿಸಿ (live preview).
  let avatarPreviewUrl = null;
  $("#avatarFile").addEventListener("change", (e) => {
    const f = e.target.files[0];
    const slot = $("#avatarFile").closest(".row");
    if (!slot) return;
    if (avatarPreviewUrl) { URL.revokeObjectURL(avatarPreviewUrl); avatarPreviewUrl = null; }
    if (!f) return;
    avatarPreviewUrl = URL.createObjectURL(f);
    const old = slot.querySelector(".avatar, .avatar-initial");
    if (old) {
      const img = document.createElement("img");
      img.className = "avatar";
      img.style.cssText = "width:56px;height:56px";
      img.src = avatarPreviewUrl;
      img.alt = "";
      old.replaceWith(img);
    }
  });
  // ಕವರ್ ಫೋಟೋ ಆಯ್ಕೆ ಮಾಡಿದ ಕೂಡಲೇ preview ತೋರಿಸಿ.
  let coverPreviewUrl = null;
  $("#coverFile").addEventListener("change", (e) => {
    const f = e.target.files[0];
    const box = $("#coverPreview");
    if (!box) return;
    if (coverPreviewUrl) { URL.revokeObjectURL(coverPreviewUrl); coverPreviewUrl = null; }
    if (!f) return;
    coverPreviewUrl = URL.createObjectURL(f);
    box.innerHTML = `<img src="${coverPreviewUrl}" alt="">`;
  });
  // ಭಾಷೆ ಬದಲಾಯಿಸಿ (Kosha ಭಾಷೆ).
  $("#langKnBtn").onclick = () => setLang("kn");
  $("#langEnBtn").onclick = () => setLang("en");
  // ಕೋಶವನ್ನು ಹಂಚಿಕೊಳ್ಳಿ (About us).
  $("#shareKoshaBtn").onclick = async () => {
    const url = "https://avigyani.com/kosha/";
    if (navigator.share) {
      try { await navigator.share({ title: "ಕೋಶ", text: t("ಕನ್ನಡ ಸಾಹಿತ್ಯಕ್ಕಾಗಿ ಸಾಮಾಜಿಕ ಜಾಲತಾಣ"), url }); return; } catch (e) { return; }
    }
    if (await copyLinkToClipboard(url)) toast(t("ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ"));
  };
  $("#logoutBtn2").onclick = async () => { await signOut(auth); toast(t("ಲಾಗ್ಔಟ್ ಆಗಿದೆ")); location.hash = "#/"; };
  $("#settingsForm").onsubmit = async (e) => {
    e.preventDefault();
    const newUsername = $("#setUsername").value.trim().toLowerCase();
    const errEl = $("#setUsernameError");
    const avatarErr = $("#avatarError");
    avatarErr.hidden = true;
    if (newUsername.length < 3) { errEl.textContent = t("ಬಳಕೆದಾರ ಹೆಸರು ಕನಿಷ್ಠ 3 ಅಕ್ಷರಗಳಿರಬೇಕು."); errEl.hidden = false; return; }
    const btn = $("#saveSettingsBtn");
    btn.disabled = true;
    try {
      const oldUsername = p.username;
      let photoURL = p.photoURL || "";
      const file = $("#avatarFile").files[0];
      if (file) {
        try {
          const blob = await processImage(file, 600);
          photoURL = await uploadImage(blob, "kosha/avatars");
        } catch (err) {
          // ಪ್ರೊಫೈಲ್ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ವಿಫಲವಾದರೆ ಉಳಿಸುವುದನ್ನು ನಿಲ್ಲಿಸಿ —
          // ಹಳೆಯ ಫೋಟೋದೊಂದಿಗೆ "ಉಳಿಸಲಾಗಿದೆ" ಎಂದು ತೋರಿಸುವುದು ತಪ್ಪು (silent failure).
          console.error(err);
          const msg = err && err.message === "unsupported-format"
            ? t("ಈ ಫೋಟೋ format ಬೆಂಬಲಿಸುವುದಿಲ್ಲ — JPG ಅಥವಾ PNG ಫೋಟೋ ಆಯ್ಕೆ ಮಾಡಿ")
            : err && err.message === "image-read-failed"
              ? t("ಫೋಟೋ ಓದಲಾಗಲಿಲ್ಲ — ಬೇರೆ ಫೋಟೋ ಪ್ರಯತ್ನಿಸಿ")
              : err && err.message === "cloudinary-not-configured"
                ? t("ಫೋಟೋ setup ಬಾಕಿ ಇದೆ — Cloudinary ಸಂರಚನೆ ಬೇಕು")
                : t("ಫೋಟೋ ಅಪ್\u200cಲೋಡ್ ಆಗಲಿಲ್ಲ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ");
          avatarErr.textContent = msg;
          avatarErr.hidden = false;
          toast(msg);
          btn.disabled = false;
          return;
        }
      }
      let coverURL = p.coverURL || "";
      const coverFile = $("#coverFile").files[0];
      if (coverFile) {
        try {
          const blob = await processImage(coverFile, 1600);
          coverURL = await uploadImage(blob, "kosha/covers");
        } catch (err) {
          // ಕವರ್ ಅಪ್‌ಲೋಡ್ ವಿಫಲವಾದರೆ ಉಳಿಸುವುದನ್ನು ನಿಲ್ಲಿಸಿ (avatar ತರಹವೇ).
          console.error(err);
          const coverErr = $("#coverError");
          const msg = err && err.message === "unsupported-format"
            ? t("ಈ ಫೋಟೋ format ಬೆಂಬಲಿಸುವುದಿಲ್ಲ — JPG ಅಥವಾ PNG ಫೋಟೋ ಆಯ್ಕೆ ಮಾಡಿ")
            : err && err.message === "image-read-failed"
              ? t("ಫೋಟೋ ಓದಲಾಗಲಿಲ್ಲ — ಬೇರೆ ಫೋಟೋ ಪ್ರಯತ್ನಿಸಿ")
              : err && err.message === "cloudinary-not-configured"
                ? t("ಫೋಟೋ setup ಬಾಕಿ ಇದೆ — Cloudinary ಸಂರಚನೆ ಬೇಕು")
                : t("ಕವರ್ ಫೋಟೋ ಅಪ್\u200cಲೋಡ್ ಆಗಲಿಲ್ಲ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ");
          coverErr.textContent = msg;
          coverErr.hidden = false;
          toast(msg);
          btn.disabled = false;
          return;
        }
      }
      const updated = {
        displayName: $("#setDisplayName").value.trim(),
        username: newUsername,
        penName: $("#setPenName").value.trim(),
        bio: $("#setBio").value.trim(),
        website: $("#setWebsite").value.trim(),
        instagram: $("#setInstagram").value.trim(),
        facebook: $("#setFacebook").value.trim(),
        youtube: $("#setYoutube").value.trim(),
        x: $("#setX").value.trim(),
        photoURL,
        coverURL,
        privacy: {
          profileVisibility: $("#setVisibility").value,
          allowComments: $("#setComments").value,
          friendsVisibility: $("#setFriendsVisibility").value,
          profileLocked: $("#setProfileLock").checked,
        },
      };
      if (newUsername !== oldUsername) {
        if (isUsernameReserved(newUsername)) {
          errEl.textContent = t("ಈ ಹೆಸರು ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ — ಬೇರೊಂದು ಆಯ್ಕೆ ಮಾಡಿ.");
          errEl.hidden = false;
          btn.disabled = false;
          return;
        }
        if (!(await isUsernameFree(newUsername))) {
          errEl.textContent = t("ಈ ಬಳಕೆದಾರ ಹೆಸರು ಈಗಾಗಲೇ ಬಳಕೆಯಲ್ಲಿದೆ. ಬೇರೊಂದು ಆಯ್ಕೆ ಮಾಡಿ.");
          errEl.hidden = false;
          btn.disabled = false;
          return;
        }
        const batch = writeBatch(db);
        batch.update(doc(db, "users", state.user.uid), updated);
        batch.delete(doc(db, "usernames", oldUsername));
        batch.set(doc(db, "usernames", newUsername), { uid: state.user.uid });
        await batch.commit();
      } else {
        await updateDoc(doc(db, "users", state.user.uid), updated);
      }
      state.profile = { ...state.profile, ...updated };
      // ಇತ್ತೀಚಿನ ಬರಹಗಳಲ್ಲಿ ಲೇಖಕರ ಹೆಸರು/ಫೋಟೋ ನವೀಕರಿಸಿ (best-effort)
      try {
        const qs = await getDocs(query(collection(db, "posts"), where("authorId", "==", state.user.uid), limit(50)));
        await Promise.all(qs.docs.map((d) => updateDoc(d.ref, {
          authorName: updated.displayName,
          authorUsername: newUsername,
          authorPhoto: photoURL,
        })));
      } catch (e) { /* ನಿರ್ಲಕ್ಷಿಸಿ */ }
      renderTopActions();
      toast(t("ಸೆಟ್ಟಿಂಗ್\u200cಗಳು ಉಳಿಸಲಾಗಿದೆ"));
      location.hash = "#/profile";
    } catch (err) {
      console.error(err);
      toast(t("ಉಳಿಸಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."));
      btn.disabled = false;
    }
  };
  const pwForm = $("#passwordForm");
  if (pwForm) {
    pwForm.onsubmit = async (e) => {
      e.preventDefault();
      const pw = $("#newPassword").value;
      const btn = $("#pwBtn");
      btn.disabled = true;
      try {
        await updatePassword(state.user, pw);
        toast(t("ಪಾಸ್\u200cವರ್ಡ್ ಬದಲಾಯಿಸಲಾಗಿದೆ"));
        $("#newPassword").value = "";
      } catch (err) {
        if (err.code === "auth/requires-recent-login") {
          toast(t("ಮೊದಲು ಲಾಗ್ಔಟ್ ಮಾಡಿ ಮತ್ತೆ ಲಾಗಿನ್ ಮಾಡಿ, ನಂತರ ಪ್ರಯತ್ನಿಸಿ"));
        } else {
          toast(t("ಪಾಸ್\u200cವರ್ಡ್ ಬದಲಾಯಿಸಲಾಗಲಿಲ್ಲ."));
        }
      }
      btn.disabled = false;
    };
  }

  // ---------- 2-step authentication (TOTP authenticator app) ----------
  let totpSecret = null;
  async function renderMfaBox() {
    const box = $("#mfaBox");
    if (!box) return;
    let factors = [];
    try {
      factors = multiFactor(state.user).enrolledFactors || [];
    } catch (e) { console.error(e); }
    const totp = factors.find((f) => f.factorId === "totp");
    if (totp) {
      box.innerHTML = `
        <p><b>${t("2-step ಆನ್ ಆಗಿದೆ.")}</b> <span class="muted">(${esc(totp.displayName || "Authenticator app")})</span></p>
        <p class="muted small">${t("ಲಾಗಿನ್ ಮಾಡುವಾಗ authenticator app ನ 6 ಅಂಕಿಯ ಕೋಡ್ ಕೇಳಲಾಗುತ್ತದೆ. Authenticator app ಕಳೆದುಹೋದರೆ ಖಾತೆ lock ಆಗಬಹುದು — ಆಫ್ ಮಾಡುವ ಮುನ್ನ ಯೋಚಿಸಿ.")}</p>
        <button class="btn btn-outline" id="mfaOffBtn" type="button">${t("2-step ಆಫ್ ಮಾಡಿ")}</button>
        <p class="error" id="mfaBoxError" hidden></p>`;
      $("#mfaOffBtn").onclick = async () => {
        if (!confirm(t("2-step authentication ಆಫ್ ಮಾಡಬೇಕೇ?"))) return;
        try {
          await multiFactor(state.user).unenroll(totp);
          toast(t("2-step ಆಫ್ ಮಾಡಲಾಗಿದೆ"));
          renderMfaBox();
        } catch (err) {
          const el = $("#mfaBoxError");
          el.textContent = err.code === "auth/requires-recent-login" ? t("ಮತ್ತೆ ಲಾಗಿನ್ ಮಾಡಿ ಪ್ರಯತ್ನಿಸಿ.") : t("ಆಫ್ ಮಾಡಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.");
          el.hidden = false;
        }
      };
      return;
    }
    box.innerHTML = `
      <p class="muted">${t("ಲಾಗಿನ್ ಗೆ ಎರಡನೇ ಹಂತ ಸೇರಿಸಿ — authenticator app (ಉದಾ: Google Authenticator) ನ 6 ಅಂಕಿಯ ಕೋಡ್. SMS ಬೇಡ, ಉಚಿತ.")}</p>
      <button class="btn" id="mfaOnBtn" type="button">${t("2-step ಆನ್ ಮಾಡಿ")}</button>
      <div id="mfaEnrollBox" hidden></div>
      <p class="error" id="mfaBoxError" hidden></p>`;
    $("#mfaOnBtn").onclick = async () => {
      const errEl = $("#mfaBoxError");
      const enrollBox = $("#mfaEnrollBox");
      try {
        const session = await multiFactor(state.user).getSession();
        totpSecret = await TotpMultiFactorGenerator.generateSecret(session);
        enrollBox.hidden = false;
        enrollBox.innerHTML = `
          <p class="muted" style="margin-top:12px">${t("Authenticator app ತೆರೆಯಿರಿ → ಖಾತೆ ಸೇರಿಸಿ →")} <b>${t("setup key ಹಾಕಿ")}</b> ${t("ಆಯ್ಕೆ ಮಾಡಿ, ಕೆಳಗಿನ key ಹಾಕಿ:")}</p>
          <p class="mono">${esc(totpSecret.secretKey)}</p>
          <button class="btn btn-outline btn-sm" id="mfaCopyKey" type="button">${t("Key ನಕಲಿಸಿ")}</button>
          <div class="field" style="margin-top:12px"><label for="mfaEnrollCode">${t("App ನಲ್ಲಿ ಬರುವ 6 ಅಂಕಿಯ ಕೋಡ್")}</label>
            <input id="mfaEnrollCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456"></div>
          <button class="btn btn-block" id="mfaVerifyBtn" type="button">${t("ಖಚಿತಪಡಿಸಿ ಆನ್ ಮಾಡಿ")}</button>`;
        $("#mfaCopyKey").onclick = async () => {
          try { await navigator.clipboard.writeText(totpSecret.secretKey); toast(t("Key ನಕಲಿಸಲಾಗಿದೆ")); }
          catch (e) { toast(t("ನಕಲಿಸಲಾಗಲಿಲ್ಲ — key ಕೈಯಾರೆ ಬರೆಯಿರಿ")); }
        };
        $("#mfaVerifyBtn").onclick = async () => {
          const code = $("#mfaEnrollCode").value.trim();
          if (!code) return;
          try {
            const assertion = TotpMultiFactorGenerator.assertionForEnrollment(totpSecret, code);
            await multiFactor(state.user).enroll(assertion, "Authenticator app");
            toast(t("2-step ಆನ್ ಆಗಿದೆ!"));
            renderMfaBox();
          } catch (err) {
            errEl.textContent = err.code === "auth/requires-recent-login" ? t("ಮತ್ತೆ ಲಾಗಿನ್ ಮಾಡಿ ಪ್ರಯತ್ನಿಸಿ.") : authErrorText(err);
            errEl.hidden = false;
          }
        };
      } catch (err) {
        errEl.textContent = err.code === "auth/requires-recent-login" ? t("ಮತ್ತೆ ಲಾಗಿನ್ ಮಾಡಿ ಪ್ರಯತ್ನಿಸಿ.") : t("2-step ಶುರು ಮಾಡಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.");
        errEl.hidden = false;
      }
    };
  }
  renderMfaBox();

  // ---------- ಖಾತೆ ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಿ ----------
  $("#deleteAccountBtn").onclick = () => {
    $("#deleteFlow").hidden = false;
    $("#deleteConfirmText").focus();
  };
  $("#deleteConfirmBtn").onclick = async () => {
    const errEl = $("#deleteError");
    const progEl = $("#deleteProgress");
    const btn = $("#deleteConfirmBtn");
    const showErr = (msg) => { errEl.textContent = msg; errEl.hidden = false; };
    const progress = (msg) => { progEl.hidden = false; progEl.textContent = msg; };
    if ($("#deleteConfirmText").value.trim() !== "ಅಳಿಸಿ") {
      showErr(t("ಖಚಿತಪಡಿಸಲು ಅಳಿಸಿ ಎಂದು ಟೈಪ್ ಮಾಡಿ."));
      return;
    }
    errEl.hidden = true;
    btn.disabled = true;
    const uid = state.user.uid;
    const username = state.profile.username;
    const batchDelete = async (refs) => {
      for (let i = 0; i < refs.length; i += 450) {
        const batch = writeBatch(db);
        refs.slice(i, i + 450).forEach((r) => batch.delete(r));
        await batch.commit();
      }
    };
    try {
      // 1. ಮತ್ತೆ ಖಚಿತಪಡಿಸಿ (recent login ಬೇಕು)
      progress(t("ಖಾತೆಯನ್ನು ಖಚಿತಪಡಿಸಲಾಗುತ್ತಿದೆ..."));
      if (isEmailUser) {
        const pw = $("#deletePassword").value;
        if (!pw) { showErr(t("ಖಚಿತಪಡಿಸಲು ಪಾಸ್\u200cವರ್ಡ್ ಹಾಕಿ.")); btn.disabled = false; return; }
        const cred = EmailAuthProvider.credential(state.user.email, pw);
        await reauthenticateWithCredential(state.user, cred);
      } else {
        await reauthenticateWithPopup(state.user, new GoogleAuthProvider());
      }
      // 2. ನಿಮ್ಮ ಬರಹಗಳು + ಅವುಗಳ ಕಾಮೆಂಟ್/like ಗಳು
      progress(t("ನಿಮ್ಮ ಬರಹಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ..."));
      const postsSnap = await getDocs(query(collection(db, "posts"), where("authorId", "==", uid)));
      for (const postDoc of postsSnap.docs) {
        const [cSnap, lSnap] = await Promise.all([
          getDocs(collection(db, "posts", postDoc.id, "comments")),
          getDocs(collection(db, "posts", postDoc.id, "likes")),
        ]);
        await batchDelete([...cSnap.docs.map((d) => d.ref), ...lSnap.docs.map((d) => d.ref)]);
      }
      await batchDelete(postsSnap.docs.map((d) => d.ref));
      // 3. ಬೇರೆಯವರ ಬರಹಗಳ ಮೇಲಿನ ನಿಮ್ಮ ಕಾಮೆಂಟ್‌ಗಳು (+ ಎಣಿಕೆ ಸರಿಪಡಿಸಿ)
      progress(t("ನಿಮ್ಮ ಕಾಮೆಂಟ್\u200cಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ..."));
      const myComments = await getDocs(query(collectionGroup(db, "comments"), where("authorId", "==", uid)));
      for (const d of myComments.docs) {
        const postRef = d.ref.parent.parent;
        if (postRef) { try { await updateDoc(postRef, { commentsCount: increment(-1) }); } catch (e) { /* ನಿರ್ಲಕ್ಷಿಸಿ */ } }
      }
      await batchDelete(myComments.docs.map((d) => d.ref));
      // 4. ಬೇರೆಯವರ ಬರಹಗಳ ಮೇಲಿನ ನಿಮ್ಮ like ಗಳು (+ ಎಣಿಕೆ ಸರಿಪಡಿಸಿ)
      progress(t("ನಿಮ್ಮ like ಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ..."));
      const allLikes = await getDocs(collectionGroup(db, "likes"));
      const myLikes = allLikes.docs.filter((d) => d.id === uid);
      for (const d of myLikes) {
        const postRef = d.ref.parent.parent;
        if (postRef) { try { await updateDoc(postRef, { likesCount: increment(-1) }); } catch (e) { /* ನಿರ್ಲಕ್ಷಿಸಿ */ } }
      }
      await batchDelete(myLikes.map((d) => d.ref));
      // 5. ನಿಮ್ಮ ಕಥೆಗಳು
      progress(t("ನಿಮ್ಮ ಕಥೆಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ..."));
      const myStories = await getDocs(query(collection(db, "stories"), where("authorId", "==", uid)));
      await batchDelete(myStories.docs.map((d) => d.ref));
      // 6. ಸ್ನೇಹಿತರ ಪಟ್ಟಿ (ಎರಡೂ ಕಡೆ)
      progress(t("ಸ್ನೇಹಿತರ ಪಟ್ಟಿಯನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ..."));
      const myFriends = await getDocs(collection(db, "friends", uid, "list"));
      const friendRefs = [];
      myFriends.docs.forEach((d) => {
        friendRefs.push(d.ref);
        friendRefs.push(doc(db, "friends", d.id, "list", uid));
      });
      await batchDelete(friendRefs);
      // 7. ಸ್ನೇಹಿತರ ವಿನಂತಿಗಳು (ಬಂದಿರುವ + ಕಳುಹಿಸಿದ)
      progress(t("ಸ್ನೇಹಿತರ ವಿನಂತಿಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ..."));
      const incoming = await getDocs(collection(db, "friendRequests", uid, "requests"));
      const allReqs = await getDocs(collectionGroup(db, "requests"));
      const outgoing = allReqs.docs.filter((d) => d.id === uid);
      await batchDelete([...incoming.docs.map((d) => d.ref), ...outgoing.map((d) => d.ref)]);
      // 8. ಅಧಿಸೂಚನೆಗಳು (ಬಂದಿರುವ + ಕಳುಹಿಸಿದ)
      progress(t("ಅಧಿಸೂಚನೆಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ..."));
      const [toMe, fromMe] = await Promise.all([
        getDocs(query(collection(db, "notifications"), where("to", "==", uid))),
        getDocs(query(collection(db, "notifications"), where("from", "==", uid))),
      ]);
      await batchDelete([...toMe.docs.map((d) => d.ref), ...fromMe.docs.map((d) => d.ref)]);
      // 9. ನಿಮ್ಮ ಚಾಟ್‌ಗಳು + ಅವುಗಳ ಮೆಸೇಜ್‌ಗಳು (ಎದುರಿನವರಿಗೂ ಕಾಣುವುದಿಲ್ಲ)
      progress(t("ನಿಮ್ಮ ಚಾಟ್\u200cಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತಿದೆ..."));
      const myChats = await getDocs(query(collection(db, "chats"), where("participants", "array-contains", uid)));
      for (const chatDoc of myChats.docs) {
        const msgSnap = await getDocs(collection(db, "chats", chatDoc.id, "messages"));
        await batchDelete(msgSnap.docs.map((d) => d.ref));
      }
      await batchDelete(myChats.docs.map((d) => d.ref));
      // 10. ಬಳಕೆದಾರ ಹೆಸರಿನ ನಕ್ಷೆ + ಪ್ರೊಫೈಲ್
      progress(t("ಪ್ರೊಫೈಲ್ ಅಳಿಸಲಾಗುತ್ತಿದೆ..."));
      await deleteDoc(doc(db, "usernames", username));
      await deleteDoc(doc(db, "users", uid));
      // 11. Auth ಖಾತೆ
      progress(t("ಖಾತೆ ಅಳಿಸಲಾಗುತ್ತಿದೆ..."));
      await deleteUser(auth.currentUser);
      toast(t("ಖಾತೆ ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಲಾಗಿದೆ"));
      location.hash = "#/login";
    } catch (err) {
      console.error(err);
      if (err.code === "auth/wrong-password" || err.code === "auth/invalid-credential") {
        showErr(t("ಪಾಸ್\u200cವರ್ಡ್ ತಪ್ಪಾಗಿದೆ."));
      } else if (err.code === "auth/requires-recent-login") {
        showErr(t("ಮತ್ತೆ ಲಾಗಿನ್ ಮಾಡಿ ಪ್ರಯತ್ನಿಸಿ."));
      } else if (err.code === "auth/popup-blocked" || err.code === "auth/popup-closed-by-user") {
        showErr(t("Popup ಆಗಲಿಲ್ಲ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."));
      } else {
        showErr(`${t("ಅಳಿಸುವಾಗ ತಪ್ಪಾಗಿದೆ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ. (")}${err.code || err.message || ""})`);
      }
      btn.disabled = false;
    }
  };
}

// ============================================================
// ಸ್ನೇಹಿತರು
// ============================================================
async function renderFriends() {
  if (!requireAuth()) return;
  view.innerHTML = `
    <div class="card">
      <h2>${t("ಸ್ನೇಹಿತರು")}</h2>
      <div id="incomingList">${loadingHtml(t("ಲೋಡ್ ಆಗುತ್ತಿದೆ..."))}</div>
    </div>`;

  // ಒಳಬರುವ ವಿನಂತಿಗಳು — orderBy ಇಲ್ಲ (composite index ಬೇಕಾಗುತ್ತದೆ);
  // ದಿನಾಂಕದಂತೆ client-side sort ಮಾಡಲಾಗಿದೆ.
  try {
    const qs = await getDocs(query(collection(db, "friendRequests", state.user.uid, "requests"), where("status", "==", "pending")));
    const reqs = qs.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    $("#incomingList").innerHTML = reqs.length ? reqs.map((r) => `
      <div class="request-row">
        <span class="avatar-initial" style="width:40px;height:40px;font-size:17px">${esc((r.fromName || t("ಕ"))[0])}</span>
        <div class="who"><b>${esc(r.fromName)}</b><br><span class="muted small">@${esc(r.fromUsername || "")}</span></div>
        <button class="btn btn-sm" data-accept="${esc(r.id)}">${t("ಸ್ವೀಕರಿಸಿ")}</button>
        <button class="btn btn-ghost btn-sm" data-reject="${esc(r.id)}">${t("ತಿರಸ್ಕರಿಸಿ")}</button>
      </div>`).join("") : `<p class="muted">${t("ಯಾವ ವಿನಂತಿಯೂ ಇಲ್ಲ.")}</p>`;
    $("#incomingList").querySelectorAll("[data-accept]").forEach((b) => {
      b.onclick = async () => {
        const r = reqs.find((x) => x.id === b.dataset.accept);
        await acceptFriendRequest(r.id, { fromName: r.fromName, fromUsername: r.fromUsername });
      };
    });
    $("#incomingList").querySelectorAll("[data-reject]").forEach((b) => {
      b.onclick = async () => {
        await deleteDoc(doc(db, "friendRequests", state.user.uid, "requests", b.dataset.reject));
        toast(t("ವಿನಂತಿ ತಿರಸ್ಕರಿಸಲಾಗಿದೆ"));
        route();
      };
    });
  } catch (e) { $("#incomingList").innerHTML = `<p class="muted">${t("ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.")}</p>`; }
}

// ============================================================
// Boot
// ============================================================
window.__koshaBooted = true; // index.html ನ fallback ಸ್ಕ್ರಿಪ್ಟ್‌ಗೆ ಸೂಚನೆ
if (!isFirebaseConfigured) {
  const banner = $("#setupBanner");
  banner.hidden = false;
  banner.innerHTML = `${t("ಕೋಶ setup ಬಾಕಿ ಇದೆ — Firebase ಸಂರಚನೆ ಹಾಕಿದ ನಂತರ ಈ ತಾಣ live ಆಗುತ್ತದೆ. ವಿವರಗಳಿಗೆ README.md ನೋಡಿ.")}`;
  renderTopActions();
  route();
} else {
  view.innerHTML = loadingHtml();
  // Google redirect login ನಿಂದ ವಾಪಸ್ ಬಂದಾಗಿನ error (ಇದ್ದರೆ) ಹಿಡಿಯಿರಿ.
  // ಯಶಸ್ವಿಯಾದರೆ onAuthStateChanged user ನೊಂದಿಗೆ route() ಕರೆಯುತ್ತದೆ.
  getRedirectResult(auth).catch((e) => {
    redirectAuthError = e;
    const el = $("#authError");
    if (el) { el.textContent = authErrorText(e); el.hidden = false; }
  });
  // onAuthStateChanged (ಮೇಲೆ) ಮೊದಲ route() ಅನ್ನು ಕರೆಯುತ್ತದೆ.
}
