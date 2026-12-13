import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  BedDouble,
  BedSingle,
  Building,
  CalendarDays,
  ClipboardCheck,
  DoorOpen,
  Footprints,
  MessageSquareWarning,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import { hostelsApi } from '../../api/hostels';
import { roomsApi } from '../../api/rooms';
import { allocationsApi } from '../../api/allocations';
import { complaintsApi } from '../../api/complaints';
import { leavesApi } from '../../api/leaves';
import { outingsApi } from '../../api/outings';
import { applicationsApi } from '../../api/applications';
import { studentsApi } from '../../api/students';
import { ListCard, ListPage } from '../../components/ui/Card';
import Table from '../../components/ui/Table';
import Pagination from '../../components/ui/Pagination';
import Button from '../../components/ui/Button';
import Badge, { StatusBadge } from '../../components/ui/Badge';
import OccupancyBar from '../../components/ui/OccupancyBar';
import { formatDate, formatDateTime, labelize } from '../../lib/format';

const DETAIL_META = {
  hostels: { title: 'Hostels', icon: Building, empty: 'No hostels found' },
  rooms: { title: 'Rooms', icon: DoorOpen, empty: 'No rooms found' },
  beds: { title: 'Beds', icon: BedDouble, empty: 'No beds found' },
  occupied: { title: 'Occupied Beds', icon: UserCheck, empty: 'No occupied beds found' },
  vacant: { title: 'Vacant Beds', icon: BedSingle, empty: 'No vacant beds available' },
  complaints: { title: 'Open Complaints', icon: MessageSquareWarning, empty: 'No open complaints' },
  leaves: { title: 'Pending Leaves', icon: CalendarDays, empty: 'No pending leaves' },
  outings: { title: 'Students Out', icon: Footprints, empty: 'No students currently out' },
  applications: { title: 'Booking Requests', icon: ClipboardCheck, empty: 'No pending booking requests' },
  students: { title: 'Students', icon: Users, empty: 'No students found' },
};

const GENDER_LABEL = {
  male: 'Boys',
  female: 'Girls',
};

async function fetchAllPages(fetcher, params) {
  const first = await fetcher({ ...params, page: 1, limit: 100 });
  const rows = [...(first?.data || [])];
  const totalPages = first?.meta?.totalPages || 1;
  if (totalPages > 1) {
    const rest = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, i) => fetcher({ ...params, page: i + 2, limit: 100 })),
    );
    for (const res of rest) {
      if (res?.data?.length) rows.push(...res.data);
    }
  }
  return rows;
}

async function fetchDetailRows(type, gender) {
  const base = gender ? { gender } : {};
  switch (type) {
    case 'hostels':
      return fetchAllPages(hostelsApi.list, base);
    case 'rooms':
    case 'beds':
      return fetchAllPages(roomsApi.list, base);
    case 'vacant': {
      const rows = await fetchAllPages(roomsApi.list, base);
      return rows.filter((r) => r.status === 'active' && Number(r.capacity) - Number(r.occupied) > 0);
    }
    case 'occupied':
      return fetchAllPages(allocationsApi.list, { ...base, status: 'active' });
    case 'complaints': {
      const rows = await fetchAllPages(complaintsApi.list, base);
      return rows.filter((c) => c.status === 'open' || c.status === 'in_progress');
    }
    case 'leaves':
      return fetchAllPages(leavesApi.list, { ...base, status: 'pending' });
    case 'outings':
      return fetchAllPages(outingsApi.list, { ...base, status: 'out' });
    case 'applications':
      return fetchAllPages(applicationsApi.list, { ...base, status: 'pending' });
    case 'students':
      return fetchAllPages(studentsApi.list, base);
    default:
      return [];
  }
}

function getColumns(type) {
  if (type === 'hostels') {
    return [
      {
        key: 'name',
        header: 'Hostel',
        render: (h) => (
          <div>
            <p className="font-medium text-gray-900">{h.name}</p>
            <p className="text-xs text-gray-500">{h.code}</p>
          </div>
        ),
      },
      {
        key: 'occupancy',
        header: 'Occupancy',
        render: (h) => <OccupancyBar occupied={h.occupied} capacity={h.capacity} gender={h.gender} />,
      },
      {
        key: 'vacant',
        header: 'Vacant',
        className: 'tabular-nums text-emerald-600 font-medium',
        render: (h) => Math.max(0, Number(h.capacity || 0) - Number(h.occupied || 0)),
      },
      { key: 'address', header: 'Address', render: (h) => h.address || '—' },
      { key: 'isActive', header: 'Status', render: (h) => <StatusBadge status={h.isActive ? 'active' : 'inactive'} /> },
    ];
  }

  if (type === 'rooms' || type === 'beds' || type === 'vacant') {
    return [
      {
        key: 'roomNumber',
        header: 'Room',
        render: (r) => <span className="font-medium text-gray-900">Room {r.roomNumber}</span>,
      },
      { key: 'hostelName', header: 'Hostel' },
      {
        key: 'roomType',
        header: 'Type',
        render: (r) => (r.roomType ? <Badge tone="indigo">{labelize(r.roomType)}</Badge> : '—'),
      },
      {
        key: 'occupancy',
        header: 'Occupancy',
        render: (r) => <OccupancyBar occupied={r.occupied} capacity={r.capacity} />,
      },
      {
        key: 'vacant',
        header: 'Vacant',
        className: 'tabular-nums text-emerald-600 font-medium',
        render: (r) => Math.max(0, Number(r.capacity || 0) - Number(r.occupied || 0)),
      },
      { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    ];
  }

  if (type === 'occupied') {
    return [
      {
        key: 'studentName',
        header: 'Student',
        render: (a) => (
          <div>
            <p className="font-medium text-gray-900">{a.studentName}</p>
            <p className="text-xs text-gray-500">{a.registerNo}</p>
          </div>
        ),
      },
      { key: 'hostelName', header: 'Hostel' },
      { key: 'roomNumber', header: 'Room', render: (a) => `Room ${a.roomNumber}` },
      {
        key: 'startDate',
        header: 'Allocated From',
        className: 'whitespace-nowrap',
        render: (a) => formatDate(a.startDate),
      },
      { key: 'status', header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
    ];
  }

  if (type === 'complaints') {
    return [
      {
        key: 'title',
        header: 'Complaint',
        render: (c) => (
          <div>
            <p className="font-medium text-gray-900">{c.title}</p>
            <p className="text-xs text-gray-500">{labelize(c.category)}</p>
          </div>
        ),
      },
      {
        key: 'studentName',
        header: 'Student',
        render: (c) => (
          <div>
            <p className="font-medium text-gray-900">{c.studentName}</p>
            <p className="text-xs text-gray-500">{c.registerNo}</p>
          </div>
        ),
      },
      {
        key: 'hostelName',
        header: 'Hostel / Room',
        render: (c) => `${c.hostelName || '—'}${c.roomNumber ? ` · Room ${c.roomNumber}` : ''}`,
      },
      {
        key: 'createdAt',
        header: 'Raised',
        className: 'whitespace-nowrap',
        render: (c) => formatDateTime(c.createdAt),
      },
      { key: 'status', header: 'Status', render: (c) => <StatusBadge status={c.status} /> },
    ];
  }

  if (type === 'leaves') {
    return [
      {
        key: 'studentName',
        header: 'Student',
        render: (l) => (
          <div>
            <p className="font-medium text-gray-900">{l.studentName}</p>
            <p className="text-xs text-gray-500">{l.registerNo}</p>
          </div>
        ),
      },
      {
        key: 'hostelName',
        header: 'Hostel / Room',
        render: (l) => (l.hostelName ? `${l.hostelName} · Room ${l.roomNumber}` : 'No room'),
      },
      {
        key: 'dates',
        header: 'Dates',
        render: (l) => `${formatDate(l.fromDate)} → ${formatDate(l.toDate)}`,
      },
      {
        key: 'reason',
        header: 'Reason',
        render: (l) => <span className="line-clamp-1 max-w-xs">{l.reason || '—'}</span>,
      },
      { key: 'status', header: 'Status', render: (l) => <StatusBadge status={l.status} /> },
    ];
  }

  if (type === 'outings') {
    return [
      {
        key: 'studentName',
        header: 'Student',
        render: (o) => (
          <div>
            <p className="font-medium text-gray-900">{o.studentName}</p>
            <p className="text-xs text-gray-500">{o.registerNo}</p>
          </div>
        ),
      },
      {
        key: 'hostelName',
        header: 'Hostel / Room',
        render: (o) => (o.hostelName ? `${o.hostelName} · Room ${o.roomNumber}` : 'No room'),
      },
      { key: 'destination', header: 'Destination', render: (o) => o.destination || '—' },
      {
        key: 'reason',
        header: 'Reason',
        render: (o) => <span className="line-clamp-1 max-w-xs">{o.reason || '—'}</span>,
      },
      { key: 'status', header: 'Status', render: (o) => <StatusBadge status={o.status} /> },
    ];
  }

  if (type === 'applications') {
    return [
      {
        key: 'studentName',
        header: 'Student',
        render: (a) => (
          <div>
            <p className="font-medium text-gray-900">{a.studentName}</p>
            <p className="text-xs text-gray-500">{a.registerNo}</p>
          </div>
        ),
      },
      {
        key: 'preferredRoomType',
        header: 'Preferred Room',
        render: (a) => labelize(a.preferredRoomType || 'any'),
      },
      { key: 'hostelName', header: 'Hostel', render: (a) => a.hostelName || '—' },
      {
        key: 'createdAt',
        header: 'Applied',
        className: 'whitespace-nowrap',
        render: (a) => formatDateTime(a.createdAt),
      },
      { key: 'status', header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
    ];
  }

  // students
  return [
    {
      key: 'name',
      header: 'Student',
      render: (s) => (
        <div>
          <p className="font-medium text-gray-900">{s.name}</p>
          <p className="text-xs text-gray-500">{s.registerNo}</p>
        </div>
      ),
    },
    {
      key: 'department',
      header: 'Department / Year',
      render: (s) => `${s.department || '—'}${s.year ? ` · Year ${s.year}` : ''}`,
    },
    {
      key: 'room',
      header: 'Hostel / Room',
      render: (s) =>
        s.hostelName ? `${s.hostelName} · Room ${s.roomNumber}` : <span className="text-gray-400">Unallocated</span>,
    },
    { key: 'isActive', header: 'Status', render: (s) => <StatusBadge status={s.isActive ? 'active' : 'inactive'} /> },
  ];
}

export default function DashboardDetailPage() {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const dashboardPath = user?.role === 'warden' ? '/warden/dashboard' : '/admin/dashboard';
  const type = searchParams.get('type') || 'occupied';
  const gender = searchParams.get('gender') || '';
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const meta = DETAIL_META[type] || DETAIL_META.occupied;
  const Icon = meta.icon;
  const genderTitle = GENDER_LABEL[gender] ? `${GENDER_LABEL[gender]} · ` : '';

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['dashboard-detail', type, gender],
    queryFn: () => fetchDetailRows(type, gender),
  });

  useEffect(() => {
    setPage(1);
  }, [type, gender, search]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((item) => JSON.stringify(item).toLowerCase().includes(q));
  }, [rows, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / limit));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * limit;
    return filtered.slice(start, start + limit);
  }, [filtered, safePage, limit]);

  const columns = useMemo(() => getColumns(type), [type]);

  return (
    <ListPage>
      <ListCard>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-white px-4 py-2.5">
          <div className="flex items-center gap-3">
            <Link to={dashboardPath}>
              <Button variant="secondary" size="sm" icon={ArrowLeft}>
                Back
              </Button>
            </Link>
            <span className="text-xs font-medium text-slate-600">
              {genderTitle}
              {meta.title} · <span className="tabular-nums text-slate-500">{filtered.length}</span>
            </span>
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search details..."
              aria-label="Search details"
              className="form-control h-8 pl-8 pr-3 text-xs"
            />
          </div>
        </div>
        <Table columns={columns} rows={pagedRows} loading={isLoading} emptyIcon={Icon} emptyTitle={meta.empty} />
        <Pagination
          meta={{ page: safePage, limit, total: filtered.length, totalPages }}
          onPageChange={(nextPage) => setPage(nextPage)}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
        />
      </ListCard>
    </ListPage>
  );
}
