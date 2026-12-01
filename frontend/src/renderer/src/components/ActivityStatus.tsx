import type { ReactElement, ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, LoaderCircle } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import type { Activity } from '@/lib/models'

const statusIcons = { idle: Info, loading: LoaderCircle, success: CircleCheck, error: CircleAlert }

export function ActivityStatus({
  activity
}: {
  activity: { kind: Activity['kind']; text: ReactNode }
}): ReactElement {
  const Icon = statusIcons[activity.kind]
  return (
    <Alert
      role="status"
      aria-atomic="true"
      className="activity"
      data-kind={activity.kind}
      variant={activity.kind === 'error' ? 'destructive' : 'default'}
    >
      <Icon
        aria-hidden="true"
        className={activity.kind === 'loading' ? 'motion-safe:animate-spin' : undefined}
      />
      <AlertDescription>{activity.text}</AlertDescription>
    </Alert>
  )
}
