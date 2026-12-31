// Render card preview PNGs from each archive model's preview.glb using
// headless Chromium + the project's own three.js. The PNGs are renders of
// the real LDraw geometry, never illustrations or product photos.
//   node scripts/render-card-previews.mjs
import { writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require(process.env.PUPPETEER_CORE_PATH || "/tmp/figprint-tools/node_modules/puppeteer-core"); }
catch { console.error("puppeteer-core not found; set PUPPETEER_CORE_PATH (npm i puppeteer-core)"); process.exit(1); }

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
import { globSync } from "node:fs";
const CHROME = process.env.CHROME_BIN
  || globSync("/tmp/browsers/chrome-headless-shell/*/chrome-headless-shell-linux64/chrome-headless-shell")[0]
  || "chromium";
if (!CHROME) { console.error("No headless Chromium found; set CHROME_BIN"); process.exit(1); }
const threeUrl = "/three.module.js";
const loaderUrl = "/jsm/loaders/GLTFLoader.js";

const html = `<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;background:linear-gradient(160deg,#ffffff,#e8eff9 58%,#cfdcee)}canvas{display:block}</style>
<script type="importmap">{"imports":{"three":"${threeUrl}"}}</script>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "${loaderUrl}";
const q = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(640, 440); renderer.setPixelRatio(2);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0x91a7c4, 1.75));
const key = new THREE.DirectionalLight(0xffffff, 2.7);
key.position.set(3.5, 6, 6); key.castShadow = true;
key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; scene.add(key);
const fill = new THREE.DirectionalLight(0xdbeafe, 1.05); fill.position.set(-5, 2.5, 4); scene.add(fill);
const rim = new THREE.DirectionalLight(0xfff2c4, 0.9); rim.position.set(-2, 4, -6); scene.add(rim);
const gltf = await new GLTFLoader().loadAsync(q.get("glb"));
const model = gltf.scene;
const box = new THREE.Box3().setFromObject(model);
const center = box.getCenter(new THREE.Vector3());
model.position.sub(center);
model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
const group = new THREE.Group(); group.add(model); scene.add(group);
group.rotation.set(0.03, -0.19, 0);
const h = box.max.y - box.min.y, w = box.max.x - box.min.x;
const ground = new THREE.Mesh(new THREE.CircleGeometry(Math.max(w, h) * 0.62, 64),
  new THREE.ShadowMaterial({ opacity: 0.22 }));
ground.rotation.x = -Math.PI / 2; ground.position.y = -h / 2 - 0.015;
ground.receiveShadow = true; scene.add(ground);
const camera = new THREE.PerspectiveCamera(40, 640 / 440, 0.1, 100);
const fitH = h * 1.3 / (2 * Math.tan(THREE.MathUtils.degToRad(20)));
const fitW = w * 1.32 / (2 * Math.tan(THREE.MathUtils.degToRad(20)) * (640 / 440));
camera.position.set(0, h * 0.04, Math.max(fitH, fitW));
camera.lookAt(0, 0, 0);
renderer.render(scene, camera);
document.title = "rendered";
</script>`;
// Serve page, three.js and GLBs over localhost: module scripts and fetch
// are blocked on file:// URLs.
const modelsDir = join(root, "archive", "models");
const server = createServer((req, res) => {
  const u = new URL(req.url, "http://127.0.0.1");
  try {
    if (u.pathname === "/") { res.setHeader("content-type", "text/html"); return res.end(html); }
    if (u.pathname === "/three.module.js" || u.pathname === "/three.core.js") { res.setHeader("content-type", "text/javascript"); return res.end(readFileSync(join(root, "node_modules/three/build", u.pathname.slice(1)))); }
    if (u.pathname.startsWith("/jsm/")) { res.setHeader("content-type", "text/javascript"); return res.end(readFileSync(join(root, "node_modules/three/examples/jsm", u.pathname.slice(5)))); }
    const m = u.pathname.match(/^\/glb\/([a-z0-9-]+)$/);
    if (m) return res.end(readFileSync(join(modelsDir, m[1], "preview.glb")));
  } catch { /* fall through */ }
  res.statusCode = 404; res.end("not found");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage();
await page.setViewport({ width: 640, height: 440, deviceScaleFactor: 2 });
page.on("console", (m) => console.error("console:", m.text()));
page.on("pageerror", (e) => console.error("page error:", e.message));
for (const slug of readdirSync(modelsDir).sort()) {
  const glb = join(modelsDir, slug, "preview.glb");
  if (!existsSync(glb)) continue;
  await page.goto(`http://127.0.0.1:${port}/?glb=${encodeURIComponent(`/glb/${slug}`)}`, { waitUntil: "load" });
  await page.waitForFunction(() => document.title === "rendered", { timeout: 30000 });
  await page.screenshot({ path: join(modelsDir, slug, "preview.png") });
  console.log(`rendered ${slug}/preview.png`);
}
await browser.close();
server.close();
