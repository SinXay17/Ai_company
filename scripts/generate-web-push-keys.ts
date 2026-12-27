import {
  exportApplicationServerKey,
  exportVapidKeys,
  generateVapidKeys,
} from 'jsr:@negrel/webpush@0.5.0';

const keys = await generateVapidKeys({ extractable: true });
console.log(JSON.stringify(await exportVapidKeys(keys), null, 2));
console.error(`Public key for browser setup: ${await exportApplicationServerKey(keys)}`);
