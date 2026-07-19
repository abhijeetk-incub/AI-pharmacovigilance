import amqp from 'amqplib';
import { env } from '@pv/shared';
import { ALL_QUEUES } from './topology.js';

// `amqp.connect` returns a ChannelModel wrapper in current @types/amqplib.
type Conn = Awaited<ReturnType<typeof amqp.connect>>;

let connection: Conn | undefined;
let channel: amqp.Channel | undefined;

/** Connect (once), assert all queues, and return a channel. */
export async function getChannel(): Promise<amqp.Channel> {
  if (channel) return channel;
  const conn = await amqp.connect(env.RABBITMQ_URL);
  const ch = await conn.createChannel();
  await ch.prefetch(4);
  for (const q of ALL_QUEUES) {
    await ch.assertQueue(q, { durable: true });
  }
  connection = conn;
  channel = ch;
  return ch;
}

export async function closeConnection(): Promise<void> {
  await channel?.close().catch(() => {});
  await connection?.close().catch(() => {});
  channel = undefined;
  connection = undefined;
}
