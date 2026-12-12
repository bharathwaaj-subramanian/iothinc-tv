# IoThinc TV: setup (about 20 minutes, no coding)

You need: a Google account (to create Firebase) and your GitHub account.
Everything here is free.

## 1. Create the Firebase project (the server)
1. Go to https://console.firebase.google.com and click **Create a project**. Name it `iothinc-tv`. You can turn Google Analytics off.
2. Left menu → **Build → Authentication** → **Get started** → **Google** → turn on **Enable**, pick your email as support email → **Save**.
3. Left menu → **Build → Firestore Database** → **Create database** → pick location **asia-south1 (Mumbai)** → **Start in production mode** → **Create**.
4. In Firestore, open the **Rules** tab. Delete everything there, paste the whole contents of `firestore.rules`, and click **Publish**.

## 2. Connect the site to Firebase
1. Project settings (gear icon, top left) → **General** → scroll to **Your apps** → click the **</>** (Web) icon.
2. Give it a nickname (`iothinc-tv`). Leave "Firebase Hosting" unticked. Click **Register app**.
3. Firebase shows a `firebaseConfig = { ... }` block. Copy the values into `config.js`, replacing each `PASTE_HERE`.
4. In `config.js`, check `HOSTS`: these emails get the Host controls. Add co-hosts there **and** in the `isHost()` line of `firestore.rules` (then Publish the rules again).

## 3. Put the site online (GitHub Pages)
1. On GitHub, click **New repository**. Name it `iothinc-tv`, make it **Public**, and create it.
2. Click **uploading an existing file** and drag in these 4 files: `index.html`, `style.css`, `app.js`, `config.js`. Click **Commit changes**.
3. Repo **Settings → Pages** → Source: **Deploy from a branch** → Branch: **main**, folder **/ (root)** → **Save**.
4. After a minute your site is live at:
   `https://bharathwaaj-subramanian.github.io/iothinc-tv/`

## 4. Allow sign-in from your site
Firebase console → **Authentication → Settings → Authorized domains** → **Add domain** → `bharathwaaj-subramanian.github.io`.

## 5. Try it
Open your site, sign in with your VIT student Google account, open **Host controls**, add a show, then an episode with a YouTube link.

## Running a live episode
1. Start a live stream on YouTube (set it to **Unlisted** so only people with the site see it), and copy its link.
2. Add the episode with that link, or paste it into an existing one, and set the status to **Live now**.
3. The stream plays on the site, with chat, reactions, Q&A and polls beside it.
4. When it ends, switch the status to **Replay**. YouTube keeps the recording at the same link.

## Who can get in
Only verified Google accounts ending in `@vitstudent.ac.in` (plus the HOSTS). This is checked on the server by `firestore.rules`, not just on the page.
To use a different domain, change `ALLOWED_DOMAIN` in `config.js` **and** the `inClub()` line in `firestore.rules`.

## Changing things later
Edit a file on GitHub (pencil icon) and commit. The site updates in about a minute.
