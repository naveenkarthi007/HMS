import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, LogIn, X } from 'lucide-react';
import { getFieldErrors } from '../../api/client';
import { useCheckInVisit, useReviewVisit, useStudentCard } from '../../hooks/useVisitors';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Input, { Checkbox, Textarea } from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import { Spinner } from '../../components/ui/Spinner';
import { CardPhoto, SLOT_LABELS } from '../../components/smartcard/SmartCard';
import { ID_TYPES, VisitorCell, VisitTimes } from './shared';

/** The warden approves or rejects a visit. */
export function ReviewVisitModal({ review, onClose }) {
  const reviewMutation = useReviewVisit();
  const [note, setNote] = useState('');
  const approving = review?.decision === 'approved';
  useEffect(() => setNote(''), [review]);

  const submit = () =>
    reviewMutation.mutate(
      { id: review.visit.id, decision: review.decision, note: note.trim() || null },
      {
        onSuccess: () => {
          toast.success(approving ? 'Visit approved' : 'Visit rejected');
          onClose();
        },
      },
    );

  return (
    <Modal
      open={Boolean(review)}
      onClose={onClose}
      title={approving ? 'Approve visit' : 'Reject visit'}
      description={review ? `Visiting ${review.visit.studentName}` : ''}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={approving ? 'success' : 'danger'}
            icon={approving ? Check : X}
            loading={reviewMutation.isPending}
            onClick={submit}
          >
            {approving ? 'Approve' : 'Reject'}
          </Button>
        </>
      }
    >
      {review && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between gap-3 rounded-xl bg-gray-50 p-4">
            <VisitorCell visit={review.visit} />
            <VisitTimes visit={review.visit} />
          </div>
          <Textarea
            label="Note (optional)"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      )}
    </Modal>
  );
}

/** Security verifies the visitor: the smart card photo for girls, an ID for boys. */
export function CheckInModal({ visit, onClose }) {
  const checkInMutation = useCheckInVisit();
  const girl = visit?.gender === 'female';
  const { data: card, isLoading } = useStudentCard(girl ? visit.studentId : null);
  const person = card?.people.find((p) => p.slot === visit?.relation);
  const [matches, setMatches] = useState(false);
  const [idType, setIdType] = useState('');
  const [idLast4, setIdLast4] = useState('');
  const [errors, setErrors] = useState({});

  useEffect(() => {
    setMatches(false);
    setIdType('');
    setIdLast4('');
    setErrors({});
  }, [visit]);

  const submit = async () => {
    const problems = {};
    if (girl && !matches) problems.faceVerified = 'Compare the visitor with the photo first';
    if (!girl && !idType) problems.idType = 'Choose the ID shown';
    if (!girl && !/^[A-Za-z0-9]{4}$/.test(idLast4)) problems.idLast4 = 'Enter the last 4 characters only';
    setErrors(problems);
    if (Object.keys(problems).length) return;
    try {
      await checkInMutation.mutateAsync({ id: visit.id, ...(girl ? { faceVerified: true } : { idType, idLast4 }) });
      toast.success(`${visit.visitorName} checked in`);
      onClose();
    } catch (err) {
      setErrors(getFieldErrors(err));
    }
  };

  return (
    <Modal
      open={Boolean(visit)}
      onClose={onClose}
      title="Check in visitor"
      description={visit ? `Visiting ${visit.studentName} · ${visit.hostelName}` : ''}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={LogIn} loading={checkInMutation.isPending} onClick={submit}>
            Check in
          </Button>
        </>
      }
    >
      {visit && (
        <div className="space-y-4">
          <div className="rounded-xl bg-gray-50 p-4">
            <VisitorCell visit={visit} />
          </div>
          {girl ? (
            <>
              {isLoading && <Spinner />}
              {person && (
                <div className="flex flex-col items-center gap-2 text-center">
                  <CardPhoto personId={person.id} alt={person.name} className="h-56 w-48" />
                  <p className="text-sm">
                    <span className="font-medium text-gray-900">{person.name}</span>
                    <span className="block text-gray-600">
                      {SLOT_LABELS[person.slot]} · {person.phone}
                    </span>
                  </p>
                </div>
              )}
              <Checkbox
                label="The visitor’s face matches this smart card photo"
                checked={matches}
                onChange={(e) => setMatches(e.target.checked)}
              />
              {errors.faceVerified && <p className="text-xs text-red-600">{errors.faceVerified}</p>}
            </>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                label="ID shown"
                required
                placeholder="Choose"
                options={ID_TYPES}
                value={idType}
                onChange={(e) => setIdType(e.target.value)}
                error={errors.idType}
              />
              <Input
                label="Last 4 of the ID"
                required
                maxLength={4}
                autoComplete="off"
                hint="Never record the full number"
                value={idLast4}
                onChange={(e) => setIdLast4(e.target.value)}
                error={errors.idLast4}
              />
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
