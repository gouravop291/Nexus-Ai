import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Button, Input, Card, CardHeader, CardTitle, CardDescription, CardFooter } from '../../components/ui';
import { BookOpen, Lock, ArrowLeft } from 'lucide-react';

export function TeacherLogin() {
  const { loginTeacher } = useAuth();
  const navigate = useNavigate();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    const result = await loginTeacher(pin);
    setIsLoading(false);

    if (result.success) {
      navigate('/teacher/dashboard');
    } else {
      setError(result.error || 'Login failed. Please try again.');
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-4">
      <Card className="w-full max-w-md" variant="elevated" padding="lg">
        <CardHeader className="text-center pb-6">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-secondary-100 text-secondary-600">
            <BookOpen className="h-8 w-8" />
          </div>
          <CardTitle className="text-2xl">Teacher Portal</CardTitle>
          <CardDescription>Enter your PIN to access the teacher dashboard</CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm" role="alert">
              {error}
            </div>
          )}

          <Input
            label="Teacher PIN"
            type="password"
            placeholder="Enter your 4-digit PIN"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            error={pin ? undefined : 'PIN is required'}
            required
            autoComplete="current-password"
            maxLength={6}
            inputMode="numeric"
            autoFocus
          />

          <Button type="submit" fullWidth isLoading={isLoading} className="mt-2">
            <Lock className="h-4 w-4" />
            Sign In
          </Button>
        </form>

        <CardFooter className="flex flex-col gap-3 pt-6">
          <Link to="/" className="text-center text-sm text-gray-500 hover:text-gray-700 flex items-center justify-center gap-1">
            <ArrowLeft className="h-4 w-4" />
            Back to Student Portal
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}