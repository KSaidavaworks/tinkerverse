# Tinkerverse — Ahmedabad Class Discovery Directory

A lightweight, static, privacy-first local discovery directory that helps parents in **Ahmedabad, Gujarat** find extracurricular classes and coaching for children across **Satellite, Vastrapur, Bodakdev, Prahlad Nagar, Thaltej, Bopal, South Bopal, and Gota**.

Tinkerverse is strictly discovery-focused: no parent accounts, no online bookings, no payments, no cookies, and no tracking. Parents search or filter and contact academies directly.

## Project Structure

- `index.html` — Search-led homepage and accessible academy details dialog
- `styles.css` — Mobile-first, responsive discovery layout
- `app.js` — Client-side loading, search, category/locality/age filtering, academy-level grouping, exact vs. nearby locality separation, and image placeholder fallback
- `data/listings.json` — Structured directory (`meta`, `organizations` → `branches` → `classes`, per-fact `claims`, and per-organisation `image` metadata)
- `assets/placeholders/` — Category-specific SVG illustrations used when an academy does not have a rights-verified photograph

## Run Locally

Because `app.js` loads `data/listings.json` via `fetch()`, serve the repository root using any static local HTTP server rather than `file://`:

```powershell
# Python 3
python -m http.server 8080
```

Or with Node.js:

```powershell
npx --yes serve .
```

Then open `http://localhost:8080` in your browser.

## Data Model & Adding a Listing

`data/listings.json` uses an **Organisation → Branches → Classes** hierarchy so each academy appears once in search results, while multiple physical branches (and their branch-specific classes) are grouped inside that academy's listing:

- `organizations[]`: `id`, `name`, `website`, `primaryCategory`, `image` (`imageUrl`, `imageSource`, `imageRightsStatus`, `imageAlt`, `imageUpdatedAt`), `branches[]`
- `branches[]`: `id` (unique kebab-case), `branchName`, `locality` (one of the 8 canonical Ahmedabad localities), `address`, `mapsQuery`, `contact` (`phone`, `whatsapp`, `website`, `mapsUrl`), `classes[]`, `claims`, `status` (`"active"` or `"needs_review"`)
- `classes[]`: `title`, `category` (`dance`, `music`, `sports`, `art-craft`, `martial-arts`, `skills-learning`), `subcategories[]`, `summary`, `ageGroups[]` (`"3-5"`, `"6-9"`, `"10-13"`, `"14+"`), `ageLabel`, `scheduleNote`

## Updating Fact-Specific Verification

Verification is tracked per fact inside `claims` on each branch—never as a single blanket badge:

- `existenceAndAddress` — Branch name and physical address
- `contact` — Phone number, WhatsApp link, or website
- `childrenClasses` — Whether the source explicitly confirms classes for children
- `ageRange` — Whether exact child age eligibility is explicitly stated on the source

When verifying or updating a fact:
1. Inspect the primary public source (official academy website or direct confirmation).
2. Set `status` to `"verified"` (or `"unverified"` if unconfirmed—never guess age ranges or schedules).
3. Record `source`, `sourceUrl`, and `checkedAt` (`YYYY-MM-DD`).

## Privacy

- No user accounts, login prompts, or child profiles
- No cookies, `localStorage`/`sessionStorage` profiling, or third-party analytics scripts
- Outbound links include `rel="noopener noreferrer"` and `referrerpolicy="no-referrer"`

## Deploy

No build step is required. Any static host can serve the repository root (`/`):

- **Cloudflare Pages:** Connect the GitHub repository, leave the build command empty, and set build output directory to `/`.
- **GitHub Pages:** Enable Pages from the `main` branch root (`/`).
