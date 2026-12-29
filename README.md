# Roadreel

A browser-based website that turns a Google Maps Timeline file (or trips tapped on a map) into a 9:16 travel video.
It is a static HTML/CSS/JavaScript project: no build command is required.

## 1. Prepare the project

1. Keep the complete `roadreel` folder structure. `index.html` must be at the repository root (not inside an extra nested folder).
2. Do not add personal Google Maps Timeline exports, generated videos, passwords, database passwords, or private API keys to Git.
3. `.gitignore` excludes common local secrets and personal export files. It cannot remove a secret that was already committed, so check before the first push.

## 2. Deploy using GitHub and Cloudflare Pages

1. Create a GitHub repository named `roadreel`.
2. Upload the *contents* of this folder so that `index.html`, `app.js`, `config.js`, `assets/`, and `lib/` are directly in the repository root.
3. In Cloudflare, open **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**.
4. Connect GitHub and select the `roadreel` repository.
5. Set the production branch to `main`.
6. Select **None** as the framework preset. Leave the build command blank and set the build output directory to `.`. Leave the root directory blank if `index.html` is in the repository root.
7. Save and deploy. Cloudflare will provide a `*.pages.dev` address.
8. Later changes pushed to the production branch will trigger a new deployment automatically.

## 3. Optional Supabase video counter

The website works without Supabase. The optional counter records only the video duration and number of trips; it does not store trip names or locations.

1. Create a Supabase project.
2. Open the Supabase SQL Editor and run the complete contents of `supabase.sql`.
3. In Supabase project settings, copy the Project URL and the **publishable key**. A legacy public `anon` key is also supported. Never use a `secret` key, `service_role` key, or database password in browser code.
4. Put the Project URL and public key into `config.js` in the `supabaseUrl` and `supabaseAnonKey` fields.
5. Commit and push the changed `config.js` to GitHub; Cloudflare will redeploy automatically.

Important: browser code and its configuration are visible to visitors. A publishable/anon key is not a secret. Database safety must come from Row Level Security and carefully scoped database policies. The SQL in this project permits anonymous inserts for the approximate counter, so visitors can submit entries and the count should not be treated as verified or abuse-proof. Do not store private user data in this counter table.

## 4. Privacy and third-party services

- Google Maps Timeline files are processed in the browser and are not uploaded by the site.
- Map tile requests reveal the map areas requested to the tile provider.
- Optional road-following requests send selected route points to the OSRM demo server. Avoid sending sensitive routes. The public demo service is not intended for heavy or commercial traffic.
- MapLibre GL JS and mp4-muxer are included in `lib/` with their licence files. Fonts are included locally.

## 5. Sharing the Roadreel status photo

- The website keeps its original wide preview in the Share Roadreel section.
- The separate sharing image is generated as a 1080 × 1920 (9:16) PNG and includes the creator watermark.
- On browsers that support sharing image files, the Share, WhatsApp, Facebook, and X buttons open the device share panel with both the PNG and the website URL. Choose the destination app in that panel.
- Browsers that cannot share image files automatically download the PNG and open the selected platform's link composer where supported. Attach the downloaded image there. Use **Copy link** whenever you need the website URL separately.
- A website cannot force another app to be selected from the native share panel; the visitor chooses the destination.

## 6. Test after deployment

1. Open the deployed website on desktop and mobile.
2. Tap **Try a demo**, then **Preview**, then **Create video**.
3. Check that images, map tiles, route drawing, and video export work.
4. If Supabase is configured, check the counter. If it is not configured, the rest of the website should still work.

## Security reminder

Never commit `.env` files, private keys, service-role credentials, database passwords, personal Timeline exports, or private user data. If a secret is accidentally pushed, removing it in a later commit is not enough: revoke/rotate the exposed credential immediately and clean the Git history if necessary.
