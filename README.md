# FindIT - Smart Recovery

FindIT is a small lost-and-found board for a school, college or office.
It is a **static website**: plain HTML, CSS and JavaScript. There is no
build step, no npm install and no server of your own to run.

Everything the browser needs is in this one folder. Files are not split
into subfolders, so the folder can be uploaded to GitHub exactly as it is.

## What the app does

* **Dashboard** - open reports, Lost/Found counts, a category donut chart,
  a matching legend and the newest reports.
* **Reports** - search, filter by type or category, sort and open a full
  report. An admin can also export a CSV.
* **New report** - a 5-step form for a Lost or Found item, with a 2D icon
  and a short hint for every category and a subcategory list that follows
  the chosen category.
* **Smart Match** - compares category, subcategory, description words and
  the item photo, then shows possible matches.
* **Camera or upload** - take a live photo on a phone, or pick an image
  from the device. Any common image format up to 8 MB works.
* **Mark returned** - the device that filed a report can close it as
  returned, even without a Smart Match result. An admin can mark any
  report returned. Only an admin can delete.
* **Light and dark themes** - follows the device by default, with a manual
  switch in Settings.
* **Responsive layout** - a sidebar on a laptop, a top bar on a tablet and
  an app-style tab bar on a phone.
* **PWA** - install it on a phone and open it like an app.
* **Offline** - the app opens offline, shows saved reports, and queues new
  reports until the internet comes back. Smart Match needs internet.

Live data and matching are handled by [Supabase](https://supabase.com).
GitHub Pages only serves the files.

---

## 1. What is in this folder?

Every file sits at the top level. There are no subfolders.

```
FindIT-Website/
|-- index.html                 the page layout and SVG icon sprite
|-- styles.css                 all colours, themes and spacing
|-- app.js                     the main browser logic
|-- photo.js                   builds the small photo signature
|-- config.js                  YOUR Supabase URL and anon key
|-- supabase.js                Supabase library (works offline)
|-- supabase-database.sql      main database, privacy rules, matching
|-- supabase-admin.sql         makes one login an admin
|-- supabase-camera.sql        camera/photo Storage buckets and rules
|-- manifest.webmanifest       makes the app installable
|-- sw.js                      the offline service worker
|-- icon-192.png               app icon
|-- icon-512.png               app icon
|-- icon-maskable-512.png      Android maskable icon
|-- apple-touch-icon.png       iPhone home-screen icon
|-- favicon.ico                browser tab icon
|-- favicon.svg                browser tab icon (modern browsers)
|-- findit-logo.png            full logo used by the PWA
|-- findit-logo-mark.png       small header mark
|-- findit-logo-mark-light.png light-theme transparent header mark
|-- findit-logo-mark-dark.png  dark-theme transparent header mark
|-- findit-logo-original.jpg   original logo artwork (not used at runtime)
|-- preview.bat                runs a local preview with Python
|-- start.bat                  opens your live GitHub Pages site
|-- .nojekyll                  tells GitHub Pages to serve files as-is
|-- README.md                  this guide
|-- SETUP.txt                  detailed plain-text setup walkthrough
```

---

## 2. Set up Supabase (about 5 minutes)

There are three SQL files and they are run in order.

1. Go to <https://supabase.com> and create a free account and project.
2. Wait for the project to finish starting.
3. In the left menu open **SQL Editor -> New query**.
4. Open `supabase-database.sql`, copy **all** of it, paste it into the
   editor and press **Run**. You should see
   "Success. No rows returned".
5. Open **Project Settings -> API** and copy:
   * the **Project URL**, for example `https://abcd1234.supabase.co`
   * the **anon public** key (a long line beginning with `eyJ...`)

> The anon key is meant to be public. The database rules in
> `supabase-database.sql` decide what the browser may read and write.
> Never put the `service_role` key in this website.

Now open `config.js` and replace the two placeholder values:

```js
window.FINDIT_CONFIG = {
  supabaseUrl: "https://YOUR-PROJECT-REF.supabase.co",
  supabaseAnonKey: "YOUR-SUPABASE-ANON-PUBLIC-KEY",
  maxUploadMb: 8,
  siteName: "FindIT",
};
```

Save the file. The app detects the placeholders and shows a setup message
until both values are replaced.

`maxUploadMb` caps each photo at 8 MB by default. `siteName` is the name
shown in the app.

---

## 3. Create the admin account

Only an admin can mark any report returned or delete a report.

1. In Supabase open **Authentication -> Users -> Add user**.
2. Enter an email and password and create the user.
3. Open `supabase-admin.sql` and replace `admin@example.com` with that
   email.
4. Open **SQL Editor -> New query**, paste the whole file and press
   **Run**.

The file also prints the current admin list, and includes a commented-out
query for removing admin access later.

You can now sign in with that email and password from the **Admin**
button at the bottom-left of the site.

> If you change the email later, edit `supabase-admin.sql` and run it
> again. It is safe to run more than once.

---

## 4. Set up the camera and photo storage

1. Open `supabase-camera.sql`.
2. Paste the whole file into **SQL Editor** and press **Run**.

This creates or repairs two Storage buckets:

| Bucket | Who can read it | Who can upload |
|---|---|---|
| `lost-photos` | everyone | anyone |
| `found-photos` | signed-in admins only | anyone |

It also accepts image formats that some browsers report with an empty or
generic MIME type, such as JFIF, HEIC and RAW camera files. The 8 MB
limit is enforced in the database as well as in the browser.

The live camera uses the browser's `getUserMedia` API. It needs:

* **HTTPS** (GitHub Pages gives you HTTPS automatically) or `localhost`;
* permission from the person using the site;
* a device with a camera.

If the camera is blocked or missing, the app falls back to the normal
image picker. Uploading an existing photo always works.

> Found photos are private. Only a signed-in admin can open them.
> Lost photos are public because they appear on the Lost report.

---

## 5. Preview on this computer

Double-click **preview.bat**.

It uses Python's built-in web server, so nothing needs to be installed
with pip. Open <http://localhost:9000/> if the browser does not open by
itself. Press `Ctrl+C` in the black window to stop it.

> Run the preview from this folder. Opening `index.html` directly with a
> `file://` address can block the camera and the service worker.

If Python is not installed, download it from
<https://www.python.org/downloads/>. During installation, tick
"Add Python to PATH".

Camera access on a phone usually needs HTTPS. Test the live camera on the
GitHub Pages address, not on a plain local network address.

---

## 6. Put it on GitHub Pages

GitHub Pages gives the site a public HTTPS address, which is needed for
the installable app, the offline cache and the live camera.

1. Create a GitHub account if you do not have one.
2. Create a new **public** repository called `FindIT-Website`.
3. Upload **every file** from this folder to the top level of the
   repository. Do not create subfolders and do not upload the folder
   itself as an extra level.
4. Open the repository's **Settings -> Pages**.
5. Under **Build and deployment** choose:
   * Source: **Deploy from a branch**
   * Branch: **main** and folder **/ (root)**
6. Press **Save** and wait a minute.

Your address will be:

```
https://YOUR-USERNAME.github.io/FindIT-Website/
```

Open that address on a phone or another laptop. It works on any network.

> If you use Git instead of the GitHub website:
>
> ```bash
> cd FindIT-Website
> git init
> git add .
> git commit -m "FindIT website"
> git branch -M main
> git remote add origin https://github.com/YOUR-USERNAME/FindIT-Website.git
> git push -u origin main
> ```

### Update `start.bat`

Open `start.bat` in Notepad and change the `SITE=` line to the real
address:

```bat
set "SITE=https://YOUR-USERNAME.github.io/FindIT-Website/"
```

Save it. Now double-clicking `start.bat` opens the live site.

---

## 7. Use it on a phone

1. Open the GitHub Pages address in Chrome or Safari.
2. Android/Chrome: menu -> **Install app** (or **Add to Home screen**).
3. iPhone/Safari: **Share** button -> **Add to Home Screen**.
4. The FindIT icon now opens the app in its own window.

The first visit needs internet. After that the app shell is cached, so
the app opens even with no connection.

---

## 8. How offline mode works

* The last list of public reports is saved in the browser's local
  storage, so it still appears offline.
* A new report is saved in the browser's IndexedDB "outbox" with its
  photo and photo signature.
* When the internet returns, the app uploads the saved reports
  automatically. A banner shows how many are waiting.
* **Smart Match needs internet.** Comparing photos privately happens
  inside Supabase, not in the browser. Offline, the Smart Match button
  is disabled with a short explanation.

Offline data is per device and per browser. It is not shared between
phones.

---

## 9. Privacy of Found reports

This is the important part of the design:

* The browser reads from a `public_reports` view, not from the
  `reports` table.
* For a **Found** report, the public view hides the location, date,
  photo and description. It shows only the category, subcategory,
  contact and status.
* Found photos are stored in the **private** `found-photos` bucket.
  Only a signed-in admin can open one.
* **Smart Match runs inside Supabase.** The browser sends the user's
  own photo signature and description. Supabase compares them with the
  private Found reports and returns only safe fields plus a score.
  A Found report's location, date, photo and description never reach
  the browser.
* Lost photos are public because they appear on the Lost report.

Always ask for a description of the item before handing it over.
Smart Match is a helper, not proof of ownership.

---

## 10. Smart Match scoring

The browser makes a small signature for each photo using a canvas:

* a 64-bit perceptual hash (the image is shrunk to 9x8 and neighbouring
  pixels are compared), and
* average colour, brightness and saturation.

Supabase compares two signatures like this:

| Signal | Weight |
|---|---|
| Category | 30 |
| Subcategory similarity | 25 |
| Description similarity | 25 |
| Photo similarity | 20 |

Photo similarity is 70% hash, 20% average colour and 10% brightness /
saturation. If the user does not upload a photo, the score is
rebalanced over the remaining signals. A match needs at least 30%.

---

## 11. Colours, themes and layout

* **Brand palette** - navy, electric blue and neon cyan.
* **Status colours** - red is reserved for LOST and green for FOUND and
  for the reuniting-accuracy stat.
* **Category colours** - each of the ten categories plus Uncategorised
  has its own hue outside the brand palette. The same colour is used in
  the wizard category tiles, the dashboard donut chart and its legend.
  Light and dark themes each have a matching shade, defined once as
  `--cat-*` variables near the top of `styles.css`.
* **Themes** - the first script in `index.html` applies the saved theme
  before the page paints, so there is no flash. The switch is in
  Settings.
* **Breakpoints** - the sidebar becomes a top bar on tablets and an
  app-style tab bar on phones. Cards and forms reflow down to small
  phone widths.

To recolour a category, edit its `--cat-name`, `--cat-name-tint` and
`--cat-name-ink` values in both the light and dark theme blocks in
`styles.css`. The wizard and the chart will follow automatically.

---

## 12. Limits to know about

* **GitHub Pages is static.** Python, FastAPI, Node or a database server
  cannot run there. That is why Supabase handles the data.
* **Free Supabase projects pause** after about a week without use. The
  first visit afterwards can take a few seconds while the project wakes
  up. Open the Supabase dashboard if a page seems stuck.
* **Photos are limited to 8 MB** each, with a maximum of 5 per report.
* **A Found report requires a photo.** This gives Smart Match something
  to compare.
* **Contact numbers are public** on the board so an owner can call.
  Do not enter anything you are not happy to share.
* **Deleting a report does not delete its photo file.** An admin can
  remove files from the Storage section in Supabase if needed.
* **Offline changes are one-way.** Reports created offline upload later;
  edits made by an admin still need internet.
* **Browsers limit local storage.** Very large numbers of reports may
  exceed the cache, but the app continues to work online.
* **The live camera needs HTTPS or localhost.** Uploading a photo still
  works without camera permission.

---

## 13. Troubleshooting

**"Add your Supabase URL and anon key in config.js"**
`config.js` still has the placeholder text. Paste the Project URL and
anon key from Supabase and reload. If the old copy is cached, press
`Ctrl+F5`, or in Chrome open DevTools -> Application -> Service Workers
-> Unregister, then reload.

**"Could not load reports"**
Check that `supabase-database.sql` ran completely and that the URL/key in
`config.js` are correct. Also check **Project Settings -> API** to
confirm the project is not paused.

**Admin sign-in says the account is not in `admin_users`**
Create the user under Authentication, then run `supabase-admin.sql` with
that email.

**Camera permission was denied / no camera found**
Allow camera access in the browser settings, or use **Upload image**.
The live camera only works on HTTPS or localhost. On a desktop without a
webcam, use the image picker.

**Photo upload says "row-level security policy"**
Run `supabase-camera.sql` in the SQL Editor. It repairs the bucket
policies and is safe to run again.

**Smart Match returns nothing**
Add more description or a clearer photo. Try the Lost/Found toggle the
right way round: a Lost report is compared with Found reports, and a
Found report with Lost reports. Very new reports need a moment to appear.

**The installed app shows an old version**
Close and reopen it, or unregister the service worker once. Bump
`CACHE_NAME` in `sw.js` (for example `findit-shell-v33`) when you deploy
big changes; the old cache is then deleted automatically.

**A category colour looks wrong**
Edit the matching `--cat-*` values in both theme blocks in `styles.css`.
The wizard tiles, donut and legend all read the same variables.

**GitHub Pages shows a 404**
Check **Settings -> Pages** that the branch is `main`, the folder is
`/ (root)`, and that `index.html` is at the top level of the repository
(not inside another folder).

---

## 14. Quick checklist

- [ ] Supabase project created
- [ ] `supabase-database.sql` run successfully
- [ ] URL and anon key pasted into `config.js`
- [ ] Admin user created and `supabase-admin.sql` run
- [ ] `supabase-camera.sql` run for photo storage
- [ ] Files uploaded to the top level of GitHub
- [ ] GitHub Pages enabled
- [ ] Real address saved in `start.bat`
- [ ] Site opened on a phone and installed
- [ ] Camera tested on the HTTPS address

That is all. No npm, no build command and no Python packages.
