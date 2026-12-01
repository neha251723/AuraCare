# AuraCare — Women's Wellness Companion

AuraCare is a full-stack educational wellness chatbot starter project.

- **Frontend:** React + Vite
- **Backend:** Python + FastAPI
- **AI:** Optional Google Gemini REST API integration (key stays on the backend)
- **Privacy:** Chat messages are processed in memory and are not saved to a database.

> **Important:** AuraCare is not a medical service. It cannot diagnose conditions, prescribe medicines, or replace a qualified doctor, gynaecologist, counsellor, or emergency service. It provides general educational information and encourages appropriate professional care.

## 1. Project structure

```text
AuraCare/
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── styles.css
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── .env.example
├── backend/
│   ├── main.py
│   ├── requirements.txt
│   └── .env.example
├── .gitignore
└── README.md
```

## 2. Requirements

Install:
- Node.js 20 or newer
- Python 3.10 or newer
- Git (optional, for pushing to GitHub)

## 3. Run the backend locally

Open a terminal in `AuraCare/backend`:

### Windows PowerShell

```powershell
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Open `backend/.env` and optionally add your Gemini API key:

```env
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.5-flash
FRONTEND_ORIGIN=http://localhost:5173
```

If you leave `GEMINI_API_KEY` blank, the app still runs in **demo mode** with carefully scoped educational responses.

Start the API:

```powershell
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

API documentation: http://127.0.0.1:8000/docs

### macOS / Linux

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

## 4. Run the React frontend

Open a second terminal in `AuraCare/frontend`:

```bash
npm install
```

Copy `.env.example` to `.env` and keep the local API URL:

```env
VITE_API_URL=http://127.0.0.1:8000
```

Start React:

```bash
npm run dev
```

Open the local URL printed by Vite (normally http://localhost:5173).

## 5. Configure Gemini (optional)

1. Create an API key in Google AI Studio.
2. Put it in `backend/.env` as `GEMINI_API_KEY`.
3. Restart the backend.

**Never put the Gemini key in `frontend/.env`, React code, GitHub, or any variable beginning with `VITE_`.** Frontend variables are public in the browser bundle.

The backend sends a restrictive system instruction with every request. It asks the model to provide general education only, avoid diagnosis and prescriptions, flag urgent symptoms, and encourage professional care. AI output can still be wrong; review and test it before real users rely on it.

## 6. Deploy

### Frontend: Vercel (simplest) or GitHub Pages

For Vercel:
1. Push this project to your GitHub repository.
2. Import the repository into Vercel.
3. Set **Root Directory** to `frontend`.
4. Add environment variable `VITE_API_URL` with your deployed backend URL, e.g. `https://your-api.onrender.com`.
5. Deploy.

For GitHub Pages, configure the `base` setting in `frontend/vite.config.js` to your repository name (for example `/auracare/`) and use a GitHub Actions workflow to build and publish `frontend/dist`. GitHub Pages only hosts static frontend files; it cannot run FastAPI.

### Backend: Render

1. Push the project to GitHub.
2. In Render, create a new **Web Service** from the repository.
3. Set **Root Directory** to `backend`.
4. Build command: `pip install -r requirements.txt`
5. Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
6. Add environment variables:
   - `GEMINI_API_KEY` (optional)
   - `GEMINI_MODEL` = `gemini-2.5-flash`
   - `FRONTEND_ORIGIN` = your deployed frontend URL (trailing slash is ignored)
   - `RATE_LIMIT_PER_MINUTE` = `20` (optional)
7. Deploy and copy the service URL into the frontend's `VITE_API_URL`, then redeploy the frontend.

Render free services may sleep when idle and take time to wake up. Check the current hosting provider's pricing and limits before launch.

## 7. Before real-world launch

This is a starter implementation, not a clinically validated product. Before inviting users:
- Have the content and safety behaviour reviewed by qualified clinicians.
- Add a clear privacy policy and terms of use.
- Decide how you will handle minors, consent, data retention, deletion requests, and local health-data laws.
- Add rate limiting, abuse protection, monitoring, and a tested incident-response process.
- Test urgent-symptom and crisis flows with qualified reviewers.
- Do not collect names, addresses, exact birth dates, medical records, or other identifying details unless there is a reviewed need and appropriate safeguards.
- Do not market it as a replacement for a doctor or as a diagnostic tool.

## 8. Current features

- Responsive landing page and chat workspace
- Topic shortcuts for periods, emotional wellbeing, physical health, and cycle education
- Chat API with Gemini integration or demo fallback
- Urgent-symptom escalation message
- No database and no server-side chat transcript storage
- Loading states, error handling, clear medical disclaimer
- Per-IP rate limiting on the chat endpoint (urgent-symptom replies are never limited)
- Dark mode that follows your system setting and is remembered
- Escape closes the chat; failed messages are restored to the input box

## 10. Changelog (v1.1)

- **Fixed:** AI mode never worked. The UI greeting was sent as the first history turn, which Gemini rejects, so every reply silently fell back to demo mode. History is now normalised (starts with a user turn, alternating roles).
- **Fixed:** Gemini key was sent in the URL query string; it now goes in the `x-goog-api-key` header.
- **Fixed:** CORS failed if `FRONTEND_ORIGIN` had a trailing slash.
- **Fixed:** Urgent detection missed curly apostrophes ("can’t breathe") and several phrases; expanded the list.
- **Fixed:** chat input font was under 16px, which makes iOS Safari zoom the page on focus; tiny chat text enlarged.
- **Fixed:** page background stayed light in dark mode on overscroll; horizontal scroll on mobile.
- **Improved:** demo replies (greetings, more topics, topic-aware fallback), a visible "Demo mode" banner, request timeout for sleeping free hosts, clearer error messages, default model updated to `gemini-2.5-flash`.

## 9. GitHub

From the project root:

```bash
git init
git add .
git commit -m "Build AuraCare wellness companion"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
git push -u origin main
```

Replace the remote URL with your own GitHub repository URL.
