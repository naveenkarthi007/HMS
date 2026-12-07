import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { KeyRound, LogOut } from 'lucide-react';
import { authApi } from '../../api/auth';
import { getErrorMessage, getFieldErrors } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { passwordSchema } from '../../lib/validation';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import OrgLogo from '../../components/ui/OrgLogo';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'Enter the password you signed in with'),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] })
  .refine((v) => v.newPassword !== v.currentPassword, {
    message: 'Choose a password different from the one you were given',
    path: ['newPassword'],
  });

/**
 * Shown instead of the app when the account's password was set by an admin (new account,
 * CSV import or reset). The API refuses every other request until a new password is chosen.
 */
export default function SetPasswordPage() {
  const { user, logout, passwordChanged } = useAuth();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });
  const mutation = useMutation({ mutationFn: authApi.changePassword, meta: { silent: true } });

  const onSubmit = handleSubmit(async ({ currentPassword, newPassword }) => {
    try {
      const result = await mutation.mutateAsync({ currentPassword, newPassword });
      passwordChanged(result);
      toast.success('Password saved. Welcome!');
    } catch (err) {
      const fields = getFieldErrors(err);
      if (fields.currentPassword) setError('currentPassword', { message: fields.currentPassword });
      else if (fields.newPassword) setError('newPassword', { message: fields.newPassword });
      else toast.error(getErrorMessage(err, 'Could not save the password'));
    }
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-100 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          {user?.organisation ? (
            <div className="mb-4 flex flex-col items-center gap-2">
              <OrgLogo org={user.organisation} size="lg" />
              <p className="text-sm font-medium text-gray-700">{user.organisation.name}</p>
            </div>
          ) : (
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-600 text-white shadow-soft-lg">
              <KeyRound className="h-6 w-6" />
            </div>
          )}
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900">Choose your own password</h1>
          <p className="mt-1 text-sm text-gray-500">
            Hi {user?.name?.split(' ')[0]}, your password was set by the hostel office. Choose a new one that only you
            know before continuing.
          </p>
        </div>
        <div className="card p-6 sm:p-8">
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <Input
              label="Current password"
              type="password"
              autoComplete="current-password"
              error={errors.currentPassword?.message}
              {...register('currentPassword')}
            />
            <Input
              label="New password"
              type="password"
              autoComplete="new-password"
              hint="At least 8 characters with a letter and a number"
              error={errors.newPassword?.message}
              {...register('newPassword')}
            />
            <Input
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              error={errors.confirmPassword?.message}
              {...register('confirmPassword')}
            />
            <Button type="submit" className="w-full" loading={mutation.isPending} icon={KeyRound}>
              Save password
            </Button>
          </form>
        </div>
        <button
          type="button"
          onClick={() => logout()}
          className="mx-auto mt-4 flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"
        >
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
    </div>
  );
}
