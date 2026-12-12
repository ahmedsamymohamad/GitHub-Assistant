# GitPulse — GitHub Profile Explorer

A full-stack Next.js (App Router) & TypeScript application for exploring GitHub profiles and repositories, comparing developer metrics, analyzing profiles with AI, chatting with grounded streaming AI about repositories, and saving persistent profile & repository notes.

## Features

- **GitHub Profile & Repository Explorer (`/`)**:
  - Search any GitHub username (e.g. `octocat`) via the GitHub REST API (`api.github.com/users/{username}` & `/repos`).
  - View avatar, bio, company, location, website, followers/following, and full paginated repository list with language, stars, forks, topics, search, sorting, and fork filtering.
- **Developer Comparison (`/compare`)**:
  - Compare two GitHub users side-by-side on commit frequency (commits/week over 90 days), active days, public/original/forked repositories, total & average stars, forks, followers, and language distributions.
- **AI Profile Summary & Analysis**:
  - Streams an AI-generated engineering analysis of any GitHub user's profile, tech stack, standout projects, and activity cadence.
- **Grounded Streaming AI Repository Chat**:
  - Fetches live repository metadata, README, recursive file tree, manifest (`package.json`, `pyproject.toml`, etc.), and recent commits from GitHub.
  - Streams AI responses strictly grounded in that repository's live data and persists conversation history per user + repository in Supabase PostgreSQL.
- **Saved Profile & Repository Notes**:
  - Create, edit, filter, and delete notes attached to any GitHub user profile or specific repository.
  - Saved notes load from Supabase PostgreSQL immediately upon accessing the application.
- **Custom Authentication (No Supabase Auth)**:
  - Username/Email + Password registration & sign-in (`scrypt` salted password hashing + `jose` signed HTTP-only JWT cookies).
  - **Continue with Google** (OAuth 2.0 flow with CSRF state protection).
  - User accounts, notes, and chat histories are stored in **Supabase PostgreSQL** strictly via `@supabase/supabase-js` database queries.

## Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Supabase Database (DB Only)

1. Create a Supabase project.
2. Open the **SQL Editor** in your Supabase dashboard and run [`supabase/schema.sql`](./supabase/schema.sql).
3. Copy your `Project URL` (`SUPABASE_URL`) and `service_role` secret (`SUPABASE_SERVICE_ROLE_KEY`).

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your values:

```bash
cp .env.example .env.local
```

Required variables:
- `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` — Supabase Postgres connection (server-side DB only).
- `AUTH_SECRET` — Strong random string for signing JWT session cookies (`openssl rand -base64 32`).
- `GEMINI_API_KEY` or `OPENAI_API_KEY` — At least one AI provider key for profile summaries and streaming repo chat.

Optional variables:
- `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` — Required for **Continue with Google**. Add `http://localhost:3000/api/auth/callback/google` (and your Vercel URL) as an authorized redirect URI in Google Cloud Console.
- `GITHUB_TOKEN` — GitHub personal access token to raise API rate limits from 60 to 5,000 requests/hour.
- `NEXT_PUBLIC_APP_URL` — Public base URL (useful in production for OAuth redirects).

### 4. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the repository into [Vercel](https://vercel.com).
3. Add all environment variables from `.env.example` in Vercel Project Settings -> Environment Variables.
4. Set `NEXT_PUBLIC_APP_URL` to your deployed `https://<your-app>.vercel.app` URL and add `https://<your-app>.vercel.app/api/auth/callback/google` to your Google Cloud OAuth authorized redirect URIs.
5. Deploy.
