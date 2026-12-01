# ಕೋಶ (Kosha) — ಕನ್ನಡ ಸಾಹಿತ್ಯ ಸಾಮಾಜಿಕ ಜಾಲತಾಣ

ಕೋಶ ಎಂದರೆ ಕನ್ನಡ ಸಾಹಿತ್ಯಕ್ಕಾಗಿ ಒಂದು ಸಮುದಾಯ ತಾಣ: ಬಳಕೆದಾರರು ಪ್ರೊಫೈಲ್ ಮಾಡುತ್ತಾರೆ,
ಕವನ / ಕಥೆ / ಲೇಖನಗಳನ್ನು ಫೋಟೋ ಸಮೇತ ಪ್ರಕಟಿಸುತ್ತಾರೆ, ಸ್ನೇಹಿತರಾಗುತ್ತಾರೆ,
like / comment / share ಮಾಡುತ್ತಾರೆ, 24 ಗಂಟೆಗಳ ಕಥೆಗಳನ್ನು (stories) ಹಾಕುತ್ತಾರೆ.
ಮೊದಲು ವೆಬ್‌ಸೈಟ್, ನಂತರ ಇದೇ Firebase backend ಮೇಲೆ ಆ್ಯಪ್.

**ತಂತ್ರಜ್ಞಾನ:** Vanilla HTML/CSS/JS + Firebase v10 (Auth, Firestore) + Cloudinary (ಫೋಟೋಗಳು, free tier).
ಯಾವುದೇ build tool / npm ಇಲ್ಲ. GitHub Pages ನಲ್ಲಿ ನೇರವಾಗಿ host ಮಾಡಬಹುದು.

## ಕಡತಗಳು

| ಕಡತ | ವಿವರ |
|---|---|
| `index.html` | ಆ್ಯಪ್‌ನ HTML ಶೆಲ್ |
| `styles.css` | ಎಲ್ಲಾ ಶೈಲಿಗಳು (mobile-first, Karnataka Pride ಬಣ್ಣಗಳು) |
| `app.js` | ಎಲ್ಲಾ ತರ್ಕ: Auth, Feed, Posts, Profile, Friends, Stories, Settings |
| `firebase-config.js` | Firebase ಸಂರಚನೆ — ಇಲ್ಲಿ ನಿಮ್ಮ config ಅಂಟಿಸಿ |
| `cloudinary-config.js` | Cloudinary ಸಂರಚನೆ — cloud name + upload preset ಇಲ್ಲಿ ಹಾಕಿ |
| `firestore.rules` | Firestore ಭದ್ರತಾ ನಿಯಮಗಳು |
| `README.md` | ಈ ಕಡತ |

## Setup — ಕನ್ನಡದಲ್ಲಿ ಹಂತಗಳು

### 1. Firebase ಪ್ರಾಜೆಕ್ಟ್ ರಚಿಸಿ (ಒಮ್ಮೆ ಮಾತ್ರ)
1. [console.firebase.google.com](https://console.firebase.google.com) ತೆರೆಯಿರಿ, Google ಖಾತೆಯಿಂದ ಲಾಗಿನ್ ಮಾಡಿ.
2. **Add project** → ಹೆಸರು: `kosha` → Continue (Google Analytics ಬೇಡ ಅಂದರೆ ಆಫ್ ಮಾಡಬಹುದು).
3. ಪ್ರಾಜೆಕ್ಟ್ ತೆರೆದ ಮೇಲೆ ಎಡ ಮೆನುವಿನಲ್ಲಿ **Build → Authentication** → **Get started** →
   **Sign-in method** → **Google** → Enable → Save. ಅದೇ ಪುಟದಲ್ಲಿ **Email/Password** → Enable → Save.
4. **Build → Firestore Database** → **Create database** → **Start in production mode** →
   location: `asia-south1 (Mumbai)` ಆಯ್ಕೆ ಮಾಡಿ → Enable.
5. **Firestore Database → Rules** → `firestore.rules` ಕಡತದ ವಿಷಯವನ್ನು ಅಂಟಿಸಿ → **Publish**.

> ಗಮನ: Firebase Storage ಗೆ ಈಗ Blaze billing ಖಾತೆ ಬೇಕು (ಹೊಸ Firebase ನಿಯಮ) — ಅದಕ್ಕಾಗಿ
> ಫೋಟೋಗಳನ್ನು Cloudinary free tier ಗೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಲಾಗುತ್ತದೆ. Firebase Storage
> ಬಳಸುವುದಿಲ್ಲ, card ಏನೂ ಬೇಡ.

### 2. Cloudinary setup — ಫೋಟೋಗಳಿಗಾಗಿ (free, card ಬೇಡ)
1. [cloudinary.com](https://cloudinary.com) ತೆರೆಯಿರಿ → **Sign Up Free** → ಖಾತೆ ರಚಿಸಿ (card ಬೇಡ).
2. **Dashboard** ತೆರೆದಾಗ **Cloud name** ಕಾಣಿಸುತ್ತದೆ — ಅದನ್ನು ನಕಲಿಸಿ (ಉದಾ: `dxxxxx`).
3. **Settings** (ಗೇರ್ ಐಕಾನ್) → **Upload** ಟ್ಯಾಬ್ → ಕೆಳಗೆ **Upload presets** →
   **Add upload preset** → ಹೆಸರು ನೀಡಿ (ಉದಾ: `kosha-photos`) → **Signing mode: Unsigned**
   ಆಯ್ಕೆ ಮಾಡಿ → **Save**. Preset ಹೆಸರು ನಕಲಿಸಿ.
4. `cloudinary-config.js` ತೆರೆದು, `PASTE_YOUR_CLOUD_NAME` ಜಾಗದಲ್ಲಿ Cloud name ಮತ್ತು
   `PASTE_YOUR_UPLOAD_PRESET` ಜಾಗದಲ್ಲಿ preset ಹೆಸರು ಹಾಕಿ.
5. Cloud name + preset ಹೆಸರನ್ನು Muse ಗೆ ಕಳುಹಿಸಿದರೂ ಸರಿ — Muse ಅವನ್ನು config ನಲ್ಲಿ ಹಾಕುತ್ತದೆ.

### 3. Web app config ಪಡೆಯಿರಿ
1. Firebase Console → Project settings (ಗೇರ್ ಐಕಾನ್) → **Your apps** → **Web app** `</>` →
   App nickname: `kosha-web` → **Register app**.
2. ಕಾಣುವ `firebaseConfig` ವಸ್ತುವಿನ ಮೌಲ್ಯಗಳನ್ನು ನಕಲಿಸಿ.
3. `firebase-config.js` ತೆರೆದು, `PASTE_YOUR_...` ಮೌಲ್ಯಗಳ ಜಾಗದಲ್ಲಿ ನಿಮ್ಮ ಮೌಲ್ಯಗಳನ್ನು ಹಾಕಿ.
   (ಉದಾ: `apiKey: "AIzaSy..."`, `projectId: "kosha-xxxx"` ಇತ್ಯಾದಿ.)

### 4. GitHub Pages ನಲ್ಲಿ ಪ್ರಕಟಿಸಿ
1. GitHub ನಲ್ಲಿ ಹೊಸ public repository ರಚಿಸಿ (ಉದಾ: `kosha`).
2. ಈ ಫೋಲ್ಡರ್‌ನ ಎಲ್ಲಾ ಕಡತಗಳನ್ನು repository ಗೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.
3. Repository → **Settings → Pages** → Source: **Deploy from a branch** →
   Branch: `main`, Folder: `/ (root)` → Save.
4. ಕೆಲವು ನಿಮಿಷಗಳಲ್ಲಿ ಸೈಟ್ `https://<username>.github.io/kosha/` ನಲ್ಲಿ live ಆಗುತ್ತದೆ.

> ಗಮನ: Google Sign-in GitHub Pages domain ನಲ್ಲಿ ಕೆಲಸ ಮಾಡಲು, Firebase Console →
> **Authentication → Settings → Authorized domains** ನಲ್ಲಿ `<username>.github.io`
> ಸೇರಿಸಿ (ಸಾಮಾನ್ಯವಾಗಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಇರುತ್ತದೆ; ಇಲ್ಲದಿದ್ದರೆ Add domain ಮಾಡಿ).

## ವೈಶಿಷ್ಟ್ಯಗಳು (v1)

- **Feed:** ಹೊಸ ಬರಹಗಳು ಮೊದಲು; ವರ್ಗ ಫಿಲ್ಟರ್ (ಎಲ್ಲಾ / ಕವನ / ಕಥೆ / ಲೇಖನ / ಫೋಟೋ); ಶೀರ್ಷಿಕೆ/ಬರಹ/ಬಳಕೆದಾರ ಹೆಸರಿನಿಂದ ಹುಡುಕಾಟ.
- **Auth:** Google sign-in + email/password. ಮೊದಲ ಲಾಗಿನ್‌ನಲ್ಲಿ ಪ್ರೊಫೈಲ್ ರಚನೆ (ಬಳಕೆದಾರ ಹೆಸರು + ಕಾವ್ಯನಾಮ) ಕಡ್ಡಾಯ. ಬಳಕೆದಾರ ಹೆಸರು ಅನನ್ಯ — `usernames` ನಕ್ಷೆಯಿಂದ ಪರಿಶೀಲನೆ.
- **ಬರಹ:** ಶೀರ್ಷಿಕೆ, ವರ್ಗ, ಬರಹ, ಐಚ್ಛಿಕ ಫೋಟೋ (client-side ನಲ್ಲಿ 1200px ಗೆ resize + JPEG compress ಮಾಡಿ Cloudinary ಗೆ ಅಪ್‌ಲೋಡ್). ಯಾವುದೇ admin approval ಇಲ್ಲ — ತಕ್ಷಣ live.
- **ಪೋಸ್ಟ್ ಪುಟ:** ಪೂರ್ಣ ಬರಹ, like (ಎಣಿಕೆಯೊಂದಿಗೆ), ಕಾಮೆಂಟ್‌ಗಳು, share (navigator.share, ಇಲ್ಲದಿದ್ದರೆ ಲಿಂಕ್ ನಕಲು).
- **ಪ್ರೊಫೈಲ್:** avatar, ಹೆಸರು, ಕಾವ್ಯನಾಮ, bio, ಬರಹ/ಸ್ನೇಹಿತರ ಎಣಿಕೆ, ಆ ಬಳಕೆದಾರರ ಬರಹಗಳು. ಗೌಪ್ಯತೆ: friends-only ಪ್ರೊಫೈಲ್ ಸ್ನೇಹಿತರಲ್ಲದವರಿಗೆ ಹೆಸರು/avatar ಮಾತ್ರ ತೋರಿಸುತ್ತದೆ; ಕಾಮೆಂಟ್ ನಿರ್ಬಂಧವು ಲೇಖಕರ ಸೆಟ್ಟಿಂಗ್ ಅನುಸಾರ.
- **ಸ್ನೇಹಿತರು:** ಬಳಕೆದಾರ ಹೆಸರು/ಹೆಸರಿನಿಂದ ಹುಡುಕಾಟ, ವಿನಂತಿ ಕಳುಹಿಸುವುದು, ಸ್ವೀಕಾರ/ತಿರಸ್ಕಾರ, ಸ್ನೇಹಿತರ ಪಟ್ಟಿ, ಸ್ನೇಹಿತರನ್ನು ತೆಗೆಯುವುದು.
- **ಕಥೆಗಳು:** ಬರಹ ಮತ್ತು/ಅಥವಾ ಫೋಟೋ; 24 ಗಂಟೆಗಳ ನಂತರ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಮಾಯವಾಗುತ್ತವೆ; feed ಮೇಲ್ಭಾಗದಲ್ಲಿ ವೃತ್ತಗಳು; tap ಮಾಡಿದರೆ fullscreen ವೀಕ್ಷಣೆ.
- **ಸೆಟ್ಟಿಂಗ್‌ಗಳು (ಪ್ರೊಫೈಲ್ ಒಳಗೆ):** ಹೆಸರು, ಬಳಕೆದಾರ ಹೆಸರು ಬದಲಾವಣೆ (ಅನನ್ಯತೆ ಪರಿಶೀಲನೆಯೊಂದಿಗೆ), ಕಾವ್ಯನಾಮ, bio, avatar, ಗೌಪ್ಯತೆ (ಪ್ರೊಫೈಲ್ ಸಾರ್ವಜನಿಕ/ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ; ಕಾಮೆಂಟ್ ಎಲ್ಲರಿಗೂ/ಸ್ನೇಹಿತರಿಗೆ ಮಾತ್ರ), ಪಾಸ್‌ವರ್ಡ್ ಬದಲಾವಣೆ (email ಬಳಕೆದಾರರಿಗೆ).

## Firestore ರಚನೆ

- `users/{uid}` — displayName, username (lowercase, unique), penName, bio, photoURL, privacy {profileVisibility, allowComments}, createdAt
- `usernames/{username}` — {uid}
- `posts/{postId}` — authorId, authorName, authorUsername, authorPhoto, title, category, content, photoURL, likesCount, commentsCount, sharesCount, createdAt
- `posts/{postId}/comments/{commentId}` — authorId, authorName, text, createdAt
- `posts/{postId}/likes/{uid}` — {createdAt}
- `friendRequests/{toUid}/requests/{fromUid}` — {fromName, fromUsername, status, createdAt}
- `friends/{uid}/list/{friendUid}` — {friendName, friendUsername, createdAt}
- `stories/{storyId}` — authorId, authorName, authorPhoto, text, photoURL, createdAt, expiresAt

## ಗಮನಿಸಬೇಕಾದ್ದು

- ಬಳಕೆದಾರ ಹೆಸರು ಬದಲಾಯಿಸಿದಾಗ, ಹಳೆಯ `usernames` ನಕ್ಷೆ ಅಳಿಸಿ ಹೊಸದು ರಚಿಸಲಾಗುತ್ತದೆ; ಆ ಬಳಕೆದಾರರ ಹಳೆಯ ಬರಹಗಳಲ್ಲಿನ ಲೇಖಕ ಹೆಸರು ಹಾಗೇ ಉಳಿಯಬಹುದು (v1 ಮಿತಿ).
- Firebase config ಇಲ್ಲದಿದ್ದರೆ ಆ್ಯಪ್ crash ಆಗುವುದಿಲ್ಲ — ಸ್ನೇಹಪೂರ್ವಕ setup ಪರದೆ ಕಾಣಿಸುತ್ತದೆ.
- ಯಾವುದೇ paid ಸೇವೆ ಇಲ್ಲ; Firebase free tier (Spark plan) + Cloudinary free tier ಸಾಕು.
  (Firebase Storage ಬಳಸುವುದಿಲ್ಲ — ಅದಕ್ಕೆ Blaze billing ಬೇಕು.)
- v2 ಗೆ ಬಾಕಿ: DM, notifications, groups, admin-approval (ಅಗತ್ಯವಿದ್ದರೆ).

---

# Kosha — Kannada literature social network (English summary)

Users create profiles, publish poems/stories/articles with photos, make friends,
like/comment/share posts, and post 24-hour stories. No admin approval — posts go
live immediately. Website first; the same Firebase backend will power the app later.

**Setup:** create a Firebase project → enable Auth (Google + Email/Password) →
create Firestore (production mode, asia-south1) → publish `firestore.rules` →
register a Web app, paste its config into `firebase-config.js` → sign up free at
cloudinary.com (no card), create an unsigned upload preset, paste the cloud name
+ preset into `cloudinary-config.js` → upload all files to a GitHub repo →
enable GitHub Pages. Add `<username>.github.io` under Auth → Settings →
Authorized domains if needed.
