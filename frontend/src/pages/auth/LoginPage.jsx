import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { ChevronDown, Eye, EyeOff } from 'lucide-react';
import hostelLogo from '../../assets/hostel-logo.jpg';
import { ROLE_HOME, useAuth } from '../../context/AuthContext';
import { getErrorMessage } from '../../api/client';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { FullPageSpinner } from '../../components/ui/Spinner';

const schema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

// Never offered on a production build unless asked for (e.g. a demo server).
const SHOW_DEMO_ACCOUNTS = import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO_ACCOUNTS === 'true';
const DEMO_PASSWORD = 'Password@123';
const DEMO_ACCOUNTS = [
  { label: 'Super admin', email: 'super@hms.dev' },
  { label: 'Org admin', email: 'admin@git.edu' },
  { label: 'Boys hostel manager', email: 'boys.manager@git.edu' },
  { label: 'Girls hostel manager', email: 'girls.manager@git.edu' },
  { label: 'Warden (male)', email: 'warden.male@git.edu' },
  { label: 'Warden (female)', email: 'warden.female@git.edu' },
  { label: 'Mess manager (boys)', email: 'mess.manager@git.edu' },
  { label: 'Mess manager (girls)', email: 'mess.manager.girls@git.edu' },
  { label: 'Caretaker (girls)', email: 'caretaker@git.edu' },
  { label: 'Caretaker (boys)', email: 'caretaker.boys@git.edu' },
  { label: 'Security', email: 'security@git.edu' },
  { label: 'Student (male)', email: 'student01@git.edu' },
  { label: 'Student (female)', email: 'student1501@git.edu' },
  { label: 'Invalid email format', email: 'invalid-email' },
  { label: 'Unknown account', email: 'invalid@git.edu' },
];

/** Only allow same-app relative redirects (no protocol-relative or backslash tricks). */
function safeRedirect(path) {
  return typeof path === 'string' && /^\/(?![/\\])/.test(path) && !path.includes('\\') ? path : null;
}

export default function LoginPage() {
  const { status, user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  const currentEmail = watch('email');

  if (status === 'loading') return <FullPageSpinner />;
  if (status === 'authenticated' && user) {
    // Go back to the page the visitor was redirected from (ProtectedRoute stores it), else their home.
    const from = safeRedirect(location.state?.from);
    return <Navigate to={from && from !== '/' ? from : ROLE_HOME[user.role]} replace />;
  }

  const onSubmit = handleSubmit(async (values) => {
    setFormError('');
    try {
      const signedIn = await login(values);
      toast.success(`Welcome back, ${signedIn.name.split(' ')[0]}!`);
      const from = safeRedirect(location.state?.from);
      navigate(from && from !== '/' ? from : ROLE_HOME[signedIn.role], { replace: true });
    } catch (err) {
      setFormError(getErrorMessage(err, 'Could not sign in'));
    }
  });

  const fillDemo = (email) => {
    setValue('email', email, { shouldValidate: true });
    setValue('password', DEMO_PASSWORD, { shouldValidate: true });
    setFormError('');
  };

  return (
    <div className="relative flex min-h-full w-full items-center justify-center overflow-y-auto no-scrollbar bg-[#f6f2ff] px-4 py-8">
      {/* Soft animated purple mesh backdrop */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="animate-mesh-float absolute -left-32 -top-32 h-[30rem] w-[30rem] rounded-full bg-purple-300/45 blur-3xl" />
        <div className="animate-mesh-float-reverse absolute -bottom-36 -right-24 h-[34rem] w-[34rem] rounded-full bg-fuchsia-300/35 blur-3xl" />
        <div className="absolute left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 rounded-full bg-violet-200/40 blur-3xl" />
      </div>

      {/* Centered white login card */}
      <main className="animate-card-rise relative z-10 w-full max-w-[420px] rounded-2xl border border-purple-100/80 bg-white p-7 shadow-[0_20px_50px_-15px_rgba(88,28,135,0.16),0_4px_12px_-2px_rgba(15,23,42,0.05)] sm:p-9">
        {/* Brand logo */}
        <div className="flex justify-center">
          <img
            src={hostelLogo}
            alt="Hostel Management System"
            className="h-24 w-24 select-none object-contain mix-blend-multiply sm:h-28 sm:w-28"
          />
        </div>

        <h1 className="mt-3 text-center text-lg font-semibold tracking-tight text-purple-600">Hi, Welcome Back!</h1>

        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2.5 text-sm font-medium text-red-700"
            >
              {formError}
            </div>
          )}

          <Input
            label="Email"
            type="email"
            autoComplete="username"
            placeholder="Enter your email"
            className="[&_input]:bg-slate-50/80"
            error={errors.email?.message}
            {...register('email')}
          />

          <div className="relative">
            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              error={errors.password?.message}
              className="[&_input]:bg-slate-50/80 [&_input]:pr-10"
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2.5 top-[23px] rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          <div className="pt-1">
            <Button type="submit" className="h-10 w-full text-sm font-semibold" loading={isSubmitting}>
              Login
            </Button>
          </div>
        </form>

        {/* Compact demo accounts toggle */}
        {SHOW_DEMO_ACCOUNTS && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setDemoOpen((o) => !o)}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-50 hover:text-slate-700"
              aria-expanded={demoOpen}
            >
              <span>Demo accounts</span>
              <ChevronDown
                className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${demoOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {demoOpen && (
              <div className="mt-2 grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto no-scrollbar rounded-xl border border-slate-100 bg-slate-50/70 p-2">
                {DEMO_ACCOUNTS.map((account) => {
                  const active = currentEmail === account.email;
                  return (
                    <button
                      key={account.email}
                      type="button"
                      onClick={() => fillDemo(account.email)}
                      className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition ${
                        active
                          ? 'border-purple-400 bg-purple-50 text-purple-800'
                          : 'border-slate-200/70 bg-white text-slate-700 hover:border-purple-300 hover:bg-purple-50/40'
                      }`}
                    >
                      <span className="block truncate font-semibold">{account.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
