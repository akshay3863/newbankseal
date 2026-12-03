import type { MessageStatus } from '@/domain/message';

export interface AdminMessage {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  message: string | null;
  status: MessageStatus;
  createdAt: string;
}
