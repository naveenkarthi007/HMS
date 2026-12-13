import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { ChefHat, Pencil, Plus, Shield, Trash2, Wrench } from 'lucide-react';
import {
  useCreateSupportStaff,
  useDeleteSupportStaff,
  useSupportStaff,
  useUpdateSupportStaff,
} from '../../hooks/useSupportStaff';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { useAccess } from '../../hooks/useAccess';
import FilterBar, { FilterSelect } from '../../components/filters/FilterBar';
import { ListCard, ListPage, PageHeader } from '../../components/ui/Card';
import Table, { useRowSelection } from '../../components/ui/Table';
import Pagination from '../../components/ui/Pagination';
import Button from '../../components/ui/Button';
import Modal, { ConfirmDialog } from '../../components/ui/Modal';
import Input, { Checkbox } from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import Badge, { GenderBadge, StatusBadge } from '../../components/ui/Badge';
import { GENDER_OPTIONS, formatDateTime } from '../../lib/format';
import { email, emptyToNull, optionalPhone, passwordSchema, requiredText } from '../../lib/validation';
import { applyServerErrors } from '../../lib/forms';
import ImportExportActions from '../../components/ui/ImportExportActions';
import HostelAssignmentsEditor, {
  assignmentsToEditorState,
  editorStateToAssignments,
} from '../../components/assignments/HostelAssignmentsEditor';

/** Per-role wording; the roles share one page and one API shape. */
const ROLE_PAGES = {
  mess_manager: {
    title: 'Mess managers',
    singular: 'mess manager',
    path: '/mess-managers',
    icon: ChefHat,
    description: 'Mess managers plan the daily mess menu of every boys’ or girls’ hostel, depending on their side.',
  },
  caretaker: {
    title: 'Caretakers',
    singular: 'caretaker',
    path: '/caretakers',
    icon: Wrench,
    description:
      'Caretakers look after the hostels, floors or rooms assigned to them: they view those rooms and students and handle their complaints.',
  },
  security: {
    title: 'Security staff',
    singular: 'security account',
    path: '/security-staff',
    icon: Shield,
    // One common role for the gate: no boys’ or girls’ side.
    sideless: true,
    description: 'Security checks visitors in and out at the gate, for both boys’ and girls’ hostels.',
  },
};

const DEFAULTS = { page: 1, limit: 10, search: '', gender: '', hostelGender: '', status: '' };

/** The hostel side a mess manager or caretaker works on (stored as the hostels' gender). */
const SIDE_OPTIONS = [
  { value: 'male', label: 'Boys’ hostels' },
  { value: 'female', label: 'Girls’ hostels' },
];
const SIDE_LABEL = { male: 'Boys’ hostels', female: 'Girls’ hostels' };
const hostelGender = z.enum(['male', 'female'], { error: 'Choose boys’ or girls’ hostels' });

const gender = z.union([z.literal(''), z.enum(['male', 'female'])]);

const createSchema = z.object({
  name: requiredText('Name'),
  email,
  password: passwordSchema,
  gender,
  hostelGender,
  phone: optionalPhone,
});

const editSchema = z.object({
  name: requiredText('Name'),
  gender,
  hostelGender,
  phone: optionalPhone,
  isActive: z.boolean(),
  password: z.string().refine((v) => v === '' || passwordSchema.safeParse(v).success, {
    message: 'At least 8 characters with a letter and a number',
  }),
});

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function StaffFormModal({ role, open, onClose, staff, enabledSides }) {
  const page = ROLE_PAGES[role];
  const isEdit = Boolean(staff);
  const isCaretaker = role === 'caretaker';
  const createMutation = useCreateSupportStaff(role);
  const updateMutation = useUpdateSupportStaff(role);
  const [assignmentState, setAssignmentState] = useState({});
  const [assignmentsValid, setAssignmentsValid] = useState(true);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(
      page.sideless ? (isEdit ? editSchema : createSchema).omit({ hostelGender: true }) : isEdit ? editSchema : createSchema,
    ),
  });
  const selectedSide = watch('hostelGender');
  // Sides switched on by the super admin; an existing user keeps showing their own side.
  const sideOptions = SIDE_OPTIONS.filter((o) => enabledSides.includes(o.value) || o.value === staff?.hostelGender);

  useEffect(() => {
    if (!open) return;
    const side = staff?.hostelGender ?? (enabledSides.length === 1 ? enabledSides[0] : '');
    setAssignmentState(isCaretaker && staff ? assignmentsToEditorState(staff.assignments) : {});
    reset(
      staff
        ? {
            name: staff.name,
            gender: staff.gender ?? '',
            hostelGender: side,
            phone: staff.phone ?? '',
            isActive: staff.isActive,
            password: '',
          }
        : { name: '', email: '', password: '', gender: '', hostelGender: side, phone: '' },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the dialog opens
  }, [open, staff, isCaretaker, reset]);

  const onSubmit = handleSubmit(async (values) => {
    if (isCaretaker && !assignmentsValid) {
      toast.error('Fix the highlighted floors or rooms first');
      return;
    }
    const body = emptyToNull(values);
    if (page.sideless) delete body.hostelGender;
    if (isCaretaker) body.assignments = editorStateToAssignments(assignmentState);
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
        {!page.sideless && (
        <Select
          label="Hostel side"
          required
          placeholder="Select side"
          options={sideOptions}
          hint={
            isCaretaker
              ? 'Only hostels of this side can be assigned'
              : 'Edits the mess menu of every hostel on this side'
          }
          error={errors.hostelGender?.message}
          // Hostels of the other side cannot stay assigned: moving a caretaker clears the picks.
          {...register('hostelGender', { onChange: () => setAssignmentState({}) })}
        />
        )}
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
        {isCaretaker && (
          <div className="sm:col-span-2">
            <p className="form-label">Assign hostels, floors or rooms</p>
            {selectedSide ? (
              <HostelAssignmentsEditor
                value={assignmentState}
                onChange={setAssignmentState}
                preferredGender={selectedSide}
                onValidityChange={setAssignmentsValid}
              />
            ) : (
              <p className="text-sm text-gray-500">Choose the hostel side first.</p>
            )}
            {errors.assignments?.message && <p className="mt-1 text-xs text-red-600">{errors.assignments.message}</p>}
          </div>
        )}
      </form>
    </Modal>
  );
}

/** Org admin page listing the users of one staff role (`mess_manager`, `caretaker` or `security`). */
export default function SupportStaffPage({ role }) {
  const page = ROLE_PAGES[role];
  const { canManageManagers, enabledRoles, roleSides } = useAccess();
  const { filters, setFilters, resetFilters } = useUrlFilters(DEFAULTS);
  const selection = useRowSelection(filters);
  const { data, isLoading, isFetching } = useSupportStaff(role, filters);
  const deleteMutation = useDeleteSupportStaff(role);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  // The list response is the freshest source; the session copy is the fallback while it loads.
  // Security has no on/off switch.
  const roleEnabled = page.sideless || (data?.meta?.roleEnabled ?? enabledRoles.includes(role));
  const enabledSides = data?.meta?.enabledSides ?? roleSides[role] ?? [];
  const isCaretaker = role === 'caretaker';

  const allColumns = [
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
    {
      key: 'hostelGender',
      header: 'Hostel side',
      render: (m) => (
        <Badge tone={m.hostelGender === 'female' ? 'pink' : 'blue'}>{SIDE_LABEL[m.hostelGender] ?? '—'}</Badge>
      ),
    },
    ...(isCaretaker
      ? [
          {
            key: 'assignmentSummary',
            header: 'Looks after',
            render: (m) =>
              m.assignmentSummary ? (
                <span className="text-sm text-gray-700">{m.assignmentSummary}</span>
              ) : (
                <span className="text-sm text-amber-700">Not assigned</span>
              ),
          },
        ]
      : []),
    { key: 'gender', header: 'Gender', render: (m) => (m.gender ? <GenderBadge gender={m.gender} /> : '—') },
    { key: 'phone', header: 'Phone', className: 'whitespace-nowrap', render: (m) => m.phone || '—' },
    { key: 'isActive', header: 'Status', render: (m) => <StatusBadge status={m.isActive ? 'active' : 'inactive'} /> },
    { key: 'lastLoginAt', header: 'Last sign-in', className: 'whitespace-nowrap', render: (m) => formatDateTime(m.lastLoginAt) },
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

  const columns = allColumns.filter(
    (c) => (canManageManagers || c.key !== 'actions') && !(page.sideless && c.key === 'hostelGender'),
  );

  return (
    <ListPage>
      <PageHeader
        title={page.title}
        description={page.description}
        actions={
          <>
            <ImportExportActions
              exportSelectedIds={selection.list}
              exportPath={`${page.path}/export`}
              exportParams={filters}
              canImport={false}
            />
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
        <div
          className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          role="status"
        >
          The {page.singular} role is disabled for this organisation by the platform administrator. Existing{' '}
          {page.title.toLowerCase()} cannot sign in and new ones cannot be added.
        </div>
      )}
      {!page.sideless && roleEnabled && enabledSides.length === 1 && (
        <div
          className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          role="status"
        >
          The {page.singular} role is switched on for {SIDE_LABEL[enabledSides[0]].toLowerCase()} only. {page.title} of{' '}
          {SIDE_LABEL[enabledSides[0] === 'male' ? 'female' : 'male'].toLowerCase()} cannot sign in and new ones cannot
          be added.
        </div>
      )}
      <ListCard>
        <FilterBar
          filters={filters}
          setFilters={setFilters}
          resetFilters={resetFilters}
          searchPlaceholder="Name, email, phone"
        >
          {!page.sideless && (
            <FilterSelect
              value={filters.hostelGender}
              onChange={(side) => setFilters({ hostelGender: side })}
              allLabel="Both sides"
              options={SIDE_OPTIONS}
            />
          )}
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
          selection={selection}
          columns={columns}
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
      </ListCard>

      <StaffFormModal
        role={role}
        open={formOpen}
        onClose={() => setFormOpen(false)}
        staff={editing}
        enabledSides={enabledSides}
      />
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
    </ListPage>
  );
}
