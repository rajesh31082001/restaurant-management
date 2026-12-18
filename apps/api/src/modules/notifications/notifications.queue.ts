import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker, type Job } from 'bullmq';
import { Redis } from 'ioredis';

export const WHATSAPP_QUEUE_NAME = 'whatsapp-notifications';

export interface NotificationJobData {
  notificationLogId: string;
}

type NotificationProcessorFn = (
  notificationLogId: string,
  attemptNumber: number,
) => Promise<void>;

type NotificationFailureFn = (
  notificationLogId: string,
  attemptsMade: number,
  errorMessage: string,
) => Promise<void>;

@Injectable()
export class NotificationsQueueService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationsQueueService.name);
  private readonly redisUrl: string;
  private readonly queueName: string;
  private queueConnection: Redis | null = null;
  private workerConnection: Redis | null = null;
  private queue: Queue<NotificationJobData> | null = null;
  private worker: Worker<NotificationJobData> | null = null;

  private processor: NotificationProcessorFn | null = null;
  private failureHandler: NotificationFailureFn | null = null;

  constructor(private readonly config: ConfigService) {
    this.redisUrl = this.config.getOrThrow<string>('REDIS_URL');
    const configuredQueue = this.config.get<string>('WHATSAPP_QUEUE_NAME')?.trim();
    this.queueName =
      configuredQueue ||
      (process.env.VITEST
        ? `${WHATSAPP_QUEUE_NAME}-vitest-${process.pid}`
        : WHATSAPP_QUEUE_NAME);
  }

  registerHandlers(
    processor: NotificationProcessorFn,
    failureHandler: NotificationFailureFn,
  ): void {
    this.processor = processor;
    this.failureHandler = failureHandler;
  }

  async onModuleInit(): Promise<void> {
    this.queueConnection = new Redis(this.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
    this.workerConnection = new Redis(this.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });

    this.queue = new Queue<NotificationJobData>(this.queueName, {
      connection: this.queueConnection,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 250,
        },
        removeOnComplete: 500,
        removeOnFail: 500,
      },
    });

    this.worker = new Worker<NotificationJobData>(
      this.queueName,
      async (job: Job<NotificationJobData>) => {
        if (!this.processor) {
          throw new Error('Notification processor not registered');
        }
        await this.processor(job.data.notificationLogId, job.attemptsMade + 1);
      },
      {
        connection: this.workerConnection,
        concurrency: 5,
      },
    );

    this.worker.on('failed', (job, err) => {
      if (!job) return;
      const maxAttempts = job.opts.attempts ?? 3;
      if (job.attemptsMade >= maxAttempts && this.failureHandler) {
        void this.failureHandler(
          job.data.notificationLogId,
          job.attemptsMade,
          err.message,
        );
      }
    });

    this.worker.on('error', (err) => {
      this.logger.error(`BullMQ worker error: ${err.message}`);
    });

    await this.queue.waitUntilReady();
    await this.worker.waitUntilReady();
    this.logger.log('BullMQ WhatsApp notification worker ready');
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    if (process.env.VITEST && this.queue) {
      await this.queue.obliterate({ force: true }).catch(() => undefined);
    }
    await this.queue?.close();
    if (this.workerConnection && this.workerConnection.status !== 'end') {
      await this.workerConnection.quit();
    }
    if (this.queueConnection && this.queueConnection.status !== 'end') {
      await this.queueConnection.quit();
    }
  }

  async enqueue(
    notificationLogId: string,
    dedupKey: string,
  ): Promise<void> {
    if (!this.queue) {
      throw new Error('Notifications queue is not initialized');
    }
    // BullMQ custom jobIds disallow colons
    const safeJobId = dedupKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 180);
    await this.queue.add(
      'dispatch-whatsapp',
      { notificationLogId },
      { jobId: safeJobId },
    );
  }
}
