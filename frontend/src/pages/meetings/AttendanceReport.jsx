import { useMemo, useState } from 'react';
import { CheckCircle2, CircleDashed, Search, UserX, Users } from 'lucide-react';
import { Spinner } from '../../components/ui/Spinner';
import Badge from '../../components/ui/Badge';
import { getErrorMessage } from '../../api/client';
import { useMeetingAttendance } from '../../hooks/useMeetings';

const ROLE_LABELS = {
  student: 'Student',
  warden: 'Warden',
  caretaker: 'Caretaker',
  mess_manager: 'Mess manager',
  boys_hostel_manager: 'Boys’ hostel manager',
  girls_hostel_manager: 'Girls’ hostel manager',
};
const STATUS = {
  attended: ['green', 'Attended'],
  started_only: ['yellow', 'Started only'],
  not_attended: ['gray', 'Not attended'],
};
const TABS = [
  { value: 'attended', label: 'Attended' },
  { value: 'not_attended', label: 'Not attended' },
  { value: 'all', label: 'Everyone' },
];
const timeOf = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function Tile({ icon: Icon, label, value, tone }) {
  return (
    <div className="rounded-lg border border-gray-200 p-3">
      <p className="flex items-center gap-1.5 text-xs font-medium text-gray-500">
        <Icon className={`h-4 w-4 ${tone}`} />
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold text-gray-900">{value}</p>
    </div>
  );
}

/** Who was invited, who attended (both OTPs), who did not. Worked out by the server from the OTP check-ins. */
export default function AttendanceReport({ meetingId }) {
  const { data, isLoading, error } = useMeetingAttendance(meetingId, { refetchInterval: 30000 });
  const [tab, setTab] = useState('attended');
  const [search, setSearch] = useState('');

  const people = useMemo(() => {
    const list = data?.people ?? [];
    const term = search.trim().toLowerCase();
    return list.filter((p) => {
      if (tab === 'attended' && p.status !== 'attended') return false;
      if (tab === 'not_attended' && p.status === 'attended') return false;
      if (!term) return true;
      return [p.name, p.email, p.registerNo, p.room].some((v) => v && String(v).toLowerCase().includes(term));
    });
  }, [data, tab, search]);

  if (isLoading) return <Spinner />;
  if (error) return <p className="text-sm text-red-600">{getErrorMessage(error)}</p>;
  const { summary } = data;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile icon={Users} label="Invited" value={summary.invited} tone="text-gray-500" />
        <Tile icon={CheckCircle2} label="Attended" value={summary.attended} tone="text-emerald-600" />
        <Tile icon={UserX} label="Not attended" value={summary.notAttended} tone="text-red-500" />
        <Tile icon={CircleDashed} label="Started only" value={summary.startedOnly} tone="text-amber-500" />
      </div>
      <p className="text-xs text-gray-500">
        Attended = entered both the Start OTP and the End OTP. “Started only” people count as not attended.
      </p>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label="Attendance" className="inline-flex rounded-lg bg-gray-100 p-1">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={tab === t.value}
              onClick={() => setTab(t.value)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                tab === t.value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <label className="relative block sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, roll no, room"
            aria-label="Search attendance"
            className="form-control pl-9"
          />
        </label>
      </div>

      {people.length === 0 ? (
        <p className="py-6 text-center text-sm text-gray-500">
          {summary.invited === 0 ? 'Nobody is invited to this meeting.' : 'Nobody here.'}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Details</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Start OTP</th>
                <th className="px-3 py-2">End OTP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {people.map((p) => {
                const [tone, label] = STATUS[p.status];
                return (
                  <tr key={p.userId}>
                    <td className="px-3 py-2">
                      <p className="font-medium text-gray-900">{p.name}</p>
                      <p className="text-xs text-gray-500">{p.email}</p>
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-600">
                      {p.role === 'student' ? (
                        <>
                          {p.registerNo}
                          {p.year ? ` · Year ${p.year}` : ''}
                          {p.room ? <span className="block">{p.room}</span> : null}
                        </>
                      ) : (
                        ROLE_LABELS[p.role] || p.role
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={tone}>{label}</Badge>
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-600">{p.startedAt ? timeOf(p.startedAt) : '—'}</td>
                    <td className="px-3 py-2 text-xs text-gray-600">{p.endedAt ? timeOf(p.endedAt) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
