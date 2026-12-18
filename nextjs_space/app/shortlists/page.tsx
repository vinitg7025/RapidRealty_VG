import DashboardShell from '@/components/dashboard/dashboard-shell';
import ShortlistManager from '@/components/dashboard/shortlist-manager';

export default function ShortlistsPage() {
  return (
    <DashboardShell>
      <ShortlistManager />
    </DashboardShell>
  );
}
