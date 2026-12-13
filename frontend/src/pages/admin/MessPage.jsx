import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { ChevronLeft, ChevronRight, FileDown, Pencil, Plus, Trash2, UtensilsCrossed } from 'lucide-react';
import { useDeleteMenu, useMessMonth, useSaveMenu } from '../../hooks/useMess';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { useAccess } from '../../hooks/useAccess';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Modal, { ConfirmDialog } from '../../components/ui/Modal';
import { Textarea } from '../../components/ui/Input';
import EmptyState from '../../components/ui/EmptyState';
import { GenderBadge } from '../../components/ui/Badge';
import { todayIso } from '../../lib/format';
import { MEALS } from '../../lib/constants';
import ImportExportActions from '../../components/ui/ImportExportActions';
import { downloadExport, getErrorMessage } from '../../api/client';

const DEFAULTS = { month: '', gender: '' };
const SIDE_TABS = [
  { value: 'male', label: 'Boys hostels' },
  { value: 'female', label: 'Girls hostels' },
];
const sideLabel = (gender) => (gender === 'female' ? 'Girls hostels' : gender === 'male' ? 'Boys hostels' : '');
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const monthFormatter = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const dayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const pad = (n) => String(n).padStart(2, '0');
const currentMonth = () => todayIso().slice(0, 7);

function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** 6×7 grid of { date: 'YYYY-MM-DD', day, inMonth } starting on Sunday. */
function buildGrid(month) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const start = new Date(y, m - 1, 1 - first.getDay());
  const daysInMonth = new Date(y, m, 0).getDate();
  const weeks = Math.ceil((first.getDay() + daysInMonth) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    return {
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      day: d.getDate(),
      dow: d.getDay(),
      inMonth: d.getMonth() === m - 1,
    };
  });
}

const MEAL_BADGES = {
  breakfast: 'bg-amber-50 text-amber-700 ring-amber-200/80',
  lunch: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  snacks: 'bg-purple-50 text-purple-700 ring-purple-200/80',
  dinner: 'bg-indigo-50 text-indigo-700 ring-indigo-200/80',
};

function ClassicDayCell({ cell, menu, isToday, onOpen }) {
  if (!cell.inMonth) {
    return (
      <div className="min-h-[5.5rem] rounded-xl border border-gray-100 bg-gray-50/40 p-2.5 sm:min-h-[6.5rem]">
        <span className="text-sm font-medium text-gray-300">{cell.day}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(cell.date)}
      className={`flex min-h-[5.5rem] flex-col rounded-xl border p-2.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:min-h-[6.5rem] ${
        isToday
          ? 'border-purple-300 bg-purple-50 text-slate-900 shadow-soft'
          : 'border-gray-200 bg-white hover:border-primary-300 hover:shadow-soft'
      }`}
      aria-label={`Menu for ${cell.date}`}
    >
      <span className="flex items-start justify-between gap-1">
        <span className={`text-sm font-semibold ${isToday ? 'text-purple-800' : 'text-gray-900'}`}>{cell.day}</span>
        {isToday && (
          <span className="hidden rounded-md bg-purple-200/80 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-purple-800 sm:inline">
            Today
          </span>
        )}
      </span>
      <span className="mt-auto block w-full space-y-0.5 pt-2">
        {menu ? (
          MEALS.filter((meal) => meal.key !== 'snacks' && menu[meal.key]).map((meal) => (
            <span
              key={meal.key}
              className={`hidden truncate text-[11px] leading-4 sm:block ${isToday ? 'text-purple-900/80' : 'text-gray-500'}`}
            >
              <span className="font-semibold">{meal.short}:</span> {menu[meal.key]}
            </span>
          ))
        ) : (
          <span className={`hidden text-xs italic sm:block ${isToday ? 'text-purple-400' : 'text-gray-300'}`}>
            No menu
          </span>
        )}
        <span
          className={`block h-1.5 w-1.5 rounded-full sm:hidden ${menu ? 'bg-primary-500' : 'bg-transparent'}`}
        />
      </span>
    </button>
  );
}

function DayCell({ cell, menu, isToday, isSelected, onSelect, onEdit, canEdit }) {
  const isWeekend = cell.dow === 0 || cell.dow === 6;
  if (!cell.inMonth) {
    return (
      <div className="min-h-[5.5rem] border-b border-r border-slate-200/70 bg-slate-50/60 p-2 sm:min-h-[6.5rem]">
        <span className="text-xs font-medium text-slate-300">{cell.day}</span>
      </div>
    );
  }
  const setMeals = menu ? MEALS.filter((meal) => menu[meal.key]) : [];
  return (
    <button
      type="button"
      onClick={() => onSelect(cell.date)}
      onDoubleClick={() => canEdit && onEdit(cell.date)}
      className={`group flex min-h-[5.5rem] flex-col justify-between border-b border-r border-slate-200/70 p-2.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-500 sm:min-h-[6.5rem] ${
        isSelected
          ? 'bg-purple-50/80 ring-2 ring-inset ring-purple-600'
          : isToday
            ? 'bg-purple-50/45 ring-1 ring-inset ring-purple-400/80'
            : isWeekend
              ? 'bg-slate-50/35 hover:bg-purple-50/25'
              : 'bg-white hover:bg-purple-50/25'
      }`}
      aria-label={`Menu for ${cell.date}`}
      aria-pressed={isSelected}
    >
      <span className="flex w-full items-center justify-between gap-1">
        <span
          className={
            isToday
              ? 'flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-600 text-xs font-bold text-white'
              : isSelected
                ? 'text-xs font-bold tabular-nums text-purple-700'
                : 'text-xs font-semibold tabular-nums text-slate-700 group-hover:text-purple-700'
          }
        >
          {cell.day}
        </span>
        {isToday && (
          <span className="hidden rounded bg-purple-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-purple-700 sm:inline">
            Today
          </span>
        )}
      </span>

      <span className="mt-2 block w-full space-y-1">
        {setMeals.length > 0 ? (
          <>
            <span className="hidden truncate text-[11px] font-medium text-slate-600 sm:block">
              {setMeals[0].short}: {menu[setMeals[0].key]}
            </span>
            <span className="flex items-center gap-1">
              {MEALS.map((meal) => (
                <span
                  key={meal.key}
                  title={meal.label}
                  className={`inline-flex h-4 w-4 items-center justify-center rounded text-[9px] font-bold ring-1 ring-inset ${
                    menu[meal.key]
                      ? MEAL_BADGES[meal.key]
                      : 'bg-slate-50 text-slate-300 ring-slate-200/60'
                  }`}
                >
                  {meal.short}
                </span>
              ))}
            </span>
          </>
        ) : (
          <span className="text-[11px] text-slate-300 transition-colors group-hover:text-purple-500">
            {canEdit ? '+ Add' : '—'}
          </span>
        )}
      </span>
    </button>
  );
}

function DayMenuModal({ date, gender, menu, canEdit, onClose }) {
  const saveMutation = useSaveMenu();
  const deleteMutation = useDeleteMenu();
  const [form, setForm] = useState({ breakfast: '', lunch: '', snacks: '', dinner: '', notes: '' });
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (date) {
      setForm({
        breakfast: menu?.breakfast ?? '',
        lunch: menu?.lunch ?? '',
        snacks: menu?.snacks ?? '',
        dinner: menu?.dinner ?? '',
        notes: menu?.notes ?? '',
      });
      setError('');
    }
  }, [date, menu]);

  const title = date ? dayFormatter.format(new Date(`${date}T00:00:00`)) : '';

  const save = () => {
    if (!MEALS.some((meal) => form[meal.key].trim())) {
      setError('Enter at least one meal');
      return;
    }
    saveMutation.mutate(
      { gender, date, ...form },
      {
        onSuccess: () => {
          toast.success('Menu saved');
          onClose();
        },
      },
    );
  };

  return (
    <>
      <Modal
        open={Boolean(date)}
        onClose={onClose}
        title={title}
        description={sideLabel(gender)}
        footer={
          canEdit ? (
            <>
              {menu && (
                <Button
                  variant="ghost"
                  icon={Trash2}
                  className="text-red-600 sm:mr-auto"
                  onClick={() => setConfirmDelete(true)}
                >
                  Clear day
                </Button>
              )}
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={save} loading={saveMutation.isPending}>
                Save menu
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          )
        }
      >
        {canEdit ? (
          <div className="space-y-4">
            {MEALS.map((meal) => (
              <Textarea
                key={meal.key}
                label={meal.label}
                rows={2}
                maxLength={500}
                value={form[meal.key]}
                onChange={(e) => {
                  setForm((f) => ({ ...f, [meal.key]: e.target.value }));
                  setError('');
                }}
                placeholder={`What's for ${meal.label.toLowerCase()}?`}
              />
            ))}
            <Textarea
              label="Notes (optional)"
              rows={2}
              maxLength={500}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        ) : menu ? (
          <dl className="space-y-4">
            {MEALS.map((meal) => (
              <div key={meal.key} className="rounded-xl bg-gray-50 p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{meal.label}</dt>
                <dd className="mt-1 text-sm text-gray-900">{menu[meal.key] || '—'}</dd>
              </div>
            ))}
            {menu.notes && <p className="text-sm text-gray-600">{menu.notes}</p>}
          </dl>
        ) : (
          <EmptyState icon={UtensilsCrossed} title="No menu for this day" description="Check back later." />
        )}
      </Modal>
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Clear this day"
        message="Remove the menu for this day?"
        confirmLabel="Clear"
        loading={deleteMutation.isPending}
        onConfirm={() =>
          deleteMutation.mutate(
            { gender, date },
            {
              onSuccess: () => {
                toast.success('Menu cleared');
                setConfirmDelete(false);
                onClose();
              },
            },
          )
        }
      />
    </>
  );
}

/**
 * Monthly mess menu calendar. One shared menu for boys' hostels and one for girls' hostels.
 */
/** Students: the month's menu as a PDF (the only export students have). */
function StudentMenuPdf({ month, gender }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await downloadExport('/mess/export', { month, gender }, 'pdf');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Download failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="secondary" icon={FileDown} loading={busy} onClick={download}>
      Download PDF
    </Button>
  );
}

export default function MessPage() {
  const access = useAccess();
  const isStudent = access.role === 'student';
  const { filters, setFilters } = useUrlFilters(DEFAULTS);
  const month = filters.month || currentMonth();
  const requestedGender = isStudent ? undefined : access.managedGender || filters.gender || 'male';
  const { data, isLoading } = useMessMonth({ month, gender: requestedGender });
  const [openDate, setOpenDate] = useState(null);
  const [selectedDate, setSelectedDate] = useState(() => todayIso());

  const menusByDate = useMemo(() => Object.fromEntries((data?.menus ?? []).map((m) => [m.date, m])), [data]);
  const grid = useMemo(() => buildGrid(month), [month]);
  const today = todayIso();
  const activeSelectedDate = selectedDate.startsWith(month) ? selectedDate : today.startsWith(month) ? today : `${month}-01`;
  const selectedMenu = menusByDate[activeSelectedDate];
  const activeGender = data?.gender ?? requestedGender;
  const canSwitchSide = !isStudent && !access.managedGender;
  const canEdit = access.canHandle && Boolean(activeGender);
  const [y, m] = month.split('-').map(Number);

  const toolbarActions = (
    <div className="flex flex-wrap items-center gap-2">
      {isStudent ? (
        <StudentMenuPdf month={month} gender={activeGender} />
      ) : (
        <ImportExportActions
          exportPath={activeGender ? '/mess/export' : undefined}
          exportParams={{ month, gender: activeGender }}
          importKind="mess"
          canImport={access.canHandle}
        />
      )}
      {canSwitchSide && (
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="Hostel side">
          {SIDE_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setFilters({ gender: tab.value })}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                activeGender === tab.value
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div>
      {isStudent && !isLoading && !activeGender ? (
        <Card>
          <EmptyState
            icon={UtensilsCrossed}
            title="No hostel yet"
            description="The mess menu appears here once you have a room."
          />
        </Card>
      ) : (
        <Card padded={false}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                {monthFormatter.format(new Date(y, m - 1, 1))}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setFilters({ month: '' });
                  setSelectedDate(today);
                }}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Today
              </button>
              {activeGender && (
                <span className="flex items-center gap-2 text-xs text-slate-500 sm:text-sm">
                  {sideLabel(activeGender)} <GenderBadge gender={activeGender} />
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {toolbarActions}
              <div className="flex gap-1.5">
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label="Previous month"
                  onClick={() => setFilters({ month: shiftMonth(month, -1) })}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label="Next month"
                  onClick={() => setFilters({ month: shiftMonth(month, 1) })}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>

          {isStudent ? (
            <div className="p-4 sm:p-6">
              <div className="mb-2 grid grid-cols-7 gap-1.5 rounded-xl bg-gray-50 py-3 sm:gap-2">
                {WEEKDAYS.map((d) => (
                  <div key={d} className="text-center text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {d}
                  </div>
                ))}
              </div>
              <div className={`grid grid-cols-7 gap-1.5 transition-opacity sm:gap-2 ${isLoading ? 'opacity-50' : ''}`}>
                {grid.map((cell) => (
                  <ClassicDayCell
                    key={cell.date}
                    cell={cell}
                    menu={menusByDate[cell.date]}
                    isToday={cell.date === today}
                    onOpen={setOpenDate}
                  />
                ))}
              </div>
            </div>
          ) : (
          <div className="flex flex-col lg:flex-row">
            <div className="min-w-0 flex-1">
              <div className="grid grid-cols-7 border-b border-slate-200/80 bg-slate-50/80 py-2">
                {WEEKDAYS.map((d) => (
                  <div key={d} className="text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {d}
                  </div>
                ))}
              </div>

              <div className={`grid grid-cols-7 transition-opacity ${isLoading ? 'opacity-50' : ''}`}>
                {grid.map((cell) => (
                  <DayCell
                    key={cell.date}
                    cell={cell}
                    menu={menusByDate[cell.date]}
                    isToday={cell.date === today}
                    isSelected={cell.date === activeSelectedDate}
                    canEdit={canEdit}
                    onSelect={setSelectedDate}
                    onEdit={setOpenDate}
                  />
                ))}
              </div>

              <div className="hidden flex-wrap items-center gap-4 border-t border-slate-100 bg-slate-50/40 px-4 py-2 text-[11px] text-slate-500 sm:flex">
                {MEALS.map((meal) => (
                  <span key={meal.key} className="inline-flex items-center gap-1.5">
                    <span
                      className={`inline-flex h-4 w-4 items-center justify-center rounded text-[9px] font-bold ring-1 ring-inset ${
                        MEAL_BADGES[meal.key]
                      }`}
                    >
                      {meal.short}
                    </span>
                    {meal.label}
                  </span>
                ))}
              </div>
            </div>

            <aside className="w-full shrink-0 border-t border-slate-200/80 bg-slate-50/40 p-4 sm:p-5 lg:w-80 lg:border-l lg:border-t-0 xl:w-96">
              <div className="mb-4 flex items-start justify-between gap-2 border-b border-slate-200/70 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {dayFormatter.format(new Date(`${activeSelectedDate}T00:00:00`))}
                    </p>
                    {activeSelectedDate === today && (
                      <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-purple-700">
                        Today
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {selectedMenu ? 'Daily meal schedule' : 'No meals scheduled'}
                  </p>
                </div>
                {canEdit && (
                  <Button
                    variant={selectedMenu ? 'secondary' : 'primary'}
                    size="xs"
                    icon={selectedMenu ? Pencil : Plus}
                    onClick={() => setOpenDate(activeSelectedDate)}
                  >
                    {selectedMenu ? 'Edit' : 'Add'}
                  </Button>
                )}
              </div>

              <div className="space-y-2.5">
                {MEALS.map((meal) => (
                  <div key={meal.key} className="rounded-lg border border-slate-200/80 bg-white p-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold ring-1 ring-inset ${
                          MEAL_BADGES[meal.key]
                        }`}
                      >
                        {meal.short}
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {meal.label}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-slate-800">
                      {selectedMenu?.[meal.key] || <span className="text-slate-400">Not set</span>}
                    </p>
                  </div>
                ))}
              </div>
            </aside>
          </div>
          )}
        </Card>
      )}

      <DayMenuModal
        date={openDate}
        gender={activeGender}
        menu={openDate ? menusByDate[openDate] : null}
        canEdit={canEdit}
        onClose={() => setOpenDate(null)}
      />
    </div>
  );
}
