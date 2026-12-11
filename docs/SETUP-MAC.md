# Installing ECHOS on a MacBook Air

This takes about 45 minutes, most of it waiting for downloads. You type a few commands into Terminal; each one is shown in a grey box. Copy it exactly, paste it into Terminal and press Return.

**Before you start, know this:** ECHOS only works while the MacBook Air is **on, awake, plugged in and connected to the internet**. If it sleeps, the music stops for both of you, at home and away.

---

## Step 1. Keep the Mac awake

1. Plug the MacBook Air into power. Leave it plugged in from now on.
2. Open **System Settings → Battery → Options…** and turn on **Prevent automatic sleeping on power adapter when the display is off**. Click **Done**.
3. Keep the **lid open**. A MacBook sleeps when the lid closes unless an external display is attached. The screen can go dark on its own; that's fine.

## Step 2. Decide where the music lives

The MacBook Air's built-in storage fills up quickly with lossless music. An **external drive** is best: a 2–4 TB USB-C SSD or hard drive.

1. Plug in the drive and give it a simple name in Finder, for example `MUSICDRIVE`.
2. On it, create a folder called `ECHOS-Music`.
3. Its full path will be `/Volumes/MUSICDRIVE/ECHOS-Music`. You need this in Step 6.

*(To use the internal disk instead, make a folder `ECHOS-Music` inside your home folder. Its path is `/Users/YOURNAME/ECHOS-Music`.)*

## Step 3. Install Docker Desktop

Docker runs the two programs ECHOS needs (Navidrome and the ECHOS server) in the background.

1. Go to <https://www.docker.com/products/docker-desktop/> and click **Download for Mac – Apple Silicon**. If your MacBook Air is from before 2020, choose **Intel Chip** instead.
2. Open the downloaded file and drag **Docker** into **Applications**.
3. Open **Docker** from Applications. Accept the terms. You can skip creating an account.
4. In Docker, open **Settings** (the gear icon) → **General** and turn on **Start Docker Desktop when you sign in to your computer**.

Leave Docker open. A whale icon appears in the menu bar at the top of the screen.

## Step 4. Install Tailscale on the Mac and on both iPhones

Tailscale lets your phones reach the Mac privately from anywhere, without putting ECHOS on the public internet.

1. On the Mac, install **Tailscale** from <https://tailscale.com/download/mac>. Open it and sign in. Signing in with Google or Apple is fine.
2. On Andrew's iPhone, install **Tailscale** from the App Store and sign in with the **same account**.
3. For Jade's iPhone, either sign in with the same account, or invite Jade from <https://login.tailscale.com/admin/users> so Jade has a separate login on the same network.
4. On the Tailscale website, open **DNS** (<https://login.tailscale.com/admin/dns>). Make sure **MagicDNS** is on. Scroll down and click **Enable HTTPS**.

## Step 5. Download the ECHOS code

1. Install **GitHub Desktop** from <https://desktop.github.com> and sign in with your GitHub account.
2. Choose **File → Clone Repository…**, select `nextaero27-ops/echos` and click **Clone**.
3. It saves the code to **Documents → GitHub → echos**.

## Step 6. Fill in the settings file

1. Open **Terminal**: press ⌘ Space, type `Terminal` and press Return.
2. Paste each line below and press Return after each:

   ```
   cd ~/Documents/GitHub/echos
   cp .env.example .env
   mkdir -p data/echos data/navidrome
   id -u
   id -g
   ```

   The last two lines print two numbers, usually `501` and `20`. Note them.
3. Open the settings file in TextEdit:

   ```
   open -e .env
   ```

4. Change these lines and leave the rest as they are:
   - `ECHOS_MUSIC_PATH=/Volumes/MUSICDRIVE/ECHOS-Music` (your path from Step 2)
   - `PUID=501` and `PGID=20` (your two numbers)
   - Leave `ECHOS_ND_ADMIN_PASSWORD=change-me` for now. You set it in Step 8.
5. Save with ⌘S and close TextEdit.

## Step 7. Start Navidrome and create your two accounts

1. In Terminal:

   ```
   docker compose up -d navidrome
   ```

   The first time, this downloads Navidrome, which takes a minute or two.
2. In Safari on the Mac, go to <http://localhost:4533>.
3. It asks you to create the first user. Use username **andrew** and choose a password. This account is the administrator.
4. Click the **person icon** at the top right → **Users** → **+ Create**. Enter username **jade**, name **Jade** and a password for Jade. Leave **Is admin** off. Click **Save**.

## Step 8. Start ECHOS

1. Open the settings file again (`open -e .env`), set `ECHOS_ND_ADMIN_PASSWORD=` to Andrew's Navidrome password, then save and close.
2. In Terminal:

   ```
   docker compose up -d --build
   ```

   The first build takes 3–10 minutes.
3. Check that it started:

   ```
   docker compose logs echos
   ```

   You should see `ECHOS listening on :8080` and `Navidrome admin account ready for library scans`. If you see an error instead, copy the whole output and send it to me.

## Step 9. Turn on secure access for your phones

1. In Terminal:

   ```
   /Applications/Tailscale.app/Contents/MacOS/Tailscale serve --bg 8080
   ```

   If it prints a link asking you to enable HTTPS, open the link, approve it, then run the same command again.
2. Get the address:

   ```
   /Applications/Tailscale.app/Contents/MacOS/Tailscale serve status
   ```

   It shows an address like `https://macbook-air.tail1234.ts.net`. That is ECHOS's address.

## Step 10. Put ECHOS on each iPhone

1. Make sure **Tailscale** is switched on in the Tailscale app.
2. Open **Safari** and go to the `https://….ts.net` address from Step 9.
3. Sign in: Andrew signs in as **andrew**, Jade as **jade**, each with their own password.
4. Tap the **Share** button → **Add to Home Screen** → **Add**. ECHOS now has its own icon.
5. Open ECHOS from the icon, tap **Upload Music** and add your first album.

---

## Everyday use

- Keep the Mac plugged in, the lid open and Docker running. After a restart, Docker starts ECHOS again automatically.
- **Getting updates I make:** open GitHub Desktop, click **Fetch origin**, then **Pull origin**. Then run this in Terminal:

  ```
  cd ~/Documents/GitHub/echos && docker compose up -d --build
  ```

- **Backups:** copy your music folder and the `data` folder inside `Documents/GitHub/echos` to a second drive regularly. You can also use Time Machine with Docker quit.
