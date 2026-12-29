# Knowledge Assistant (RAG)

Upload your documents, ask questions in plain English, and get a short answer with the exact source page. If the answer is not in your documents, it says so instead of guessing.

## Features
- Answers only from uploaded PDF, DOCX, TXT and MD files
- Source citations with page numbers
- Says "Not in your documents" when the answer is missing
- Login with roles: the first account becomes the admin and uploads documents
- Admin page: questions it could not answer, helpful rate, user roles
- Yes/No feedback on every answer
- Rate limits and input validation on the API

## Tech
React, Vite, TypeScript, Tailwind · Node.js, Express · MongoDB Atlas · Google Gemini (chat and embeddings) · JWT auth

## How it works
1. A document is split into small chunks and each chunk is turned into an embedding.
2. A question is turned into an embedding and the closest chunks are found.
3. Gemini answers using only those chunks, and the page numbers are shown as sources.

## Run locally
1. `server`: copy `.env.example` to `.env`, fill in your own values, then `npm install` and `npm start` (port 5004).
2. `client`: `npm install` and `npm run dev`, then open http://localhost:5173.

Run the backend tests with `npm test` inside `server`.

Never commit your `.env` file.
