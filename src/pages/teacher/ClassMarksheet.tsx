import { useEffect, useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getSubmissions, getTests, getClassSections, getStudents } from '../../services/firebase';
import { Button, Card, CardHeader, CardTitle, CardDescription, CardContent, Select, LoadingSpinner, Table } from '../../components/ui';
import { Submission, Test, ClassSection, Student, CSVExportRow } from '../../types';
import { Download, Filter, Funnel, X } from 'lucide-react';
import { format } from 'date-fns';

export function ClassMarksheet() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [tests, setTests] = useState<Test[]>([]);
  const [classSections, setClassSections] = useState<ClassSection[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [classFilter, setClassFilter] = useState(searchParams.get('class') || '');
  const [subjectFilter, setSubjectFilter] = useState(searchParams.get('subject') || '');
  const [testFilter, setTestFilter] = useState(searchParams.get('test') || '');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [allSubmissions, allTests, allClasses, allStudents] = await Promise.all([
        getSubmissions(),
        getTests(),
        getClassSections(),
        getStudents(),
      ]);
      setSubmissions(allSubmissions);
      setTests(allTests);
      setClassSections(allClasses);
      setStudents(allStudents);
    } catch (err) {
      setError('Failed to load marksheet data');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Suppress unused warnings
  void students;
  void error;

  // Update URL params when filters change
  useEffect(() => {
    const params = new URLSearchParams();
    if (classFilter) params.set('class', classFilter);
    if (subjectFilter) params.set('subject', subjectFilter);
    if (testFilter) params.set('test', testFilter);
    setSearchParams(params, { replace: true });
  }, [classFilter, subjectFilter, testFilter, setSearchParams]);

  // Handle test param from URL
  useEffect(() => {
    const testParam = searchParams.get('test');
    if (testParam && !testFilter) {
      setTestFilter(testParam);
    }
  }, [searchParams, testFilter]);

  const filteredSubmissions = useMemo(() => {
    return submissions.filter(submission => {
      const matchesClass = !classFilter || submission.classSectionId === classFilter;
      const matchesSubject = !subjectFilter || submission.subject === subjectFilter;
      const matchesTest = !testFilter || submission.testId === testFilter;
      return matchesClass && matchesSubject && matchesTest;
    });
  }, [submissions, classFilter, subjectFilter, testFilter]);

  const availableSubjects = useMemo(() => {
    return [...new Set(
      submissions
        .filter(s => !classFilter || s.classSectionId === classFilter)
        .map(s => s.subject)
    )].filter(Boolean);
  }, [submissions, classFilter]);

  const availableTests = useMemo(() => {
    return tests.filter(test => {
      if (classFilter && !test.classSectionIds.includes(classFilter)) return false;
      if (subjectFilter && test.subject !== subjectFilter) return false;
      return true;
    });
  }, [tests, classFilter, subjectFilter]);

  const hasActiveFilters = classFilter || subjectFilter || testFilter;

  const exportCSV = () => {
    if (filteredSubmissions.length === 0) {
      alert('No data to export');
      return;
    }

    const csvRows: CSVExportRow[] = filteredSubmissions.map(submission => ({
      class: submission.classSectionName,
      rollNo: submission.studentRollNumber,
      studentName: submission.studentName,
      subjectTest: `${submission.subject} - ${submission.testTitle}`,
      marksObtained: submission.totalMarksObtained,
      maxMarks: submission.totalMaxMarks,
      percentage: submission.percentage,
      grade: submission.grade,
      aiFeedback: submission.gradedAnswers.map(g => g.feedback).join(' | '),
      submittedAt: format(new Date(submission.submittedAt), 'yyyy-MM-dd HH:mm:ss'),
    }));

    const headers = [
      'Class',
      'Roll No',
      'Student Name',
      'Subject/Test',
      'Marks Obtained',
      'Max Marks',
      'Percentage',
      'Grade',
      'AI Feedback',
      'Submitted At',
    ];

    const escapeCsv = (value: string | number) => {
      const str = String(value);
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const csvContent = [
      headers.join(','),
      ...csvRows.map(row => Object.values(row).map(escapeCsv).join(',')),
    ].join('\n');

    // Add BOM for Excel compatibility
    const bom = '\uFEFF';
    const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `marksheet_${classFilter || 'all'}_${subjectFilter || 'all'}_${format(new Date(), 'yyyy-MM-dd')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Calculate analytics
  const analytics = useMemo(() => {
    if (filteredSubmissions.length === 0) return null;

    const totalStudents = new Set(filteredSubmissions.map(s => s.studentId)).size;
    const averagePercentage = Math.round(
      filteredSubmissions.reduce((sum, s) => sum + s.percentage, 0) / filteredSubmissions.length
    );

    const topScorers = [...filteredSubmissions]
      .sort((a, b) => b.percentage - a.percentage)
      .slice(0, 5)
      .map(s => ({
        studentName: s.studentName,
        rollNumber: s.studentRollNumber,
        percentage: s.percentage,
      }));

    // Weak topics analysis (based on lowest scoring questions across submissions)
    const questionStats: Record<string, { total: number; count: number; maxMarks: number; topic: string }> = {};
    filteredSubmissions.forEach(submission => {
      submission.gradedAnswers.forEach(ga => {
        if (!questionStats[ga.questionId]) {
          questionStats[ga.questionId] = {
            total: 0,
            count: 0,
            maxMarks: ga.maxMarks,
            topic: ga.questionText.substring(0, 50),
          };
        }
        questionStats[ga.questionId].total += ga.marksAwarded;
        questionStats[ga.questionId].count++;
      });
    });

    const weakTopics = Object.values(questionStats)
      .map(stat => ({
        topic: stat.topic,
        averageMarks: stat.count > 0 ? Math.round((stat.total / stat.count) * 100) / 100 : 0,
        maxMarks: stat.maxMarks,
      }))
      .sort((a, b) => (a.averageMarks / a.maxMarks) - (b.averageMarks / b.maxMarks))
      .slice(0, 5);

    return { totalStudents, averagePercentage, topScorers, weakTopics };
  }, [filteredSubmissions]);

  if (loading) {
    return <LoadingSpinner fullScreen message="Loading marksheet..." />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Class Marksheet</h1>
          <p className="text-gray-600 mt-1">Filter, analyze, and export student results</p>
        </div>
        <div className="flex gap-3">
          <Button variant="primary" onClick={exportCSV} disabled={filteredSubmissions.length === 0}>
            <Download className="h-4 w-4 mr-2" />
            Export CSV
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 flex items-center justify-between" role="alert">
          {error}
          <button onClick={() => setError('')} className="text-red-500 hover:text-red-700">×</button>
        </div>
      )}

      {/* Filters */}
      <Card padding="md" variant="outlined">
        <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <Filter className="h-4 w-4" />
            <span>Filters:</span>
          </div>
          <Select
            label="Class"
            placeholder="All classes"
            options={[{ value: '', label: 'All classes' }, ...classSections.map(c => ({ value: c.id, label: c.name }))]}
            value={classFilter}
            onChange={(e) => {
              setClassFilter(e.target.value);
              if (e.target.value) setSubjectFilter(''); // Reset subject when class changes
              if (e.target.value) setTestFilter(''); // Reset test when class changes
            }}
            className="w-full sm:w-48"
          />
          <Select
            label="Subject"
            placeholder="All subjects"
            options={[{ value: '', label: 'All subjects' }, ...availableSubjects.map(s => ({ value: s, label: s }))]}
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value);
              if (e.target.value) setTestFilter(''); // Reset test when subject changes
            }}
            className="w-full sm:w-48"
            disabled={!classFilter && availableSubjects.length === 0}
          />
          <Select
            label="Test"
            placeholder="All tests"
            options={[{ value: '', label: 'All tests' }, ...availableTests.map(t => ({ value: t.id, label: t.title }))]}
            value={testFilter}
            onChange={(e) => setTestFilter(e.target.value)}
            className="w-full sm:w-64"
            disabled={availableTests.length === 0}
          />
          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={() => { setClassFilter(''); setSubjectFilter(''); setTestFilter(''); }}>
              <X className="h-4 w-4 mr-1" />
              Clear All
            </Button>
          )}
        </div>
      </Card>

      {/* Analytics Summary */}
      {analytics && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card padding="md">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-primary-100 text-primary-600">
                <Download className="h-6 w-6" />
              </div>
              <div>
                <p className="text-2xl font-bold text-gray-900">{filteredSubmissions.length}</p>
                <p className="text-sm text-gray-500">Total Submissions</p>
              </div>
            </div>
          </Card>
          <Card padding="md">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-blue-100 text-blue-600">
                <Download className="h-6 w-6" />
              </div>
              <div>
                <p className="text-2xl font-bold text-gray-900">{analytics.totalStudents}</p>
                <p className="text-sm text-gray-500">Unique Students</p>
              </div>
            </div>
          </Card>
          <Card padding="md">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-green-100 text-green-600">
                <Download className="h-6 w-6" />
              </div>
              <div>
                <p className="text-2xl font-bold text-gray-900">{analytics.averagePercentage}%</p>
                <p className="text-sm text-gray-500">Class Average</p>
              </div>
            </div>
          </Card>
          <Card padding="md">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-secondary-100 text-secondary-600">
                <Download className="h-6 w-6" />
              </div>
              <div>
                <p className="text-2xl font-bold text-gray-900">{analytics.topScorers.length}</p>
                <p className="text-sm text-gray-500">Top Performers</p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Top Scorers & Weak Topics */}
      {analytics && (analytics.topScorers.length > 0 || analytics.weakTopics.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {analytics.topScorers.length > 0 && (
            <Card padding="md">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Download className="h-5 w-5 text-green-600" />
                  Top Scorers
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {analytics.topScorers.map((scorer, index) => (
                    <div key={scorer.rollNumber} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                      <div className="flex items-center gap-3">
                        <span className="w-8 h-8 rounded-full bg-primary-100 text-primary-600 flex items-center justify-center font-bold text-sm">
                          {index + 1}
                        </span>
                        <div>
                          <p className="font-medium text-gray-900">{scorer.studentName}</p>
                          <p className="text-xs text-gray-500">Roll: {scorer.rollNumber}</p>
                        </div>
                      </div>
                      <span className="text-lg font-bold text-green-600">{scorer.percentage}%</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {analytics.weakTopics.length > 0 && (
            <Card padding="md">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Download className="h-5 w-5 text-red-600" />
                  Topics Needing Attention
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {analytics.weakTopics.map((topic, index) => {
                    const percentage = topic.maxMarks > 0 ? Math.round((topic.averageMarks / topic.maxMarks) * 100) : 0;
                    return (
                      <div key={index} className="p-2 bg-gray-50 rounded-lg">
                        <div className="flex items-center justify-between mb-1">
                          <p className="text-sm font-medium text-gray-900 truncate max-w-[200px]">{topic.topic}...</p>
                          <span className="text-sm font-medium text-red-600">{percentage}%</span>
                        </div>
                        <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-red-500 rounded-full transition-all"
                            style={{ width: `${percentage}%` }}
                          />
                        </div>
                        <p className="text-xs text-gray-500 mt-1">Avg: {topic.averageMarks}/{topic.maxMarks} marks</p>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Results Table */}
      <Card padding="none">
        <CardHeader className="px-6 py-4 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg">Student Results ({filteredSubmissions.length})</CardTitle>
              <CardDescription>Click Export CSV to download filtered results</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {filteredSubmissions.length === 0 ? (
            <div className="text-center py-12">
              <Funnel className="mx-auto h-12 w-12 text-gray-300 mb-3" />
              <h3 className="text-lg font-medium text-gray-900">No results found</h3>
              <p className="text-gray-500 mt-1">Try adjusting your filters or check if students have submitted tests.</p>
            </div>
          ) : (
            <Table<Submission>
              columns={[
                { key: 'classSectionName', header: 'Class', render: (row) => (
                  <span className="px-2 py-0.5 text-xs rounded-full bg-primary-100 text-primary-700">{row.classSectionName}</span>
                )},
                { key: 'studentRollNumber', header: 'Roll No' },
                { key: 'studentName', header: 'Student Name' },
                { key: 'subjectTest', header: 'Subject / Test', render: (row) => (
                  <div>
                    <p className="font-medium text-gray-900">{row.testTitle}</p>
                    <p className="text-xs text-gray-500">{row.subject}</p>
                  </div>
                )},
                { key: 'score', header: 'Score', render: (row) => (
                  <div className="text-right">
                    <p className="font-semibold text-gray-900">{row.totalMarksObtained}/{row.totalMaxMarks}</p>
                    <p className="text-sm text-gray-500">{row.percentage}%</p>
                  </div>
                )},
                { key: 'grade', header: 'Grade', render: (row) => {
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
                    <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${gradeColors[row.grade] || 'bg-gray-100 text-gray-700'}`}>
                      {row.grade}
                    </span>
                  );
                }},
                { key: 'submittedAt', header: 'Submitted', render: (row) => (
                  <span className="text-sm text-gray-600">{format(new Date(row.submittedAt), 'MMM d, yyyy HH:mm')}</span>
                )},
              ]}
              data={filteredSubmissions.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())}
              keyExtractor={(row) => row.id}
              striped
              hoverable
              compact
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}