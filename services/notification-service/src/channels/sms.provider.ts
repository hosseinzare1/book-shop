import { Injectable, Logger } from '@nestjs/common';

/** Implement this and change the provider in NotificationsModule to use a real SMS company. */
export abstract class SmsProvider {
  abstract send(to: string, text: string): Promise<void>;
}

/** No SMS leaves the system: the text goes to the log, and the notification record is the stored SMS. */
@Injectable()
export class MockSmsProvider extends SmsProvider {
  private readonly logger = new Logger(MockSmsProvider.name);

  async send(to: string, text: string): Promise<void> {
    this.logger.log({ to: maskPhone(to), text }, 'mock SMS sent');
  }
}

/** +989121234567 -> +98912***4567 */
export function maskPhone(phone: string): string {
  return `${phone.slice(0, 6)}***${phone.slice(-4)}`;
}
