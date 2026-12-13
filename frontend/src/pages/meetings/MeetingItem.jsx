import { Link, useNavigate } from 'react-router-dom';
import { Clock, Clock4, MapPin, StopCircle, UserRound, Users } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import { useAuth } from '../../context/AuthContext';

/** Where each role's Meetings page lives. */
const AREA = {
  org_admin: '/admin',
  boys_hostel_manager: '/admin',
  girls_hostel_manager: '/admin',
  super_admin: '/admin',
  warden: '/warden',
  mess_manager: '/mess-manager',
  caretaker: '/caretaker',
  student: '/student',
};
export const meetingsPath = (role) => `${AREA[role] || '/admin'}/meetings`;

const timeOf = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * Where a meeting stands. Staff see the verification workflow (photo review applies to warden and hostel
 * manager meetings); students only get scheduled / in progress / completed / verified from the server.
 */
const STAGES = {
  in_progress: ['green', 'In progress'],
  ended: ['gray', 'Ended'],
  awaiting_photos: ['yellow', 'Awaiting photos'],
  pending: ['yellow', 'Pending verification'],
  approved: ['green', 'Verified'],
  rejected: ['red', 'Rejected'],
  // students
  completed: ['gray', 'Completed'],
  verified: ['green', 'Meeting Verified'],
};

export function MeetingStatus({ meeting }) {
  if (meeting.isCancelled) return <Badge tone="red">Cancelled</Badge>;
  if (STAGES[meeting.stage]) {
    const [tone, label] = STAGES[meeting.stage];
    return <Badge tone={tone}>{label}</Badge>;
  }
  if (meeting.isPast) return <Badge>Ended</Badge>;
  const now = new Date();
  if (new Date(meeting.startsAt) <= now) return <Badge tone="green">In progress</Badge>;
  if (isSameDay(new Date(meeting.startsAt), now)) return <Badge tone="indigo">Today</Badge>;
  return null;
}

/** A meeting's page for the signed-in user. */
export const meetingPath = (role, id) => `${meetingsPath(role)}/${id}`;

/** "Extended until 11:30" / "Ended early at 10:40" notes. */
export function MeetingTimeNotes({ meeting }) {
  if (meeting.isCancelled) return null;
  return (
    <>
      {meeting.endedAt && (
        <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-gray-600">
          <StopCircle className="h-3.5 w-3.5" /> Ended by the organiser at {timeOf(meeting.endedAt)}
        </p>
      )}
      {!meeting.endedAt && meeting.extendedAt && (
        <p className="mt-1 inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
          <Clock4 className="h-3.5 w-3.5" /> Extended until {timeOf(meeting.endsAt)}
          {meeting.originalEndsAt ? ` (was ${timeOf(meeting.originalEndsAt)})` : ''}
        </p>
      )}
    </>
  );
}

/** One meeting: date tile, title, time, place, organiser and who is invited. */
export default function MeetingItem({ meeting, compact = false, actions = null }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const start = new Date(meeting.startsAt);
  const muted = meeting.isCancelled || meeting.isPast;
  const detailsUrl = meetingPath(user?.role, meeting.id);
  return (
    <div
      onClick={() => navigate(detailsUrl)}
      className="-m-2 flex cursor-pointer flex-wrap gap-x-4 gap-y-2 rounded-lg p-2 transition-colors hover:bg-slate-50/80"
    >
      <div
        className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-lg ${
          muted ? 'bg-gray-100 text-gray-500' : 'bg-primary-50 text-primary-700'
        }`}
      >
        <span className="text-[11px] font-semibold uppercase">
          {start.toLocaleDateString(undefined, { month: 'short' })}
        </span>
        <span className="text-xl font-bold leading-none">{start.getDate()}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3
            className={`text-sm font-semibold ${meeting.isCancelled ? 'text-gray-500 line-through' : 'text-gray-900'}`}
          >
            <Link to={meetingPath(user?.role, meeting.id)} className="hover:text-primary-700 hover:underline">
              {meeting.title}
            </Link>
          </h3>
          <MeetingStatus meeting={meeting} />
        </div>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" />
            {start.toLocaleDateString(undefined, { weekday: 'short' })}, {timeOf(meeting.startsAt)} –{' '}
            {timeOf(meeting.endsAt)}
          </span>
          {meeting.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {meeting.location}
            </span>
          )}
          {!compact && meeting.organiserName && (
            <span className="inline-flex items-center gap-1">
              <UserRound className="h-3.5 w-3.5" />
              {meeting.organiserName} · {meeting.organiserRoleLabel}
            </span>
          )}
        </div>
        <div>
          <MeetingTimeNotes meeting={meeting} />
        </div>
        {!compact && meeting.audienceSummary && (
          <p className="mt-1 inline-flex items-start gap-1 text-xs text-gray-500">
            <Users className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{meeting.audienceSummary}</span>
          </p>
        )}
        {!compact && meeting.reviewStatus === 'rejected' && meeting.rejectionReason && (
          <p className="mt-2 text-xs text-red-700">
            Rejected{meeting.reviewedByName ? ` by ${meeting.reviewedByName}` : ''}: {meeting.rejectionReason}
          </p>
        )}
        {!compact && meeting.agenda && (
          <p className="mt-2 whitespace-pre-line text-sm text-gray-600">{meeting.agenda}</p>
        )}
      </div>
      {actions && (
        <div
          className="flex w-full flex-wrap items-start gap-1 pl-[4.5rem] sm:w-auto sm:shrink-0 sm:pl-0"
          onClick={(e) => e.stopPropagation()}
        >
          {actions}
        </div>
      )}
    </div>
  );
}
