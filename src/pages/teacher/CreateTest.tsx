import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getClassSections, addClassSection, createTest } from '../../services/firebase';
import { Button, Input, Select, Textarea, Card, CardHeader, CardTitle, CardContent, ConfirmDialog, LoadingSpinner } from '../../components/ui';
import { Test, Question, ClassSection } from '../../types';
import { Plus, Trash2, GripVertical, BookOpen, Flag, Save, ArrowLeft } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';

export function CreateTest() {
  const navigate = useNavigate();
  const [classSections, setClassSections] = useState<ClassSection[]>([]);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [showNewClassForm, setShowNewClassForm] = useState(false);
  const [newClassNumber, setNewClassNumber] = useState('');
  const [newSection, setNewSection] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [testTitle, setTestTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [timeLimit, setTimeLimit] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);

  const subjects = ['Science', 'Mathematics', 'English', 'Social Studies', 'Hindi', 'Computer Science', 'Other'];

  useEffect(() => {
    loadClassSections();
  }, []);

  const loadClassSections = async () => {
    try {
      const sections = await getClassSections();
      setClassSections(sections);
    } catch {
      setClassSections([]);
    }
  };

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassNumber || !newSection) return;

    const classNumber = parseInt(newClassNumber, 10);
    if (isNaN(classNumber) || classNumber < 1 || classNumber > 12) {
      setError('Please enter a valid class number (1-12)');
      return;
    }

    const sectionName = `Class ${classNumber}-${newSection.toUpperCase()}`;
    const exists = classSections.some(s => s.name === sectionName);
    if (exists) {
      setError('This class already exists');
      return;
    }

    try {
      const newClass = await addClassSection({
        name: sectionName,
        classNumber,
        section: newSection.toUpperCase(),
      });
      setClassSections(prev => [...prev, newClass]);
      setSelectedClassIds(prev => [...prev, newClass.id]);
      setShowNewClassForm(false);
      setNewClassNumber('');
      setNewSection('');
      setError('');
    } catch {
      setError('Failed to add class. Please try again.');
    }
  };

  const addQuestion = () => {
    const newQuestion: Question = {
      id: uuidv4(),
      text: '',
      type: 'subjective',
      maxMarks: 5,
      options: ['', '', '', ''],
      correctAnswer: '',
      rubric: '',
      order: questions.length,
    };
    setQuestions(prev => [...prev, newQuestion]);
    setEditingQuestionId(newQuestion.id);
  };

  const updateQuestion = (id: string, updates: Partial<Question>) => {
    setQuestions(prev => prev.map(q => q.id === id ? { ...q, ...updates } : q));
  };

  const deleteQuestion = (id: string) => {
    setQuestions(prev => prev.filter(q => q.id !== id));
    if (editingQuestionId === id) setEditingQuestionId(null);
    setShowDeleteConfirm(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!testTitle.trim()) {
      setError('Test title is required');
      return;
    }
    if (!subject) {
      setError('Subject is required');
      return;
    }
    if (selectedClassIds.length === 0) {
      setError('Please select at least one class');
      return;
    }
    if (questions.length === 0) {
      setError('Please add at least one question');
      return;
    }

    // Validate questions
    for (const q of questions) {
      if (!q.text.trim()) {
        setError('All questions must have text');
        return;
      }
      if (q.maxMarks <= 0) {
        setError('All questions must have positive marks');
        return;
      }
      if (q.type === 'objective') {
        const hasOptions = q.options?.some(opt => opt.trim()) ?? false;
        if (!hasOptions) {
          setError('Objective questions must have at least one option');
          return;
        }
        if (!q.correctAnswer) {
          setError('Objective questions must have a correct answer selected');
          return;
        }
      }
      if (q.type === 'subjective' && !q.rubric?.trim()) {
        setError('Subjective questions must have a rubric/model answer');
        return;
      }
    }

    setIsSubmitting(true);

    try {
      const totalMarks = questions.reduce((sum, q) => sum + q.maxMarks, 0);
      const testData: Omit<Test, 'id' | 'createdAt'> = {
        title: testTitle.trim(),
        subject,
        classSectionIds: selectedClassIds,
        classSectionNames: classSections.filter(c => selectedClassIds.includes(c.id)).map(c => c.name),
        questions: questions.map(q => ({
          ...q,
          options: q.type === 'objective' ? q.options?.filter(opt => opt.trim()) : undefined,
        })),
        totalMarks,
        createdBy: 'teacher-priyanka',
        isActive: true,
        timeLimitMinutes: timeLimit ? parseInt(timeLimit, 10) : undefined,
      };

      await createTest(testData);
      navigate('/teacher/manage-tests');
    } catch (err) {
      console.error(err);
      setError('Failed to create test. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderQuestionCard = (question: Question, index: number) => {
    const isEditing = editingQuestionId === question.id;

    return (
      <Card key={question.id} padding="md" variant="outlined" className="relative">
        {/* Drag handle */}
        <div className="absolute -left-3 top-1/2 -translate-y-1/2">
          <button
            type="button"
            className="p-1 text-gray-400 hover:text-gray-600 rounded"
            onMouseDown={(e) => e.preventDefault()}
            aria-label="Drag to reorder"
          >
            <GripVertical className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-start gap-4">
          <div className="flex-shrink-0 w-8 h-8 rounded-full border-2 border-primary-600 text-primary-600 flex items-center justify-center font-semibold text-sm">
            {index + 1}
          </div>

          <div className="flex-1 min-w-0">
            {isEditing ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <select
                    value={question.type}
                    onChange={(e) => updateQuestion(question.id, { type: e.target.value as 'objective' | 'subjective' })}
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="subjective">Subjective</option>
                    <option value="objective">Objective (MCQ)</option>
                  </select>
                  <Input
                    type="number"
                    placeholder="Max marks"
                    value={question.maxMarks}
                    onChange={(e) => updateQuestion(question.id, { maxMarks: parseInt(e.target.value, 10) || 1 })}
                    className="w-24"
                    min={1}
                    max={100}
                  />
                </div>

                <Textarea
                  placeholder="Question text"
                  value={question.text}
                  onChange={(e) => updateQuestion(question.id, { text: e.target.value })}
                  rows={2}
                />

                {question.type === 'objective' && (
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-gray-700">Options (at least 2 required)</p>
                    {(question.options || ['', '', '', '']).map((opt, optIdx) => (
                      <div key={optIdx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correct-${question.id}`}
                          checked={question.correctAnswer === String.fromCharCode(65 + optIdx)}
                          onChange={() => updateQuestion(question.id, { correctAnswer: String.fromCharCode(65 + optIdx) })}
                          className="h-4 w-4 text-primary-600 focus:ring-primary-500"
                        />
                        <span className="text-sm font-medium text-gray-900 w-6">{String.fromCharCode(65 + optIdx)}.</span>
                        <input
                          type="text"
                          placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                          value={opt}
                          onChange={(e) => {
                            const newOpts = [...(question.options || ['', '', '', ''])];
                            newOpts[optIdx] = e.target.value;
                            updateQuestion(question.id, { options: newOpts });
                          }}
                          className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {question.type === 'subjective' && (
                  <Textarea
                    label="Rubric / Model Answer"
                    placeholder="Enter the grading rubric or model answer for AI evaluation..."
                    value={question.rubric || ''}
                    onChange={(e) => updateQuestion(question.id, { rubric: e.target.value })}
                    rows={4}
                    helperText="This will be used by AI to grade student answers"
                  />
                )}

                <div className="flex gap-2">
                  <Button size="sm" variant="primary" onClick={() => setEditingQuestionId(null)}>
                    <Save className="h-4 w-4 mr-1" />
                    Done
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setShowDeleteConfirm(question.id)}>
                    <Trash2 className="h-4 w-4 mr-1" />
                    Delete
                  </Button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="font-medium text-gray-900">{question.text}</span>
                  <span className="px-2 py-0.5 text-xs rounded-full bg-gray-100 text-gray-600 capitalize">
                    {question.type}
                  </span>
                  <span className="px-2 py-0.5 text-xs rounded-full bg-primary-100 text-primary-700">
                    {question.maxMarks} marks
                  </span>
                </div>
                {question.type === 'objective' && question.options && (
                  <div className="space-y-1 text-sm text-gray-600">
                    {question.options.map((opt, optIdx) => (
                      <div key={optIdx} className="flex items-center gap-2">
                        <span className="w-6 text-sm font-medium">{String.fromCharCode(65 + optIdx)}.</span>
                        <span>{opt}</span>
                        {question.correctAnswer === String.fromCharCode(65 + optIdx) && (
                          <span className="text-green-600 text-xs">✓ Correct</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {question.type === 'subjective' && question.rubric && (
                  <p className="text-sm text-gray-500 mt-2 line-clamp-2">Rubric: {question.rubric}</p>
                )}
                <Button variant="ghost" size="sm" onClick={() => setEditingQuestionId(question.id)}>
                  Edit Question
                </Button>
              </div>
            )}
          </div>
        </div>
      </Card>
    );
  };

  if (isSubmitting) {
    return <LoadingSpinner fullScreen message="Creating test..." />;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Create New Test</h1>
          <p className="text-gray-600 mt-1">Build assessments with AI auto-grading</p>
        </div>
        <Button variant="outline" onClick={() => navigate('/teacher/manage-tests')}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Tests
        </Button>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700" role="alert">
          {error}
        </div>
      )}

      {/* Test Details */}
      <Card padding="md">
        <CardHeader>
          <CardTitle className="text-lg">Test Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Input
            label="Test Title"
            placeholder="e.g., Chapter 1: Matter in Our Surroundings"
            value={testTitle}
            onChange={(e) => setTestTitle(e.target.value)}
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Subject"
              placeholder="Select subject"
              options={subjects.map(s => ({ value: s, label: s }))}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
            />
            <Input
              label="Time Limit (minutes, optional)"
              type="number"
              placeholder="e.g., 60"
              value={timeLimit}
              onChange={(e) => setTimeLimit(e.target.value)}
              min={1}
              max={300}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Classes & Sections</label>
            <div className="flex flex-wrap gap-2">
              {classSections.map(cls => (
                <label
                  key={cls.id}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm border-2 cursor-pointer transition-colors ${
                    selectedClassIds.includes(cls.id)
                      ? 'border-primary-500 bg-primary-50 text-primary-700'
                      : 'border-gray-200 text-gray-600 hover:border-gray-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selectedClassIds.includes(cls.id)}
                    onChange={(e) => setSelectedClassIds(
                      e.target.checked
                        ? [...selectedClassIds, cls.id]
                        : selectedClassIds.filter(id => id !== cls.id)
                    )}
                    className="h-4 w-4 text-primary-600 focus:ring-primary-500 rounded"
                  />
                  {cls.name}
                </label>
              ))}
            </div>
            {selectedClassIds.length === 0 && (
              <p className="mt-1 text-sm text-red-600">Please select at least one class</p>
            )}
            <button
              type="button"
              onClick={() => setShowNewClassForm(!showNewClassForm)}
              className="mt-2 text-sm text-primary-600 hover:text-primary-700 font-medium flex items-center gap-1"
            >
              <Plus className="h-4 w-4" />
              Add New Class
            </button>
            {showNewClassForm && (
              <form onSubmit={handleAddClass} className="mt-2 space-y-2 p-3 bg-gray-50 rounded-lg border">
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    label="Class Number"
                    type="number"
                    placeholder="e.g., 9"
                    value={newClassNumber}
                    onChange={(e) => setNewClassNumber(e.target.value)}
                    min={1}
                    max={12}
                    required
                  />
                  <Input
                    label="Section"
                    type="text"
                    placeholder="e.g., A"
                    value={newSection}
                    onChange={(e) => setNewSection(e.target.value.toUpperCase())}
                    maxLength={1}
                    required
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="submit" size="sm">Add Class</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setShowNewClassForm(false)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Questions */}
      <Card padding="md">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg">Questions ({questions.length})</CardTitle>
            <Button variant="primary" onClick={addQuestion}>
              <Plus className="h-4 w-4 mr-2" />
              Add Question
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {questions.length === 0 ? (
            <div className="text-center py-12">
              <BookOpen className="mx-auto h-12 w-12 text-gray-300 mb-3" />
              <h3 className="text-lg font-medium text-gray-900">No questions yet</h3>
              <p className="text-gray-500 mt-1">Click "Add Question" to start building your test</p>
            </div>
          ) : (
            <div className="space-y-4">
              {questions.map((question, index) => renderQuestionCard(question, index))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Submit */}
      <Card padding="md">
        <CardContent className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="text-sm text-gray-600">
            <p>Total Questions: <span className="font-medium">{questions.length}</span></p>
            <p>Total Marks: <span className="font-medium">{questions.reduce((sum, q) => sum + q.maxMarks, 0)}</span></p>
          </div>
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => navigate('/teacher/manage-tests')}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSubmit} isLoading={isSubmitting} disabled={questions.length === 0}>
              <Flag className="h-4 w-4 mr-2" />
              Create Test
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Delete Confirm Modal */}
      <ConfirmDialog
        isOpen={!!showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(null)}
        title="Delete Question"
        message="Are you sure you want to delete this question? This action cannot be undone."
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
        onConfirm={() => showDeleteConfirm && deleteQuestion(showDeleteConfirm)}
      />
    </div>
  );
}