import { useState } from 'react';
import toast from 'react-hot-toast';
import { CalendarClock, CalendarPlus, Settings2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCancelMeeting, useMeetingOptions, useMeetings } from '../../hooks/useMeetings';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import SearchInput from '../../components/filters/SearchInput';
import Card, { PageHeader } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Pagination from '../../components/ui/Pagination';
import EmptyState from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/Modal';
import ImportExportActions from '../../components/ui/ImportExportActions';
import MeetingItem, { meetingPath } from './MeetingItem';
import MeetingFormModal from './MeetingFormModal';
import { useAccess } from '../../hooks/useAccess';
import { MeetingSettingsModal } from './ProofDialogs';
import { MeetingActions, MeetingDialog, useExtensionNotices } from './MeetingActions';

const DEFAULTS = { page: 1, limit: 10, search: '', when: 'upcoming' };
const TABS = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
];

const DESCRIPTIONS = {
  org_admin: 'Schedule meetings with hostel managers, wardens, mess managers and caretakers.',
  boys_hostel_manager: 'Schedule meetings with wardens, mess managers and caretakers of the boys’ hostels.',
  girls_hostel_manager: 'Schedule meetings with wardens, mess managers and caretakers of the girls’ hostels.',
  warden: 'Schedule meetings with students of your hostels.',
};

/** Meetings for every role: organisers schedule, edit and cancel; everyone sees what they are invited to. */
export default function MeetingsPage() {
  const { user } = useAuth();
  const { filters, setFilters } = useUrlFilters(DEFAULTS);
  // Refresh every 20 s so attendees see a start / end code as soon as the organiser asks for one.
  // Refresh every 30 s so the Start / End meeting buttons open on time.
  const { data, isLoading } = useMeetings(filters, { refetchInterval: 30000 });
  const access = useAccess();
  const isAdmin = access.isOrgAdmin || access.platformView;
  const canReviewAny = isAdmin || access.isManager;
  const [dialog, setDialog] = useState(null);
  useExtensionNotices(data?.data);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const tabs = canReviewAny ? [...TABS, { value: 'review', label: 'To review' }] : TABS;
  const { data: options } = useMeetingOptions();
  const cancelMutation = useCancelMeeting();
  const [editing, setEditing] = useState(undefined);
  const [cancelling, setCancelling] = useState(null);

  const meetings = data?.data ?? [];
  const canSchedule = Boolean(options?.canSchedule);

  const confirmCancel = () =>
    cancelMutation.mutate(cancelling.id, {
      onSuccess: () => {
        toast.success('Meeting cancelled');
        setCancelling(null);
      },
    });

  return (
    <div>
      <PageHeader
        title="Meetings"
        description={DESCRIPTIONS[user.role] || 'Meetings you are invited to.'}
        actions={
          <>
            {/* Students have no exports (only the mess menu PDF). */}
            {user.role !== 'student' && <ImportExportActions exportPath="/meetings/export" exportParams={filters} />}
            {isAdmin && (
              <Button variant="secondary" icon={Settings2} onClick={() => setSettingsOpen(true)}>
                Meeting settings
              </Button>
            )}
            {canSchedule && (
              <Button icon={CalendarPlus} onClick={() => setEditing(null)}>
                Schedule meeting
              </Button>
            )}
          </>
        }
      />

      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-gray-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div role="tablist" aria-label="Meetings" className="inline-flex rounded-lg bg-gray-100 p-1">
            {tabs.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={filters.when === tab.value}
                onClick={() => setFilters({ when: tab.value })}
                className={`rounded-md px-4 py-1.5 text-sm font-medium transition ${
                  filters.when === tab.value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <SearchInput
            value={filters.search}
            onChange={(search) => setFilters({ search })}
            placeholder="Search title, place or agenda"
            className="w-full sm:w-72"
          />
        </div>

        {isLoading ? (
          <div className="space-y-4 p-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex gap-4">
                <div className="skeleton h-14 w-14" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-4 w-1/3" />
                  <div className="skeleton h-4 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : meetings.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title={
              filters.when === 'review'
                ? 'Nothing to review'
                : filters.when === 'past'
                  ? 'No past meetings'
                  : 'No upcoming meetings'
            }
            description={
              filters.when === 'review'
                ? 'Meetings whose photos wait for your review will appear here.'
                : canSchedule && filters.when !== 'past'
                  ? 'Schedule a meeting and the people you invite will see it here.'
                  : 'Meetings you are invited to will appear here.'
            }
          />
        ) : (
          <ul className="divide-y divide-gray-100">
            {meetings.map((m) => (
              <li key={m.id} className="p-5">
                <MeetingItem
                  meeting={m}
                  actions={
                    <MeetingActions
                      meeting={m}
                      onDialog={setDialog}
                      onEdit={setEditing}
                      onCancel={setCancelling}
                      detailsPath={meetingPath(user?.role, m.id)}
                    />
                  }
                />
              </li>
            ))}
          </ul>
        )}
        <Pagination meta={data?.meta} onPageChange={(page) => setFilters({ page })} />
      </Card>

      <MeetingFormModal open={editing !== undefined} meeting={editing} onClose={() => setEditing(undefined)} />
      <MeetingDialog dialog={dialog} onClose={() => setDialog(null)} />
      {settingsOpen && <MeetingSettingsModal onClose={() => setSettingsOpen(false)} />}
      <ConfirmDialog
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        onConfirm={confirmCancel}
        loading={cancelMutation.isPending}
        title="Cancel this meeting?"
        message={cancelling ? `“${cancelling.title}” will show as cancelled to everyone invited.` : ''}
        confirmLabel="Cancel meeting"
      />
    </div>
  );
}
