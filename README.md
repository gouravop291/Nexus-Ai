# 🎓 Priyanka Ma'am's AI Study & Auto-Grading Portal

A complete, production-ready web application for student registration, AI-powered test grading, and class marksheet management. Built with React, TypeScript, Tailwind CSS, and a secure serverless API route.

## ✨ Features

### 🔐 Security First
- **Zero client-side API key exposure** — the AI key (`FREELLM_API_KEY`) and endpoint (`FREELLM_API_URL`) live only on the server
- Serverless API route (`/api/ai`) performs AI grading calls on the server only
- Firebase Authentication with anonymous access for Firestore
- localStorage fallback for instant local development

### 👨‍🎓 Student Portal
- **Registration**: full name, roll number, class/section (with dynamic class creation), PIN
- **Login**: Class + Roll Number + PIN
- **Take Tests**: objective (MCQ) and subjective questions with timer support
- **Auto-Grading**: AI evaluates answers against rubrics, awards marks, provides feedback
- **My Marks**: view all submissions with detailed AI feedback and improvement tips

### 👩‍🏫 Teacher Portal (Priyanka Ma'am)
- **Secure PIN login** (default PIN `1234`)
- **Test Creator**: build tests with custom questions, marks, and rubrics for specific classes
- **Question Types**: objective (MCQ, auto-graded) and subjective (AI-graded with rubric)
- **Class Management**: dynamic class/section creation (e.g., Class 9-A, 10-B)
- **Manage Tests**: duplicate, activate/deactivate, delete tests
- **Class Marksheet**: filter by class, subject, test with one-click CSV export
- **Analytics**: class averages, top scorers, weak topics

### 📊 Export & Analytics
- **CSV export**: properly escaped, Excel/Google Sheets compatible
- **Columns**: Class, Roll No, Student Name, Subject/Test, Marks Obtained, Max Marks, Percentage, Grade, AI Feedback, Submitted At
- **Analytics**: class averages, top performers, topic-wise performance

### 📱 Mobile-First UI
- Clean, modern design with Tailwind CSS
- Responsive layout (phone, tablet, desktop)
- Accessible components with proper ARIA attributes

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- npm or yarn
- A Firebase project (free tier works)
- An OpenAI-compatible API key and endpoint (FreeLLM, OpenAI, Groq, Together, etc.)

### Local Development

```bash
# 1. Clone and install
git clone <your-repo>
cd priyanka-ai-study-portal
npm install

# 2. Configure environment
cp .env.example .env.local
# Edit .env.local with your Firebase config (VITE_FIREBASE_* variables)

# 3. Start development server
npm run dev
# Open http://localhost:5173
```

> For local AI grading, run `vercel dev` (reads server env vars) instead of putting `FREELLM_API_KEY` in `.env.local`.

### Firebase Setup

1. Create a Firebase project at [console.firebase.google.com](https://console.firebase.google.com)
2. Enable **Firestore Database** (start in test mode for development)
3. Enable **Authentication** → **Anonymous** provider
4. Copy config from Project Settings > General > Your apps > Web app
5. Add to `.env.local`:
   ```env
   VITE_FIREBASE_API_KEY=your_key
   VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=your-project-id
   VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
   VITE_FIREBASE_MESSAGING_SENDER_ID=123456789
   VITE_FIREBASE_APP_ID=1:123456789:web:abcdef
   ```

### AI Grading Setup (required for subjective questions)

Use any OpenAI-compatible provider (OpenAI, Groq, Together, local FreeLLM router, etc.):

1. Get an API key and an endpoint URL from your provider.
2. Set these environment variables (server-side only):
   - `FREELLM_API_KEY` — the Bearer token
   - `FREELLM_API_URL` — the `/chat/completions` endpoint
   - `FREELLM_MODEL` — optional, defaults to `gpt-3.5-turbo` if unset

## 🌐 Vercel Deployment (Production)

### 1. Push to GitHub
```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/yourusername/priyanka-ai-study-portal.git
git push -u origin main
```

### 2. Import in Vercel
1. Go to [vercel.com/new](https://vercel.com/new)
2. Import your GitHub repository
3. Framework preset: **Vite** (auto-detected)
4. Build command: `npm run build` (auto-detected)
5. Output directory: `dist` (auto-detected)

### 3. Add Environment Variables in Vercel
Go to **Settings > Environment Variables** and add:

| Name | Value | Environment |
|------|-------|-------------|
| `FREELLM_API_KEY` | `sk-...` | Production, Preview |
| `FREELLM_API_URL` | `https://api.openai.com/v1/chat/completions` | Production, Preview |
| `FREELLM_MODEL` | `gpt-3.5-turbo` (optional) | Production, Preview |

**⚠️ IMPORTANT**: Do NOT add `VITE_FIREBASE_*` variables to Vercel. Firebase config is public by design and only needed for local development.

### 4. Deploy
Click **Deploy** — your app will be live at `https://your-project.vercel.app`

### 5. Configure Firebase for Production
1. In Firebase Console > Authentication > Settings > Authorized domains, add your Vercel domain (e.g., `your-project.vercel.app`)
2. In Firestore > Rules, update for production:
   ```javascript
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /{document=**} {
         allow read, write: if request.auth != null;
       }
     }
   }
   ```

## 💰 Cost Optimization & Spending Limits
- Set a hard/soft spending limit in your AI provider's billing dashboard.
- Use a cheaper model for grading (e.g., a 3.5-class or small open model).
- Limit subjective questions per test (3–5 max) — objective questions grade for free.

## 🏗️ Project Structure

```
├── api/
│   └── ai.ts                 # Vercel serverless function (secure AI grading)
├── src/
│   ├── components/
│   │   ├── ui/               # Reusable UI components
│   │   │   ├── Button.tsx
│   │   │   ├── Input.tsx
│   │   │   ├── Select.tsx
│   │   │   ├── Textarea.tsx
│   │   │   ├── Card.tsx
│   │   │   ├── Modal.tsx
│   │   │   ├── Table.tsx
│   │   │   ├── Tabs.tsx
│   │   │   └── LoadingSpinner.tsx
│   │   └── Layout.tsx        # Main layout with sidebar
│   ├── context/
│   │   └── AuthContext.tsx   # Authentication state management
│   ├── pages/
│   │   ├── student/
│   │   │   ├── StudentLogin.tsx
│   │   │   ├── StudentRegister.tsx
│   │   │   ├── StudentDashboard.tsx
│   │   │   ├── TakeTest.tsx
│   │   │   └── MyMarks.tsx
│   │   └── teacher/
│   │       ├── TeacherLogin.tsx
│   │       ├── TeacherDashboard.tsx
│   │       ├── CreateTest.tsx
│   │       ├── ManageTests.tsx
│   │       └── ClassMarksheet.tsx
│   ├── services/
│   │   ├── firebase.ts       # Firebase + localStorage fallback
│   │   └── aiGrading.ts      # Client-side AI grading client
│   ├── types/
│   │   └── index.ts          # TypeScript interfaces
│   ├── App.tsx               # Main app with routing
│   ├── main.tsx              # Entry point
│   └── index.css             # Global styles + Tailwind
├── vercel.json               # Vercel configuration
├── .env.example              # Environment variables template
├── package.json
├── tsconfig.json
├── tailwind.config.js
└── vite.config.ts
```

## 🔑 Default Credentials

### Teacher Login
- **PIN**: `1234` (change in production via Teacher Portal or Firebase)

### Student Registration
- Students self-register with roll number, class, and PIN
- Classes created dynamically (e.g., "Class 9-A", "Class 10-B")

## 🧪 Testing the Flow

1. **Start dev server**: `npm run dev`
2. **Register student**: Go to `/register`, create account
3. **Login as teacher**: Go to `/teacher/login`, PIN: `1234`
4. **Create test**: Add questions with rubrics for subjective items
5. **Take test**: Login as student, complete test
6. **View results**: Check the student's "My Marks" and the teacher's "Class Marksheet"
7. **Export CSV**: Click "Export CSV" in Class Marksheet

## 🛡️ Security Checklist

- [ ] API key and endpoint only in server environment variables (never in the repo)
- [ ] Firebase Auth enabled (Anonymous for dev, Email/Password for prod)
- [ ] Firestore rules configured for production
- [ ] HTTPS enforced (automatic on Vercel)
- [ ] CORS configured in `vercel.json`
- [ ] Spending limits set on the AI provider
- [ ] Teacher PIN changed from default

## 📝 Customization

### Add New Subjects
Edit the `subjects` array in `CreateTest.tsx`.

### Modify Grading Scale
Update `calculateGrade()` in `firebase.ts`.

### Change Teacher PIN
Use the Firebase Console to update the `teachers/teacher-priyanka` document.

### Styling
Modify `tailwind.config.js` for custom colors, fonts, and spacing.

## 📄 License
MIT License — feel free to use for your school/organization.

## 🙏 Acknowledgments
- Built for **Priyanka Ma'am** and her students
- AI grading via an OpenAI-compatible endpoint (FreeLLM / OpenAI / Groq / Together)
- UI components inspired by **shadcn/ui**
- Icons from **Lucide React**

---

**Made with ❤️ for education**
