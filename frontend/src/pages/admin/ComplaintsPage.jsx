import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Eye, MessageSquareWarning, PencilLine } from 'lucide-react';
import { useComplaints, useUpdateComplaint } from '../../hooks/useComplaints';
import { useHostelOptions } from '../../hooks/useHostels';
import { useWardens } from '../../hooks/useWardens';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { useAccess } from '../../hooks/useAccess';
import { useSupportStaff } from '../../hooks/useSupportStaff';
import { useAuth } from '../../context/AuthContext';
import FilterBar, { FilterSelect } from '../../components/filters/FilterBar';
import { ListCard, ListPage, PageHeader } from '../../components/ui/Card';
import Table, { useRowSelection } from '../../components/ui/Table';
import Pagination from '../../components/ui/Pagination';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Select from '../../components/ui/Select';
import Badge, { GenderBadge, StatusBadge } from '../../components/ui/Badge';
import { formatDate, formatDateTime, labelize, toOptions } from '../../lib/format';
import { COMPLAINT_CATEGORIES, COMPLAINT_STATUSES, FLOORS } from '../../lib/constants';
import ImportExportActions from '../../components/ui/ImportExportActions';
import { ComplaintAttachmentGallery } from '../../components/complaints/ComplaintAttachments';

const DEFAULTS = { page: 1, limit: 10, search: '', gender: '', hostelId: '', floor: '', status: '', category: '' };

function floorLabel(floor) {
  if (floor === null || floor === undefined || floor === '') return '';
  const match = FLOORS.find((f) => f.value === Number(floor));
  return match ? match.label : `Floor ${floor}`;
}

function ViewComplaintModal({ complaint, onClose }) {
  return (
    <Modal
      open={Boolean(complaint)}
      onClose={onClose}
      size="lg"
      title={complaint?.title}
      description={complaint ? `${labelize(complaint.category)} · raised ${formatDateTime(complaint.createdAt)}` : ''}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {complaint && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={complaint.status} />
            {complaint.assignedToName && <Badge tone="indigo">Assigned: {complaint.assignedToName}</Badge>}
          </div>
          <div className="rounded-xl bg-gray-50 p-4 text-sm">
            <p className="whitespace-pre-line text-gray-700">{complaint.description}</p>
            <p className="mt-3 text-xs text-gray-500">
              {complaint.studentName} ({complaint.registerNo}) · {complaint.hostelName}
              {complaint.floor !== null && complaint.floor !== undefined ? ` · ${floorLabel(complaint.floor)}` : ''}
              {complaint.roomNumber ? ` · Room ${complaint.roomNumber}` : ''}
            </p>
          </div>
          <ComplaintAttachmentGallery attachments={complaint.attachments} />
          <dl className="grid grid-cols-2 gap-3 text-xs text-gray-500">
            <div>
              <dt>Assigned to</dt>
              <dd className="text-sm text-gray-900">{complaint.assignedToName || 'Unassigned'}</dd>
            </div>
            <div>
              <dt>Resolved</dt>
              <dd className="text-sm text-gray-900">{formatDateTime(complaint.resolvedAt) || '—'}</dd>
            </div>
          </dl>
        </div>
      )}
    </Modal>
  );
}

function UpdateComplaintModal({ complaint, onClose }) {
  const { user } = useAuth();
  const { adminView, canManage: isAdmin, canManageManagers, enabledRoles, platformView } = useAccess();
  const updateMutation = useUpdateComplaint();
  const { data: wardens } = useWardens(
    { hostelId: complaint?.hostelId, limit: 100, status: 'active' },
    { enabled: Boolean(isAdmin && complaint) },
  );
  // Caretakers of the complaint's side who look after (part of) its hostel; only the org admin may list them.
  // The API makes the final check that the caretaker covers the student's room.
  const { data: caretakers } = useSupportStaff(
    'caretaker',
    { limit: 100, status: 'active', hostelGender: complaint?.gender },
    { enabled: Boolean(canManageManagers && enabledRoles.includes('caretaker') && complaint) },
  );
  const [form, setForm] = useState({ status: '', assignedTo: '' });

  useEffect(() => {
    if (complaint) {
      setForm({
        status: complaint.status,
        assignedTo: complaint.assignedTo ? String(complaint.assignedTo) : '',
      });
    }
  }, [complaint]);

  const assigneeOptions = platformView ? [] : [{ value: String(user.id), label: `Me (${user.name})` }];
  for (const w of wardens?.data ?? []) {
    if (w.id !== user.id) assigneeOptions.push({ value: String(w.id), label: `${w.name} (warden)` });
  }
  for (const c of caretakers?.data ?? []) {
    const coversHostel = (c.assignments ?? []).some((a) => a.hostelId === complaint?.hostelId);
    if (c.id !== user.id && coversHostel) assigneeOptions.push({ value: String(c.id), label: `${c.name} (caretaker)` });
  }
  if (complaint?.assignedTo && !assigneeOptions.some((o) => o.value === String(complaint.assignedTo))) {
    assigneeOptions.push({
      value: String(complaint.assignedTo),
      label: complaint.assignedToName || 'Current assignee',
    });
  }

  const save = () =>
    updateMutation.mutate(
      {
        id: complaint.id,
        status: form.status,
        ...(adminView ? { assignedTo: form.assignedTo ? Number(form.assignedTo) : null } : {}),
      },
      {
        onSuccess: () => {
          toast.success('Complaint updated');
          onClose();
        },
      },
    );

  return (
    <Modal
      open={Boolean(complaint)}
      onClose={onClose}
      size="lg"
      title={complaint?.title}
      description={complaint ? `${labelize(complaint.category)} · raised ${formatDateTime(complaint.createdAt)}` : ''}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={updateMutation.isPending}>
            Save
          </Button>
        </>
      }
    >
      {complaint && (
        <div className="space-y-5">
          <div className="rounded-xl bg-gray-50 p-4 text-sm">
            <p className="whitespace-pre-line text-gray-700">{complaint.description}</p>
            <p className="mt-3 text-xs text-gray-500">
              {complaint.studentName} ({complaint.registerNo}) · {complaint.hostelName}
              {complaint.floor !== null && complaint.floor !== undefined ? ` · ${floorLabel(complaint.floor)}` : ''}
              {complaint.roomNumber ? ` · Room ${complaint.roomNumber}` : ''}
            </p>
          </div>
          <ComplaintAttachmentGallery attachments={complaint.attachments} />
          <div className={`grid grid-cols-1 gap-4 ${adminView ? 'sm:grid-cols-2' : ''}`}>
            <Select
              label="Status"
              value={form.status}
              onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
              options={toOptions(COMPLAINT_STATUSES)}
            />
            {adminView && (
              <Select
                label="Assigned to"
                value={form.assignedTo}
                onChange={(e) => setForm((f) => ({ ...f, assignedTo: e.target.value }))}
                placeholder="Unassigned"
                options={assigneeOptions}
              />
            )}
          </div>
          {complaint.resolvedAt && (
            <p className="text-xs text-gray-500">Resolved {formatDateTime(complaint.resolvedAt)}</p>
          )}
        </div>
      )}
    </Modal>
  );
}

export default function ComplaintsPage() {
  const { user } = useAuth();
  const { managedGender, adminView, isCaretaker } = useAccess();
  const canUpdate = adminView || isCaretaker;
  const { filters, setFilters, resetFilters } = useUrlFilters(DEFAULTS);
  const selection = useRowSelection(filters);
  const effectiveGender = managedGender || filters.gender;
  const { data, isLoading, isFetching } = useComplaints({ ...filters, gender: effectiveGender });
  const { options: hostelOptions } = useHostelOptions(effectiveGender);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);

  const columns = [
    {
      key: 'title',
      header: 'Complaint',
      render: (c) => (
        <div className="max-w-xs">
          <p className="truncate font-medium text-gray-900">{c.title}</p>
          <p className="text-xs text-gray-500">{labelize(c.category)}</p>
        </div>
      ),
    },
    {
      key: 'student',
      header: 'Student',
      render: (c) => (
        <div>
          <p>{c.studentName}</p>
          <p className="text-xs text-gray-500">{c.registerNo}</p>
        </div>
      ),
    },
    { key: 'gender', header: 'Gender', render: (c) => <GenderBadge gender={c.gender} /> },
    {
      key: 'hostel',
      header: 'Hostel / Room',
      render: (c) => (
        <span>
          {c.hostelName}
          {c.floor !== null && c.floor !== undefined && <span className="text-gray-400"> · {floorLabel(c.floor)}</span>}
          {c.roomNumber && <span className="text-gray-400"> · {c.roomNumber}</span>}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (c) => <StatusBadge status={c.status} /> },
    {
      key: 'assignedToName',
      header: 'Assigned',
      render: (c) =>
        c.assignedToName ? <Badge tone="indigo">{c.assignedToName}</Badge> : <span className="text-gray-400">—</span>,
    },
    { key: 'createdAt', header: 'Raised', className: 'whitespace-nowrap', render: (c) => formatDate(c.createdAt) },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (c) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            title="View"
            aria-label={`View complaint ${c.title}`}
            onClick={() => setViewing(c)}
          >
            <Eye className="h-4 w-4" />
          </Button>
          {canUpdate && (
            <Button variant="secondary" size="sm" icon={PencilLine} onClick={() => setEditing(c)}>
              Update
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <ListPage>
      <PageHeader
        title="Complaints"
        description={
          user.role === 'warden'
            ? 'View complaints raised in your hostels.'
            : user.role === 'caretaker'
              ? 'Complaints assigned to your floor.'
              : 'Maintenance and service complaints across all hostels.'
        }
        actions={
          <ImportExportActions
            exportSelectedIds={selection.list}
            exportPath="/complaints/export"
            exportParams={filters}
          />
        }
      />
      <ListCard>
        <FilterBar
          filters={filters}
          setFilters={(patch) => setFilters('gender' in patch ? { ...patch, hostelId: '' } : patch)}
          resetFilters={resetFilters}
          searchPlaceholder="Title, student, register no"
        >
          <FilterSelect
            value={filters.hostelId}
            onChange={(hostelId) => setFilters({ hostelId })}
            allLabel="All hostels"
            options={hostelOptions}
          />
          <FilterSelect
            value={filters.floor}
            onChange={(floor) => setFilters({ floor })}
            allLabel="All floors"
            options={FLOORS.map((f) => ({ value: String(f.value), label: f.label }))}
          />
          <FilterSelect
            value={filters.status}
            onChange={(status) => setFilters({ status })}
            allLabel="All statuses"
            options={toOptions(COMPLAINT_STATUSES)}
          />
          <FilterSelect
            value={filters.category}
            onChange={(category) => setFilters({ category })}
            allLabel="All categories"
            options={toOptions(COMPLAINT_CATEGORIES)}
          />
        </FilterBar>
        <Table
          selection={selection}
          columns={columns}
          rows={data?.data}
          loading={isLoading || isFetching}
          emptyIcon={MessageSquareWarning}
          emptyTitle="No complaints found"
        />
        <Pagination
          meta={data?.meta}
          onPageChange={(page) => setFilters({ page })}
          onLimitChange={(limit) => setFilters({ limit })}
        />
      </ListCard>
      <UpdateComplaintModal complaint={editing} onClose={() => setEditing(null)} />
      <ViewComplaintModal complaint={viewing} onClose={() => setViewing(null)} />
    </ListPage>
  );
}
