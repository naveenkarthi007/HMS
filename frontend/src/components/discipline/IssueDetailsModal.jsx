import { useState } from 'react';
import toast from 'react-hot-toast';
import { useDisciplinaryIssue, useDisciplineStep } from '../../hooks/useDiscipline';
import { useAccess } from '../../hooks/useAccess';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import { Textarea } from '../ui/Input';
import Badge, { StatusBadge } from '../ui/Badge';
import { ComplaintAttachmentGallery } from '../complaints/ComplaintAttachments';
import { DISCIPLINE_ACTIONS, DISCIPLINE_CATEGORIES } from '../../lib/constants';
import { formatDate, formatDateTime, labelize, ROLE_LABELS } from '../../lib/format';

const labelOf = (options, value) => options.find((o) => o.value === value)?.label ?? labelize(value);

/** The three things staff can do with an issue. `path` is the API step. */
const STEPS = {
  action: {
    path: 'actions',
    button: 'Record action',
    noteLabel: 'What was done',
    done: 'Action recorded',
    missing: 'Describe what was done (at least 5 characters)',
  },
  close: {
    path: 'close',
    button: 'Close issue',
    noteLabel: 'Final note',
    done: 'Issue closed',
    missing: 'Add a final note (at least 5 characters)',
  },
  reopen: {
    path: 'reopen',
    button: 'Reopen issue',
    noteLabel: 'Why it is reopened',
    done: 'Issue reopened',
    missing: 'Say why it is reopened (at least 5 characters)',
  },
};

const EVENT_TITLES = { reported: 'Reported', closed: 'Closed', reopened: 'Reopened' };
const eventTitle = (e) =>
  e.event === 'action' ? `Action taken: ${labelOf(DISCIPLINE_ACTIONS, e.actionType)}` : EVENT_TITLES[e.event];

function History({ events }) {
  return (
    <section>
      <h3 className="mb-3 text-xs font-medium text-gray-500">History</h3>
      <ol className="space-y-4 border-l border-slate-200 pl-4">
        {events.map((e) => (
          <li key={e.id} className="relative text-sm">
            <span
              className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-primary-500 ring-4 ring-white"
              aria-hidden="true"
            />
            <p className="font-medium text-slate-900">{eventTitle(e)}</p>
            {e.note && <p className="mt-0.5 whitespace-pre-line break-words text-slate-700">{e.note}</p>}
            <p className="mt-0.5 text-xs text-slate-500">
              {e.actorName} ({ROLE_LABELS[e.actorRole] ?? labelize(e.actorRole)}) · {formatDateTime(e.createdAt)}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StepForm({ issueId, step, onDone }) {
  const config = STEPS[step];
  const mutation = useDisciplineStep();
  const [actionType, setActionType] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});

  const submit = (event) => {
    event.preventDefault();
    const next = {};
    if (step === 'action' && !actionType) next.actionType = 'Choose the action';
    if (note.trim().length < 5) next.note = config.missing;
    setErrors(next);
    if (Object.keys(next).length) return;
    mutation.mutate(
      { id: issueId, step: config.path, note: note.trim(), ...(step === 'action' ? { actionType } : {}) },
      {
        onSuccess: () => {
          toast.success(config.done);
          onDone();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-slate-200 p-4" noValidate>
      {step === 'action' && (
        <Select
          label="Action"
          required
          autoFocus
          placeholder="Select action"
          options={DISCIPLINE_ACTIONS}
          value={actionType}
          onChange={(e) => {
            setActionType(e.target.value);
            setErrors((old) => ({ ...old, actionType: undefined }));
          }}
          error={errors.actionType}
        />
      )}
      <Textarea
        label={config.noteLabel}
        required
        autoFocus={step !== 'action'}
        rows={3}
        maxLength={2000}
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setErrors((old) => ({ ...old, note: undefined }));
        }}
        error={errors.note}
      />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {config.button}
        </Button>
      </div>
    </form>
  );
}

function IssueDetails({ issueId, onClose }) {
  const { adminView, isWarden } = useAccess();
  const { data: issue, isError } = useDisciplinaryIssue(issueId);
  const [step, setStep] = useState(null);

  const closed = issue?.status === 'closed';
  const canManage = Boolean(issue?.canManage);
  const canAct = canManage && !closed && (adminView || isWarden);

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={issue ? labelOf(DISCIPLINE_CATEGORIES, issue.category) : 'Disciplinary issue'}
      description={issue ? `${issue.studentName} (${issue.registerNo})` : ''}
      footer={
        step ? null : (
          <>
            {adminView && canManage && (
              <Button variant="secondary" onClick={() => setStep(closed ? 'reopen' : 'close')}>
                {closed ? STEPS.reopen.button : STEPS.close.button}
              </Button>
            )}
            {canAct ? (
              <Button onClick={() => setStep('action')}>{STEPS.action.button}</Button>
            ) : (
              <Button variant="secondary" onClick={onClose}>
                Done
              </Button>
            )}
          </>
        )
      }
    >
      {!issue && (
        <p className="py-6 text-center text-sm text-slate-500">
          {isError ? 'This issue could not be opened. You may no longer look after this student.' : 'Loading…'}
        </p>
      )}
      {issue && (
        <div className="space-y-5">
          {step && <StepForm key={step} issueId={issue.id} step={step} onDone={() => setStep(null)} />}
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={issue.status} />
            <Badge>Happened on {formatDate(issue.incidentDate)}</Badge>
          </div>
          <div className="rounded-xl bg-gray-50 p-4 text-sm">
            <p className="whitespace-pre-line break-words text-gray-700">{issue.description}</p>
            <p className="mt-3 text-xs text-gray-500">
              {issue.hostelName || 'No hostel room when this was added'}
              {issue.roomNumber ? ` · Room ${issue.roomNumber}` : ''}
            </p>
          </div>
          <ComplaintAttachmentGallery attachments={issue.attachments} />
          <History events={issue.history} />
        </div>
      )}
    </Modal>
  );
}

export default function IssueDetailsModal({ issueId, onClose }) {
  return issueId ? <IssueDetails key={issueId} issueId={issueId} onClose={onClose} /> : null;
}
