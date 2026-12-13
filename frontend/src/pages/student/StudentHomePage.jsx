import { Link } from 'react-router-dom';
import {
  BedDouble,
  Building2,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  Footprints,
  Megaphone,
  MessageSquareWarning,
  Phone,
  Pin,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { useMyProfile } from '../../hooks/useStudents';
import { useNotices } from '../../hooks/useNotices';
import { useComplaints } from '../../hooks/useComplaints';
import { useLeaves } from '../../hooks/useLeaves';
import { useOutings } from '../../hooks/useOutings';
import { useApplications, useBookingStatus } from '../../hooks/useApplications';
import { useMessMonth } from '../../hooks/useMess';
import Card, { CardHeader } from '../../components/ui/Card';
import UpcomingMeetingsCard from '../meetings/UpcomingMeetingsCard';
import EmptyState from '../../components/ui/EmptyState';
import { StatusBadge } from '../../components/ui/Badge';
import { Spinner } from '../../components/ui/Spinner';
import { formatDate, formatDateTime, initials, labelize, todayIso } from '../../lib/format';
import { MEALS } from '../../lib/constants';

const countBy = (rows = [], key = 'status') =>
  rows.reduce((acc, row) => ({ ...acc, [row[key]]: (acc[row[key]] || 0) + 1 }), {});

export default function StudentHomePage() {
  const { data: profile, isLoading } = useMyProfile();
  const { data: notices } = useNotices({ limit: 3 });
  const { data: complaints } = useComplaints({ limit: 100 });
  const { data: leaves } = useLeaves({ limit: 100 });
  const { data: outings } = useOutings({ limit: 100 });
  const { data: applications } = useApplications({ limit: 1 });
  const { data: bookingStatus } = useBookingStatus();
  const bookingOpen = bookingStatus?.open !== false;
  const canBook = bookingStatus?.eligible !== false;
  const month = todayIso().slice(0, 7);
  const { data: mess } = useMessMonth({ month }, { enabled: Boolean(profile?.room) });

  if (isLoading || !profile) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="lg" />
      </div>
    );
  }

  const room = profile.room;

  const complaintCounts = countBy(complaints?.data);
  const leaveCounts = countBy(leaves?.data);
  const outingCounts = countBy(outings?.data);
  const latestComplaint = complaints?.data?.[0];
  const latestLeave = leaves?.data?.[0];
  const latestOuting = outings?.data?.[0];
  const application = applications?.data?.[0];
  const todayMenu = mess?.menus?.find((m) => m.date === todayIso());

  const requestRows = [
    {
      title: 'Complaints',
      icon: MessageSquareWarning,
      to: '/student/complaints',
      count: Object.values(complaintCounts).reduce((s, n) => s + n, 0),
      sub: latestComplaint ? `${latestComplaint.title} · ${labelize(latestComplaint.status)}` : 'No complaints raised',
      status: latestComplaint?.status,
    },
    {
      title: 'Leave requests',
      icon: CalendarDays,
      to: '/student/leaves',
      count: Object.values(leaveCounts).reduce((s, n) => s + n, 0),
      sub: latestLeave
        ? `${formatDate(latestLeave.fromDate)} – ${formatDate(latestLeave.toDate)}`
        : 'No leave requests',
      status: latestLeave?.status,
    },
    {
      title: 'Outing',
      icon: Footprints,
      to: '/student/outings',
      count: Object.values(outingCounts).reduce((s, n) => s + n, 0),
      sub: latestOuting ? `${latestOuting.destination} · ${formatDateTime(latestOuting.outAt)}` : 'No outing requests',
      status: latestOuting?.status,
    },
  ];

  return (
    <div className="space-y-5 p-4 sm:p-6">
      {/* My room + student strip */}
      <Card padded={false} className="border-b border-slate-200/80 pb-2">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-purple-100 text-sm font-semibold text-purple-700">
              {initials(profile.name)}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold tracking-tight text-slate-900">{profile.name}</h2>
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                  {profile.registerNo}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {profile.department} · Year {profile.year}
              </p>
            </div>
          </div>

          {room && (
            <div className="flex flex-wrap items-center gap-5">
              <div className="flex items-center gap-2.5">
                <Building2 className="h-[18px] w-[18px] shrink-0 text-slate-700" aria-hidden="true" />
                <span className="text-sm font-semibold text-slate-900">{room.hostelName}</span>
                <span className="rounded-md bg-purple-50 px-2 py-0.5 text-xs font-semibold text-purple-700">
                  Room {room.roomNumber}
                </span>
                <span className="hidden text-xs text-slate-500 sm:inline">
                  Floor {room.floor} · {labelize(room.roomType)}
                </span>
              </div>

              <div className="flex items-center gap-2 border-l border-slate-200 pl-4">
                <div
                  className="flex items-center gap-1.5"
                  aria-label={`${room.occupied} of ${room.capacity} beds occupied`}
                >
                  {Array.from({ length: room.capacity }).map((_, idx) => {
                    const filled = idx < room.occupied;
                    return (
                      <BedDouble
                        key={idx}
                        className={`h-[18px] w-[18px] ${filled ? 'text-purple-700' : 'text-slate-300'}`}
                        aria-hidden="true"
                      />
                    );
                  })}
                </div>
                <span className="text-xs font-semibold tabular-nums text-slate-700">
                  {room.occupied}/{room.capacity}
                </span>
              </div>
            </div>
          )}
        </div>

        {!room ? (
          <div className="py-6">
            <EmptyState
              icon={BedDouble}
              title="No room allocated yet"
              description={
                application
                  ? `Your hostel application is ${application.status}.`
                  : !canBook
                    ? 'The hostel office allocates rooms for your year. Contact them if you need one.'
                    : bookingOpen
                      ? 'First-year students can apply for a hostel on the Hostel booking page.'
                      : 'Hostel application is currently closed.'
              }
              action={
                !application && bookingOpen && canBook ? (
                  <Link to="/student/booking" className="text-sm font-medium text-primary-600 hover:text-primary-700">
                    Go to Hostel booking
                  </Link>
                ) : null
              }
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            <div className="py-4 sm:pr-6">
              <p className="mb-3.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <Users className="h-4 w-4 text-slate-700" aria-hidden="true" /> Roommates ({room.roommates.length})
              </p>
              {room.roommates.length === 0 ? (
                <p className="text-sm text-slate-500">You have the room to yourself.</p>
              ) : (
                <ul className="space-y-3">
                  {room.roommates.map((m) => (
                    <li key={m.id} className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-purple-50 text-xs font-semibold text-purple-700">
                        {initials(m.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">{m.name}</p>
                        <p className="truncate text-xs text-slate-500">
                          {m.department} · Year {m.year}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="py-4 sm:pl-6">
              <p className="mb-3.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <Phone className="h-4 w-4 text-slate-700" aria-hidden="true" /> Wardens ({room.wardens.length})
              </p>
              {room.wardens.length === 0 ? (
                <p className="text-sm text-slate-500">No warden assigned.</p>
              ) : (
                <ul className="space-y-3">
                  {room.wardens.map((w) => (
                    <li key={w.id} className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                        {initials(w.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">{w.name}</p>
                        <p className="truncate text-xs text-slate-500">{w.phone || w.email}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Requests & status + Upcoming meetings */}
      <div className="grid grid-cols-1 gap-8 border-b border-slate-200/80 pb-6 lg:grid-cols-2">
        <Card className="flex flex-col" padded={false}>
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">Requests &amp; status</h3>
            <p className="mt-0.5 text-xs text-slate-500">Your recent submissions</p>
          </div>
          <div className="flex-1 divide-y divide-slate-100">
            {requestRows.map(({ title, icon: RIcon, to, count, sub, status }) => (
              <Link
                key={title}
                to={to}
                className="group flex items-center gap-3.5 py-3.5 transition-colors hover:bg-slate-50/70"
              >
                <RIcon
                  className="h-[18px] w-[18px] shrink-0 text-slate-700 transition-colors group-hover:text-purple-700"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-slate-900">{title}</p>
                    <span className="text-xs font-semibold tabular-nums text-slate-400">({count})</span>
                  </div>
                  <p className="truncate text-xs text-slate-500">{sub}</p>
                </div>
                {status && <StatusBadge status={status} />}
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-purple-500" />
              </Link>
            ))}

            <div className="flex items-center gap-3.5 py-3.5">
              <ClipboardCheck className="h-[18px] w-[18px] shrink-0 text-slate-700" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">Hostel booking</p>
                <p className="truncate text-xs text-slate-500">
                  {application
                    ? `${application.preferredHostelName || 'Any hostel'} · ${formatDate(application.createdAt)}`
                    : room
                      ? 'Room allocated'
                      : canBook
                        ? 'No application yet'
                        : 'For first-year students only'}
                </p>
              </div>
              {application && <StatusBadge status={application.status} />}
            </div>
          </div>
        </Card>

        <UpcomingMeetingsCard />
      </div>

      {/* Mess + notices */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Card padded={false}>
          <CardHeader
            title="Today's mess menu"
            description={formatDate(todayIso())}
            action={
              <Link to="/student/mess" className="text-xs font-medium text-purple-600 hover:text-purple-700">
                Full month
              </Link>
            }
          />
          {!room ? (
            <EmptyState icon={UtensilsCrossed} title="No hostel yet" />
          ) : !todayMenu ? (
            <EmptyState icon={UtensilsCrossed} title="No menu for today" />
          ) : (
            <dl className="divide-y divide-slate-100">
              {MEALS.map((meal) => (
                <div key={meal.key} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="mt-0.5 inline-flex w-[18px] shrink-0 justify-center text-xs font-semibold text-slate-700">
                    {meal.short}
                  </span>
                  <div className="min-w-0 flex-1">
                    <dt className="text-xs font-semibold text-slate-500">{meal.label}</dt>
                    <dd className="text-sm text-slate-900">{todayMenu[meal.key] || '—'}</dd>
                  </div>
                </div>
              ))}
            </dl>
          )}
        </Card>
        <Card padded={false}>
          <CardHeader
            title="Latest notices"
            action={
              <Link to="/student/notices" className="text-xs font-medium text-purple-600 hover:text-purple-700">
                View all
              </Link>
            }
          />
          {notices?.data?.length ? (
            <ul className="divide-y divide-slate-100">
              {notices.data.map((n) => (
                <li key={n.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                    {n.isPinned && <Pin className="h-3.5 w-3.5 text-purple-600" aria-label="Pinned" />}
                    {n.title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{n.body}</p>
                  <p className="mt-1 text-[11px] text-slate-400">{formatDate(n.createdAt)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Megaphone} title="No notices" description="You're all caught up." />
          )}
        </Card>
      </div>
    </div>
  );
}
