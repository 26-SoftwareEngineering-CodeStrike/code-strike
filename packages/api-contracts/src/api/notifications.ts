export interface NotificationTargetDto {
  type: string
  id: string
}

export interface NotificationDto {
  id: string
  event: string
  message: string
  isRead: boolean
  target: NotificationTargetDto
  createdAt: string
}

export interface NotificationInboxDto {
  items: NotificationDto[]
  unreadCount: number
}

export interface NotificationReadRequest {
  isRead: boolean
}

/**
 * The answer of `POST /notifications/read-all`. `updatedCount` counts the rows
 * actually changed, so a repeated call reports 0. `unreadCount` is re-read
 * inside the same transaction and is therefore not guaranteed to be 0: a
 * notification committed concurrently is still reported as unread.
 */
export interface NotificationsReadAllDto {
  updatedCount: number
  unreadCount: number
}
