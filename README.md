# Digital Zoetrope

An interactive 3D Digital Zoetrope web application inspired by Google AI's Nano Banana 3 showcase—featuring a procedural Three.js slotted zoetrope drum, a 2D looping motion previewer, live 12-frame sprite-sheet generation via **`gemini-nano-banana-3`**, and a downloadable 3D-printable & DIY cardstock print kit.

## Features

- **Procedural 3D Zoetrope (Three.js):** 12-slit matte black cylinder with brushed brass trim rings, ivory inner floor, lathe-turned walnut wood pedestal, **Peephole slit-level camera preset**, and **manual drag-to-spin physics** when paused.
- **Studio Light & Theater Dark Modes:** Toggle between warm parchment studio lighting with crisp slit shadows and dramatic overhead theater spotlighting.
- **2D Looping Motion Preview & Share Export:** Switch smoothly between the 3D drum and a centered `1:1` 12-frame animation viewport with an interactive **frame scrubber**, keyboard shortcuts (`Space`, `←`/`→`, `R`, `2`/`3`), and one-click **GIF / WebM** export.
- **7 Built-in 12-Frame Strips:** Launches with `Huss Huss Huss` as the default strip alongside AI-generated vintage etching sheets (`Striding T-Rex`, `Galloping Horse`, `Cresting Waves`) and crisp procedural vector sprite sheets (`Running Fox`, `Hovering Owl`, `Leaping Silhouette`).
- **Live Nano Banana 3 Generation & Remix (`+` Panel):** Prompt `gemini-nano-banana-3` (with `Match Reference / 3D Studio` or vintage presets), remix/refine any strip inline, or drag-and-drop sprite sheets (`4×3`, `6×2`, `12×1`) with a live grid/crop alignment modal. Custom strips persist locally in IndexedDB.
- **3D & DIY Print Kit Exporter:** Generates binary `.stl` meshes (`zoetrope-drum.stl`, `zoetrope-base.stl`), a **1:1 mm tiled A4/Letter SVG** matched to the STL drum circumference, a printable `animation-strip.png`, a cardstock `diy-paper-drum.svg` template, and `README.txt` bundled as a `.zip`.

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **3D & Geometry:** Three.js (`OrbitControls`, `RoomEnvironment`, `STLExporter`)
- **AI Generation:** Google Gemini REST API (`gemini-nano-banana-3`)
- **Packaging & Persistence:** `fflate` (ZIP archive), IndexedDB, `localStorage`

## Local Development

```bash
npm install
npm run dev
```

To build for production:

```bash
npm run build
```

## Using Nano Banana 3

1. Open the top-right filmstrip drawer and click **Settings**.
2. Paste a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) (or set `VITE_GEMINI_API_KEY` in `.env`).
3. Click **`+`** in the drawer, describe an animation (e.g., *"A banana in the desert"*), optionally attach a reference image, and click **Generate**.

## Deploying to Vercel

1. Push this repository to GitHub and import it into [Vercel](https://vercel.com).
2. Vercel auto-detects Vite:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. *(Optional)* Add `VITE_GEMINI_API_KEY` under **Project Settings → Environment Variables** if you want a default key bundled (otherwise visitors can enter their own key in Settings).
