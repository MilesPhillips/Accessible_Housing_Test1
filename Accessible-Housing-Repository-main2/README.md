# Accessible Living Assistant (Chrome Extension)

A comprehensive suite of tools designed to enhance accessibility in housing, combining housing report saving, address normalization, and form scanning.

## Tools Included:

### 1. Housing Report Saver
Capture housing listing information (address, description) from real estate/rental sites, along with detailed accessibility flags. Save and load these reports to/from a Google Firestore database.

### 2. Address Normalizer
Normalize messy, abbreviated, or handwritten addresses into clean, standardized formats using Gemini AI. Provides various output formats (USPS, multi-line, one-line, CSV) and can be triggered by typing/pasting or by right-clicking selected text on a webpage.

### 3. Form Scanner
Scan handwritten or printed forms from an image using Gemini Vision AI. Extracts all field data, allowing users to review and correct any errors before copying the data as text or JSON.

## For users installing from GitHub

1. **Clone** this repo (or download ZIP and extract).

2. **Install & build** (Node.js required):
   ```bash
   npm install
   npm run build
   ```
   This generates **`popup.bundle.js`** from `popup.js`.

3. **API Key Configuration**  
   For the **Address Normalizer** and **Form Scanner**, you will need a Gemini API key. Obtain one from [https://aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey). Enter your API key in the respective tool's "API Key Settings" section within the extension's popup.  
   For the **Housing Report Saver**, put your Firebase web app values in `popup.js` → `FIRESTORE_PROJECT_ID` and `FIRESTORE_DATABASE_ID`. If this is a **public** repo, do **not** commit real keys; use a private fork or local-only changes, or refactor to build-time env vars.

4. **Load in Chrome**
   - Open `chrome://extensions`
   - Enable **Developer mode**
   - **Load unpacked** → select this project folder

5. **Reload after changes**  
   After editing `popup.js` or `manifest.json`, run `npm run build`, then click **Reload** on the extension card.

## What to commit to GitHub

| Include | Skip |
|--------|------|
| `manifest.json`, `popup.html`, `popup.js`, `package.json`, `package-lock.json`, `background.js`, `popup.css` | `node_modules/` |
| This `README.md`, `.gitignore`, `icon48.png`, `icon128.png` | Secrets (Firebase/Gemini keys in public repos) |

You **may** commit `popup.bundle.js` so others can skip `npm run build` — then document that in the README. If you ignore it in git, everyone must run the build step once.

## Security note (public GitHub)

Firebase `apiKey` and Gemini API keys are not “secrets” in the same way as a server key, but you should still use **Firestore Security Rules** and restrict **Authorized domains**. Consider replacing committed config with placeholders and documenting setup in README.

## License

Add a `LICENSE` file if you want others to reuse the project clearly.