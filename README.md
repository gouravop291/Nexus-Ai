# 🎓 Priyanka Ma'am's AI Study & Auto-Grading Portal

A complete, production-ready web application for student registration, AI-powered test grading, and class marksheet management. Built with React, TypeScript, Tailwind CSS, and secure serverless API routes.

## ✨ Features

### 🔐 Security First
- **Zero client-side API exposure** - All AI API keys stored securely in Vercel Environment Variables
- Serverless API route (`/api/ai`) handles Claude/OpenAI calls on the server only
- Firebase Authentication with anonymous access for Firestore
- localStorage fallback for instant local development

### 👨‍🎓 Student Portal
- **Registration**: Full name, roll number, class/section (with dynamic class creation), PIN
- **Login**: Class + Roll Number + PIN
- **Take Tests**: Objective (MCQ) and subjective questions with timer support
- **Auto-Grading**: AI evaluates answers against rubrics, awards marks, provides feedback
- **My Marks**: View all submissions with detailed AI feedback and improvement tips

### 👩‍🏫 Teacher Portal (Priyanka Ma'am)
- **Secure PIN Login**
- **Test Creator**: Build tests with custom questions, marks, rubrics for specific classes
- **Question Types**: Objective (MCQ with auto-grading) and Subjective (AI-graded with rubrics)
- **Class Management**: Dynamic class/section creation (e.g., Class 9-A, 10-B)
- **Manage Tests**: Edit, duplicate, activate/deactivate, delete tests
- **Class Marksheet**: Filter by class, subject, test with one-click CSV export
- **Analytics**: Class averages, top scorers, weak topics identification

### 📊 Export & Analytics
- **CSV Export**: Properly escaped, Excel/Google Sheets compatible
- **Columns**: Class, Roll No, Student Name, Subject/Test, Marks Obtained, Max Marks, Percentage, Grade, AI Feedback, Submitted At
- **Real-time Analytics**: Class averages, top performers, topic-wise performance

### 📱 Mobile-First UI
- Clean, modern design with Tailwind CSS
- Responsive layout (phone, tablet, desktop)
- Accessible components with proper ARIA attributes
- Touch-friendly interactions

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- npm or yarn
- Firebase project (free tier works)
- Anthropic API key (for Claude) or OpenAI-compatible API key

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

### AI Grading Setup (Required for subjective questions)

**Option A: Anthropic Claude (Recommended)**
1. Get API key from [console.anthropic.com](https://console.anthropic.com)
2. Set spending limits at [console.anthropic.com/settings/billing](https://console.anthropic.com/settings/billing)

**Option B: OpenAI / OpenAI-Compatible**
1. Get API key from [platform.openai.com](https://platform.openai.com) or provider (Groq, Together, etc.)
2. Set spending limits in provider's billing dashboard

**For local testing with Vercel CLI:**
```bash
npm i -g vercel
vercel login
vercel dev  # Uses Vercel environment variables
```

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
| `CLAUDE_API_KEY` | `sk-ant-api03-...` | Production, Preview |
| `FREELLM_API_KEY` | `sk-...` | Production, Preview |
| `CLAUDE_MODEL` | `claude-3-5-sonnet-20241022` | Production, Preview |
| `FREELLM_MODEL` | `gpt-3.5-turbo` | Production, Preview |
| `FREELLM_API_URL` | `https://api.openai.com/v1/chat/completions` | Production, Preview |

**⚠️ IMPORTANT**: Do NOT add `VITE_FIREBASE_*` variables to Vercel. Firebase config is public by design and only needed for local development.

### 4. Deploy
Click **Deploy** - your app will be live at `https://your-project.vercel.app`

### 5. Configure Firebase for Production
1. In Firebase Console > Authentication > Settings > Authorized domains
2. Add your Vercel domain (e.g., `your-project.vercel.app`)
3. In Firestore > Rules, update for production:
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

### Anthropic Claude
- **Dashboard**: [console.anthropic.com/settings/billing](https://console.anthropic.com/settings/billing)
- Set **Monthly Budget** (e.g., $20/month)
- Enable **Email Alerts** at 50%, 80%, 100%
- Typical cost: ~$0.01-0.05 per subjective answer graded

### OpenAI / Compatible
- **Dashboard**: [platform.openai.com/settings/organization/billing](https://platform.openai.com/settings/organization/billing)
- Set **Hard Limit** (max spend)
- Set **Soft Limit** with notifications
- Typical cost: ~$0.002-0.01 per answer with GPT-3.5-turbo

### Cost-Saving Tips
1. Use `gpt-3.5-turbo` or `claude-3-haiku` for cheaper grading
2. Limit subjective questions per test (3-5 max)
3. Enable teacher review before finalizing grades
4. Use objective questions where possible (free auto-grading)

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
4. **Create test**: Add questions with rubrics for subjective
5. **Take test**: Login as student, complete test
6. **View results**: Check student's "My Marks" and teacher's "Class Marksheet"
7. **Export CSV**: Click "Export CSV" in Class Marksheet

## 🛡️ Security Checklist

- [ ] API keys only in Vercel Environment Variables (never in repo)
- [ ] Firebase Auth enabled (Anonymous for dev, Email/Password for prod)
- [ ] Firestore rules configured for production
- [ ] HTTPS enforced (automatic on Vercel)
- [ ] CORS configured in `vercel.json`
- [ ] Spending limits set on AI providers
- [ ] Teacher PIN changed from default

## 📝 Customization

### Add New Subjects
Edit `subjects` array in `CreateTest.tsx` and `ManageTests.tsx`

### Modify Grading Scale
Update `calculateGrade()` in `firebase.ts`

### Change Teacher PIN
Either:
1. Use Firebase Console to update `teachers/teacher-priyanka` document
2. Add PIN change feature in Teacher Portal

### Styling
Modify `tailwind.config.js` for custom colors, fonts, spacing

## 🤝 Contributing

1. Fork the repository
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

MIT License - feel free to use for your school/organization!

## 🙏 Acknowledgments

- Built for **Priyanka Ma'am** and her students
- Powered by **Anthropic Claude** and **OpenAI** for AI grading
- UI components inspired by **shadcn/ui**
- Icons from **Lucide React**

## 📞 Support

For issues or questions:
- Open a GitHub issue
- Check Vercel deployment logs for API errors
- Verify Firebase rules and configuration
- Ensure AI API keys have sufficient credits

---

**Made with ❤️ for education**