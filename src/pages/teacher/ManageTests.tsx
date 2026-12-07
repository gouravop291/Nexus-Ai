import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getTests, deleteTest, updateTest, createTest } from '../../services/firebase';
import { Button, Card, CardContent, ConfirmDialog, LoadingSpinner, Table, Select } from '../../components/ui';
import { Test } from '../../types';
import { Edit, Trash2, Eye, Copy, Download, PlusCircle, Search } from 'lucide-react';
import { format } from 'date-fns';

export function ManageTests() {
  const navigate = useNavigate();
  const [tests, setTests] = useState<Test[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    loadTests();
  }, []);

  const loadTests = async () => {
    setLoading(true);
    try {
      const allTests = await getTests();
      setTests(allTests);
    } catch (err) {
      setError('Failed to load tests');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteTest(id);
      setTests(prev => prev.filter(t => t.id !== id));
    } catch (err) {
      setError('Failed to delete test');
      console.error(err);
    } finally {
      setDeletingId(null);
      setShowDeleteConfirm(null);
    }
  };

  const handleDuplicate = async (test: Test) => {
    try {
      const duplicatedTest: Omit<Test, 'id' | 'createdAt'> = {
        ...test,
        title: `${test.title} (Copy)`,
        isActive: false,
        createdBy: 'teacher-priyanka',
      };
      await createTest(duplicatedTest);
      loadTests();
    } catch (err) {
      setError('Failed to duplicate test');
      console.error(err);
    }
  };

  const toggleActive = async (test: Test) => {
    try {
      await updateTest(test.id, { isActive: !test.isActive });
      setTests(prev => prev.map(t => t.id === test.id ? { ...t, isActive: !t.isActive } : t));
    } catch (err) {
      setError('Failed to update test');
      console.error(err);
    }
  };

  const filteredTests = tests.filter(test => {
    const matchesSearch = test.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      test.subject.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesSubject = !subjectFilter || test.subject === subjectFilter;
    return matchesSearch && matchesSubject;
  });

  const subjects = [...new Set(tests.map(t => t.subject))].filter(Boolean);

  if (loading) {
    return <LoadingSpinner fullScreen message="Loading tests..." />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Manage Tests</h1>
          <p className="text-gray-600 mt-1">View, edit, duplicate, or delete tests</p>
        </div>
        <Button variant="primary" onClick={() => navigate('/teacher/create-test')}>
          <PlusCircle className="h-4 w-4 mr-2" />
          Create New Test
        </Button>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 flex items-center justify-between" role="alert">
          {error}
          <button onClick={() => setError('')} className="text-red-500 hover:text-red-700">×</button>
        </div>
      )}

      {/* Filters */}
      <Card padding="md" variant="outlined">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search tests..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <Select
            label="Subject"
            placeholder="All subjects"
            options={[{ value: '', label: 'All subjects' }, ...subjects.map(s => ({ value: s, label: s }))]}
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="w-full sm:w-48"
          />
        </div>
      </Card>

      {/* Tests Table */}
      <Card padding="none">
        <CardContent className="p-0">
          {filteredTests.length === 0 ? (
            <div className="text-center py-12">
              <Search className="mx-auto h-12 w-12 text-gray-300 mb-3" />
              <h3 className="text-lg font-medium text-gray-900">No tests found</h3>
              <p className="text-gray-500 mt-1">
                {searchTerm || subjectFilter ? 'Try adjusting your filters' : 'Create your first test to get started'}
              </p>
              {!searchTerm && !subjectFilter && (
                <Button variant="primary" onClick={() => navigate('/teacher/create-test')} className="mt-4">
                  <PlusCircle className="h-4 w-4 mr-2" />
                  Create Test
                </Button>
              )}
            </div>
          ) : (
            <Table<Test>
              columns={[
                { key: 'title', header: 'Test', render: (row) => (
                  <div>
                    <p className="font-medium text-gray-900">{row.title}</p>
                    <p className="text-xs text-gray-500">{row.subject}</p>
                  </div>
                )},
                { key: 'classSectionNames', header: 'Classes', render: (row) => (
                  <div className="flex flex-wrap gap-1">
                    {row.classSectionNames.map(name => (
                      <span key={name} className="px-2 py-0.5 text-xs rounded-full bg-gray-100 text-gray-600">
                        {name}
                      </span>
                    ))}
                  </div>
                )},
                { key: 'questions', header: 'Questions', render: (row) => (
                  <span className="text-sm text-gray-900">{row.questions.length}</span>
                )},
                { key: 'totalMarks', header: 'Total Marks', render: (row) => (
                  <span className="text-sm font-medium text-gray-900">{row.totalMarks}</span>
                )},
                { key: 'timeLimitMinutes', header: 'Time Limit', render: (row) => (
                  <span className="text-sm text-gray-600">{row.timeLimitMinutes ? `${row.timeLimitMinutes} min` : 'No limit'}</span>
                )},
                { key: 'isActive', header: 'Status', render: (row) => (
                  <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                    row.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'
                  }`}>
                    {row.isActive ? 'Active' : 'Inactive'}
                  </span>
                )},
                { key: 'createdAt', header: 'Created', render: (row) => (
                  <span className="text-sm text-gray-600">{format(new Date(row.createdAt), 'MMM d, yyyy')}</span>
                )},
                { key: 'actions', header: 'Actions', render: (row) => (
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" onClick={() => navigate(`/teacher/create-test?edit=${row.id}`)} title="Edit">
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => handleDuplicate(row)} title="Duplicate">
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => toggleActive(row)} title={row.isActive ? 'Deactivate' : 'Activate'}>
                      {row.isActive ? <Eye className="h-4 w-4 text-gray-500" /> : <Eye className="h-4 w-4 text-green-600" />}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setShowDeleteConfirm(row.id)} title="Delete" className="text-red-600 hover:bg-red-50">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => navigate(`/teacher/marksheet?test=${row.id}`)} title="View Marksheet">
                      <Download className="h-4 w-4" />
                    </Button>
                  </div>
                )},
              ]}
              data={filteredTests}
              keyExtractor={(row) => row.id}
              striped
              hoverable
              compact
            />
          )}
        </CardContent>
      </Card>

      {/* Delete Confirm Modal */}
      <ConfirmDialog
        isOpen={!!showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(null)}
        onConfirm={() => showDeleteConfirm && handleDelete(showDeleteConfirm)}
        title="Delete Test"
        message="Are you sure you want to delete this test? This action cannot be undone. All submissions for this test will also be deleted."
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
        isLoading={deletingId === showDeleteConfirm}
      />
    </div>
  );
}