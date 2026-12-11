import Badge from '../../components/ui/Badge';
import { formatDateTime, labelize } from '../../lib/format';

export const RELATIONS = ['father', 'mother', 'guardian', 'sibling', 'relative', 'friend', 'other'];

export const ID_TYPES = [
  { value: 'aadhaar', label: 'Aadhaar' },
  { value: 'driving_licence', label: 'Driving licence' },
  { value: 'voter_id', label: 'Voter ID' },
  { value: 'passport', label: 'Passport' },
  { value: 'college_id', label: 'College ID' },
  { value: 'other', label: 'Other' },
];

export const STATUS_OPTIONS = [
  { value: 'pending', label: 'Waiting for warden' },
  { value: 'approved', label: 'Approved' },
  { value: 'inside', label: 'Inside now' },
  { value: 'overdue', label: 'Overstaying' },
  { value: 'completed', label: 'Left' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'expired', label: 'Expired' },
];

const TONES = {
  pending: 'yellow',
  approved: 'green',
  inside: 'blue',
  completed: 'gray',
  rejected: 'red',
  cancelled: 'gray',
};

export function VisitStatus({ visit }) {
  const label = STATUS_OPTIONS.find((o) => o.value === visit.status)?.label;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {visit.isExpired ? <Badge tone="gray">Expired</Badge> : <Badge tone={TONES[visit.status]}>{label}</Badge>}
      {visit.isOverdue && <Badge tone="red">Overstaying</Badge>}
      {visit.createdVia === 'security' && <Badge tone="indigo">Created by Security</Badge>}
    </div>
  );
}

export function VisitorCell({ visit }) {
  return (
    <div className="min-w-0">
      <p className="font-medium text-gray-900">{visit.visitorName}</p>
      <p className="text-xs text-gray-500">
        {labelize(visit.relation)} · {visit.visitorPhone}
      </p>
      <p className="max-w-[16rem] truncate text-xs text-gray-400" title={visit.purpose}>
        {visit.purpose}
      </p>
    </div>
  );
}

export function VisitTimes({ visit }) {
  return (
    <div className="whitespace-nowrap text-sm">
      <p>
        <span className="text-gray-400">{visit.checkedInAt ? 'In ' : 'Arrives '}</span>
        {formatDateTime(visit.checkedInAt || visit.expectedArrival)}
      </p>
      <p>
        <span className="text-gray-400">{visit.checkedOutAt ? 'Out ' : 'Until '}</span>
        {formatDateTime(visit.checkedOutAt || visit.expectedDeparture)}
      </p>
    </div>
  );
}
