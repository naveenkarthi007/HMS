import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useMeetings } from '../../hooks/useMeetings';
import Card, { CardHeader } from '../../components/ui/Card';
import EmptyState from '../../components/ui/EmptyState';
import MeetingItem, { meetingsPath } from './MeetingItem';
import { AttendActions } from './ProofDialogs';
import { MeetingDialog, useExtensionNotices } from './MeetingActions';

/** The next few meetings for the signed-in user, for dashboards and the student home page. */
export default function UpcomingMeetingsCard({ className = '' }) {
  const { user } = useAuth();
  const { data, isLoading } = useMeetings({ when: 'upcoming', limit: 3 }, { refetchInterval: 30000 });
  const [dialog, setDialog] = useState(null);
  useExtensionNotices(data?.data);
  const meetings = (data?.data ?? []).filter((m) => !m.isCancelled);
  const path = meetingsPath(user?.role);

  return (
    <Card className={className}>
      <CardHeader
        title="Upcoming meetings"
        action={
          <Link to={path} className="text-sm font-medium text-primary-600 hover:text-primary-700">
            View all
          </Link>
        }
      />
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="skeleton h-12 w-full" />
          ))}
        </div>
      ) : meetings.length === 0 ? (
        <EmptyState icon={CalendarClock} title="No upcoming meetings" />
      ) : (
        <ul className="space-y-4">
          {meetings.map((m) => (
            <li key={m.id}>
              <MeetingItem
                meeting={m}
                compact
                actions={
                  m.isInvitee ? (
                    <AttendActions
                      meeting={m}
                      onAttend={(meeting, purpose) => setDialog({ kind: 'attend', meeting, purpose })}
                    />
                  ) : null
                }
              />
            </li>
          ))}
        </ul>
      )}
      <MeetingDialog dialog={dialog} onClose={() => setDialog(null)} />
    </Card>
  );
}
