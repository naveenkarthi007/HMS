import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, CalendarClock, Clock, MapPin, UserRound, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCancelMeeting, useMeeting } from '../../hooks/useMeetings';
import Card, { CardHeader } from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import EmptyState from '../../components/ui/EmptyState';
import { Spinner } from '../../components/ui/Spinner';
import { ConfirmDialog } from '../../components/ui/Modal';
import { getErrorMessage } from '../../api/client';
import { MeetingStatus, MeetingTimeNotes, meetingsPath } from './MeetingItem';
import MeetingFormModal from './MeetingFormModal';
import AttendanceReport from './AttendanceReport';
import { PhotoGallery } from './ProofDialogs';
import { MeetingActions, MeetingDialog, useExtensionNotices } from './MeetingActions';

const dateTime = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const timeOf = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

const VERIFICATION = {
  not_submitted: ['gray', 'Photos not uploaded yet'],
  pending: ['yellow', 'Pending verification'],
  approved: ['green', 'Verified'],
  rejected: ['red', 'Rejected'],
};

function Row({ icon: Icon, children }) {
  return (
    <p className="flex items-start gap-2 text-sm text-gray-700">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
      <span>{children}</span>
    </p>
  );
}

/** One meeting: details, actions, attendance report, photos and verification. */
export default function MeetingDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: m, isLoading, error } = useMeeting(id);
  const [dialog, setDialog] = useState(null);
  const [editing, setEditing] = useState(undefined);
  const [cancelling, setCancelling] = useState(null);
  const cancelMutation = useCancelMeeting();
  useExtensionNotices(m ? [m] : null);
  const back = meetingsPath(user?.role);
  const isStudent = user?.role === 'student';

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }
  if (error || !m) {
    return (
      <Card>
        <EmptyState icon={CalendarClock} title="Meeting not found" description={getErrorMessage(error, '')} />
      </Card>
    );
  }

  const me = m.myAttendance;
  const verification = m.requiresProof && VERIFICATION[m.reviewStatus];

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="border-b border-slate-200/80 pb-4">
        <Link to={back} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Meetings
        </Link>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{m.title}</h1>
              <MeetingStatus meeting={m} />
            </div>
            <MeetingTimeNotes meeting={m} />
          </div>
          <MeetingActions meeting={m} onDialog={setDialog} onEdit={setEditing} onCancel={setCancelling} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" padded={false}>
          <CardHeader title="Details" />
          <div className="space-y-2">
            <Row icon={Clock}>
              {dateTime(m.startsAt)} – {timeOf(m.endsAt)}
              {m.originalEndsAt && !m.endedAt ? ` (first planned to end at ${timeOf(m.originalEndsAt)})` : ''}
            </Row>
            {m.location && <Row icon={MapPin}>{m.location}</Row>}
            {m.organiserName && (
              <Row icon={UserRound}>
                {m.organiserName} · {m.organiserRoleLabel}
              </Row>
            )}
            {m.audienceSummary && <Row icon={Users}>{m.audienceSummary}</Row>}
          </div>
          {m.agenda && (
            <div className="mt-4 border-t border-gray-100 pt-4">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Agenda</p>
              <p className="mt-1 whitespace-pre-line text-sm text-gray-700">{m.agenda}</p>
            </div>
          )}
        </Card>

        <Card padded={false}>
          <CardHeader title={isStudent || m.isInvitee ? 'Your attendance' : 'Verification'} />
          {me ? (
            <div className="space-y-2 text-sm">
              <p>
                Start OTP:{' '}
                {me.startedAt ? (
                  <span className="font-medium text-emerald-700">entered at {timeOf(me.startedAt)}</span>
                ) : (
                  <span className="text-gray-500">not entered</span>
                )}
              </p>
              <p>
                End OTP:{' '}
                {me.endedAt ? (
                  <span className="font-medium text-emerald-700">entered at {timeOf(me.endedAt)}</span>
                ) : (
                  <span className="text-gray-500">not entered</span>
                )}
              </p>
              <p className="pt-1">
                {me.endedAt ? (
                  <Badge tone="green">Attended</Badge>
                ) : me.startedAt ? (
                  <Badge tone="yellow">Started</Badge>
                ) : (
                  <Badge>Not started</Badge>
                )}
              </p>
              {m.stage === 'verified' && <p className="text-emerald-700">This meeting has been verified.</p>}
            </div>
          ) : verification ? (
            <div className="space-y-2 text-sm">
              <Badge tone={verification[0]}>{verification[1]}</Badge>
              {m.reviewedByName && m.reviewedAt && (
                <p className="text-gray-600">
                  {m.reviewStatus === 'approved' ? 'Verified' : 'Reviewed'} by {m.reviewedByName} on{' '}
                  {dateTime(m.reviewedAt)}
                </p>
              )}
              {m.reviewStatus === 'rejected' && m.rejectionReason && (
                <p className="rounded-lg bg-red-50 p-2 text-red-800">{m.rejectionReason}</p>
              )}
              <p className="text-xs text-gray-500">
                {m.organiserRole === 'warden'
                  ? 'Verified by the hostel manager of the warden’s side, the org admin or the super admin.'
                  : 'Verified by the org admin or the super admin.'}
              </p>
            </div>
          ) : (
            <p className="text-sm text-gray-600">
              {m.requiresProof === false ? 'Org admin meetings are verified automatically.' : '—'}
            </p>
          )}
        </Card>
      </div>

      {m.canSeeAttendance && (
        <Card className="border-t border-slate-100 pt-6" padded={false}>
          <CardHeader
            title="Attendance report"
            description="Worked out from the Start and End OTPs each invited person entered."
          />
          <AttendanceReport meetingId={m.id} />
        </Card>
      )}

      {m.canSeePhotos && (
        <Card className="border-t border-slate-100 pt-6" padded={false}>
          <CardHeader title={`Meeting photos (${m.photoCount})`} />
          <PhotoGallery meetingId={m.id} />
        </Card>
      )}

      <MeetingDialog dialog={dialog} onClose={() => setDialog(null)} />
      <MeetingFormModal open={editing !== undefined} meeting={editing} onClose={() => setEditing(undefined)} />
      <ConfirmDialog
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        onConfirm={() =>
          cancelMutation.mutate(cancelling.id, {
            onSuccess: () => {
              toast.success('Meeting cancelled');
              setCancelling(null);
            },
          })
        }
        loading={cancelMutation.isPending}
        title="Cancel this meeting?"
        message={cancelling ? `“${cancelling.title}” will show as cancelled to the staff invited.` : ''}
        confirmLabel="Cancel meeting"
      />
    </div>
  );
}
