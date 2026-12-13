import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { IdCard, ImagePlus, Pencil } from 'lucide-react';
import { getErrorMessage, getFieldErrors } from '../../api/client';
import { useMySmartCard, useSubmitCard } from '../../hooks/useVisitors';
import Card, { CardHeader, PageHeader } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Modal, { ConfirmDialog } from '../../components/ui/Modal';
import Notice from '../../components/ui/Notice';
import Input, { Textarea } from '../../components/ui/Input';
import { Spinner } from '../../components/ui/Spinner';
import { CardPeople, SLOT_LABELS } from '../../components/smartcard/SmartCard';
import { formatDateTime } from '../../lib/format';

const SLOTS = ['student', 'father', 'mother', 'guardian'];
const MAX_BYTES = 5 * 1024 * 1024;
const PHONE = /^[+0-9 ()-]{7,20}$/;

function PhotoField({ slot, file, onChange, error, required }) {
  const [url, setUrl] = useState(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (!file) {
      setUrl(null);
      return undefined;
    }
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);

  const pick = (e) => {
    const next = e.target.files[0];
    e.target.value = '';
    if (!next) return;
    if (!['image/jpeg', 'image/png'].includes(next.type)) return setProblem('Use a JPG or PNG photo');
    if (next.size > MAX_BYTES) return setProblem('The photo must be 5 MB or smaller');
    setProblem('');
    onChange(next);
  };

  return (
    <div className="w-20 shrink-0">
      <label className="flex h-24 w-20 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-gray-300 text-center text-xs text-gray-500 hover:border-primary-400">
        {url ? (
          <img src={url} alt={`${SLOT_LABELS[slot]} preview`} className="h-full w-full object-cover" />
        ) : (
          <>
            <ImagePlus className="mb-1 h-5 w-5" />
            {required ? 'Add photo' : 'New photo'}
          </>
        )}
        <input
          type="file"
          accept="image/jpeg,image/png"
          className="sr-only"
          aria-label={`${SLOT_LABELS[slot]} photo`}
          onChange={pick}
        />
      </label>
      {(problem || error) && <p className="mt-1 text-xs text-red-600">{problem || error}</p>}
    </div>
  );
}

/** What the form starts with: the card as it is, or (first time) the student's own name and number. */
const startValues = (card) =>
  Object.fromEntries(
    SLOTS.map((slot) => {
      const existing = card?.people.find((p) => p.slot === slot);
      const own = slot === 'student';
      return [
        slot,
        {
          name: existing?.name ?? (own ? (card?.student.name ?? '') : ''),
          phone: existing?.phone ?? (own ? (card?.student.phone ?? '') : ''),
          photo: null,
        },
      ];
    }),
  );

/** The first card (confirmed once, no approval), or a change to it (only the people that changed are sent). */
function CardFormModal({ onClose, card }) {
  const submitMutation = useSubmitCard();
  const replacing = Boolean(card.issued);
  const [people, setPeople] = useState(() => startValues(card));
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  // The form to send once the student confirms her first card.
  const [confirming, setConfirming] = useState(null);
  const onCard = (slot) => card.people.find((p) => p.slot === slot);

  const set = (slot, key, value) => setPeople((all) => ({ ...all, [slot]: { ...all[slot], [key]: value } }));

  const submit = async (e) => {
    e.preventDefault();
    const problems = {};
    const sending = SLOTS.filter((slot) => {
      const p = people[slot];
      const existing = onCard(slot);
      if (existing) return p.photo || p.name !== existing.name || p.phone !== existing.phone;
      return p.photo || (slot !== 'student' && (p.name.trim() || p.phone.trim()));
    });
    for (const slot of sending) {
      const p = people[slot];
      if (p.name.trim().length < 2) problems[`${slot}Name`] = 'Enter the name';
      if (!PHONE.test(p.phone.trim())) problems[`${slot}Phone`] = 'Enter a valid number';
      if (!p.photo && !onCard(slot)) problems[slot] = 'Add a photo';
    }
    if (!replacing) {
      const has = (slot) => sending.includes(slot);
      if (!has('student')) problems.student = 'Add your photo';
      if (!has('guardian') && (!has('father') || !has('mother'))) problems.form = 'Add both parents, or a guardian.';
    } else {
      if (!sending.length) problems.form = 'Nothing has been changed yet.';
      if (!reason.trim()) problems.reason = 'Say why you are changing the card';
    }
    setErrors(problems);
    if (Object.keys(problems).length) return;

    const form = new FormData();
    for (const slot of sending) {
      form.append(`${slot}Name`, people[slot].name.trim());
      form.append(`${slot}Phone`, people[slot].phone.trim());
      if (people[slot].photo) form.append(`${slot}Photo`, people[slot].photo);
    }
    if (!replacing) return setConfirming(form);
    form.append('reason', reason.trim());
    await send(form);
  };

  const send = async (form) => {
    try {
      await submitMutation.mutateAsync(form);
      toast.success(replacing ? 'Sent to your warden for approval' : 'Your smart card is ready');
      onClose();
    } catch (err) {
      setConfirming(null);
      setErrors({ ...getFieldErrors(err), form: getErrorMessage(err) });
    }
  };

  // The form stays mounted behind the confirmation, so nothing typed is lost on Cancel.
  return (
    <>
      <ConfirmDialog
        open={Boolean(confirming)}
        onClose={() => setConfirming(null)}
        onConfirm={() => send(confirming)}
        title="Create my smart card?"
        message="Check the photos, names and numbers. After this, any change needs your warden and the girls’ hostel manager to approve it."
        confirmLabel="Yes, create it"
        variant="primary"
        loading={submitMutation.isPending}
      />
      <Modal
        open={!confirming}
        onClose={onClose}
        size="lg"
        title={replacing ? 'Change my smart card' : 'Apply for a smart card'}
        description={
          replacing
            ? 'Your warden approves first, then the girls’ hostel manager.'
            : 'No approval is needed the first time.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form="card-form" loading={submitMutation.isPending}>
              {replacing ? 'Send for approval' : 'Create card'}
            </Button>
          </>
        }
      >
        <form id="card-form" onSubmit={submit} className="space-y-4" noValidate>
          <p className="text-sm text-gray-500">
            {replacing
              ? 'Change only what is different. The card keeps showing the old details until both have approved.'
              : 'Your photo, and both parents or a guardian. JPG or PNG, up to 5 MB each.'}
          </p>
          {SLOTS.map((slot) => (
            <fieldset key={slot} className="rounded-lg border border-gray-200 p-3">
              <legend className="px-1 text-sm font-semibold text-gray-900">
                {slot === 'student' ? 'Me' : SLOT_LABELS[slot]}
              </legend>
              <div className="flex gap-3">
                <PhotoField
                  slot={slot}
                  file={people[slot].photo}
                  required={!onCard(slot)}
                  error={errors[slot]}
                  onChange={(file) => set(slot, 'photo', file)}
                />
                <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Name"
                    value={people[slot].name}
                    error={errors[`${slot}Name`]}
                    onChange={(e) => set(slot, 'name', e.target.value)}
                  />
                  <Input
                    label="Contact number"
                    value={people[slot].phone}
                    error={errors[`${slot}Phone`]}
                    onChange={(e) => set(slot, 'phone', e.target.value)}
                  />
                </div>
              </div>
            </fieldset>
          ))}
          {replacing && (
            <Textarea
              label="Reason for the change"
              required
              rows={2}
              maxLength={500}
              value={reason}
              error={errors.reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
          {errors.form && (
            <p className="text-sm text-red-600" role="alert">
              {errors.form}
            </p>
          )}
        </form>
      </Modal>
    </>
  );
}

export default function SmartCardPage() {
  const { data: card, isLoading } = useMySmartCard();
  const [open, setOpen] = useState(false);

  if (isLoading) return <Spinner />;
  if (!card) return null;

  const waiting = card.open;
  const room = [card.student.hostelName, card.student.roomNumber && `Room ${card.student.roomNumber}`]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="space-y-4">
      <PageHeader
        title="My smart card"
        description="Needed before your family can visit. Security matches their faces with these photos."
        actions={
          <>
            {!waiting && (
              <Button
                icon={card.issued ? Pencil : IdCard}
                disabled={!card.student.hostelName}
                onClick={() => setOpen(true)}
              >
                {card.issued ? 'Change card' : 'Create card'}
              </Button>
            )}
          </>
        }
      />

      {card.issued && !waiting && !card.student.hostelName && (
        <Notice>You need a hostel room before you can change your card.</Notice>
      )}
      {waiting && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" role="status">
          {waiting.type === 'issue' ? 'Your card application' : 'Your change'} is waiting for{' '}
          {waiting.status === 'pending_warden' ? 'your warden' : 'the girls’ hostel manager'} (sent{' '}
          {formatDateTime(waiting.createdAt)}).
        </div>
      )}
      {card.rejected && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="status">
          Your last request was rejected: {card.rejected.managerNote || card.rejected.wardenNote || 'No reason given'}
        </div>
      )}

      {card.issued ? (
        <Card>
          <CardHeader
            title={card.student.name}
            description={[card.student.registerNo, room].filter(Boolean).join(' · ')}
          />
          <CardPeople people={card.people} />
        </Card>
      ) : (
        !waiting && (
          <Card>
            <p className="text-sm text-gray-500">
              {card.student.hostelName ? 'You do not have a smart card yet.' : 'You need a hostel room to apply.'}
            </p>
          </Card>
        )
      )}
      {waiting && (
        <Card>
          <CardHeader title="Waiting for approval" />
          <CardPeople people={waiting.people} />
        </Card>
      )}

      {open && <CardFormModal card={card} onClose={() => setOpen(false)} />}
    </div>
  );
}
