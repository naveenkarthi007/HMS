import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { ChefHat, Pencil, Plus, Trash2, Wrench } from 'lucide-react';
import {
  useCreateSupportStaff,
  useDeleteSupportStaff,
  useSupportStaff,
  useUpdateSupportStaff,
} from '../../hooks/useSupportStaff';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { useAccess } from '../../hooks/useAccess';
import FilterBar, { FilterSelect } from '../../components/filters/FilterBar';
import Card, { PageHeader } from '../../components/ui/Card';
import Table from '../../components/ui/Table';
import Pagination from '../../components/ui/Pagination';
import Button from '../../components/ui/Button';
import Modal, { ConfirmDialog } from '../../components/ui/Modal';
import Input, { Checkbox } from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import { GenderBadge, StatusBadge } from '../../components/ui/Badge';
import { GENDER_OPTIONS, formatDateTime } from '../../lib/format';
import { email, emptyToNull, optionalPhone, passwordSchema, requiredText } from '../../lib/validation';
import { applyServerErrors } from '../../lib/forms';
import ImportExportActions from '../../components/ui/ImportExportActions';

/** Per-role wording; both roles share one page and one API shape. */
const ROLE_PAGES = {
  mess_manager: {
    title: 'Mess managers',
    singular: 'mess manager',
    path: '/mess-managers',
    icon: ChefHat,
    description: 'Mess managers plan the daily mess menu of every hostel in the organisation.',
  },
  caretaker: {
    title: 'Caretakers',
    singular: 'caretaker',
    path: '/caretakers',
    icon: Wrench,
    description: 'Caretakers look after rooms and handle complaints; they can view rooms and students.',
  },
};

const DEFAULTS = { page: 1, limit: 10, search: '', gender: '', status: '' };

const gender = z.union([z.literal(''), z.enum(['male', 'female'])]);

const createSchema = z.object({
  name: requiredText('Name'),
  email,
  password: passwordSchema,
  gender,
  phone: optionalPhone,
});

const editSchema = z.object({
  name: requiredText('Name'),
  gender,
  phone: optionalPhone,
  isActive: z.boolean(),
  password: z.string().refine((v) => v === '' || passwordSchema.safeParse(v).success, {
    message: 'At least 8 characters with a letter and a number',
  }),
});

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function StaffFormModal({ role, open, onClose, staff }) {
  const page = ROLE_PAGES[role];
  const isEdit = Boolean(staff);
  const createMutation = useCreateSupportStaff(role);
  const updateMutation = useUpdateSupportStaff(role);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(isEdit ? editSchema : createSchema) });

  useEffect(() => {
    if (!open) return;
    reset(
      staff
        ? {
            name: staff.name,
            gender: staff.gender ?? '',
            phone: staff.phone ?? '',
            isActive: staff.isActive,
            password: '',
          }
        : { name: '', email: '', password: '', gender: '', phone: '' },
    );
  }, [open, staff, reset]);

  const onSubmit = handleSubmit(async (values) => {
    const body = emptyToNull(values);
    try {
      if (isEdit) {
        if (!values.password) delete body.password;
        await updateMutation.mutateAsync({ id: staff.id, ...body });
        toast.success(`${capitalise(page.singular)} updated`);
      } else {
        await createMutation.mutateAsync(body);
        toast.success(`${capitalise(page.singular)} created`);
      }
      onClose();
    } catch (err) {
      applyServerErrors(err, setError);
    }
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={isEdit ? `Edit ${staff.name}` : `New ${page.singular}`}
      description={page.description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="support-staff-form" loading={isSubmitting}>
            {isEdit ? 'Save changes' : `Create ${page.singular}`}
          </Button>
        </>
      }
    >
      <form id="support-staff-form" onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        <Input label="Full name" required error={errors.name?.message} {...register('name')} />
        {!isEdit && <Input label="Email" type="email" required error={errors.email?.message} {...register('email')} />}
        <Select
          label="Gender"
          placeholder="Not specified"
          options={GENDER_OPTIONS}
          error={errors.gender?.message}
          {...register('gender')}
        />
        <Input label="Phone" error={errors.phone?.message} {...register('phone')} />
        <Input
          label={isEdit ? 'Reset password (optional)' : 'Password'}
          type="password"
          autoComplete="new-password"
          required={!isEdit}
          hint="At least 8 characters with a letter and a number"
          error={errors.password?.message}
          {...register('password')}
        />
        {isEdit && (
          <Checkbox
            label="Account active"
            className="self-center"
            description="Inactive accounts cannot sign in"
            {...register('isActive')}
          />
        )}
      </form>
    </Modal>
  );
}

/** Org admin page listing the users of one optional staff role (`mess_manager` or `caretaker`). */
export default function SupportStaffPage({ role }) {
  const page = ROLE_PAGES[role];
  const { canManageManagers, enabledRoles } = useAccess();
  const { filters, setFilters, resetFilters } = useUrlFilters(DEFAULTS);
  const { data, isLoading, isFetching } = useSupportStaff(role, filters);
  const deleteMutation = useDeleteSupportStaff(role);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  // The list response is the freshest source; the session copy is the fallback while it loads.
  const roleEnabled = data?.meta?.roleEnabled ?? enabledRoles.includes(role);

  const columns = [
    {
      key: 'name',
      header: capitalise(page.singular),
      render: (m) => (
        <div>
          <p className="font-medium text-gray-900">{m.name}</p>
          <p className="text-xs text-gray-500">{m.email}</p>
        </div>
      ),
    },
    { key: 'gender', header: 'Gender', render: (m) => (m.gender ? <GenderBadge gender={m.gender} /> : '—') },
    { key: 'phone', header: 'Phone', render: (m) => m.phone || '—' },
    { key: 'isActive', header: 'Status', render: (m) => <StatusBadge status={m.isActive ? 'active' : 'inactive'} /> },
    { key: 'lastLoginAt', header: 'Last sign-in', render: (m) => formatDateTime(m.lastLoginAt) },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (m) => (
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            title="Edit"
            aria-label={`Edit ${m.name}`}
            onClick={() => {
              setEditing(m);
              setFormOpen(true);
            }}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title="Delete"
            aria-label={`Delete ${m.name}`}
            onClick={() => setDeleting(m)}
          >
            <Trash2 className="h-4 w-4 text-red-500" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={page.title}
        description={page.description}
        actions={
          <>
            <ImportExportActions exportPath={`${page.path}/export`} exportParams={filters} canImport={false} />
            {canManageManagers && roleEnabled && (
              <Button
                icon={Plus}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                New {page.singular}
              </Button>
            )}
          </>
        }
      />
      {!roleEnabled && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" role="status">
          The {page.singular} role is disabled for this organisation by the platform administrator. Existing{' '}
          {page.title.toLowerCase()} cannot sign in and new ones cannot be added.
        </div>
      )}
      <Card padded={false}>
        <FilterBar
          filters={filters}
          setFilters={setFilters}
          resetFilters={resetFilters}
          searchPlaceholder="Name, email, phone"
        >
          <FilterSelect
            value={filters.status}
            onChange={(status) => setFilters({ status })}
            allLabel="All statuses"
            options={[
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
            ]}
          />
        </FilterBar>
        <Table
          columns={canManageManagers ? columns : columns.filter((c) => c.key !== 'actions')}
          rows={data?.data}
          loading={isLoading || isFetching}
          emptyIcon={page.icon}
          emptyTitle={`No ${page.title.toLowerCase()} found`}
        />
        <Pagination
          meta={data?.meta}
          onPageChange={(p) => setFilters({ page: p })}
          onLimitChange={(limit) => setFilters({ limit })}
        />
      </Card>

      <StaffFormModal role={role} open={formOpen} onClose={() => setFormOpen(false)} staff={editing} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={`Delete ${page.singular}`}
        message={`Delete ${deleting?.name}? They will no longer be able to sign in.`}
        confirmLabel="Delete"
        loading={deleteMutation.isPending}
        onConfirm={() =>
          deleteMutation.mutate(deleting.id, {
            onSuccess: () => {
              toast.success(`${capitalise(page.singular)} deleted`);
              setDeleting(null);
            },
          })
        }
      />
    </div>
  );
}
