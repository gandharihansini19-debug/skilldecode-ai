# SkillDecode AI

> **Understand the Job. Discover Your Skills. Build Your Future.**

**SkillDecode AI** is a modern, AI-powered career copilot web application built for college students. Students can paste any job or internship description and receive a plain-English role breakdown, categorized technical and soft skills, eligibility qualifications, prioritized learning focus areas, a beginner-friendly phase-by-phase learning roadmap with mini-projects, and an interactive progress checklist persisted locally.

---

## Features

- **Dashboard Overview**: Displays KPI statistics (total analyses, skills identified, completed learning tasks) and a Recent Analyses list with per-job progress bars.
- **Job Description Analyzer**: Large input editor with character counter, quick sample job descriptions (Full-Stack Intern, Data Science Intern, Frontend Developer), input validation, and animated AI loading feedback.
- **Real Google Gemini AI Integration**:
  - **Role Explanation**: Job title, company name, experience level, plain-English summary, and main responsibilities.
  - **Technical Skills**: Categorized into Programming Languages, Frameworks, Databases, and Tools with simple explanations.
  - **Soft Skills**: Extracted workplace skills with explanations of why each matters for the role.
  - **Qualifications**: Education, experience, certifications, and eligibility requirements.
  - **Skill Priority**: Grouped into *Must Learn First*, *Important*, and *Additional / Optional*.
- **Personalized Learning Roadmap**: Beginner-friendly phases with estimated durations, jargon-free explanations, and practical mini-project ideas.
- **Interactive Learning Checklist**: Check off skills dynamically, filter by status or priority, track completion percentage with live progress bars/rings, and persist progress in `localStorage` across page refreshes.
- **Results Dashboard & PDF Export**: Visual SVG skill distribution chart, priority breakdown bars, and a print-ready stylesheet for saving any decoded report as a PDF (`Print / Save as PDF`).

---

## Project Structure

```text
ai skill decoder/
├── public/
│   ├── css/
│   │   └── styles.css          # Dark navy & purple/blue SaaS theme + print styles
│   ├── js/
│   │   ├── app.js              # SPA navigation, API integration, views & checklist logic
│   │   ├── charts.js           # SVG skill distribution donut & priority bar charts
│   │   ├── samples.js          # Sample job & internship descriptions for testing
│   │   └── storage.js          # localStorage persistence & dashboard metrics helpers
│   └── index.html              # Responsive sidebar dashboard UI
├── server/
│   ├── geminiService.js        # Google Gemini API client, JSON parsing & error mapping
│   ├── schema.js               # Structured JSON response schema & career mentor prompt
│   └── validator.js            # Strict validation & normalization of Gemini output
├── tests/
│   └── app.test.js             # Unit & HTTP integration tests (node --test)
├── .env.example                # Environment variable template
├── .gitignore
├── package.json
├── render.yaml                 # Render Web Service Blueprint configuration
├── README.md
└── server.js                   # Express server serving API endpoints & static frontend
```

---

## How to Get a Gemini API Key (Google AI Studio)

1. Visit **Google AI Studio**: [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)
2. Sign in with your Google account.
3. Click **Create API Key** (select or create a Google Cloud project if prompted).
4. Copy the generated API key.
5. Keep this key private — never commit `.env` or place the key in frontend JavaScript.

---

## Local Setup & Installation

### Prerequisites
- **Node.js** v18 or higher (tested with Node.js v22)
- **npm**

### Steps

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Create a `.env` file in the project root by copying `.env.example`:
   ```bash
   cp .env.example .env
   ```
   *(On Windows PowerShell: `Copy-Item .env.example .env`)*

   Open `.env` and set your API key:
   ```env
   GEMINI_API_KEY=your_actual_gemini_api_key
   GEMINI_MODEL=gemini-3.1-flash-lite
   GEMINI_TIMEOUT_MS=30000
   PORT=3000
   ```

3. **Start the application**:
   ```bash
   npm start
   ```

4. **Open in your browser**:
   Visit [http://localhost:3000](http://localhost:3000)

---

## Deploying to Render (Public HTTPS URL)

### Option A: Deploy via GitHub + Render Web Service (Recommended)

1. **Push your code to GitHub** (ensure `.env` is **not** committed — it is excluded by `.gitignore`):
   ```bash
   git init
   git add .
   git status   # Confirm .env is NOT listed
   git commit -m "Prepare SkillDecode AI for Render deployment"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```

2. **Create a Web Service on Render**:
   - Sign in at [https://dashboard.render.com](https://dashboard.render.com).
   - Click **New +** → **Web Service** and connect your GitHub repository.
   - Configure the service (or use **New + → Blueprint** to auto-load `render.yaml`):
     - **Runtime**: `Node`
     - **Build Command**: `npm install`
     - **Start Command**: `npm start`
     - **Health Check Path**: `/api/health`

3. **Set Environment Variables Securely on Render**:
   - Go to your Render service → **Environment** → **Add Environment Variable**:
     - `GEMINI_API_KEY` = `<your Google AI Studio API key>`
     - `GEMINI_MODEL` = `gemini-3.1-flash-lite`
     - `GEMINI_TIMEOUT_MS` = `30000`
     - `NODE_ENV` = `production`
   - Click **Save Changes** (Render will redeploy automatically).

4. **Verify the Public HTTPS Deployment**:
   - Open `https://<your-service>.onrender.com/api/health` and confirm `{"status":"ok","apiConfigured":true,...}`.
   - Open `https://<your-service>.onrender.com`, load a sample job description, and click **Analyze with Gemini AI**.

---

## Running Tests

Run the automated unit and API integration tests:

```bash
npm test
```

---

## Security Notes

- `GEMINI_API_KEY` is read exclusively on the Node.js/Express backend via `process.env.GEMINI_API_KEY`.
- The frontend communicates only with `/api/health` and `/api/analyze` and never receives or stores the API key.
