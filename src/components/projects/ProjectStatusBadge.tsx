import { Badge } from '@/components/ui/badge';
import { PROJECT_STATUS_LABELS } from '@/lib/grants/labels';
import { CapitalProjectStatuses, type CapitalProjectStatus } from '@/types/grants';

interface ProjectStatusBadgeProps {
  status: CapitalProjectStatus;
}

const STATUS_VARIANTS: Record<CapitalProjectStatus, 'default' | 'secondary' | 'outline'> = {
  [CapitalProjectStatuses.DRAFT]: 'secondary',
  [CapitalProjectStatuses.ACTIVE]: 'default',
  [CapitalProjectStatuses.SUBMITTED]: 'outline',
  [CapitalProjectStatuses.ARCHIVED]: 'outline',
};

export function ProjectStatusBadge({ status }: ProjectStatusBadgeProps) {
  const isArchived = status === CapitalProjectStatuses.ARCHIVED;
  return (
    <Badge variant={STATUS_VARIANTS[status] ?? 'outline'} className={isArchived ? 'text-muted-foreground' : undefined}>
      {PROJECT_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}
