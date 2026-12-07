import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getTestById, createSubmission, getSubmissionsByStudent } from '../../services/firebase';
import { gradeAnswer } from '../../services/aiGrading';
import { Button, Card, Textarea, ConfirmDialog, LoadingSpinner } from '../../components/ui';
import { Test, Answer, Submission } from '../../types';
import { AlertCircle, Clock, ArrowLeft, Flag, BookOpen, Trophy, Send } from 'lucide-react';

export function TakeTest() {
  const { testId } = useParams<{ testId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [test, setTest] = useState<Test | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [grading, setGrading] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState<number | null>(null);
  const [timerActive, setTimerActive] = useState(false);

  // Load test on mount
  useEffect(() => {
    if (!testId) {
      navigate('/student/dashboard');
      return;
    }

    const loadTest = async () => {
      setLoading(true);
      try {
        const testData = await getTestById(testId);
        if (!testData) {
          setError('Test not found');
          return;
        }
        setTest(testData);

        // Check if already submitted
        if (user) {
          const submissions = await getSubmissionsByStudent((user as any).id);
          const existing = submissions.find(s => s.testId === testId);
          if (existing) {
            setError('You have already submitted this test');
            setTimeout(() => navigate('/student/marks'), 3000);
            return;
          }
        }

        // Initialize timer if test has time limit
        if (testData.timeLimitMinutes) {
          setTimeRemaining(testData.timeLimitMinutes * 60);
          setTimerActive(true);
        }
      } catch (err) {
        setError('Failed to load test');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    loadTest();
  }, [testId, user, navigate]);

  // Timer countdown
  useEffect(() => {
    if (!timerActive || !timeRemaining) return;

    const interval = setInterval(() => {
      setTimeRemaining(prev => {
        if (prev === null || prev <= 1) {
          setTimerActive(false);
          handleAutoSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [timerActive, timeRemaining]);

  const handleAutoSubmit = async () => {
    if (submitting) return;
    await handleSubmit();
  };

  const handleAnswerChange = (questionId: string, answer: string) => {
    setAnswers(prev => ({ ...prev, [questionId]: answer }));
  };

  const handleSubmit = async () => {
    if (!test || !user || submitting) return;
    setSubmitting(true);
    setError('');

    try {
      // Build answers array
      const answersArray: Answer[] = test.questions.map(q => ({
        questionId: q.id,
        answer: answers[q.id] || '',
      }));

      // Grade each answer with AI
      const gradedAnswers = [];
      let totalMarksObtained = 0;

      for (const question of test.questions) {
        const studentAnswer = answers[question.id] || '';
        setGrading(prev => ({ ...prev, [question.id]: true }));

        if (question.type === 'objective' && question.correctAnswer) {
          // Auto-grade objective
          const isCorrect = studentAnswer.trim().toUpperCase() === question.correctAnswer.trim().toUpperCase();
          const marksAwarded = isCorrect ? question.maxMarks : 0;
          totalMarksObtained += marksAwarded;
          gradedAnswers.push({
            questionId: question.id,
            questionText: question.text,
            studentAnswer,
            maxMarks: question.maxMarks,
            marksAwarded,
            feedback: isCorrect ? 'Correct answer!' : `Incorrect. The correct answer is ${question.correctAnswer}.`,
            improvementTips: isCorrect ? 'Well done!' : 'Review the topic and try similar questions.',
          });
        } else if (question.type === 'subjective' && question.rubric) {
          // AI grade subjective
          const result = await gradeAnswer({
            provider: 'claude',
            prompt: '', // Will be built in the service
            rubric: question.rubric,
            studentAnswer,
            maxMarks: question.maxMarks,
            questionText: question.text,
          });

          if (result.success) {
            totalMarksObtained += result.marksAwarded;
            gradedAnswers.push({
              questionId: question.id,
              questionText: question.text,
              studentAnswer,
              maxMarks: question.maxMarks,
              marksAwarded: result.marksAwarded,
              feedback: result.feedback,
              improvementTips: result.improvementTips,
            });
          } else {
            // Fallback if AI fails
            totalMarksObtained += 0;
            gradedAnswers.push({
              questionId: question.id,
              questionText: question.text,
              studentAnswer,
              maxMarks: question.maxMarks,
              marksAwarded: 0,
              feedback: 'AI grading temporarily unavailable. Teacher will review manually.',
              improvementTips: 'Please wait for teacher review.',
            });
          }
        } else {
          // No rubric for subjective
          gradedAnswers.push({
            questionId: question.id,
            questionText: question.text,
            studentAnswer,
            maxMarks: question.maxMarks,
            marksAwarded: 0,
            feedback: 'No rubric provided for this question. Teacher will review manually.',
            improvementTips: 'Please wait for teacher review.',
          });
        }
      }

      setGrading({});

      // Create submission
      const percentage = Math.round((totalMarksObtained / test.totalMarks) * 100);
      const submission: Omit<Submission, 'id'> = {
        testId: test.id,
        testTitle: test.title,
        subject: test.subject,
        studentId: (user as any).id,
        studentName: (user as any).fullName,
        studentRollNumber: (user as any).rollNumber,
        classSectionId: (user as any).classSectionId,
        classSectionName: (user as any).classSectionName,
        answers: answersArray,
        gradedAnswers,
        totalMarksObtained,
        totalMaxMarks: test.totalMarks,
        percentage,
        grade: calculateGrade(percentage),
        submittedAt: new Date().toISOString(),
        gradedAt: new Date().toISOString(),
        gradedBy: 'ai',
      };

      await createSubmission(submission);
      navigate('/student/marks');
    } catch (err) {
      console.error(err);
      setError('Failed to submit test. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  if (loading) {
    return <LoadingSpinner fullScreen message="Loading test..." />;
  }

  if (error && !test) {
    return (
      <div className="text-center py-12">
        <AlertCircle className="mx-auto h-12 w-12 text-red-400 mb-3" />
        <h2 className="text-lg font-medium text-gray-900">Unable to Load Test</h2>
        <p className="text-gray-500 mt-1">{error}</p>
        <Button variant="primary" onClick={() => navigate('/student/dashboard')} className="mt-4">
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Dashboard
        </Button>
      </div>
    );
  }

  if (!test) return null;

  const answeredCount = Object.keys(answers).filter(k => answers[k].trim()).length;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Test Header */}
      <Card padding="md">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-gray-900">{test.title}</h1>
            <div className="flex flex-wrap items-center gap-4 mt-2 text-sm text-gray-500">
              <span className="flex items-center gap-1">
                <BookOpen className="h-4 w-4" />
                {test.subject}
              </span>
              <span className="flex items-center gap-1">
                <Flag className="h-4 w-4" />
                {test.questions.length} questions
              </span>
              <span className="flex items-center gap-1">
                <Trophy className="h-4 w-4" />
                {test.totalMarks} marks
              </span>
              {test.timeLimitMinutes && (
                <span className={`flex items-center gap-1 ${timeRemaining !== null && timeRemaining < 300 ? 'text-red-600 font-medium' : ''}`}>
                  <Clock className="h-4 w-4" />
                  Time: {formatTime(timeRemaining || test.timeLimitMinutes * 60)}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-gray-600">
              Progress: <span className="font-medium">{answeredCount}</span> / {test.questions.length} answered
            </span>
          </div>
        </div>
      </Card>

      {/* Questions */}
      <div className="space-y-4">
        {test.questions.map((question, index) => (
          <Card key={question.id} padding="md" variant="outlined">
            <div className="flex items-start gap-4">
              <div className="flex-shrink-0 w-8 h-8 rounded-full border-2 border-primary-600 text-primary-600 flex items-center justify-center font-semibold text-sm">
                {index + 1}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-sm font-medium text-gray-900">{question.text}</span>
                  <span className="px-2 py-0.5 text-xs rounded-full bg-gray-100 text-gray-600">
                    {question.type === 'objective' ? 'Objective' : 'Subjective'}
                  </span>
                  <span className="px-2 py-0.5 text-xs rounded-full bg-primary-100 text-primary-700">
                    {question.maxMarks} marks
                  </span>
                </div>

                {question.type === 'objective' && question.options && (
                  <div className="space-y-2">
                    {question.options.map((option, optIndex) => {
                      const letter = String.fromCharCode(65 + optIndex);
                      const isSelected = answers[question.id]?.trim().toUpperCase() === letter;
                      return (
                        <label
                          key={optIndex}
                          className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-colors ${
                            isSelected ? 'border-primary-500 bg-primary-50' : 'border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          <input
                            type="radio"
                            name={question.id}
                            value={letter}
                            checked={isSelected}
                            onChange={() => handleAnswerChange(question.id, letter)}
                            className="h-4 w-4 text-primary-600 focus:ring-primary-500"
                          />
                          <span className="font-medium text-gray-900">{letter}.</span>
                          <span className="text-gray-700">{option}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {question.type === 'subjective' && (
                  <Textarea
                    placeholder="Type your answer here..."
                    value={answers[question.id] || ''}
                    onChange={(e) => handleAnswerChange(question.id, e.target.value)}
                    rows={4}
                    className={grading[question.id] ? 'opacity-50' : ''}
                  />
                )}

                {grading[question.id] && (
                  <div className="flex items-center gap-2 text-sm text-primary-600 mt-2">
                    <LoadingSpinner size="sm" />
                    Grading with AI...
                  </div>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Submit Section */}
      <Card padding="md">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="text-center sm:text-left">
            <p className="text-sm text-gray-600">
              {answeredCount} of {test.questions.length} questions answered
            </p>
            {answeredCount < test.questions.length && (
              <p className="text-xs text-yellow-600 mt-1">
                You have unanswered questions. You can still submit, but unanswered questions will receive 0 marks.
              </p>
            )}
          </div>
          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={() => navigate('/student/dashboard')}
              disabled={submitting}
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              Save & Exit
            </Button>
            <Button
              variant="primary"
              onClick={() => setShowSubmitConfirm(true)}
              disabled={submitting}
              isLoading={submitting}
            >
              <Send className="h-4 w-4 mr-2" />
              Submit Test
            </Button>
          </div>
        </div>
      </Card>

      {/* Submit Confirmation Modal */}
      <ConfirmDialog
        isOpen={showSubmitConfirm}
        onClose={() => setShowSubmitConfirm(false)}
        onConfirm={handleSubmit}
        title="Submit Test"
        message={answeredCount < test.questions.length
          ? `You have answered ${answeredCount} out of ${test.questions.length} questions. Are you sure you want to submit? Unanswered questions will receive 0 marks.`
          : 'Are you sure you want to submit this test? This action cannot be undone.'}
        confirmText="Yes, Submit"
        cancelText="Go Back"
        variant="primary"
        isLoading={submitting}
      />
    </div>
  );
}

function calculateGrade(percentage: number): string {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B+';
  if (percentage >= 60) return 'B';
  if (percentage >= 50) return 'C';
  if (percentage >= 40) return 'D';
  return 'F';
}