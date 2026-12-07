import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getClassSections, addClassSection } from '../../services/firebase';
import { Button, Input, Select, Card, CardHeader, CardTitle, CardDescription, CardFooter } from '../../components/ui';
import { UserPlus, Lock, Plus } from 'lucide-react';
import type { SelectOption } from '../../components/ui';

export function StudentRegister() {
  const { registerStudent } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [classSectionId, setClassSectionId] = useState('');
  const [classSections, setClassSections] = useState<SelectOption[]>([]);
  const [showNewClassForm, setShowNewClassForm] = useState(false);
  const [newClassNumber, setNewClassNumber] = useState('');
  const [newSection, setNewSection] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const loadClassSections = async () => {
      try {
        const sections = await getClassSections();
        setClassSections(sections.map(s => ({ value: s.id, label: s.name })));
      } catch {
        setClassSections([]);
      }
    };
    loadClassSections();
  }, []);

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassNumber || !newSection) return;

    const classNumber = parseInt(newClassNumber, 10);
    if (isNaN(classNumber) || classNumber < 1 || classNumber > 12) {
      setError('Please enter a valid class number (1-12)');
      return;
    }

    const sectionName = `Class ${classNumber}-${newSection.toUpperCase()}`;
    const exists = classSections.some(s => s.label === sectionName);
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
      setClassSections(prev => [...prev, { value: newClass.id, label: newClass.name }]);
      setClassSectionId(newClass.id);
      setShowNewClassForm(false);
      setNewClassNumber('');
      setNewSection('');
      setError('');
    } catch {
      setError('Failed to add class. Please try again.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (pin !== confirmPin) {
      setError('PINs do not match');
      return;
    }

    if (pin.length < 4) {
      setError('PIN must be at least 4 digits');
      return;
    }

    if (!classSectionId) {
      setError('Please select your class');
      return;
    }

    setIsLoading(true);

    const result = await registerStudent({ fullName, rollNumber, classSectionId, pin });
    setIsLoading(false);

    if (result.success) {
      navigate('/student/dashboard');
    } else {
      setError(result.error || 'Registration failed. Please try again.');
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-4">
      <Card className="w-full max-w-md" variant="elevated" padding="lg">
        <CardHeader className="text-center pb-6">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-primary-100 text-primary-600">
            <UserPlus className="h-8 w-8" />
          </div>
          <CardTitle className="text-2xl">Student Registration</CardTitle>
          <CardDescription>Create your account to access the portal</CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm" role="alert">
              {error}
            </div>
          )}

          <div className="space-y-4">
            <Input
              label="Full Name"
              type="text"
              placeholder="Enter your full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              error={fullName ? undefined : 'Full name is required'}
              required
              autoComplete="name"
              autoFocus
            />

            <Input
              label="Roll Number"
              type="text"
              placeholder="Enter your roll number"
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value)}
              error={rollNumber ? undefined : 'Roll number is required'}
              required
              autoComplete="username"
            />

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Class & Section</label>
              <div className="flex gap-2">
                <Select
                  placeholder="Select your class"
                  options={classSections.length > 0 ? classSections : [{ value: '', label: 'Loading classes...' } as SelectOption]}
                  value={classSectionId}
                  onChange={(e) => setClassSectionId(e.target.value)}
                  className="flex-1"
                />
                <button
                  type="button"
                  onClick={() => setShowNewClassForm(!showNewClassForm)}
                  className="px-3 py-2.5 text-gray-600 bg-gray-100 border border-gray-300 rounded-lg hover:bg-gray-200 transition-colors flex items-center gap-1"
                  aria-expanded={showNewClassForm}
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              {!classSectionId && (
                <p className="mt-1 text-sm text-red-600">Please select your class</p>
              )}
            </div>

            {showNewClassForm && (
              <form onSubmit={handleAddClass} className="space-y-3 p-4 bg-gray-50 rounded-lg border border-gray-200">
                <h4 className="text-sm font-medium text-gray-900">Add New Class</h4>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Class Number (1-12)"
                    type="number"
                    placeholder="e.g., 9"
                    value={newClassNumber}
                    onChange={(e) => setNewClassNumber(e.target.value)}
                    min={1}
                    max={12}
                    required
                  />
                  <Input
                    label="Section (A, B, C...)"
                    type="text"
                    placeholder="e.g., A"
                    value={newSection}
                    onChange={(e) => setNewSection(e.target.value.toUpperCase())}
                    maxLength={1}
                    required
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="submit" size="sm" variant="primary">
                    Add Class
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setShowNewClassForm(false)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}

            <Input
              label="PIN (4+ digits)"
              type="password"
              placeholder="Create a PIN"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              error={pin && pin.length < 4 ? 'PIN must be at least 4 digits' : undefined}
              required
              autoComplete="new-password"
              minLength={4}
              maxLength={6}
              inputMode="numeric"
            />

            <Input
              label="Confirm PIN"
              type="password"
              placeholder="Confirm your PIN"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
              error={confirmPin && confirmPin !== pin ? 'PINs do not match' : undefined}
              required
              autoComplete="new-password"
              minLength={4}
              maxLength={6}
              inputMode="numeric"
            />
          </div>

          <Button type="submit" fullWidth isLoading={isLoading} className="mt-2">
            <Lock className="h-4 w-4" />
            Create Account
          </Button>
        </form>

        <CardFooter className="flex flex-col gap-3 pt-6">
          <p className="text-center text-sm text-gray-600">
            Already have an account?{' '}
            <Link to="/" className="text-primary-600 hover:text-primary-700 font-medium">
              Sign in
            </Link>
          </p>
          <Link to="/teacher/login" className="text-center text-sm text-gray-500 hover:text-gray-700">
            Teacher Portal →
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}