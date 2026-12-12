# Keep Counting

A calorie and macro tracker that installs on your iPhone home screen. Your data is stored on the phone itself, not on a server.

## Put it online with GitHub Pages (one time, about 10 minutes)

1. Sign up for a free account at github.com.
2. Click the **+** in the top right, then **New repository**. Name it `keep-counting`, set it to **Public**, and click **Create repository**.
3. On the next page, click **uploading an existing file**.
4. Unzip `keep-counting.zip` on your computer. Open the folder and drag **everything inside it** (index.html, app.js, styles.css, sw.js, manifest.webmanifest, and the icons and vendor folders) into the upload area. Upload the files themselves, not the folder that holds them.
5. Click **Commit changes**.
6. Go to **Settings > Pages**. Under "Build and deployment", set Source to **Deploy from a branch**, choose branch **main** and folder **/ (root)**, then click **Save**.
7. Wait 1 to 2 minutes, then refresh the page. Your link will appear at the top: `https://YOUR-USERNAME.github.io/keep-counting/`

Only the app's code is public. Your food logs never leave your phone.

## Install it on your iPhone

1. Open your link in **Safari**. It has to be Safari, not Chrome.
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open Keep Counting from your home screen and set up your goals.
4. The first time you scan a barcode, tap **Allow** for the camera.

## Food search key (recommended)

Common foods come from USDA FoodData Central. The built-in demo key allows only about 30 searches an hour. Get a free personal key at https://fdc.nal.usda.gov/api-key-signup and paste it into **Settings > Food search**.

## Backups

Everything is saved on your phone. Use **Settings > Export backup** now and then, and save the file to iCloud Drive or Files. If you ever delete the app from your home screen, its data is deleted too.

## Updating the app later

Upload the changed files to the same repository again. In `sw.js`, change `kc-v1` to `kc-v2` (and so on) so your phone picks up the new version. Then close and reopen the app.
