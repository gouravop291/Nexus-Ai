  });

  if (compact) {
    return (
      <div className={`inline-flex items-baseline gap-1 font-mono font-bold text-emerald-400 ${className}`}>
        <span>{hours}:{minutes}</span>
        <span className="text-xs text-emerald-300/80">{seconds}</span>
        <span className="text-xs text-amber-400 ml-0.5">{ampm}</span>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex flex-col items-center justify-center ${className}`}
    >
      <div className="flex items-baseline gap-1 font-mono tracking-wider">
        <span className="text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-emerald-300 via-cyan-300 to-emerald-400 drop-shadow-[0_0_12px_rgba(16,185,129,0.45)]">
          {hours}:{minutes}
        </span>
        <span className="text-xl font-bold text-cyan-400 animate-pulse">
          :{seconds}
        </span>
        <span className="ml-1.5 px-2 py-0.5 text-xs font-bold rounded-md bg-emerald-500/15 border border-emerald-500/30 text-amber-300">
          {ampm}
        </span>
      </div>
      {showDate && (
        <div className="mt-1 text-xs font-medium tracking-wide text-slate-400 uppercase">
          {dateStr}
        </div>
      )}
    </motion.div>
  );
}

export default DigitalClock;
EOF

npm run build && npx vercel --prod
cd ~/ms-trading-attendance && cat << 'EOF' >> src/components/DigitalClock.tsx

export function LiveDate({ className = "" }: { className?: string }) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  const dateStr = now.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return <span className={className}>{dateStr}</span>;
}
EOF

npm run build && npx vercel --prod
cd ~/ms-trading-attendance && claude --dangerously-skip-permissions
cd ~/ms-trading-attendance && node -e "import('vite').then(({build}) => build()).catch(e => { console.error(e); console.error(e.errors || e.cause); process.exit(1); })"
cd ~/ms-trading-attendance && cat vite.config.ts
cd ~/ms-trading-attendance && cat << 'EOF' > vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
});
EOF

mkdir -p public && cat << 'EOF' > public/manifest.json
{
  "name": "MS Trading Company - Attendance & Payroll",
  "short_name": "MS Attendance",
  "description": "Biometric Fingerprint & Face ID Attendance + Payroll System",
  "theme_color": "#064e3b",
  "background_color": "#020617",
  "display": "standalone",
  "orientation": "portrait-primary",
  "scope": "/",
  "start_url": "/",
  "icons": [
    {
      "src": "/apple-touch-icon.png",
      "sizes": "180x180",
      "type": "image/png"
    }
  ]
}
EOF

node -e '
const fs = require("fs");
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
pkg.scripts.build = "vite build";
fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2));
let html = fs.readFileSync("index.html", "utf8");
if (!html.includes("manifest.json")) {
  html = html.replace("</head>", `  <link rel="manifest" href="/manifest.json" />\n  <meta name="theme-color" content="#064e3b" />\n</head>`);
  fs.writeFileSync("index.html", html);
}
' && npm run build
cd ~/ms-trading-attendance && npm install -D @tailwindcss/postcss && rm -f postcss.config.js postcss.config.cjs postcss.config.mjs && cat << 'EOF' > postcss.config.mjs
export default {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};
EOF

npm run build
cd ~/ms-trading-attendance && node -e '
const fs = require("fs");
let css = fs.readFileSync("src/index.css", "utf8");
css = css.replace(/@tailwind\s+(base|components|utilities);?\s*/g, "");
if (!css.includes("@import \"tailwindcss\"") && !css.includes("@import \x27tailwindcss\x27")) {
  css = `@import "tailwindcss";\n\n` + css;
}
fs.writeFileSync("src/index.css", css);
console.log("Updated src/index.css to Tailwind v4 syntax!");
' && npm run build
cd ~/ms-trading-attendance && node -e '
const fs = require("fs");
let u = fs.readFileSync("src/lib/utils.ts", "utf8");
const needed = ["format", "parseISO", "addDays", "startOfMonth", "endOfMonth", "eachDayOfInterval", "getDay", "isWeekend"];
const missing = needed.filter(fn => !new RegExp(`\\b${fn}\\b`).test(u));
if (missing.length) {
  u += `\nexport { ${missing.join(", ")} } from "date-fns";\n`;
  fs.writeFileSync("src/lib/utils.ts", u);
  console.log("Exported from date-fns:", missing.join(", "));
} else {
  console.log("All date-fns helpers already present.");
}
' && npm run build
cd ~/ms-trading-attendance && node -e '
const fs = require("fs");
let u = fs.readFileSync("src/lib/utils.ts", "utf8");
const needed = ["format", "parseISO", "addDays", "startOfMonth", "endOfMonth", "eachDayOfInterval", "getDay", "isWeekend"];
const missingExports = needed.filter(fn => !new RegExp(`export\\s+(?:\\{[^}]*\\b${fn}\\b[^}]*\\}|(?:const|function)\\s+${fn}\\b)`).test(u));
if (missingExports.length) {
  u += `\nexport { ${missingExports.join(", ")} } from "date-fns";\n`;
  fs.writeFileSync("src/lib/utils.ts", u);
  console.log("Re-exported:", missingExports.join(", "));
}
' && npm run build
cd ~/ms-trading-attendance && node -e '
const fs = require("fs");

// 1. Fix value-imported TS types from "idb" in src/lib/db.ts
let db = fs.readFileSync("src/lib/db.ts", "utf8");
db = db.replace(
  /import\s*\{\s*openDB,\s*DBSchema,\s*IDBPDatabase\s*\}\s*from\s*["\x27]idb["\x27];?/,
  `import { openDB } from "idb";\nimport type { DBSchema, IDBPDatabase } from "idb";`
);
fs.writeFileSync("src/lib/db.ts", db);

// 2. Add calculateWorkedMinutes to src/lib/utils.ts if missing
let utils = fs.readFileSync("src/lib/utils.ts", "utf8");
if (!/export\s+(?:function|const)\s+calculateWorkedMinutes\b/.test(utils)) {
  utils += `\nexport function calculateWorkedMinutes(punchIn: string, punchOut?: string): number {
  if (!punchIn || !punchOut) return 0;
  const [inH, inM] = punchIn.split(":").map(Number);
  const [outH, outM] = punchOut.split(":").map(Number);
  if (isNaN(inH) || isNaN(inM) || isNaN(outH) || isNaN(outM)) return 0;
  return Math.max(0, (outH * 60 + outM) - (inH * 60 + inM));
}\n`;
  fs.writeFileSync("src/lib/utils.ts", utils);
}

// 3. Move useEffect from "framer-motion" to "react" in src/components/AnimatedCounter.tsx
let ac = fs.readFileSync("src/components/AnimatedCounter.tsx", "utf8");
ac = ac.replace(
  /import\s*\{\s*useMotionValue,\s*useSpring,\s*useEffect\s*\}\s*from\s*["\x27]framer-motion["\x27];?/,
  `import { useEffect } from "react";\nimport { useMotionValue, useSpring } from "framer-motion";`
);
fs.writeFileSync("src/components/AnimatedCounter.tsx", ac);

console.log("Patched db.ts, utils.ts, and AnimatedCounter.tsx!");
' && npm run build
cd ~/ms-trading-attendance && npm run preview -- --host
curl --request GET   --url https://api.fpjs.io/v4/events/{event_id}   --header 'Authorization: Bearer <token>'
grep -q "freellmapi" ~/.bashrc || cat << 'EOF' >> ~/.bashrc
if ! curl -s http://127.0.0.1:3001/health >/dev/null 2>&1; then
  nohup bash -c 'cd ~/freellmapi && npm run dev' > ~/freellmapi.log 2>&1 &
fi
EOF

source ~/.bashrc
cd ~/freellmapi && npm run dev
pkg update -y && for p in hollywood cmatrix btop neofetch cava pipes.sh libcaca asciiquarium nyancat sl tty-clock figlet toilet ruby cowsay fortune vitetris moon-buggy python w3m curl; do pkg install -y "$p"; done && gem install lolcat && pip install yt-dlp
cd ~/lord-shorts && claude --dangerously-skip-permissions
pkg update -y && pkg install -y ffmpeg imagemagick python-pillow && pip install moviepy edge-tts requests
claude
claude --dangerously-skip-permissions
cp -rf ~/storage/downloads/"dine3d-restaurant-v3"/dine3d-restaurant/* ~/dine3d-restaurant/
cd ~/dine3d-restaurant
git add .
git commit -m "Upgrade Dine3D v3: separate role sites, green success overlay & 10 features"
git push origin main
vercel --prod
cd ~/dine3d-restaurant
printf "AIzaSyBFUnf9ganigQDJZFUrfTU3kLT56_ZEASU" | vercel env add VITE_FIREBASE_API_KEY production
printf "d-food-ecdbc.firebaseapp.com" | vercel env add VITE_FIREBASE_AUTH_DOMAIN production
printf "https://d-food-ecdbc-default-rtdb.firebaseio.com" | vercel env add VITE_FIREBASE_DATABASE_URL production
printf "d-food-ecdbc" | vercel env add VITE_FIREBASE_PROJECT_ID production
printf "d-food-ecdbc.firebasestorage.app" | vercel env add VITE_FIREBASE_STORAGE_BUCKET production
printf "408190342738" | vercel env add VITE_FIREBASE_MESSAGING_SENDER_ID production
printf "1:408190342738:web:f26324c7e5ea4b7881f18b" | vercel env add VITE_FIREBASE_APP_ID production
vercel --prod
rm -rf ~/dine3d-v6-tmp && mkdir -p ~/dine3d-v6-tmp
unzip -o "$HOME/storage/downloads/dine3d-restaurant-v6.zip" -d ~/dine3d-v6-tmp
cp -rf ~/dine3d-v6-tmp/dine3d-restaurant/* ~/dine3d-restaurant/
rm -rf ~/dine3d-v6-tmp
cd ~/dine3d-restaurant
git add -A
git commit -m "Dine3D v6: 5% off game targets, P&L, partial pay, comp log, jukebox, photo wall, Wi-Fi QR"
git push origin main
vercel --prod
cd ~/dine3d-restaurant
vercel env ls
printf "AIzaSyBFUnf9ganigQDJZFUrfTU3kLT56_ZEASU" | vercel env add VITE_FIREBASE_API_KEY production
printf "https://d-food-ecdbc-default-rtdb.firebaseio.com" | vercel env add VITE_FIREBASE_DATABASE_URL production
printf "d-food-ecdbc" | vercel env add VITE_FIREBASE_PROJECT_ID production
vercel --prod
rm -rf ~/dine3d-v6-tmp && mkdir -p ~/dine3d-v6-tmp
unzip -o "$HOME/storage/downloads/dine3d-restaurant-v6-fixed.zip" -d ~/dine3d-v6-tmp
cp -rf ~/dine3d-v6-tmp/dine3d-restaurant/* ~/dine3d-restaurant/
rm -rf ~/dine3d-v6-tmp
cd ~/dine3d-restaurant
npm run build
git add -A
git commit -m "Fix v6 build (Reserve Modal) and Firebase undefined stripping"
git push origin main
vercel --prod
cd ~/dine3d-restaurant
python3 - << 'EOF'
p = "src/components/CustomerMenuView.tsx"
s = open(p).read()
s = s.replace(
    '                  ) : (\n                    <div className="rounded-xl border border-slate-700/80 bg-[#0C0F14] p-3 space-y-2.5 text-xs">',
    '                  ) : (\n                    <>\n                    <div className="rounded-xl border border-slate-700/80 bg-[#0C0F14] p-3 space-y-2.5 text-xs">',
    1
)
s = s.replace(
    '                      Done Eating? Send Final Bill to Cashier →\n                    </button>\n                  )}',
    '                      Done Eating? Send Final Bill to Cashier →\n                    </button>\n                    </>\n                  )}',
    1
)
open(p, "w").write(s)
print("Fixed!")
EOF

npm run build
git add -A
git commit -m "Fix JSX fragment in CustomerMenuView"
git push origin main
vercel login
cd ~/dine3d-restaurant
vercel --prod
cd ~/dine3d-restaurant
for v in VITE_FIREBASE_API_KEY VITE_FIREBASE_AUTH_DOMAIN VITE_FIREBASE_DATABASE_URL VITE_FIREBASE_PROJECT_ID VITE_FIREBASE_STORAGE_BUCKET VITE_FIREBASE_MESSAGING_SENDER_ID VITE_FIREBASE_APP_ID; do   vercel env rm "$v" production -y 2>/dev/null || true; done
printf "AIzaSyBFUnf9ganigQDJZFUrfTU3kLT56_ZEASU" | vercel env add VITE_FIREBASE_API_KEY production
printf "d-food-ecdbc.firebaseapp.com" | vercel env add VITE_FIREBASE_AUTH_DOMAIN production
printf "https://d-food-ecdbc-default-rtdb.firebaseio.com" | vercel env add VITE_FIREBASE_DATABASE_URL production
printf "d-food-ecdbc" | vercel env add VITE_FIREBASE_PROJECT_ID production
printf "d-food-ecdbc.firebasestorage.app" | vercel env add VITE_FIREBASE_STORAGE_BUCKET production
printf "408190342738" | vercel env add VITE_FIREBASE_MESSAGING_SENDER_ID production
printf "1:408190342738:web:f26324c7e5ea4b7881f18b" | vercel env add VITE_FIREBASE_APP_ID production
vercel --prod
cd ~/dine3d-restaurant
vercel env ls
curl -s -X PUT -d '{"ok":true}' "https://d-food-ecdbc-default-rtdb.firebaseio.com/test.json"
echo ""
cd ~/dine3d-restaurant
python3 - << 'EOF'
p = "src/services/syncService.ts"
s = open(p).read()

if "function stripUndefined" not in s:
    s = s.replace(
        "function firebaseList",
        "function stripUndefined<T>(v: T): T { return JSON.parse(JSON.stringify(v)) as T; }\n\nfunction firebaseList",
        1
    )
    s = s.replace("void set(rootRef, this.state);", "void set(rootRef, stripUndefined(this.state)).catch(() => {});")
    s = s.replace("void set(ref(this.db, FB_ROOT), next).catch(() => {", "void set(ref(this.db, FB_ROOT), stripUndefined(next)).catch(() => {")

old_cfg = """  const dbUrl = import.meta.env.VITE_FIREBASE_DATABASE_URL as string | undefined;
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
  if (!dbUrl || !apiKey || !projectId) return null;"""

new_cfg = """  const dbUrl = (import.meta.env.VITE_FIREBASE_DATABASE_URL as string | undefined) || 'https://d-food-ecdbc-default-rtdb.firebaseio.com';
  const apiKey = (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined) || 'AIzaSyBFUnf9ganigQDJZFUrfTU3kLT56_ZEASU';
  const projectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) || 'd-food-ecdbc';"""

assert old_cfg in s, "Config block not matched"
s = s.replace(old_cfg, new_cfg, 1)
open(p, "w").write(s)
print("Patched Firebase LIVE config + stripUndefined!")
EOF

curl -s -X DELETE "https://d-food-ecdbc-default-rtdb.firebaseio.com/test.json" > /dev/null
npm run build
git add -A
git commit -m "Force LIVE Firebase RTDB config for d-food-ecdbc"
git push origin main
vercel --prod
cd ~/dine3d-restaurant
python3 - << 'EOF'
p = "src/services/syncService.ts"
s = open(p).read()

s = s.replace(
    "    menu: Array.isArray(raw.menu) && raw.menu.length > 0 ? raw.menu : base.menu,",
    """    menu: Array.isArray(raw.menu) && raw.menu.length > 0
      ? raw.menu.filter(Boolean).map((m) => ({
          ...m,
          layerNames: Array.isArray(m.layerNames) ? m.layerNames : [],
          customizations: Array.isArray(m.customizations) ? m.customizations : [],
          dietaryTags: Array.isArray(m.dietaryTags) ? m.dietaryTags : [],
          allergens: Array.isArray(m.allergens) ? m.allergens : [],
          recipe: Array.isArray(m.recipe) ? m.recipe : [],
        }))
      : base.menu,""",
    1
)

s = s.replace(
    "    orders: Array.isArray(raw.orders) ? raw.orders : [],",
    """    orders: Array.isArray(raw.orders)
      ? raw.orders.filter(Boolean).map((o) => ({
          ...o,
          items: Array.isArray(o.items)
            ? o.items.filter(Boolean).map((i) => ({
                ...i,
                selectedCustomizations: Array.isArray(i.selectedCustomizations) ? i.selectedCustomizations : [],
              }))
            : [],
        }))
      : [],""",
    1
)

s = s.replace(
    """    bills: Array.isArray(raw.bills)
      ? raw.bills.map((b) => ({
          ...b,
          tipAmount: b.tipAmount ?? 0,
          discountAmount: b.discountAmount ?? 0,
          billRequested: b.billRequested ?? false,
        }))
      : [],""",
    """    bills: Array.isArray(raw.bills)
      ? raw.bills.filter(Boolean).map((b) => ({
          ...b,
          orderIds: Array.isArray(b.orderIds) ? b.orderIds : [],
          items: Array.isArray(b.items)
            ? b.items.filter(Boolean).map((i) => ({
                ...i,
                selectedCustomizations: Array.isArray(i.selectedCustomizations) ? i.selectedCustomizations : [],
              }))
            : [],
          partialPayments: Array.isArray(b.partialPayments) ? b.partialPayments : [],
          tipAmount: b.tipAmount ?? 0,
          discountAmount: b.discountAmount ?? 0,
          billRequested: b.billRequested ?? false,
        }))
      : [],""",
    1
)

s = s.replace(
    "    groupCarts: raw.groupCarts && typeof raw.groupCarts === 'object' ? raw.groupCarts : {},",
    """    groupCarts: raw.groupCarts && typeof raw.groupCarts === 'object'
      ? Object.fromEntries(
          Object.entries(raw.groupCarts).map(([k, list]) => [
            k,
            Array.isArray(list)
              ? list.filter(Boolean).map((ci) => ({
                  ...ci,
                  selectedCustomizations: Array.isArray(ci.selectedCustomizations) ? ci.selectedCustomizations : [],
                }))
              : [],
          ])
        )
      : {},""",
    1
)

open(p, "w").write(s)
print("Patched nested array safety!")
EOF

npm run build
git add -A
git commit -m "Fix Firebase empty-array undefined crash"
git push origin main
vercel --prod
cp ~/storage/downloads/crickcut-ai-studio-v4.zip ~/
unzip -o ~/crickcut-ai-studio-v4.zip -d ~/
cd ~/crickcut-ai-studio
npm run build && git add . && git commit -m "v4: fix upload picker, AudioContext dispose bug, and sound playback" && git push && vercel --prod
cd ~/crickcut-ai-studio
python3 - << 'EOF'
from pathlib import Path
p = Path("src/App.tsx")
s = p.read_text(encoding="utf-8")
old = """        void videoRef.current.play().catch(() => {
          notify('Tap Play again to allow mobile media playback.', 'warning');
          setIsPlaying(false);
        });"""
new = """        const vid = videoRef.current;
        if (vid.readyState === 0) vid.load();
        void vid.play().catch((err: unknown) => {
          // Fallback: retry muted so Android Chrome always starts video frames
          vid.muted = true;
          void vid.play().then(() => {
            notify('Video playing muted — tap the Sound icon to unmute.', 'info');
          }).catch((err2: unknown) => {
            const msg = err2 instanceof Error ? `${err2.name}: ${err2.message}` : (err instanceof Error ? err.name : 'Unsupported codec');
            notify(`Playback blocked (${msg}). Try an H.264 MP4 clip.`, 'error');
            setIsPlaying(false);
          });
        });"""
assert old in s, "Block not found"
p.write_text(s.replace(old, new, 1), encoding="utf-8")
print("Patched src/App.tsx")
EOF

npm run build && git add . && git commit -m "fix: muted play fallback and real playback error message" && git push && vercel --prod
set -e
# 1. Locate roombreach-ar.zip (Downloads or current folder)
ZIP_PATH="$HOME/storage/downloads/roombreach-ar.zip"
[ -f "./roombreach-ar.zip" ] && ZIP_PATH="./roombreach-ar.zip"
if [ ! -f "$ZIP_PATH" ]; then   echo "roombreach-ar.zip not found. Run 'termux-setup-storage' or move the zip to ~/storage/downloads/";   exit 1; fi
# 2. Unzip cleanly into ~/roombreach-ar
rm -rf "$HOME/roombreach-ar"
unzip -q "$ZIP_PATH" -d "$HOME"
cd "$HOME/roombreach-ar"
# 3. Install dependencies and verify production build
npm install
termux-setup-storage
rm -f ~/storage/downloads/.pending-*
y
find ~/storage/shared -iname ".pending-*" -exec ls -lh {} + 2>/dev/null
termux-setup-storage
find ~/storage/shared -iname ".pending-*" -exec ls -lh {} + 2>/dev/null
find ~/storage/shared -iname ".pending-*.mkv" -o -iname ".pending-*.zip" -delete
find ~/storage/shared -iname ".pending-*" -exec du -ch {} + 2>/dev/null | tail -n 20
find ~/storage/shared -type f -exec du -h {} + 2>/dev/null | sort -hr | head -n 20
ls -la /sdcard
du -sh /sdcard/* 2>&1 | sort -hr | head -n 15
set -e
REPO_NAME="kiranascan-aashirwad"
SHOP_ID="aashirwad-kirana"
ZIP_FILE="$HOME/storage/downloads/kiranascan-aashirwad.zip"
[ -f "$ZIP_FILE" ] || ZIP_FILE="$HOME/downloads/kiranascan-aashirwad.zip"
if [ ! -f "$ZIP_FILE" ]; then   echo "Zip file not found at $ZIP_FILE";   exit 1; fi
# 1. Unzip into ~/kiranascan-aashirwad
rm -rf "$HOME/$REPO_NAME"
unzip -o "$ZIP_FILE" -d "$HOME"
cd "$HOME/$REPO_NAME"
# Keep .env out of GitHub (Vercel gets the env vars automatically below)
grep -qxF '.env' .gitignore || echo '.env' >> .gitignore
# 2. Install dependencies & verify production build
npm install
set -e
REPO_NAME="kiranascan-aashirwad"
SHOP_ID="aashirwad-kirana"
ZIP_FILE="$HOME/storage/downloads/kiranascan-aashirwad.zip"
[ -f "$ZIP_FILE" ] || ZIP_FILE="$HOME/downloads/kiranascan-aashirwad.zip"
if [ ! -f "$ZIP_FILE" ]; then   echo "Zip file not found at $ZIP_FILE";   exit 1; fi
# 1. Unzip into ~/kiranascan-aashirwad
rm -rf "$HOME/$REPO_NAME"
unzip -o "$ZIP_FILE" -d "$HOME"
cd "$HOME/$REPO_NAME"
# Keep .env out of GitHub (Vercel gets the env vars automatically below)
grep -qxF '.env' .gitignore || echo '.env' >> .gitignore
# 2. Install dependencies & verify production build
npm install
set -e
REPO_NAME="kiranascan-aashirwad"
SHOP_ID="aashirwad-kirana"
ZIP_FILE="$HOME/storage/downloads/kiranascan-aashirwad.zip"
[ -f "$ZIP_FILE" ] || ZIP_FILE="$HOME/downloads/kiranascan-aashirwad.zip"
if [ ! -f "$ZIP_FILE" ]; then   echo "Zip file not found at $ZIP_FILE";   exit 1; fi
# 1. Unzip cleanly (uses unzip or python3 fallback)
rm -rf "$HOME/$REPO_NAME"
if command -v unzip >/dev/null 2>&1; then   unzip -o "$ZIP_FILE" -d "$HOME"; else   python3 -m zipfile -e "$ZIP_FILE" "$HOME"; fi
cd "$HOME/$REPO_NAME"
grep -qxF '.env' .gitignore || echo '.env' >> .gitignore
# 2. Install & verify build
npm install
