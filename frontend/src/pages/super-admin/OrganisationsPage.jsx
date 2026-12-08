import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Building2, Eye, Mail, MapPin, Pencil, Phone, Plus, ShieldCheck, Trash2, UserCog } from 'lucide-react';
import {
  useCreateOrgAdmin,
  useCreateOrganisation,
  useDeleteOrganisation,
  useOrganisationAdmins,
  useOrganisations,
  useUpdateOrgAdmin,
  useUpdateOrganisation,
} from '../../hooks/useOrganisations';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { usePlatformView } from '../../context/PlatformViewContext';
import FilterBar, { FilterSelect } from '../../components/filters/FilterBar';
import Card, { PageHeader } from '../../components/ui/Card';
import Pagination from '../../components/ui/Pagination';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import EmptyState from '../../components/ui/EmptyState';
import Modal, { ConfirmDialog } from '../../components/ui/Modal';
import Input, { Checkbox } from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import Toggle from '../../components/ui/Toggle';
import { Spinner } from '../../components/ui/Spinner';
import { GENDER_OPTIONS, formatDateTime } from '../../lib/format';
import { email, emptyToNull, optionalPhone, passwordSchema, requiredText } from '../../lib/validation';
import { applyServerErrors } from '../../lib/forms';
import ImportExportActions from '../../components/ui/ImportExportActions';
import OrgLogo from '../../components/ui/OrgLogo';
import OrganisationLogoField from './OrganisationLogoField';

const DEFAULTS = { page: 1, limit: 10, search: '', status: '' };

const orgSchema = z.object({
  name: requiredText('Name', 2, 150),
  code: z
    .string()
    .trim()
    .min(2, 'Code must be 2–20 characters')
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, 'Letters, digits and dashes only'),
  address: z.string().trim().max(255),
  contactEmail: z
    .string()
    .trim()
    .refine((v) => v === '' || z.string().email().safeParse(v).success, 'Enter a valid email'),
  contactPhone: optionalPhone,
  isActive: z.boolean(),
});

const rolesSchema = z.object({
  roleToggles: z.record(z.string(), z.record(z.string(), z.boolean())),
});

/**
 * Roles the super admin switches on or off per organisation, separately for boys' (male) and girls' (female)
 * hostels. Hostel managers only exist for their own side. `on` is the default for a new organisation.
 */
const ROLE_SWITCHES = [
  { role: 'boys_hostel_manager', label: 'Boys hostel manager', sides: ['male'], on: true },
  { role: 'girls_hostel_manager', label: 'Girls hostel manager', sides: ['female'], on: true },
  { role: 'warden', label: 'Warden', sides: ['male', 'female'], on: true },
  { role: 'mess_manager', label: 'Mess manager', sides: ['male', 'female'], on: false },
  { role: 'caretaker', label: 'Caretaker', sides: ['male', 'female'], on: false },
];
const SIDE_COLUMNS = [
  { side: 'male', label: 'Boys' },
  { side: 'female', label: 'Girls' },
];

/** Form values for the switches: the organisation's, or the defaults for a new one. */
const roleTogglesOf = (organisation) =>
  Object.fromEntries(
    ROLE_SWITCHES.map(({ role, sides, on }) => [
      role,
      Object.fromEntries(sides.map((side) => [side, organisation?.roleToggles?.[role]?.[side] ?? on])),
    ]),
  );

const adminSchema = z.object({
  name: requiredText('Name'),
  email,
  password: passwordSchema,
  gender: z.string(),
  phone: optionalPhone,
});

function OrganisationFormModal({ open, onClose, organisation }) {
  const isEdit = Boolean(organisation);
  const createMutation = useCreateOrganisation();
  const updateMutation = useUpdateOrganisation();
  const { syncOrganisation } = usePlatformView();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(orgSchema) });

  useEffect(() => {
    if (!open) return;
    reset({
      name: organisation?.name ?? '',
      code: organisation?.code ?? '',
      address: organisation?.address ?? '',
      contactEmail: organisation?.contactEmail ?? '',
      contactPhone: organisation?.contactPhone ?? '',
      isActive: organisation?.isActive ?? true,
    });
  }, [open, organisation, reset]);

  const onSubmit = handleSubmit(async (values) => {
    const body = emptyToNull({ ...values, code: values.code.toUpperCase() });
    try {
      if (isEdit) {
        syncOrganisation(await updateMutation.mutateAsync({ id: organisation.id, ...body }));
        toast.success('Organisation updated');
      } else {
        await createMutation.mutateAsync(body);
        toast.success('Organisation created');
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
      title={isEdit ? 'Edit organisation' : 'New organisation'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="org-form" loading={isSubmitting}>
            {isEdit ? 'Save changes' : 'Create organisation'}
          </Button>
        </>
      }
    >
      <form id="org-form" onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        {isEdit ? (
          <OrganisationLogoField organisation={organisation} />
        ) : (
          <p className="text-xs text-gray-500 sm:col-span-2">You can add a logo after creating the organisation.</p>
        )}
        <Input label="Name" required className="sm:col-span-2" error={errors.name?.message} {...register('name')} />
        <Input label="Code" required placeholder="GIT" error={errors.code?.message} {...register('code')} />
        <Input label="Contact phone" error={errors.contactPhone?.message} {...register('contactPhone')} />
        <Input
          label="Contact email"
          type="email"
          className="sm:col-span-2"
          error={errors.contactEmail?.message}
          {...register('contactEmail')}
        />
        <Input label="Address" className="sm:col-span-2" error={errors.address?.message} {...register('address')} />
        <Checkbox
          label="Active"
          description="Users of inactive organisations cannot sign in"
          className="sm:col-span-2"
          {...register('isActive')}
        />
      </form>
    </Modal>
  );
}

function RolesModal({ organisation, onClose }) {
  const updateMutation = useUpdateOrganisation();
  const { syncOrganisation } = usePlatformView();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { isSubmitting },
  } = useForm({ resolver: zodResolver(rolesSchema) });

  useEffect(() => {
    if (!organisation) return;
    reset({ roleToggles: roleTogglesOf(organisation) });
  }, [organisation, reset]);

  const onSubmit = handleSubmit(async ({ roleToggles }) => {
    try {
      syncOrganisation(await updateMutation.mutateAsync({ id: organisation.id, roleToggles }));
      toast.success('Roles updated');
      onClose();
    } catch (err) {
      applyServerErrors(err, setError);
    }
  });

  return (
    <Modal
      open={Boolean(organisation)}
      onClose={onClose}
      title={`Roles · ${organisation?.name ?? ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="org-roles-form" loading={isSubmitting}>
            Save changes
          </Button>
        </>
      }
    >
      <form id="org-roles-form" onSubmit={onSubmit} noValidate>
        <p className="mb-3 text-xs text-gray-500">
          Switch each role on for boys’ and girls’ hostels separately. When a role is off for a side, its users of that
          side cannot sign in and the organisation admin cannot add new ones.
        </p>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500">
              <th className="py-1.5 font-medium">Role</th>
              {SIDE_COLUMNS.map((c) => (
                <th key={c.side} className="w-20 py-1.5 text-center font-medium">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {ROLE_SWITCHES.map((r) => (
              <tr key={r.role}>
                <td className="py-2 text-gray-700">{r.label}</td>
                {SIDE_COLUMNS.map((c) => (
                  <td key={c.side} className="py-2 text-center">
                    {r.sides.includes(c.side) ? (
                      <input
                        type="checkbox"
                        aria-label={`${r.label}: ${c.label.toLowerCase()} hostels`}
                        className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                        {...register(`roleToggles.${r.role}.${c.side}`)}
                      />
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </form>
    </Modal>
  );
}

function AdminsModal({ organisation, onClose }) {
  const { data: admins, isLoading } = useOrganisationAdmins(organisation?.id);
  const createMutation = useCreateOrgAdmin();
  const updateMutation = useUpdateOrgAdmin();
  const [tab, setTab] = useState('list');
  const [editingAdmin, setEditingAdmin] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', phone: '' });
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(adminSchema),
    defaultValues: { name: '', email: '', password: '', gender: '', phone: '' },
  });

  useEffect(() => {
    if (organisation) {
      setTab('list');
      setEditingAdmin(null);
      reset({ name: '', email: '', password: '', gender: '', phone: '' });
    }
  }, [organisation, reset]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await createMutation.mutateAsync({ organisationId: organisation.id, ...emptyToNull(values) });
      toast.success('Organisation admin created');
      reset({ name: '', email: '', password: '', gender: '', phone: '' });
      setTab('list');
    } catch (err) {
      applyServerErrors(err, setError);
    }
  });

  const toggleActive = (admin) =>
    updateMutation.mutate(
      { organisationId: organisation.id, adminId: admin.id, isActive: !admin.isActive },
      { onSuccess: () => toast.success(admin.isActive ? 'Admin deactivated' : 'Admin activated') },
    );

  const startEdit = (admin) => {
    setEditingAdmin(admin);
    setEditForm({ name: admin.name ?? '', phone: admin.phone ?? '' });
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!editForm.name.trim()) {
      toast.error('Name is required');
      return;
    }
    try {
      await updateMutation.mutateAsync({
        organisationId: organisation.id,
        adminId: editingAdmin.id,
        name: editForm.name.trim(),
        phone: editForm.phone.trim() === '' ? null : editForm.phone.trim(),
      });
      toast.success('Admin updated');
      setEditingAdmin(null);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not update admin');
    }
  };

  return (
    <Modal open={Boolean(organisation)} onClose={onClose} size="lg" title={`Admins · ${organisation?.name ?? ''}`}>
      <div className="space-y-4">
        <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
          <button
            type="button"
            onClick={() => setTab('list')}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              tab === 'list' ? 'bg-primary-50 text-primary-700' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            Admins ({admins?.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingAdmin(null);
              setTab('add');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              tab === 'add' ? 'bg-primary-50 text-primary-700' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <Plus className="h-4 w-4" />
            Add admin
          </button>
        </div>

        {tab === 'list' ? (
          isLoading ? (
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          ) : admins?.length ? (
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
              {admins.map((a) => (
                <li key={a.id} className="px-4 py-3 text-sm">
                  {editingAdmin?.id === a.id ? (
                    <form onSubmit={saveEdit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Input
                        label="Full name"
                        required
                        value={editForm.name}
                        onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                      />
                      <Input
                        label="Phone number"
                        value={editForm.phone}
                        onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                      />
                      <div className="flex justify-end gap-2 sm:col-span-2">
                        <Button type="button" variant="secondary" size="sm" onClick={() => setEditingAdmin(null)}>
                          Cancel
                        </Button>
                        <Button type="submit" size="sm" loading={updateMutation.isPending}>
                          Save
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-gray-900">{a.name}</p>
                        <p className="text-xs text-gray-500">
                          {a.email}
                          {a.phone ? ` · ${a.phone}` : ''} · last sign-in {formatDateTime(a.lastLoginAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Edit admin"
                          aria-label={`Edit ${a.name}`}
                          onClick={() => startEdit(a)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Toggle
                          checked={a.isActive}
                          onChange={() => toggleActive(a)}
                          loading={updateMutation.isPending && updateMutation.variables?.adminId === a.id}
                          ariaLabel={`${a.isActive ? 'Deactivate' : 'Activate'} ${a.name}`}
                        />
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg bg-gray-50 p-4 text-sm text-gray-500">
              No admins yet. Switch to &ldquo;Add admin&rdquo; to create the first one.
            </p>
          )
        ) : (
          <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-gray-100 p-4" noValidate>
            <p className="text-sm font-semibold text-gray-900">Add an organisation admin</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input label="Full name" required error={errors.name?.message} {...register('name')} />
              <Input label="Email" type="email" required error={errors.email?.message} {...register('email')} />
              <Input
                label="Password"
                type="password"
                autoComplete="new-password"
                required
                error={errors.password?.message}
                {...register('password')}
              />
              <Input label="Phone" error={errors.phone?.message} {...register('phone')} />
              <Select label="Gender" placeholder="Prefer not to say" options={GENDER_OPTIONS} {...register('gender')} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setTab('list')}>
                Cancel
              </Button>
              <Button type="submit" icon={Plus} loading={isSubmitting}>
                Create admin
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

export default function OrganisationsPage() {
  const { filters, setFilters, resetFilters } = useUrlFilters(DEFAULTS);
  const { data, isLoading, isFetching } = useOrganisations(filters);
  const deleteMutation = useDeleteOrganisation();
  const statusMutation = useUpdateOrganisation();
  const { enter } = usePlatformView();
  // Set by RoleRoute when an organisation page was opened without choosing an organisation first.
  const needOrganisation = Boolean(useLocation().state?.needOrganisation);

  const setActive = (o, isActive) =>
    statusMutation.mutate(
      { id: o.id, isActive },
      { onSuccess: () => toast.success(`${o.name} ${isActive ? 'activated' : 'deactivated'}`) },
    );
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [managingAdmins, setManagingAdmins] = useState(null);
  const [managingRoles, setManagingRoles] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const rows = data?.data || [];
  const loading = isLoading || isFetching;

  return (
    <div className="space-y-4">
      {needOrganisation && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Choose an organisation and click <span className="font-semibold">Open</span> to manage its hostels, students
          and staff.
        </div>
      )}
      <PageHeader
        title="Organisations"
        description="Colleges and institutes on the platform."
        actions={
          <>
            <ImportExportActions exportPath="/organisations/export" exportParams={filters} importKind="organisations" />
            <Button
              icon={Plus}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              New organisation
            </Button>
          </>
        }
      />

      <Card padded={false}>
        <FilterBar
          filters={filters}
          setFilters={setFilters}
          resetFilters={resetFilters}
          showGender={false}
          searchPlaceholder="Name, code, email"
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
      </Card>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3.5">
                <div className="flex items-center gap-3">
                  <div className="skeleton h-10 w-10 rounded-xl" />
                  <div>
                    <div className="skeleton h-4 w-32" />
                    <div className="skeleton mt-1.5 h-3.5 w-16" />
                  </div>
                </div>
                <div className="skeleton h-6 w-10 rounded-full" />
              </div>
              <div className="space-y-2">
                <div className="skeleton h-3.5 w-44" />
                <div className="skeleton h-3.5 w-32" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="skeleton h-14 rounded-xl" />
                <div className="skeleton h-14 rounded-xl" />
                <div className="skeleton h-14 rounded-xl" />
              </div>
            </Card>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={Building2} title="No organisations found" />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((o) => (
            <Card key={o.id} className="flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <OrgLogo org={o} size="md" />
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-gray-900">{o.name}</h3>
                      <div className="mt-1 flex items-center gap-1.5">
                        <Badge tone="gray">{o.code}</Badge>
                      </div>
                    </div>
                  </div>
                  <Toggle
                    checked={o.isActive}
                    onChange={(next) => setActive(o, next)}
                    loading={statusMutation.isPending && statusMutation.variables?.id === o.id}
                    ariaLabel={`${o.isActive ? 'Deactivate' : 'Activate'} ${o.name}`}
                  />
                </div>

                <div className="mt-3.5 space-y-1.5 text-xs text-gray-600">
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                    <span className="truncate">{o.contactEmail || '—'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                    <span className="truncate">{o.contactPhone || '—'}</span>
                  </div>
                  {o.address && (
                    <div className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                      <span className="truncate">{o.address}</span>
                    </div>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-gray-50 p-2.5 text-center">
                    <p className="text-[11px] text-gray-500">Hostels</p>
                    <p className="mt-0.5 text-base font-semibold tabular-nums text-gray-900">{o.hostelCount ?? 0}</p>
                  </div>
                  <div className="rounded-xl bg-gray-50 p-2.5 text-center">
                    <p className="text-[11px] text-gray-500">Students</p>
                    <p className="mt-0.5 text-base font-semibold tabular-nums text-gray-900">{o.studentCount ?? 0}</p>
                  </div>
                  <div className="rounded-xl bg-gray-50 p-2.5 text-center">
                    <p className="text-[11px] text-gray-500">Admins</p>
                    <p className="mt-0.5 text-base font-semibold tabular-nums text-gray-900">{o.adminCount ?? 0}</p>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-gray-100 pt-3">
                <Button variant="secondary" size="sm" icon={Eye} aria-label={`Open ${o.name}`} onClick={() => enter(o)}>
                  Open
                </Button>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Roles"
                    aria-label={`Roles of ${o.name}`}
                    onClick={() => setManagingRoles(o)}
                  >
                    <ShieldCheck className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Admins"
                    aria-label={`Admins of ${o.name}`}
                    onClick={() => setManagingAdmins(o)}
                  >
                    <UserCog className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Edit"
                    aria-label={`Edit ${o.name}`}
                    onClick={() => {
                      setEditing(o);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Delete"
                    aria-label={`Delete ${o.name}`}
                    onClick={() => setDeleting(o)}
                  >
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {data?.meta && (
        <Card padded={false}>
          <Pagination
            meta={data?.meta}
            onPageChange={(page) => setFilters({ page })}
            onLimitChange={(limit) => setFilters({ limit })}
          />
        </Card>
      )}

      <OrganisationFormModal open={formOpen} onClose={() => setFormOpen(false)} organisation={editing} />
      <RolesModal organisation={managingRoles} onClose={() => setManagingRoles(null)} />
      <AdminsModal organisation={managingAdmins} onClose={() => setManagingAdmins(null)} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete organisation"
        message={`Delete ${deleting?.name}? Only empty organisations (no hostels, students or admins) can be deleted.`}
        confirmLabel="Delete"
        loading={deleteMutation.isPending}
        onConfirm={() =>
          deleteMutation.mutate(deleting.id, {
            onSuccess: () => {
              toast.success('Organisation deleted');
              setDeleting(null);
            },
          })
        }
      />
    </div>
  );
}
