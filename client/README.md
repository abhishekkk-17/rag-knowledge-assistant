# Knowledge Assistant: client

React + Vite + Tailwind frontend for the RAG backend in `../server`.

## Run locally
1. Start the backend first (`npm start` inside `server`). It runs on port 5004.
2. In this folder: `npm install` then `npm run dev`.
3. Open http://localhost:5173.

The first account you create becomes the admin and can upload documents.

## Settings
`VITE_API_URL` is the backend address. It defaults to `http://localhost:5004`.
For production, set it in Vercel (Settings, Environment Variables) to your Render backend URL.

## Deploy (Vercel)
Root directory: `client` · Build command: `npm run build` · Output: `dist`
