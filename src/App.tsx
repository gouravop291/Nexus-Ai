import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { StudentLogin } from './pages/student/StudentLogin';
import { StudentRegister } from './pages/student/StudentRegister';
import { StudentDashboard } from './pages/student/StudentDashboard';
import { TakeTest } from './pages/student/TakeTest';
import { MyMarks } from './pages/student/MyMarks';
import { TeacherLogin } from './pages/teacher/TeacherLogin';
import { TeacherDashboard } from './pages/teacher/TeacherDashboard';
import { CreateTest } from './pages/teacher/CreateTest';
import { ManageTests } from './pages/teacher/ManageTests';
import { ClassMarksheet } from './pages/teacher/ClassMarksheet';
import { Layout } from './components/Layout';
import { LoadingSpinner } from './components/ui';
import { UserRole } from './types';
import './index.css';

function ProtectedRoute({ allowedRoles }: { allowedRoles: UserRole[] }) {
  const { isAuthenticated, role, loading } = useAuth();

  if (loading) {
    return <LoadingSpinner fullScreen message="Loading..." />;
  }

  if (!isAuthenticated || !role || !allowedRoles.includes(role)) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}

function AppRoutes() {
  const { loading } = useAuth();

  if (loading) {
    return <LoadingSpinner fullScreen message="Loading..." />;
  }

  return (
    <Routes>
      {/* Public routes */}
      <Route path="/" element={<Layout><StudentLogin /></Layout>} />
      <Route path="/register" element={<Layout><StudentRegister /></Layout>} />
      <Route path="/teacher/login" element={<Layout><TeacherLogin /></Layout>} />

      {/* Student protected routes */}
      <Route path="/student/*" element={<ProtectedRoute allowedRoles={['student']} />}>
        <Route element={<Layout />}>
          <Route path="dashboard" element={<StudentDashboard />} />
          <Route path="test/:testId" element={<TakeTest />} />
          <Route path="marks" element={<MyMarks />} />
        </Route>
      </Route>

      {/* Teacher protected routes */}
      <Route path="/teacher/*" element={<ProtectedRoute allowedRoles={['teacher']} />}>
        <Route element={<Layout />}>
          <Route path="dashboard" element={<TeacherDashboard />} />
          <Route path="create-test" element={<CreateTest />} />
          <Route path="manage-tests" element={<ManageTests />} />
          <Route path="marksheet" element={<ClassMarksheet />} />
        </Route>
      </Route>

      {/* Redirects */}
      <Route path="/student" element={<Navigate to="/student/dashboard" replace />} />
      <Route path="/teacher" element={<Navigate to="/teacher/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}