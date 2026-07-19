import { getChannel } from './connection.js';
import { QUEUES, type CaseMessage } from './topology.js';

/** Publish a JSON message to a queue (persistent). */
export async function publish(queue: string, payload: unknown): Promise<void> {
  const ch = await getChannel();
  ch.sendToQueue(queue, Buffer.from(JSON.stringify(payload)), { persistent: true });
}

/** Kick off async processing for a case by publishing to `new_case`. */
export async function publishNewCase(caseId: string): Promise<void> {
  const msg: CaseMessage = { case_id: caseId };
  await publish(QUEUES.new_case, msg);
}
