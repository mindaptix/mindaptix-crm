import assert from 'node:assert/strict';
import test from 'node:test';
import { isInfoRequestTask } from '../info-request.ts';

const info = [
  { title: 'Share status update on Acme website', description: '' },
  { title: 'Client follow-up', description: 'Let me know what the client said about the quote.' },
  { title: 'Hotel SEO', description: 'Send me the current keyword ranking report.' },
  { title: 'Leads ka status batao', description: '' },
  { title: 'Shopify store', description: 'Kal tak update dedo kitna kaam hua' },
  { title: 'Info: domain renewal date', description: '' },
  { title: 'Provide details of the hosting plan', description: '' },
  { title: 'Client contacts bhejo', description: '' },
];
const work = [
  { title: 'Update homepage banner', description: 'New banner for Diwali sale' },
  { title: 'Fix checkout bug', description: 'Cart total wrong on mobile' },
  { title: 'Design Instagram post', description: '3 creatives for the launch' },
  { title: 'Website update karo', description: 'naya section add karna hai' },
  { title: 'Write blog on SEO tips', description: '1500 words' },
];

test('detects info and status-update tasks', () => {
  for (const task of info) assert.equal(isInfoRequestTask(task), true, task.title);
});
test('does not treat real work as an info task', () => {
  for (const task of work) assert.equal(isInfoRequestTask(task), false, task.title);
});
