import { Outlet, NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from './ui';
import { LogOut, Menu, X, BookOpen, BarChart2, Home, PlusCircle, FileText, Download } from 'lucide-react';
import { useState, ReactNode } from 'react';

export function Layout({ children }: { children?: ReactNode }) {
  const { role, user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isStudent = role === 'student';
  const isTeacher = role === 'teacher';

  const navItems = isStudent
    ? [
        { path: '/student/dashboard', label: 'Dashboard', icon: Home },
        { path: '/student/marks', label: 'My Marks', icon: BarChart2 },
      ]
    : isTeacher
    ? [
        { path: '/teacher/dashboard', label: 'Dashboard', icon: Home },
        { path: '/teacher/create-test', label: 'Create Test', icon: PlusCircle },
        { path: '/teacher/manage-tests', label: 'Manage Tests', icon: FileText },
        { path: '/teacher/marksheet', label: 'Class Marksheet', icon: Download },
      ]
    : [];

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Mobile header */}
      <header className="lg:hidden bg-white border-b border-gray-200 sticky top-0 z-40">
        <div className="flex items-center justify-between h-16 px-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
            <div className="flex items-center gap-2">
              <BookOpen className="h-7 w-7 text-primary-600" />
              <span className="text-xl font-bold text-gray-900">Priyanka Ma'am's Portal</span>
            </div>
          </div>
          {user && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600 hidden sm:block">
                {role === 'student' ? (user as any).fullName : (user as any).name}
              </span>
              <Button variant="ghost" size="sm" onClick={logout}>
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
        {mobileMenuOpen && (
          <div className="px-4 pb-4 border-t border-gray-200">
            <nav className="flex flex-col gap-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-primary-50 text-primary-700'
                        : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                    }`
                  }
                >
                  <item.icon className="h-5 w-5 flex-shrink-0" />
                  {item.label}
                </NavLink>
              ))}
              {user && (
                <button
                  onClick={() => { logout(); setMobileMenuOpen(false); }}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 transition-colors mt-2"
                >
                  <LogOut className="h-5 w-5" />
                  Logout
                </button>
              )}
            </nav>
          </div>
        )}
      </header>

      <div className="flex">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:z-30 bg-white border-r border-gray-200">
          <div className="flex flex-col h-full">
            {/* Logo */}
            <div className="flex items-center gap-3 p-6 border-b border-gray-200">
              <BookOpen className="h-9 w-9 text-primary-600" />
              <div>
                <h1 className="text-lg font-bold text-gray-900">Priyanka Ma'am's</h1>
                <p className="text-xs text-gray-500">AI Study & Auto-Grading Portal</p>
              </div>
            </div>

            {/* Navigation */}
            <nav className="flex-1 p-4 space-y-1 overflow-y-auto" role="navigation" aria-label="Main navigation">
              {navItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-primary-50 text-primary-700'
                        : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                    }`
                  }
                >
                  <item.icon className="h-5 w-5 flex-shrink-0" />
                  {item.label}
                </NavLink>
              ))}
            </nav>

            {/* User info & logout */}
            {user && (
              <div className="p-4 border-t border-gray-200">
                <div className="flex items-center gap-3 mb-3">
                  <div className={`h-10 w-10 rounded-full flex items-center justify-center text-white font-medium ${
                    role === 'student' ? 'bg-primary-600' : 'bg-secondary-600'
                  }`}>
                    {role === 'student' ? (user as any).fullName.charAt(0) : (user as any).name.charAt(0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">
                      {role === 'student' ? (user as any).fullName : (user as any).name}
                    </p>
                    <p className="text-xs text-gray-500 capitalize">{role}</p>
                  </div>
                </div>
                <Button variant="outline" fullWidth onClick={logout} className="text-red-600 border-red-300 hover:bg-red-50">
                  <LogOut className="h-4 w-4 mr-2" />
                  Logout
                </Button>
              </div>
            )}
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 lg:ml-64 min-h-screen">
          <div className="p-4 lg:p-6 lg:pt-8">
            {children ?? <Outlet />}
          </div>
        </main>
      </div>
    </div>
  );
}