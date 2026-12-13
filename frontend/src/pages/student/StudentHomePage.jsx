import { Link } from 'react-router-dom';
import {
  BedDouble,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  Footprints,
  Megaphone,
  MessageSquareWarning,
  Phone,
  Pin,
  User,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { useMyProfile } from '../../hooks/useStudents';
import { useNotices } from '../../hooks/useNotices';
import { useComplaints } from '../../hooks/useComplaints';
import { useLeaves } from '../../hooks/useLeaves';
import { useOutings } from '../../hooks/useOutings';
import { useAttendance } from '../../hooks/useAttendance';
import { useApplications, useBookingStatus } from '../../hooks/useApplications';
import { useMessMonth } from '../../hooks/useMess';
import Card, { CardHeader } from '../../components/ui/Card';
import UpcomingMeetingsCard from '../meetings/UpcomingMeetingsCard';
import EmptyState from '../../components/ui/EmptyState';
import { GenderBadge, StatusBadge } from '../../components/ui/Badge';
import { Spinner } from '../../components/ui/Spinner';
import { GlowAreaChart, PALETTE, ProgressRing } from '../../components/charts/GlowCharts';
import { formatDate, formatDateTime, labelize, todayIso } from '../../lib/format';
import { MEALS } from '../../lib/constants';

const countBy = (rows = [], key = 'status') =>
  rows.reduce((acc, row) => ({ ...acc, [row[key]]: (acc[row[key]] || 0) + 1 }), {});

function Detail({ label, value }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-400">{label}</dt>
      <dd className="mt-0.5 text-sm text-gray-900">{value || '—'}</dd>
    </div>
  );
}

/** A small card summarising one kind of request, with counts per status and a link. */
function RequestSummary({ title, icon: Icon, to, counts, statuses, latest, color }) {
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  return (
    <Card className="flex flex-col">
      <div className="mb-4 flex items-center gap-3">
        <span
          className="flex h-10 w-10 items-center justify-center rounded-xl"
          style={{ background: `${color.main}14`, color: color.main }}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="flex-1">
          <p className="text-sm font-semibold text-gray-900">{title}</p>
          <p className="text-xs text-gray-500">{total} in total</p>
        </div>
        <Link to={to} className="text-xs font-medium text-primary-600 hover:text-primary-700">
          View all
        </Link>
      </div>
      <div className="flex flex-wrap gap-2">
        {statuses.map((s) => (
          <span
            key={s}
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-100 bg-purple-50/60 px-2.5 py-1 text-xs text-slate-700"
          >
            {labelize(s)} <span className="font-semibold tabular-nums text-purple-900">{counts[s] || 0}</span>
          </span>
        ))}
      </div>
      {latest && <p className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-500">{latest}</p>}
    </Card>
  );
}

export default function StudentHomePage() {
  const { data: profile, isLoading } = useMyProfile();
  const { data: notices } = useNotices({ limit: 3 });
  const { data: complaints } = useComplaints({ limit: 100 });
  const { data: leaves } = useLeaves({ limit: 100 });
  const { data: outings } = useOutings({ limit: 100 });
  const { data: attendance } = useAttendance({ limit: 100 });
  const { data: applications } = useApplications({ limit: 1 });
  const { data: bookingStatus } = useBookingStatus();
  const bookingOpen = bookingStatus?.open !== false;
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
  const color = profile.gender === 'female' ? PALETTE.girls : PALETTE.boys;
  const summary = attendance?.meta?.summary;
  const marked = summary ? summary.present + summary.absent + summary.onLeave : 0;

  // Attendance over the most recent marked days (oldest → newest), as a running present %.
  const recent = [...(attendance?.data ?? [])].slice(0, 14).reverse();
  let presentSoFar = 0;
  const attendanceTrend = recent.map((a, i) => {
    if (a.status === 'present') presentSoFar += 1;
    return { day: formatDate(a.date).slice(0, 6), present: Math.round((presentSoFar / (i + 1)) * 100) };
  });

  const complaintCounts = countBy(complaints?.data);
  const leaveCounts = countBy(leaves?.data);
  const outingCounts = countBy(outings?.data);
  const latestComplaint = complaints?.data?.[0];
  const latestLeave = leaves?.data?.[0];
  const latestOuting = outings?.data?.[0];
  const application = applications?.data?.[0];
  const todayMenu = mess?.menus?.find((m) => m.date === todayIso());

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap justify-end gap-2">
        {[
          { to: '/student/mess', label: 'Mess menu', icon: UtensilsCrossed },
          { to: '/student/outings', label: 'Outings', icon: Footprints },
          { to: '/student/leaves', label: 'Leaves', icon: CalendarDays },
          { to: '/student/complaints', label: 'Complaints', icon: MessageSquareWarning },
        ].map(({ to, label, icon: QIcon }) => (
          <Link
            key={to}
            to={to}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-purple-200 hover:bg-purple-50/60 hover:text-purple-700"
          >
            <QIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </Link>
        ))}
      </div>

      {/* Profile + room */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="relative overflow-hidden">
          <div className="mb-5 flex items-center gap-3.5">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-soft-md"
              style={{ background: `linear-gradient(135deg, ${color.main}, ${color.deep})` }}
            >
              <User className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold tracking-tight text-slate-900">{profile.name}</p>
              <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                <span className="font-mono">{profile.registerNo}</span> <GenderBadge gender={profile.gender} />
              </p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-100 pt-4">
            <Detail label="Department" value={profile.department} />
            <Detail label="Year" value={`Year ${profile.year}`} />
            <Detail label="Date of birth" value={formatDate(profile.dateOfBirth)} />
            <Detail label="Phone" value={profile.phone} />
            <div className="col-span-2">
              <Detail label="Email" value={profile.email} />
            </div>
            <Detail label="Guardian" value={profile.guardianName} />
            <Detail label="Guardian phone" value={profile.guardianPhone} />
            <div className="col-span-2">
              <Detail label="Address" value={profile.address} />
            </div>
          </dl>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="My room" description={room ? `Since ${formatDate(profile.allocatedOn)}` : undefined} />
          {!room ? (
            <EmptyState
              icon={BedDouble}
              title="No room allocated yet"
              description={
                application
                  ? `Your hostel application is ${application.status}.`
                  : bookingOpen
                    ? 'First-year students can apply for a hostel on the Hostel booking page.'
                    : 'Hostel application is currently closed.'
              }
              action={
                !application && bookingOpen ? (
                  <Link to="/student/booking" className="text-sm font-medium text-primary-600 hover:text-primary-700">
                    Go to Hostel booking
                  </Link>
                ) : null
              }
            />
          ) : (
            <div className="grid gap-6 sm:grid-cols-[auto,1fr]">
              <ProgressRing
                value={room.occupied}
                total={room.capacity}
                color={color}
                label={`Room ${room.roomNumber}`}
                sublabel={`${room.occupied}/${room.capacity} beds used`}
              />
              <div className="space-y-5">
                <div>
                  <p className="text-lg font-semibold text-gray-900">{room.hostelName}</p>
                  <p className="text-sm text-gray-500">
                    Room {room.roomNumber} · Floor {room.floor} · {labelize(room.roomType)} room
                  </p>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-gray-900">
                      <Users className="h-4 w-4" /> Roommates
                    </p>
                    {room.roommates.length === 0 ? (
                      <p className="text-sm text-gray-500">You have the room to yourself.</p>
                    ) : (
                      <ul className="space-y-2">
                        {room.roommates.map((m) => (
                          <li key={m.id} className="text-sm">
                            <p className="font-medium text-gray-800">{m.name}</p>
                            <p className="text-xs text-gray-500">
                              {m.department} · Year {m.year}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-gray-900">
                      <Phone className="h-4 w-4" /> Wardens
                    </p>
                    {room.wardens.length === 0 ? (
                      <p className="text-sm text-gray-500">No warden assigned.</p>
                    ) : (
                      <ul className="space-y-2">
                        {room.wardens.map((w) => (
                          <li key={w.id} className="text-sm">
                            <p className="font-medium text-gray-800">{w.name}</p>
                            <p className="text-xs text-gray-500">{w.phone || w.email}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Attendance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="Attendance"
            description={`${marked} day${marked === 1 ? '' : 's'} marked`}
            action={
              <Link to="/student/attendance" className="text-xs font-medium text-primary-600 hover:text-primary-700">
                View all
              </Link>
            }
          />
          <div className="flex flex-col items-center">
            <ProgressRing
              value={summary?.present ?? 0}
              total={marked}
              color={PALETTE.emerald}
              size={132}
              label="Present"
            />
            <div className="mt-4 flex gap-2 text-xs">
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
                Present {summary?.present ?? 0}
              </span>
              <span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-700">Absent {summary?.absent ?? 0}</span>
              <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-indigo-700">
                On leave {summary?.onLeave ?? 0}
              </span>
            </div>
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Attendance trend" description="Running present % over your recent marked days" />
          {attendanceTrend.length === 0 ? (
            <EmptyState
              icon={CalendarCheck}
              title="No attendance yet"
              description="Your warden hasn't marked attendance yet."
            />
          ) : (
            <GlowAreaChart
              data={attendanceTrend}
              xKey="day"
              height={220}
              series={[{ key: 'present', label: 'Present %', color: PALETTE.emerald.main }]}
            />
          )}
        </Card>
      </div>

      {/* Requests */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
        <RequestSummary
          title="Complaints"
          icon={MessageSquareWarning}
          to="/student/complaints"
          color={PALETTE.rose}
          counts={complaintCounts}
          statuses={['open', 'in_progress', 'resolved', 'closed']}
          latest={latestComplaint && `Latest: ${latestComplaint.title} (${labelize(latestComplaint.status)})`}
        />
        <RequestSummary
          title="Leave requests"
          icon={CalendarDays}
          to="/student/leaves"
          color={PALETTE.amber}
          counts={leaveCounts}
          statuses={['pending', 'approved', 'rejected']}
          latest={
            latestLeave &&
            `Latest: ${formatDate(latestLeave.fromDate)} – ${formatDate(latestLeave.toDate)} (${labelize(latestLeave.status)})`
          }
        />
        <RequestSummary
          title="Outings"
          icon={Footprints}
          to="/student/outings"
          color={PALETTE.indigo}
          counts={outingCounts}
          statuses={['pending', 'approved', 'out', 'returned']}
          latest={
            latestOuting &&
            `Latest: ${latestOuting.destination}, ${formatDateTime(latestOuting.outAt)} (${labelize(latestOuting.status)})`
          }
        />
        <Card className="flex flex-col">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="flex-1">
              <p className="text-sm font-semibold text-gray-900">Hostel booking</p>
              <p className="text-xs text-gray-500">First-year hostel application</p>
            </div>
          </div>
          {application ? (
            <div className="space-y-1 text-sm">
              <StatusBadge status={application.status} />
              <p className="text-gray-600">
                {application.preferredHostelName || 'Any hostel'} · applied {formatDate(application.createdAt)}
              </p>
              {application.allocatedRoomNumber && (
                <p className="text-emerald-700">
                  Allocated {application.allocatedHostelName}, room {application.allocatedRoomNumber}
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-gray-500">{room ? 'You already have a room.' : 'No application yet.'}</p>
          )}
        </Card>
      </div>

      {/* Mess + notices */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Today's mess menu"
            description={formatDate(todayIso())}
            action={
              <Link to="/student/mess" className="text-xs font-medium text-primary-600 hover:text-primary-700">
                Full month
              </Link>
            }
          />
          {!room ? (
            <EmptyState icon={UtensilsCrossed} title="No hostel yet" />
          ) : !todayMenu ? (
            <EmptyState icon={UtensilsCrossed} title="No menu for today" />
          ) : (
            <dl className="grid grid-cols-2 gap-3">
              {MEALS.map((meal) => (
                <div key={meal.key} className="rounded-xl bg-gray-50 p-3">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{meal.label}</dt>
                  <dd className="mt-1 text-sm text-gray-900">{todayMenu[meal.key] || '—'}</dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
        <Card>
          <CardHeader
            title="Latest notices"
            action={
              <Link to="/student/notices" className="text-xs font-medium text-primary-600 hover:text-primary-700">
                View all
              </Link>
            }
          />
          {notices?.data?.length ? (
            <ul className="space-y-4">
              {notices.data.map((n) => (
                <li key={n.id}>
                  <p className="flex items-center gap-1.5 text-sm font-medium text-gray-900">
                    {n.isPinned && <Pin className="h-3.5 w-3.5 text-primary-600" aria-label="Pinned" />}
                    {n.title}
                  </p>
                  <p className="line-clamp-2 text-sm text-gray-500">{n.body}</p>
                  <p className="mt-1 text-xs text-gray-400">{formatDate(n.createdAt)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Megaphone} title="No notices" description="You're all caught up." />
          )}
        </Card>
      </div>

      <UpcomingMeetingsCard />
    </div>
  );
}
