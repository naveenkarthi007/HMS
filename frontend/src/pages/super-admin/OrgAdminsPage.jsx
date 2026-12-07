import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Building2, Mail, Pencil, Phone, Plus, UserCog } from 'lucide-react';
import { usePlatformOverview } from '../../hooks/useDashboard';
import { useCreateOrgAdmin, useOrganisations, useUpdateOrgAdmin } from '../../hooks/useOrganisations';
import FilterBar, { FilterSelect } from '../../components/filters/FilterBar';
import Card, { PageHeader } from '../../components/ui/Card';
import Pagination from '../../components/ui/Pagination';
import Button from '../../components/ui/Button';
import Badge, { StatusBadge } from '../../components/ui/Badge';
import Toggle from '../../components/ui/Toggle';
import EmptyState from '../../components/ui/EmptyState';
import Modal from '../../components/ui/Modal';
import Input, { Checkbox } from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import { GENDER_OPTIONS, formatDateTime } from '../../lib/format';
import { email, emptyToNull, optionalPhone, passwordSchema, requiredText } from '../../lib/validation';
import { applyServerErrors } from '../../lib/forms';

const adminSchema = z.object({
  organisationId: z.string().min(1, 'Select an organisation'),
  name: requiredText('Name'),
  email,
  password: passwordSchema,
  gender: z.string(),
  phone: optionalPhone,
});

const editAdminSchema = z.object({
  name: requiredText('Name'),
  phone: optionalPhone,
  isActive: z.boolean(),
});

function NewOrgAdminModal({ open, onClose, orgOptions }) {
  const createMutation = useCreateOrgAdmin();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(adminSchema),
    defaultValues: { organisationId: '', name: '', email: '', password: '', gender: '', phone: '' },
  });

  useEffect(() => {
    if (open) {
      reset({ organisationId: '', name: '', email: '', password: '', gender: '', phone: '' });
    }
  }, [open, reset]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      const { organisationId, ...rest } = values;
      await createMutation.mutateAsync({ organisationId: Number(organisationId), ...emptyToNull(rest) });
      toast.success('Organisation admin created');
      onClose();
    } catch (err) {
      applyServerErrors(err, setError);
    }
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New organisation admin"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="new-org-admin-form" loading={isSubmitting}>
            Create admin
          </Button>
        </>
      }
    >
      <form id="new-org-admin-form" onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        <Select
          label="Organisation"
          required
          placeholder="Select organisation"
          options={orgOptions}
          className="sm:col-span-2"
          error={errors.organisationId?.message}
          {...register('organisationId')}
        />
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
      </form>
    </Modal>
  );
}

function EditOrgAdminModal({ admin, onClose }) {
  const updateMutation = useUpdateOrgAdmin();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(editAdminSchema),
    defaultValues: { name: '', phone: '', isActive: true },
  });

  useEffect(() => {
    if (admin) {
      reset({
        name: admin.name ?? '',
        phone: admin.phone ?? '',
        isActive: admin.isActive ?? true,
      });
    }
  }, [admin, reset]);

  const onSubmit = handleSubmit(async (values) => {
    if (!admin?.organisationId) return;
    try {
      await updateMutation.mutateAsync({
        organisationId: admin.organisationId,
        adminId: admin.id,
        name: values.name,
        phone: values.phone.trim() === '' ? null : values.phone.trim(),
        isActive: values.isActive,
      });
      toast.success('Organisation admin updated');
      onClose();
    } catch (err) {
      applyServerErrors(err, setError);
    }
  });

  return (
    <Modal
      open={Boolean(admin)}
      onClose={onClose}
      title={`Edit admin · ${admin?.name ?? ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="edit-org-admin-form" loading={isSubmitting}>
            Save changes
          </Button>
        </>
      }
    >
      <form id="edit-org-admin-form" onSubmit={onSubmit} className="grid grid-cols-1 gap-4" noValidate>
        <Input label="Full name" required error={errors.name?.message} {...register('name')} />
        <Input label="Phone number" error={errors.phone?.message} {...register('phone')} />
        <Checkbox label="Active" description="Inactive admins cannot sign in" {...register('isActive')} />
      </form>
    </Modal>
  );
}

const DEFAULT_FILTERS = { search: '', organisationId: '', status: '' };

export default function OrgAdminsPage() {
  const { data, isLoading } = usePlatformOverview();
  const { data: orgsData } = useOrganisations({ limit: 100 });
  const updateMutation = useUpdateOrgAdmin();
  const [filters, setFiltersState] = useState(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const setFilters = (patch) => {
    setFiltersState((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };
  const resetFilters = () => {
    setFiltersState(DEFAULT_FILTERS);
    setPage(1);
  };

  const orgOptions = (orgsData?.data || []).map((o) => ({ value: String(o.id), label: `${o.name} (${o.code})` }));

  const rows = useMemo(() => {
    const all = data?.orgAdmins || [];
    const q = filters.search.trim().toLowerCase();
    return all.filter((a) => {
      if (filters.organisationId && String(a.organisationId) !== filters.organisationId) return false;
      if (filters.status === 'active' && !a.isActive) return false;
      if (filters.status === 'inactive' && a.isActive) return false;
      if (q) {
        const hay = `${a.name} ${a.email} ${a.organisationName || ''} ${a.organisationCode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data?.orgAdmins, filters]);

  const totalPages = Math.max(1, Math.ceil(rows.length / limit));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * limit;
    return rows.slice(start, start + limit);
  }, [rows, safePage, limit]);

  const toggleActive = (admin) => {
    if (!admin.organisationId) return;
    updateMutation.mutate(
      { organisationId: admin.organisationId, adminId: admin.id, isActive: !admin.isActive },
      { onSuccess: () => toast.success(admin.isActive ? 'Admin deactivated' : 'Admin activated') },
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Organisation admins"
        description="Accounts managing each organisation across the platform."
        actions={
          <Button icon={Plus} onClick={() => setModalOpen(true)}>
            New org admin
          </Button>
        }
      />

      <Card padded={false}>
        <FilterBar
          filters={filters}
          setFilters={setFilters}
          resetFilters={resetFilters}
          showGender={false}
          searchPlaceholder="Name, email, organisation"
        >
          <FilterSelect
            value={filters.organisationId}
            onChange={(organisationId) => setFilters({ organisationId })}
            allLabel="All organisations"
            options={orgOptions}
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
      </Card>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="space-y-3.5">
              <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3.5">
                <div className="flex items-center gap-3">
                  <div className="skeleton h-10 w-10 rounded-xl" />
                  <div>
                    <div className="skeleton h-4 w-32" />
                    <div className="skeleton mt-1.5 h-3.5 w-20" />
                  </div>
                </div>
                <div className="skeleton h-6 w-10 rounded-full" />
              </div>
              <div className="space-y-2">
                <div className="skeleton h-3.5 w-44" />
                <div className="skeleton h-3.5 w-32" />
              </div>
            </Card>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={UserCog} title="No organisation admins found" />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {pagedRows.map((a) => (
            <Card key={a.id} className="flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
                      <UserCog className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-gray-900">{a.name}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {a.organisationCode ? (
                          <Badge tone="gray">{a.organisationCode}</Badge>
                        ) : (
                          <span className="text-xs text-gray-400">Unassigned</span>
                        )}
                        <StatusBadge status={a.isActive ? 'active' : 'inactive'} />
                      </div>
                    </div>
                  </div>
                  {a.organisationId && (
                    <Toggle
                      checked={a.isActive}
                      onChange={() => toggleActive(a)}
                      loading={updateMutation.isPending && updateMutation.variables?.adminId === a.id}
                      ariaLabel={`${a.isActive ? 'Deactivate' : 'Activate'} ${a.name}`}
                    />
                  )}
                </div>

                <div className="mt-3.5 space-y-1.5 text-xs text-gray-600">
                  {a.organisationName && (
                    <div className="flex items-center gap-2">
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                      <span className="truncate">{a.organisationName}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                    <span className="truncate">{a.email}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                    <span className="truncate">{a.phone || '—'}</span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-gray-100 pt-3 text-xs text-gray-400">
                <span>Last sign-in: {formatDateTime(a.lastLoginAt)}</span>
                {a.organisationId && (
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Edit admin"
                    aria-label={`Edit ${a.name}`}
                    onClick={() => setEditing(a)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card padded={false}>
        <Pagination
          meta={{ page: safePage, limit, total: rows.length, totalPages }}
          onPageChange={(nextPage) => setPage(nextPage)}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
        />
      </Card>

      <NewOrgAdminModal open={modalOpen} onClose={() => setModalOpen(false)} orgOptions={orgOptions} />
      <EditOrgAdminModal admin={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
