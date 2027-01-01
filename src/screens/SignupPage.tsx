import { useState } from 'react';
import { useNavigate } from '../lib/router';
import { register } from '../lib/tauri/commands';
import { useAuthStore } from '../stores/useAuthStore';
import AuthShell, { AuthError, AuthField, AuthSubmit } from '../components/auth/AuthShell';

export default function SignupPage() {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const authLogin = useAuthStore((s) => s.login);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }

    setLoading(true);
    try {
      const res = await register(username, password, fullName, 'teacher');
      if (res.success) {
        authLogin(res.user);
        navigate('/home');
      } else {
        setError(res.message);
      }
    } catch (err) {
      setError(typeof err === 'string' ? err : 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="For teachers and head teachers."
      switchText="Already have an account?"
      switchLabel="Sign in"
      switchTo="/login"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <AuthField label="Full name" value={fullName} onChange={setFullName} autoComplete="name" />
        <AuthField
          label="Username"
          value={username}
          onChange={(v) => setUsername(v.toLowerCase().replace(/\s/g, ''))}
          autoComplete="username"
        />
        <AuthField label="Password (6 or more characters)" value={password} onChange={setPassword} autoComplete="new-password" password />
        <AuthField label="Confirm password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" password />
        <AuthError message={error} />
        <AuthSubmit loading={loading}>{loading ? 'Creating account...' : 'Continue'}</AuthSubmit>
      </form>
    </AuthShell>
  );
}
