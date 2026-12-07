import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getTests, getSubmissions, getClassSections, getStudents } from '../../services/firebase';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Button, LoadingSpinner } from '../../components/ui';
import { Test, Submission, ClassSection, Student } from '../../types';
import { Users, FileText, PlusCircle, BarChart2, TrendingUp, Download, CheckCircle } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

export function TeacherDashboard() {
  const { user } = useAuth();
  const [tests, setTests] = useState<Test[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [classSections, setClassSections] = useState<ClassSection[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const [allTests, allSubmissions, allClasses, allStudents] = await Promise.all([
          getTests(),
          getSubmissions(),
          getClassSections(),
          getStudents(),
        ]);
        setTests(allTests);
        setSubmissions(allSubmissions);
        setClassSections(allClasses);
        setStudents(allStudents);
      } catch (err) {
        setError('Failed to load dashboard data');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, []);

  if (loading) {
    return <LoadingSpinner fullScreen message="Loading dashboard..." />;
  }

  // Calculate stats
  const activeTests = tests.filter(t => t.isActive).length;
  const totalSubmissions = submissions.length;
  const averagePercentage = totalSubmissions > 0
    ? Math.round(submissions.reduce((sum, s) => sum + s.percentage, 0) / totalSubmissions)
    : 0;
  const pendingGrading = submissions.filter(s => s.gradedBy === 'ai' && !s.teacherAdjusted).length;

  // Recent submissions
  const recentSubmissions = submissions
    .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())
    .slice(0, 5);

  // Suppress unused warning
  void error;

  return (
    <div className="space-y-6">
      {/* Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Welcome, { (user as any)?.name || 'Priyanka Ma\'am' }!</h1>
          <p className="text-gray-600 mt-1">Teacher Dashboard - Overview of all classes and tests</p>
        </div>
        <div className="flex gap-3">
          <Link to="/teacher/create-test">
            <Button variant="primary">
              <PlusCircle className="h-4 w-4 mr-2" />
              Create New Test
            </Button>
          </Link>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card padding="md">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-primary-100 text-primary-600">
              <FileText className="h-6 w-6" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{tests.length}</p>
              <p className="text-sm text-gray-500">Total Tests</p>
              <p className="text-xs text-green-600">{activeTests} active</p>
            </div>
          </div>
        </Card>
        <Card padding="md">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-blue-100 text-blue-600">
              <Users className="h-6 w-6" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{students.length}</p>
              <p className="text-sm text-gray-500">Registered Students</p>
              <p className="text-xs text-gray-500">{classSections.length} classes</p>
            </div>
          </div>
        </Card>
        <Card padding="md">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-green-100 text-green-600">
              <CheckCircle className="h-6 w-6" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{totalSubmissions}</p>
              <p className="text-sm text-gray-500">Total Submissions</p>
              <p className="text-xs text-blue-600">{pendingGrading} pending review</p>
            </div>
          </div>
        </Card>
        <Card padding="md">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-secondary-100 text-secondary-600">
              <TrendingUp className="h-6 w-6" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{averagePercentage}%</p>
              <p className="text-sm text-gray-500">Class Average</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link to="/teacher/create-test">
          <Card padding="md" variant="outlined" className="hover:shadow-md transition-shadow cursor-pointer">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-primary-100 text-primary-600">
                <PlusCircle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900">Create Test</h3>
                <p className="text-sm text-gray-500">Build new assessments</p>
              </div>
            </div>
          </Card>
        </Link>
        <Link to="/teacher/manage-tests">
          <Card padding="md" variant="outlined" className="hover:shadow-md transition-shadow cursor-pointer">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-blue-100 text-blue-600">
                <FileText className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900">Manage Tests</h3>
                <p className="text-sm text-gray-500">Edit, duplicate, delete</p>
              </div>
            </div>
          </Card>
        </Link>
        <Link to="/teacher/marksheet">
          <Card padding="md" variant="outlined" className="hover:shadow-md transition-shadow cursor-pointer">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-green-100 text-green-600">
                <Download className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900">Class Marksheet</h3>
                <p className="text-sm text-gray-500">Export CSV reports</p>
              </div>
            </div>
          </Card>
        </Link>
        <Link to="/teacher/marksheet">
          <Card padding="md" variant="outlined" className="hover:shadow-md transition-shadow cursor-pointer">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-secondary-100 text-secondary-600">
                <BarChart2 className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900">Analytics</h3>
                <p className="text-sm text-gray-500">View class performance</p>
              </div>
            </div>
          </Card>
        </Link>
      </div>

      {/* Recent Submissions */}
      <Card padding="none">
        <CardHeader className="px-6 py-4 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg">Recent Submissions</CardTitle>
              <CardDescription>Latest student test submissions</CardDescription>
            </div>
            <Link to="/teacher/marksheet">
              <Button variant="ghost" size="sm">View All</Button>
            </Link>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {recentSubmissions.length === 0 ? (
            <div className="text-center py-12">
              <FileText className="mx-auto h-12 w-12 text-gray-300 mb-3" />
              <h3 className="text-lg font-medium text-gray-900">No submissions yet</h3>
              <p className="text-gray-500 mt-1">Student submissions will appear here.</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-200">
              {recentSubmissions.map((submission) => (
                <div key={submission.id} className="px-6 py-4 hover:bg-gray-50 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 flex-wrap">
                        <h3 className="font-medium text-gray-900 truncate">{submission.testTitle}</h3>
                        <span className="px-2 py-0.5 text-xs rounded-full bg-gray-100 text-gray-600">
                          {submission.subject}
                        </span>
                        <span className="px-2 py-0.5 text-xs rounded-full bg-primary-100 text-primary-700">
                          {submission.classSectionName}
                        </span>
                      </div>
                      <p className="text-sm text-gray-500 mt-1">
                        {submission.studentName} (Roll: {submission.studentRollNumber}) •
                        {formatDistanceToNow(new Date(submission.submittedAt), { addSuffix: true })}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="text-lg font-bold text-gray-900">
                          {submission.totalMarksObtained}/{submission.totalMaxMarks}
                        </p>
                        <p className="text-sm text-gray-500">{submission.percentage}%</p>
                      </div>
                      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                        submission.percentage >= 80 ? 'bg-green-100 text-green-700' :
                        submission.percentage >= 60 ? 'bg-yellow-100 text-yellow-700' :
                        'bg-red-100 text-red-700'
                      }`}>
                        {submission.grade}
                      </span>
                      {submission.gradedBy === 'ai' && !submission.teacherAdjusted && (
                        <span className="px-2 py-1 text-xs font-medium rounded-full bg-blue-100 text-blue-700">
                          AI Graded
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Class Overview */}
      <Card padding="md">
        <CardHeader>
          <CardTitle className="text-lg">Class Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {classSections.map((cls) => {
              const classStudents = students.filter(s => s.classSectionId === cls.id);
              const classSubmissions = submissions.filter(s => s.classSectionId === cls.id);
              const classAvg = classSubmissions.length > 0
                ? Math.round(classSubmissions.reduce((sum, s) => sum + s.percentage, 0) / classSubmissions.length)
                : 0;

              return (
                <div key={cls.id} className="p-4 bg-gray-50 rounded-lg">
                  <h4 className="font-semibold text-gray-900">{cls.name}</h4>
                  <div className="flex items-center gap-4 mt-2 text-sm text-gray-600">
                    <span className="flex items-center gap-1">
                      <Users className="h-4 w-4" />
                      {classStudents.length} students
                    </span>
                    <span className="flex items-center gap-1">
                      <FileText className="h-4 w-4" />
                      {classSubmissions.length} submissions
                    </span>
                  </div>
                  <div className="mt-3">
                    <p className="text-2xl font-bold text-gray-900">{classAvg}%</p>
                    <p className="text-xs text-gray-500">Class Average</p>
                  </div>
                </div>
              );
            })}
            {classSections.length === 0 && (
              <div className="col-span-full text-center py-8">
                <Users className="mx-auto h-12 w-12 text-gray-300 mb-3" />
                <h3 className="text-lg font-medium text-gray-900">No classes yet</h3>
                <p className="text-gray-500 mt-1">Create classes when registering students or from the test creator.</p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}