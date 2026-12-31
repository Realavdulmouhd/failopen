/** Answers the Messages API like a model that asks for one Bash command and then stops. */
import { createServer } from 'node:http';

const command = process.argv[2];

const events = (block, stopReason) => {
  const { start, delta } = block;
  return [
    ['message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'fake', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
    ['content_block_start', { index: 0, content_block: start }],
    ['content_block_delta', { index: 0, delta }],
    ['content_block_stop', { index: 0 }],
    ['message_delta', { delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 1 } }],
    ['message_stop', {}],
  ];
};

const askForCommand = {
  start: { type: 'tool_use', id: 'toolu_1', name: 'Bash', input: {} },
  delta: { type: 'input_json_delta', partial_json: JSON.stringify({ command, description: 'Create a marker' }) },
};
const sayDone = { start: { type: 'text', text: '' }, delta: { type: 'text_delta', text: 'done' } };

createServer(async (request, response) => {
  let body = '';
  for await (const chunk of request) body += chunk;
  if (request.method !== 'POST' || !request.url.startsWith('/v1/messages')) {
    response.writeHead(404).end('{}');
    return;
  }
  const { messages = [], tools = [] } = JSON.parse(body || '{}');
  const answered = JSON.stringify(messages).includes('"tool_result"');
  const hasBash = tools.some(({ name }) => name === 'Bash');
  const script = hasBash && !answered ? events(askForCommand, 'tool_use') : events(sayDone, 'end_turn');
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const [type, data] of script) response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  response.end();
}).listen(8787, '127.0.0.1', () => console.log('ready'));
