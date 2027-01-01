import { useState, useEffect } from 'react';
import { useNavigate } from '../lib/router';
import { login, isTauri } from '../lib/tauri/commands';
import { useAuthStore } from '../stores/useAuthStore';
import AuthShell, { AuthError, AuthField, AuthSubmit } from '../components/auth/AuthShell';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const authLogin = useAuthStore((s) => s.login);
  const logout = useAuthStore((s) => s.logout);

  // Clear any stale auth when landing on login page
  useEffect(() => {
    logout();
  }, [logout]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await login(username, password);
      if (res.success && res.user.role !== 'teacher') {
        setError('This version of SkoolBox is for teachers. Sign up with a teacher account.');
      } else if (res.success) {
        authLogin(res.user);
        navigate('/home');
      } else {
        setError(res.message);
      }
    } catch {
      setError('Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to prepare your lessons."
      switchText="Don't have an account?"
      switchLabel="Sign up"
      switchTo="/signup"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <AuthField label="Username" value={username} onChange={setUsername} autoComplete="username" />
        <AuthField label="Password" value={password} onChange={setPassword} autoComplete="current-password" password />
        <AuthError message={error} />
        <AuthSubmit loading={loading}>{loading ? 'Signing in...' : 'Continue'}</AuthSubmit>
      </form>

      {/* Demo credentials: only the online demo has them. The installed app starts empty. */}
      {!isTauri && (
        <p className="mt-4 text-center text-xs text-text-muted">Demo: teacher / teacher123</p>
      )}
    </AuthShell>
  );
}
