# Toddler Sleep Consultant App - Blueprint

## Overview
This is a React/Vite-based single-page application that generates personalized toddler sleep plans using the Google Gemini API. It features a multi-step quiz to collect data about the toddler's sleep habits and a generated report view with a downloadable PDF.

## Tech Stack
- **Framework:** React 18 + Vite + TypeScript
- **Styling:** Tailwind CSS
- **Icons:** `lucide-react`
- **Markdown Rendering:** `react-markdown` + `remark-gfm`
- **PDF Generation:** `html2canvas` + `jspdf`
- **AI Integration:** `@google/genai` (Gemini API)

## Application Structure

### 1. Root Files
- `package.json`: Contains project dependencies and scripts.
- `vite.config.ts`: Vite configuration.
- `tsconfig.json`: TypeScript configuration.
- `.env.example`: Environment variables template (requires `GEMINI_API_KEY`).

### 2. Core Source (`/src`)
- `main.tsx`: Entry point for React.
- `App.tsx`: Main component managing state (landing page vs form/report view).
- `index.css`: Global styles including Tailwind imports and custom theme colors.

### 3. Components (`/src/components`)
- `LandingPage.tsx`: The initial marketing/landing page with hero section, features, testimonials, and FAQ.
- `ReportView.tsx`: Displays the generated sleep plan. Handles the locked/unlocked state, PDF download, and WhatsApp CTA.

### 4. Custom Hooks (`/src/hooks`)
- `useQuizForm.ts`: Manages the multi-step form state, form data schema, and navigation between steps.
- `useReportGeneration.ts`: Handles calling the Gemini API, tracking loading states/messages, and streaming the result.

### 5. Services and Utils (`/src/services`, `/src/utils`)
- `geminiService.ts`: Contains the prompt engineering and the integration code for `@google/genai` to stream the AI response.
- `pdfGenerator.ts`: Utility using `html2canvas` and `jspdf` to convert the rendered HTML report into a multi-page PDF.

## Key Features
1. **Multi-Step Assessment Form:** Collects detailed information (age, wake/bedtimes, naps, night wakings, problem description).
2. **AI Sleep Plan Generation:** Sends user input to Gemini 3.1 or 2.0 to generate a specialized, step-by-step sleep training plan customized with the child's name.
3. **Content Paywall/Unlock:** The generated report initially masks the second half of the content. A button click (or simulated email verification) reveals the full plan.
4. **PDF Export:** Allows users to download the completed, unmasked sleep plan as a PDF document.
5. **WhatsApp Integration:** Provides a CTA to message a WhatsApp number to receive bonus toddler sleep scripts.
6. **Responsive UI:** Tailored for both desktop layout and mobile usability with a visually appealing, calm color palette (navy, sage, lavender).

## Environment Variables
To run the app, create a `.env` file based on `.env.example`:
```
VITE_GEMINI_API_KEY=your_gemini_api_key_here
```
*(Note: If using standard process.env, it should just be GEMINI_API_KEY without VITE_ depending on the integration. Currently using `process.env.GEMINI_API_KEY` in `geminiService.ts` via server or mapped envs).*
