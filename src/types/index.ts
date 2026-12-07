export interface ClassSection {
  id: string;
  name: string; // e.g., "Class 9-A", "Class 10-B"
  classNumber: number; // 9, 10, etc.
  section: string; // A, B, C, etc.
  createdAt: string;
}

export interface Student {
  id: string;
  fullName: string;
  rollNumber: string;
  classSectionId: string;
  classSectionName: string; // denormalized for easy display
  pin: string; // hashed in production, plain for demo
  createdAt: string;
  lastLoginAt?: string;
}

export interface Question {
  id: string;
  text: string;
  type: 'objective' | 'subjective';
  maxMarks: number;
  options?: string[]; // for objective: ['A', 'B', 'C', 'D']
  correctAnswer?: string; // for objective: 'A'
  rubric?: string; // for subjective: grading rubric/model answer
  order: number;
}

export interface Test {
  id: string;
  title: string;
  subject: string; // Science, Maths, English, Social Studies
  classSectionIds: string[]; // which classes this test is for
  classSectionNames: string[]; // denormalized
  questions: Question[];
  totalMarks: number;
  createdAt: string;
  createdBy: string; // teacher ID
  isActive: boolean;
  timeLimitMinutes?: number; // optional time limit
}

export interface Answer {
  questionId: string;
  answer: string; // student's answer
}

export interface GradedAnswer {
  questionId: string;
  questionText: string;
  studentAnswer: string;
  maxMarks: number;
  marksAwarded: number;
  feedback: string;
  improvementTips: string;
}

export interface Submission {
  id: string;
  testId: string;
  testTitle: string;
  subject: string;
  studentId: string;
  studentName: string;
  studentRollNumber: string;
  classSectionId: string;
  classSectionName: string;
  answers: Answer[];
  gradedAnswers: GradedAnswer[];
  totalMarksObtained: number;
  totalMaxMarks: number;
  percentage: number;
  grade: string;
  submittedAt: string;
  gradedAt: string;
  gradedBy: 'ai' | 'teacher';
  teacherAdjusted?: boolean;
  teacherAdjustedAt?: string;
  teacherAdjustedBy?: string;
}

export interface Teacher {
  id: string;
  name: string;
  pin: string; // hashed in production
  createdAt: string;
}

export interface AIProvider {
  id: 'claude' | 'freellm';
  name: string;
  model: string;
}

export interface AIGradeRequest {
  provider: 'claude' | 'freellm';
  prompt: string;
  rubric: string;
  studentAnswer: string;
  maxMarks: number;
  questionText: string;
}

export interface AIGradeResponse {
  marksAwarded: number;
  feedback: string;
  improvementTips: string;
  success: boolean;
  error?: string;
}

export interface CSVExportRow {
  class: string;
  rollNo: string;
  studentName: string;
  subjectTest: string;
  marksObtained: number;
  maxMarks: number;
  percentage: number;
  grade: string;
  aiFeedback: string;
  submittedAt: string;
}

export type UserRole = 'student' | 'teacher' | null;

export interface AuthState {
  user: Student | Teacher | null;
  role: UserRole;
  isAuthenticated: boolean;
  loading: boolean;
}

export interface ClassAnalytics {
  classSectionId: string;
  classSectionName: string;
  subject: string;
  testId: string;
  testTitle: string;
  totalStudents: number;
  averagePercentage: number;
  topScorers: { studentName: string; rollNumber: string; percentage: number }[];
  weakTopics: { topic: string; averageMarks: number; maxMarks: number }[];
}