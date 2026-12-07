import { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';
import type { AuthState } from '../types';
import { getStudentByRollAndClass, updateStudentLogin, verifyTeacherPin, registerStudent as registerStudentFn, getClassSections } from '../services/firebase';

interface AuthContextType extends AuthState {
  loginStudent: (rollNumber: string, classSectionId: string, pin: string) => Promise<{ success: boolean; error?: string }>;
  registerStudent: (data: { fullName: string; rollNumber: string; classSectionId: string; pin: string }) => Promise<{ success: boolean; error?: string }>;
  loginTeacher: (pin: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    role: null,
    isAuthenticated: false,
    loading: true,
  });

  const refreshAuth = useCallback(async () => {
    setState(prev => ({ ...prev, loading: true }));
    try {
      // Check localStorage for persisted auth
      const storedAuth = localStorage.getItem('portal_auth');
      if (storedAuth) {
        const { user, role } = JSON.parse(storedAuth);
        if (user && role) {
          setState({ user, role, isAuthenticated: true, loading: false });
          return;
        }
      }
      setState({ user: null, role: null, isAuthenticated: false, loading: false });
    } catch {
      setState({ user: null, role: null, isAuthenticated: false, loading: false });
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const loginStudent = async (rollNumber: string, classSectionId: string, pin: string) => {
    setState(prev => ({ ...prev, loading: true }));
    try {
      const student = await getStudentByRollAndClass(rollNumber, classSectionId);
      if (!student) {
        setState(prev => ({ ...prev, loading: false }));
        return { success: false, error: 'Student not found. Please check your roll number and class.' };
      }
      if (student.pin !== pin) {
        setState(prev => ({ ...prev, loading: false }));
        return { success: false, error: 'Incorrect PIN. Please try again.' };
      }
      await updateStudentLogin(student.id);
      const updatedStudent = { ...student, lastLoginAt: new Date().toISOString() };
      localStorage.setItem('portal_auth', JSON.stringify({ user: updatedStudent, role: 'student' }));
      setState({ user: updatedStudent, role: 'student', isAuthenticated: true, loading: false });
      return { success: true };
    } catch (error) {
      setState(prev => ({ ...prev, loading: false }));
      return { success: false, error: 'Login failed. Please try again.' };
    }
  };

  const registerStudent = async (data: { fullName: string; rollNumber: string; classSectionId: string; pin: string }) => {
    setState(prev => ({ ...prev, loading: true }));
    try {
      // Check if student already exists
      const existing = await getStudentByRollAndClass(data.rollNumber, data.classSectionId);
      if (existing) {
        setState(prev => ({ ...prev, loading: false }));
        return { success: false, error: 'A student with this roll number already exists in this class.' };
      }
      // Fetch class section name to denormalize into student record
      const sections = await getClassSections();
      const classSection = sections.find(s => s.id === data.classSectionId);
      const student = await registerStudentFn({ ...data, classSectionName: classSection?.name || '' });
      localStorage.setItem('portal_auth', JSON.stringify({ user: student, role: 'student' }));
      setState({ user: student, role: 'student', isAuthenticated: true, loading: false });
      return { success: true };
    } catch (error) {
      setState(prev => ({ ...prev, loading: false }));
      return { success: false, error: 'Registration failed. Please try again.' };
    }
  };

  const loginTeacher = async (pin: string) => {
    setState(prev => ({ ...prev, loading: true }));
    try {
      const teacher = await verifyTeacherPin(pin);
      if (!teacher) {
        setState(prev => ({ ...prev, loading: false }));
        return { success: false, error: 'Invalid teacher PIN.' };
      }
      localStorage.setItem('portal_auth', JSON.stringify({ user: teacher, role: 'teacher' }));
      setState({ user: teacher, role: 'teacher', isAuthenticated: true, loading: false });
      return { success: true };
    } catch (error) {
      setState(prev => ({ ...prev, loading: false }));
      return { success: false, error: 'Teacher login failed. Please try again.' };
    }
  };

  const logout = () => {
    localStorage.removeItem('portal_auth');
    setState({ user: null, role: null, isAuthenticated: false, loading: false });
  };

  return (
    <AuthContext.Provider value={{ ...state, loginStudent, registerStudent, loginTeacher, logout, refreshAuth }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}