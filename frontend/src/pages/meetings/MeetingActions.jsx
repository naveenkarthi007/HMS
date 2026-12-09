import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ClipboardCheck,
  Clock4,
  Images,
  KeyRound,
  PencilLine,
  StopCircle,
  Upload,
  UsersRound,
  XCircle,
} from 'lucide-react';
import Modal, { ConfirmDialog } from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { getErrorMessage, getFieldErrors } from '../../api/client';
import { useEndMeeting, useExtendMeeting } from '../../hooks/useMeetings';
import {
  AttendActions,
  AttendanceModal,
  AttendModal,
  CodesModal,
  PhotosUploadModal,
  ReviewModal,
} from './ProofDialogs';

const pad = (n) => String(n).padStart(2, '0');
const localParts = (d) => ({
  date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
  time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
});
const timeOf = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/* ---------------------------------------------------------------- end / extend (organiser) */

export function EndMeetingConfirm({ meeting, onClose }) {
  const mutation = useEndMeeting();
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title="End meeting now?"
      message={`“${meeting.title}” will be marked as ended. Attendees can enter the End OTP straight away; the Start OTP will no longer be accepted. This cannot be undone.`}
      confirmLabel="End meeting"
      variant="primary"
      loading={mutation.isPending}
      onConfirm={() =>
        mutation.mutate(meeting.id, {
          onSuccess: () => {
            toast.success('Meeting ended. Attendees can now enter the End OTP.');
            onClose();
          },
        })
      }
    />
  );
}

/** Pick a later end time. */
export function ExtendModal({ meeting, onClose }) {
  const mutation = useExtendMeeting();
  const suggested = localParts(new Date(Math.max(Date.parse(meeting.endsAt), Date.now()) + 30 * 60000));
  const [form, setForm] = useState(suggested);
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const when = new Date(`${form.date}T${form.time}`);
    if (Number.isNaN(when.getTime())) return setError('Pick a date and time');
    if (when.getTime() <= Date.parse(meeting.endsAt)) return setError(`Pick a time after ${timeOf(meeting.endsAt)}`);
    setError('');
    mutation.mutate(
      { id: meeting.id, endsAt: when.toISOString() },
      {
        onSuccess: (data) => {
          toast.success(`Meeting extended until ${timeOf(data.endsAt)}`);
          onClose();
        },
        onError: (err) => setError(getFieldErrors(err).endsAt || getErrorMessage(err)),
      },
    );
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Extend meeting time"
      description={`${meeting.title} · now ends ${timeOf(meeting.endsAt)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" form="extend-form" loading={mutation.isPending}>
            Extend
          </Button>
        </>
      }
    >
      <form id="extend-form" onSubmit={submit} className="space-y-3" noValidate>
        <p className="text-sm text-gray-600">
          Attendees can keep going: the End OTP will be accepted around the new end time, and everyone invited sees the
          new time.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="New end date"
            type="date"
            required
            value={form.date}
            onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
          />
          <Input
            label="New end time"
            type="time"
            required
            value={form.time}
            onChange={(e) => setForm((f) => ({ ...f, time: e.target.value }))}
          />
        </div>
        {error && (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

/* ---------------------------------------------------------------- buttons */

/**
 * Every button the signed-in user has on a meeting, from the flags the server sends.
 * `onDialog({ kind, meeting, purpose? })` opens a dialog; `onEdit` / `onCancel` for the organiser's form / cancel;
 * `detailsPath` adds an Attendance button that opens the meeting's page.
 */
export function MeetingActions({ meeting: m, onDialog, onEdit, onCancel, detailsPath }) {
  const navigate = useNavigate();
  const buttons = [
    m.canEndMeeting && ['endMeeting', StopCircle, 'End meeting', 'primary'],
    m.canExtend && ['extend', Clock4, 'Extend time', 'secondary'],
    m.canReview && ['review', ClipboardCheck, 'Verify', 'primary'],
    m.canUploadPhotos && [
      'upload',
      Upload,
      m.photoCount ? 'Replace photos' : 'Upload photos',
      m.reviewStatus === 'rejected' || m.stage === 'awaiting_photos' ? 'primary' : 'secondary',
    ],
    m.canSeeCodes && !m.isPast && ['codes', KeyRound, 'OTPs', 'secondary'],
    !m.canReview && m.canSeePhotos && ['photos', Images, 'Photos', 'ghost'],
  ].filter(Boolean);
  // Invitees: Start / End buttons until the meeting is over; afterwards (also after an early end) their own
  // state, and End meeting while its window is still open.
  const mine = m.myAttendance || {};
  const attend =
    m.isInvitee && (!m.isPast || m.canAttendEnd || mine.startedAt) ? (
      <AttendActions meeting={m} onAttend={(meeting, purpose) => onDialog({ kind: 'attend', meeting, purpose })} />
    ) : null;
  const showAttendance = detailsPath && m.canSeeAttendance && (m.startedCount > 0 || m.isPast || m.endedAt);
  if (!attend && !buttons.length && !m.canEdit && !m.canCancel && !showAttendance) return null;

  return (
    <div className="flex flex-wrap justify-end gap-1">
      {attend}
      {buttons.map(([kind, Icon, label, variant]) => (
        <Button key={kind} variant={variant} size="sm" icon={Icon} onClick={() => onDialog({ kind, meeting: m })}>
          {label}
        </Button>
      ))}
      {showAttendance && (
        <Button variant="ghost" size="sm" icon={UsersRound} onClick={() => navigate(detailsPath)}>
          Attendance ({m.attendedCount})
        </Button>
      )}
      {m.canEdit && onEdit && (
        <Button variant="ghost" size="sm" icon={PencilLine} onClick={() => onEdit(m)}>
          Edit
        </Button>
      )}
      {m.canCancel && onCancel && (
        <Button variant="ghost" size="sm" icon={XCircle} onClick={() => onCancel(m)}>
          Cancel
        </Button>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- extension pop-up */

const SEEN_KEY = 'hms.meetingExtensionsSeen';

/**
 * Tells an invited person, once per extension, that a meeting they are invited to now ends later.
 * Remembered per browser (localStorage), keyed by meeting and extension time.
 */
export function useExtensionNotices(meetings) {
  useEffect(() => {
    if (!meetings?.length) return;
    let seen;
    try {
      seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
    } catch {
      seen = {};
    }
    let changed = false;
    for (const m of meetings) {
      if (!m.isInvitee || !m.extendedAt || m.isPast || seen[m.id] === m.extendedAt) continue;
      toast(`“${m.title}” was extended. It now ends at ${timeOf(m.endsAt)}.`, { icon: '⏱️', duration: 8000 });
      seen[m.id] = m.extendedAt;
      changed = true;
    }
    if (changed) {
      try {
        localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
      } catch {
        // Private mode / full storage: the pop-up may show again, which is harmless.
      }
    }
  }, [meetings]);
}

/** Opens the dialog for `dialog = { kind, meeting, purpose? }` (null renders nothing). */
export function MeetingDialog({ dialog, onClose }) {
  if (!dialog) return null;
  const { kind, meeting } = dialog;
  if (kind === 'attend') return <AttendModal meeting={meeting} purpose={dialog.purpose} onClose={onClose} />;
  if (kind === 'codes') return <CodesModal meeting={meeting} onClose={onClose} />;
  if (kind === 'attendance') return <AttendanceModal meeting={meeting} onClose={onClose} />;
  if (kind === 'upload') return <PhotosUploadModal meeting={meeting} onClose={onClose} />;
  if (kind === 'review' || kind === 'photos') return <ReviewModal meeting={meeting} onClose={onClose} />;
  if (kind === 'endMeeting') return <EndMeetingConfirm meeting={meeting} onClose={onClose} />;
  if (kind === 'extend') return <ExtendModal meeting={meeting} onClose={onClose} />;
  return null;
}
