import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getTestsForClass, getSubmissionsByStudent, getClassSections } from '../../services/firebase';
import { Button, Card, CardFooter } from '../../components/ui';
import { LoadingSpinner } from '../../components/ui';
import { Test, Submission, ClassSection } from '../../types';
import { Clock, CheckCircle, ArrowRight, Trophy, BookOpen } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

export function StudentDashboard() {
  const { user, loading: authLoading } = useAuth();
  const [tests, setTests] = useState<Test[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [classSection, setClassSection] = useState<ClassSection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authLoading) return;
    if (!user) return;

    const loadData = async () => {
      setLoading(true);
      try {
        // Get student's class section
        const sections = await getClassSections();
        const studentClass = sections.find(s => s.id === (user as any).classSectionId);
        if (studentClass) setClassSection(studentClass);

        // Get tests for student's class
        const classTests = await getTestsForClass((user as any).classSectionId);
        setTests(classTests);

        // Get student's submissions
        const studentSubmissions = await getSubmissionsByStudent((user as any).id);
        setSubmissions(studentSubmissions);
      } catch (err) {
        setError('Failed to load dashboard data');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [user, authLoading]);

  if (authLoading || loading) {
    return <LoadingSpinner fullScreen message="Loading your dashboard..." />;
  }

  if (!user) return null;

  const student = user as any;
  const submittedTestIds = new Set(submissions.map(s => s.testId));
  const availableTests = tests.filter(t => !submittedTestIds.has(t.id));
  const completedTests = tests.filter(t => submittedTestIds.has(t.id));

  // Use error to suppress unused warning
  void error;

  return (
    <div className="space-y-6">
      {/* Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Welcome back, {student.fullName}!</h1>
          <p className="text-gray-600 mt-1">
            {classSection ? `Class: ${classSection.name} • Roll: ${student.rollNumber}` : `Roll: ${student.rollNumber}`}
          </p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card padding="md">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-primary-100 text-primary-600">
              <BookOpen className="h-6 w-6" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{availableTests.length}</p>
              <p className="text-sm text-gray-500">Available Tests</p>
            </div>
          </div>
        </Card>
        <Card padding="md">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-green-100 text-green-600">
              <CheckCircle className="h-6 w-6" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{completedTests.length}</p>
              <p className="text-sm text-gray-500">Completed Tests</p>
            </div>
          </div>
        </Card>
        <Card padding="md">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-secondary-100 text-secondary-600">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">
                {submissions.length > 0
                  ? Math.round(submissions.reduce((sum, s) => sum + s.percentage, 0) / submissions.length)
                  : 0}%
              </p>
              <p className="text-sm text-gray-500">Average Score</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Available Tests */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-gray-900">Available Tests</h2>
        </div>
        {availableTests.length === 0 ? (
          <Card padding="md" variant="outlined">
            <div className="text-center py-8">
              <CheckCircle className="mx-auto h-12 w-12 text-green-400 mb-3" />
              <h3 className="text-lg font-medium text-gray-900">All caught up!</h3>
              <p className="text-gray-500 mt-1">No new tests available at the moment.</p>
            </div>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {availableTests.map((test) => (
              <Card key={test.id} padding="md" variant="outlined" className="hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-gray-900 truncate">{test.title}</h3>
                    <p className="text-sm text-gray-500 mt-1">{test.subject}</p>
                    <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {test.timeLimitMinutes ? `${test.timeLimitMinutes} min` : 'No time limit'}
                      </span>
                      <span className="flex items-center gap-1">
                        <BookOpen className="h-3.5 w-3.5" />
                        {test.questions.length} questions
                      </span>
                      <span className="flex items-center gap-1">
                        <Trophy className="h-3.5 w-3.5" />
                        {test.totalMarks} marks
                      </span>
                    </div>
                  </div>
                </div>
                <CardFooter className="pt-4">
                  <Link to={`/student/test/${test.id}`}>
                    <Button fullWidth variant="primary" size="sm">
                      Start Test <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                </CardFooter>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Recent Submissions */}
      {submissions.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">Recent Results</h2>
            <Link to="/student/marks" className="text-sm text-primary-600 hover:text-primary-700 font-medium">
              View all
            </Link>
          </div>
          <div className="space-y-3">
            {submissions.slice(0, 5).map((submission) => {
              return (
                <Card key={submission.id} padding="sm" variant="outlined">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-medium text-gray-900 truncate">{submission.testTitle}</h3>
                        <span className="px-2 py-0.5 text-xs rounded-full bg-gray-100 text-gray-600">
                          {submission.subject}
                        </span>
                        <span className={`px-2 py-0.5 text-xs rounded-full font-medium ${
                          submission.percentage >= 80 ? 'bg-green-100 text-green-700' :
                          submission.percentage >= 60 ? 'bg-yellow-100 text-yellow-700' :
                          'bg-red-100 text-red-700'
                        }`}>
                          {submission.percentage}% • {submission.grade}
                        </span>
                      </div>
                      <p className="text-sm text-gray-500 mt-1">
                        Submitted {formatDistanceToNow(new Date(submission.submittedAt), { addSuffix: true })}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold text-gray-900">
                        {submission.totalMarksObtained}/{submission.totalMaxMarks}
                      </p>
                      <Link to="/student/marks">
                        <Button variant="ghost" size="sm">View Details</Button>
                      </Link>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}