import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Building, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import {
  useAssignWardenHostels,
  useCreateWarden,
  useDeleteWarden,
  useUpdateWarden,
  useWardens,
} from '../../hooks/useWardens';
import { useHostelOptions } from '../../hooks/useHostels';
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
import { GenderBadge, StatusBadge } from '../../components/ui/Badge';
import { GENDER_OPTIONS, formatDateTime } from '../../lib/format';
import { email, emptyToNull, optionalPhone, passwordSchema, requiredText } from '../../lib/validation';
import { applyServerErrors } from '../../lib/forms';
import ImportExportActions from '../../components/ui/ImportExportActions';
import HostelAssignmentsEditor, {
  assignmentsToEditorState,
  editorStateToAssignments,
} from '../../components/assignments/HostelAssignmentsEditor';

const DEFAULTS = { page: 1, limit: 10, search: '', gender: '', hostelId: '', status: '' };

const createSchema = z.object({
  name: requiredText('Name'),
  email,
  password: passwordSchema,
  gender: z.enum(['male', 'female'], { error: 'Select a gender' }),
  phone: optionalPhone,
});

const editSchema = z.object({
  name: requiredText('Name'),
  gender: z.enum(['male', 'female'], { error: 'Select a gender' }),
  phone: optionalPhone,
  isActive: z.boolean(),
  password: z.string().refine((v) => v === '' || passwordSchema.safeParse(v).success, {
    message: 'At least 8 characters with a letter and a number',
  }),
});

function WardenFormModal({ open, onClose, warden }) {
  const { managedGender, roleSides } = useAccess();
  const isEdit = Boolean(warden);
  const createMutation = useCreateWarden();
  const updateMutation = useUpdateWarden();
  const [assignmentState, setAssignmentState] = useState({});
  const [assignmentsValid, setAssignmentsValid] = useState(true);
  const genderOptions =
    isEdit && warden?.gender
      ? GENDER_OPTIONS.filter((o) => o.value === warden.gender)
      : // New wardens only for the hostel sides the super admin has switched wardens on for.
        GENDER_OPTIONS.filter(
          (o) =>
            (!managedGender || o.value === managedGender) && (roleSides.warden ?? ['male', 'female']).includes(o.value),
        );
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(isEdit ? editSchema : createSchema) });
  const selectedGender = watch('gender');

  useEffect(() => {
    if (!open) return;
    setAssignmentState({});
    reset(
      warden
        ? {
            name: warden.name,
            gender: warden.gender,
            phone: warden.phone ?? '',
            isActive: warden.isActive,
            password: '',
          }
        : { name: '', email: '', password: '', gender: managedGender ?? '', phone: '' },
    );
  }, [open, warden, managedGender, reset]);

  const onSubmit = handleSubmit(async (values) => {
    if (!isEdit && !assignmentsValid) {
      toast.error('Fix the highlighted floors or rooms first');
      return;
    }
    const body = emptyToNull(values);
    try {
      if (isEdit) {
        if (!values.password) delete body.password;
        await updateMutation.mutateAsync({ id: warden.id, ...body });
        toast.success('Warden updated');
      } else {
        await createMutation.mutateAsync({ ...body, assignments: editorStateToAssignments(assignmentState) });
        toast.success('Warden created');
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
      title={isEdit ? `Edit ${warden.name}` : 'New warden'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="warden-form" loading={isSubmitting}>
            {isEdit ? 'Save changes' : 'Create warden'}
          </Button>
        </>
      }
    >
      <form id="warden-form" onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        <Input label="Full name" required error={errors.name?.message} {...register('name')} />
        {!isEdit && <Input label="Email" type="email" required error={errors.email?.message} {...register('email')} />}
        <Select
          label="Gender"
          required
          placeholder="Select gender"
          options={genderOptions}
          disabled={isEdit}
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
            description="Inactive wardens cannot sign in"
            {...register('isActive')}
          />
        )}
        {!isEdit && (
          <div className="sm:col-span-2">
            <p className="form-label">Assign hostels, floors or rooms</p>
            <HostelAssignmentsEditor
              value={assignmentState}
              onChange={setAssignmentState}
              preferredGender={selectedGender}
              onValidityChange={setAssignmentsValid}
            />
          </div>
        )}
      </form>
    </Modal>
  );
}

function AssignHostelsModal({ warden, onClose }) {
  const assignMutation = useAssignWardenHostels();
  const [assignmentState, setAssignmentState] = useState({});
  const [assignmentsValid, setAssignmentsValid] = useState(true);

  useEffect(() => {
    if (warden) {
      if (warden.assignments?.length) {
        setAssignmentState(assignmentsToEditorState(warden.assignments));
      } else {
        setAssignmentState(
          assignmentsToEditorState((warden.hostelIds || []).map((hostelId) => ({ hostelId, scopeType: 'hostel' }))),
        );
      }
    }
  }, [warden]);

  return (
    <Modal
      open={Boolean(warden)}
      onClose={onClose}
      size="lg"
      title={`Assignments for ${warden?.name ?? ''}`}
      description="Assign entire hostels, specific floors, or room numbers/ranges. Wardens only see students, leaves, complaints and attendance in their assigned scope."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={assignMutation.isPending}
            disabled={!assignmentsValid}
            title={assignmentsValid ? undefined : 'Fix the highlighted floors or rooms first'}
            onClick={() =>
              assignMutation.mutate(
                { id: warden.id, assignments: editorStateToAssignments(assignmentState) },
                {
                  onSuccess: () => {
                    toast.success('Warden assignments saved');
                    onClose();
                  },
                },
              )
            }
          >
            Save
          </Button>
        </>
      }
    >
      <HostelAssignmentsEditor
        value={assignmentState}
        onChange={setAssignmentState}
        preferredGender={warden?.gender}
        onValidityChange={setAssignmentsValid}
      />
    </Modal>
  );
}

export default function WardensPage() {
  const { canManage } = useAccess();
  const { filters, setFilters, resetFilters } = useUrlFilters(DEFAULTS);
  const selection = useRowSelection(filters);
  const { data, isLoading, isFetching } = useWardens(filters);
  const { options: hostelOptions } = useHostelOptions(filters.gender);
  const deleteMutation = useDeleteWarden();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [assigning, setAssigning] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const columns = [
    {
      key: 'name',
      header: 'Warden',
      render: (w) => (
        <div>
          <p className="font-medium text-gray-900">{w.name}</p>
          <p className="text-xs text-gray-500">{w.email}</p>
        </div>
      ),
    },
    { key: 'gender', header: 'Gender', render: (w) => <GenderBadge gender={w.gender} /> },
    { key: 'phone', header: 'Phone', className: 'whitespace-nowrap', render: (w) => w.phone || '—' },
    {
      key: 'hostelNames',
      header: 'Assigned scope',
      render: (w) =>
        w.assignmentSummary ? (
          <button
            type="button"
            onClick={() => setAssigning(w)}
            className="flex flex-wrap gap-1 text-left"
            title="Click to edit assignments"
          >
            {w.assignmentSummary.split('; ').map((part, idx) => (
              <span
                key={idx}
                className="inline-flex items-center rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-800 hover:bg-primary-50 hover:text-primary-700"
              >
                {part}
              </span>
            ))}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setAssigning(w)}
            className="text-xs text-gray-400 hover:text-primary-600"
          >
            Not assigned
          </button>
        ),
    },
    { key: 'isActive', header: 'Status', render: (w) => <StatusBadge status={w.isActive ? 'active' : 'inactive'} /> },
    {
      key: 'lastLoginAt',
      header: 'Last sign-in',
      className: 'whitespace-nowrap',
      render: (w) => formatDateTime(w.lastLoginAt),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (w) => (
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            title="Assign hostels"
            aria-label="Assign hostels"
            onClick={() => setAssigning(w)}
          >
            <Building className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title="Edit"
            aria-label={`Edit ${w.name}`}
            onClick={() => {
              setEditing(w);
              setFormOpen(true);
            }}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title="Delete"
            aria-label={`Delete ${w.name}`}
            onClick={() => setDeleting(w)}
          >
            <Trash2 className="h-4 w-4 text-red-500" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <ListPage>
      <PageHeader
        title="Wardens"
        description="Wardens manage the hostels they are assigned to."
        actions={
          <>
            <ImportExportActions
              exportSelectedIds={selection.list}
              exportPath="/wardens/export"
              exportParams={filters}
              importKind="wardens"
              canImport={canManage}
            />
            {canManage && (
              <Button
                icon={Plus}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                New warden
              </Button>
            )}
          </>
        }
      />
      <ListCard>
        <FilterBar
          filters={filters}
          setFilters={(patch) => setFilters('gender' in patch ? { ...patch, hostelId: '' } : patch)}
          resetFilters={resetFilters}
          searchPlaceholder="Name, email, phone"
        >
          <FilterSelect
            value={filters.hostelId}
            onChange={(hostelId) => setFilters({ hostelId })}
            allLabel="All hostels"
            options={hostelOptions}
          />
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
          columns={canManage ? columns : columns.filter((c) => c.key !== 'actions')}
          rows={data?.data}
          loading={isLoading || isFetching}
          emptyIcon={ShieldCheck}
          emptyTitle="No wardens found"
        />
        <Pagination
          meta={data?.meta}
          onPageChange={(page) => setFilters({ page })}
          onLimitChange={(limit) => setFilters({ limit })}
        />
      </ListCard>

      <WardenFormModal open={formOpen} onClose={() => setFormOpen(false)} warden={editing} />
      <AssignHostelsModal warden={assigning} onClose={() => setAssigning(null)} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete warden"
        message={`Delete ${deleting?.name}? Their hostel assignments are removed; complaints assigned to them become unassigned.`}
        confirmLabel="Delete"
        loading={deleteMutation.isPending}
        onConfirm={() =>
          deleteMutation.mutate(deleting.id, {
            onSuccess: () => {
              toast.success('Warden deleted');
              setDeleting(null);
            },
          })
        }
      />
    </ListPage>
  );
}
