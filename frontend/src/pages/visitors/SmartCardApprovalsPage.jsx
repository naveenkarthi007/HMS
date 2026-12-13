import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, IdCard, X } from 'lucide-react';
import { getFieldErrors } from '../../api/client';
import { useCardRequest, useCardRequests, useReviewCard } from '../../hooks/useVisitors';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import FilterBar, { FilterSelect } from '../../components/filters/FilterBar';
import { ListCard, ListPage, PageHeader } from '../../components/ui/Card';
import Table from '../../components/ui/Table';
import Pagination from '../../components/ui/Pagination';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import { Textarea } from '../../components/ui/Input';
import Badge, { StatusBadge } from '../../components/ui/Badge';
import { Spinner } from '../../components/ui/Spinner';
import { CardPeople } from '../../components/smartcard/SmartCard';
import { formatDateTime } from '../../lib/format';

const DEFAULTS = { page: 1, limit: 10, search: '', status: '' };
const STATUS_LABELS = {
  pending_warden: 'Waiting for warden',
  pending_manager: 'Waiting for manager',
  approved: 'Approved',
  rejected: 'Rejected',
};

const CardStatus = ({ status }) => (
  <StatusBadge status={status.startsWith('pending') ? 'pending' : status} label={STATUS_LABELS[status]} />
);

function ReviewCardModal({ id, onClose }) {
  const { data: request, isLoading } = useCardRequest(id);
  const reviewMutation = useReviewCard();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    setNote('');
    setError('');
  }, [id]);

  const decide = async (decision) => {
    if (decision === 'rejected' && !note.trim()) return setError('Tell the student why');
    try {
      await reviewMutation.mutateAsync({ id, decision, note: note.trim() || null });
      toast.success(decision === 'approved' ? 'Approved' : 'Rejected');
      onClose();
    } catch (err) {
      setError(getFieldErrors(err).note || '');
    }
  };

  const replaced = request?.type === 'replace';
  const changedSlots = new Set(request?.people.map((p) => p.slot));
  const before = request?.current.filter((p) => changedSlots.has(p.slot)) ?? [];

  return (
    <Modal
      open={Boolean(id)}
      onClose={onClose}
      size="lg"
      title={request ? `${request.studentName} · ${replaced ? 'Card change' : 'New smart card'}` : 'Smart card'}
      description={request ? `${request.registerNo} · ${request.hostelName ?? ''}` : ''}
      footer={
        request?.canReview ? (
          <>
            <Button variant="secondary" icon={X} loading={reviewMutation.isPending} onClick={() => decide('rejected')}>
              Reject
            </Button>
            <Button
              variant="success"
              icon={Check}
              loading={reviewMutation.isPending}
              onClick={() => decide('approved')}
            >
              Approve
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      {isLoading && <Spinner />}
      {request && (
        <div className="space-y-5">
          <div className="text-sm text-gray-600">
            <CardStatus status={request.status} />
            {request.reason && <p className="mt-2">Reason: {request.reason}</p>}
            {request.wardenName && (
              <p>
                Warden: {request.wardenName}, {formatDateTime(request.wardenAt)}
                {request.wardenNote ? ` — ${request.wardenNote}` : ''}
              </p>
            )}
            {request.managerName && (
              <p>
                Manager: {request.managerName}, {formatDateTime(request.managerAt)}
                {request.managerNote ? ` — ${request.managerNote}` : ''}
              </p>
            )}
          </div>
          {replaced && request.status.startsWith('pending') && before.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-gray-900">On the card now</h3>
              <CardPeople people={before} />
            </section>
          )}
          <section>
            <h3 className="mb-2 text-sm font-semibold text-gray-900">
              {replaced ? 'Wants to change to' : 'Submitted'}
            </h3>
            <CardPeople people={request.people} />
          </section>
          {request.canReview && (
            <Textarea
              label="Note (required to reject)"
              rows={2}
              maxLength={500}
              value={note}
              error={error}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
        </div>
      )}
    </Modal>
  );
}

export default function SmartCardApprovalsPage() {
  const { filters, setFilters, resetFilters } = useUrlFilters(DEFAULTS);
  const { data, isLoading, isFetching } = useCardRequests(filters);
  const [reviewing, setReviewing] = useState(null);

  const columns = [
    {
      key: 'student',
      header: 'Student',
      render: (r) => (
        <div>
          <p className="font-medium text-gray-900">{r.studentName}</p>
          <p className="text-xs text-gray-500">
            {r.registerNo} · {r.hostelName}
            {r.roomNumber ? ` · ${r.roomNumber}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Request',
      render: (r) => (
        <Badge tone={r.type === 'issue' ? 'indigo' : 'blue'}>{r.type === 'issue' ? 'New card' : 'Change'}</Badge>
      ),
    },
    { key: 'createdAt', header: 'Sent', className: 'whitespace-nowrap', render: (r) => formatDateTime(r.createdAt) },
    { key: 'status', header: 'Status', render: (r) => <CardStatus status={r.status} /> },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (r) => (
        <Button variant={r.canReview ? 'primary' : 'secondary'} size="sm" onClick={() => setReviewing(r.id)}>
          {r.canReview ? 'Review' : 'View'}
        </Button>
      ),
    },
  ];

  return (
    <ListPage>
      <PageHeader
        title="Smart card approvals"
        description="Changes to girls’ smart cards: the warden approves first, then the girls’ hostel manager."
      />
      <ListCard>
        <FilterBar
          filters={filters}
          setFilters={setFilters}
          resetFilters={resetFilters}
          showGender={false}
          searchPlaceholder="Student or register no"
        >
          <FilterSelect
            value={filters.status}
            onChange={(status) => setFilters({ status })}
            allLabel="All statuses"
            options={[
              { value: 'open', label: 'Waiting' },
              ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
            ]}
          />
        </FilterBar>
        <Table
          columns={columns}
          rows={data?.data}
          loading={isLoading || isFetching}
          emptyIcon={IdCard}
          emptyTitle="No smart card requests"
        />
        <Pagination
          meta={data?.meta}
          onPageChange={(page) => setFilters({ page })}
          onLimitChange={(limit) => setFilters({ limit })}
        />
      </ListCard>
      <ReviewCardModal id={reviewing} onClose={() => setReviewing(null)} />
    </ListPage>
  );
}
