import { Global, Module } from '@nestjs/common';
import { EventPublisher } from './event-publisher.service';
import { Outbox } from './outbox.service';

@Global()
@Module({ providers: [EventPublisher, Outbox], exports: [EventPublisher] })
export class EventsModule {}
