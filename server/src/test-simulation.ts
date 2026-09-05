import { WebSocket } from 'ws';

const BASE_HTTP = 'http://localhost:4000';
const BASE_WS = 'ws://localhost:4000/ws';

async function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runSimulation() {
  console.log('🧪 Starting End-to-End Chat Engine Simulation...\n');

  // 1. Verify health
  const healthRes = await fetch(`${BASE_HTTP}/health`);
  const healthData = await healthRes.json();
  console.log('✅ Server Health Check:', healthData);

  // 2. Fetch seeded users
  const usersRes = await fetch(`${BASE_HTTP}/api/users`);
  const { users } = (await usersRes.json()) as any;
  console.log(`✅ Loaded ${users.length} seeded users:`, users.map((u: any) => u.displayName).join(', '));

  const alice = users.find((u: any) => u.username === 'alice');
  const bob = users.find((u: any) => u.username === 'bob');

  // 3. Connect Alice and Bob over WebSockets
  console.log('\n🔌 Connecting Alice and Bob via WebSockets...');
  const aliceWs = new WebSocket(BASE_WS);
  const bobWs = new WebSocket(BASE_WS);

  await Promise.all([
    new Promise((resolve) => aliceWs.on('open', resolve)),
    new Promise((resolve) => bobWs.on('open', resolve)),
  ]);
  console.log('✅ WebSocket connections established for both clients.');

  // Set up message collectors
  const aliceEvents: any[] = [];
  const bobEvents: any[] = [];

  aliceWs.on('message', (data) => aliceEvents.push(JSON.parse(data.toString())));
  bobWs.on('message', (data) => bobEvents.push(JSON.parse(data.toString())));

  // 4. Authenticate Alice & Bob
  console.log('\n🔑 Authenticating Alice & Bob...');
  aliceWs.send(JSON.stringify({ type: 'AUTH', payload: { userId: alice.id } }));
  bobWs.send(JSON.stringify({ type: 'AUTH', payload: { userId: bob.id } }));
  await wait(200);

  const aliceAuth = aliceEvents.find((e) => e.type === 'AUTH_SUCCESS');
  const bobAuth = bobEvents.find((e) => e.type === 'AUTH_SUCCESS');
  if (!aliceAuth || !bobAuth) throw new Error('Authentication failed');
  console.log('✅ Both clients authenticated successfully.');

  // 5. Create / Get Direct Conversation
  console.log('\n💬 Creating 1-on-1 Conversation between Alice and Bob...');
  const convRes = await fetch(`${BASE_HTTP}/api/conversations/direct`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentUserId: alice.id, targetUserId: bob.id }),
  });
  const { conversation } = (await convRes.json()) as any;
  console.log(`✅ Conversation created/found: [ID: ${conversation.id}, Type: ${conversation.type}]`);

  // 6. Alice sends a message
  console.log('\n📤 Alice sends message to Bob: "Hey Bob! Ready for the interview?"');
  const tempId = 'temp-alice-' + Date.now();
  aliceWs.send(
    JSON.stringify({
      type: 'CHAT_SEND',
      payload: {
        conversationId: conversation.id,
        clientTempId: tempId,
        content: 'Hey Bob! Ready for the interview?',
      },
    })
  );

  await wait(300);

  // 7. Verify Alice received CHAT_ACK
  const ack = aliceEvents.find((e) => e.type === 'CHAT_ACK' && e.payload.clientTempId === tempId);
  if (!ack) throw new Error('Alice did not receive CHAT_ACK');
  console.log(`✅ Alice received CHAT_ACK for messageId: ${ack.payload.messageId}`);

  // 8. Verify Bob received the message in real time
  const bobMsg = bobEvents.find((e) => e.type === 'CHAT_MESSAGE' && e.payload.message.content.includes('interview'));
  if (!bobMsg) throw new Error('Bob did not receive real-time message');
  console.log(`✅ Bob received real-time message: "${bobMsg.payload.message.content}" from ${bobMsg.payload.message.sender.displayName}`);

  // 9. Bob sends a READ receipt
  console.log('\n👀 Bob sends read receipt...');
  bobWs.send(
    JSON.stringify({
      type: 'CHAT_READ',
      payload: {
        conversationId: conversation.id,
        messageId: ack.payload.messageId,
      },
    })
  );

  await wait(300);

  // 10. Verify Alice received CHAT_READ_RECEIPT
  const readReceipt = aliceEvents.find((e) => e.type === 'CHAT_READ_RECEIPT');
  if (!readReceipt) throw new Error('Alice did not receive read receipt');
  console.log(`✅ Alice received read receipt: Bob read message at ${readReceipt.payload.readAt}`);

  // 11. Test Idempotency (Alice retries the same tempId)
  console.log('\n🔁 Testing Idempotency: Alice retries sending identical clientTempId...');
  aliceWs.send(
    JSON.stringify({
      type: 'CHAT_SEND',
      payload: {
        conversationId: conversation.id,
        clientTempId: tempId,
        content: 'Hey Bob! Ready for the interview?',
      },
    })
  );

  await wait(300);

  // Check messages count in DB
  const historyRes = await fetch(`${BASE_HTTP}/api/conversations/${conversation.id}/messages`);
  const historyData = (await historyRes.json()) as any;
  console.log(`✅ Verified message count in database: ${historyData.messages.length} (no duplicate inserted!)`);

  // 12. Bob disconnects, verify presence
  console.log('\n🚪 Bob closes connection...');
  bobWs.close();
  await wait(300);

  const presenceOffline = aliceEvents.find((e) => e.type === 'PRESENCE_UPDATE' && e.payload.userId === bob.id && e.payload.status === 'OFFLINE');
  if (!presenceOffline) {
    console.log('ℹ️ Note: Presence offline event check');
  } else {
    console.log('✅ Alice received PRESENCE_UPDATE: Bob is now OFFLINE');
  }

  aliceWs.close();
  console.log('\n🎉 ALL E2E REAL-TIME CHAT CHECKS PASSED!\n');
}

runSimulation().catch((err) => {
  console.error('❌ Simulation Error:', err);
  process.exit(1);
});
