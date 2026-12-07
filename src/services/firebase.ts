import { initializeApp, getApps } from 'firebase/app';
import { getFirestore, Firestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, query, where, orderBy, limit } from 'firebase/firestore';
import { getAuth, Auth, signInAnonymously, onAuthStateChanged, User } from 'firebase/auth';
import type { ClassSection, Student, Test, Submission, Teacher } from '../types';

// Firebase configuration - replace with your actual config
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-project.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-project',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'demo-project.appspot.com',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '123456789',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:123456789:web:abcdef',
};

// Initialize Firebase
// `db` and `auth` use definite-assignment because they are only read when
// isFirebaseEnabled is true (which guarantees they were assigned).
let db!: Firestore;
let auth!: Auth;
let isFirebaseEnabled = false;

try {
  const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
  db = getFirestore(app);
  auth = getAuth(app);
  isFirebaseEnabled = true;
  console.log('Firebase initialized successfully');
} catch (error) {
  console.warn('Firebase initialization failed, using localStorage fallback:', error);
  isFirebaseEnabled = false;
}

// Anonymous auth for Firestore access
let currentUser: User | null = null;
if (isFirebaseEnabled) {
  signInAnonymously(auth).catch(console.error);
  onAuthStateChanged(auth, (user) => {
    currentUser = user;
  });
}

// ============================================
// LOCALSTORAGE FALLBACK
// ============================================

const STORAGE_KEYS = {
  CLASS_SECTIONS: 'portal_class_sections',
  STUDENTS: 'portal_students',
  TESTS: 'portal_tests',
  SUBMISSIONS: 'portal_submissions',
  TEACHERS: 'portal_teachers',
} as const;

function getFromStorage<T>(key: string, defaultValue: T[] = []): T[] {
  try {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : defaultValue;
  } catch {
    return defaultValue;
  }
}

function saveToStorage<T>(key: string, data: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (error) {
    console.error('Failed to save to localStorage:', error);
  }
}

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

// ============================================
// CLASS SECTIONS
// ============================================

export async function getClassSections(): Promise<ClassSection[]> {
  if (isFirebaseEnabled && currentUser) {
    try {
      const snapshot = await getDocs(collection(db, 'classSections'));
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ClassSection)).sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      console.error('Firebase getClassSections failed:', error);
    }
  }
  return getFromStorage<ClassSection>(STORAGE_KEYS.CLASS_SECTIONS).sort((a, b) => a.name.localeCompare(b.name));
}

export async function addClassSection(section: Omit<ClassSection, 'id' | 'createdAt'>): Promise<ClassSection> {
  const newSection: ClassSection = {
    ...section,
    id: generateId(),
    createdAt: new Date().toISOString(),
  };

  if (isFirebaseEnabled && currentUser) {
    try {
      await setDoc(doc(db, 'classSections', newSection.id), newSection);
      return newSection;
    } catch (error) {
      console.error('Firebase addClassSection failed:', error);
    }
  }
  const sections = getFromStorage<ClassSection>(STORAGE_KEYS.CLASS_SECTIONS);
  sections.push(newSection);
  saveToStorage(STORAGE_KEYS.CLASS_SECTIONS, sections);
  return newSection;
}

export async function deleteClassSection(id: string): Promise<void> {
  if (isFirebaseEnabled && currentUser) {
    try {
      await deleteDoc(doc(db, 'classSections', id));
      return;
    } catch (error) {
      console.error('Firebase deleteClassSection failed:', error);
    }
  }
  const sections = getFromStorage<ClassSection>(STORAGE_KEYS.CLASS_SECTIONS).filter(s => s.id !== id);
  saveToStorage(STORAGE_KEYS.CLASS_SECTIONS, sections);
}

// ============================================
// STUDENTS
// ============================================

export async function getStudents(): Promise<Student[]> {
  if (isFirebaseEnabled && currentUser) {
    try {
      const snapshot = await getDocs(collection(db, 'students'));
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Student));
    } catch (error) {
      console.error('Firebase getStudents failed:', error);
    }
  }
  return getFromStorage<Student>(STORAGE_KEYS.STUDENTS);
}

export async function getStudentById(id: string): Promise<Student | null> {
  if (isFirebaseEnabled && currentUser) {
    try {
      const docRef = doc(db, 'students', id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) return { id: docSnap.id, ...docSnap.data() } as Student;
    } catch (error) {
      console.error('Firebase getStudentById failed:', error);
    }
  }
  const students = getFromStorage<Student>(STORAGE_KEYS.STUDENTS);
  return students.find(s => s.id === id) || null;
}

export async function getStudentByRollAndClass(rollNumber: string, classSectionId: string): Promise<Student | null> {
  if (isFirebaseEnabled && currentUser) {
    try {
      const q = query(
        collection(db, 'students'),
        where('rollNumber', '==', rollNumber),
        where('classSectionId', '==', classSectionId),
        limit(1)
      );
      const snapshot = await getDocs(q);
      if (!snapshot.empty) {
        return { id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Student;
      }
    } catch (error) {
      console.error('Firebase getStudentByRollAndClass failed:', error);
    }
  }
  const students = getFromStorage<Student>(STORAGE_KEYS.STUDENTS);
  return students.find(s => s.rollNumber === rollNumber && s.classSectionId === classSectionId) || null;
}

export interface RegisterStudentInput {
  fullName: string;
  rollNumber: string;
  classSectionId: string;
  pin: string;
  classSectionName?: string;
}

export async function registerStudent(student: RegisterStudentInput): Promise<Student> {
  const newStudent: Student = {
    fullName: student.fullName,
    rollNumber: student.rollNumber,
    classSectionId: student.classSectionId,
    classSectionName: student.classSectionName || '',
    pin: student.pin,
    id: generateId(),
    createdAt: new Date().toISOString(),
  };

  if (isFirebaseEnabled && currentUser) {
    try {
      await setDoc(doc(db, 'students', newStudent.id), newStudent);
      return newStudent;
    } catch (error) {
      console.error('Firebase registerStudent failed:', error);
    }
  }
  const students = getFromStorage<Student>(STORAGE_KEYS.STUDENTS);
  students.push(newStudent);
  saveToStorage(STORAGE_KEYS.STUDENTS, students);
  return newStudent;
}

export async function updateStudentLogin(studentId: string): Promise<void> {
  const updateData = { lastLoginAt: new Date().toISOString() };
  if (isFirebaseEnabled && currentUser) {
    try {
      await updateDoc(doc(db, 'students', studentId), updateData);
      return;
    } catch (error) {
      console.error('Firebase updateStudentLogin failed:', error);
    }
  }
  const students = getFromStorage<Student>(STORAGE_KEYS.STUDENTS);
  const idx = students.findIndex(s => s.id === studentId);
  if (idx !== -1) {
    students[idx] = { ...students[idx], ...updateData };
    saveToStorage(STORAGE_KEYS.STUDENTS, students);
  }
}

// ============================================
// TESTS
// ============================================

export async function getTests(): Promise<Test[]> {
  if (isFirebaseEnabled && currentUser) {
    try {
      const snapshot = await getDocs(query(collection(db, 'tests'), orderBy('createdAt', 'desc')));
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Test));
    } catch (error) {
      console.error('Firebase getTests failed:', error);
    }
  }
  return getFromStorage<Test>(STORAGE_KEYS.TESTS).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function getTestsForClass(classSectionId: string): Promise<Test[]> {
  const tests = await getTests();
  return tests.filter(t => t.classSectionIds.includes(classSectionId) && t.isActive);
}

export async function getTestById(id: string): Promise<Test | null> {
  if (isFirebaseEnabled && currentUser) {
    try {
      const docRef = doc(db, 'tests', id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) return { id: docSnap.id, ...docSnap.data() } as Test;
    } catch (error) {
      console.error('Firebase getTestById failed:', error);
    }
  }
  const tests = getFromStorage<Test>(STORAGE_KEYS.TESTS);
  return tests.find(t => t.id === id) || null;
}

export async function createTest(test: Omit<Test, 'id' | 'createdAt'>): Promise<Test> {
  const newTest: Test = {
    ...test,
    id: generateId(),
    createdAt: new Date().toISOString(),
  };

  if (isFirebaseEnabled && currentUser) {
    try {
      await setDoc(doc(db, 'tests', newTest.id), newTest);
      return newTest;
    } catch (error) {
      console.error('Firebase createTest failed:', error);
    }
  }
  const tests = getFromStorage<Test>(STORAGE_KEYS.TESTS);
  tests.push(newTest);
  saveToStorage(STORAGE_KEYS.TESTS, tests);
  return newTest;
}

export async function updateTest(id: string, updates: Partial<Test>): Promise<void> {
  if (isFirebaseEnabled && currentUser) {
    try {
      await updateDoc(doc(db, 'tests', id), updates);
      return;
    } catch (error) {
      console.error('Firebase updateTest failed:', error);
    }
  }
  const tests = getFromStorage<Test>(STORAGE_KEYS.TESTS);
  const idx = tests.findIndex(t => t.id === id);
  if (idx !== -1) {
    tests[idx] = { ...tests[idx], ...updates };
    saveToStorage(STORAGE_KEYS.TESTS, tests);
  }
}

export async function deleteTest(id: string): Promise<void> {
  if (isFirebaseEnabled && currentUser) {
    try {
      await deleteDoc(doc(db, 'tests', id));
      return;
    } catch (error) {
      console.error('Firebase deleteTest failed:', error);
    }
  }
  const tests = getFromStorage<Test>(STORAGE_KEYS.TESTS).filter(t => t.id !== id);
  saveToStorage(STORAGE_KEYS.TESTS, tests);
}

// ============================================
// SUBMISSIONS
// ============================================

export async function getSubmissions(): Promise<Submission[]> {
  if (isFirebaseEnabled && currentUser) {
    try {
      const snapshot = await getDocs(query(collection(db, 'submissions'), orderBy('submittedAt', 'desc')));
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Submission));
    } catch (error) {
      console.error('Firebase getSubmissions failed:', error);
    }
  }
  return getFromStorage<Submission>(STORAGE_KEYS.SUBMISSIONS).sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
}

export async function getSubmissionsByStudent(studentId: string): Promise<Submission[]> {
  if (isFirebaseEnabled && currentUser) {
    try {
      const q = query(
        collection(db, 'submissions'),
        where('studentId', '==', studentId),
        orderBy('submittedAt', 'desc')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Submission));
    } catch (error) {
      console.error('Firebase getSubmissionsByStudent failed:', error);
    }
  }
  const submissions = getFromStorage<Submission>(STORAGE_KEYS.SUBMISSIONS);
  return submissions.filter(s => s.studentId === studentId).sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
}

export async function getSubmissionsByTest(testId: string): Promise<Submission[]> {
  if (isFirebaseEnabled && currentUser) {
    try {
      const q = query(
        collection(db, 'submissions'),
        where('testId', '==', testId),
        orderBy('submittedAt', 'desc')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Submission));
    } catch (error) {
      console.error('Firebase getSubmissionsByTest failed:', error);
    }
  }
  const submissions = getFromStorage<Submission>(STORAGE_KEYS.SUBMISSIONS);
  return submissions.filter(s => s.testId === testId).sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
}

export async function getSubmissionsByClassAndSubject(classSectionId: string, subject: string): Promise<Submission[]> {
  if (isFirebaseEnabled && currentUser) {
    try {
      const q = query(
        collection(db, 'submissions'),
        where('classSectionId', '==', classSectionId),
        where('subject', '==', subject),
        orderBy('submittedAt', 'desc')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Submission));
    } catch (error) {
      console.error('Firebase getSubmissionsByClassAndSubject failed:', error);
    }
  }
  const submissions = getFromStorage<Submission>(STORAGE_KEYS.SUBMISSIONS);
  return submissions.filter(s => s.classSectionId === classSectionId && s.subject === subject).sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
}

export async function createSubmission(submission: Omit<Submission, 'id'>): Promise<Submission> {
  const newSubmission: Submission = {
    ...submission,
    id: generateId(),
  };

  if (isFirebaseEnabled && currentUser) {
    try {
      await setDoc(doc(db, 'submissions', newSubmission.id), newSubmission);
      return newSubmission;
    } catch (error) {
      console.error('Firebase createSubmission failed:', error);
    }
  }
  const submissions = getFromStorage<Submission>(STORAGE_KEYS.SUBMISSIONS);
  submissions.push(newSubmission);
  saveToStorage(STORAGE_KEYS.SUBMISSIONS, submissions);
  return newSubmission;
}

export async function updateSubmission(id: string, updates: Partial<Submission>): Promise<void> {
  if (isFirebaseEnabled && currentUser) {
    try {
      await updateDoc(doc(db, 'submissions', id), updates);
      return;
    } catch (error) {
      console.error('Firebase updateSubmission failed:', error);
    }
  }
  const submissions = getFromStorage<Submission>(STORAGE_KEYS.SUBMISSIONS);
  const idx = submissions.findIndex(s => s.id === id);
  if (idx !== -1) {
    submissions[idx] = { ...submissions[idx], ...updates };
    saveToStorage(STORAGE_KEYS.SUBMISSIONS, submissions);
  }
}

// ============================================
// TEACHERS
// ============================================

const DEFAULT_TEACHER: Teacher = {
  id: 'teacher-priyanka',
  name: 'Priyanka Ma\'am',
  pin: '1234', // In production, this should be hashed
  createdAt: new Date().toISOString(),
};

export async function getTeachers(): Promise<Teacher[]> {
  if (isFirebaseEnabled && currentUser) {
    try {
      const snapshot = await getDocs(collection(db, 'teachers'));
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Teacher));
    } catch (error) {
      console.error('Firebase getTeachers failed:', error);
    }
  }
  const teachers = getFromStorage<Teacher>(STORAGE_KEYS.TEACHERS);
  if (teachers.length === 0) {
    saveToStorage(STORAGE_KEYS.TEACHERS, [DEFAULT_TEACHER]);
    return [DEFAULT_TEACHER];
  }
  return teachers;
}

export async function verifyTeacherPin(pin: string): Promise<Teacher | null> {
  const teachers = await getTeachers();
  return teachers.find(t => t.pin === pin) || null;
}

export async function updateTeacherPin(newPin: string): Promise<void> {
  if (isFirebaseEnabled && currentUser) {
    try {
      await updateDoc(doc(db, 'teachers', DEFAULT_TEACHER.id), { pin: newPin });
      return;
    } catch (error) {
      console.error('Firebase updateTeacherPin failed:', error);
    }
  }
  const teachers = getFromStorage<Teacher>(STORAGE_KEYS.TEACHERS);
  const idx = teachers.findIndex(t => t.id === DEFAULT_TEACHER.id);
  if (idx !== -1) {
    teachers[idx] = { ...teachers[idx], pin: newPin };
    saveToStorage(STORAGE_KEYS.TEACHERS, teachers);
  }
}

// ============================================
// UTILITY
// ============================================

export function isFirebaseAvailable(): boolean {
  return isFirebaseEnabled;
}

export function calculateGrade(percentage: number): string {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B+';
  if (percentage >= 60) return 'B';
  if (percentage >= 50) return 'C';
  if (percentage >= 40) return 'D';
  return 'F';
}

export function calculatePercentage(obtained: number, max: number): number {
  if (max === 0) return 0;
  return Math.round((obtained / max) * 100);
}