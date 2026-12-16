# Backgammon club

A private backgammon site for a group of friends. Rooms, chat, single games, matches to 7 or 9 with a doubling cube, and all time standings per room.

It runs as a static site on GitHub Pages. Sign in and data live in a free Firebase project.

## One time setup

### 1. Firebase project
1. Go to https://console.firebase.google.com and create a project. You can turn off Google Analytics.
2. Under Build, open **Authentication**, press Get started, and turn on two sign in methods. Turn on **Google**. Turn on **Email/Password**, and inside it turn on **Email link (passwordless sign in)**.
3. Still in Authentication, open **Settings**, then **Authorized domains**, and add `YOURNAME.github.io`.
4. Under Build, open **Firestore Database**, press Create database, and pick a location near you. Start in production mode.
5. In Firestore, open the **Rules** tab, paste everything from `firestore.rules`, and press Publish.
6. In Firestore, open the **Data** tab. Start a collection called `admins`. Add one document whose ID is your email in lowercase. Give it any field, for example `role` set to `owner`. This document lets you create rooms. Nobody else can create rooms.
7. Open Project settings (the gear icon), scroll to Your apps, and add a **Web app**. Copy the `firebaseConfig` values into `firebase-config.js`. These values are not secret.

### 2. GitHub Pages
1. In the repository, open Settings, then Pages.
2. Under Build and deployment, pick **Deploy from a branch**, branch `main`, folder `/ (root)`, and save.
3. The site appears at `https://YOURNAME.github.io/REPO/` in a minute or two. A free GitHub plan needs the repository to be public for Pages. Your friends' emails and all game data stay in Firebase, not in the repository.

### 3. Create a room
Sign in, then fill in Create a room with a name and each player's email, one per line. Send your friends the site link. They sign in with Google or with an emailed link, using the email you listed.

## Files
- `index.html` page and styles
- `engine.js` backgammon rules and legal moves
- `app.js` rooms, chat, games and standings
- `data.js` Firebase connection
- `firebase-config.js` your project's settings
- `firestore.rules` who can read and write what
