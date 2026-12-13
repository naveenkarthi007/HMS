import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { BedDouble, Building2, ChevronDown, Eye, EyeOff, LogIn, ShieldCheck, Sparkles } from 'lucide-react';
import { ROLE_HOME, useAuth } from '../../context/AuthContext';
import { getErrorMessage } from '../../api/client';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { FullPageSpinner } from '../../components/ui/Spinner';

const schema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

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
  const [demoOpen, setDemoOpen] = useState(true);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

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
    <div className="flex h-full w-full overflow-y-auto no-scrollbar bg-[#faf8ff]">
      {/* Left purple architectural hero panel */}
      <aside className="relative hidden lg:flex lg:w-[46%] xl:w-[44%] shrink-0 flex-col justify-between overflow-hidden bg-gradient-to-br from-purple-700 via-violet-700 to-purple-900 p-12 text-white">
        <div
          className="pointer-events-none absolute inset-0 opacity-40 bg-[radial-gradient(rgba(255,255,255,0.18)_1px,transparent_1px)] [background-size:24px_24px]"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-fuchsia-400/25 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-32 -right-20 h-96 w-96 rounded-full bg-purple-400/25 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-purple-700 shadow-soft-md">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-base font-bold tracking-tight text-white">HostelOS</p>
            <p className="text-xs font-medium text-purple-200">Campus Operations Suite</p>
          </div>
        </div>

        <div className="relative z-10 my-auto py-10">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
            <Sparkles className="h-3.5 w-3.5 text-purple-200" />
            Built for colleges &amp; institutes
          </span>
          <h2 className="mt-5 text-3xl font-bold leading-tight tracking-[-0.025em] text-white xl:text-4xl">
            Campus living,
            <span className="block text-purple-200">effortlessly orchestrated.</span>
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-purple-100/90">
            Unify room allocations, student attendance, mess dining, leave approvals, and smart-card gate security in one
            fast workspace.
          </p>

          <div className="mt-8 space-y-3">
            {[
              {
                icon: BedDouble,
                title: 'Smart Room & Bed Allocation',
                desc: 'Real-time occupancy across blocks, floors, and room types.',
              },
              {
                icon: ShieldCheck,
                title: 'Gate & Visitor Smart Pass',
                desc: 'QR-backed visitor check-ins, outings, and warden approvals.',
              },
            ].map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="flex items-start gap-3.5 rounded-2xl border border-white/20 bg-white/10 p-4 backdrop-blur-md"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-purple-700 shadow-sm">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">{title}</p>
                  <p className="mt-0.5 text-xs text-purple-100/90">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-xs text-purple-200">
          Role-based portals for Admins, Wardens, Caretakers, Security &amp; Students
        </p>
      </aside>

      {/* Right sign-in column */}
      <div className="relative flex min-h-full flex-1 items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-7 flex flex-col items-center text-center lg:items-start lg:text-left">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-600 to-violet-600 text-white shadow-glow-primary lg:hidden">
              <Building2 className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-bold tracking-[-0.02em] text-slate-900 sm:text-[1.75rem]">Welcome back</h1>
            <p className="mt-1 text-sm text-slate-500">Sign in to access your hostel workspace</p>
          </div>

          <div className="card p-6 shadow-soft-md sm:p-8">
            <form onSubmit={onSubmit} className="space-y-5" noValidate>
              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2.5 text-sm font-medium text-red-700"
                >
                  {formError}
                </div>
              )}
              <Input
                label="Email address"
                type="email"
                autoComplete="username"
                placeholder="you@institute.edu"
                error={errors.email?.message}
                {...register('email')}
              />
              <div className="relative">
                <Input
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  error={errors.password?.message}
                  className="[&_input]:pr-10"
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-[31px] rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button type="submit" className="h-11 w-full text-sm font-semibold" loading={isSubmitting} icon={LogIn}>
                Sign in
              </Button>
            </form>
          </div>

          <div className="card mt-4 overflow-hidden">
            <button
              type="button"
              onClick={() => setDemoOpen((o) => !o)}
              className="flex w-full items-center justify-between px-5 py-3.5 text-left transition hover:bg-slate-50/80"
              aria-expanded={demoOpen}
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">Demo accounts</p>
                <p className="text-[11px] text-slate-400">
                  Click any role to auto-fill · Password:{' '}
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-700">{DEMO_PASSWORD}</code>
                </p>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${demoOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {demoOpen && (
              <div className="border-t border-slate-100 bg-slate-50/50 p-3.5">
                <div className="grid max-h-60 grid-cols-2 gap-2 overflow-y-auto no-scrollbar">
                  {DEMO_ACCOUNTS.map((account) => (
                    <button
                      key={account.email}
                      type="button"
                      onClick={() => fillDemo(account.email)}
                      className="group rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-left text-xs shadow-[0_1px_2px_rgba(15,23,42,0.02)] transition hover:border-primary-300 hover:bg-primary-50/50"
                    >
                      <span className="block font-semibold text-slate-800 group-hover:text-primary-700">
                        {account.label}
                      </span>
                      <span className="block truncate text-[11px] text-slate-500">{account.email}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
