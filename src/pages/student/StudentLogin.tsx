import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getClassSections } from '../../services/firebase';
import { Button, Input, Select, Card, CardHeader, CardTitle, CardDescription, CardFooter } from '../../components/ui';
import { BookOpen, Lock } from 'lucide-react';
import type { SelectOption } from '../../components/ui';

export function StudentLogin() {
  const { loginStudent } = useAuth();
  const navigate = useNavigate();
  const [rollNumber, setRollNumber] = useState('');
  const [pin, setPin] = useState('');
  const [classSectionId, setClassSectionId] = useState('');
  const [classSections, setClassSections] = useState<SelectOption[]>([]);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    const result = await loginStudent(rollNumber, classSectionId, pin);
    setIsLoading(false);

    if (result.success) {
      navigate('/student/dashboard');
    } else {
      setError(result.error || 'Login failed. Please try again.');
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-4">
      <Card className="w-full max-w-md" variant="elevated" padding="lg">
        <CardHeader className="text-center pb-6">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-primary-100 text-primary-600">
            <BookOpen className="h-8 w-8" />
          </div>
          <CardTitle className="text-2xl">Student Login</CardTitle>
          <CardDescription>Enter your credentials to access your portal</CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm" role="alert">
              {error}
            </div>
          )}

          <div className="space-y-4">
            <Select
              label="Class & Section"
              placeholder="Select your class"
              options={classSections.length > 0 ? classSections : [{ value: '', label: 'Loading classes...' }]}
              value={classSectionId}
              onChange={(e) => setClassSectionId(e.target.value)}
              error={classSectionId ? undefined : 'Please select your class'}
              required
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
              autoFocus
            />

            <Input
              label="PIN"
              type="password"
              placeholder="Enter your 4-digit PIN"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              error={pin ? undefined : 'PIN is required'}
              required
              autoComplete="current-password"
              maxLength={6}
              inputMode="numeric"
            />
          </div>

          <Button type="submit" fullWidth isLoading={isLoading} className="mt-2">
            <Lock className="h-4 w-4" />
            Sign In
          </Button>
        </form>

        <CardFooter className="flex flex-col gap-3 pt-6">
          <p className="text-center text-sm text-gray-600">
            Don't have an account?{' '}
            <Link to="/register" className="text-primary-600 hover:text-primary-700 font-medium">
              Register as a new student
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