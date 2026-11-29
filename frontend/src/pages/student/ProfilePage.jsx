import { useMyProfile } from '../../hooks/useStudents';
import Card, { CardHeader, PageHeader } from '../../components/ui/Card';
import { GenderBadge } from '../../components/ui/Badge';
import { Spinner } from '../../components/ui/Spinner';
import { formatDate } from '../../lib/format';

export default function ProfilePage() {
  const { data: profile, isLoading } = useMyProfile();

  if (isLoading || !profile) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="lg" />
      </div>
    );
  }

  const studentDetails = [
    ['Name', profile.name],
    ['Email', profile.email],
    ['Register number', profile.registerNo],
    ['Department', profile.department],
    ['Year', `Year ${profile.year}`],
    ['Date of birth', formatDate(profile.dateOfBirth)],
    ['Room', profile.room ? `${profile.room.hostelName} · Room ${profile.room.roomNumber}` : 'Not allocated'],
  ];

  const contactDetails = [
    ['Phone', profile.phone || '—'],
    ['Guardian name', profile.guardianName || '—'],
    ['Guardian phone', profile.guardianPhone || '—'],
    ['Address', profile.address || '—'],
  ];

  return (
    <div>
      <PageHeader title="My profile" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Student details" description="Contact the hostel office to change these." />
          <dl className="space-y-3 text-sm">
            {studentDetails.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</dt>
                <dd className="mt-0.5 text-gray-900">{value}</dd>
              </div>
            ))}
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">Gender</dt>
              <dd className="mt-1">
                <GenderBadge gender={profile.gender} />
              </dd>
            </div>
          </dl>
        </Card>
        <Card>
          <CardHeader
            title="Contact information"
            description="Contact the hostel office to change these details."
          />
          <dl className="space-y-3 text-sm">
            {contactDetails.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</dt>
                <dd className="mt-0.5 text-gray-900">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </div>
  );
}
