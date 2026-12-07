import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { getSubmissionsByStudent } from '../../services/firebase';
import { Card, CardHeader, CardTitle, CardContent, Table, LoadingSpinner } from '../../components/ui';
import { Submission } from '../../types';
import { format, formatDistanceToNow } from 'date-fns';
import { CheckCircle, Award, BookOpen } from 'lucide-react';

export function MyMarks() {
  const { user } = useAuth();
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;

    const loadData = async () => {
      setLoading(true);
      try {
        const studentSubmissions = await getSubmissionsByStudent((user as any).id);
        setSubmissions(studentSubmissions);
      } catch (err) {
        setError('Failed to load marks');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [user]);

  if (loading) {
    return <LoadingSpinner fullScreen message="Loading your marks..." />;
  }

  if (!user) return null;

  // Calculate stats
  const totalTests = submissions.length;
  const averagePercentage = totalTests > 0
    ? Math.round(submissions.reduce((sum, s) => sum + s.percentage, 0) / totalTests)
    : 0;
  const highestScore = totalTests > 0
    ? Math.max(...submissions.map(s => s.percentage))
    : 0;

  // Suppress unused warnings
  void error;

  const gradeColors: Record<string, string> = {
    'A+': 'bg-green-100 text-green-700',
    'A': 'bg-green-100 text-green-700',
    'B+': 'bg-blue-100 text-blue-700',
    'B': 'bg-blue-100 text-blue-700',
    'C': 'bg-yellow-100 text-yellow-700',
    'D': 'bg-orange-100 text-orange-700',
    'F': 'bg-red-100 text-red-700',
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">My Marks</h1>
          <p className="text-gray-600 mt-1">View all your test results and performance</p>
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
              <p className="text-2xl font-bold text-gray-900">{totalTests}</p>
              <p className="text-sm text-gray-500">Tests Taken</p>
            </div>
          </div>
        </Card>
        <Card padding="md">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-green-100 text-green-600">
              <CheckCircle className="h-6 w-6" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{averagePercentage}%</p>
              <p className="text-sm text-gray-500">Average Score</p>
            </div>
          </div>
        </Card>
        <Card padding="md">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-secondary-100 text-secondary-600">
              <Award className="h-6 w-6" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{highestScore}%</p>
              <p className="text-sm text-gray-500">Highest Score</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Results Table */}
      <Card padding="none">
        <CardHeader className="px-6 py-4 border-b border-gray-200">
          <CardTitle className="text-lg">Test Results</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {submissions.length === 0 ? (
            <div className="text-center py-12">
              <BookOpen className="mx-auto h-12 w-12 text-gray-300 mb-3" />
              <h3 className="text-lg font-medium text-gray-900">No tests taken yet</h3>
              <p className="text-gray-500 mt-1">Your test results will appear here once you complete tests.</p>
            </div>
          ) : (
            <Table<Submission>
              columns={[
                { key: 'testTitle', header: 'Test', render: (row) => (
                  <div>
                    <p className="font-medium text-gray-900">{row.testTitle}</p>
                    <p className="text-xs text-gray-500">{row.subject}</p>
                  </div>
                )},
                { key: 'submittedAt', header: 'Submitted', render: (row) => (
                  <div className="text-sm">
                    <p className="text-gray-900">{format(new Date(row.submittedAt), 'MMM d, yyyy')}</p>
                    <p className="text-xs text-gray-500">{formatDistanceToNow(new Date(row.submittedAt), { addSuffix: true })}</p>
                  </div>
                )},
                { key: 'score', header: 'Score', render: (row) => (
                  <div className="text-right">
                    <p className="font-semibold text-gray-900">{row.totalMarksObtained}/{row.totalMaxMarks}</p>
                    <p className="text-sm text-gray-500">{row.percentage}%</p>
                  </div>
                )},
                { key: 'grade', header: 'Grade', render: (row) => (
                  <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${gradeColors[row.grade] || 'bg-gray-100 text-gray-700'}`}>
                    {row.grade}
                  </span>
                )},
                { key: 'feedback', header: 'AI Feedback', render: (row) => (
                  <div className="max-w-xs">
                    <p className="text-sm text-gray-600 line-clamp-2">{row.gradedAnswers[0]?.feedback || 'No feedback available'}</p>
                  </div>
                )},
              ]}
              data={submissions.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())}
              keyExtractor={(row) => row.id}
              striped
              hoverable
              compact
            />
          )}
        </CardContent>
      </Card>

      {/* Detailed View for each submission */}
      {submissions.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-gray-900">Detailed Results</h2>
          {submissions.map((submission) => {
            return (
              <Card key={submission.id} padding="md" variant="outlined">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                  <div>
                    <h3 className="font-semibold text-gray-900">{submission.testTitle}</h3>
                    <div className="flex flex-wrap items-center gap-3 mt-1 text-sm text-gray-500">
                      <span>{submission.subject}</span>
                      <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                        {format(new Date(submission.submittedAt), 'MMM d, yyyy')}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full font-medium ${gradeColors[submission.grade] || 'bg-gray-100 text-gray-700'}`}>
                        {submission.grade} ({submission.percentage}%)
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-bold text-gray-900">
                      {submission.totalMarksObtained}/{submission.totalMaxMarks}
                    </p>
                    <p className="text-sm text-gray-500">Total Marks</p>
                  </div>
                </div>

                <div className="space-y-3">
                  {submission.gradedAnswers.map((graded, index) => (
                    <div key={graded.questionId} className="p-4 bg-gray-50 rounded-lg">
                      <div className="flex items-start gap-3">
                        <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary-100 text-primary-600 flex items-center justify-center font-semibold text-sm">
                          {index + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-gray-900 mb-2">{graded.questionText}</p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                            <div>
                              <p className="text-gray-500">Your Answer</p>
                              <p className="font-medium text-gray-900 mt-1">{graded.studentAnswer || '<em class="text-gray-400">Not answered</em>'}</p>
                            </div>
                            <div>
                              <p className="text-gray-500">Marks</p>
                              <p className="font-medium text-gray-900 mt-1">
                                <span className={graded.marksAwarded === graded.maxMarks ? 'text-green-600' : graded.marksAwarded > 0 ? 'text-yellow-600' : 'text-red-600'}>
                                  {graded.marksAwarded}/{graded.maxMarks}
                                </span>
                              </p>
                            </div>
                            <div>
                              <p className="text-gray-500">AI Feedback</p>
                              <p className="text-gray-700 mt-1">{graded.feedback}</p>
                            </div>
                          </div>
                          {graded.improvementTips && (
                            <p className="mt-2 text-sm text-blue-600 bg-blue-50 p-2 rounded">
                              <strong>Tip:</strong> {graded.improvementTips}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}