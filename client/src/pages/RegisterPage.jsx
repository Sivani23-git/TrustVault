import { useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, UserPlus } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validatePassword(password) {
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (new TextEncoder().encode(password).length > 72) {
    return 'Password must not exceed 72 bytes.';
  }
  if (
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/\d/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    return 'Password must include uppercase, lowercase, number, and special character.';
  }
  return '';
}

export default function RegisterPage() {
  const { isAuthenticated, loading: authLoading, register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!authLoading && isAuthenticated) {
    return <Navigate to="/vault" replace />;
  }

  const validate = () => {
    const errors = {};
    const trimmedName = form.name.trim();
    const trimmedEmail = form.email.trim();

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      errors.name = 'Name must be between 2 and 80 characters long.';
    }
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    const passwordError = validatePassword(form.password);
    if (passwordError) {
      errors.password = passwordError;
    }

    if (form.confirmPassword !== form.password) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    return errors;
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (serverError) {
      setServerError('');
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setServerError('');
    setSuccessMessage('');

    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      await register({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
      });
      setSuccessMessage('Account created! Redirecting to sign in...');
      navigate('/login', {
        replace: true,
        state: {
          message: 'Registration successful. Sign in with your new credentials.',
        },
      });
    } catch (err) {
      setServerError(err.message || 'Unable to register account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pastel-card mx-auto max-w-md p-6 sm:p-8">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#BDD7F2] bg-[#DCEBFA] text-[#2E4C6B]">
          <UserPlus className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold text-[#594568]">Create TrustVault Account</h1>
          <p className="text-xs text-[#6B5F75]">Protected with bcrypt password hashing</p>
        </div>
      </div>

      {successMessage && (
        <div className="pastel-alert-success mt-5">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {serverError && (
        <div role="alert" className="pastel-alert-error mt-5">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        <div>
          <label htmlFor="register-name" className="block text-sm font-medium text-[#594568]">
            Full name
          </label>
          <input
            id="register-name"
            name="name"
            type="text"
            autoComplete="name"
            value={form.name}
            onChange={handleChange}
            disabled={submitting}
            placeholder="Ada Lovelace"
            className="pastel-input mt-1.5 disabled:opacity-60"
          />
          {fieldErrors.name && (
            <p className="mt-1 text-xs font-medium text-[#8B2B4B]">{fieldErrors.name}</p>
          )}
        </div>

        <div>
          <label htmlFor="register-email" className="block text-sm font-medium text-[#594568]">
            Email address
          </label>
          <input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={handleChange}
            disabled={submitting}
            placeholder="you@example.com"
            className="pastel-input mt-1.5 disabled:opacity-60"
          />
          {fieldErrors.email && (
            <p className="mt-1 text-xs font-medium text-[#8B2B4B]">{fieldErrors.email}</p>
          )}
        </div>

        <div>
          <label htmlFor="register-password" className="block text-sm font-medium text-[#594568]">
            Password
          </label>
          <input
            id="register-password"
            name="password"
            type="password"
            autoComplete="new-password"
            value={form.password}
            onChange={handleChange}
            disabled={submitting}
            placeholder="Min 8 chars, upper, lower, number, symbol"
            className="pastel-input mt-1.5 disabled:opacity-60"
          />
          {fieldErrors.password && (
            <p className="mt-1 text-xs font-medium text-[#8B2B4B]">{fieldErrors.password}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="register-confirm-password"
            className="block text-sm font-medium text-[#594568]"
          >
            Confirm password
          </label>
          <input
            id="register-confirm-password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            value={form.confirmPassword}
            onChange={handleChange}
            disabled={submitting}
            placeholder="Re-enter your password"
            className="pastel-input mt-1.5 disabled:opacity-60"
          />
          {fieldErrors.confirmPassword && (
            <p className="mt-1 text-xs font-medium text-[#8B2B4B]">{fieldErrors.confirmPassword}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="pastel-btn-primary w-full py-2.5"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {submitting ? 'Creating account...' : 'Create Account'}
        </button>
      </form>

      <div className="mt-6 flex items-center justify-between text-sm">
        <Link to="/login" className="font-medium text-[#594568] underline decoration-[#CDBCEB] underline-offset-4 hover:text-[#342D3A]">
          ← Already have an account? Sign In
        </Link>
        <Link to="/" className="text-[#6B5F75] hover:text-[#594568]">
          Home
        </Link>
      </div>
    </div>
  );
}
